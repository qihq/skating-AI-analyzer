"""PIN-protected, saved-only, independent single-frame pose diagnostics."""
import asyncio
import hashlib
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from pydantic import Field
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.analysis_v2.contracts import ContractModel, SegmentAnchorSelection
from app.database import get_session
from app.models import ManualPoseDiagnostic, SegmentReanchorRevision
from app.routers.segment_reanchor import EvidenceRoute, parent
from app.services import manual_pose_diagnostic as service
from app.services.segment_reanchor import digest


BASE = "/{analysis_id}/identity/segments/pose-diagnostics"
router = APIRouter(prefix=BASE, tags=["manual-pose-diagnostics"], route_class=EvidenceRoute)
NO_STORE = {"Cache-Control": "private, no-store"}


class Generation(ContractModel):
    selection: SegmentAnchorSelection
    preview_digest: str = Field(pattern=r"^[0-9a-f]{64}$")
    run_key: str = Field(pattern=r"^[A-Za-z0-9_-]{16,100}$")
    confirmation: Literal["generate_manual_single_frame_pose"]


async def current_revision(session, analysis_id):
    return await session.scalar(select(func.max(SegmentReanchorRevision.revision)).where(
        SegmentReanchorRevision.analysis_id == analysis_id)) or 0


async def current_parent(session, analysis_id, selection, pin):
    row = await parent(analysis_id, session, pin)
    if selection.expected_revision != await current_revision(session, analysis_id):
        raise HTTPException(409, "stale_or_jumped_revision")
    return row


async def prepare(row, selection):
    try:
        return await asyncio.to_thread(service.prepare, row, selection.model_dump())
    except (ValueError, KeyError, TypeError, OSError, ArithmeticError) as exc:
        raise HTTPException(422, str(exc)) from exc


def approved_run(request, preview_digest):
    approved = getattr(request.app.state, "approved_manual_pose_run", None)
    if isinstance(approved, service.ApprovedRun) and approved.preview_digest == preview_digest:
        return approved
    return None


def summary(row, revision):
    selection = row.evidence["selection"]
    return dict(service.FLAGS, id=row.id, status=row.status, revision=selection["expected_revision"],
        superseded=selection["expected_revision"] != revision, observation_index=selection["observation_index"],
        candidate_index=selection["candidate_index"])


def detail(row, revision):
    return dict(summary(row, revision), evidence=row.evidence, binding_sha256=digest(row.evidence),
        result=row.result, image_url=f"/api/analysis/{row.analysis_id}/identity/segments/pose-diagnostics/{row.id}/image?saved_only=true")


@router.post("/preview")
async def preview(analysis_id: str, selection: SegmentAnchorSelection, request: Request, response: Response,
        session: AsyncSession = Depends(get_session), x_parent_pin: str | None = Header(None)):
    row = await current_parent(session, analysis_id, selection, x_parent_pin)
    evidence, _, _, token = await prepare(row, selection)
    run = approved_run(request, token)
    response.headers.update(NO_STORE)
    return dict(service.FLAGS, preview_digest=token, overlapping_candidate_indexes=evidence["overlapping_candidate_indexes"],
                run_key=run.run_key if run else None, model=run.model() if run else None)


