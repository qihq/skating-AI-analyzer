import axios, { AxiosError, type AxiosResponse } from "axios";

export type AnalysisStatus =
  | "pending"
  | "processing"
  | "extracting_frames"
  | "awaiting_target_selection"
  | "analyzing"
  | "generating_report"
  | "completed"
  | "failed"
  | "media_only";
export type MediaStatus = "pending" | "processing" | "ready" | "partial" | "failed";
export type IssueSeverity = "high" | "medium" | "low";
export type AvatarType = "zodiac_rat" | "zodiac_tiger" | "emoji";
export type MemoryExpiryPreset = "1m" | "3m" | "never";
export type AnalysisErrorCode =
  | "VIDEO_DECODE_FAILED"
  | "FRAME_EXTRACT_FAILED"
  | "AI_API_TIMEOUT"
  | "AI_API_AUTH_ERROR"
  | "AI_API_QUOTA_EXCEEDED"
  | "AI_API_CONTENT_FILTER"
  | "AI_RESPONSE_PARSE_FAIL"
  | "REPORT_SAVE_FAILED"
  | "TARGET_BBOX_INVALID"
  | "UNKNOWN_ERROR";

export interface ReportIssue {
  category: string;
  description: string;
  severity: IssueSeverity;
  phase?: string | null;
  frames?: string[];
}

export interface ReportImprovement {
  target: string;
  action: string;
}

export interface StructuredReport {
  local_execution?: Record<string, boolean>;
  profile_warning?: string | null;
  source?: string | null;
  technical_conclusion?: string | null;
  summary: string;
  issues: ReportIssue[];
  improvements: ReportImprovement[];
  training_focus: string;
  subscores?: Record<string, number>;
  subscores_source?: "ai_fused" | "biomechanics" | "fallback_reference" | string;
  data_quality?: "good" | "partial" | "poor" | string;
  user_note?: string | null;
  user_note_response?: string | null;
  action_confirmation?: {
    action_family?: string | null;
    confirmed_action?: string | null;
    jump_type?: string | null;
    confidence?: number | null;
    notes?: string | null;
    [key: string]: unknown;
  } | null;
}

export type JumpStageStatus = "candidate" | "unavailable" | "not_implemented" | "not_applicable";
export interface JumpStageEvidence {
  support_frames?: JumpProjectionPoint[];
  support_interval?: { start: number; end: number; time_axis: string; playback_start?: number | null; playback_end?: number | null } | null;
  interval_basis?: string;
  observation_sequences?: { status: string; support_frames: JumpProjectionPoint[]; reason: string }[];
  representative_basis?: string;
  rejected_support?: { frame_id?: string; reason: string }[];
  [key: string]: unknown;
}
export interface JumpStageNode {
  evidence?: JumpStageEvidence;
  status: JumpStageStatus;
  frame_id: string | null;
  timestamp: number | null; // analysis seconds; never player time
  playback_timestamp: number | null;
  source_timestamp?: number | null;
  time_source?: string;
  slow_motion_scale?: number | null;
  source_pts?: number | null;
  source_time_base?: string | null;
  image_ref?: { kind: "analysis_frame"; frame_id: string } | null;
  confidence?: number | null;
  reason: string;
  quality_flags?: string[];
  warnings?: string[];
}
export interface JumpProjectionPoint {
  signals?: Record<string, unknown>;
  frame_id: string;
  pose_index: number;
  x: number;
  y: number;
  segment_id: number;
  continuous_segment: number | string | null;
  identity_id: string | number | null;
  tracker_id: string | number | null;
  event_id: string | null;
  image_ref: { kind: "analysis_frame"; frame_id: string };
  analysis_timestamp: number;
  playback_timestamp: number | null;
  source_timestamp: number | null;
  source_pts: number | null;
  source_time_base: string | null;
  time_source: string;
  geometry: { image_width: number; image_height: number; coordinate_space: string; provenance: string };
  quality: Record<string, unknown>;
}
export interface JumpProjectionSegment { segment_id: number; point_indices: number[]; reason: string }
export interface JumpProjectionSlot { pose_index: number; frame_id?: string; status: string; reason?: string; point_index?: number; segment_id?: number }
export interface JumpMeasurement {
  points?: JumpProjectionPoint[];
  segments?: JumpProjectionSegment[];
  slots?: JumpProjectionSlot[];
  value: number | null;
  status: string;
  unit?: string | null;
  reason: string;
  [key: string]: unknown;
}
export interface BioData {
  jump_stage_contract?: "tal-evidence.v1" | string;
  jump_stages?: Partial<Record<"takeoff" | "pull-in" | "apex" | "rotation" | "landing", JumpStageNode>>;
  jump_measurements?: Record<string, JumpMeasurement>;
  key_frames?: {
    T?: string;
    A?: string;
    L?: string;
  };
  jump_metrics?: {
    air_time_seconds?: number | null;
    estimated_height_cm?: number | null;
    takeoff_speed_mps?: number | null;
    rotation_rps?: number | null;
  };
  jump_metrics_status?: "ok" | "invalid" | string;
  jump_metrics_warning?: string | null;
  profile_warning?: string | null;
  bio_subscores?: Record<string, number>;
  [key: string]: unknown;
}

