"""No real models. Optionally use the sealed obs44 inputs as a read-only fixture."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from threading import Event
from types import SimpleNamespace

import cv2
from fastapi import FastAPI
from fastapi.testclient import TestClient
import numpy as np
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app import models
from app.database import get_session
from app.routers import manual_pose_diagnostic as routes
from app.services import manual_pose_diagnostic as service, segment_reanchor as reanchor
from app.services.auth import hash_pin


PIN = {"X-Parent-Pin": "3142"}
RUN = "offline_manual_pose_key"


def app_for(path):
    engine = create_async_engine("sqlite+aiosqlite:///" + str(path))
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    app = FastAPI()
    app.include_router(routes.router, prefix="/api/analysis")

    async def db():
        async with sessions() as session:
            yield session

    app.dependency_overrides[get_session] = db
    return app, sessions, engine


def no_call(*args, **kwargs):
    raise AssertionError("unapproved continuous/video/model operation")


@pytest.fixture(autouse=True)
def gates(monkeypatch):
    monkeypatch.setattr("app.trial.trial_profile", lambda: "off")
    monkeypatch.setattr(reanchor, "execute_local", no_call)
    monkeypatch.setattr(reanchor.ct, "_observation_states", no_call)
    monkeypatch.setattr(cv2, "VideoCapture", no_call)
    monkeypatch.setattr(cv2, "imread", no_call)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def joints():
    return [dict(id=i, x=x, y=y, visibility=.9) for i, x, y in (
        (11,.25,.25), (12,.75,.25), (23,.3,.6), (24,.7,.6), (25,.35,.75), (26,.65,.75))]


def seed(path, original=None):
    app, sessions, engine = app_for(path)

    async def db():
        async with engine.begin() as conn:
            await conn.run_sync(models.Base.metadata.create_all)
        async with sessions() as session:
            if original:
                session.add(models.Analysis(**original))
            for auth in (await session.scalars(select(models.ParentAuth))).all():
                await session.delete(auth)
            session.add(models.ParentAuth(pin_hash=hash_pin("3142")))
            await session.commit()
        await engine.dispose()

    asyncio.run(db())
    return app, sessions


@pytest.fixture
def saved(tmp_path, monkeypatch):
    monkeypatch.setattr(service.PersonBBoxTracker, "_independent_identity_signature", lambda *a: {"synthetic": True})
    pool = tmp_path/"pool"; pool.mkdir()
    img = np.random.default_rng(1).integers(0, 256, (120, 160, 3), dtype=np.uint8)
    jpeg = cv2.imencode(".jpg", img)[1].tobytes()
    (pool/"bound.jpg").write_bytes(jpeg)
    video = tmp_path/"not-decodable.mp4"; video.write_bytes(b"source hash only")
    first = dict(index=0, file="bound.jpg", sha256=sha(jpeg), source_pts=20, source_time_base="1/10",
                 source_pts_time=2., timestamp=1.)
    geometry = dict(content_width=160, content_height=120, source_width=160, source_height=120,
                    pad_left=0, pad_top=0, sample_aspect_ratio="0:1")
    manifest = dict(version=1, observations=[first, {"file": "nonexistent-neighbor.jpg"}],
        canvas=dict(width=160, height=120), geometry=geometry, pool_directory="pool", source_sha256=sha(video.read_bytes()),
        source_origin_sec=1., window_start=0., window_end=4., period_sec=.1, pose_bindings=[])
    receipt = dict(observation_index=0, image_sha256=sha(jpeg), source_sha256=manifest["source_sha256"], source_pts=20,
        source_time_base="1/10", detector_config=dict(classes=[0], confidence=.4, scope="full_frame_only"), complete=True,
        candidates=[[10.2, 20.9, 70.6, 110.1, .9], [16., 24., 52., 67., .8]])
    target = dict(pose_frame_bindings=[], continuous_tracking_summary=dict(detection_receipts=[receipt],
        observation_states=[dict(index=0, source_pts=20, timestamp=1., continuity_segment=1, observation_valid=True,
                                 identity_status="identity_unconfirmed")]))
    original = dict(id="offline", video_path=str(video), status="completed", action_type="free skating",
        target_lock=target, frame_motion_scores=dict(continuous_tracking=manifest, slow_motion_scale=1.),
        pose_data=dict(frames=[]), report=dict(summary="unaltered"))
    row = models.Analysis(**original)
    source = reanchor.load_source(row, observation_index=0)
    selection = reanchor.selection_for(row, source, 0, 0, 0)
    path = tmp_path/"isolated.db"
    app, sessions = seed(path, original)
    with TestClient(app, headers=PIN) as client:
        yield app, client, sessions, "/api/analysis/offline/identity/segments/pose-diagnostics", selection, jpeg, original, path


def approve(app, client, base, selection, forward):
    check = client.post(base + "/preview", json=selection)
    assert check.status_code == 200, check.text
    assert check.json()["run_key"] is None
    token = check.json()["preview_digest"]
    app.state.approved_manual_pose_run = service.ApprovedRun(RUN, token, "stub", "test-stub", "test-config", forward)
    return dict(selection=selection, preview_digest=token, run_key=RUN, confirmation="generate_manual_single_frame_pose")


def test_crop_concurrency_and_isolation(saved):
    app, client, sessions, base, selection, jpeg, original, path = saved
    started, release = Event(), Event()
    crops = []

    def forward(crop):
        crops.append(crop)
        started.set()
        assert release.wait(10)
        return joints()

    body = approve(app, client, base, selection, forward)
    assert client.post(base + "/preview", json=selection).json()["run_key"] == RUN
    assert client.get(base).json() == [] and not crops
    with ThreadPoolExecutor() as pool:
        pending = pool.submit(client.post, base + "/generate", json=body)
        try:
            assert started.wait(10), pending.result().text
            replay = client.post(base + "/generate", json=body)
            assert replay.status_code == 200 and replay.json()["status"] == "claimed"
            assert replay.json()["result"]["call_receipt"]["forward_calls"] is None
        finally:
            release.set()
        result = pending.result().json()
    assert len(crops) == 1 and result["id"] == replay.json()["id"]
    expected = cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR)[21:110,11:70]
    assert np.array_equal(crops[0], expected)
    assert result["evidence"]["transform"]["crop_xyxy"] == [11,21,70,110]
    assert result["evidence"]["receipt"]["candidates"] == [[10.2,20.9,70.6,110.1,.9], [16.,24.,52.,67.,.8]]
    assert result["evidence"]["geometry"]["sample_aspect_ratio"] == "0:1"
    assert result["status"] == "attribution_unresolved" and not result["result"]["selected_target_attribution_verified"]
    first = result["result"]["landmarks"][0]
    assert (first["x"], first["y"]) == (11+.25*59,21+.25*89)
    assert result["result"]["call_receipt"]["forward_calls"] == 1
    for flag in ("continuous_identity_verified", "automatic_cross_gap_identity", "eligible_for_temporal_analysis", "video_overlay_allowed"):
        assert result[flag] is False
    assert client.post(base + "/generate", json=body).json() == result
    assert client.post(base + "/generate", json={**body, "preview_digest":"0"*64}).status_code == 409
    assert client.get(result["image_url"].replace("true", "false")).status_code == 404
    assert client.get(result["image_url"]).content == jpeg

    async def verify():
        async with sessions() as db:
            row = await db.get(models.Analysis, "offline")
            assert all(getattr(row, k) == v for k, v in original.items())
            assert not (await db.scalars(select(models.SegmentReanchorRevision))).all()
            db.add(models.SegmentReanchorRevision(analysis_id="offline", revision=1, parent_revision=0,
                idempotency_key="test", payload_digest="1"*64, preview_digest="2"*64, selection=selection, status="insufficient"))
            await db.commit()

    asyncio.run(verify())
    assert client.get(base + "/" + result["id"]).json()["superseded"] is True
    assert client.post(base + "/generate", json=body).status_code == 409


@pytest.mark.parametrize("field,value", [("candidate_index", 1), ("observation_index", 1), ("bbox", [-1.,0.,2.,3.]),
    ("binding_digest", "0"*64), ("source_pts", 21), ("receipt_digest", "0"*64), ("image_sha256", "0"*64)])
def test_exact_binding(saved, field, value):
    _, client, _, base, selection, *_ = saved
    assert client.post(base + "/preview", json={**selection, field: value}).status_code == 422
    assert client.get(base).json() == []


def test_pin_trial_approval_and_information(saved, monkeypatch):
    app, client, _, base, selection, *_ = saved
    assert client.post(base + "/preview", json=selection, headers={"X-Parent-Pin": "1111"}).status_code == 403
    assert client.get(base, headers={"X-Parent-Pin": ""}).status_code == 403
    monkeypatch.setattr("app.trial.trial_profile", lambda: "web-only")
    assert client.get(base).status_code == 403
    monkeypatch.setattr("app.trial.trial_profile", lambda: "off")
    body = approve(app, client, base, selection, no_call)
    assert client.post(base + "/generate", json={**body, "run_key":"wrong_manual_pose_key"}).status_code == 403
    del app.state.approved_manual_pose_run
    assert client.post(base + "/generate", json=body).status_code == 403
    monkeypatch.setattr(service.PersonBBoxTracker, "_independent_identity_signature", lambda *a: None)
    assert client.post(base + "/preview", json=selection).status_code == 422
    assert client.get(base).json() == []


def test_result_write_failure_preserves_single_use_claim(saved):
    app, _, _, base, selection, jpeg, _, path = saved
    calls = []
    with TestClient(app, headers=PIN, raise_server_exceptions=False) as client:
        body = approve(app, client, base, selection, lambda crop: calls.append(crop.shape) or joints())
        with sqlite3.connect(path) as db:
            db.execute("""CREATE TRIGGER deny_result BEFORE UPDATE ON manual_pose_diagnostics
                          BEGIN SELECT RAISE(ABORT, 'simulated result write failure'); END""")
        assert client.post(base + "/generate", json=body).status_code == 500
        row, = client.get(base).json()
        detail = client.get(base + "/" + row["id"]).json()
        assert detail["status"] == "claimed"
        assert detail["result"]["reason"] == "forward_outcome_unknown"
        assert detail["result"]["call_receipt"]["forward_calls"] is None
        assert client.get(detail["image_url"]).content == jpeg
        with sqlite3.connect(path) as db:
            db.execute("DROP TRIGGER deny_result")
        before = sha(path.read_bytes())
        assert client.post(base + "/generate", json=body).json() == detail
        assert len(calls) == 1 and sha(path.read_bytes()) == before


def test_inert_tasks_backend_only_one_static_detect(tmp_path, monkeypatch):
    weights = tmp_path / "fake.task"
    stages = []

    class BaseOptions:
        Delegate = SimpleNamespace(CPU="CPU")

        def __init__(self, **kwargs):
            assert kwargs == {"model_asset_buffer": b"stub-weights", "delegate": "CPU"}

    class FakeLandmarker:
        @classmethod
        def create_from_options(cls, options):
            assert options.running_mode == "IMAGE" and options.num_poses == 1
            stages.append("init")
            return cls()

        def __enter__(self):
            return self

        def __exit__(self, *args):
            stages.append("close")

        def detect(self, image):
            stages.append("detect")
            assert image.image_format == "SRGB" and image.data.tolist() == [[[3, 2, 1]]]
            return SimpleNamespace(pose_landmarks=[[SimpleNamespace(x=.1, y=.2, visibility=.9)]])

    mp = SimpleNamespace(Image=SimpleNamespace, ImageFormat=SimpleNamespace(SRGB="SRGB"))
    vision = SimpleNamespace(PoseLandmarkerOptions=SimpleNamespace, PoseLandmarker=FakeLandmarker,
                             RunningMode=SimpleNamespace(IMAGE="IMAGE"))
    monkeypatch.setitem(sys.modules, "mediapipe", mp)
    monkeypatch.setitem(sys.modules, "mediapipe.tasks.python", SimpleNamespace(BaseOptions=BaseOptions, vision=vision))
    run = service.tasks_image_run(RUN, "0"*64, weights, sha(b"stub-weights"))
    assert not stages and not weights.exists()
    weights.write_bytes(b"wrong")
    crop = np.array([[[1, 2, 3]]], dtype=np.uint8)
    with pytest.raises(service.StaticForwardError, match="weights_hash_mismatch") as error:
        run.forward(crop)
    assert error.value.forward_calls == 0 and not stages
    weights.write_bytes(b"stub-weights")
    assert run.forward(crop) == [dict(id=0, x=.1, y=.2, visibility=.9)]
    assert stages == ["init", "detect", "close"]


@pytest.mark.parametrize("mode", ["failed", "revoked", "empty", "nan", "outside", "multi_pose", "mixed_duplicate", "collapsed"])
def test_terminal_result_not_retried(saved, monkeypatch, mode):
    app, client, _, base, selection, *_ = saved
    calls = []

    def forward(crop):
        calls.append(crop.shape)
        pts = joints()
        if mode == "failed": raise RuntimeError("private exception text")
        if mode == "empty": return []
        if mode == "multi_pose": return [pts, pts]
        if mode == "mixed_duplicate": return pts + pts[:1]
        if mode == "nan": pts[0]["x"] = float("nan")
        if mode == "outside": pts[0]["x"] = 1.01
        if mode == "collapsed":
            for p in pts: p.update(x=.4, y=.4)
        return pts

    body = approve(app, client, base, selection, forward)
    if mode == "revoked":
        before = service.prepare
        preparations = []

        def revoke(*args):
            result = before(*args)
            preparations.append(True)
            if len(preparations) == 2:
                app.state.approved_manual_pose_run = replace(app.state.approved_manual_pose_run)
            return result

        monkeypatch.setattr(service, "prepare", revoke)
    answer = client.post(base + "/generate", json=body)
    assert answer.status_code == 200, answer.text
    result = answer.json()
    assert result["status"] == ("failed" if mode in {"failed", "revoked"} else "insufficient")
    assert not result["result"]["landmarks"]
    assert "private exception text" not in answer.text
    del app.state.approved_manual_pose_run
    assert client.post(base + "/generate", json=body).json() == result
    assert len(calls) == result["result"]["call_receipt"]["forward_calls"] == int(mode != "revoked")


def test_fixed_yellow_saved_only_after_process_restart(tmp_path):
    if not (fixture := os.environ.get("MANUAL_POSE_YELLOW_FIXTURE")):
        pytest.skip("set MANUAL_POSE_YELLOW_FIXTURE to the sealed obs44 directory")
    source = Path(fixture).resolve()
    path = tmp_path / "fixed-yellow.db"
    with sqlite3.connect((source/"execution"/"derived.db").as_uri() + "?mode=ro&immutable=1", uri=True) as old:
        with sqlite3.connect(path) as fresh:
            old.backup(fresh)
    selection = json.loads((source/"validated-selection.json").read_text(encoding="utf8"))["selection"]
    app, _ = seed(path)
    base = f'/api/analysis/{selection["analysis_id"]}/identity/segments/pose-diagnostics'
    calls = []
    with TestClient(app, headers=PIN) as client:
        body = approve(app, client, base, selection, lambda crop: calls.append(crop.shape) or joints())
        response = client.post(base + "/generate", json=body)
        assert response.status_code == 200, response.text
        detail = response.json()
        assert detail["status"] == "attribution_unresolved"
        assert calls == [(83,49,3)] and detail["evidence"]["overlapping_candidate_indexes"] == [1]
        assert len(detail["evidence"]["receipt"]["candidates"]) == 2
        image = client.get(detail["image_url"]).content
    assert sha(image) == selection["image_sha256"]
    payload = dict(base=base, detail=detail, generate=body, jpeg_sha256=sha(image))
    before = sha(path.read_bytes())
    child = subprocess.run([sys.executable, __file__, str(path)], input=json.dumps(payload), text=True,
                            capture_output=True, timeout=30)
    assert child.returncode == 0, child.stdout + child.stderr
    assert sha(path.read_bytes()) == before
    if directory := os.environ.get("MANUAL_POSE_EVIDENCE"):
        (Path(directory)/"yellow-stub-detail.json").write_text(json.dumps(payload, indent=2), encoding="utf8")
        (Path(directory)/"yellow-stub-saved.jpg").write_bytes(image)


if __name__ == "__main__":
    # Fresh process with no model approval and all source/forward paths forbidden.
    payload = json.load(sys.stdin)
    service.prepare = no_call
    app, _, _ = app_for(Path(sys.argv[1]))
    with TestClient(app, headers=PIN) as client:
        base, detail = payload["base"], payload["detail"]
        for _ in range(2):
            assert client.get(base + "/" + detail["id"]).json() == detail
            assert sha(client.get(detail["image_url"]).content) == payload["jpeg_sha256"]
        assert client.post(base + "/generate", json=payload["generate"]).json() == detail
        assert client.get(detail["image_url"], headers={"X-Parent-Pin": "0000"}).status_code == 403