@router.post("/generate")
async def generate(analysis_id: str, body: Generation, request: Request, response: Response,
        session: AsyncSession = Depends(get_session), x_parent_pin: str | None = Header(None)):
    analysis = await current_parent(session, analysis_id, body.selection, x_parent_pin)
    revision = body.selection.expected_revision
    key = hashlib.sha256(body.run_key.encode("ascii")).hexdigest()
    payload = digest(dict(selection=body.selection.model_dump(), preview_digest=body.preview_digest))
    query = select(ManualPoseDiagnostic).where(ManualPoseDiagnostic.run_key_digest == key)
    response.headers.update(NO_STORE)

    def replay(existing):
        if existing.analysis_id != analysis_id or existing.payload_digest != payload:
            raise HTTPException(409, "manual_pose_run_already_claimed")
        return detail(existing, revision)

    existing = await session.scalar(query)
    if existing is not None:
        return replay(existing)
    evidence, jpeg, preview_crop, token = await prepare(analysis, body.selection)
    if token != body.preview_digest:
        raise HTTPException(409, "manual_pose_preview_changed")
    run = approved_run(request, token)
    if run is None or run.run_key != body.run_key:
        raise HTTPException(403, "manual_pose_run_not_approved")

    # Close the read transaction and let the unique DB key arbitrate contenders.
    # This claim is never removed or re-run, including on process interruption.
    await session.rollback()
    diagnostic_id = str(uuid4())
    model = run.model()
    pending = service.result_record(dict(status="claimed", reason="forward_outcome_unknown", landmarks=[], connections=[]),
        diagnostic_id=diagnostic_id, model=model, crop=preview_crop, forward_calls=None)
    record = ManualPoseDiagnostic(id=diagnostic_id, analysis_id=analysis_id, run_key_digest=key,
        payload_digest=payload, status="claimed", evidence=evidence, jpeg=jpeg, result=pending)
    try:
        session.add(record)
        await session.commit()
    except IntegrityError:
        await session.rollback()
        winner = await session.scalar(query)
        if winner is None:
            raise
        return replay(winner)

    calls, crop = 0, None
    cancelled = False
    try:
        fresh = await current_parent(session, analysis_id, body.selection, x_parent_pin)
        snapshot = (fresh.video_path, fresh.frame_motion_scores, fresh.target_lock)
        _, _, crop, fresh_token = await prepare(fresh, body.selection)
        if fresh_token != token or approved_run(request, token) is not run:
            raise HTTPException(409, "manual_pose_binding_or_approval_changed")
        await session.rollback()
        # The second entitlement/revision check is immediately before forwarding.
        final = await current_parent(session, analysis_id, body.selection, x_parent_pin)
        if snapshot != (final.video_path, final.frame_motion_scores, final.target_lock) or approved_run(request, token) is not run:
            raise HTTPException(409, "manual_pose_binding_or_approval_changed")
        calls = 1
        raw = await asyncio.to_thread(run.forward, crop.copy())
        result = service.project_output(raw, evidence)
    except asyncio.CancelledError:
        cancelled = True
        calls = None if calls else 0
        result = dict(status="failed", reason="manual_pose_request_interrupted", landmarks=[], connections=[])
    except service.StaticForwardError as exc:
        calls = exc.forward_calls
        result = dict(status="failed", reason=str(exc), landmarks=[], connections=[])
    except Exception as exc:
        # Do not expose unexpected backend exceptions or paths to clients.
        reason = exc.detail if isinstance(exc, HTTPException) else type(exc).__name__
        result = dict(status="failed", reason=reason, landmarks=[], connections=[])

    saved = service.result_record(result, diagnostic_id=diagnostic_id, model=model, crop=crop, forward_calls=calls)
    await session.rollback()
    await session.execute(update(ManualPoseDiagnostic).where(ManualPoseDiagnostic.id == diagnostic_id,
        ManualPoseDiagnostic.status == "claimed").values(status=saved["status"], result=saved))
    await session.commit()
    if cancelled:
        raise asyncio.CancelledError
    row = await session.get(ManualPoseDiagnostic, diagnostic_id)
    return detail(row, await current_revision(session, analysis_id))


@router.get("")
async def saved_list(analysis_id: str, response: Response, session: AsyncSession = Depends(get_session),
        x_parent_pin: str | None = Header(None)):
    await parent(analysis_id, session, x_parent_pin)
    revision = await current_revision(session, analysis_id)
    rows = (await session.scalars(select(ManualPoseDiagnostic).where(ManualPoseDiagnostic.analysis_id == analysis_id)
        .order_by(ManualPoseDiagnostic.created_at.desc(), ManualPoseDiagnostic.id))).all()
    response.headers.update(NO_STORE)
    return [summary(r, revision) for r in rows]


async def saved_row(session, analysis_id, diagnostic_id, pin):
    await parent(analysis_id, session, pin)
    row = await session.get(ManualPoseDiagnostic, diagnostic_id)
    if row is None or row.analysis_id != analysis_id:
        raise HTTPException(404, "manual_pose_diagnostic_not_found")
    return row


@router.get("/{diagnostic_id}")
async def saved_detail(analysis_id: str, diagnostic_id: str, response: Response,
        session: AsyncSession = Depends(get_session), x_parent_pin: str | None = Header(None)):
    row = await saved_row(session, analysis_id, diagnostic_id, x_parent_pin)
    response.headers.update(NO_STORE)
    return detail(row, await current_revision(session, analysis_id))


@router.get("/{diagnostic_id}/image")
async def saved_image(analysis_id: str, diagnostic_id: str, saved_only: bool = Query(True),
        session: AsyncSession = Depends(get_session), x_parent_pin: str | None = Header(None)):
    row = await saved_row(session, analysis_id, diagnostic_id, x_parent_pin)
    if not saved_only:
        raise HTTPException(404, "saved_bound_image_unavailable")
    await session.refresh(row, attribute_names=["jpeg"])
    if hashlib.sha256(row.jpeg).hexdigest() != row.evidence["selection"]["image_sha256"]:
        raise HTTPException(422, "saved_diagnostic_jpeg_changed")
    return Response(row.jpeg, media_type="image/jpeg", headers=NO_STORE)