export interface FusionDiagnostics {
  conflict_level?: "none" | "low" | "medium" | "high" | string;
  downgraded_reasons?: string[];
  needs_human_review?: boolean;
  key_frame_order_invalid?: boolean;
  weighted_fusion?: {
    available?: boolean;
    fusion_version?: string | null;
    conflict_level?: "none" | "low" | "medium" | "high" | string;
    downgraded_reasons?: string[];
  };
  path_a?: Record<string, unknown>;
  path_b?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface CrossValidationData {
  fusion_diagnostics?: FusionDiagnostics;
  conflict_level?: "none" | "low" | "medium" | "high" | string;
  downgraded_reasons?: string[];
  needs_human_review?: boolean;
  auto_eval?: {
    key_frame_order_valid?: boolean | null;
    phase_sequence_valid?: boolean | null;
    data_quality_flags?: string[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface VisionStructuredData {
  data_quality_hint?: "good" | "partial" | "poor" | string;
  fusion_version?: string;
  conflict_level?: "none" | "low" | "medium" | "high" | string;
  quality_flags?: string[];
  [key: string]: unknown;
}

export interface PoseKeypoint {
  id: number;
  name: string;
  x: number;
  y: number;
  z: number;
  visibility: number;
  interpolated?: boolean | null;
  quality?: { source?: string; analysis_usable?: boolean; limb_consistency?: { status?: string; reason?: string } } | null;
  provenance?: "measured" | "smoothed" | "interpolated-display-only" | "missing" | "clipped" | "identity-blocked";
  raw_x?: number | null;
  raw_y?: number | null;
  usable?: boolean;
}

export interface PoseFrame {
  input_binding_valid?: boolean | null;
  image_binding_valid?: boolean | null;
  identity_status?: "identity_confirmed" | "identity_unconfirmed" | null;
  temporal?: { time_source?: string; binding?: Record<string, unknown>; [key: string]: unknown } | null;
  projection_geometry?: Record<string, unknown> | null;
  identity_id?: number | string | null;
  event_id?: string | null;
  frame: string;
  source_frame_index?: number;
  keypoints: PoseKeypoint[];
  target_bbox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null;
  tracking_confidence?: number | null;
  tracking_state?: string | null;
  tracker_state?: string | null;
  identity_state?: "confirmed" | "uncertain" | "lost" | null;
  pose_provenance?: "measured" | "smoothed" | "interpolated-display-only" | "missing" | "clipped" | "identity-blocked" | null;
  source_pts_sec?: number | null;
  pose_quality?: number | null;
  usable_joint_mask?: Record<string, boolean>;
  left_right_assignment_uncertainty?: number | null;
  pose_candidates?: Record<string, unknown>[];
}

export interface PoseGeometry {
  schema_version: "pose-geometry.v1";
  coordinate_space: "sample_normalized";
  sample_width: number;
  sample_height: number;
  content_rect: {x: number; y: number; width: number; height: number};
  source_width: number;
  source_height: number;
  rotation_degrees: 0;
  crop: "none";
  provenance: "saved_metadata_verified_frames";
}

export interface PoseResponse {
  geometry?: PoseGeometry | null;
  geometry_unavailable_reason?: string | null;
  connections: number[][];
  frames: PoseFrame[];
  frame_urls: Record<string, string>;
  frame_timestamps?: Record<string, number>;
  effective_fps?: number | null;
  source_timeline?: SourceTimeline | null;
  pose_diagnostics?: Record<string, unknown> | null;
  pose_availability?: {
    status: "available" | "partial" | "unavailable" | "blocked";
    frame_count: number;
    authoritative_frame_count: number;
    measured_joint_count: number;
    smoothed_joint_count: number;
    interpolated_display_only_count: number;
    missing_joint_count: number;
    identity_blocked_frame_count: number;
    clipped_joint_count: number;
    usable_joint_mask: Record<string, boolean>;
    per_phase_quality: Record<string, number | null>;
    left_right_assignment_uncertainty?: number | null;
    source_method?: string;
    model_fingerprint?: string | null;
  } | null;
}

export type SourceTimelineStatus = "exact" | "approximate_legacy" | "unavailable";
export interface SourceTimelineFrame {
  source_frame_index: number;
  pts_sec: number | null;
  duration_sec: number | null;
  status: "available" | "duplicate_pts" | "gap_after_previous" | "discontinuity" | "timestamp_unavailable";
  gap_before_sec: number;
}
export interface SourceTimeline {
  schema_version: "source-timeline.v1";
  source_video_hash: string;
  duration_sec: number | null;
  width: number;
  height: number;
  rotation_degrees: 0 | 90 | 180 | 270;
  timebase: { numerator: number; denominator: number; average_fps?: number | null; nominal_fps?: number | null; is_vfr: boolean };
  timestamp_status: SourceTimelineStatus;
  frames: SourceTimelineFrame[];
  decode_gaps: Array<{ previous_frame_index: number; next_frame_index: number; previous_pts_sec: number; next_pts_sec: number; missing_duration_sec: number; reason: "dropped_frames" | "timestamp_discontinuity" }>;
  pts_discontinuities: number[];
  fingerprint: string;
}

export interface AnalysisListItem {
  id: string;
  skater_id: string | null;
  session_id: string | null;
  skater_name: string | null;
  skill_category: string | null;
  action_type: string;
  action_subtype: string | null;
  analysis_profile: string | null;
  pipeline_version: string | null;
  status: AnalysisStatus;
  media_status?: MediaStatus | null;
  force_score: number | null;
  note: string | null;
  highlight_quote: string | null;
  quote_speaker: QuoteSpeaker | null;
  created_at: string;
  updated_at: string;
}

export type QuoteSpeaker = "skater" | "parent" | "coach";

export type MediaQuality = "auto" | "original" | "1080p" | "720p" | "480p";

export interface MediaSource {
  quality: Exclude<MediaQuality, "auto">;
  status: "pending" | "processing" | "ready" | "failed" | string;
  width: number | null;
  height: number | null;
  url: string | null;
  filename: string | null;
  error: string | null;
  codec?: string | null;
  source_clock_verified?: boolean;
}

export interface MediaManifest {
  schema_version: string;
  status: "processing" | "ready" | string;
  sources: MediaSource[];
  source_timeline?: SourceTimeline | null;
}

export interface AnalysisDetail extends AnalysisListItem {
  video_path: string;
  media_manifest: MediaManifest | null;
  analysis_available?: boolean;
  analysis_withheld_reason?: string | null;
  vision_raw: string | null;
  vision_structured: VisionStructuredData | null;
  vision_path_a: Record<string, unknown> | null;
  vision_path_b: Record<string, unknown> | null;
  cross_validation: CrossValidationData | null;
  report: StructuredReport | null;
  pose_data: PoseResponse | null;
  bio_data: BioData | null;
  frame_motion_scores: Record<string, unknown> | null;
  video_temporal_diagnostics: VideoTemporalDiagnostics | null;
  pipeline_version: string | null;
  retry_from_stage: string | null;
  processing_timings: Record<string, number> | null;
  processing_logs: AnalysisLogEntry[];
  target_lock: Record<string, unknown> | null;
  target_lock_status: string | null;
  action_window_start: number | null;
  action_window_end: number | null;
  manual_action_window_start: number | null;
  manual_action_window_end: number | null;
  source_duration_sec: number | null;
  input_window_start_sec: number | null;
  input_window_end_sec: number | null;
  input_window_duration_sec: number | null;
  input_window_mode: string | null;
  input_window_truncated: boolean;
  input_window_reason: string | null;
  source_fps: number | null;
  is_slow_motion: boolean;
  skill_node_id: string | null;
  auto_unlocked_skill: string | null;
  error_code: AnalysisErrorCode | null;
  error_detail: string | null;
  error_message: string | null;
  facts_authority?: "legacy" | "v2" | string | null;
  facts_schema_version?: string | null;
  source_fact_hash?: string | null;
  source_fact_revision?: number | null;
  source_pipeline_fingerprint?: string | null;
}

export interface AnalysisChatMessage {
  id: string;
  analysis_id: string;
  role: "user" | "assistant" | string;
  content: string;
  created_at: string;
  provider_id?: string | null;
  provider_name?: string | null;
  model_id?: string | null;
  selected_event_id?: string | null;
  facts_authority?: "legacy" | "v2" | string | null;
  source_fact_hash?: string | null;
}

export interface AnalysisChatResponse {
  message: AnalysisChatMessage;
  messages: AnalysisChatMessage[];
  suggested_action?: {
    kind: "full_video_reanalysis" | string;
    label: string;
    reset_target_lock?: boolean;
    [key: string]: unknown;
  } | null;
}

export interface AnalysisCorrection {
  id: string;
  analysis_id: string;
  kind: "action_label" | "keyframes" | "report_note" | "report_regeneration" | "target_lock" | string;
  payload: Record<string, unknown>;
  rationale: string | null;
  source: "manual" | "chat_suggestion" | string;
  status: "proposed" | "applied" | "dismissed" | string;
  original_snapshot: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  applied_at: string | null;
}

export interface AnalysisCorrectionListResponse {
  corrections: AnalysisCorrection[];
  effective: Record<string, unknown>;
}

export interface AnalysisCorrectionMutationResponse extends AnalysisCorrectionListResponse {
  correction: AnalysisCorrection;
}

export interface AnalysisCorrectionCreatePayload {
  kind: string;
  payload: Record<string, unknown>;
  rationale?: string | null;
  source?: string;
  status?: string;
}

export interface AnalysisChatShareResponse {
  title: string;
  text: string;
  image_payload: {
    analysis_id?: string;
    title?: string;
    score?: number | null;
    summary?: string;
    question?: string;
    answer?: string;
    timeline_items?: {
      index?: number;
      time?: string | null;
      question?: string;
      answer?: string;
      correction_status?: string;
      [key: string]: unknown;
    }[];
    applied_corrections?: string[];
    pending_corrections?: string[];
    report_url?: string;
    [key: string]: unknown;
  };
}

export interface SelectedSemanticFrame {
  frame_id?: string | null;
  timestamp?: number | null;
  phase_code?: string | null;
  phase_label?: string | null;
  key_moment?: string | null;
  selection_reason?: string | null;
  selection_status?: string | null;
  partial_semantic_frame?: boolean | null;
  pre_refine_timestamp?: number | null;
  refinement_method?: string | null;
  refinement_delta_sec?: number | null;
}

export interface VideoTemporalDiagnostics {
  video_ai_model?: string | null;
  video_ai_provider?: string | null;
  video_ai_confidence?: number | null;
  video_ai_ran?: boolean;
  video_ai_video_url?: string | null;
  raw_response_excerpt?: string | null;
  raw_response_length?: number | null;
  raw_response_truncated?: boolean | null;
  parse_error_detail?: string | null;
  timestamp_source?: string | null;
  resolver_source?: string | null;
  resolved_confidence?: number | null;
  selected_semantic_frames?: SelectedSemanticFrame[];
  partial_semantic_frames?: SelectedSemanticFrame[];
  fallback_reason?: string | null;
  quality_flags?: string[];
  retry_rejection_flags?: string[];
  used_semantic_frames?: boolean;
  used_legacy_sampled_frames?: boolean;
}

export interface AnalysisLogEntry {
  timestamp: string;
  stage: string;
  level: string;
  message: string;
  elapsed_s?: number | null;
  retry_from_stage?: string | null;
  error_code?: string | null;
  detail?: string | null;
}

export interface UploadResponse {
  id: string;
  status: AnalysisStatus;
}

export interface TargetCandidate {
  id: string;
  bbox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  confidence: number;
  source: string;
}

export interface TargetBBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TargetPreviewResponse {
  analysis_id: string;
  status: AnalysisStatus | string;
  auto_candidate_id: string | null;
  lock_confidence: number;
  preview_frame: string | null;
  preview_frame_index: number | null;
  preview_frame_url: string | null;
  candidates: TargetCandidate[];
  target_lock_status: string | null;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  percent: number;
}

export interface RetryAnalysisResponse {
  message: string;
}

export interface AnalysisExportResponse {
  text: string;
}

export interface Skater {
  id: string;
  name: string;
  display_name: string;
  avatar_emoji: string;
  avatar_type: AvatarType;
  birth_year: number;
  current_level: string;
  avatar_level: number;
  total_xp: number;
  current_streak: number;
  longest_streak: number;
  last_active_date: string | null;
  is_default: boolean;
  level: string | null;
  notes: string | null;
  created_at: string;
}

export type SkillStatus = "locked" | "attempting" | "in_progress" | "unlocked";

export interface SkillNode {
  id: string;
  chapter: string;
  chapter_order: number;
  stage: number;
  stage_name: string;
  group_name: string;
  name: string;
  emoji: string;
  action_type: string | null;
  xp: number;
  requires: string[];
  status: SkillStatus;
  attempt_count: number;
  best_score: number;
  unlocked_by: string | null;
  unlock_config: Record<string, unknown> | null;
  is_parent_only: boolean;
  unlocked_at: string | null;
  unlock_source: string | null;
  unlock_note: string | null;
  last_analysis_score: number | null;
}

export interface SkillMutationResponse {
  success: boolean;
  skill: SkillNode;
}

export interface LearningPathGroup {
  group_name: string;
  nodes_total: number;
  nodes_unlocked: number;
  nodes: SkillNode[];
}

export interface LearningPathStage {
  stage: number;
  name: string;
  description: string;
  progress_pct: number;
  counts: Record<string, number>;
  groups: LearningPathGroup[];
}

export interface LearningPathResponse {
  stages: LearningPathStage[];
  current_stage: number;
}

export interface SystemInfo {
  version: string;
  db_size_bytes: number;
  uploads_size_bytes: number;
}

export interface StorageStats {
  uploads_mb: number;
  archive_mb: number;
  backups_mb: number;
  total_mb: number;
  archived_count: number;
}

export interface ProviderPublic {
  id: string;
  slot: string;
  name: string;
  provider: string;
  base_url: string;
  model_id: string;
  vision_model: string | null;
  api_key: string;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  v2_role: string;
  fingerprint: string;
}

export interface ProviderUpdatePayload {
  name?: string;
  provider?: string;
  base_url?: string;
  model_id?: string;
  vision_model?: string | null;
  api_key?: string;
  notes?: string | null;
}

export interface ProviderCreatePayload {
  slot: string;
  name: string;
  provider: string;
  base_url: string;
  model_id: string;
  vision_model?: string | null;
  api_key: string;
  notes?: string | null;
}

export interface VisionVoteConfig {
  primary_provider_id: string | null;
  secondary_provider_id: string | null;
  scope: "legacy_vision_only";
  applies_to_v2_fusion: false;
}

export interface ProviderMetricPublic {
  provider: string;
  sample_count: number;
  json_valid_rate: number;
  avg_effective_weight: number;
  conflict_rate: number;
  failure_rate: number;
  recommendation: string | null;
}

export interface AutoEvalSnapshotSummary {
  analysis_id: string;
  created_at: string;
  pipeline_version: string | null;
  analysis_profile: string | null;
  action_type: string;
  auto_eval: {
    key_frame_order_valid?: boolean | null;
    phase_sequence_valid?: boolean | null;
    high_confidence_conflicts?: number | null;
    data_quality_flags?: string[] | null;
    [key: string]: unknown;
  } | null;
  key_frame_candidates: Record<string, unknown> | null;
  fusion_diagnostics: string[];
}

export type DebugRunMode = "local_pose_keyframes" | "video_ai_keyframes";
export type DebugRunStatus = "pending" | "processing" | "awaiting_target_selection" | "completed" | "failed";
export type DebugRunSourceType = "analysis" | "upload";

export interface DebugRunSummary {
  id: string;
  mode: DebugRunMode | string;
  source_type: DebugRunSourceType | string;
  analysis_id: string | null;
  action_type: string;
  action_subtype: string | null;
  analysis_profile: string | null;
  note: string | null;
  status: DebugRunStatus | string;
  summary: Record<string, unknown> | null;
  error_code: string | null;
  created_at: string;
  updated_at: string;
}

export interface DebugRunDetail extends DebugRunSummary {
  video_path: string | null;
  result_json: Record<string, unknown> | null;
  error_detail: string | null;
}

export interface DebugRunCreateResponse {
  id: string;
  status: DebugRunStatus | string;
}

export interface DebugFrameCatalog {
  run_id: string;
  total: number;
  frames: Array<{
    frame_id: string;
    source: "sampled" | "semantic" | "partial";
    timestamp: number | null;
    url: string;
  }>;
}

export interface DebugRunCreatePayload {
  analysisId?: string | null;
  file?: File | null;
  actionType?: string | null;
  actionSubtype?: string | null;
  analysisProfile?: string | null;
  manualActionWindowStartSec?: string | number | null;
  manualActionWindowEndSec?: string | number | null;
  note?: string | null;
}

export interface DebugGoldenLabelPayload {
  skater_id?: string | null;
  action_type?: string | null;
  action_subtype?: string | null;
  analysis_profile?: string | null;
  stratum?: string;
  fps?: number | null;
  keyframes: Record<string, number | null>;
  target_bboxes: Record<string, TargetBBox>;
  tracking_anchors: GoldenTrackingAnchor[];
  action_window_start_sec?: number | null;
  action_window_end_sec?: number | null;
  expected_review_flags: string[];
  notes?: string | null;
}

export interface DebugGoldenLabel extends DebugGoldenLabelPayload {
  id: string;
  video_path: string | null;
  prediction_path: string | null;
  label_path: string | null;
  manifest_path: string | null;
  source_type: string | null;
  source_analysis_id: string | null;
  debug_run_mode: string | null;
  debug_run_status: string | null;
  manifest_schema_version: number;
  exists: boolean;
  revision: number;
  applied_revision: number | null;
  applied_at: string | null;
  label_quality_flags?: string[];
  created_at: string | null;
  updated_at: string | null;
}

export interface ComparisonChange {
  category: string;
  before_severity: IssueSeverity | null;
  after_severity: IssueSeverity | null;
  description: string;
}

export interface CompareDelta {
  key: string;
  label: string;
  before: number | null;
  after: number | null;
  delta: number | null;
  unit: string | null;
  trend: "up" | "down" | "flat" | "unavailable" | string;
  available: boolean;
}

export interface CompareKeyframeSide {
  frame_id: string | null;
  frame_url: string | null;
  timestamp: number | null;
  confidence: number | null;
  source?: string | null;
  phase_label?: string | null;
  selection_reason?: string | null;
  pre_refine_timestamp?: number | null;
  refinement_method?: string | null;
  refinement_delta_sec?: number | null;
  quality_flags?: string[];
  available: boolean;
  missing_reason: string | null;
  source_frame_index?: number | null;
  source_pts?: number | null;
  timing_status?: "exact" | "approximate_legacy" | "unavailable" | string;
}

export interface CompareKeyframePair {
  key: string;
  label: string;
  before: CompareKeyframeSide;
  after: CompareKeyframeSide;
  delta_seconds?: number | null;
  before_offset_seconds?: number | null;
  after_offset_seconds?: number | null;
  relative_delta_seconds?: number | null;
}

export interface CompareVideoSide {
  analysis_id: string;
  video_url: string | null;
  available: boolean;
  missing_reason: string | null;
  action_window_start: number | null;
  action_window_end: number | null;
  action_window_duration: number | null;
  sync_start: number | null;
  sync_duration?: number | null;
  is_slow_motion: boolean;
  source_fps: number | null;
  source_timeline?: SourceTimeline | null;
}

export interface CompareVideoPayload {
  before: CompareVideoSide;
  after: CompareVideoSide;
  sync_mode: string;
  sync_anchor_key?: string | null;
}

export interface CompareVideoAiObservation {
  key: string;
  label: string;
  before: string | null;
  after: string | null;
}

export interface CompareVideoAiChange {
  category: string;
  direction: "improved" | "regressed" | "unchanged" | "uncertain" | string;
  description: string;
  confidence: number | null;
}

export interface CompareVideoAiReport {
  status: string;
  provider: string | null;
  model: string | null;
  before_confidence: number | null;
  after_confidence: number | null;
  before_data_quality: string | null;
  after_data_quality: string | null;
  average_confidence: number | null;
  summary: string;
  observations: CompareVideoAiObservation[];
  changes: CompareVideoAiChange[];
  training_focus: string;
  caveats: string[];
}

export interface CompareQualityPayload {
  before_data_quality: string | null;
  after_data_quality: string | null;
  before_flags: string[];
  after_flags: string[];
  warnings: string[];
  subtype_mismatch?: boolean;
  skill_mismatch?: boolean;
}

export interface CompareFactEvidence {
  schema_version: string;
  left_authority: string | null;
  right_authority: string | null;
  left_source_fact_hash: string | null;
  right_source_fact_hash: string | null;
  left_source_fact_revision?: number | null;
  right_source_fact_revision?: number | null;
  left_source_pipeline_fingerprint?: string | null;
  right_source_pipeline_fingerprint?: string | null;
  event_pairs: Array<{ left_event_id: string | null; right_event_id: string | null }>;
  deltas: Array<Record<string, unknown>>;
  excluded: Array<Record<string, unknown>>;
  authority_mismatch?: boolean;
  profile_mismatch?: boolean;
}

export interface AnalysisCompareResponse {
  analysis_a: AnalysisDetail;
  analysis_b: AnalysisDetail;
  score_delta: number | null;
  summary: {
    improved: ComparisonChange[];
    added: ComparisonChange[];
    unchanged: ComparisonChange[];
  };
  subscore_deltas: CompareDelta[];
  metric_deltas: CompareDelta[];
  keyframe_compare: CompareKeyframePair[];
  video_compare: CompareVideoPayload | null;
  quality: CompareQualityPayload | null;
  ai_narrative: string | null;
  video_ai_report: CompareVideoAiReport | null;
  fact_comparison?: CompareFactEvidence | null;
}

export interface AnalysisComparisonSummary {
  id: string;
  analysis_a_id: string;
  analysis_b_id: string;
  skater_id: string | null;
  skater_name: string | null;
  action_type: string;
  status: "pending" | "processing" | "completed" | "failed" | string;
  score_delta: number | null;
  ai_narrative: string | null;
  error_message: string | null;
  video_ai_status: string | null;
  before_created_at: string | null;
  after_created_at: string | null;
  before_score: number | null;
  after_score: number | null;
  created_at: string;
  updated_at: string;
  facts_authority?: string | null;
  facts_schema_version?: string | null;
  source_fact_hash?: string | null;
  source_fact_revision?: number | null;
  source_pipeline_fingerprint?: string | null;
  generation_fingerprint?: string | null;
}

export interface AnalysisComparisonDetail extends AnalysisComparisonSummary {
  result: AnalysisCompareResponse | null;
  video_ai_json: Record<string, unknown> | null;
}

export interface ProgressPoint {
  id: string;
  created_at: string;
  skater_name?: string | null;
  action_type: string;
  action_subtype?: string | null;
  force_score: number;
  note?: string | null;
  comments?: string | null;
  summary: string;
}

export interface ProgressResponse {
  points: ProgressPoint[];
  stats: {
    total_count: number;
    latest_score: number | null;
    best_score: number | null;
    recent_five_average: number | null;
  };
}

export interface TrainingPlanSession {
  id: string;
  title: string;
  duration: string;
  description: string;
  is_office_trainable: boolean;
  completed: boolean;
  related_issue?: string | null;
  parent_tip?: string | null;
}

export interface TrainingDay {
  day: number;
  theme: string;
  sessions: TrainingPlanSession[];
}

export interface TrainingPlanPayload {
  title: string;
  focus_skill: string;
  days: TrainingDay[];
  generation_source?: "ai" | "fallback" | string | null;
  generation_status?: "ai" | "fallback" | "generating" | string | null;
  generation_note?: string | null;
}

export interface TrainingPlanDetail {
  id: string;
  analysis_id: string;
  skater_id: string;
  plan_json: TrainingPlanPayload;
  created_at: string;
  facts_authority?: "legacy" | "v2" | null;
  facts_schema_version?: string | null;
  source_fact_hash?: string | null;
  source_fact_revision?: number | null;
  source_pipeline_fingerprint?: string | null;
  generation_fingerprint?: string | null;
  source_updated?: boolean;
}

export interface ArchiveResponse {
  stats: {
    total_records: number;
    recent_7days: number;
    current_streak: number;
    monthly_sessions: number;
  };
  timeline: Array<{
    id: string;
    created_at: string;
    status: AnalysisStatus;
    skater_id?: string | null;
    skater_name?: string | null;
    skater_avatar_type?: Skater["avatar_type"] | null;
    skater_avatar_emoji?: Skater["avatar_emoji"] | null;
    entry_type: string;
    skill_category: string | null;
    action_type: string;
    action_subtype?: string | null;
    skill_node_id?: string | null;
    force_score: number | null;
    report_snippet: string;
    analysis_id: string;
    session_id: string | null;
    session_date: string | null;
    session_location: string | null;
    session_type: string | null;
    session_duration_minutes: number | null;
  }>;
  limit?: number | null;
  offset?: number;
  has_more?: boolean;
}

export type MilestoneVerification = "system_detected" | "parent_confirmed" | "coach_confirmed";

export interface GrowthFocus {
  label: string;
  source_analysis_id: string;
  quality: string;
  excluded_reason?: string | null;
}

export interface GrowthMilestone {
  id: string;
  occurred_at: string;
  type: string;
  title: string;
  note: string | null;
  verification: MilestoneVerification;
  source_skill_id: string;
  source_analysis_ids: string[];
  evidence_quality: string;
}

export interface GrowthSummary {
  schema_version: 1;
  skater_id: string;
  as_of: string;
  lesson_count: number;
  completed_analysis_count: number;
  current_month_analysis_count: number;
  milestone_count: number;
  latest_analysis_id: string | null;
  current_focus: GrowthFocus | null;
  metric_definitions: Record<string, string>;
  recent_milestones: GrowthMilestone[];
}

export interface SessionPayload {
  session_date: string;
  location: string;
  session_type: string;
  duration_minutes: number | null;
  coach_present: boolean;
  note: string | null;
}

export interface TrainingSessionRecord extends SessionPayload {
  id: string;
  skater_id: string;
  created_at: string;
}

export interface TrainingSessionDetail extends TrainingSessionRecord {
  analyses: AnalysisListItem[];
}

export interface SnowballMemory {
  id: string;
  skater_id: string;
  title: string;
  content: string;
  category: string;
  is_pinned: boolean;
  expires_at: string | null;
  is_expired: boolean;
  created_at: string;
  updated_at: string;
}

export interface SnowballMemoryPayload {
  title: string;
  content: string;
  category: string;
  is_pinned: boolean;
  expires_at: string | null;
}

export interface MemorySuggestion {
  id: string;
  analysis_id: string;
  skater_id: string;
  suggestions: Array<Record<string, unknown>>;
  is_reviewed: boolean;
  created_at: string;
}

export interface SnowballChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface SnowballChatResponse {
  reply: string;
}

export interface HasPinResponse {
  has_pin: boolean;
  pin_length: number;
}

export interface VerifyPinResponse {
  valid: boolean;
}

export interface ChangePinResponse {
  success: boolean;
  reason?: string | null;
}

export interface BackupFile {
  filename: string;
  size_bytes: number;
  created_at: string;
}

export interface BackupActionResponse {
  success: boolean;
  detail: string;
  filename: string;
}

export interface ApiConnectionTestResponse {
  status: "ok" | "error";
  latency_ms: number | null;
  error_code: AnalysisErrorCode | null;
  message: string | null;
  failed_stage: string | null;
}

export interface PoseRuntimeStatus {
  mode: string;
  configured: boolean;
  model_path: string | null;
  model_exists: boolean;
  num_poses: number;
  reason: string;
  source_method?: string;
  model_hash?: string | null;
  model_version?: string | null;
  legacy_use?: boolean;
  v2_use?: boolean;
  dependent_artifact_invalidation?: string;
  active?: boolean;
  fallback?: boolean;
}

export interface PersonTrackerRuntimeStatus {
  mode: string;
  configured: boolean;
  model_path: string;
  model_exists: boolean;
  mounted_default_path: string;
  mounted_default_exists: boolean;
  env_var: string;
  source: string;
  reason: string;
  dependencies_ready?: boolean;
  dependency_status?: Record<string, boolean>;
  dependency_errors?: Record<string, string>;
}

export const apiClient = axios.create({
  baseURL: "/api",
  timeout: 600000,
});

function isUploadResponsePayload(value: unknown): value is UploadResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { id?: unknown }).id === "string" &&
    (value as { id: string }).id.trim().length > 0 &&
    typeof (value as { status?: unknown }).status === "string" &&
    (value as { status: string }).status.length > 0
  );
}

function createUploadHttpError(status: number, data: unknown, request: XMLHttpRequest, message?: string) {
  const response = {
    data,
    status,
    statusText: request.statusText || "",
    headers: {},
    config: {},
  } as unknown as AxiosResponse;

  const error = new AxiosError(
    message ?? `Request failed with status code ${status}`,
    status >= 400 && status < 500 ? "ERR_BAD_REQUEST" : "ERR_BAD_RESPONSE",
    undefined,
    request,
    response,
  );
  (error as AxiosError & { status?: number }).status = status;
  return error;
}

function createUploadTransportError(message: string, code: string, request: XMLHttpRequest) {
  return new AxiosError(message, code, undefined, request);
}

export function uploadAnalysis(
  formData: FormData,
  options?: {
    onProgress?: (progress: UploadProgress) => void;
    signal?: AbortSignal;
  },
) {
  return new Promise<UploadResponse>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const url = `${apiClient.defaults.baseURL ?? ""}/analysis/upload`;

    request.open("POST", url, true);
    request.timeout = typeof apiClient.defaults.timeout === "number" ? apiClient.defaults.timeout : 600000;
    request.withCredentials = apiClient.defaults.withCredentials ?? false;
    request.responseType = "json";

    request.upload.onprogress = (event) => {
      if (!event.lengthComputable || !options?.onProgress) {
        return;
      }
      const total = event.total;
      const loaded = Math.min(event.loaded, total);
      options.onProgress({
        loaded,
        total,
        percent: total > 0 ? Math.round((loaded / total) * 100) : 0,
      });
    };

    request.onload = () => {
      // In JSON mode non-JSON/empty bodies are null; responseText is unavailable.
      const responseData: unknown = request.response;
      if (request.status >= 200 && request.status < 300) {
        if (isUploadResponsePayload(responseData)) {
          resolve(responseData);
          return;
        }

        // A 2xx body that cannot be read as an upload response must not be
        // reported as success: callers rely on response.id.
        reject(
          createUploadHttpError(
            request.status,
            responseData,
            request,
            `Upload response for status ${request.status} is missing an analysis id or status`,
          ),
        );
        return;
      }

      reject(createUploadHttpError(request.status, responseData, request));
    };

    request.onerror = () => {
      reject(createUploadTransportError("Network Error", "ERR_NETWORK", request));
    };

    request.ontimeout = () => {
      reject(createUploadTransportError("Timeout", "ECONNABORTED", request));
    };

    if (options?.signal) {
      if (options.signal.aborted) {
        request.abort();
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }

      options.signal.addEventListener(
        "abort",
        () => {
          request.abort();
          reject(new DOMException("Aborted", "AbortError"));
        },
        { once: true },
      );
    }

    request.send(formData);
  });
}

