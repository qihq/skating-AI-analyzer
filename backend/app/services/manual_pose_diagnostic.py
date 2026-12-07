"""Manual single-image diagnostics; no tracking, video decode or pose pipeline."""
from dataclasses import dataclass
import hashlib
import math
from pathlib import Path
from typing import Callable

import numpy as np

from app.services.person_tracker import PersonBBoxTracker
from app.services.segment_reanchor import (
    EvidenceUnavailable, digest, finite, load_source, validate_selected_observation,
)


FLAGS = dict(kind="manual_single_frame_pose_diagnostic", identity_source="manual_frame_selection",
    continuous_identity_verified=False, automatic_cross_gap_identity=False,
    eligible_for_temporal_analysis=False, video_overlay_allowed=False)
ADAPTER_VERSION = "raw-box-inward-bgr-crop.v1"
CONNECTIONS = ((11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23), (12, 24),
               (23, 24), (23, 25), (25, 27), (24, 26), (26, 28), (27, 31), (28, 32))
MIN_VISIBILITY = .5


@dataclass(frozen=True)
class ApprovedRun:
    """Trusted server wiring only. Production installs no run by default.

    The callable must run one static forward only, on the provided BGR crop,
    returning one sparse list of {id, x, y, visibility} in normalized crop coordinates.
    """
    run_key: str
    preview_digest: str
    backend_kind: str
    model_version: str
    config_version: str
    forward: Callable[[np.ndarray], object]

    def model(self):
        return dict(backend_kind=self.backend_kind, model_version=self.model_version,
                    config_version=self.config_version, adapter_version=ADAPTER_VERSION)


class StaticForwardError(RuntimeError):
    def __init__(self, code, forward_calls):
        super().__init__(code)
        self.forward_calls = forward_calls


def tasks_image_run(run_key: str, preview_digest: str, weights: Path, weights_sha256: str) -> ApprovedRun:
    """Build an inert approval; only trusted, separately approved wiring may install it.

    No model import, weight IO or initialization until the committed claim calls forward.
    """
    return ApprovedRun(run_key, preview_digest, "mediapipe_tasks_image", f"sha256:{weights_sha256}",
        "tasks-image-single-pose-cpu.v1", lambda crop: _tasks_image_forward(crop, weights, weights_sha256))


def _tasks_image_forward(crop, weights, weights_sha256):
    calls = 0
    stage = "static_pose_weights_unavailable"
    try:
        data = weights.read_bytes()
        if hashlib.sha256(data).hexdigest() != weights_sha256:
            raise StaticForwardError("static_pose_weights_hash_mismatch", 0)
        stage = "static_pose_initialization_failed"
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision

        options = vision.PoseLandmarkerOptions(base_options=BaseOptions(
            model_asset_buffer=data, delegate=BaseOptions.Delegate.CPU), running_mode=vision.RunningMode.IMAGE,
            num_poses=1, min_pose_detection_confidence=.5, min_pose_presence_confidence=.5,
            output_segmentation_masks=False)
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(crop[:, :, ::-1]))
        with vision.PoseLandmarker.create_from_options(options) as landmarker:
            stage = "static_pose_forward_failed"
            calls = 1
            result = landmarker.detect(image)
        if len(result.pose_landmarks) != 1:
            return []
        return [dict(id=i, x=p.x, y=p.y, visibility=p.visibility) for i, p in enumerate(result.pose_landmarks[0])]
    except StaticForwardError:
        raise
    except Exception as exc:
        raise StaticForwardError(stage, calls) from exc


def prepare(analysis, selection):
    source = load_source(analysis, observation_index=selection["observation_index"])
    item, expected = validate_selected_observation(analysis, selection, source)
    x, y, r, b = expected["bbox"]
    left, top, right, bottom = math.ceil(x), math.ceil(y), math.floor(r), math.floor(b)
    crop = item["image"][top:bottom, left:right].copy()
    if min(crop.shape[:2]) < 16 or PersonBBoxTracker()._independent_identity_signature(item["image"],
            expected["bbox"]) is None:
        raise EvidenceUnavailable("selected_crop_has_insufficient_information")
    candidates = item["receipt"]["candidates"]
    overlaps = [i for i, (cx, cy, cr, cb, _) in enumerate(candidates)
                if i != expected["candidate_index"] and
                max(left, cx) < min(right, cr) and max(top, cy) < min(bottom, cb)]
    evidence = dict(selection=expected, binding=item["binding"], receipt=item["receipt"],
        canvas=source["manifest"]["canvas"], geometry=source["manifest"]["geometry"],
        transform=dict(crop_xyxy=[left, top, right, bottom], model_space="normalized_crop_xy",
            output_space="saved_jpeg_pixels", x_scale=right-left, y_scale=bottom-top,
            x_offset=left, y_offset=top, adapter_version=ADAPTER_VERSION),
        overlapping_candidate_indexes=overlaps)
    return evidence, item["jpeg"], crop, digest(evidence)


def project_output(raw, evidence):
    """Validate one pose, never merge poses or synthesize missing joints."""
    transform = evidence["transform"]
    if not isinstance(raw, list) or not 0 < len(raw) <= 33:
        return dict(status="insufficient", reason="no_valid_single_pose", landmarks=[], connections=[])
    joints = {}
    try:
        for point in raw:
            if not isinstance(point, dict) or set(point) != {"id", "x", "y", "visibility"}:
                raise EvidenceUnavailable("invalid_landmarks")
            i = point["id"]
            if type(i) is not int or not 0 <= i < 33 or i in joints:
                raise EvidenceUnavailable("invalid_landmarks")
            x, y, vis = (finite(point[k]) for k in ("x", "y", "visibility"))
            if not (0 <= x < 1 and 0 <= y < 1 and 0 <= vis <= 1):
                raise EvidenceUnavailable("landmarks_outside_bound_crop")
            joints[i] = dict(id=i, x=transform["x_offset"] + x*transform["x_scale"],
                            y=transform["y_offset"] + y*transform["y_scale"], visibility=vis)
    except (ValueError, OverflowError) as exc:
        return dict(status="insufficient", reason=str(exc), landmarks=[], connections=[])
    visible = {i: j for i, j in joints.items() if j["visibility"] >= MIN_VISIBILITY}
    torso = (11, 12, 23, 24)
    if (len(visible) < 6 or not all(i in visible for i in torso) or
            len({(visible[i]["x"], visible[i]["y"]) for i in torso}) != len(torso) or
            len({(j["x"], j["y"]) for j in visible.values()}) < 6):
        return dict(status="insufficient", reason="visible_body_evidence_insufficient", landmarks=[], connections=[])
    unresolved = bool(evidence["overlapping_candidate_indexes"])
    return dict(status="attribution_unresolved" if unresolved else "review_required",
        reason="competitive_boxes_intersect_crop" if unresolved else "target_attribution_requires_visual_review",
        landmarks=list(visible.values()), connections=[list(pair) for pair in CONNECTIONS if all(i in visible for i in pair)])


def result_record(result, *, diagnostic_id, model, crop, forward_calls):
    receipt = dict(call_id=diagnostic_id, model=model, forward_calls=forward_calls,
                   input_sha256=hashlib.sha256(crop.tobytes()).hexdigest() if crop is not None else None)
    record = dict(result, call_receipt=receipt, selected_target_attribution_verified=False)
    return dict(record, result_sha256=digest(record))
