import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode} from "react";
import {Link, useLocation, useNavigate} from "react-router-dom";
import {apiClient, type AnalysisDetail, type MediaManifest, updateAnalysisNote} from "../src/api/client";
import type {IceMediaPlayerHandle} from "../src/media/IceMediaPlayer";
import {describeRequestError, hasSourceTime, readySources} from "../src/selfuse/selfuseCopy";
import {
  phaseNames, poseReasonLabels, rowReasonLabels, rowStatusLabels, stageLabels,
  type Annotation, type Box, type Candidate, type Clip, type FilmTrack, type Frame, type JumpSequence,
  type CoachState, type Pose, type Revision, type Row, type StageMode, type State,
} from "../src/selfuse/review-model";
import {CoachPanel, type CoachHistoryEntry, type EvidenceTarget} from "./studio-coach";
import {KeyframePreview} from "./studio-keyframes";
import {StudioPlayer} from "./player";
import JumpStoryboard, {type JumpStage, type StoryFrame} from "../src/components/JumpStoryboard";
import {ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Crosshair, Flag, ListTree, Maximize2, Minus, NotebookPen, PersonStanding, Plus, RefreshCw, RotateCcw, Sparkles, Target, Trash2, Undo2, X} from "lucide-react";

const ACTOR_STATUSES = new Set(["associated", "manual_anchor", "manual_keyframe"]);

function clamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(high, value));
}

function asBox(value: Box | Candidate | null | undefined): Box | null {
  if (!value) return null;
  return [value[0], value[1], value[2], value[3]];
}

function frameImage(base: string, clipKey: string, index: number) {
  return `/api${base}/${clipKey}/image/${index}`;
}

function sourceSeconds(frame: Frame | undefined) {
  const [n, d] = (frame?.source_time_base ?? "1/1").split("/").map(Number);
  return d ? n / d : 0;
}

function frameSourceTime(frame: Frame | undefined) {
  return frame ? frame.source_pts * sourceSeconds(frame) : 0;
}

function nearestFrame(clip: Clip, index: number) {
  if (!clip.frames.length) return 0;
  return clamp(index, 0, clip.frames.length - 1);
}

function clipFrameAtVideoTime(clip: Clip, time: number, manifest?: MediaManifest | null): number {
  const timeline = manifest?.source_timeline;
  if (timeline?.timestamp_status === "exact") {
    let timelineFrame = null;
    let best = Infinity;
    for (const item of timeline.frames) {
      if (item.pts_sec == null) continue;
      const distance = Math.abs(item.pts_sec - time);
      const half = (item.duration_sec ?? 0.02) / 2 + 0.002;
      if (distance <= half && distance < best) {
        best = distance;
        timelineFrame = item;
      }
    }
    if (!timelineFrame) return -1;
    let match = -1;
    let matchDistance = Infinity;
    clip.frames.forEach((frame, index) => {
      const source = frameSourceTime(frame);
      const distance = Math.abs(source - (timelineFrame!.pts_sec as number));
      if (distance <= 0.002 && distance < matchDistance) {
        match = index;
        matchDistance = distance;
      }
    });
    return match;
  }
  let match = -1;
  let distance = Infinity;
  clip.frames.forEach((frame, index) => {
    if (frame.seek_time == null) return;
    const current = Math.abs(frame.seek_time - time);
    if (current <= 0.002 && current < distance) {
      match = index;
      distance = current;
    }
  });
  return match;
}

function nearestAnalyzedFrame(clip: Clip, time: number | null): number {
  if (time == null) return -1;
  return clip.frames.reduce((best, item, index) => {
    if (item.seek_time == null) return best;
    const distance = Math.abs(item.seek_time - time);
    const bestDistance = best < 0 ? Infinity : Math.abs((clip.frames[best].seek_time ?? 0) - time);
    return distance < bestDistance ? index : best;
  }, -1);
}

type NextStep = {action: string; label: string; note: string};

function nextStepFor(coachState: CoachState | undefined, hasAnswer: boolean): NextStep {
  if (!coachState) return {action: hasAnswer ? "watch_practice" : "preview",
    label: hasAnswer ? "看上冰练法" : "预览给 AI 的画面", note: ""};
  switch (coachState.action) {
    case "local": return {action: "local", label: "看骨架", note: coachState.local_only_reason || "这段原片仅本地复盘。"};
    case "confirm_actor": return {action: "confirm_actor", label: "点一下孩子", note: coachState.note};
    case "set_range": return {action: "set_range", label: "先定动作范围", note: coachState.note};
    case "update_keyframes": return {action: "update_keyframes", label: "更新关键图并预览", note: coachState.note || "先在 NAS 处理，不会发送。"};
    case "consolidate_strength": return {action: "consolidate_strength", label: "用已核实的优点做一次巩固", note: coachState.note};
    case "need_clearer_picture": return {action: "need_clearer_picture", label: "换更清楚的画面", note: coachState.note};
    case "supplement_practice": return {action: "supplement_practice", label: "补一条上冰练法", note: coachState.note};
    case "watch_practice": return {action: "watch_practice", label: "看上冰练法", note: coachState.note};
    default: return {action: "preview", label: "预览给 AI 的画面", note: coachState.note};
  }
}

function reasonableActorRow(row: Row | undefined) {
  return Boolean(row?.box && ACTOR_STATUSES.has(row.status) && row.box[2] - row.box[0] > 8 && row.box[3] - row.box[1] > 14);
}

function computeViewBox(frame: Frame, row: Row | undefined, fitMode: "actor" | "full", zoom: number): Box {
  const width = frame.width;
  const height = frame.height;
  let view: Box = [0, 0, width, height];
  const box = asBox(row?.box);
  if (fitMode === "actor" && box && reasonableActorRow(row)) {
    const bw = box[2] - box[0];
    const bh = box[3] - box[1];
    const left = Math.max(0, box[0] - bw * 0.12);
    const top = Math.max(0, box[1] - bh * 0.12);
    const right = Math.min(width, box[2] + bw * 0.12);
    const bottom = Math.min(height, box[3] + bh * 0.24);
    view = [left, top, Math.max(16, right - left), Math.max(16, bottom - top)];
  }
  const safeZoom = clamp(zoom, 1, 4);
  if (safeZoom > 1.001) {
    const cx = view[0] + view[2] / 2;
    const cy = view[1] + view[3] / 2;
    const vw = view[2] / safeZoom;
    const vh = view[3] / safeZoom;
    view = [clamp(cx - vw / 2, 0, Math.max(0, width - vw)), clamp(cy - vh / 2, 0, Math.max(0, height - vh)), vw, vh];
  }
  return view;
}

function pointerInFrame(svg: SVGSVGElement | null, clientX: number, clientY: number, frame: Frame): [number, number] {
  if (!svg) return [0, 0];
  let x = 0;
  let y = 0;
  const matrix = svg.getScreenCTM();
  if (matrix && svg.createSVGPoint) {
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    x = local.x;
    y = local.y;
  } else {
    const rect = svg.getBoundingClientRect();
    x = (clientX - rect.left) * frame.width / Math.max(1, rect.width);
    y = (clientY - rect.top) * frame.height / Math.max(1, rect.height);
  }
  return [Math.round(clamp(x, 0, frame.width)), Math.round(clamp(y, 0, frame.height))];
}

type DecodedFrame = {
  key: string;
  src: string;
  scope: string;
  index: number;
  frame: Frame;
  image: HTMLImageElement;
  width: number;
  height: number;
};

type FrameTarget = {src: string; key: string; scope: string; index: number; frame: Frame};

// 解码完成才交出 HTMLImageElement；页面直接复用这个已解码节点，不再等 SVG image 重新加载。
function useDecodedFrame(target: FrameTarget | null) {
  const [rendered, setRendered] = useState<DecodedFrame | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(target ? "loading" : "idle");
  const token = useRef(0);
  const [retry, setRetry] = useState(0);
  const src = target?.src;
  const key = target?.key;
  useEffect(() => {
    if (!src || !key || !target) {
      setStatus("idle");
      return;
    }
    const current = ++token.current;
    setStatus("loading");
    const image = new Image();
    image.decoding = "async";
    let settled = false;
    const fail = () => {
      if (current !== token.current || settled) return;
      setStatus("error");
    };
    const finish = () => {
      if (settled || current !== token.current) return;
      if (!image.naturalWidth || !image.naturalHeight) { fail(); return; }
      settled = true;
      setRendered({src, key, scope: target.scope, index: target.index, frame: target.frame, image, width: image.naturalWidth, height: image.naturalHeight});
      setStatus("ready");
    };
    image.onload = () => {
      if (current !== token.current) return;
      if (typeof image.decode === "function") image.decode().then(finish).catch(finish);
      else finish();
    };
    image.onerror = fail;
    image.src = src;
    return () => {
      if (current === token.current) token.current += 1;
    };
    // 目标由 src/key 唯一确定；同一张图的 candidates 等状态刷新不重新下载。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, key, retry]);
  const shown = target && rendered && rendered.scope === target.scope ? rendered : null;
  return {rendered: shown, status: target ? status : "idle", retry: () => setRetry(n => n + 1)};
}

// 把已经解码的图片节点直接挂进舞台；变换与 SVG viewBox 使用同一套 frame 坐标。
function FramePhoto({group, viewBox}: {group: DecodedFrame; viewBox: Box}) {
  const host = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const node = host.current;
    if (!node) return;
    const image = group.image;
    image.alt = "";
    image.draggable = false;
    image.style.display = "block";
    if (image.parentElement !== node) node.replaceChildren(image);
    return () => {
      if (image.parentElement === node) node.removeChild(image);
    };
  }, [group.image]);
  // SVG 的 viewBox 用 meet 缩放并居中；图片层按同一比例算出实际内容框，避免框和原图错位。
  const containerAspect = group.frame.width / group.frame.height;
  const viewAspect = viewBox[2] / viewBox[3];
  const fit = viewAspect > containerAspect
    ? {left: 0, top: (1 - containerAspect / viewAspect) / 2, width: 1, height: containerAspect / viewAspect}
    : {left: (1 - viewAspect / containerAspect) / 2, top: 0, width: viewAspect / containerAspect, height: 1};
  const viewStyle: CSSProperties = {
    left: `${fit.left * 100}%`, top: `${fit.top * 100}%`, width: `${fit.width * 100}%`, height: `${fit.height * 100}%`,
  };
  const photoStyle: CSSProperties = {
    left: `${-viewBox[0] / viewBox[2] * 100}%`,
    top: `${-viewBox[1] / viewBox[3] * 100}%`,
    width: `${group.frame.width / viewBox[2] * 100}%`,
    height: `${group.frame.height / viewBox[3] * 100}%`,
  };
  return <div className="sr-frame-view" aria-hidden="true" style={viewStyle}>
    <div ref={host} className="sr-frame-photo" style={photoStyle}/>
  </div>;
}

function limbClass(connection: [number, number]) {
  const leftArm = [11, 13, 15];
  const rightArm = [12, 14, 16];
  const leftLeg = [23, 25, 27, 29, 31];
  const rightLeg = [24, 26, 28, 30, 32];
  const [a, b] = connection;
  if (leftArm.includes(a) && leftArm.includes(b)) return "left";
  if (rightArm.includes(a) && rightArm.includes(b)) return "right";
  if (leftLeg.includes(a) && leftLeg.includes(b)) return "left";
  if (rightLeg.includes(a) && rightLeg.includes(b)) return "right";
  return "center";
}

function SourceLine({frame, index}: {frame: Frame | undefined; index: number}) {
  if (!frame) return null;
  return <span className="sr-source-line">F{index + 1} · 原片 {frame.seek_time == null ? "不可安全跳转" : frame.seek_time.toFixed(3) + " 秒"} · 源 PTS {frame.source_pts} × {frame.source_time_base}</span>;
}

function SkeletonOverlay({row, pose, frame}: {row: Row | undefined; pose: Pose | undefined; frame: Frame}) {
  const points = new Map((pose?.landmarks ?? []).map(point => [point.id, point]));
  const usable = Boolean(pose && pose.connections.length && !["insufficient", "attribution_unresolved"].includes(pose.status) && row?.status !== "target_unconfirmed");
  const box = asBox(row?.box);
  return <>
    {box && <rect className="sr-actor-box" x={box[0]} y={box[1]} width={box[2] - box[0]} height={box[3] - box[1]} vectorEffect="non-scaling-stroke"/>}
    {usable && pose!.connections.map(([a, b], i) => {
      const p = points.get(a);
      const q = points.get(b);
      if (!p || !q) return null;
      const side = limbClass([a, b]);
      if (limbClass([a, b]) === "center") return <line key={i} className="sr-bone center" x1={p.x} y1={p.y} x2={q.x} y2={q.y} vectorEffect="non-scaling-stroke"/>;
      return <line key={i} className={"sr-bone " + limbClass([a, b])} x1={p.x} y1={p.y} x2={q.x} y2={q.y} vectorEffect="non-scaling-stroke"/>;
    })}
    {usable && pose!.connections.flatMap(([a, b]) => [a, b]).filter((id, i, list) => list.indexOf(id) === i).map(id => {
      const point = points.get(id);
      if (!point) return null;
      return <circle key={id} className="sr-joint" cx={point.x} cy={point.y} r={Math.max(3, frame.width / 180)} vectorEffect="non-scaling-stroke"/>;
    })}
  </>;
}

function FrameTimeline({clip, frameIndex, onChange, rows, range, marks, onRangeStep}: {
  clip: Clip; frameIndex: number; onChange: (index: number) => void; rows?: Row[];
  range?: [number, number]; marks?: {index: number; label: string}[];
  onRangeStep?: (which: "start" | "end", index: number) => void;
}) {
  const frame = clip.frames[frameIndex];
  const last = clip.frames.length - 1;
  const activeRow = rows?.[frameIndex];
  return <div className="sr-frame-timeline">
    <div className="sr-frame-line-head">
      <button type="button" className="sr-icon-btn" aria-label="上一帧" title="逐帧 · 上一帧" disabled={frameIndex <= 0} onClick={() => onChange(frameIndex - 1)}><ChevronLeft/></button>
      <div className="sr-frame-readout" aria-live="polite">
        <b>逐帧</b>
        <span>F{frameIndex + 1} / {clip.frames.length}</span>
        <SourceLine frame={frame} index={frameIndex}/>
        {activeRow && <span className={"sr-chip " + (ACTOR_STATUSES.has(activeRow.status) ? "ok" : "warn")}>{rowStatusLabels[activeRow.status] ?? activeRow.status}</span>}
      </div>
      <button type="button" className="sr-icon-btn" aria-label="下一帧" title="逐帧 · 下一帧" disabled={frameIndex >= last} onClick={() => onChange(frameIndex + 1)}><ChevronRight/></button>
    </div>
    <div className="sr-range-wrap">
      <div className="sr-range-track" aria-hidden="true">
        {range && <i style={{left: `${range[0] / Math.max(1, last) * 100}%`, width: `${(range[1] - range[0]) / Math.max(1, last) * 100}%`}}/>}
        {(marks ?? []).map((mark, i) => <b key={i} style={{left: `${mark.index / Math.max(1, last) * 100}%`}} title={mark.label}/>)}
        {rows?.map((row, i) => row.box && ACTOR_STATUSES.has(row.status) ? <em key={i} className="ok" style={{left: `${i / Math.max(1, last) * 100}%`}}/> : null)}
      </div>
      <input aria-label="逐帧时间线" type="range" min={0} max={last} step={1} value={frameIndex}
        onChange={e => onChange(Number(e.target.value))} onKeyDown={e => {
          if (e.key === "ArrowLeft") { e.preventDefault(); onChange(frameIndex - 1); }
          if (e.key === "ArrowRight") { e.preventDefault(); onChange(frameIndex + 1); }
        }}/>
      <div className="sr-range-times"><span>0</span><span>已分析到这一刻为止的 {clip.frames.length} 个原帧</span><span>{last}</span></div>
    </div>
    {onRangeStep && range && <div className="sr-range-tools">
      <button type="button" className="sr-chip-btn" disabled={frameIndex > range[0]} onClick={() => onRangeStep("start", frameIndex)}>用这一帧作起点</button>
      <button type="button" className="sr-chip-btn" disabled={frameIndex < range[1]} onClick={() => onRangeStep("end", frameIndex)}>用这一帧作终点</button>
      <span>当前范围 F{range[0] + 1}–F{range[1] + 1}</span>
    </div>}
  </div>;
}