export async function fetchAnalysis(id: string, options?: { isParentRequest?: boolean }) {
  const response = await apiClient.get<AnalysisDetail>(`/analysis/${id}`, {
    params: options?.isParentRequest ? { is_parent_request: true } : undefined,
  });
  return response.data;
}

export async function fetchAnalysisMedia(id: string) {
  const response = await apiClient.get<MediaManifest>(`/analysis/${id}/media`);
  return response.data;
}

export async function retryAnalysis(
  id: string,
  options?: {
    retryFrom?: string | null;
    resetTargetLock?: boolean;
    forceKeyframeRefresh?: boolean;
    manualActionWindowStartSec?: number | null;
    manualActionWindowEndSec?: number | null;
  },
) {
  const response = await apiClient.post<RetryAnalysisResponse>(`/analysis/${id}/retry`, undefined, {
    params: {
      retry_from: options?.retryFrom || undefined,
      reset_target_lock: options?.resetTargetLock || undefined,
      force_keyframe_refresh: options?.forceKeyframeRefresh || undefined,
      manual_action_window_start_sec: options?.manualActionWindowStartSec ?? undefined,
      manual_action_window_end_sec: options?.manualActionWindowEndSec ?? undefined,
    },
  });
  return response.data;
}

export async function rerunVideoAIKeyframes(id: string) {
  const response = await apiClient.post<AnalysisCorrectionMutationResponse>(`/analysis/${id}/chat/video-keyframes-rerun`);
  return response.data;
}

