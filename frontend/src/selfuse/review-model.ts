export type Box = [number, number, number, number];
export type Candidate = [number, number, number, number, number];
export type Frame = {
  playback_time: number;
  seek_time: number | null;
  width: number;
  height: number;
  detection?: {status: string};
  source_pts: number;
  source_time_base: string;
  image_sha256: string;
  candidates: Candidate[];
};
export type Pose = {
  status: string;
  reason: string;
  landmarks: {id: number; x: number; y: number; visibility?: number}[];
  connections: [number, number][];
  omitted_outside_crop?: number[];
  skeleton_state?: {
    wired: boolean;
    complete: boolean;
    aligned: boolean;
    coach_ready: boolean;
    limbs?: {
      arms?: Record<string, {complete?: boolean}>;
      legs?: Record<string, {complete?: boolean}>;
      torso?: boolean;
    };
    connections?: number;
  };
};
export type Side = "left" | "right";
export type Row = {
  status: string;
  reason: string;
  box: Candidate | null;
  source: string | null;
  segment: string | null;
  pose: Pose | null;
  technical?: {binding: string; sides: Side[]; confirmed: Side | null};
  identity_scope?: string;
};
export type Revision = {
  choice: {index: number; candidate: number | null; box?: Candidate};
  rows: Row[];
  reanchor: boolean;
  parent: string | null;
  association_version: string;
  saved_review_range?: [number, number];
  timeline?: Record<string, number | null>;
  combined_with?: string;
};
export type Annotation = {stage: string; note: string};
export type PendingSeed = {
  index: number;
  candidate?: number | null;
  box?: Box | null;
  source?: string;
  picked_by?: string;
  point?: [number, number];
  note?: string;
  solo?: boolean;
  people?: number;
  reason?: string;
};
export type RevisionRange = {
  kind: "found" | "lost" | "changed";
  first_pts: number;
  last_pts: number;
  first_index: number;
  last_index: number;
  count: number;
};
export type RevisionReview = {
  kind?: "tracking" | "keyframes";
  parent: string;
  child: string;
  counts: {found?: number; lost?: number; changed?: number};
  compared?: number;
  ranges?: RevisionRange[];
  status?: "pending" | "accepted";
  keyframes?: KeyframeChange[];
  range?: [number, number];
};
export type JointUsability = {
  usable: number[];
  knees: {left: boolean; right: boolean};
  levels: Record<string, string>;
};
export type KeyframeChange = {
  index: number;
  frame: number;
  time: number | null;
  before: JointUsability;
  after: JointUsability;
  removed: number[];
  added: number[];
  before_knees: number;
  after_knees: number;
  pose_available: boolean;
  model_version: string;
};
export type CoachState = {
  local_only: boolean;
  local_only_reason?: string | null;
  revision: string | null;
  range: [number, number] | null;
  action: "local" | "confirm_actor" | "set_range" | "update_keyframes"
    | "supplement_practice" | "watch_practice" | "preview";
  note: string;
  has_still: boolean;
  has_video: boolean;
  has_lesson: boolean;
  lesson_complete: boolean;
  material_stale: boolean;
  still_count: number;
  still_indexes: number[];
  saved_still_fingerprint?: string | null;
  saved_video_fingerprint?: string | null;
  saved_lesson_fingerprint?: string | null;
};
export type JumpFigure = {index: number | null; point: [number, number]; target_status?: string;
  source_id?: string; dense?: boolean; source_image?: string; time?: number | null; label?: string; stage?: string};
