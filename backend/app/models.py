from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any
from uuid import uuid4

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, LargeBinary, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AIProvider(Base):
    __tablename__ = "ai_providers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    slot: Mapped[str] = mapped_column(String(20), index=True)
    name: Mapped[str] = mapped_column(String(120))
    provider: Mapped[str] = mapped_column(String(40), index=True)
    base_url: Mapped[str] = mapped_column(Text)
    model_id: Mapped[str] = mapped_column(String(120))
    vision_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    api_key: Mapped[str] = mapped_column(Text, default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )


class Analysis(Base):
    __tablename__ = "analyses"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    skater_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    session_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("training_sessions.id"), nullable=True)
    skill_node_id: Mapped[str | None] = mapped_column(String(80), ForeignKey("skill_nodes.id"), nullable=True)
    skill_category: Mapped[str | None] = mapped_column(Text, nullable=True)
    action_type: Mapped[str] = mapped_column(String(40), index=True)
    action_subtype: Mapped[str | None] = mapped_column(String(60), nullable=True)
    analysis_profile: Mapped[str | None] = mapped_column(String(32), nullable=True)
    retry_from_stage: Mapped[str | None] = mapped_column(String(32), nullable=True)
    pipeline_version: Mapped[str] = mapped_column(String, default="v1.0.0", nullable=False)
    video_path: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    vision_raw: Mapped[str | None] = mapped_column(Text, nullable=True)
    vision_structured: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    vision_path_a: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    vision_path_b: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    cross_validation: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    report: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    # Backend-owned semantic projection.  Legacy raw fields remain for bounded
    # compatibility, while migrated consumers read this single-authority
    # envelope instead of selecting individual legacy/V2 fields themselves.
    analysis_facts: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True, index=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    pose_data: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    bio_data: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    frame_motion_scores: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    processing_timings: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    processing_logs: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, nullable=True)
    target_lock: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    golden_overrides: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    target_lock_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    action_window_start: Mapped[float | None] = mapped_column(Float, nullable=True)
    action_window_end: Mapped[float | None] = mapped_column(Float, nullable=True)
    manual_action_window_start: Mapped[float | None] = mapped_column(Float, nullable=True)
    manual_action_window_end: Mapped[float | None] = mapped_column(Float, nullable=True)
    source_fps: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_slow_motion: Mapped[bool] = mapped_column(Boolean, default=False)
    force_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    auto_unlocked_skill: Mapped[str | None] = mapped_column(String(80), ForeignKey("skill_nodes.id"), nullable=True)
    error_code: Mapped[str | None] = mapped_column(String, nullable=True)
    error_detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    highlight_quote: Mapped[str | None] = mapped_column(Text, nullable=True)
    quote_speaker: Mapped[str | None] = mapped_column(String(16), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )
    session: Mapped["TrainingSession | None"] = relationship("TrainingSession", back_populates="analyses")


class AnalysisComparison(Base):
    __tablename__ = "analysis_comparisons"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    analysis_a_id: Mapped[str] = mapped_column(String(36), ForeignKey("analyses.id"), index=True)
    analysis_b_id: Mapped[str] = mapped_column(String(36), ForeignKey("analyses.id"), index=True)
    skater_id: Mapped[str | None] = mapped_column(String(36), index=True, nullable=True)
    action_type: Mapped[str] = mapped_column(String(40), index=True)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    video_ai_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    result_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )


class AnalysisChatMessage(Base):
    __tablename__ = "analysis_chat_messages"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    analysis_id: Mapped[str] = mapped_column(String(36), ForeignKey("analyses.id"), index=True)
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[str] = mapped_column(Text)
    context_snapshot: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    selected_event_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AnalysisCorrection(Base):
    __tablename__ = "analysis_corrections"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    analysis_id: Mapped[str] = mapped_column(String(36), ForeignKey("analyses.id"), index=True)
    kind: Mapped[str] = mapped_column(String(32), index=True)
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(24), default="manual", index=True)
    status: Mapped[str] = mapped_column(String(16), default="proposed", index=True)
    original_snapshot: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    event_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    invalidated_artifacts: Mapped[list[str]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )
    applied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class DebugRun(Base):
    __tablename__ = "debug_runs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    mode: Mapped[str] = mapped_column(String(40), index=True)
    source_type: Mapped[str] = mapped_column(String(20), index=True)
    analysis_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("analyses.id"), nullable=True, index=True)
    video_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    action_type: Mapped[str] = mapped_column(String(40))
    action_subtype: Mapped[str | None] = mapped_column(String(60), nullable=True)
    analysis_profile: Mapped[str | None] = mapped_column(String(32), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    summary: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    result_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    error_code: Mapped[str | None] = mapped_column(String, nullable=True)
    error_detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )


class TrainingSession(Base):
    __tablename__ = "training_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    skater_id: Mapped[str] = mapped_column(String(36), ForeignKey("skaters.id"), index=True)
    session_date: Mapped[date] = mapped_column()
    location: Mapped[str] = mapped_column(String(40), default="冰场")
    session_type: Mapped[str] = mapped_column(String(20), default="上冰")
    duration_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    coach_present: Mapped[bool] = mapped_column(Boolean, default=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    analyses: Mapped[list["Analysis"]] = relationship("Analysis", back_populates="session")


class Skater(Base):
    __tablename__ = "skaters"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    name: Mapped[str] = mapped_column(String(80), index=True, unique=True)
    display_name: Mapped[str] = mapped_column(String(80), default="")
    avatar_emoji: Mapped[str] = mapped_column(String(12), default="⛸️")
    avatar_type: Mapped[str] = mapped_column(String(24), default="emoji")
    birth_year: Mapped[int] = mapped_column(Integer, default=2021)
    current_level: Mapped[str] = mapped_column(String(40), default="snowplow")
    avatar_level: Mapped[int] = mapped_column(Integer, default=1)
    total_xp: Mapped[int] = mapped_column(Integer, default=0)
    current_streak: Mapped[int] = mapped_column(Integer, default=0)
    longest_streak: Mapped[int] = mapped_column(Integer, default=0)
    last_active_date: Mapped[str | None] = mapped_column(String(20), nullable=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    level: Mapped[str | None] = mapped_column(String(80), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )


class TrainingPlan(Base):
    __tablename__ = "training_plans"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    analysis_id: Mapped[str] = mapped_column(String(36), index=True, unique=True)
    skater_id: Mapped[str] = mapped_column(String(36), index=True)
    plan_json: Mapped[dict[str, Any]] = mapped_column(JSON)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    source_updated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TrainingPlanRevision(Base):
    """Immutable snapshot captured before an explicit plan mutation."""

    __tablename__ = "training_plan_revisions"
    __table_args__ = (
        UniqueConstraint("plan_id", "revision", name="uq_training_plan_revision"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    plan_id: Mapped[str] = mapped_column(String(36), ForeignKey("training_plans.id", ondelete="CASCADE"), index=True)
    analysis_id: Mapped[str] = mapped_column(String(36), index=True)
    skater_id: Mapped[str] = mapped_column(String(36), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    plan_json: Mapped[dict[str, Any]] = mapped_column(JSON)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ParentAuth(Base):
    __tablename__ = "parent_auth"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    pin_hash: Mapped[str] = mapped_column(Text)
    pin_length: Mapped[int] = mapped_column(Integer, default=4)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SkillNode(Base):
    __tablename__ = "skill_nodes"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    chapter: Mapped[str] = mapped_column(String(40), index=True)
    chapter_order: Mapped[int] = mapped_column(Integer, index=True)
    stage: Mapped[int] = mapped_column(Integer, index=True)
    stage_name: Mapped[str] = mapped_column(String(80))
    group_name: Mapped[str] = mapped_column(String(120))
    sort_order: Mapped[int] = mapped_column(Integer, index=True)
    name: Mapped[str] = mapped_column(String(120))
    emoji: Mapped[str] = mapped_column(String(12), default="⛸️")
    action_type: Mapped[str | None] = mapped_column(String(40), nullable=True)
    unlock_config: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    requires: Mapped[list[str]] = mapped_column(JSON, default=list)
    xp: Mapped[int] = mapped_column(Integer, default=0)
    is_parent_only: Mapped[bool] = mapped_column(Boolean, default=False)
    metadata_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )


class SkaterSkill(Base):
    __tablename__ = "skater_skills"
    __table_args__ = (UniqueConstraint("skater_id", "skill_id", name="uq_skater_skill"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    skater_id: Mapped[str] = mapped_column(String(36), index=True)
    skill_id: Mapped[str] = mapped_column(String(80), index=True)
    status: Mapped[str] = mapped_column(String(24), default="locked", index=True)
    attempt_count: Mapped[int] = mapped_column(Integer, default=0)
    best_score: Mapped[int] = mapped_column(Integer, default=0)
    unlocked_by: Mapped[str | None] = mapped_column(String(24), nullable=True)
    unlock_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    unlocked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )


class SnowballMemory(Base):
    __tablename__ = "snowball_memories"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    skater_id: Mapped[str] = mapped_column(String(36), index=True)
    title: Mapped[str] = mapped_column(String(120))
    content: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(32), default="其他")
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )


class MemorySuggestion(Base):
    __tablename__ = "memory_suggestions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    analysis_id: Mapped[str] = mapped_column(String(36), ForeignKey("analyses.id"), index=True)
    skater_id: Mapped[str] = mapped_column(String(36), ForeignKey("skaters.id"), index=True)
    suggestions: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    is_reviewed: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class MonthlyChapter(Base):
    __tablename__ = "monthly_chapters"
    __table_args__ = (
        UniqueConstraint("skater_id", "year_month", "revision", name="uq_monthly_chapter_revision"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    skater_id: Mapped[str] = mapped_column(String(36), index=True)
    year_month: Mapped[str] = mapped_column(String(7), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(Text, default="")
    parent_revision_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="facts_ready", index=True)
    fact_snapshot: Mapped[dict[str, Any]] = mapped_column(JSON)
    source_hash: Mapped[str] = mapped_column(String(64))
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    prompt_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    provider_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    provider_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    model_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    generated_payload: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    draft_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    final_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    quality_flags: Mapped[list] = mapped_column(JSON, default=list)
    representative_frames: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)


class AnnualCollection(Base):
    __tablename__ = "annual_collections"
    __table_args__ = (
        UniqueConstraint("skater_id", "year", "revision", name="uq_annual_collection_revision"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    skater_id: Mapped[str] = mapped_column(String(36), ForeignKey("skaters.id"), index=True)
    year: Mapped[int] = mapped_column(Integer, index=True)
    revision: Mapped[int] = mapped_column(Integer)
    parent_revision_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="ready", index=True)
    title: Mapped[str] = mapped_column(Text)
    selected_chapter_ids: Mapped[list[str]] = mapped_column(JSON, default=list)
    selected_milestone_ids: Mapped[list[str]] = mapped_column(JSON, default=list)
    snapshot: Mapped[dict[str, Any]] = mapped_column(JSON)
    source_hash: Mapped[str] = mapped_column(String(64), index=True)
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)


class AnnualExport(Base):
    __tablename__ = "annual_exports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    collection_id: Mapped[str] = mapped_column(String(36), ForeignKey("annual_collections.id"), index=True)
    status: Mapped[str] = mapped_column(String(24), default="pending", index=True)
    renderer_version: Mapped[str] = mapped_column(String(40))
    facts_authority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    facts_schema_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    source_fact_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source_fact_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source_pipeline_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    generation_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    asset_relative_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    page_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SegmentReanchorRevision(Base):
    """Auxiliary manual identity branch; the parent automatic record is immutable."""
    __tablename__ = "segment_reanchor_revisions"
    __table_args__ = (
        UniqueConstraint("analysis_id", "revision"),
        UniqueConstraint("analysis_id", "idempotency_key"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    analysis_id: Mapped[str] = mapped_column(ForeignKey("analyses.id"), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    parent_revision: Mapped[int] = mapped_column(Integer)
    idempotency_key: Mapped[str] = mapped_column(String(100))
    payload_digest: Mapped[str] = mapped_column(String(64))
    preview_digest: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(24), default="submitted")
    selection: Mapped[dict[str, Any]] = mapped_column(JSON)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ManualPoseDiagnostic(Base):
    __tablename__ = "manual_pose_diagnostics"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    analysis_id: Mapped[str] = mapped_column(ForeignKey("analyses.id"), index=True)
    run_key_digest: Mapped[str] = mapped_column(String(64), unique=True)
    payload_digest: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(32))
    evidence: Mapped[dict[str, Any]] = mapped_column(JSON)
    jpeg: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