export async function exportAnalysis(id: string) {
  const response = await apiClient.post<string>(`/analysis/${id}/export`, undefined, {
    responseType: "text",
  });
  return {
    text: response.data,
  } satisfies AnalysisExportResponse;
}

export async function deleteAnalysis(id: string, parentPin: string) {
  await apiClient.delete(`/analysis/${id}`, {
    headers: {
      "X-Parent-Pin": parentPin,
    },
  });
}

export async function fetchAnalysisPose(id: string) {
  const response = await apiClient.get<PoseResponse>(`/analysis/${id}/pose`);
  return response.data;
}

export async function fetchAnalysisChatMessages(id: string) {
  const response = await apiClient.get<AnalysisChatMessage[]>(`/analysis/${id}/chat/messages`);
  return response.data;
}

export async function sendAnalysisChatMessage(id: string, message: string, providerId?: string | null, selectedEventId?: string | null) {
  const response = await apiClient.post<AnalysisChatResponse>(`/analysis/${id}/chat`, {
    message,
    provider_id: providerId || null,
    selected_event_id: selectedEventId || null,
  });
  return response.data;
}

export async function fetchAnalysisCorrections(id: string) {
  const response = await apiClient.get<AnalysisCorrectionListResponse>(`/analysis/${id}/corrections`);
  return response.data;
}