export type JumpStageInfo = {
  status: "evidenced" | "candidate" | "missing";
  index?: number | null;
  source_id?: string;
  dense?: boolean;
  time?: number | null;
  interval?: [number | null, number | null] | null;
  interval_sources?: (string | null)[] | null;
  interval_time?: [number | null, number | null] | null;
  figure_index?: number | null;
  label?: string;
  reason?: string;
};
export type JumpSequence = {
  mode?: "composite" | "sequence";
  image?: string;
  coach_image?: string;
  size?: [number, number];
  continuous_identity?: boolean;
  figures?: JumpFigure[];
  indexes: number[];
  frames?: {index: number | null; time: number | null; label?: string; stage?: string | null;
    source_id?: string; dense?: boolean; source_image?: string}[];
  stages?: Record<string, JumpStageInfo>;
  alternatives?: {start?: number | null; end?: number | null; peak?: number | null;
    peak_source_id?: string; peak_time?: number | null; time?: number | null;
    start_time?: number; end_time?: number; source?: string; checked?: boolean; chosen?: boolean}[];
  missing_stages?: string[];
  manually_reviewed?: boolean;
  reason?: string;
  source_map?: Record<string, {index: number | null; source_id: string; label: string;
    dense: boolean; time?: number | null; source_image?: string}>;
  dense_sources?: string[];
  source_ids?: string[];
};
export type IdentityQuestion = {
  kind: string;
  revision?: string | null;
  frame: number;
  frame_sha: string;
  source_pts?: number;
  time?: number | null;
  candidates: (number | null)[];
  boxes: Box[];
  fork?: string;
  range_pts?: [number, number];
  reason?: string;
};
export type Clip = {
  key: string;
  window: [number, number];
  frames: Frame[];
  anchor: number;
  active_revision: string | null;
  revisions: Record<string, Revision>;
  annotations: Record<string, Annotation>;
  review_range?: [number, number];
  coach_crops?: Record<string, Record<string, Box>>;
  coach_image_frames?: Record<string, Record<string, number[]>>;
  review_representatives?: (number | null)[];
  local_comparison?: number[];
  tracking_status?: "running" | "interrupted";
  progress?: string;
  jump_story_manual?: Record<string, Partial<Record<string, number>>>;
  motion_frames?: number[];
  hip_path?: {index: number; segment: string; x: number; y: number}[];
  motion_marks?: {index: number; label: string; time: number; clip_time: number; stage?: string}[];
  jump_attempts?: {start: number; end: number; peak: number}[];
  jump_sequences?: Record<string, Record<string, JumpSequence>>;
  pending_seed?: PendingSeed;
  revision_review?: RevisionReview | null;
  ambiguity?: IdentityQuestion | null;
  coach_state?: CoachState;
  review_rows: Record<string, Row[]>;
};
export type State = {
  active: string | null;
  clips: Record<string, Clip>;
  discovery_complete?: boolean;
  discover_status?: string;
  discovery_interrupted?: boolean;
};
export type FilmTrack = {
  scope: string | null;
  frames: {index: number; time: number; image: string; stage?: string}[];
  range?: [number, number];
  openRange?: () => void;
  openPose?: () => void;
};
export type StageMode = "原片" | "骨架" | "分解" | "教练";
export const phaseNames: Record<string, string> = {
  prepare: "准备",
  takeoff: "起跳",
  "pull-in": "收紧",
  apex: "最高点",
  rotation: "空中旋转",
  landing: "落冰",
  exit: "滑出",
};
export const stageLabels: Record<string, string> = {
  unmarked: "未标",
  preparation: "准备",
  takeoff: "起跳",
  airborne: "腾空",
  landing: "落冰",
  other: "其他／待确认",
};
export const rowStatusLabels: Record<string, string> = {
  manual_anchor: "人工锚点（单帧选择）",
  associated: "自动跟随（相邻帧支持）",
  not_run: "未运行跟踪",
  manual_keyframe: "人工单帧 · 连续身份未验证",
  support_pending: "三帧身份支持尚未齐备",
  not_detected: "未检出人物",
  target_unconfirmed: "断点：目标待确认",
};
export const rowReasonLabels: Record<string, string> = {
  candidate_evidence_missing: "候选身份特征不足",
  identity_ambiguous: "竞争目标不可区分",
  identity_or_continuity_conflict: "身份或连续位置不一致",
  after_identity_break: "未跨断点归属",
  competitive_boxes_intersect_crop: "附近有人重叠或交叉，暂不归属",
  temporal_tracks_disagree: "正放和倒放没有认到同一个人框",
  temporal_detection_discontinuity: "相邻原帧的人框接不上",
  reference_recheck_failed: "固定参考复核未通过",
  three_frame_support_pending: "相邻三帧未通过身份支持，不归属此帧",
  yolo_forward_failed: "本帧检测失败",
  no_valid_single_pose: "未取得单人骨架",
  visible_body_evidence_insufficient: "可见关节不足",
  landmarks_outside_bound_crop: "关键点越出原框",
};
export const poseReasonLabels: Record<string, string> = {
  no_valid_single_pose: "未取得可达标的单人姿态。",
  insufficient: "关键点不足，不画骨架。",
  visible_body_evidence_insufficient: "可见关节不足，不画骨架。",
  landmarks_outside_bound_crop: "关键点越出人物框，不画骨架。",
  attribution_unresolved: "附近有人重叠，骨架归属待核对。",
  review_required: "骨架归属待人工看图核对。",
  target_attribution_requires_visual_review: "骨架归属待人工看图核对，先对照原图确认目标。",
};