export type ReferenceReviewContext = {
  frameIndex: number;
  frameTime: number | null;
  manualStory: Partial<Record<JumpStage, StoryFrame>>;
  automaticStory: Partial<Record<JumpStage, StoryFrame>>;
  onSeekOriginal: (time: number | null) => void;
  zoom: number;
  fitMode: "actor" | "full";
};

export function StudioReview({id, analysis, who, onConfirm, reference}: {id: string; analysis: AnalysisDetail; who: string; onConfirm: (text?: string) => void; reference?: ReactNode | ((context: ReferenceReviewContext) => ReactNode)}) {
  const base = useMemo(() => `/analysis/${encodeURIComponent(id)}/clip-review`, [id]);
  const loc = useLocation();
  const navigate = useNavigate();
  const query = useMemo(() => new URLSearchParams(loc.search), [loc.search]);
  const manifest = analysis.media_manifest ?? null;
  const ready = readySources(manifest).length > 0;
  const [state, setState] = useState<State>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [disabled, setDisabled] = useState(false);
  const [clipKey, setClipKey] = useState<string | null>(null);
  const [revisionKey, setRevisionKey] = useState<string | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [mode, setMode] = useState<StageMode>("原片");
  const [framePicked, setFramePicked] = useState(false);
  const [pendingOriginal, setPendingOriginal] = useState(false);
  const [heldTime, setHeldTime] = useState<number | null>(null);
  const [pendingVideoSeek, setPendingVideoSeek] = useState<number | null>(null);
  const [sameFrame, setSameFrame] = useState(true);
  const [editing, setEditing] = useState(false);
  const [selectionMode, setSelectionMode] = useState<"replace" | "reanchor" | "single">("replace");
  const [choice, setChoice] = useState<number | null>(null);
  const [drawnBox, setDrawnBox] = useState<Box | null>(null);
  const [pickSource, setPickSource] = useState<"candidate" | "point" | "hand">("candidate");
  const [pickPoint, setPickPoint] = useState<[number, number] | null>(null);
  const [lastPick, setLastPick] = useState<{index: number; choice: number | null; box: Box | null; source: "candidate" | "point" | "hand"; point: [number, number] | null} | null>(null);
  const [overlap, setOverlap] = useState<{point: [number, number]; options: number[]} | null>(null);
  const [dragStart, setDragStart] = useState<[number, number] | null>(null);
  const [dragBox, setDragBox] = useState<Box | null>(null);
  const [fitMode, setFitMode] = useState<"actor" | "full">("actor");
  const [zoom, setZoom] = useState(1);
  const [mark, setMark] = useState<Annotation>({stage: "unmarked", note: ""});
  const [markBusy, setMarkBusy] = useState(false);
  const [history, setHistory] = useState<CoachHistoryEntry[]>([]);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [decomposeSource, setDecomposeSource] = useState<"real" | "reference">("real");
  const [referencePhase, setReferencePhase] = useState<string | undefined>();
  const [metaOpen, setMetaOpen] = useState(false);
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const [mobileMore, setMobileMore] = useState(false);
  const [note, setNote] = useState(analysis.note ?? "");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteMessage, setNoteMessage] = useState("");
  const initialised = useRef(false);
  const discoveryStarted = useRef(false);
  const latestMode = useRef(mode);
  const scopeRef = useRef("");
  const player = useRef<IceMediaPlayerHandle | null>(null);
  const gesture = useRef<{start: [number, number]; moved: boolean} | null>(null);
  const stageSvg = useRef<SVGSVGElement | null>(null);

  useEffect(() => { latestMode.current = mode; }, [mode]);
  useEffect(() => { setNote(analysis.note ?? ""); }, [analysis.note]);

  const clip = clipKey && state?.clips[clipKey] ? state.clips[clipKey] : undefined;
  const revision = clip && revisionKey ? clip.revisions[revisionKey] : undefined;
  const historical = Boolean(revision && revisionKey !== clip?.active_revision);
  const rows = clip ? (revisionKey ? clip.review_rows[revisionKey] ?? revision?.rows : clip.review_rows[clip.active_revision ?? ""]) : undefined;
  const coachRange = historical ? revision?.saved_review_range : clip?.review_range ?? revision?.saved_review_range;
  const actionScope = clip && revisionKey && coachRange ? `${clip.key}/${revisionKey}/${coachRange.join(":")}` : null;
  const frame = clip?.frames[frameIndex];
  const row = rows?.[frameIndex];
  const reanchorRevision = row?.status === "not_run" ? revision?.parent ?? null : revisionKey;
  const reanchorStatus = reanchorRevision && clip ? clip.review_rows[reanchorRevision]?.[frameIndex]?.status : undefined;
  const hasJump = analysis.action_type === "跳跃" || Boolean(clip?.jump_attempts?.length)
    || (clip?.motion_frames?.length ?? 0) >= 3
    || Boolean(clip && clip.jump_sequences?.[clip.active_revision ?? ""]?.[clip.review_range?.join(":") ?? ""]);
  const ownSequence = clip && revisionKey && coachRange ? clip.jump_sequences?.[revisionKey]?.[coachRange.join(":")] : undefined;
  const priorSequence = useMemo(() => {
    if (!clip || !revisionKey || !coachRange || historical || ownSequence) return undefined;
    const current = clip.revisions[revisionKey];
    if (!current?.choice) return undefined;
    const [first, last] = coachRange;
    for (const [otherId, sequences] of Object.entries(clip.jump_sequences ?? {}).reverse()) {
      const candidate = sequences[coachRange.join(":")];
      const other = clip.revisions[otherId];
      if (!candidate || !other?.choice || otherId === revisionKey) continue;
      if (other.choice.index !== current.choice.index || other.choice.candidate !== current.choice.candidate
        || JSON.stringify(other.choice.box) !== JSON.stringify(current.choice.box)) continue;
      if (!(candidate.figures?.length || candidate.frames?.length)
        || candidate.figures?.some(({index}) => index < first || index > last)) continue;
      return {id: otherId, sequence: candidate};
    }
    return undefined;
  }, [clip, revisionKey, coachRange, historical, ownSequence]);
  const savedSequence = ownSequence ?? priorSequence?.sequence;
  const sequenceScope = clip && revisionKey && coachRange ? `${clip.key}/${revisionKey}/${coachRange.join(":")}` : "";
  const motionMarks = !historical ? clip?.motion_marks ?? [] : [];
  const [sequenceBusy, setSequenceBusy] = useState(false);
  const [keyframeOpen, setKeyframeOpen] = useState(false);
  const [keyframeBusy, setKeyframeBusy] = useState(false);
  const [ambiguityPick, setAmbiguityPick] = useState<number | null>(null);
  const [ambiguityBusy, setAmbiguityBusy] = useState(false);
  const [ambiguityDismissed, setAmbiguityDismissed] = useState("");
  const [ambiguityFork, setAmbiguityFork] = useState("");

  const currentFrameUrl = clip && frame ? frameImage(base, clip.key, frameIndex) : null;
  const scopeKey = clip ? `${clip.key}|${revisionKey ?? "pending"}` : "";
  const frameDecodeKey = clip && frame ? `${scopeKey}|${frameIndex}|${frame.image_sha256}|${frame.source_pts}|${frame.source_time_base}` : "";
  const decodeTarget = clip && frame && currentFrameUrl ? {src: currentFrameUrl, key: frameDecodeKey, scope: scopeKey, index: frameIndex, frame} : null;
  const {rendered, status: imageStatus, retry: retryImage} = useDecodedFrame(decodeTarget);
  // 只保留与当前片段、修订同一作用域的完整画面；换课/换修订/换人时旧组不再显示。
  const shown = rendered && clip && rendered.scope === scopeKey ? rendered : null;
  const shownIndex = shown?.index ?? -1;
  const shownFrame = shown?.frame;
  const shownRow = shown && rows ? rows[shownIndex] : undefined;
  const shownPose = shownRow?.pose ?? undefined;
  const targetReady = Boolean(shown && shown.key === frameDecodeKey && shown.index === frameIndex);
  const displayFrame = targetReady ? frame : shownFrame;
  const targetPending = Boolean(clip && frame && !targetReady);

  const viewBox = useMemo(() => {
    const baseFrame = shownFrame ?? frame;
    if (!baseFrame) return [0, 0, 16, 9] as Box;
    return computeViewBox(baseFrame, shownRow, fitMode, zoom);
  }, [shownFrame, shownRow, fitMode, zoom, frame]);

  const sequenceImages = useMemo(() => {
    if (!clip || !coachRange) return [] as number[];
    const own = revisionKey ? clip.coach_image_frames?.[revisionKey]?.[coachRange.join(":")] : undefined;
    const proposed = !historical ? clip.motion_frames : undefined;
    return (own ?? proposed ?? []).filter(index => index >= coachRange[0] && index <= coachRange[1] && clip.frames[index]?.seek_time != null);
  }, [clip, revisionKey, coachRange, historical]);
  const manualStory: Partial<Record<JumpStage, StoryFrame>> = {};
  const automaticStory: Partial<Record<JumpStage, StoryFrame>> = {};
  if (clip && clip.frames.length && coachRange) {
    const [first, last] = coachRange;
    for (const [stage, index] of Object.entries(clip.jump_story_manual?.[revisionKey ?? ""] ?? {})) {
      if (index != null && index >= first && index <= last) manualStory[stage as JumpStage] = {
        frame: `F${index + 1}`, image: frameImage(base, clip.key, index), time: clip.frames[index].seek_time,
      };
    }
    for (const item of motionMarks) {
      if (item.stage) automaticStory[item.stage as JumpStage] = {
        frame: `F${item.index + 1}`, image: frameImage(base, clip.key, item.index), time: item.time, basis: item.label,
      };
      const attempt = clip.jump_attempts?.find(entry => entry.peak === item.index && first <= entry.start && entry.end <= last);
      if (attempt) for (const [stage, index] of [["prepare", attempt.start], ["exit", attempt.end]] as const) {
        automaticStory[stage] = {
          frame: `F${index + 1}`, image: frameImage(base, clip.key, index), time: clip.frames[index].seek_time,
          basis: stage === "prepare" ? "动作候选之前的原画" : "动作候选之后的原画",
        };
      }
    }
  }

  const applyClip = useCallback((data: State, key?: string | null, options?: {revision?: string | null; index?: number | null; keepMode?: boolean}) => {
    setState(previous => {
      if (!previous) return data;
      const clips = {...data.clips};
      for (const [itemKey, item] of Object.entries(clips)) {
        if (!item.coach_state && previous.clips[itemKey]?.coach_state && previous.clips[itemKey].key === item.key) {
          clips[itemKey] = {...item, coach_state: previous.clips[itemKey].coach_state};
        }
      }
      return {...data, clips};
    });
    const foundKey = key && data.clips[key] ? key : data.active && data.clips[data.active] ? data.active
      : Object.values(data.clips).reverse().find(item => item.active_revision)?.key ?? Object.values(data.clips).reverse()[0]?.key ?? null;
    setClipKey(foundKey);
    const found = foundKey ? data.clips[foundKey] : undefined;
    if (!found) {
      setEditing(false);
      return;
    }
    const nextRevision = options?.revision !== undefined ? options.revision : found.active_revision;
    setRevisionKey(nextRevision);
    setEditing(!found.active_revision);
    const nextScope = `${foundKey ?? ""}|${nextRevision ?? ""}`;
    // 同一修订内的范围保存或轮询保留用户当前选中的帧；换片段或换修订则清掉旧的选中来源。
    if (options?.keepMode !== true || scopeRef.current !== nextScope) {
      scopeRef.current = nextScope;
      setFramePicked(false);
      setPendingOriginal(false);
    }
    const nextIndex = options?.index != null ? options.index : nextRevision ? (found.review_range?.[0] ?? found.anchor) : found.anchor;
    setFrameIndex(nearestFrame(found, nextIndex));
    setSameFrame(true);
    setChoice(null);
    setDrawnBox(null);
    setPickSource("candidate");
    setPickPoint(null);
    setOverlap(null);
    setLastPick(null);
    if (!options?.keepMode) setMode(ready && nextRevision ? "原片" : nextRevision ? "骨架" : "骨架");
    if (!found.active_revision && found.pending_seed) {
      const seed = found.pending_seed;
      const seedBox = asBox(seed.box);
      if (seed.candidate != null) {
        setChoice(seed.candidate);
        setDrawnBox(null);
        setPickSource(seed.picked_by === "hand" ? "hand" : seed.point ? "point" : "candidate");
        setPickPoint(seed.point ? [seed.point[0], seed.point[1]] : null);
        setNotice(seed.note || "系统推荐了一位滑手，请核对前、中、后三张画面；确认是他再开始跟踪。");
      } else {
        setChoice(null);
        setDrawnBox(seedBox);
        setPickSource("candidate");
        setPickPoint(null);
        setNotice(seed.note || `画面里有 ${seed.people ?? "多"} 个人，请点一下要跟的孩子。不会默认选人。`);
      }
    }
  }, [ready]);

  useEffect(() => {
    const controller = new AbortController();
    void apiClient.get<State>(base, {signal: controller.signal}).then(({data}) => {
      if (controller.signal.aborted) return;
      const clipLink = query.get("clip");
      const revisionLink = query.get("revision");
      const frameLink = query.get("frame");
      const coachLink = query.get("coach");
      const saved = clipLink ? data.clips[clipLink] : undefined;
      const frameNumber = frameLink != null && /^\d+$/.test(frameLink) ? Number(frameLink) : null;
      // 带教练回执的深链先停在当前修订，由教练面板和历史回答自己定位证据，避免一进来就被当成历史修订只读。
      if (!coachLink && clipLink && saved) {
        const savedRev = revisionLink ?? saved.active_revision;
        const validRev = savedRev && saved.revisions[savedRev] ? savedRev : null;
        if (frameNumber != null) {
          if (validRev && saved.frames[frameNumber]?.seek_time != null) {
            applyClip(data, saved.key, {revision: validRev, index: frameNumber});
            setHeldTime(saved.frames[frameNumber].seek_time);
            setPendingVideoSeek(saved.frames[frameNumber].seek_time);
          } else {
            setError("找不到链接对应的已保存原帧。");
            applyClip(data, saved.key);
          }
        } else {
          applyClip(data, saved.key, validRev ? {revision: validRev} : undefined);
          const selectedRev = validRev ?? saved.active_revision;
          const bounds = selectedRev && selectedRev !== saved.active_revision
            ? saved.revisions[selectedRev]?.saved_review_range : saved.review_range;
          const start = bounds?.[0] ?? saved.anchor;
          const startTime = saved.frames[start]?.seek_time ?? null;
          if (startTime != null) { setHeldTime(startTime); setPendingVideoSeek(startTime); }
        }
      } else if (!coachLink && clipLink) {
        setError("找不到链接对应的已保存片段。");
        applyClip(data);
      } else if (!coachLink && revisionLink) {
        const activeKey = data.active && data.clips[data.active] ? data.active
          : Object.values(data.clips).reverse().find(item => item.active_revision)?.key;
        const linked = activeKey ? data.clips[activeKey] : undefined;
        applyClip(data, activeKey ?? undefined, linked?.revisions[revisionLink] ? {revision: revisionLink} : undefined);
        if (linked) {
          const bounds = revisionLink && linked.revisions[revisionLink]
            ? linked.revisions[revisionLink].saved_review_range : linked.review_range;
          const start = bounds?.[0] ?? linked.anchor;
          const startTime = linked.frames[start]?.seek_time ?? null;
          if (startTime != null) { setHeldTime(startTime); setPendingVideoSeek(startTime); }
        }
      } else {
        applyClip(data);
        const activeKey = data.active && data.clips[data.active] ? data.active
          : Object.values(data.clips).reverse().find(item => item.active_revision)?.key;
        const active = activeKey ? data.clips[activeKey] : undefined;
        if (active?.active_revision) {
          const start = active.review_range?.[0] ?? active.anchor;
          const startTime = active.frames[start]?.seek_time ?? null;
          if (startTime != null) { setHeldTime(startTime); setPendingVideoSeek(startTime); }
        }
      }
      initialised.current = true;
    }).catch(e => {
      if (controller.signal.aborted) return;
      if ([403, 404].includes((e as {response?: {status?: number}})?.response?.status ?? 0)) setDisabled(true);
      else setError(describeRequestError(e));
    });
    return () => controller.abort();
  }, [base, query, applyClip]);

  useEffect(() => {
    const review = clip?.revision_review;
    if (review?.kind === "keyframes" && review.status === "pending") setKeyframeOpen(true);
  }, [clip?.revision_review?.kind, clip?.revision_review?.status,
    clip?.revision_review?.child, clipKey, revisionKey]);

  useEffect(() => {
    const controller = new AbortController();
    void apiClient.get<CoachHistoryEntry[]>(`${base}/coach-history`, {signal: controller.signal})
      .then(({data}) => { if (!controller.signal.aborted) setHistory(data); })
      .catch(() => {});
    return () => controller.abort();
  }, [base, historyRefresh, revisionKey, clipKey]);

  const discover = useCallback(async () => {
    if (discoveryStarted.current) return;
    discoveryStarted.current = true;
    setBusy("正在原片里找滑手和动作…");
    setError("");
    try {
      const {data} = await apiClient.post<State>(`${base}/discover`, {}, {timeout: 1195000});
      applyClip(data);
      const found = data.active ? data.clips[data.active] : Object.values(data.clips).slice(-1)[0];
      if (found && !found.active_revision && found.pending_seed) {
        const seed = found.pending_seed;
        setMode("骨架");
        setFrameIndex(nearestFrame(found, seed.index));
        setEditing(true);
        if (seed.candidate != null) {
          setChoice(seed.candidate);
          setDrawnBox(null);
          setPickSource(seed.picked_by === "hand" ? "hand" : seed.point ? "point" : "candidate");
          setPickPoint(seed.point ? [seed.point[0], seed.point[1]] : null);
          setNotice(seed.note || "系统推荐了一位滑手，请核对前、中、后三张画面；确认是他再开始跟踪。");
        } else {
          setChoice(null);
          setDrawnBox(seed.box ? asBox(seed.box) : null);
          setPickSource("candidate");
          setPickPoint(null);
          setNotice(seed.note || `画面里有 ${seed.people ?? "多"} 个人，请点一下要跟的孩子。不会默认选人。`);
        }
      }
    } catch (e) {
      setError(describeRequestError(e));
    } finally {
      discoveryStarted.current = false;
      setBusy("");
    }
  }, [base, applyClip]);

  const coachDeep = query.get("coach");
  const coachDeepApplied = useRef<string | null>(null);
  useEffect(() => {
    if (!state || !coachDeep || coachDeepApplied.current === coachDeep) return;
    coachDeepApplied.current = coachDeep;
    setMode("教练");
  }, [state, coachDeep]);
  const firstDiscover = query.has("discover") && query.get("clip") === null;
  useEffect(() => {
    if (firstDiscover && state && !state.discovery_complete && !state.discover_status && !state.active && !busy && !discoveryStarted.current && !Object.keys(state.clips).length) {
      void discover();
    }
  }, [firstDiscover, state, busy, discover]);

  useEffect(() => {
    if (!state?.discover_status && !busy.startsWith("正在原片") && clip?.tracking_status !== "running") return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      void apiClient.get<State>(base, {signal: controller.signal, timeout: 10000}).then(({data}) => {
        if (controller.signal.aborted) return;
        if (data.discover_status && !data.discovery_complete) {
          setState(current => current ? {...current, discover_status: data.discover_status, discovery_interrupted: data.discovery_interrupted} : data);
          return;
        }
        const current = data.clips[clipKey ?? ""];
        if (current && current.tracking_status === "running" && current.progress) {
          setState(data);
        } else {
          applyClip(data, clipKey, {revision: current?.active_revision ?? revisionKey, index: frameIndex, keepMode: true});
        }
      }).catch(() => {});
    }, 2500);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [base, Boolean(state?.discover_status), busy, clip?.tracking_status, clipKey, revisionKey, frameIndex, applyClip]);

  useEffect(() => {
    if (!clip || !revision || !revisionKey || historical || clip.active_revision !== revisionKey || clip.tracking_status === "running") return;
    if (currentFrameUrl && mode !== "原片") setPendingVideoSeek(null);
  }, [mode, currentFrameUrl, clip, revision, revisionKey, historical]);

  const lastFrame = clip ? clip.frames.length - 1 : 0;
  const resetPick = () => {
    setOverlap(null);
    setDragBox(null);
    setDragStart(null);
  };
  const setFrame = (next: number) => {
    if (!clip) return;
    const target = nearestFrame(clip, next);
    setFrameIndex(target);
    setFramePicked(true);
    setPendingOriginal(false);
    setSameFrame(true);
    resetPick();
  };

  useEffect(() => {
    if (!clip) return;
    setMark(clip.annotations[String(frameIndex)] ?? {stage: "unmarked", note: ""});
  }, [clipKey, frameIndex, clip?.annotations]);

  // 原片跳转只接受已保存原帧给出的时刻；没有可信时刻时说明原因，不猜位置。
  const openOriginal = (time: number | null) => {
    if (time == null) {
      setNotice("这一帧没有可信的原片时间，没有跳转。");
      return;
    }
    player.current?.pause();
    setPendingOriginal(false);
    setFramePicked(false);
    setHeldTime(time);
    setPendingVideoSeek(time);
    if (clip) {
      const matched = clipFrameAtVideoTime(clip, time, manifest);
      if (matched >= 0) {
        setFrameIndex(matched);
        setSameFrame(true);
      }
    }
    setMode("原片");
  };

  useEffect(() => {
    if (mode !== "原片" || pendingVideoSeek == null) return;
    const handle = player.current;
    const video = handle?.video();
    if (!handle || !video) return;
    let cancelled = false;
    let started = false;
    let confirmTimer: number | undefined;
    const onSeeked = () => {
      if (cancelled) return;
      video.removeEventListener("seeked", onSeeked);
      if (confirmTimer) window.clearTimeout(confirmTimer);
      setPendingVideoSeek(null);
      setError("");
    };
    const follow = () => {
      if (cancelled || started) return;
      if (!video.videoWidth) return;
      if (!hasSourceTime(video, manifest)) {
        setError("当前播放源未验证原帧时间映射。");
        setPendingVideoSeek(null);
        return;
      }
      started = true;
      const target = Math.ceil(pendingVideoSeek * 1e6) / 1e6;
      handle.pause();
      setError("");
      if (Math.abs(video.currentTime - target) <= 0.0005 && !video.seeking) {
        setPendingVideoSeek(null);
        return;
      }
      // 等视频真正显示到目标时刻再清掉待跳转状态，避免旧帧被当作已到位。
      video.addEventListener("seeked", onSeeked);
      handle.seek(target);
      confirmTimer = window.setTimeout(() => {
        if (cancelled) return;
        video.removeEventListener("seeked", onSeeked);
        if (video.readyState >= 2) setPendingVideoSeek(null);
      }, 1500);
    };
    if (video.videoWidth) { follow(); return; }
    video.addEventListener("loadedmetadata", follow);
    const timer = window.setTimeout(follow, 1200);
    return () => {
      cancelled = true;
      video.removeEventListener("loadedmetadata", follow);
      video.removeEventListener("seeked", onSeeked);
      window.clearTimeout(timer);
      if (confirmTimer) window.clearTimeout(confirmTimer);
    };
  }, [mode, pendingVideoSeek, manifest]);

  const finishSwitchToOriginal = (seek: number | null) => {
    setPendingOriginal(false);
    setPendingVideoSeek(seek);
    if (seek != null) setHeldTime(seek);
    setFramePicked(false);
    setMode("原片");
  };

  const switchMode = (next: StageMode) => {
    if (editing || next === mode) return;
    setError("");
    if (next === "原片") {
      if (framePicked) {
        const seek = frame?.seek_time ?? null;
        // 用户明确换过帧：等这一帧真正显示后再按它的可信时刻跳；没有可信时刻就只回到原处。
        if (seek == null) { finishSwitchToOriginal(heldTime); return; }
        if (!targetReady) { setPendingOriginal(true); return; }
        finishSwitchToOriginal(seek);
        return;
      }
      finishSwitchToOriginal(heldTime);
      return;
    }
    if (mode === "原片") {
      const video = player.current?.video();
      let currentTime: number | null = pendingVideoSeek;
      let trusted = pendingVideoSeek != null;
      if (currentTime == null && video && video.videoWidth && Number.isFinite(video.currentTime)) {
        currentTime = video.currentTime;
        trusted = hasSourceTime(video, manifest);
      }
      if (currentTime == null) currentTime = heldTime;
      player.current?.pause();
      if (currentTime != null) setHeldTime(currentTime);
      if (clip) {
        const matched = currentTime != null && trusted ? clipFrameAtVideoTime(clip, currentTime, manifest) : -1;
        if (matched >= 0) {
          if (matched !== frameIndex) setFrameIndex(matched);
          setSameFrame(true);
        } else {
          const nearest = nearestAnalyzedFrame(clip, currentTime);
          if (nearest >= 0) setFrameIndex(nearest);
          setSameFrame(false);
        }
      }
      setFramePicked(false);
      setPendingOriginal(false);
      setMode(next);
      if (next === "教练") setNotice("");
      return;
    }
    setPendingOriginal(false);
    setMode(next);
  };

  useEffect(() => {
    if (!pendingOriginal) return;
    if (editing || mode === "原片") { setPendingOriginal(false); return; }
    if (imageStatus === "error") {
      // 当前帧没有显示，不能拿它的时刻跳转；保留原片原有位置。
      setPendingOriginal(false);
      setPendingVideoSeek(heldTime);
      setError("这一帧原图没有显示，先回原片原处，没有跳到未确认的时刻。");
      setMode("原片");
      return;
    }
    if (!targetReady) return;
    const seek = frame?.seek_time ?? null;
    const target = seek ?? heldTime;
    setPendingOriginal(false);
    setPendingVideoSeek(target);
    if (target != null) setHeldTime(target);
    setFramePicked(false);
    setMode("原片");
  }, [pendingOriginal, editing, mode, imageStatus, targetReady, frame, heldTime]);

  // 原片模式下用已分析的原帧向前/向后跳，保持在同一条逐帧时间线上。
  const stepOriginalFrame = (delta: number) => {
    if (!clip) return;
    const video = player.current?.video();
    let position: number | null = pendingVideoSeek;
    let trusted = position != null;
    if (position == null && video && video.videoWidth && Number.isFinite(video.currentTime)) {
      position = video.currentTime;
      trusted = hasSourceTime(video, manifest);
    }
    if (position == null) { position = heldTime; trusted = position != null; }
    if (position == null) { setNotice("当前画面还没有可用的原片时刻。"); return; }
    if (!trusted) { setNotice("当前播放源未验证原帧时间映射，不能用前后帧跳转。"); return; }
    const at = position;
    const analyzed = clip.frames.flatMap((item, index) => item.seek_time == null ? [] : [{index, time: item.seek_time}]);
    const next = delta > 0
      ? analyzed.find(item => item.time > at + 0.0015)
      : [...analyzed].reverse().find(item => item.time < at - 0.0015);
    if (!next) { setNotice(delta > 0 ? "后面没有已分析的原帧了。" : "前面没有已分析的原帧了。"); return; }
    player.current?.pause();
    setNotice("");
    setFrameIndex(next.index);
    setFramePicked(false);
    setPendingOriginal(false);
    setHeldTime(next.time);
    setPendingVideoSeek(next.time);
    setSameFrame(true);
  };

  const openFrame = (index: number) => {
    if (!clip) return;
    setFrameIndex(nearestFrame(clip, index));
    setFramePicked(true);
    setPendingOriginal(false);
    setSameFrame(true);
    resetPick();
    setMode("骨架");
  };

  const changeRevision = (next: string) => {
    if (!clip || next === revisionKey) return;
    scopeRef.current = `${clipKey ?? ""}|${next}`;
    setRevisionKey(next);
    setFramePicked(false);
    setPendingOriginal(false);
    setPendingVideoSeek(null);
    setSameFrame(true);
    setNotice("");
    setError("");
  };

  // 教练证据、当前与历史的引用统一从这里回到对应的片段、修订、原帧或原片时刻。
  const revealEvidence = (index: number | null, time: number | null, target?: EvidenceTarget) => {
    if (!clip || !state) return;
    const linkedKey = target?.clip && state.clips[target.clip] ? target.clip : clip.key;
    const linked = state.clips[linkedKey];
    if (!linked) return;
    const fallbackRevision = linkedKey === clip.key ? revisionKey : linked.active_revision;
    const wantRevision = target?.revision && linked.revisions[target.revision] ? target.revision : fallbackRevision;
    const switching = linkedKey !== clip.key || wantRevision !== revisionKey;
    setError("");
    if (index != null) {
      if (!linked.frames[index]) {
        setNotice("这条引用没有对应的原帧。");
        return;
      }
      if (switching) applyClip(state, linkedKey, {revision: wantRevision ?? null, index, keepMode: true});
      else setFrameIndex(nearestFrame(linked, index));
      setFramePicked(true);
      setPendingOriginal(false);
      setSameFrame(true);
      setMode("骨架");
      return;
    }
    if (time == null) {
      setNotice("这条引用没有可跳转的原片时刻。");
      return;
    }
    if (switching) {
      applyClip(state, linkedKey, {revision: wantRevision ?? null, index: nearestFrame(linked, linked.review_range?.[0] ?? linked.anchor), keepMode: true});
    }
    const matched = clipFrameAtVideoTime(linked, time, manifest);
    if (matched >= 0) setFrameIndex(matched);
    player.current?.pause();
    setFramePicked(false);
    setPendingOriginal(false);
    setHeldTime(time);
    setPendingVideoSeek(time);
    setSameFrame(true);
    setMode("原片");
  };

  const beginSelection = (kind: "replace" | "reanchor" | "single", atIndex?: number) => {
    if (!clip || !frame) return;
    setAmbiguityFork("");
    player.current?.pause();
    setPendingOriginal(false);
    setSelectionMode(kind);
    setEditing(true);
    setChoice(null);
    setDrawnBox(null);
    setPickSource("candidate");
    setPickPoint(null);
    setOverlap(null);
    setDragBox(null);
    setLastPick(null);
    setError("");
    if (kind === "reanchor") {
      const currentIndex = atIndex ?? frameIndex;
      const targetIndex = reanchorRevision && clip.review_rows[reanchorRevision]?.[currentIndex]?.status ? currentIndex : clip.anchor;
      setFrameIndex(nearestFrame(clip, targetIndex));
      setNotice("在同一个人跟丢的断点处，重新点一下他，只从断点继续向后补齐。");
    } else if (kind === "single") {
      setNotice("只纠正这一帧，不改变其他时刻和连续身份。");
    } else {
      setNotice("整段换人：点一下现在要看的孩子；旧修订和旧材料会留在历史里。");
    }
    setSameFrame(true);
  };

  const cancelSelection = () => {
    setEditing(false);
    setAmbiguityFork("");
    setChoice(null);
    setDrawnBox(null);
    setPickPoint(null);
    setOverlap(null);
    setDragBox(null);
    setError("");
    setNotice("");
    if (clip?.pending_seed && !clip.active_revision) {
      applyClip(state!, clip.key, {revision: null, index: clip.pending_seed.index, keepMode: false});
    }
  };

  const selectCandidate = (index: number, source: "candidate" | "point" | "hand" = "candidate", point: [number, number] | null = null) => {
    setChoice(index);
    setDrawnBox(null);
    setPickSource(source);
    setPickPoint(point);
    setOverlap(null);
    setNotice("");
  };

  const probeAt = async (point: [number, number]) => {
    if (!clip || !frame || busy) return;
    setError("");
    setNotice("");
    setBusy("这里没有现成框，正在从原片补查…");
    try {
      const {data} = await apiClient.post<State & {recall_hits?: number[]}>(`${base}/${clip.key}/recall`, {
        index: frameIndex, point, frame_sha: frame.image_sha256,
      }, {timeout: 120000});
      const hits = data.recall_hits ?? [];
      setState({...data, active: clip.key});
      if (hits.length === 1) {
        selectCandidate(hits[0], "point", point);
        setNotice("从这个位置找到一位候选人，请看前、中、后三张画面再确认。");
      } else if (hits.length > 1) {
        setOverlap({point, options: hits});
        setChoice(null);
        setDrawnBox(null);
        setPickSource("point");
        setPickPoint(point);
      } else {
        setChoice(null);
        setDrawnBox(null);
        setPickSource("hand");
        setPickPoint(point);
        setNotice("这一点没找到清楚的人。请按住并拖动，把他圈出来。");
      }
    } catch (e) {
      setError(describeRequestError(e));
    } finally {
      setBusy("");
    }
  };

  const targetTap = (point: [number, number]) => {
    if (!frame || busy) return;
    const hits = frame.candidates.map((box, i) => ({box, i})).filter(({box}) =>
      box[0] <= point[0] && point[0] <= box[2] && box[1] <= point[1] && point[1] <= box[3]).map(({i}) => i);
    if (hits.length > 1) {
      setOverlap({point, options: hits});
      setChoice(null);
      setDrawnBox(null);
      setPickSource("point");
      setPickPoint(point);
    } else if (hits.length === 1) {
      selectCandidate(hits[0], "point", point);
    } else {
      void probeAt(point);
    }
  };

  const onStageDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!editing || busy || e.button !== 0 || selectionMode === "single") return;
    // 命中区域只在同一帧的原图真正显示后启用，坐标与这张图绑定。
    if (!sameFrame || !targetReady || !frame) return;
    e.preventDefault();
    const point = pointerInFrame(e.currentTarget, e.clientX, e.clientY, frame);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    gesture.current = {start: point, moved: false};
    setDragStart(point);
    setDragBox(null);
  };
  const onStageMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const active = gesture.current;
    if (!active || !targetReady || !frame) return;
    const point = pointerInFrame(e.currentTarget, e.clientX, e.clientY, frame);
    if (!active.moved) {
      const threshold = Math.max(8, frame.width / 40);
      if (Math.hypot(point[0] - active.start[0], point[1] - active.start[1]) >= threshold) active.moved = true;
    }
    if (active.moved) {
      setDragBox([Math.min(active.start[0], point[0]), Math.min(active.start[1], point[1]), Math.max(active.start[0], point[0]), Math.max(active.start[1], point[1])]);
    }
  };
  const onStageUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const active = gesture.current;
    gesture.current = null;
    setDragStart(null);
    if (!active || !targetReady || !frame) return;
    const point = pointerInFrame(e.currentTarget, e.clientX, e.clientY, frame);
    if (active.moved) {
      const next: Box = [Math.min(active.start[0], point[0]), Math.min(active.start[1], point[1]), Math.max(active.start[0], point[0]), Math.max(active.start[1], point[1])];
      if (next[2] - next[0] >= 8 && next[3] - next[1] >= 12) {
        setDrawnBox(next);
        setChoice(null);
        setPickSource("hand");
        setPickPoint(null);
        setOverlap(null);
        setNotice("已画出人物框，请看前、中、后画面确认是他。");
      } else {
        setNotice("框太小了，再按住画一次。");
      }
      setDragBox(null);
      return;
    }
    const targetFrame = frame;
    if (!targetFrame) return;
    const hits = targetFrame.candidates.map((box, i) => ({box, i})).filter(({box}) => box[0] <= active.start[0] && active.start[0] <= box[2] && box[1] <= active.start[1] && active.start[1] <= box[3]).map(({i}) => i);
    if (hits.length > 1) {
      setOverlap({point: active.start, options: hits});
      setChoice(null);
      setDrawnBox(null);
      setPickSource("point");
      setPickPoint(active.start);
    } else if (hits.length === 1) {
      selectCandidate(hits[0], "point", active.start);
    } else {
      void probeAt(active.start);
    }
  };
  const onStageCancel = () => { gesture.current = null; setDragStart(null); setDragBox(null); };

  const undoPick = () => {
    if (lastPick) {
      setFrameIndex(lastPick.index);
      setFramePicked(true);
      setChoice(lastPick.choice);
      setDrawnBox(lastPick.box);
      setPickSource(lastPick.source);
      setPickPoint(lastPick.point);
      setLastPick(null);
      setOverlap(null);
      setNotice("");
      return;
    }
    setChoice(null);
    setDrawnBox(null);
    setPickPoint(null);
    setPickSource("candidate");
    setOverlap(null);
    setNotice("");
  };

  const switchPickFrame = (next: number) => {
    if (!clip || busy) return;
    setAmbiguityFork("");
    if (choice !== null || drawnBox) {
      setLastPick({index: frameIndex, choice, box: drawnBox, source: pickSource, point: pickPoint});
    }
    setFrameIndex(nearestFrame(clip, next));
    setFramePicked(true);
    setPendingOriginal(false);
    setChoice(null);
    setDrawnBox(null);
    setPickPoint(null);
    setPickSource("candidate");
    setOverlap(null);
    setSameFrame(true);
    setNotice("已换到相邻原帧，请点一下同一个孩子。");
  };

  const submitPick = async () => {
    if (!clip || !frame || busy || editing === false) return;
    if (selectionMode === "single") {
      if (choice === null) { setError("单帧纠正请先选一个现成的人物框。"); return; }
      setBusy("正在计算这一帧的骨架…");
      setError("");
      try {
        const {data} = await apiClient.put<State>(`${base}/${clip.key}/manual-keyframe/${frameIndex}`, {
          revision: revisionKey, frame_sha: frame.image_sha256, candidate: choice,
        }, {timeout: 120000});
        applyClip({...data, active: clip.key}, clip.key, {revision: revisionKey, index: frameIndex, keepMode: true});
        setFramePicked(true);
        setEditing(false);
        setMode("骨架");
        setNotice("已只改这一帧，其他时刻保留。");
        setHistoryRefresh(n => n + 1);
      } catch (e) { setError(describeRequestError(e)); }
      finally { setBusy(""); }
      return;
    }
    if (choice === null && !drawnBox) { setError("请先在画面上点一下孩子，或按住拖动画出人物框。"); return; }
    const isReanchor = selectionMode === "reanchor";
    if (isReanchor && !reanchorRevision) { setError("这里没有可以接续的上一次跟踪。"); return; }
    setBusy(isReanchor ? "正在从断点继续跟住这个孩子…" : "正在逐帧跟住这个孩子，请保留此页…");
    setError("");
    try {
      const payload = {
        clip: clip.key,
        index: frameIndex,
        revision: isReanchor ? reanchorRevision : null,
        candidate: drawnBox ? null : choice,
        box: drawnBox ?? undefined,
        frame_sha: frame.image_sha256,
        reanchor: isReanchor,
        selection_only: false,
        guided: true,
        picked_by: pickSource,
        point: pickPoint ?? undefined,
        ...(isReanchor && ambiguityFork ? {fork: ambiguityFork} : {}),
      };
      const {data} = await apiClient.post<State>(`${base}/analyze`, payload, {timeout: 1195000});
      const updated = data.clips[clip.key];
      const fresh = await apiClient.get<State>(base).then(({data: state}) => state).catch(() => data);
      applyClip(fresh, clip.key, {revision: fresh.clips[clip.key]?.active_revision ?? updated?.active_revision ?? null, index: frameIndex, keepMode: true});
      setFramePicked(true);
      setEditing(false);
      setAmbiguityFork("");
      setMode("骨架");
      setNotice("已保存。现在逐帧核对跟到的人和骨架。");
      setSameFrame(true);
      setHistoryRefresh(n => n + 1);
      onConfirm();
    } catch (e) {
      setError(describeRequestError(e));
    } finally {
      setBusy("");
    }
  };

  const chooseAmbiguity = async (slot: number | null) => {
    if (!clip || !ambiguity || ambiguityBusy) return;
    if (slot == null) {
      setAmbiguityDismissed(ambiguityKey);
      setFrameIndex(nearestFrame(clip, ambiguity.frame));
      setFramePicked(true);
      beginSelection("reanchor", ambiguity.frame);
      setAmbiguityFork(ambiguity.fork ?? "");
      setNotice("现成框都不是：请在这一帧点孩子，或手绘一个框；只改这段，其他段保留。");
      return;
    }
    const candidate = ambiguity.candidates[slot];
    const box = ambiguity.boxes[slot];
    if (!box) return;
    setAmbiguityBusy(true);
    setError("");
    try {
      const payload = {
        clip: clip.key,
        index: ambiguity.frame,
        revision: ambiguity.revision ?? clip.active_revision,
        candidate: candidate ?? null,
        frame_sha: ambiguity.frame_sha,
        reanchor: true,
        selection_only: false,
        guided: true,
        picked_by: candidate == null ? "hand" : "candidate",
        point: [Math.round((box[0] + box[2]) / 2), Math.round((box[1] + box[3]) / 2)],
        ...(candidate == null ? {box: box.map(value => Math.round(value))} : {}),
        ...(ambiguity.fork ? {fork: ambiguity.fork} : {}),
      };
      const {data} = await apiClient.post<State>(`${base}/analyze`, payload, {timeout: 1195000});
      const fresh = await apiClient.get<State>(base).then(({data: state}) => state).catch(() => data);
      applyClip(fresh, clip.key, {
        revision: fresh.clips[clip.key]?.active_revision ?? data.clips[clip.key]?.active_revision ?? null,
        index: ambiguity.frame, keepMode: true,
      });
      setAmbiguityPick(null);
      setAmbiguityDismissed("");
      setNotice("已只确认这一帧；前后在争议段内重新追，其他段保留。");
      setHistoryRefresh(n => n + 1);
    } catch (e) {
      setError(describeRequestError(e));
    } finally {
      setAmbiguityBusy(false);
    }
  };

  const refreshAnalysis = async (wholeWindow: boolean) => {
    if (!clip || !revision || !revisionKey) return;
    player.current?.pause();
    setBusy(wholeWindow ? "正在按当前主角重新分析整段原片…" : "正在按当前主角重新分析，上一版会保留…");
    setError("");
    try {
      const index = revision.choice.index;
      const {data} = await apiClient.post<State>(`${base}/analyze`, {
        clip: clip.key, index, revision: revisionKey, frame_sha: clip.frames[index].image_sha256,
        refresh_revision: true, whole_window: wholeWindow,
      }, {timeout: 1195000});
      const updated = data.clips[clip.key];
      const fresh = await apiClient.get<State>(base).then(({data: state}) => state).catch(() => data);
      applyClip(fresh, clip.key, {revision: fresh.clips[clip.key]?.active_revision ?? updated?.active_revision ?? null, index: frameIndex, keepMode: true});
      setHistoryRefresh(n => n + 1);
      setNotice(updated?.revision_review
        ? "新分析先存为候选版。请比较下方的新找回、丢失和疑似换人，再决定保留原版还是用新版。"
        : (wholeWindow ? "已按当前主角分析整段原片。" : "已按当前主角重新分析这一段。"));
    } catch (e) { setError(describeRequestError(e)); }
    finally { setBusy(""); }
  };

  const decideRevisionReview = async (action: "accept" | "discard" | "undo", revision?: string) => {
    if (!clip) return;
    setBusy(action === "accept" ? "正在切到新版…" : action === "discard" ? "正在保留原版…" : "正在撤销新版…");
    setError("");
    try {
      const {data} = action === "undo"
        ? await apiClient.post<State>(`${base}/${clip.key}/revision-review/undo`, {})
        : await apiClient.post<State>(`${base}/${clip.key}/revision-review/${action}`, {revision});
      const fresh = await apiClient.get<State>(base).then(({data: state}) => state).catch(() => data);
      applyClip(fresh, clip.key, {revision: fresh.clips[clip.key]?.active_revision ?? null, index: frameIndex, keepMode: true});
      setHistoryRefresh(n => n + 1);
      setNotice(action === "accept" ? "已切到新版。可以撤销并恢复原版。"
        : action === "discard" ? "已保留原版，候选版不再保留。"
          : "已撤回新版，恢复原版。");
    } catch (e) { setError(describeRequestError(e)); }
    finally { setBusy(""); }
  };

  const saveRange = async (first: number, last: number) => {
    if (!clip || first >= last) return false;
    setBusy("正在保存动作范围…");
    setError("");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/review-range`, {start: first, end: last});
      const fresh = await apiClient.get<State>(base).then(({data: state}) => state).catch(() => data);
      applyClip({...fresh, active: clip.key}, clip.key, {revision: revisionKey, index: frameIndex, keepMode: true});
      setNotice("动作范围已保存。");
      setHistoryRefresh(n => n + 1);
      return true;
    } catch (e) { setError(describeRequestError(e)); return false; }
    finally { setBusy(""); }
  };

  const saveMark = async () => {
    if (!clip) return;
    setMarkBusy(true);
    setError("");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/annotation/${frameIndex}`, mark);
      setState({...data, active: clip.key});
      setNotice("已保存这一帧的阶段和备注。");
    } catch (e) { setError(describeRequestError(e)); }
    finally { setMarkBusy(false); }
  };

  const saveJumpStage = async (stage: JumpStage, selected: number | null) => {
    if (!clip || !revisionKey) return;
    setBusy("正在保存人工阶段…");
    setError("");
    try {
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/jump-story/${stage}`, {revision: revisionKey, index: selected});
      setState({...data, active: clip.key});
    } catch (e) { setError(describeRequestError(e)); }
    finally { setBusy(""); }
  };

  const generateSequence = async (automatic: boolean) => {
    if (!clip || !revisionKey || !coachRange) return;
    setSequenceBusy(true);
    setError("");
    try {
      const body = automatic ? {revision: revisionKey, range: coachRange, indexes: clip.motion_frames ?? [], automatic: true}
        : {revision: revisionKey, range: coachRange, indexes: sequenceImages, automatic: false};
      const {data} = await apiClient.put<State>(`${base}/${clip.key}/jump-sequence`, body, {timeout: 360000});
      setState({...data, active: clip.key});
      setNotice(automatic ? "已按推荐原帧生成同一冰场分解图。" : "已用选出的原帧生成同一冰场分解图。");
    } catch (e) { setError(describeRequestError(e)); }
    finally { setSequenceBusy(false); }
  };

  const saveNote = async () => {
    setNoteBusy(true); setNoteMessage("");
    try {
      await updateAnalysisNote(id, note.trim() || null);
      setNoteMessage("备注已保存。");
    } catch (e) { setNoteMessage(describeRequestError(e)); }
    finally { setNoteBusy(false); }
  };

  const runKeyframeRefresh = async () => {
    if (!clip || !revisionKey || keyframeBusy) return;
    if (clip.revision_review?.kind === "keyframes" && clip.revision_review.status === "pending") {
      setKeyframeOpen(true);
      return;
    }
    setKeyframeBusy(true); setError(""); setKeyframeOpen(true);
    try {
      const {data} = await apiClient.post<State>(`${base}/${clip.key}/keyframe-refresh`, {revision: revisionKey}, {timeout: 900000});
      applyClip(data, clip.key, {revision: revisionKey, index: frameIndex, keepMode: true});
      setNotice("关键图已在本机重算，先看预览再决定用哪一版；还没有发送。");
    } catch (e) {
      setKeyframeOpen(false);
      setError(describeRequestError(e));
    } finally { setKeyframeBusy(false); }
  };

  const keyframeApplied = (data: State, action: "accept" | "discard") => {
    if (!clip) return;
    const updated = data.clips[clip.key];
    setKeyframeOpen(false);
    if (action === "accept" && updated?.active_revision) {
      applyClip(data, clip.key, {revision: updated.active_revision, index: frameIndex, keepMode: true});
      setMode("教练");
      setNotice("已用新版关键图。现在核对新的送审画面，确认后才会发送。");
    } else {
      applyClip(data, clip.key, {revision: revisionKey, index: frameIndex, keepMode: true});
      setNotice("已保留原版关键图，没有发送任何内容。");
    }
    setHistoryRefresh(n => n + 1);
  };

  if (disabled) return null;

  const combinedBusy = busy || state?.discover_status || (clip?.tracking_status === "running" ? "正在跟踪滑手…" : "");
  const currentSaved = [...history].reverse().find(item => clip && revisionKey && item.clip === clip.key && item.revision === revisionKey && item.current && item.status === "saved");
  const latestSaved = [...history].reverse().find(item => clip && revisionKey && item.clip === clip.key && item.revision === revisionKey && item.current && item.status === "saved" && item.mode === "lesson");
  const hasAnswer = Boolean(currentSaved);
  const coachState = clip?.coach_state;
  const localOnly = Boolean(coachState?.local_only);
  const pendingKeyframes = clip?.revision_review?.kind === "keyframes"
    && clip.revision_review.status === "pending";
  const nextStep = pendingKeyframes
    ? {action: "update_keyframes", label: "继续确认新版关键图", note: "关键图已在本机重算，先看预览再决定，不会发送。"}
    : nextStepFor(coachState, hasAnswer);
  const ambiguity = clip?.ambiguity;
  const ambiguityKey = ambiguity && clip
    ? `${clip.key}|${ambiguity.revision ?? clip.active_revision}|${ambiguity.frame}|${ambiguity.frame_sha}`
    : "";
  const ambiguityVisible = Boolean(ambiguity && !historical && ambiguityDismissed !== ambiguityKey);
  const currentFocus = latestSaved?.practice;
  const currentLesson = hasAnswer && latestSaved?.times
    ? {clip: latestSaved.clip, revision: latestSaved.revision, range: latestSaved.range} : null;
  const mostImportant = localOnly
    ? (coachState?.local_only_reason || "这段原片只在本机复盘，没有对外发送入口。")
    : editing
    ? (selectionMode === "reanchor" ? "在同一个人跟丢的断点处重新点一下他，只从断点继续。" : selectionMode === "single" ? "选一个现成的人物框，只纠正当前这一帧。" : "点一下现在要看的孩子，看前中后三张画面，再按「就是他」。")
    : !clip ? "先在原片里找动作，或手动选一段来逐帧核对。"
      : !clip.active_revision ? (clip.pending_seed?.candidate == null ? "画面里不止一个人：点一下要跟的孩子，确认后才开始跟踪。" : "先确认画面里的孩子；系统推荐了滑手，仍需要你按「就是他」。")
        : !coachRange ? "还没定动作范围：在时间线上选好起点和终点。"
          : currentFocus?.priority || currentFocus?.drill || currentFocus?.text ? (currentFocus.priority || currentFocus.drill || currentFocus.text)!
            : hasAnswer ? "已有 AI 评价，点开就能逐句核对依据。" : "请 AI 教练评价：先看实际要发出的短片和图片。";

  const selectedBox = drawnBox ?? (choice != null ? asBox(frame?.candidates[choice]) : null);
  const pickTriple = clip ? (() => {
    const last = clip.frames.length - 1;
    if (last < 0) return [];
    // review_range holds frame indexes. Before the first track the clip has
    // no review_range, and window is the source duration in seconds, so use
    // the whole frame list rather than treating seconds as frame indexes.
    const [first, end] = clip.review_range ?? [0, last];
    const start = clamp(Math.min(first, end), 0, last);
    const stop = clamp(Math.max(first, end), 0, last);
    const mid = Math.floor((start + stop) / 2);
    const indices = [start, mid, stop].filter((v, i, list) => list.indexOf(v) === i).sort((a, b) => a - b);
    if (indices.length < 3) {
      for (const extra of [0, last, Math.floor(last / 2)]) {
        if (!indices.includes(extra)) indices.push(extra);
        if (indices.length === 3) break;
      }
      indices.sort((a, b) => a - b);
    }
    return indices.slice(0, 3);
  })() : [];
  function pendingOr(source: Clip) {
    const seed = source.pending_seed;
    if (seed && !source.active_revision) return seed.index;
    return source.anchor;
  }

  const rangeForTimeline = coachRange;
  const videoTrack: FilmTrack | undefined = clip ? {
    scope: actionScope,
    frames: clip.frames.flatMap((item, index) => item.seek_time != null && Number.isFinite(item.seek_time) && item.seek_time >= 0 ? [{
      index, time: item.seek_time, image: frameImage(base, clip.key, index),
      stage: (() => {
        const mark = motionMarks.find(entry => entry.index === index);
        return mark?.label;
      })(),
    }] : []),
    range: coachRange && clip.frames[coachRange[0]]?.seek_time != null && clip.frames[coachRange[1]]?.seek_time != null && clip.frames[coachRange[1]].seek_time! > clip.frames[coachRange[0]].seek_time!
      ? [clip.frames[coachRange[0]].seek_time!, clip.frames[coachRange[1]].seek_time!] : undefined,
    openPose: undefined,
  } : undefined;
  const marksForTimeline = (() => {
    const marks: {index: number; label: string}[] = [];
    for (const item of motionMarks) marks.push({index: item.index, label: `${item.label} · ${item.time.toFixed(3)} 秒`});
    for (const [stage, index] of Object.entries(clip?.jump_story_manual?.[revisionKey ?? ""] ?? {})) {
      if (index != null) marks.push({index, label: phaseNames[stage] ?? stage});
    }
    return marks;
  })();

  const selectClip = (nextKey: string) => {
    if (!state || !state.clips[nextKey]) return;
    const next = state.clips[nextKey];
    const nextIndex = next.review_range?.[0] ?? next.anchor;
    const time = next.frames[nextIndex]?.seek_time ?? null;
    applyClip(state, nextKey, {keepMode: false});
    setNotice("");
    if (ready && next.active_revision && time != null) {
      setHeldTime(time);
      setPendingVideoSeek(time);
    } else {
      setPendingVideoSeek(null);
    }
  };

  const scopeSelects = clip ? <>
    <label className="sr-inline-select">已保存片段
      <select aria-label="片段" value={clip.key} disabled={!!combinedBusy || editing} onChange={e => selectClip(e.target.value)}>
        {Object.values(state?.clips ?? {}).map((item, i) => <option key={item.key} value={item.key}>#{i + 1} · {item.active_revision ? "已复盘" : "待确认"} · {item.window[0].toFixed(1)}–{item.window[1].toFixed(1)} 秒</option>)}
      </select>
    </label>
    {revision && <label className="sr-inline-select">修订
      <select aria-label="修订" value={revisionKey ?? ""} disabled={!!combinedBusy || editing} onChange={e => changeRevision(e.target.value)}>
        {Object.entries(clip.revisions).map(([key, item], i) => <option key={key} value={key}>第 {i + 1} 版 · {key === clip.active_revision ? "当前" : clip.revision_review?.kind === "keyframes" && clip.revision_review.child === key && clip.revision_review.status === "pending" ? "待确认新版" : "历史"} · {item.reanchor ? "重锚接续" : item.association_version === "coach-target-only-v1" ? "只选人" : "跟踪分析"}</option>)}
      </select>
    </label>}
  </> : null;

  // 移动端唯一的教练入口旁边只留一句可送/不可送的原因；更细的原因在教练面板里展开。
  const coachGate = editing ? "" : localOnly ? "仅本地复盘，不外发" : !clip ? "" : !clip.active_revision ? "先确认主角，才能准备评价"
    : clip.tracking_status === "running" || state?.discover_status || busy ? "正在处理，完成后再送评"
      : historical ? "历史修订只读，不能重发"
        : !coachRange ? "还没定动作范围，暂不能送评" : "";
  const coachLabel = localOnly ? (mode === "骨架" ? "补选主角" : "看骨架") : nextStep.label;
  const mobilePrevDisabled = editing ? frameIndex <= 0 : mode === "原片" ? !clip || clip.frames.length < 2 : frameIndex <= 0;
  const mobileNextDisabled = editing ? frameIndex >= lastFrame : mode === "原片" ? !clip || clip.frames.length < 2 : frameIndex >= lastFrame;
  const stageBox = sameFrame ? shownFrame ?? frame : frame;
  const stageStyle = stageBox ? ({aspectRatio: `${stageBox.width} / ${stageBox.height}`, "--sr-ratio": stageBox.width / stageBox.height} as CSSProperties) : undefined;
  const runNextStep = () => {
    if (!clip) return;
    if (localOnly) {
      if (mode === "骨架") beginSelection("replace"); else switchMode("骨架");
      return;
    }
    if (nextStep.action === "confirm_actor") { beginSelection("replace"); return; }
    if (nextStep.action === "set_range") { void saveRange(0, Math.max(1, lastFrame)); return; }
    if (nextStep.action === "update_keyframes") { void runKeyframeRefresh(); return; }
    switchMode("教练");
  };
  const barLabel = mode === "教练" ? "回到画面" : coachLabel;
  const barAction = mode === "教练" ? () => switchMode("骨架") : runNextStep;

  return <div className="sr-page">
    <header className="sr-header">
      <Link className="sr-back" to="/library"><ArrowLeft size={18}/>片库</Link>
      <div className="sr-title">
        <h1>{analysis.action_type} · {analysis.skater_name || "当前档案"}</h1>
        <p>{analysis.action_subtype && analysis.action_subtype !== "未指定" ? analysis.action_subtype + " · " : ""}{(analysis as AnalysisDetail & {session_date?: string}).session_date || "未关联课次"} · {analysis.media_status === "ready" ? "原片可播放" : "原片处理中"}</p>
      </div>
      {clip && <div className="sr-header-actions">{scopeSelects}</div>}
    </header>

    {combinedBusy && <p className="sr-banner info" role="status">{state?.discover_status ?? clip?.progress ?? combinedBusy}</p>}
    {error && <p className="sr-banner error" role="alert">{error}<button type="button" className="sr-chip-btn" onClick={() => setError("")}>知道了</button></p>}
    {notice && !editing && <p className="sr-banner info" role="status">{notice}<button type="button" className="sr-chip-btn" onClick={() => setNotice("")}>关闭</button></p>}
    {pendingOriginal && !editing && <p className="sr-banner info" role="status">
      正在等 F{frameIndex + 1} 的原图真正显示，随后回到原片 {frame?.seek_time?.toFixed(3) ?? "?"} 秒。
      <button type="button" className="sr-chip-btn" onClick={() => finishSwitchToOriginal(heldTime)}>先回原片原处</button>
    </p>}
    {clip?.revision_review && !editing && <section className="sr-state-card" aria-label={clip.revision_review.kind === "keyframes" ? "关键图更新候选版" : "重新跟踪候选版"} role="status">
      {clip.revision_review.kind === "keyframes" ? <>
        <strong>{clip.revision_review.status === "accepted" ? "已用新版关键图" : "关键图已按当前模型重算 · 还没发送"}</strong>
        <p>{clip.revision_review.status === "accepted"
          ? "旧回答还留在原修订的历史里；新版评价请用当前材料重新预览。"
          : "原画没有换；先逐张看新版辅助线和去掉的关节，再决定保留原版还是用新版。"}</p>
        <div className="sr-row-actions">
          {clip.revision_review.status === "accepted"
            ? <button type="button" className="secondary" disabled={!!busy} onClick={() => void decideRevisionReview("undo")}><Undo2 size={16}/>撤销用新版，恢复原版</button>
            : <>
              <button type="button" className="primary" disabled={!!busy || keyframeBusy} onClick={() => setKeyframeOpen(true)}>查看关键图并决定</button>
              <button type="button" className="secondary" disabled={!!busy || keyframeBusy} onClick={() => void decideRevisionReview("discard", clip.revision_review!.child)}>保留原版</button>
            </>}
        </div>
      </> : <>
        <strong>{clip.revision_review.status === "accepted" ? "已切到新版" : "重新跟踪结果 · 候选版尚未切换"}</strong>
        <p>新找回 {clip.revision_review.counts.found ?? 0} 个原片时刻，丢失 {clip.revision_review.counts.lost ?? 0}，疑似换人 {clip.revision_review.counts.changed ?? 0}。原版仍可看；退步或有冲突不会自动替换。</p>
        {!!clip.revision_review.ranges?.length && <p className="sr-fine">
          {clip.revision_review.ranges.slice(0, 6).map(range =>
            `${range.kind === "found" ? "新找回" : range.kind === "lost" ? "丢失" : "疑似换人"} F${range.first_index + 1}${range.first_index === range.last_index ? "" : `–F${range.last_index + 1}`}（${range.count} 个原片时刻）`).join("；")}
          {clip.revision_review.ranges.length > 6 ? "；等" : ""}
        </p>}
        <div className="sr-row-actions">
          {clip.revision_review.status === "accepted"
            ? <button type="button" className="secondary" disabled={!!busy} onClick={() => void decideRevisionReview("undo")}><Undo2 size={16}/>撤销用新版，恢复原版</button>
            : <>
              <button type="button" className="primary" disabled={!!busy} onClick={() => void decideRevisionReview("accept", clip.revision_review!.child)}>用新版</button>
              <button type="button" className="secondary" disabled={!!busy} onClick={() => void decideRevisionReview("discard", clip.revision_review!.child)}>保留原版</button>
              <button type="button" className="secondary" disabled={!!busy} onClick={() => changeRevision(clip.revision_review!.child)}>先看新版</button>
            </>}
        </div>
      </>}
    </section>}

    {!state && !error && <div className="sr-empty" role="status">正在读取原片与保存的复盘…</div>}

    {state && !clip && <section className="sr-empty">
      <h2>{analysis.media_status === "ready" ? "这段视频还没有可选片段" : "原片还在准备中"}</h2>
      <p>{analysis.media_status === "ready" ? "让系统先从原片里找滑手和动作，找到后仍由你确认画面里是孩子。" : "原片准备好后就能逐帧回看，也可以继续处理其他课。"}</p>
      <button type="button" className="primary" disabled={!!combinedBusy || analysis.media_status !== "ready"} onClick={() => void discover()}>在原片里找动作</button>
    </section>}

    {state && clip && frame && <>
      {clip.revision_review?.kind === "keyframes" && clip.revision_review.status === "pending" && keyframeOpen && <KeyframePreview
        key={clip.revision_review.child} id={id} base={base} clip={clip}
        onApplied={keyframeApplied} onClose={() => setKeyframeOpen(false)}/>}
      <div className={"sr-layout" + (mode === "教练" ? " coach-mode" : "") + (sideCollapsed ? " side-collapsed" : "")}>
        <section className="sr-stage" aria-label="主舞台">
          <div className="sr-stage-top">
            <div className="sr-actor-pill">
              <span className="sr-avatar" aria-hidden="true">{analysis.skater_name?.slice(0, 1) || "孩"}</span>
              <div>
                <strong>{editing ? "正在选主角" : "当前主角"}：{analysis.skater_name || "当前档案"}</strong>
                <small>{editing ? (selectionMode === "reanchor" ? "断点接续" : selectionMode === "single" ? "单帧纠正" : "整段换人") : (historical ? "历史修订 · 只读" : clip.active_revision ? (rowStatusLabels[row?.status ?? ""] ?? "已开始复盘") : "等待确认主角")}</small>
              </div>
            </div>
            {!editing && <button type="button" className="secondary sr-mobile-actor" disabled={!clip.active_revision || !!combinedBusy} onClick={() => beginSelection("replace")}><Crosshair size={16}/>换主角</button>}
            {!editing && mode !== "教练" && <button type="button" className="primary sr-top-action" disabled={!!combinedBusy || keyframeBusy} onClick={runNextStep}>{keyframeBusy ? "正在处理…" : coachLabel}</button>}
            <div className="sr-stage-controls">
              <div className="sr-modes" role="group" aria-label="复盘模式">
                {(["原片", "骨架", "分解"] as StageMode[]).map(item =>
                  <button key={item} type="button" aria-pressed={mode === item} disabled={editing} onClick={() => switchMode(item)}>
                    {item === "原片" && "原片"}{item === "骨架" && "骨架"}{item === "分解" && "分解"}
                  </button>)}
              </div>
              <button type="button" className="sr-chip-btn sr-collapse" aria-pressed={sideCollapsed} onClick={() => setSideCollapsed(v => !v)}>{sideCollapsed ? "展开侧栏" : "收起侧栏"}</button>
            </div>
          </div>
          {localOnly && !editing && <p className="sr-local-flag" role="status">
            <strong>仅本地复盘</strong><span>{coachState?.local_only_reason || "这段原片只在本机回看，不外发。"}</span>
          </p>}
          {ambiguityVisible && ambiguity && clip && clip.frames[ambiguity.frame] && (() => {
            const source = clip.frames[ambiguity.frame];
            return <section className="sr-ambiguity" role="alertdialog" aria-label="只问这一张">
              <div className="sr-ambiguity-head">
                <div>
                  <span className="sr-eyebrow">只问这一张</span>
                  <h2>这里有两个人，请点你的孩子</h2>
                  <p>只需要确认这一帧；前后在争议段内重新追，其他段保留。不是在给孩子打分。</p>
                </div>
                <button type="button" className="sr-chip-btn" disabled={ambiguityBusy} onClick={() => setAmbiguityDismissed(ambiguityKey)}>先跳过</button>
              </div>
              <div className="sr-ambiguity-stage">
                <svg viewBox={`0 0 ${source.width} ${source.height}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`F${ambiguity.frame + 1} 两个候选框`}>
                  <image href={`/api${base}/${clip.key}/image/${ambiguity.frame}`} x="0" y="0" width={source.width} height={source.height}/>
                  {ambiguity.boxes.map((box, slot) => {
                    const chosen = ambiguityPick === slot;
                    return <g key={slot}>
                      <rect x={box[0]} y={box[1]} width={box[2] - box[0]} height={box[3] - box[1]}
                        className={"sr-ambiguity-box" + (chosen ? " chosen" : "")}
                        onClick={() => setAmbiguityPick(slot)}/>
                      <circle cx={box[0] + 16} cy={box[1] + 18} r="14" className={"sr-ambiguity-num" + (chosen ? " chosen" : "")}
                        onClick={() => setAmbiguityPick(slot)}/>
                      <text x={box[0] + 16} y={box[1] + 24} textAnchor="middle"
                        className="sr-ambiguity-num-text" pointerEvents="none">{slot + 1}</text>
                    </g>;
                  })}
                </svg>
              </div>
              <div className="sr-ambiguity-pick" role="group" aria-label="选择这一帧里的孩子">
                {ambiguity.boxes.map((box, slot) => <button key={slot} type="button" aria-pressed={ambiguityPick === slot}
                  className={"secondary" + (ambiguityPick === slot ? " chosen" : "")}
                  onClick={() => setAmbiguityPick(slot)}>
                  第 {slot + 1} 个框 · {Math.round(box[2] - box[0])}×{Math.round(box[3] - box[1])}
                </button>)}
              </div>
              <div className="sr-ambiguity-actions">
                <button type="button" className="primary" disabled={ambiguityBusy || ambiguityPick == null}
                  onClick={() => void chooseAmbiguity(ambiguityPick)}>
                  {ambiguityBusy ? "正在只重追这一段…" : ambiguityPick == null ? "先点一个框" : "就是他，只确认这一帧"}
                </button>
                <button type="button" className="secondary" disabled={ambiguityBusy} onClick={() => void chooseAmbiguity(null)}>都不是</button>
                <button type="button" className="secondary" disabled={ambiguityBusy} onClick={() => setAmbiguityDismissed(ambiguityKey)}>先跳过</button>
              </div>
              <p className="sr-fine">这个选择只绑定 F{ambiguity.frame + 1} 的当前画面和候选框；换人、换范围后旧问题会失效。</p>
            </section>;
          })()}

          {mode === "原片" && !editing && <div className="sr-video-wrap">
            {ready ? <StudioPlayer ref={player} manifest={manifest!} track={videoTrack} hideTools onSkeleton={() => switchMode("骨架")} onToolbar={false}/> : <div className="sr-stage-fallback"><p role="status">{combinedBusy || "原片暂时不可播放，可继续看已保存的逐帧画面。"}</p><button type="button" className="secondary" onClick={() => { setMode("骨架"); setSameFrame(true); }}>看逐帧骨架</button></div>}
          </div>}

          {mode !== "原片" && mode !== "教练" && !editing && <>
            {mode === "骨架" && <div className="sr-stage-tools">
              <span className={"sr-chip " + (sameFrame ? "ok" : "warn")}>{sameFrame ? "逐帧" : "原片这一刻没有同帧分析"}</span>
              <span className="sr-source-line">F{shownIndex >= 0 ? shownIndex + 1 : frameIndex + 1} / {clip.frames.length}{shownFrame && ` · 原片 ${shownFrame.seek_time != null ? shownFrame.seek_time.toFixed(3) + " 秒" : "时刻不可跳转"}`}</span>
              {!sameFrame && <span className="sr-warn-text">保留原片时刻，不贴最近骨架。</span>}
              <div className="sr-zoom" role="group" aria-label="画面放大">
                <button type="button" aria-label="缩小" title="缩小" disabled={zoom <= 1} onClick={() => setZoom(value => clamp(Number((value - 0.25).toFixed(2)), 1, 4))}><Minus size={18}/></button>
                <span>{Math.round(zoom * 100)}%</span>
                <button type="button" aria-label="放大" title="放大" disabled={zoom >= 4} onClick={() => setZoom(value => clamp(Number((value + 0.25).toFixed(2)), 1, 4))}><Plus size={18}/></button>
                <button type="button" aria-pressed={fitMode === "full"} onClick={() => { setFitMode("full"); setZoom(1); }}>全景</button>
                <button type="button" aria-pressed={fitMode === "actor" && zoom === 1} disabled={!reasonableActorRow(shownRow)} onClick={() => { setFitMode("actor"); setZoom(1); }}>跟随全身</button>
                <span className="sr-zoom-hint">双击画面放大／复位</span>
              </div>
            </div>}
            {mode === "骨架" && <div className={"sr-frame-stage" + (sameFrame ? "" : " no-evidence")} style={stageStyle}
              onDoubleClick={event => { event.preventDefault(); setZoom(value => value > 1 ? 1 : 2); }}>
              {sameFrame && shown && <>
                <FramePhoto group={shown} viewBox={viewBox}/>
                <svg ref={stageSvg} className="sr-svg" viewBox={viewBox.join(" ")} preserveAspectRatio="xMidYMid meet" aria-label="同帧原图与骨架标记">
                  <SkeletonOverlay row={shownRow} pose={shownPose} frame={shownFrame!}/>
                </svg>
              </>}
              {sameFrame && !shown && imageStatus !== "error" && <div className="sr-frame-loading" role="status">正在读取原帧…</div>}
              {sameFrame && !shown && imageStatus === "error" && <div className="sr-frame-error static" role="alert"><span>F{frameIndex + 1} 原图暂时读不到。</span><button type="button" className="sr-chip-btn" onClick={retryImage}>重新读取</button></div>}
              {sameFrame && shown && targetPending && imageStatus !== "error" && <span className="sr-frame-loading-chip" role="status">正在加载 F{frameIndex + 1}… 保留上一张完整画面</span>}
              {sameFrame && shown && imageStatus === "error" && <div className="sr-frame-error" role="alert"><span>F{frameIndex + 1} 原图暂时读不到，保留上一张完整画面，不贴这一帧的标记。</span><button type="button" className="sr-chip-btn" onClick={retryImage}>重新读取</button></div>}
              {!sameFrame && <div className="sr-no-evidence static" role="status">
                <strong>原片 {heldTime?.toFixed(3) ?? "当前"} 秒还没有同帧分析</strong>
                <span>不贴最近骨架，也不把别处的帧当成这一刻。可以回到原片这一刻，或明确查看最近已分析的 F{frameIndex + 1}。</span>
                <div className="sr-row-actions">
                  {heldTime != null && <button type="button" className="secondary" onClick={() => openOriginal(heldTime)}>回到原片这一刻</button>}
                  <button type="button" className="primary" onClick={() => { setSameFrame(true); setFramePicked(true); }}>查看最近已分析帧</button>
                </div>
              </div>}
            </div>}
            {mode === "骨架" && sameFrame && shown && <div className="sr-skeleton-notes">
              <div className="sr-state-row">
                <span className={"sr-state " + (shownPose?.skeleton_state?.wired ? "ok" : "off")}>连线：{shownPose?.skeleton_state?.wired ? "有" : "无"}</span>
                <span className={"sr-state " + (shownPose?.skeleton_state?.complete ? "ok" : "off")}>完整：{shownPose?.skeleton_state?.complete ? "是" : "否"}</span>
                <span className={"sr-state " + (shownPose?.skeleton_state?.aligned ? "ok" : "off")}>套准：{shownPose?.skeleton_state?.aligned ? "是" : "否"}</span>
                <span className={"sr-state " + (shownPose?.skeleton_state?.coach_ready ? "ok" : "off")}>可供教练评价：{shownPose?.skeleton_state?.coach_ready ? "可以" : "不够"}</span>
              </div>
              {shownRow && <p className="sr-row-note">
                <strong>{rowStatusLabels[shownRow.status] ?? shownRow.status}</strong>
                {shownRow.source && ` · ${shownRow.source === "manual_box" ? "手绘框" : shownRow.source.startsWith("recall_yolo_") ? `原片 ${shownRow.source.split("_").pop()} 补检框` : "检测框"}`}
                {shownPose?.connections.length ? ` · 骨架 ${shownPose.connections.length} 条连线` : " · 无可用骨架"}
                {(shownPose?.reason || shownRow.reason) && ` · ${poseReasonLabels[shownPose?.reason ?? ""] ?? rowReasonLabels[shownPose?.reason ?? shownRow.reason] ?? (shownPose?.reason || shownRow.reason)}`}
                {!!shownPose?.skeleton_state?.limbs && ` · 左臂${shownPose.skeleton_state.limbs.arms?.left?.complete ? "完整" : "缺"}、右臂${shownPose.skeleton_state.limbs.arms?.right?.complete ? "完整" : "缺"}、左腿${shownPose.skeleton_state.limbs.legs?.left?.complete ? "完整" : "缺"}、右腿${shownPose.skeleton_state.limbs.legs?.right?.complete ? "完整" : "缺"}`}
              </p>}
              <button type="button" className="sr-chip-btn" disabled={displayFrame?.seek_time == null || historical} onClick={() => displayFrame?.seek_time != null && openOriginal(displayFrame.seek_time)}>回到原片这一帧</button>
            </div>}
            {mode === "分解" && <DecomposeStage
              clip={clip} range={coachRange} sequence={savedSequence} sequenceRevision={priorSequence?.id} historical={historical}
              sequenceImages={sequenceImages} motionFrames={clip.motion_frames ?? []} motionMarks={motionMarks}
              busy={sequenceBusy || !!combinedBusy} index={frameIndex} onSeekFrame={openFrame}
              onSeekOriginal={openOriginal}
              onGenerateAutomatic={() => void generateSequence(true)} onGenerateManual={() => void generateSequence(false)}
              hasJump={hasJump} automaticStory={automaticStory} manualStory={manualStory}
              onStoryStage={revision && !historical ? saveJumpStage : undefined}
              currentStoryIndex={coachRange && frameIndex >= coachRange[0] && frameIndex <= coachRange[1] && row?.box ? frameIndex : undefined}
              onReference={reference ? () => setDecomposeSource("reference") : undefined}
            />}
          </>}

          {mode === "分解" && decomposeSource === "reference" && reference && !editing && <div className="sr-reference-layout">
            <div className="sr-reference-bar" role="group" aria-label="原片与参考示范切换">
              <button type="button" className="secondary" onClick={() => setDecomposeSource("real")}>我的原片</button>
              <span className="sr-chip ok" aria-current="true">参考示范</span>
              <span className="sr-fine">示范以自己参考秒记时，不改动原片位置与动作范围；并排画面只供本人对照。</span>
            </div>
            <div className="sr-ref-real">
              <DecomposeStage
                clip={clip} range={coachRange} sequence={savedSequence} sequenceRevision={priorSequence?.id} historical={historical}
                sequenceImages={sequenceImages} motionFrames={clip.motion_frames ?? []} motionMarks={motionMarks}
                busy={sequenceBusy || !!combinedBusy} index={frameIndex} onSeekFrame={openFrame}
                onSeekOriginal={openOriginal}
                onGenerateAutomatic={() => void generateSequence(true)} onGenerateManual={() => void generateSequence(false)}
                hasJump={hasJump} automaticStory={automaticStory} manualStory={manualStory}
                onStoryStage={revision && !historical ? saveJumpStage : undefined}
                currentStoryIndex={coachRange && frameIndex >= coachRange[0] && frameIndex <= coachRange[1] && row?.box ? frameIndex : undefined}
              />
            </div>
            <div className="sr-reference-wrap">
              {typeof reference === "function" ? reference({
                frameIndex, frameTime: frame.seek_time ?? heldTime, manualStory, automaticStory,
                onSeekOriginal: time => openOriginal(time), zoom, fitMode,
              }) : reference}
            </div>
          </div>}

          {mode !== "教练" && !editing && !localOnly && <div className={`sr-next-step ${nextStep.action === "update_keyframes" ? "attention" : ""}`} aria-label="下一步">
            {nextStep.note && <p>{nextStep.note}</p>}
            <button type="button" className="primary" disabled={!!combinedBusy || keyframeBusy} onClick={runNextStep}>
              {keyframeBusy ? "正在 NAS 重算关键图…" : nextStep.label}<ArrowRight size={18}/>
            </button>
          </div>}

          {mode !== "教练" && !editing && localOnly && <div className="sr-next-step local" aria-label="本地复盘入口">
            <p>原作者、骨架和分解都留在这台设备上；外发入口已关闭。</p>
            <div className="sr-row-actions">
              <button type="button" className="primary" disabled={!!combinedBusy} onClick={() => { if (mode === "骨架") beginSelection("replace"); else switchMode("骨架"); }}>{mode === "骨架" ? "补选主角" : "看骨架"}</button>
              <button type="button" className="secondary" disabled={!!combinedBusy} onClick={() => beginSelection("replace")}>补选主角</button>
            </div>
          </div>}

          {mode === "教练" && !editing && <CoachPanel
            id={id} base={base} clip={clip} revision={revision} revisionKey={revisionKey} historical={historical}
            coachRange={coachRange} rows={rows} frameIndex={frameIndex} frame={frame}
            actorName={analysis.skater_name || "当前档案"} action={analysis.action_type || "动作"} busy={!!combinedBusy}
            canConfirm={!!who && analysis.skater_id === who} who={who} onConfirm={onConfirm}
            onSeekEvidence={(index, time, target) => revealEvidence(index, time, target)}
            onOpenSelection={() => beginSelection("replace")}
            onSaveRange={(first, last) => saveRange(first, last)}
            onRefreshHistory={() => { setHistoryRefresh(n => n + 1); }}
            history={history}
            deepReceipt={query.get("coach")} deepTime={query.get("at") != null && Number.isFinite(Number(query.get("at"))) ? Number(query.get("at")) : null}
            sequenceImage={savedSequence?.coach_image}
            onSwitchCurrent={() => { if (clip.active_revision) changeRevision(clip.active_revision); }}
            onCropRequest={() => setMode("骨架")}
            coachState={coachState}
            onRefreshKeyframes={() => void runKeyframeRefresh()}
          />}

          {editing && <SelectionStage/>}
        </section>

        {mode !== "原片" && !editing && <aside className="sr-frame-timeline-wrap">
          <FrameTimeline clip={clip} frameIndex={frameIndex} onChange={setFrame} rows={rows} range={rangeForTimeline} marks={marksForTimeline}
            onRangeStep={!historical && clip.active_revision === revisionKey ? (which, index) => {
              const current = coachRange ?? [0, clip.frames.length - 1];
              const next: [number, number] = which === "start" ? [index, Math.max(index + 1, current[1])] : [Math.min(current[0], index - 1), index];
              if (next[0] < 0 || next[1] > lastFrame || next[0] >= next[1]) { setError("起点必须早于终点，并且都在片段内。"); return; }
              void saveRange(next[0], next[1]);
            } : undefined}/>
          <div className="sr-stage-note">
            {clip.tracking_status === "interrupted" && <p role="status">上次跟踪中断，选人已保存；可以重新选人继续。</p>}
            {rangeForTimeline && !historical && <p>动作范围：F{rangeForTimeline[0] + 1}–F{rangeForTimeline[1] + 1} · {clip.frames[rangeForTimeline[0]].seek_time?.toFixed(3) ?? "?"}–{clip.frames[rangeForTimeline[1]].seek_time?.toFixed(3) ?? "?"} 秒</p>}
            {revision && !historical && revision.choice.index === frameIndex && clip.active_revision === revisionKey && <button type="button" className="sr-chip-btn" onClick={() => beginSelection("replace")}>整段换人（从这一帧重新选）</button>}
            {(reanchorStatus === "target_unconfirmed" || reanchorStatus === "not_detected") && <button type="button" className="sr-chip-btn" disabled={!!combinedBusy} onClick={() => beginSelection("reanchor")}>同一人从这里继续跟踪</button>}
            {row && !row.pose?.connections.length && frame.candidates.length > 0 && !historical && selectionMode !== "single" && <button type="button" className="sr-chip-btn" disabled={!!combinedBusy} onClick={() => beginSelection("single")}>只改这一帧</button>}
            {historical && <span className="sr-chip warn">历史修订 · 只能回看</span>}
          </div>
        </aside>}

        <button type="button" className="sr-more-toggle" aria-expanded={mobileMore} onClick={() => setMobileMore(v => !v)}>
          <NotebookPen size={16}/>{mobileMore ? "收起片段、修订、重算与备注" : "更多：片段、修订、重算与备注"}
        </button>
        <div className={"sr-mobile-drawer" + (mobileMore ? " open" : "")}>
          {clip && <div className="sr-mobile-scope">{scopeSelects}</div>}
        <aside className="sr-side">
          <div className="sr-side-block sr-actor-card">
            <div className="sr-side-title"><span>当前主角</span><strong>{analysis.skater_name || "当前档案"}</strong></div>
            <p>{editing ? "正在选人" : clip.active_revision ? (historical ? "正在看历史修订" : "已跟住当前主角，可逐帧核对。") : "还没确认主角，先确认画面里是孩子。"}</p>
            <button type="button" className="primary" disabled={!!combinedBusy || editing || !clip.active_revision} onClick={() => beginSelection("replace")}><Crosshair size={18}/>换主角</button>
            {clip.active_revision && !historical && !combinedBusy && <button type="button" className="secondary" onClick={() => void refreshAnalysis(false)}><RefreshCw size={18}/>按当前主角重新分析</button>}
            {clip.active_revision && !historical && !combinedBusy && (clip.review_range?.[0] !== 0 || clip.review_range?.[1] !== clip.frames.length - 1) && <button type="button" className="secondary" onClick={() => void refreshAnalysis(true)}>重新分析整段原片</button>}
          </div>

          <div className="sr-side-block sr-important">
            <div className="sr-side-title"><span>当前最重要的一件事</span></div>
            <p>{mostImportant}</p>
            {currentFocus && <Link className="sr-link" to={`/analysis/${id}?${new URLSearchParams({
              coach: latestSaved?.fingerprint ?? "", at: String(currentFocus.frames?.[0]?.time ?? ""),
              ...(latestSaved?.clip ? {clip: latestSaved.clip} : {}), ...(latestSaved?.revision ? {revision: latestSaved.revision} : {}),
            })}`} onClick={e => { e.preventDefault(); switchMode("教练"); }}>看这条练法</Link>}
          </div>

          <div className="sr-side-block sr-quick">
            <div className="sr-side-title"><span>轮廓与备注</span></div>
            <div className="sr-actor-tags">
              <span className={"sr-chip " + (clip.active_revision ? "ok" : "warn")}>{clip.active_revision ? "已选人" : "待确认"}</span>
              <span className={"sr-chip " + (coachRange ? "ok" : "warn")}>{coachRange ? `范围 F${coachRange[0] + 1}–F${coachRange[1] + 1}` : "未定范围"}</span>
              <span className={"sr-chip " + (hasAnswer ? "ok" : "")}>{hasAnswer ? "已有 AI 回答" : "还没有 AI 回答"}</span>
            </div>
            {!historical && !coachRange && clip.active_revision && <button type="button" className="secondary" disabled={!!combinedBusy} onClick={() => void saveRange(0, Math.max(1, lastFrame))}>先把整段设为动作范围</button>}
            <details className="sr-meta" open={metaOpen} onToggle={e => setMetaOpen((e.target as HTMLDetailsElement).open)}>
              <summary><NotebookPen size={16}/>这一帧备注与原片信息</summary>
              <label>这一帧阶段
                <select value={mark.stage} disabled={markBusy} onChange={e => setMark({...mark, stage: e.target.value})}>
                  {Object.entries(stageLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label>这一帧备注
                <textarea rows={2} maxLength={2000} value={mark.note} disabled={markBusy} onChange={e => setMark({...mark, note: e.target.value})}/>
              </label>
              <button type="button" className="secondary" disabled={markBusy} onClick={() => void saveMark()}>{markBusy ? "正在保存…" : "保存这一帧标注"}</button>
              <label>整段训练备注
                <textarea rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)}/>
              </label>
              <button type="button" className="secondary" disabled={noteBusy || note.trim() === (analysis.note ?? "")} onClick={() => void saveNote()}>{noteBusy ? "正在保存…" : "保存备注"}</button>
              {noteMessage && <small role="status">{noteMessage}</small>}
              <dl>
                <dt>练习档案</dt><dd>{analysis.skater_name || "训练档案"}</dd>
                <dt>手动标记</dt><dd>{analysis.action_type} · {analysis.action_subtype || "未指定"}</dd>
                <dt>原片清晰度</dt><dd>{readySources(manifest).map(source => source.quality === "original" ? "原画" : source.quality).join("、") || "尚未就绪"}</dd>
              </dl>
            </details>
          </div>
        </aside>
        </div>
      </div>

      <div className="sr-mobile-bar" role="group" aria-label="逐帧与教练快捷操作">
        <button type="button" aria-label={mode === "原片" && !editing ? "上一原帧" : "上一帧"} disabled={mobilePrevDisabled}
          onClick={() => editing ? switchPickFrame(frameIndex - 1) : mode === "原片" ? stepOriginalFrame(-1) : setFrame(frameIndex - 1)}><ChevronLeft/></button>
        <span className="sr-mobile-time">{editing ? "选人" : mode === "原片" ? "原片" : `F${frameIndex + 1}/${clip.frames.length}`}</span>
        <button type="button" aria-label={mode === "原片" && !editing ? "下一原帧" : "下一帧"} disabled={mobileNextDisabled}
          onClick={() => editing ? switchPickFrame(frameIndex + 1) : mode === "原片" ? stepOriginalFrame(1) : setFrame(frameIndex + 1)}><ChevronRight/></button>
        {editing ? <>
          <button type="button" className="secondary" disabled={!!busy || (selectionMode === "single" ? choice === null : choice === null && !drawnBox)} onClick={() => void submitPick()}>{selectionMode === "reanchor" ? "同一人从这里继续" : selectionMode === "single" ? "保存这一帧" : "就是他"}</button>
          <button type="button" className="secondary" disabled={!!busy} onClick={cancelSelection}>取消</button>
        </> : <div className="sr-mobile-coach-wrap">
          <button type="button" className="primary" aria-pressed={mode === "教练" && !localOnly} onClick={barAction}>{localOnly || mode === "教练" ? <Target size={17}/> : <Sparkles size={17}/>}<span>{barLabel}</span></button>
          {coachGate && <small className="sr-mobile-gate" role="status">{coachGate}</small>}
        </div>}
      </div>
    </>}
  </div>;

  function SelectionStage() {
    if (!clip || !frame) return null;
    const steps = pickTriple;
    const currentBox = drawnBox ?? dragBox ?? (choice != null ? asBox(frame.candidates[choice]) : null);
    const stageFrame = shown?.frame ?? frame;
    const instruction = selectionMode === "reanchor"
      ? "同一人从这里继续：在当前原片断点处，点一下这个孩子。"
      : selectionMode === "single" ? "只改这一帧：选一个现成的人物框，不改变其他时刻。"
        : "这是谁？先看前、中、后三张；在任一张上点一下他，确认后按「就是他」。";
    return <div className="sr-selection">
      <div className="sr-selection-head">
        <div><h2>{selectionMode === "reanchor" ? "同一人从这里继续" : selectionMode === "single" ? "只改这一帧" : "这次看谁？"}</h2><p>{instruction}</p></div>
        <button type="button" className="sr-chip-btn" disabled={!!busy} onClick={cancelSelection}><X size={16}/>取消</button>
      </div>
      {notice && <p className="sr-banner info" role="status">{notice}</p>}
      {overlap && <div className="sr-overlap" role="group" aria-label="选择重叠的人物框">
        <span>这里有 {overlap.options.length} 个人框重叠，选一个：</span>
        {overlap.options.map(index => <button key={index} type="button" className="secondary" onClick={() => selectCandidate(index, "point", overlap.point)}>第 {index + 1} 个框 · {Math.round((frame.candidates[index]?.[4] ?? 1) * 100)}%</button>)}
      </div>}
      <div className="sr-pick-triple" role="group" aria-label="前中后三张标人">
        {steps.map((index, i) => {
          const sample = clip.frames[index];
          const isCurrent = index === frameIndex;
          const selectedHere = isCurrent ? choice : null;
          return <figure key={index} className={"sr-pick-thumb" + (isCurrent ? " current" : "")}>
            <button type="button" className="sr-pick-thumb-btn" aria-pressed={isCurrent} onClick={() => { switchPickFrame(index); }}>
              {sample ? <svg viewBox={`0 0 ${sample.width} ${sample.height}`} aria-label={`F${index + 1} 候选人框`}>
                <image href={frameImage(base, clip.key, index)} width={sample.width} height={sample.height}/>
                {sample.candidates.map((box, i) => <rect key={i} x={box[0]} y={box[1]} width={box[2] - box[0]} height={box[3] - box[1]}
                  className={isCurrent && selectedHere === i ? "chosen" : ""} vectorEffect="non-scaling-stroke"
                  onClick={event => { event.stopPropagation(); setLastPick({index: frameIndex, choice, box: drawnBox, source: pickSource, point: pickPoint}); setFrameIndex(index); setFramePicked(true); setPendingOriginal(false); setSameFrame(true); setChoice(i); setDrawnBox(null); setPickSource("candidate"); setPickPoint(null); setOverlap(null); }}/>)}
              </svg> : <span>缺这一帧</span>}
              <span className="sr-pick-label">{pickTriple.length === 2 ? (i === 0 ? "前" : "后") : i === 0 ? "前" : i === pickTriple.length - 1 ? "后" : "中"} · F{index + 1} · {sample?.seek_time != null ? sample.seek_time.toFixed(3) : "?"} 秒</span>
            </button>
          </figure>;
        })}
      </div>
      <div className="sr-frame-stage selection" style={{aspectRatio: `${stageFrame.width} / ${stageFrame.height}`, "--sr-ratio": stageFrame.width / stageFrame.height} as CSSProperties}>
        {shown && <FramePhoto group={shown} viewBox={[0, 0, shown.frame.width, shown.frame.height]}/>}
        {shown && targetReady && <svg ref={stageSvg} className="sr-svg" viewBox={`0 0 ${frame.width} ${frame.height}`} preserveAspectRatio="xMidYMid meet"
          aria-label="点一下画面里的孩子" onPointerDown={onStageDown} onPointerMove={onStageMove} onPointerUp={onStageUp} onPointerCancel={onStageCancel}>
          {frame.candidates.map((box, index) => {
            const chosen = drawnBox == null && choice === index;
            return <rect key={index} x={box[0]} y={box[1]} width={box[2] - box[0]} height={box[3] - box[1]}
              className={"sr-candidate" + (chosen ? " chosen" : "")} vectorEffect="non-scaling-stroke"/>;
          })}
          {selectedBox && drawnBox == null && <rect className="sr-hand-box" x={selectedBox[0]} y={selectedBox[1]} width={selectedBox[2] - selectedBox[0]} height={selectedBox[3] - selectedBox[1]} vectorEffect="non-scaling-stroke"/>}
          {currentBox && drawnBox && <rect className="sr-hand-box" x={currentBox[0]} y={currentBox[1]} width={currentBox[2] - currentBox[0]} height={currentBox[3] - currentBox[1]} vectorEffect="non-scaling-stroke"/>}
          {pickPoint && <circle className="sr-pick-point" cx={pickPoint[0]} cy={pickPoint[1]} r={Math.max(6, frame.width / 70)} vectorEffect="non-scaling-stroke"/>}
        </svg>}
        {!shown && imageStatus !== "error" && <div className="sr-frame-loading" role="status">正在读取原帧…</div>}
        {!shown && imageStatus === "error" && <div className="sr-frame-error static" role="alert"><span>F{frameIndex + 1} 原图暂时读不到。</span><button type="button" className="sr-chip-btn" onClick={retryImage}>重新读取</button></div>}
        {shown && targetPending && imageStatus !== "error" && <span className="sr-frame-loading-chip" role="status">正在加载 F{frameIndex + 1}… 保留上一张完整画面</span>}
        {shown && imageStatus === "error" && <div className="sr-frame-error" role="alert"><span>F{frameIndex + 1} 原图暂时读不到，保留上一张完整画面。</span><button type="button" className="sr-chip-btn" onClick={retryImage}>重新读取</button></div>}
      </div>
      <p className="sr-pick-tip">点画面上的孩子、点空白处让他从原片补查，或按住拖动把他圈出来。{selectionMode === "single" ? "单帧纠正只选现成框。" : ""}</p>
      <div className="sr-pick-actions">
        <span className="sr-pick-state" role="status">{drawnBox ? "已画出手绘框" : choice != null ? `已选第 ${choice + 1} 个人物框` : pickSource === "point" && pickPoint ? "已点位置，等待确认" : "还没选人"}</span>
        <button type="button" className="secondary" disabled={!!busy || (choice === null && !drawnBox && !lastPick)} onClick={undoPick}><Undo2 size={16}/>撤销</button>
        <button type="button" className="secondary" disabled={!!busy} onClick={() => switchPickFrame(frameIndex + 1 <= lastFrame ? frameIndex + 1 : frameIndex - 1)}>换一帧</button>
        {selectionMode !== "single" && <button type="button" className="secondary" disabled={!!busy} onClick={() => { setChoice(null); setDrawnBox(null); setPickPoint(null); setPickSource("hand"); setNotice("请在画面上按住并拖动，把孩子圈出来。"); }}>手绘框</button>}
        <button type="button" className="primary sr-commit-pick" disabled={!!busy || (selectionMode === "single" ? choice === null : choice === null && !drawnBox)} onClick={() => void submitPick()}>
          <Check size={18}/>{busy ? "正在处理…" : selectionMode === "reanchor" ? "同一人从这里继续" : selectionMode === "single" ? "保存这一帧" : "就是他"}
        </button>
      </div>
    </div>;
  }

  function DecomposeStage(props: {
    clip: Clip; range?: [number, number]; sequence?: JumpSequence; sequenceRevision?: string; historical: boolean;
    sequenceImages: number[]; motionFrames: number[]; motionMarks: {index: number; label: string; time: number; clip_time: number}[];
    busy: boolean; index: number; hasJump: boolean;
    onSeekFrame: (index: number) => void; onSeekOriginal: (time: number | null) => void;
    onGenerateAutomatic: () => void; onGenerateManual: () => void;
    automaticStory: Partial<Record<JumpStage, StoryFrame>>; manualStory: Partial<Record<JumpStage, StoryFrame>>;
    onStoryStage?: (stage: JumpStage, index: number | null) => void; currentStoryIndex?: number;
    onReference?: () => void;
  }) {
    const {clip, range, sequence, historical, busy} = props;
    const [moment, setMoment] = useState<{source_id: string; label?: string; time?: number | null;
      source_image?: string; dense?: boolean} | null>(null);
    const sourceMap = Object.fromEntries(Object.values(sequence?.source_map ?? {})
      .map(item => [item.source_id, item]));
    const denseMoments = (sequence?.dense_sources ?? []).map(id => sourceMap[id])
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    const openMoment = (item: typeof moment) => {
      if (!item) return;
      setMoment(item);
    };
    const hasProduct = Boolean(sequence?.mode !== "sequence" && sequence?.image && sequence.figures && sequence.size);
    const missingStages = ["takeoff", "airborne", "landing"].filter(stage => !Object.keys(props.manualStory).includes(stage) && !Object.keys(props.automaticStory).includes(stage));
    const stageLabels: Record<string, string> = {entrance: "进入", takeoff: "离冰", airborne: "腾空", landing: "触冰", exit: "滑出"};
    const shownFrames = (sequence?.frames?.length ? sequence.frames.map(frame => frame.index)
      : props.sequenceImages.length ? props.sequenceImages : props.motionFrames)
      .filter((index): index is number => typeof index === "number" && index >= 0 && index < clip.frames.length);
    const missingLabels = sequence?.missing_stages?.length
      ? sequence.missing_stages.map(stage => stageLabels[stage] ?? phaseNames[stage] ?? stage)
      : missingStages.map(stage => phaseNames[stage] ?? stageLabels[stage] ?? stage);
    return <div className="sr-decompose">
      <div className="sr-decompose-head">
        <div>
          <h2>{hasProduct ? "同一冰场多身影分解图" : "按时间逐帧分解"}</h2>
          <p>{hasProduct ? "同一背景上的每个身影都来自真实时刻。点身影或时间标签，回到那一刻的原片。" : "不硬编跳种、五节点或跨缺口轨迹。看不清的时刻留空，只展示实际有画面的原帧。"}</p>
        </div>
        {props.onReference && <button type="button" className="secondary sr-reference-entry" onClick={props.onReference}><Sparkles size={17}/>看参考动作</button>}
      </div>
      {props.sequenceRevision && <div className="sr-banner info" role="status">
        <span>这是旧版分解图：当前修订还没生成，先显示第 {Object.keys(clip.revisions).indexOf(props.sequenceRevision) + 1} 版当时保存的图。</span>
        {!props.historical && <button type="button" className="secondary" disabled={busy} onClick={props.onGenerateAutomatic}>{busy ? "正在对齐冰场…" : "点此生成当前图"}</button>}
      </div>}
      {hasProduct ? <>
        <figure className="sr-sequence-figure">
          <img src={`/api${base}/${clip.key}/jump-sequence/${sequence!.image}`} alt="同一冰场背景上同一滑手的多个真实时刻" onError={() => setError("分解图暂时读不到，可以看下面的逐帧原画。")}/>
          {sequence!.figures!.map((figure, i) => {
            const percentX = clamp(100 * figure.point[0] / sequence!.size![0], 3, 97);
            const percentY = clamp(100 * figure.point[1] / sequence!.size![1], 4, 96);
            const ref = figure.source_id ? sourceMap[figure.source_id] : undefined;
            const time = figure.time ?? ref?.time ?? (figure.index != null ? clip.frames[figure.index]?.seek_time : null);
            return <button type="button" key={figure.source_id ?? figure.index ?? i} className="sr-sequence-point" style={{left: `${percentX}%`, top: `${percentY}%`}}
              aria-label={`身影 ${i + 1} · ${figure.source_id ?? (figure.index != null ? `F${figure.index + 1}` : "原片时刻")} · ${time?.toFixed(3) ?? "?"} 秒`}
              onClick={() => { if (figure.index != null) props.onSeekFrame(figure.index); else openMoment(ref ?? null); }}><span>{i + 1}</span></button>;
          })}
        </figure>
        <div className="sr-sequence-list" role="group" aria-label="分解图每个真实时刻">
          {sequence!.figures!.map((figure, i) => {
            const sample = figure.index != null ? clip.frames[figure.index] : undefined;
            const ref = figure.source_id ? sourceMap[figure.source_id] : undefined;
            const time = figure.time ?? ref?.time ?? sample?.seek_time ?? null;
            return <button key={figure.source_id ?? figure.index ?? i} type="button" className="sr-sequence-chip"
              onClick={() => { if (figure.index != null) props.onSeekOriginal(sample?.seek_time ?? null); else openMoment(ref ?? null); }}>
              <b>{i + 1}</b> {figure.index != null ? `F${figure.index + 1}` : "原片"} · 原片 {time?.toFixed(3) ?? "?"} 秒 · {figure.target_status === "manual_anchor" || figure.target_status === "manual_keyframe" || figure.target_status === "human_reviewed" ? "人工核对" : figure.target_status === "associated" ? "自动跟到" : figure.target_status === "timeline_dense" ? "原片时刻核验" : "未逐帧确认"}
            </button>;
          })}
        </div>
        {denseMoments.length > 0 && <div className="sr-sequence-list" role="group" aria-label="密集原帧">
          {denseMoments.map(item => <button key={item.source_id} type="button" className="sr-sequence-chip"
            title={item.source_id} onClick={() => openMoment(item)}>
            <b>密集</b> {item.label ?? item.source_id}
          </button>)}
        </div>}
        {moment && <figure className="sr-moment-preview">
          {moment.source_image && <img src={`/api${base}/${clip.key}/jump-source/${moment.source_image}`}
            alt={`${moment.source_id} 密集原帧`} onError={() => setError("这张密集原帧图暂时读不到，可以按原片时间回看。")}/>} 
          <figcaption>
            <strong>{moment.label ?? moment.source_id}</strong> · {moment.source_id} · 保存的真实原帧
            {moment.time != null && <> · 原片 {moment.time.toFixed(3)} 秒 <button type="button" className="sr-chip-btn" onClick={() => props.onSeekOriginal(moment.time ?? null)}>播放器定位</button></>}
          </figcaption>
        </figure>}
        {!!sequence?.stages && <div className="sr-sequence-list" role="group" aria-label="跳跃五阶段">
          {Object.entries(sequence.stages).map(([key, info]) => {
            const target = info.index ?? info.interval?.[0] ?? null;
            const targetId = info.source_id ?? info.interval_sources?.[0] ?? null;
            const targetRef = targetId ? sourceMap[targetId] : undefined;
            const when = info.time ?? info.interval_time?.[0]
              ?? (target != null ? clip.frames[target]?.seek_time : null) ?? targetRef?.time ?? null;
            const label = info.label || stageLabels[key] || key;
            const intervalText = info.interval_sources?.length
              ? info.interval_sources.map(id => id ? (sourceMap[id]?.label ?? id) : "缺失").join("–")
              : info.interval
                ? `F${(info.interval[0] ?? 0) + 1}–F${(info.interval[1] ?? 0) + 1}` : "";
            const canOpen = target != null || Boolean(targetRef);
            return <button key={key} type="button" className="sr-sequence-chip" disabled={!canOpen}
              onClick={() => {
                if (target != null) props.onSeekFrame(target);
                else openMoment(targetRef ?? null);
              }}>
              <b>{label}</b> {info.status === "evidenced"
                ? `${target != null ? `F${target + 1}` : (targetRef?.label ?? info.source_id ?? "原片时刻")} · ${when?.toFixed(3) ?? "?"} 秒`
                : info.status === "candidate"
                  ? `候选区间 ${intervalText} · ${info.interval_time?.[0]?.toFixed(3) ?? "?"}–${info.interval_time?.[1]?.toFixed(3) ?? "?"} 秒`
                  : (info.reason || "看不清")}
              {info.figure_index != null ? ` · 图中身影 ${info.figure_index + 1}` : info.status !== "missing" ? " · 未单独叠人影" : ""}
            </button>;
          })}
        </div>}
        {!!sequence?.alternatives?.length && sequence.alternatives.length > 1 &&
          <div className="sr-sequence-list" role="group" aria-label="动作范围内其他跳跃提名">
            {sequence.alternatives.map((item, i) => {
              const peak = item.peak ?? null;
              const sample = peak == null ? undefined : clip.frames[peak];
              const peakRef = item.peak_source_id ? sourceMap[item.peak_source_id] : undefined;
              const when = item.peak_time ?? item.time ?? sample?.seek_time ?? peakRef?.time ?? null;
              const canOpen = peak != null || Boolean(peakRef);
              return <button key={`${peak}-${i}`} type="button" className="sr-sequence-chip"
                disabled={!canOpen}
                onClick={() => { if (peak != null) props.onSeekFrame(peak); else openMoment(peakRef ?? null); }}>
                <b>{item.chosen ? "当前" : `候选 ${i + 1}`}</b>
                {peak == null
                  ? peakRef ? `${peakRef.label ?? "原片"} · ${when == null ? "时刻不可跳" : `${when.toFixed(3)} 秒`}` : "没有峰值帧"
                  : `峰值 F${peak + 1} · ${when == null ? "时刻不可跳" : `${when.toFixed(3)} 秒`}`}
                {item.checked ? " · 已相机核对" : ""}
              </button>;
            })}
          </div>}
        <p className="sr-fine">图中时刻不代表起跳或触冰的精确时刻；连续身份缺口保留原样。</p>
      </> : <>
        {shownFrames.length >= 2 ? <div className="sr-frame-strip" role="group" aria-label="带时间的分帧">
          {shownFrames.map(index => {
            const sample = clip.frames[index];
            const sampleRow = clip.review_rows[clip.active_revision ?? ""]?.[index];
            return <button type="button" key={index} className={"sr-frame-card" + (index === props.index ? " current" : "")}
              onClick={() => props.onSeekFrame(index)}>
              <img src={frameImage(base, clip.key, index)} alt={`F${index + 1} ${sample.seek_time?.toFixed(3) ?? "?"} 秒`} loading="lazy"/>
              <span>F{index + 1} · {sample.seek_time?.toFixed(3) ?? "?"} 秒</span>
              <small>{sampleRow ? (rowStatusLabels[sampleRow.status] ?? sampleRow.status) : "未分析"}</small>
            </button>;
          })}
        </div> : <p className="sr-empty-small">还没有足够的同人原帧可以排成分解图。{clip.motion_frames?.length ? "" : "这段没有可靠的跳跃动作候选。"}</p>}
        <div className="sr-missing">
          <strong>缺项</strong>
          <span>{missingLabels.length ? `尚未就能确认或仅作候选：${missingLabels.join("、")}` : "五阶段均已有原画依据。"}</span>
          {props.motionMarks.length > 0 && <span>已有参考时刻：{props.motionMarks.map(mark => `${mark.label} F${mark.index + 1} ${mark.time.toFixed(3)} 秒`).join("；")}</span>}
        </div>
      </>}
      {!historical && props.hasJump && <div className="sr-decompose-actions">
        {hasProduct && !props.sequenceRevision && <button type="button" className="secondary" disabled={busy} onClick={props.onGenerateAutomatic}>{busy ? "正在对齐冰场…" : "按最新证据重新生成分解图"}</button>}
        {!hasProduct && <button type="button" className="primary" disabled={busy} onClick={props.onGenerateAutomatic}>{busy ? "正在对齐冰场…" : "用证据原帧生成同一冰场分解图"}</button>}
        {!hasProduct && props.sequenceImages.length >= 3 && <button type="button" className="secondary" disabled={busy} onClick={props.onGenerateManual}>用选出的原帧生成分解图</button>}
        {sequence?.reason && <p className="sr-fine">上次生成未采用：{sequence.reason}</p>}
      </div>}
      {!hasProduct && props.hasJump && <JumpStoryboard automatic={props.automaticStory} manual={props.manualStory} currentIndex={props.currentStoryIndex}
        onChange={props.onStoryStage} disabled={busy} onSeek={time => props.onSeekOriginal(time)}/>}
    </div>;
  }
}

export type { FilmTrack, State};