export async function createAnalysisCorrection(id: string, payload: AnalysisCorrectionCreatePayload) {
  const response = await apiClient.post<AnalysisCorrectionMutationResponse>(`/analysis/${id}/corrections`, payload);
  return response.data;
}

export async function applyAnalysisCorrection(id: string, correctionId: string) {
  const response = await apiClient.post<AnalysisCorrectionMutationResponse>(`/analysis/${id}/corrections/${correctionId}/apply`);
  return response.data;
}

export async function dismissAnalysisCorrection(id: string, correctionId: string) {
  const response = await apiClient.post<AnalysisCorrectionMutationResponse>(`/analysis/${id}/corrections/${correctionId}/dismiss`);
  return response.data;
}

export async function regenerateReportFromCorrections(id: string) {
  const response = await apiClient.post<AnalysisCorrectionMutationResponse>(`/analysis/${id}/corrections/regenerate-report`);
  return response.data;
}

export async function shareAnalysisChat(id: string, options?: { message_ids?: string[]; include_pending_corrections?: boolean }) {
  const response = await apiClient.post<AnalysisChatShareResponse>(`/analysis/${id}/chat/share`, options ?? {});
  return response.data;
}

export async function fetchTargetPreview(id: string) {
  const response = await apiClient.get<TargetPreviewResponse>(`/analysis/${id}/target-preview`);
  return response.data;
}

export async function confirmTargetLock(
  id: string,
  payload: { candidate_id?: string | null; x?: number; y?: number; manual_bbox?: TargetBBox | null },
) {
  const response = await apiClient.post<AnalysisDetail>(`/analysis/${id}/target-lock`, payload);
  return response.data;
}

export async function fetchAnalyses(params?: { action_type?: string; skater_id?: string; limit?: number; offset?: number }) {
  const response = await apiClient.get<AnalysisListItem[] | { value?: AnalysisListItem[]; items?: AnalysisListItem[]; analyses?: AnalysisListItem[] }>("/analysis/", { params });
  const data = response.data;
  if (Array.isArray(data)) {
    return data;
  }
  return data.value ?? data.items ?? data.analyses ?? [];
}

export async function fetchAnalysisCompare(idA: string, idB: string) {
  const response = await apiClient.get<AnalysisCompareResponse>("/analysis/compare", {
    params: { id_a: idA, id_b: idB, _ts: Date.now() },
  });
  return response.data;
}

export async function createAnalysisComparison(idA: string, idB: string) {
  const response = await apiClient.post<AnalysisComparisonDetail>("/analysis/comparisons", {
    id_a: idA,
    id_b: idB,
  });
  return response.data;
}

export async function fetchAnalysisComparisons(params?: {
  skater_id?: string;
  action_type?: string;
  status?: string;
  limit?: number;
  offset?: number;
}) {
  const response = await apiClient.get<AnalysisComparisonSummary[]>("/analysis/comparisons", { params });
  return response.data;
}

export async function fetchAnalysisComparison(id: string) {
  const response = await apiClient.get<AnalysisComparisonDetail>(`/analysis/comparisons/${id}`, {
    params: { _ts: Date.now() },
  });
  return response.data;
}

export async function retryAnalysisComparison(id: string) {
  const response = await apiClient.post<AnalysisComparisonDetail>(`/analysis/comparisons/${id}/retry`);
  return response.data;
}

export async function fetchProgress(params?: { action_type?: string; skater_id?: string }) {
  const response = await apiClient.get<ProgressResponse>("/analysis/progress", { params });
  return response.data;
}

export async function createPlan(analysisId: string, options?: { force?: boolean }) {
  const response = await apiClient.post<TrainingPlanDetail>(`/analysis/${analysisId}/plan`, null, {
    params: options?.force ? { force: true } : undefined,
  });
  return response.data;
}

export async function fetchAnalysisPlan(analysisId: string) {
  const response = await apiClient.get<TrainingPlanDetail>(`/analysis/${analysisId}/plan`);
  return response.data;
}

export async function fetchPlan(planId: string) {
  const response = await apiClient.get<TrainingPlanDetail>(`/plan/${planId}`);
  return response.data;
}

export async function fetchLatestPlanForSkater(skaterId: string) {
  const response = await apiClient.get<TrainingPlanDetail>(`/plan/skater/${skaterId}/latest`);
  return response.data;
}

export async function updatePlanSession(planId: string, sessionId: string, completed: boolean) {
  const response = await apiClient.patch<TrainingPlanDetail>(`/plan/${planId}/session/${sessionId}`, {
    completed,
  });
  return response.data;
}

export async function extendPlan(planId: string, completed_days: number[]) {
  const response = await apiClient.post<TrainingPlanDetail>(`/plan/${planId}/extend`, {
    completed_days,
  });
  return response.data;
}

export async function fetchSkaters() {
  const response = await apiClient.get<Skater[]>("/skaters/");
  return response.data;
}

export async function fetchArchive(skaterId: string, params?: { limit?: number; offset?: number }) {
  const response = await apiClient.get<ArchiveResponse>(`/skaters/${skaterId}/archive`, { params });
  return response.data;
}

export async function fetchGrowthSummary(skaterId: string, milestoneLimit = 8): Promise<GrowthSummary> {
  const response = await apiClient.get<GrowthSummary>(`/skaters/${skaterId}/growth-summary`, {
    params: { milestone_limit: milestoneLimit },
  });
  return response.data;
}

export async function fetchArchiveSummary(params?: { limit?: number; offset?: number; skater_id?: string | null }) {
  const response = await apiClient.get<ArchiveResponse>("/skaters/archive", { params });
  return response.data;
}

export async function fetchTrainingSessions(skaterId: string) {
  const response = await apiClient.get<TrainingSessionRecord[]>(`/skaters/${skaterId}/sessions`);
  return response.data;
}

export async function createTrainingSession(skaterId: string, payload: SessionPayload) {
  const response = await apiClient.post<TrainingSessionRecord>(`/skaters/${skaterId}/sessions`, payload);
  return response.data;
}

export async function fetchTrainingSession(sessionId: string) {
  const response = await apiClient.get<TrainingSessionDetail>(`/sessions/${sessionId}`);
  return response.data;
}

export async function updateTrainingSession(sessionId: string, payload: Partial<SessionPayload>) {
  const response = await apiClient.patch<TrainingSessionRecord>(`/sessions/${sessionId}`, payload);
  return response.data;
}

export async function deleteTrainingSession(sessionId: string) {
  const response = await apiClient.delete<{ success: boolean }>(`/sessions/${sessionId}`);
  return response.data;
}

export async function updateAnalysisSession(analysisId: string, sessionId: string | null) {
  const response = await apiClient.patch<AnalysisDetail>(`/analysis/${analysisId}/session`, { session_id: sessionId });
  return response.data;
}

export async function updateAnalysisNote(analysisId: string, note: string | null) {
  const response = await apiClient.patch<AnalysisDetail>(`/analysis/${analysisId}/note`, { note });
  return response.data;
}

export async function fetchTrialCapabilities() {
  const { data } = await apiClient.get<{ profile: string; video_upload: boolean }>("/trial");
  return data;
}

export async function fetchHasPin() {
  const response = await apiClient.get<HasPinResponse>("/auth/has-pin");
  return response.data;
}

export async function setupPin(pin: string) {
  const response = await apiClient.post<HasPinResponse>("/auth/setup-pin", { pin });
  return response.data;
}

export async function verifyPin(pin: string) {
  const response = await apiClient.post<VerifyPinResponse>("/auth/verify-pin", { pin });
  return response.data;
}

export async function changePin(oldPin: string, newPin: string) {
  const response = await apiClient.post<ChangePinResponse>("/auth/change-pin", {
    old_pin: oldPin,
    new_pin: newPin,
  });
  return response.data;
}

export async function fetchSkaterSkills(skaterId: string) {
  const response = await apiClient.get<SkillNode[]>(`/skaters/${skaterId}/skills`);
  return response.data;
}

export async function fetchLearningPath(skaterId: string) {
  const response = await apiClient.get<LearningPathResponse>(`/skaters/${skaterId}/learning-path`);
  return response.data;
}

export async function unlockSkaterSkill(skaterId: string, skillId: string, note?: string) {
  const response = await apiClient.post<SkillMutationResponse>(`/skaters/${skaterId}/skills/${skillId}/unlock`, { note });
  return response.data;
}

export async function lockSkaterSkill(skaterId: string, skillId: string) {
  const response = await apiClient.post<SkillMutationResponse>(`/skaters/${skaterId}/skills/${skillId}/lock`);
  return response.data;
}

export async function updateSkater(
  skaterId: string,
  payload: { display_name?: string; avatar_emoji?: string; birth_year?: number },
) {
  const response = await apiClient.patch<Skater>(`/skaters/${skaterId}`, payload);
  return response.data;
}

function parentHeaders(parentPin: string) { return { headers: { "X-Parent-Pin": parentPin } }; }

export async function fetchProviders(parentPin: string) {
  const response = await apiClient.get<ProviderPublic[]>("/providers/", parentHeaders(parentPin));
  return response.data;
}

export async function fetchVisionVoteConfig(parentPin: string) {
  const response = await apiClient.get<VisionVoteConfig>("/providers/vision-vote/config", parentHeaders(parentPin));
  return response.data;
}

export async function fetchProviderMetrics(parentPin: string, params?: { days?: number; analysis_profile?: string | null }) {
  const response = await apiClient.get<ProviderMetricPublic[]>("/providers/metrics", {
    ...parentHeaders(parentPin),
    params: {
      days: params?.days ?? 30,
      analysis_profile: params?.analysis_profile ?? undefined,
    },
  });
  return response.data;
}

export async function fetchAutoEvalSnapshots(parentPin: string, params?: {
  limit?: number;
  analysis_profile?: string | null;
  action_type?: string | null;
}) {
  const response = await apiClient.get<AutoEvalSnapshotSummary[]>("/analysis/auto-eval/snapshots", {
    ...parentHeaders(parentPin),
    params: {
      limit: params?.limit ?? 50,
      analysis_profile: params?.analysis_profile ?? undefined,
      action_type: params?.action_type ?? undefined,
    },
  });
  return response.data;
}

export async function fetchDebugRuns(params?: { limit?: number }) {
  const response = await apiClient.get<DebugRunSummary[]>("/debug/runs", {
    params: { limit: params?.limit ?? 50 },
  });
  return response.data;
}

export async function fetchDebugRun(id: string) {
  const response = await apiClient.get<DebugRunDetail>(`/debug/runs/${id}`);
  return response.data;
}

export async function fetchDebugFrameCatalog(id: string) {
  const response = await apiClient.get<DebugFrameCatalog>(`/debug/runs/${id}/frame-catalog`);
  return response.data;
}

export async function deleteDebugRun(id: string) {
  await apiClient.delete(`/debug/runs/${id}`);
}

export async function fetchDebugGoldenLabel(id: string) {
  const response = await apiClient.get<DebugGoldenLabel>(`/debug/runs/${id}/golden-label`);
  return response.data;
}

export async function saveDebugGoldenLabel(id: string, payload: DebugGoldenLabelPayload) {
  const response = await apiClient.put<DebugGoldenLabel>(`/debug/runs/${id}/golden-label`, payload);
  return response.data;
}

export interface GoldenTrackingAnchor {
  anchor_id?: string | null;
  timestamp_sec: number;
  source_frame_id: string;
  bbox: TargetBBox;
}

export interface GoldenOverrideApplyResponse {
  analysis_id: string;
  status: string;
  retry_from_stage: string;
  applied_revision: number;
  report_path: string;
  already_processing: boolean;
}

export async function ensureGoldenAnalysisDebugRun(analysisId: string) {
  const response = await apiClient.post<DebugRunCreateResponse>(`/debug/golden/analyses/${analysisId}/debug-run`);
  return response.data;
}

export async function applyGoldenOverridesAndRetry(analysisId: string, debugRunId: string, labelRevision: number) {
  const response = await apiClient.post<GoldenOverrideApplyResponse>(
    `/analysis/${analysisId}/golden-overrides/apply-and-retry`,
    { debug_run_id: debugRunId, label_revision: labelRevision },
  );
  return response.data;
}

export async function removeGoldenOverrides(analysisId: string) {
  const response = await apiClient.delete<RetryAnalysisResponse>(`/analysis/${analysisId}/golden-overrides`);
  return response.data;
}

function buildDebugRunFormData(payload: DebugRunCreatePayload) {
  const formData = new FormData();
  if (payload.analysisId) {
    formData.append("analysis_id", payload.analysisId);
  }
  if (payload.file) {
    formData.append("file", payload.file);
  }
  if (payload.actionType) {
    formData.append("action_type", payload.actionType);
  }
  if (payload.actionSubtype) {
    formData.append("action_subtype", payload.actionSubtype);
  }
  if (payload.analysisProfile) {
    formData.append("analysis_profile", payload.analysisProfile);
  }
  if (payload.manualActionWindowStartSec != null && payload.manualActionWindowEndSec != null) {
    formData.append("manual_action_window_start_sec", String(payload.manualActionWindowStartSec));
    formData.append("manual_action_window_end_sec", String(payload.manualActionWindowEndSec));
  }
  if (payload.note) {
    formData.append("note", payload.note);
  }
  return formData;
}

export async function createLocalDebugRun(payload: DebugRunCreatePayload) {
  const response = await apiClient.post<DebugRunCreateResponse>("/debug/runs/local-pose-keyframes", buildDebugRunFormData(payload));
  return response.data;
}

export async function createVideoAiDebugRun(payload: DebugRunCreatePayload) {
  const response = await apiClient.post<DebugRunCreateResponse>("/debug/runs/video-ai-keyframes", buildDebugRunFormData(payload));
  return response.data;
}

export async function confirmDebugTargetLock(
  id: string,
  payload: { candidate_id?: string | null; x?: number; y?: number; manual_bbox?: TargetBBox | null },
) {
  const response = await apiClient.post<DebugRunCreateResponse>(`/debug/runs/${id}/target-lock`, payload);
  return response.data;
}

export async function updateVisionVoteConfig(payload: VisionVoteConfig, parentPin: string) {
  const response = await apiClient.put<VisionVoteConfig>("/providers/vision-vote/config", payload, parentHeaders(parentPin));
  return response.data;
}

export async function createProvider(payload: ProviderCreatePayload, parentPin: string) {
  const response = await apiClient.post<ProviderPublic>("/providers/", payload, parentHeaders(parentPin));
  return response.data;
}

export async function activateProvider(providerId: string, parentPin: string) {
  const response = await apiClient.patch<ProviderPublic>(`/providers/${providerId}/activate`, undefined, parentHeaders(parentPin));
  return response.data;
}

export async function updateProvider(providerId: string, payload: ProviderUpdatePayload, parentPin: string) {
  const response = await apiClient.patch<ProviderPublic>(`/providers/${providerId}`, payload, parentHeaders(parentPin));
  return response.data;
}

export async function testProvider(providerId: string, parentPin: string) {
  const response = await apiClient.post<{ success: boolean; detail: string }>(`/providers/${providerId}/test`, undefined, parentHeaders(parentPin));
  return response.data;
}

export async function deleteProvider(providerId: string, parentPin: string) {
  await apiClient.delete(`/providers/${providerId}`, parentHeaders(parentPin));
}

export async function fetchMemories(skaterId: string) {
  const response = await apiClient.get<SnowballMemory[]>(`/skaters/${skaterId}/memories`);
  return response.data;
}

export async function createMemory(skaterId: string, payload: SnowballMemoryPayload, parentPin: string) {
  const response = await apiClient.post<SnowballMemory>(`/skaters/${skaterId}/memories`, payload, parentHeaders(parentPin));
  return response.data;
}

export async function updateMemory(skaterId: string, memoryId: string, payload: Partial<SnowballMemoryPayload>, parentPin: string) {
  const response = await apiClient.patch<SnowballMemory>(`/skaters/${skaterId}/memories/${memoryId}`, payload, parentHeaders(parentPin));
  return response.data;
}

export async function deleteMemory(skaterId: string, memoryId: string, parentPin: string) {
  await apiClient.delete(`/skaters/${skaterId}/memories/${memoryId}`, parentHeaders(parentPin));
}

export async function toggleMemoryPin(skaterId: string, memoryId: string, isPinned: boolean | undefined, parentPin: string) {
  const response = await apiClient.patch<SnowballMemory>(`/skaters/${skaterId}/memories/${memoryId}/pin`, {
    is_pinned: isPinned,
  }, parentHeaders(parentPin));
  return response.data;
}

export async function fetchMemorySuggestions(skaterId: string) {
  const response = await apiClient.get<MemorySuggestion[]>(`/skaters/${skaterId}/memory-suggestions`);
  return response.data;
}

export async function applyMemorySuggestions(skaterId: string, suggestionId: string, acceptedIndices: number[], parentPin: string) {
  const response = await apiClient.post<SnowballMemory[]>(`/skaters/${skaterId}/memory-suggestions/apply`, {
    suggestion_id: suggestionId,
    accepted_indices: acceptedIndices,
  }, parentHeaders(parentPin));
  return response.data;
}

export async function dismissMemorySuggestion(skaterId: string, suggestionId: string, parentPin: string) {
  const response = await apiClient.patch<MemorySuggestion>(`/skaters/${skaterId}/memory-suggestions/${suggestionId}/dismiss`, undefined, parentHeaders(parentPin));
  return response.data;
}

export async function chatWithSnowball(payload: {
  skater_id?: string | null;
  message: string;
  history: SnowballChatMessage[];
}) {
  const response = await apiClient.post<SnowballChatResponse>("/snowball/chat", payload);
  return response.data;
}

export async function fetchSystemInfo() {
  const response = await apiClient.get<SystemInfo>("/system/info");
  return response.data;
}

export async function fetchStorageStats() {
  const response = await apiClient.get<StorageStats>("/admin/storage-stats");
  return response.data;
}

export async function testActiveApiConnection() {
  const response = await apiClient.get<ApiConnectionTestResponse>("/settings/test-api");
  return response.data;
}

export async function fetchPoseRuntimeStatus() {
  const response = await apiClient.get<PoseRuntimeStatus>("/settings/pose-runtime");
  return response.data;
}

export async function fetchPersonTrackerRuntimeStatus() {
  const response = await apiClient.get<PersonTrackerRuntimeStatus>("/settings/person-tracker-runtime");
  return response.data;
}

export async function fetchBackups() {
  const response = await apiClient.get<{ items: BackupFile[] }>("/admin/backups");
  return response.data.items;
}

export async function createBackup(label?: string) {
  const response = await apiClient.post<BackupActionResponse>("/admin/backups", { label: label || null });
  return response.data;
}

export async function restoreBackup(filename: string) {
  const response = await apiClient.post<BackupActionResponse>("/admin/backups/restore", { filename });
  return response.data;
}

export interface MonthlyFact {
  id: string;
  kind: "count" | "metric" | "milestone" | "observation" | "focus" | "quote";
  text?: string;
  value?: number;
  metric?: string;
  label?: string;
  unit?: string;
  action_subtype?: string | null;
  before?: number;
  after?: number;
  sample_count?: number;
  verification?: string;
  skill_id?: string;
  category?: string;
  occurrence_count?: number;
  speaker?: QuoteSpeaker | null;
  source_analysis_ids?: string[];
  source_analysis_id?: string;
}

export interface MonthlyFactSnapshot {
  schema_version: string;
  skater_id: string;
  year_month: string;
  generated_at: string;
  coverage: { sessions: number; completed_analyses: number; comparable_metrics: number };
  facts: MonthlyFact[];
  source_analysis_ids: string[];
  source_session_ids: string[];
  source_skill_ids: string[];
  quality_flags: string[];
  representative_frames: {
    analysis_id: string;
    frame_id: string;
    timestamp: number;
    phase: string;
    evidence_source: string;
  }[];
}

export type MonthlyChapterStatus = "facts_ready" | "generated" | "published" | "stale";

export interface MonthlyChapter {
  id: string;
  skater_id: string;
  year_month: string;
  revision: number;
  title?: string;
  parent_revision_id?: string | null;
  status: MonthlyChapterStatus;
  fact_snapshot: MonthlyFactSnapshot;
  source_hash: string;
  generated_payload: Record<string, unknown> | null;
  draft_text: string | null;
  final_text: string | null;
  quality_flags: string[];
  representative_frames: MonthlyFactSnapshot["representative_frames"];
  created_at: string;
  updated_at: string;
  published_at: string | null;
  deleted_at?: string | null;
}

export async function createMonthlyChapterFacts(skaterId: string, yearMonth: string, parentPin: string): Promise<MonthlyChapter> {
  const response = await apiClient.post<MonthlyChapter>(`/growth/skaters/${skaterId}/chapters/${yearMonth}/facts`, null, parentHeaders(parentPin));
  return response.data;
}

export async function generateMonthlyChapter(chapterId: string, parentPin: string): Promise<MonthlyChapter> {
  const response = await apiClient.post<MonthlyChapter>(`/growth/chapters/${chapterId}/generate`, null, parentHeaders(parentPin));
  return response.data;
}

export async function fetchMonthlyChapters(skaterId: string, yearMonth?: string, recycled = false): Promise<MonthlyChapter[]> {
  const response = await apiClient.get<MonthlyChapter[]>(`/growth/skaters/${skaterId}/chapters`, {
    params: { ...(yearMonth ? { year_month: yearMonth } : {}), recycled },
  });
  return response.data;
}

export async function fetchMonthlyChapter(chapterId: string): Promise<MonthlyChapter> {
  const response = await apiClient.get<MonthlyChapter>(`/growth/chapters/${chapterId}`);
  return response.data;
}

export async function patchMonthlyChapter(chapterId: string, finalText: string, title: string | undefined, parentPin: string): Promise<MonthlyChapter> {
  const response = await apiClient.patch<MonthlyChapter>(`/growth/chapters/${chapterId}`, { final_text: finalText, ...(title !== undefined ? { title } : {}) }, parentHeaders(parentPin));
  return response.data;
}

export async function reviseMonthlyChapter(chapterId: string, finalText: string, title: string, parentPin: string): Promise<MonthlyChapter> {
  const response = await apiClient.post<MonthlyChapter>(`/growth/chapters/${chapterId}/revisions`, { final_text: finalText, title }, parentHeaders(parentPin));
  return response.data;
}

export async function recycleMonthlyChapter(chapterId: string, parentPin: string) { await apiClient.delete(`/growth/chapters/${chapterId}`, parentHeaders(parentPin)); }
export async function restoreMonthlyChapter(chapterId: string, parentPin: string): Promise<MonthlyChapter> {
  const response = await apiClient.post<MonthlyChapter>(`/growth/chapters/${chapterId}/restore`, null, parentHeaders(parentPin)); return response.data;
}
export async function permanentlyDeleteMonthlyChapter(chapterId: string, parentPin: string) { await apiClient.delete(`/growth/chapters/${chapterId}/permanent`, parentHeaders(parentPin)); }

export async function publishMonthlyChapter(chapterId: string, parentPin: string): Promise<MonthlyChapter> {
  const response = await apiClient.post<MonthlyChapter>(`/growth/chapters/${chapterId}/publish`, null, parentHeaders(parentPin));
  return response.data;
}

export interface AnnualCollectionPreview {
  snapshot: Record<string, unknown>;
  source_hash: string;
  coverage: {
    published_chapter_count: number;
    text_only_chapter_count: number;
    selected_milestone_count: number;
  };
}

export interface AnnualCollection {
  id: string;
  skater_id: string;
  year: number;
  revision: number;
  parent_revision_id?: string | null;
  status: "ready" | "exported" | "stale" | "draft";
  title: string;
  selected_chapter_ids: string[];
  selected_milestone_ids: string[];
  snapshot: Record<string, unknown>;
  source_hash: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface AnnualExport {
  id: string;
  collection_id: string;
  status: "pending" | "processing" | "completed" | "failed";
  renderer_version: string;
  asset_relative_path: string | null;
  file_sha256: string | null;
  page_count: number | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface AnnualMilestone {
  id: string;
  title: string;
  occurred_at: string;
  note: string | null;
  verification: "system_detected" | "parent_confirmed" | "coach_confirmed";
}

export async function previewAnnualCollection(
  skaterId: string,
  year: number,
  chapterIds: string[],
  milestoneIds: string[],
): Promise<AnnualCollectionPreview> {
  const response = await apiClient.post<AnnualCollectionPreview>(`/annual/skaters/${skaterId}/${year}/preview`, {
    chapter_ids: chapterIds,
    milestone_ids: milestoneIds,
  });
  return response.data;
}

export async function fetchAnnualMilestones(skaterId: string, year: number): Promise<AnnualMilestone[]> {
  const response = await apiClient.get<AnnualMilestone[]>(`/annual/skaters/${skaterId}/${year}/milestones`);
  return response.data;
}

export async function createAnnualCollection(
  skaterId: string,
  year: number,
  chapterIds: string[],
  milestoneIds: string[],
  title?: string,
  parentPin?: string,
): Promise<AnnualCollection> {
  const response = await apiClient.post<AnnualCollection>(`/annual/skaters/${skaterId}/${year}/collections`, {
    chapter_ids: chapterIds,
    milestone_ids: milestoneIds,
    ...(title ? { title } : {}),
  }, parentHeaders(parentPin || ""));
  return response.data;
}

export async function fetchAnnualCollections(skaterId: string, year: number, recycled = false): Promise<AnnualCollection[]> {
  const response = await apiClient.get<AnnualCollection[]>(`/annual/skaters/${skaterId}/${year}/collections`, { params: { recycled } });
  return response.data;
}

export async function reviseAnnualCollection(collectionId: string, title: string, chapterIds: string[], milestoneIds: string[], parentPin: string): Promise<AnnualCollection> {
  const response = await apiClient.post<AnnualCollection>(`/annual/collections/${collectionId}/revisions`, { title, chapter_ids: chapterIds, milestone_ids: milestoneIds }, parentHeaders(parentPin));
  return response.data;
}

export async function recycleAnnualCollection(collectionId: string, parentPin: string) { await apiClient.delete(`/annual/collections/${collectionId}`, parentHeaders(parentPin)); }
export async function restoreAnnualCollection(collectionId: string, parentPin: string): Promise<AnnualCollection> {
  const response = await apiClient.post<AnnualCollection>(`/annual/collections/${collectionId}/restore`, null, parentHeaders(parentPin)); return response.data;
}
export async function permanentlyDeleteAnnualCollection(collectionId: string, parentPin: string) { await apiClient.delete(`/annual/collections/${collectionId}/permanent`, parentHeaders(parentPin)); }

export async function createAnnualExport(collectionId: string, force = false, parentPin = ""): Promise<AnnualExport> {
  const response = await apiClient.post<AnnualExport>(`/annual/collections/${collectionId}/exports`, null, { params: { force }, ...parentHeaders(parentPin) });
  return response.data;
}

export async function fetchAnnualExport(exportId: string): Promise<AnnualExport> {
  const response = await apiClient.get<AnnualExport>(`/annual/exports/${exportId}`);
  return response.data;
}

export interface SegmentAnchorSelection {
  analysis_id: string; expected_revision: number; segment: number;
  observation_index: number; candidate_index: number; source_sha256: string;
  image_sha256: string; source_pts: number; source_time_base: string;
  source_origin_sec: number; slow_motion_scale: number; geometry_digest: string;
  receipt_digest: string; binding_digest: string; bbox: number[];
}
export interface SegmentRevision {
  revision: number; parent_revision: number; status: "submitted" | "processing" | "success" | "insufficient" | "failed";
  selection: SegmentAnchorSelection; error: string | null; superseded: boolean;
  identity_source: string; automatic_cross_gap_identity: false;
}
export interface SegmentCandidates {
  current_revision: number; revisions: SegmentRevision[];
  observations: { observation_index: number; segment: number; timestamp: number; image_url: string;
    canvas: {width: number; height: number}; candidates: {index: number; bbox: number[]; confidence: number; selection: SegmentAnchorSelection}[] }[];
  unavailable: {observation_index?: number; segment?: number; reason: string}[];
}
export interface SegmentPreview {
  preview_digest: string; parent_revision: number; revision: number; local_range: number[];
  invalidates_segment: number; note: string;
}
export interface SegmentRevisionDetail extends SegmentRevision {
  report: {summary?: string; profile_warning?: string} | null;
  analysis_profile: string | null; bio_data: Record<string, unknown> | null;
}
export async function fetchSegmentCandidates(id: string, pin: string): Promise<SegmentCandidates> {
  return (await apiClient.get(`/analysis/${id}/identity/segments`, parentHeaders(pin))).data;
}
export async function previewSegmentAnchor(id: string, selection: SegmentAnchorSelection, pin: string): Promise<SegmentPreview> {
  return (await apiClient.post(`/analysis/${id}/identity/segments/preview`, selection, parentHeaders(pin))).data;
}
export async function confirmSegmentAnchor(id: string, selection: SegmentAnchorSelection, preview: SegmentPreview, key: string, pin: string): Promise<SegmentRevision> {
  return (await apiClient.post(`/analysis/${id}/identity/segments/confirm`, {
    selection, preview_digest: preview.preview_digest, idempotency_key: key,
    confirmation: "confirm_manual_segment_target",
  }, parentHeaders(pin))).data;
}
export async function fetchSegmentRevision(id: string, revision: number, pin: string): Promise<SegmentRevisionDetail> {
  return (await apiClient.get(`/analysis/${id}/identity/segments/revisions/${revision}`, parentHeaders(pin))).data;
}
export async function fetchSegmentRevisionPose(id: string, revision: number, pin: string): Promise<PoseResponse> {
  return (await apiClient.get(`/analysis/${id}/identity/segments/revisions/${revision}/pose`, parentHeaders(pin))).data;
}
export async function fetchSegmentSavedImage(url: string, pin: string): Promise<Blob> {
  return (await apiClient.get(url.replace(/^\/api/, ""), {...parentHeaders(pin), responseType: "blob"})).data;
}

type DiagnosticStatus = "claimed" | "failed" | "insufficient" | "attribution_unresolved" | "review_required";
export interface ManualPoseDiagnosticSummary {
  id: string; status: DiagnosticStatus; superseded: boolean; observation_index: number; candidate_index: number;
  kind: "manual_single_frame_pose_diagnostic"; identity_source: "manual_frame_selection";
  continuous_identity_verified: false; automatic_cross_gap_identity: false;
  eligible_for_temporal_analysis: false; video_overlay_allowed: false;
}
export interface ManualPoseDiagnostic extends ManualPoseDiagnosticSummary {
  image_url: string;
  evidence: {canvas: {width: number; height: number}; selection: SegmentAnchorSelection;
    receipt: {candidates: number[][]}};
  result: null | {reason: string; call_receipt: {model: {backend_kind: string; model_version: string}};
    landmarks: {id: number; x: number; y: number; visibility: number}[]; connections: [number, number][]};
}
export interface ManualPosePreview {
  preview_digest: string; run_key: string | null; overlapping_candidate_indexes: number[];
  model: null | {backend_kind: string; model_version: string};
}
const manualPosePath = (id: string) => `/analysis/${id}/identity/segments/pose-diagnostics`;
export async function previewManualPose(id: string, selection: SegmentAnchorSelection, pin: string): Promise<ManualPosePreview> {
  return (await apiClient.post(`${manualPosePath(id)}/preview`, selection, parentHeaders(pin))).data;
}
export async function generateManualPose(id: string, selection: SegmentAnchorSelection, preview: ManualPosePreview, pin: string): Promise<ManualPoseDiagnostic> {
  return (await apiClient.post(`${manualPosePath(id)}/generate`, {selection, preview_digest: preview.preview_digest,
    run_key: preview.run_key, confirmation: "generate_manual_single_frame_pose"}, parentHeaders(pin))).data;
}
export async function fetchManualPoses(id: string, pin: string): Promise<ManualPoseDiagnosticSummary[]> {
  return (await apiClient.get(manualPosePath(id), parentHeaders(pin))).data;
}
export async function fetchManualPose(id: string, diagnosticId: string, pin: string): Promise<ManualPoseDiagnostic> {
  return (await apiClient.get(`${manualPosePath(id)}/${diagnosticId}`, parentHeaders(pin))).data;
}
