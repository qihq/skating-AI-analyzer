import {useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent} from "react";
import {Link, useNavigate} from "react-router-dom";
import {apiClient} from "@family/api/client";
import {useAppMode} from "@family/components/AppModeContext";
import {describeRequestError, hasSourceTime, readySources} from "@family/selfuse/selfuseCopy";
import {checkedObservation, coachVideos, modeLabels, ReviewCheck, SequencePicture, sourceLinks, type LocalDraft, type Mode, type SavedReport} from "@family/selfuse/ClipCoach";
import type {Box, Clip, CoachState, Frame, Revision, Row} from "@family/selfuse/review-model";
import {Publish} from "./practice-brief";
import {ArrowRight, CheckCircle2, Download, Play, Save, Target, Undo2} from "lucide-react";

export type Check = {status: "unchecked" | "matches" | "partial" | "disputed"; note: string; unconfirmed?: string; next_focus?: string;
  demonstration?: {index: number; time: number}};
export type TechnicalFrame = {index: number; evidence_id: string; measurement_id: string; image: number | null; image_reason: string | null;
  stream: number; pts: number; time_base: string; time: number; clip_time: number;
  binding: {state: string}; coordinates: {width: number; height: number};
  measurement: {value: number; unit: string; side: string; joints: {id: number; x: number; y: number; visibility: number}[]}};
export type VideoAsset = {time: number; end: number; duration: number; rate?: number; segment?: number; sha: string; url: string;
  crop: [number, number, number, number]; targets?: {evidence_id: string; target: {box: [number, number, number, number]; method: string; source: string}; clip_time: number}[]};
export type Coverage = {segment: number; time: number; end: number; status: "confirmed" | "target_unconfirmed";
  range: [number, number] | null; video_missing?: string; picture_missing?: string; pictures?: string[]};
export type EvidenceTarget = {clip?: string; revision?: string};
export type DroppedClause = string | {field?: string; text?: string; clause?: string; reason?: string};
export type LessonDraft = {receipt?: string; index?: number; kind?: string; action?: string; strength?: string; priority?: string;
  practice_mode?: "correct" | "consolidate" | "observe";
  drill?: string; check?: string; checkpoint?: string; observed?: string; limitation?: string; camera?: string; model?: string; text?: string;
  clip?: string; revision?: string; range?: [number, number]; historical?: boolean;
  frames?: {time: number; frame?: number; label?: string; receipt?: string; end?: number}[];
  all_frames?: {time: number; frame?: number; label?: string; receipt?: string; end?: number}[];
  claim_frames?: Record<string, {time: number; frame?: number; label?: string; receipt?: string; end?: number}[]>;
  claim_sources?: Record<string, string[]>; sources?: string[]; disputed?: string[]; direct_disputes?: string[]; practice_unsafe?: boolean;
  dropped_clauses?: DroppedClause[] | Record<string, DroppedClause | DroppedClause[]>; facts?: {id: string; kind: string; text: string; time?: number; frame?: number; segment?: number | null; body?: string; quantity?: string; direction?: string; unit?: string; confidence?: string}[];
  claim_facts?: Record<string, {id: string; text: string}[]>; evidence_gaps?: [number, number][];
  stages?: {phase: "start" | "change" | "finish"; observation: string; frames: {time: number; frame?: number; label?: string}[]}[];
  video_observations?: {start: number | null; end: number | null; observation: string; rate?: number; segment?: number; frames?: {time: number; frame?: number; label?: string}[]}[];
  video_checks?: {note: string; unconfirmed: string}[]; local_observations?: {time: number; index: number; label: string}[];
  motion_review?: Record<string, string>; image_review?: string; comparison_frames?: {time: number; frame?: number; label?: string}[];
  comparison_frame?: {time: number; frame?: number; label?: string} | null; video_check?: string; strength_frames?: {time: number; frame?: number; label?: string}[];
  lesson_version?: number; complete?: boolean; can_execute?: boolean; has_observation?: boolean};
export type Receipt = {status: string; fingerprint: string; provider?: string; model?: string; technical?: Preview["technical"]; lesson?: LessonDraft | null;
  review?: {observability: string; limitations: string; raw_reply?: string; result_status?: string; invalid_references?: number; invalid_items?: number;
    observations: {image?: number; segment?: number | null; measurement_id?: string; start?: number | null; end?: number | null;
      first_frame?: string; last_frame?: string; opening?: string; closing?: string; observation?: string; interpretation?: string; suggestion: string}[]}};
type PictureAsset = {sha: string; url: string | null};
type SequenceAsset = PictureAsset & {moments: {index: number; evidence_id: string; time: number; target_status?: string}[]};
type OriginalAsset = PictureAsset & {index: number; evidence_id?: string; time: number | null; clip_time?: number; segment?: number;
  points?: {source: string; columns: string; values: (string | number)[][]};
  same_frame?: TechnicalFrame["measurement"] & {definition: string; coordinates: string};
  pts?: number; time_base?: string; crop?: number[]; image_size?: [number, number];
  target?: {box: [number, number, number, number]; method: string; source: string} | null; target_status?: string};
type Picture = SequenceAsset | OriginalAsset;
export type Preview = {status: string; fingerprint: string | null; range: [number, number]; recipient: string; model: string;
  image_selection?: "manual" | null; lesson_model?: string | null; revision?: string; mode?: Mode;
  candidate?: boolean;
  project_authorized?: boolean; project_ready?: boolean; project_remaining_calls?: number;
  request_fen: number | null; budget_fen: number | null; reserved_fen: number | null; used_calls: number; remaining_calls: number | null;
  saved: Receipt | null; checks: Record<number, Check>; accounting?: string | null; prior_attempt?: Receipt | null;
  day?: string | null; retry_available?: boolean;
  history?: {status: string; fingerprint: string; diagnostic?: {reason: string; http_status?: number} | null}[];
  technical: {frames: TechnicalFrame[]; gaps: {evidence_id: string; reason: string}[]; unavailable: string[]} | null;
  video: VideoAsset | null; videos?: VideoAsset[]; coverage?: Coverage[]; pictures: Picture[];
  saved_lesson?: {fingerprint: string; inputs?: {video?: string | null; images?: string};
    lesson?: {action?: string | null; strength?: string | null; priority?: string | null; drill?: string | null; check?: string | null;
      limitation?: string | null; camera?: string | null; clip?: string; revision?: string; range?: [number, number]};
    local_draft?: LocalDraft | null} | null;
  local_only?: boolean; local_only_reason?: string; local_only_detail?: string};
export type CoachHistoryEntry = {fingerprint: string; clip: string; revision: string; mode: Mode | "lesson"; model: string; status: string;
  times: [number | null, number | null]; range?: [number, number]; current?: boolean; practice?: LessonDraft;
  local_draft?: LocalDraft | null;
  observations?: {observation: string; frames: {time: number; frame?: number; label?: string}[]}[]};
type FocusFrame = {time: number; frame?: number; label?: string; receipt?: string; end?: number};
type SelectedFrame = FocusFrame & {frame: number; clip: string; revision: string};
type Feedback = SelectedFrame & {completed: boolean; note: string};
export type Focus = LessonDraft & {receipt: string; index: number; kind: "ai" | "manual"; text: string; observed: string; limitation: string;
  clip: string; revision: string; range: [number, number]; frames: FocusFrame[]; course: string; available: true;
  corrected?: boolean; historical?: boolean; feedback?: Record<string, Feedback>};
export type FocusData = {items: (Focus | {course: string; available: false})[]; frames: SelectedFrame[]; month: string};
export type HistoryRow = CoachHistoryEntry;

const gaps: Record<string, string> = {
  target_unconfirmed: "未确认目标", missing_pose: "没有骨架", needs_human_check: "未核对或证据已变更",
  unusable_joints_or_source_time: "关节或原片时间不可用", crop_unusable: "裁图过小",
  crop_competition: "裁图中有竞争目标", picture_limit: "合格测量，未附代表图",
};
const failureReasons: Record<string, string> = {
  truncated: "回答被截断", empty: "没有返回正文", schema: "正文格式不符", invalid_item: "条目格式不符",
  invalid_reference: "依据无法对应", transport: "连接中断", provider_http: "外评服务返回错误", provider_envelope: "未取得可读回执",
};
const statusText: Record<string, string> = {
  no_evidence: "至少需要两张同一人的清楚原帧。请圈定送审画面，或逐帧选人。",
  no_technical_evidence: "技术依据不足：需要在同一原帧核对滑手和一侧肩髋。静音短片不受影响。",
  needs_coach_crop: "当前滑手和动作还没有送审圈定。请先圈定送审画面。",
  no_video_clock: "短片无法安全对应原片时间。可以单独看顺序图。",
  no_segment_video: "这一段动作暂时没有能安全使用的连续短片。可回原片，或查看已确认的顺序图。",
  pending_provider_setup: "未配置获准的外部模型凭据和费用上限。只可本地预览，不会发送。",
  budget_exhausted: "外评额度已用尽，原片复盘仍可使用。",
  failed: "外部请求未取得可用报告，可能已计费。不会自动重发。",
  claimed: "请求已登记，尚无结果。可刷新查看，不会自动重发。",
};
const targetMethod = (target: {method: string}) => target.method === "associated" ? "自动跟到" : "家长选人";
const modes: Mode[] = ["video", "still_images", "technical"];
const api = (id: string) => `/analysis/${id}/clip-review/focus`;
const picture = (id: string, clip: string, frame: number) => `/api/analysis/${id}/clip-review/${clip}/image/${frame}`;
const practicePath = (id: string, frame: SelectedFrame) => {
  const params = new URLSearchParams();
  if (frame.clip) params.set("clip", frame.clip);
  if (frame.revision) params.set("revision", frame.revision);
  params.set("frame", String(frame.frame));
  return `/analysis/${id}?${params.toString()}`;
};
const frameKey = (frame: SelectedFrame) => `${frame.clip}:${frame.revision}:${frame.frame}`;
const frameLabel = (frame: FocusFrame) => `${frame.receipt ? "视频" : frame.label ?? "原片"} · ${frame.time.toFixed(3)}${frame.end === undefined ? "" : `–${frame.end.toFixed(3)}`} 秒`;
const sourcePath = (focus: LessonDraft & {course: string}, frame: FocusFrame) => frame.frame !== undefined && focus.clip && focus.revision
  ? practicePath(focus.course, {...frame, frame: frame.frame, clip: focus.clip, revision: focus.revision})
  : `/analysis/${focus.course}?${new URLSearchParams({
    coach: frame.receipt ?? focus.receipt ?? "", at: String(frame.time),
    ...(focus.clip ? {clip: focus.clip} : {}), ...(focus.revision ? {revision: focus.revision} : {}),
  })}`;
const originLabel = (focus: {kind?: string; corrected?: boolean}) => focus.kind === "ai" ? (focus.corrected ? "人工更正" : "AI 建议 · 用户已采纳") : "人工建议";

const claimFieldLabels: Record<string, string> = {
  action: "做了什么", strength: "做得好", priority: "下次先关注",
  drill: "上冰怎么练", checkpoint: "怎么看练对了", check: "怎么看练对了",
};
const droppedFieldLabel = (field?: string) => field
  ? claimFieldLabels[field] ?? (/^action_step_\d+$/.test(field) ? "动作过程" : field) : "";

function normalizeDropped(value: LessonDraft["dropped_clauses"]) {
  const items: {field?: string; text: string; reason?: string}[] = [];
  const add = (field: string | undefined, entry: unknown) => {
    if (entry == null) return;
    if (typeof entry === "string") {
      if (entry.trim()) items.push({field, text: entry});
      return;
    }
    if (typeof entry !== "object") return;
    const row = entry as Record<string, unknown>;
    const text = [row.text, row.clause, row.value, row.phrase].find((part): part is string => typeof part === "string" && part.trim().length > 0);
    if (!text) return;
    items.push({
      field: typeof row.field === "string" ? row.field : field, text,
      reason: typeof row.reason === "string" ? row.reason : undefined,
    });
  };
  if (Array.isArray(value)) {
    for (const entry of value) add(undefined, entry);
  } else if (value && typeof value === "object") {
    const single = value as Record<string, unknown>;
    if (typeof single.text === "string" && !Array.isArray(single.text)) add(typeof single.field === "string" ? single.field : undefined, value);
    else for (const [field, entries] of Object.entries(value)) {
      if (Array.isArray(entries)) for (const entry of entries) add(field, entry);
      else add(field, entries);
    }
  }
  return items;
}

function DroppedClauses({lesson, label = "被去掉的无依据分句"}: {lesson?: LessonDraft | null; label?: string}) {
  const items = normalizeDropped(lesson?.dropped_clauses);
  if (!items.length) return null;
  return <details className="sr-evidence-detail">
    <summary>{label}（{items.length}）</summary>
    {items.map((item, i) => <p key={i}>· {item.field ? `${droppedFieldLabel(item.field)}：` : ""}{item.text}{item.reason ? <small>（{item.reason}）</small> : null}</p>)}
  </details>;
}

function lessonCheckText(lesson?: LessonDraft | null) {
  if (!lesson) return "";
  return lesson.check ?? (lesson.lesson_version === 3 ? lesson.checkpoint ?? "" : "");
}

function claimFramesFor(lesson: LessonDraft | undefined, key: string) {
  if (!lesson?.claim_frames) return undefined;
  return lesson.claim_frames[key]
    ?? (key === "checkpoint" ? lesson.claim_frames.check : key === "check" ? lesson.claim_frames.checkpoint : undefined);
}

// 历史接口的 Receipt 类型没有声明 lesson；读到旧记录时仍按同一份 LessonDraft 处理。
function savedLessonOf(report?: SavedReport | null): LessonDraft | undefined {
  const saved = report?.saved as unknown as {lesson?: LessonDraft | null} | null | undefined;
  return saved?.lesson ?? undefined;
}

function practiceModeOf(lesson?: LessonDraft | null): "correct" | "consolidate" | "observe" {
  if (!lesson) return "observe";
  if (lesson.practice_mode === "correct" || lesson.practice_mode === "consolidate" || lesson.practice_mode === "observe") {
    return lesson.practice_mode;
  }
  return lesson.drill && lessonCheckText(lesson) ? (lesson.priority ? "correct" : "consolidate") : "observe";
}

function LessonFocus({id, base, clipKey, revisionKey, role, parentPin, canConfirm, who, history, onConfirm, onSeekEvidence, onRefreshHistory}: {
  id: string; base: string; clipKey: string; revisionKey: string; role: string; parentPin: string | null;
  canConfirm: boolean; who: string; history: CoachHistoryEntry[]; onConfirm: (text?: string) => void;
  onSeekEvidence: (index: number | null, time: number | null, target?: EvidenceTarget) => void; onRefreshHistory: () => void;
}) {
  const {enterParentMode} = useAppMode();
  const navigate = useNavigate();
  const [data, setData] = useState<FocusData>();
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [origin, setOrigin] = useState<string>();
  const [correction, setCorrection] = useState<string>();
  const [completed, setCompleted] = useState(false);
  const [note, setNote] = useState("");
  const [feedbackChoice, setFeedbackChoice] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const headers = {"X-Parent-Pin": parentPin ?? ""};
  const currentHistory = history.filter(item => item.clip === clipKey && item.revision === revisionKey && item.current && `${item.clip}/${item.revision}/${(item.range ?? []).join(":")}` === role);
  const currentLesson = [...currentHistory].reverse().find(item => item.practice && item.status === "saved" && item.mode === "lesson")?.practice;
  const draft = currentLesson ?? [...currentHistory].reverse().find(item => item.practice && item.status === "saved" && item.mode === "still_images")?.practice
    ?? [...history].reverse().find(item => item.practice && item.clip === clipKey && item.revision === revisionKey && item.status === "saved" && item.mode === "lesson")?.practice;
  const inScope = (item: {clip?: string; revision?: string}) => (!item.clip || item.clip === clipKey) && (!item.revision || item.revision === revisionKey);
  const current = parentPin && data ? data.items.find((item): item is Focus => item.available && item.course === id && inScope(item)) : undefined;
  // 换主角后，上一修订的训练重点不当作当前重点，也不在页面里给出跳回旧人的链接。
  const staleFocus = parentPin && data ? data.items.find((item): item is Focus => item.available && item.course === id && !inScope(item)) : undefined;
  const older = data?.items.filter((item): item is Focus => item.available && !item.historical && item.course !== id) ?? [];
  const selectedOrigin = origin ?? (!current ? older[0]?.course : undefined) ?? "";
  const focus = older.find(item => item.course === selectedOrigin);
  const saved = focus?.feedback?.[id];
  const chosen = data?.frames.find(frame => frameKey(frame) === feedbackChoice);
  const adopted = Boolean(current && draft && current.receipt === draft.receipt && current.index === (draft.index ?? 0) && current.kind === (draft.kind ?? "ai"));
  const isLesson = draft?.lesson_version === 3;
  const hasPractice = Boolean(draft && (isLesson ? draft.drill && lessonCheckText(draft) : draft.text && (draft.frames ?? []).length)
    && !draft.practice_unsafe && !draft.disputed?.some(key => ["drill", "checkpoint"].includes(key)));
  const fiveComplete = Boolean(draft && (draft.complete === true
    || (draft.complete === undefined && draft.action && draft.strength && draft.priority
      && draft.drill && lessonCheckText(draft) && !draft.practice_unsafe && !draft.disputed?.length)));
  const olderPractice = !hasPractice && draft ? [...history].reverse().find(item =>
    item.clip === clipKey && item.revision === revisionKey && item.current
    && item.status === "saved" && item.fingerprint !== draft.receipt
    && item.practice?.drill && lessonCheckText(item.practice)
    && !item.practice.practice_unsafe && !item.practice.disputed?.length)?.practice : undefined;

  useEffect(() => {
    setCorrection(undefined); setMessage(""); setError("");
  }, [role, draft?.receipt]);
  useEffect(() => {
    setFeedbackChoice(saved ? frameKey(saved) : "");
    setCompleted(Boolean(saved?.completed));
    setNote(saved?.note ?? "");
  }, [selectedOrigin, saved?.clip, saved?.revision, saved?.frame, saved?.note, saved?.completed]);
  useEffect(() => {
    if (!parentPin) { setData(undefined); return; }
    const controller = new AbortController();
    setData(undefined);
    apiClient.get<FocusData>(api(id), {signal: controller.signal, headers: {"X-Parent-Pin": parentPin}})
      .then(({data}) => { if (!controller.signal.aborted) { setData(data); setFailed(false); } })
      .catch(reason => { if (!controller.signal.aborted && reason?.response?.status !== 404) { setFailed(true); setError(describeRequestError(reason)); } });
    return () => controller.abort();
  }, [id, parentPin, reload]);

  async function write(work: () => Promise<unknown>, success: string, refresh = true) {
    if (locked.current) return false;
    locked.current = true; setBusy(true); setError(""); setMessage("");
    try { await work(); if (refresh) { onConfirm(); onRefreshHistory(); setReload(n => n + 1); } setMessage(success); return true; }
    catch (reason) { setError(describeRequestError(reason)); return false; }
    finally { locked.current = false; setBusy(false); }
  }
  const claimLinks = (key: string) => draft && claimFramesFor(draft, key)?.map((frame, i) => <button type="button" className="secondary sr-chip-btn"
    key={`${key}-${i}-${frame.label ?? frame.time}`}
    onClick={() => onSeekEvidence(frame.frame ?? null, frame.time, {clip: draft.clip ?? clipKey, revision: draft.revision ?? revisionKey})}>
    {frameLabel(frame)}
  </button>);
  const iframe = (frame: FocusFrame) => frame.frame !== undefined ? picture(id, draft?.clip ?? clipKey, frame.frame) : undefined;

  async function saveFeedback(source: Focus, frame: SelectedFrame) {
    const {data: feedback} = await apiClient.put<Feedback>(`${api(id)}/feedback`, {course: source.course, clip: frame.clip, revision: frame.revision, frame: frame.frame, completed, note}, {headers});
    setData(prev => prev && {...prev, items: prev.items.map(item => item.available && item.course === source.course ? {...item, feedback: {...item.feedback, [id]: feedback}} : item)});
  }
  async function download() {
    if (!focus || !saved || !data) return;
    const {data: latest} = await apiClient.get<FocusData>(api(id), {headers});
    if (!latest.items.some(item => item.available && !item.historical && item.course === focus.course && item.receipt === focus.receipt)) {
      setData(latest); setError("这条建议已被家长标错，请选择其他练法。"); return;
    }
    const lines = [`${data.month} 冰上训练复盘`, "两段动作对照，不判断进步。", "", `下次训练：${focus.text}`,
      `${originLabel(focus)} · ${focus.kind === "ai" ? "AI 观察" : "人工核对"}：${focus.observed}`, `不能确认：${focus.limitation || "未记录"}`,
      ...(focus.all_frames ?? focus.frames ?? []).map(frame => `${frameLabel(frame)} ${location.origin}${sourcePath(focus, frame)}`),
      "", `本课：${frameLabel(saved)} ${location.origin}${practicePath(id, saved)}`, `练习：${saved.completed ? "已做" : "待做"}`,
      `复盘备注：${saved.note || "未记录"}`];
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")], {type: "text/plain;charset=utf-8"}));
    const link = document.createElement("a"); link.href = url; link.download = `冰上训练复盘-${data.month}.txt`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const claimRows = draft ? [
    ["action", "做了什么", draft.action],
    ["strength", "做得好", draft.strength],
    ["priority", draft.drill ? "下次先关注" : "下次观察", draft.priority],
    ["drill", "上冰怎么练", isLesson ? draft.drill : undefined],
    ["checkpoint", "怎么看练对了", isLesson ? lessonCheckText(draft) : undefined],
  ].filter(([, , content]) => Boolean(content)) as [string, string, string][] : [];

  return <section className="sr-lesson" aria-label="已存练法与下次训练">
    <div className="sr-side-title"><span>已存练法与下次训练</span>{draft && <small>{draft.kind === "ai" ? "AI 推断" : "人工核对"}{draft.sources?.length ? " · " + draft.sources.join("＋") : ""}</small>}</div>
    {error && <p className="sr-banner error" role="alert">{error}</p>}
    {message && <p className="sr-banner info" role="status">{message}</p>}
    {!current && staleFocus && <p className="sr-fine">上一次保存的训练重点属于另一位主角或另一修订，留在历史里，不用于当前主角。</p>}
    {!draft && <p className="sr-fine">这一段还没有已保存的综合练法。先核对预览并请 AI 教练评价；收到回答后可以逐句核对、采纳或标错。</p>}
    {draft && <>
      {!draft.practice_unsafe ? <>
        {isLesson && <p className="sr-fine" role="status">
          最新一次：{fiveComplete ? "五项完整" : hasPractice
            ? (practiceModeOf(draft) === "consolidate" ? "巩固已有优点（不是纠正五项）" : "有可执行练法，五项还不完整")
            : "只有观察"}
          {adopted ? " · 家长已采纳" : ""}
        </p>}
        <div className="sr-lesson-grid">
          {isLesson && !hasPractice && <p className="sr-fine" role="status">只有观察：这条回答没有可执行的具体练法或成功信号，暂不能采纳为下次重点。先补一张更清楚的关键画面，或换用能看清的部位再评价。</p>}
          {isLesson && hasPractice && practiceModeOf(draft) === "consolidate" && <p className="sr-fine" role="status">这次是在巩固一个已有优点，不设纠正项，也不按五项纠正计。</p>}
          {!draft.action && <p className="sr-fine">这段动作还认不准。下面只列可以从原画核对的部分。</p>}
          {claimRows.map(([key, label, content]) => <div key={key} className="sr-claim">
            <div className="sr-claim-head"><strong>{label}</strong>
              {draft.disputed?.includes(key) && <span className="sr-chip warn">画面有出入</span>}
              {!!draft.claim_sources?.[key]?.length && <small>{draft.claim_sources[key].join("＋")}</small>}
            </div>
            <p>{content}</p>
            <div className="sr-claim-links">{claimLinks(key)}
              {draft.claim_facts?.[key]?.map(fact => <span className="sr-fact" key={fact.id}>{fact.text}</span>)}
            </div>
            {!draft.practice_unsafe && isLesson && <button type="button" className="sr-chip-btn" disabled={busy}
              onClick={() => parentPin ? void write(() => apiClient.put(`${base}/${draft.clip ?? clipKey}/coach/lesson-check`, {receipt: draft.receipt, claim: key, disputed: !draft.direct_disputes?.includes(key)}, {headers}),
                draft.direct_disputes?.includes(key) ? "已撤销标错。" : "已标错，可以请 AI 重新核对。") : void enterParentMode()}>
              {draft.direct_disputes?.includes(key) ? "撤销标错" : "这句看错了"}
            </button>}
          </div>)}
          {draft.limitation && <p className="sr-fine">无法判断：{draft.limitation}</p>}
          <DroppedClauses lesson={draft}/>
          {!!draft.facts?.length && <details className="sr-evidence-detail"><summary>可引用事实（{draft.facts.length} 条）</summary>
            {draft.facts.slice(0, 30).map(fact => <p key={fact.id}><code>{fact.id}</code> · {fact.text}</p>)}
          </details>}
        </div>
      </> : <p role="status">这条建议需重新核对，暂不用于练习。</p>}
      {isLesson && !draft.practice_unsafe && hasPractice && parentPin && <div className="sr-lesson-adopt">
        {adopted ? <p role="status">已采纳为下次训练重点{current?.corrected ? "，并已人工更正。" : "。"}</p> : <button type="button" className="primary" disabled={busy}
          onClick={() => void write(async () => {
            const {data: focusData} = await apiClient.put<Focus>(api(id), {receipt: draft.receipt, index: draft.index ?? 0, kind: draft.kind ?? "ai"}, {headers});
            setData(prev => prev && {...prev, items: [{...focusData, course: id, available: true}, ...prev.items.filter(item => item.course !== id)]});
          }, "已采纳为下次训练重点。")}><Save size={16}/>采纳为下次训练重点</button>}
      </div>}
      {isLesson && !hasPractice && olderPractice && <details className="sr-evidence-detail">
        <summary>看上一条仍有效的练法（不是本次新评价）</summary>
        <p><strong>上次练法：</strong>{olderPractice.drill}</p>
        {olderPractice.priority && <p><strong>上次关注：</strong>{olderPractice.priority}</p>}
        {lessonCheckText(olderPractice) && <p><strong>回看标准：</strong>{lessonCheckText(olderPractice)}</p>}
        <div className="sr-claim-links">
          {(olderPractice.frames ?? []).slice(0, 3).map((frame, index) => <button key={`${frame.label ?? frame.time}-${index}`}
            type="button" className="sr-chip-btn"
            onClick={() => onSeekEvidence(frame.frame ?? null, frame.time, {clip: olderPractice.clip ?? clipKey, revision: olderPractice.revision ?? revisionKey})}>
            {frameLabel(frame)}
          </button>)}
        </div>
      </details>}
      {isLesson && !hasPractice && !olderPractice && <p className="sr-fine">这一段没有可沿用的旧练法；可以先看本次观察，再补一条练法。</p>}
      {parentPin && draft && (draft.practice_unsafe || draft.disputed?.length) && <p className="sr-fine">这条建议需重新核对，暂不用于练习。</p>}
    </>}
    {!parentPin && <button type="button" className="secondary" onClick={() => void enterParentMode()}>进入家长模式后采纳、纠错或带进下一课</button>}
    {parentPin && <>
      {current && <div className="sr-lesson-current">
        <p><strong>{originLabel(current)}</strong>{current.historical ? " · 历史记录，仅供回看" : " · 已存训练重点"}</p>
        <p>{current.text}</p>
        {current.historical ? <button type="button" className="secondary" disabled={busy}
          onClick={() => void write(() => apiClient.delete(api(id), {headers}), "训练重点已撤回。")}><Undo2 size={16}/>撤回历史训练重点</button> : <>
          <label>更正训练重点<textarea maxLength={240} value={correction ?? current.text} onChange={e => setCorrection(e.target.value)}/></label>
          <div className="sr-row-actions">
            <button type="button" className="secondary" disabled={busy || !correction?.trim() || correction === current.text}
              onClick={() => void write(async () => { await apiClient.put(api(id), {receipt: current.receipt, index: current.index, kind: current.kind, text: correction}, {headers}); setCorrection(undefined); }, "更正已保存。")}><Save size={16}/>保存更正</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void write(() => apiClient.delete(api(id), {headers}), "训练重点已撤回。")}><Undo2 size={16}/>撤回训练重点</button>
            {canConfirm && <Publish key={current.receipt + current.text} who={who} pin={parentPin} local={() => { onConfirm(); void write(async () => {
              const {data: latest} = await apiClient.get<FocusData>(api(id), {headers});
              setData(latest);
              const valid = latest.items.some(item => item.available && item.course === id && item.receipt === current.receipt && item.text === current.text && !item.historical && !item.practice_unsafe && !item.disputed?.length);
              if (!valid) throw new Error("请重新核对练法。");
              onConfirm(current.text);
            }, "今天的练习已确认，可以切换给家人看。", false); }} locked={busy} clear={() => onConfirm()} source={!current.disputed?.length && !current.practice_unsafe ? current : undefined}/>}
          </div>
        </>}
      </div>}
      {older.length > 0 && <label>带入另一课的训练重点
        <select value={selectedOrigin} onChange={e => { setOrigin(e.target.value); setMessage(""); }}>
          <option value="">选择训练重点</option>
          {older.map(item => <option key={item.course} value={item.course}>{item.text}</option>)}
        </select>
      </label>}
      {focus && <>
        <p><strong>上次训练 · {originLabel(focus)}：</strong>{focus.text}</p>
        <p>{focus.kind === "ai" ? "AI 观察" : "人工核对"}：{focus.observed}</p>
        {focus.limitation && <p>不能确认：{focus.limitation}</p>}
        <p className="sr-fine">两段动作对照，不判断进步。</p>
        <label>本课核对帧
          <select value={feedbackChoice} onChange={e => { setFeedbackChoice(e.target.value); const frame = data?.frames.find(f => frameKey(f) === e.target.value); if (frame) navigate(practicePath(id, frame), {replace: true, state: {tab: "练法"}}); }}>
            <option value="">选择原片时刻</option>
            {saved && !data?.frames.some(f => frameKey(f) === frameKey(saved)) && <option value={frameKey(saved)}>已存时刻 · {frameLabel(saved)}</option>}
            {data?.frames.map(f => <option key={frameKey(f)} value={frameKey(f)}>{frameLabel(f)}</option>)}
          </select>
        </label>
        <div className="sr-feedback-pair">
          <div><strong>上次原片</strong>{focus.frames?.map(frame => <figure key={frame.time}>
            {frame.frame !== undefined && <img src={picture(focus.course, focus.clip, frame.frame)} alt={`上次 ${frameLabel(frame)}`}/>}
            <Link to={sourcePath(focus, frame)}>回看 {frameLabel(frame)}</Link>
          </figure>)}</div>
          <div><strong>本次原片</strong>{(chosen ?? saved) && (() => { const frame = (chosen ?? saved)!; return <figure>
            <img src={picture(id, frame.clip, frame.frame)} alt={`本次 ${frameLabel(frame)}`}/>
            <Link className="secondary" to={practicePath(id, frame)} state={{tab: "练法"}}>回看 {frameLabel(frame)}</Link>
          </figure>; })()}</div>
        </div>
        <label><input type="checkbox" checked={completed} onChange={e => setCompleted(e.target.checked)}/>这次已练</label>
        <label>本次复盘备注<textarea value={note} maxLength={500} onChange={e => setNote(e.target.value)}/></label>
        <div className="sr-row-actions">
          <button type="button" className="primary" disabled={busy || !chosen} onClick={() => chosen && void write(() => saveFeedback(focus, chosen), "复盘已保存。", false)}><Save size={16}/>保存复盘</button>
          {saved && <button type="button" className="secondary" disabled={busy} onClick={() => void write(download, "", false)}><Download size={16}/>导出本次复盘</button>}
        </div>
      </>}
    </>}
  </section>;
}

export function CoachPanel({id, base, clip, revision, revisionKey, historical, coachRange, rows, frameIndex, frame, actorName, action, busy, canConfirm, who,
  onConfirm, onSeekEvidence, onOpenSelection, onSaveRange, onRefreshHistory, history, deepReceipt, deepTime, sequenceImage, onSwitchCurrent, onCropRequest, coachState, onRefreshKeyframes}: {
  id: string; base: string; clip: Clip; revision?: Revision; revisionKey: string | null; historical: boolean;
  coachRange?: [number, number]; rows?: Row[]; frameIndex: number; frame?: Frame; actorName: string; action: string;
  busy: boolean; canConfirm: boolean; who: string; onConfirm: (text?: string) => void;
  onSeekEvidence: (index: number | null, time: number | null, target?: EvidenceTarget) => void; onOpenSelection: () => void;
  onSaveRange: (first: number, last: number) => Promise<boolean>; onRefreshHistory: () => void;
  history: CoachHistoryEntry[]; deepReceipt?: string | null; deepTime?: number | null; sequenceImage?: string;
  onSwitchCurrent?: () => void; onCropRequest?: () => void; coachState?: CoachState;
  onRefreshKeyframes?: () => void;
}) {
  const endpoint = `${base}/${clip.key}/coach`;
  const {parentPin, enterParentMode} = useAppMode();
  const [previews, setPreviews] = useState<Partial<Record<Mode, Preview>>>({});
  const [showPreview, setShowPreview] = useState(false);
  const [wantSynth, setWantSynth] = useState(false);
  const [previewErrors, setPreviewErrors] = useState<Partial<Record<Mode, string>>>({});
  const [mode, setMode] = useState<Mode>("video");
  const [played, setPlayed] = useState<string[]>([]);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [secret, setSecret] = useState("");
  const [approved, setApproved] = useState(false);
  const [pair, setPair] = useState(false);
  const [retry, setRetry] = useState(false);
  const [includeSequence, setIncludeSequence] = useState(false);
  const [refreshEvidence, setRefreshEvidence] = useState(false);
  const [slowVideo, setSlowVideo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busySend, setBusySend] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [editingCheck, setEditingCheck] = useState<{path: Mode; index: number; draft: Check} | null>(null);
  const [historyChoice, setHistoryChoice] = useState<string | null>(deepReceipt ?? null);
  const [savedReport, setSavedReport] = useState<SavedReport>();
  const [historyError, setHistoryError] = useState("");
  const [cropOpen, setCropOpen] = useState(false);
  const [cropBox, setCropBox] = useState<Box | null>(null);
  const [cropBusy, setCropBusy] = useState(false);
  const [pendingTask, setPendingTask] = useState<{fingerprint: string; clip: string; revision: string; mode: Mode; at: number} | null>(null);
  const [synthIntent, setSynthIntent] = useState<string | null>(null);
  const cropGesture = useRef<{start: [number, number]} | null>(null);
  const cropSvg = useRef<SVGSVGElement | null>(null);
  const submitting = useRef(false);
  const followed = useRef("");
  const storageKey = `icebuddy-coach-pending:${id}`;
  const intentKey = `icebuddy-synth:${id}:${clip.key}:${revisionKey ?? ""}:${coachRange?.join(":") ?? ""}`;
  const preview = previews[mode];
  const images = previews.still_images;
  const videos = coachVideos(preview);
  const imagesForProgress = mode === "video" ? played : [];
  const needsPlayback = videos.some(video => !played.includes(video.url));
  const segmented = videos.some(video => video.segment != null);
  const sendSequence = Boolean(sequenceImage && !historical) || includeSequence;
  const companion = mode === "video" && !retry && preview?.lesson_model && images && images.accounting === preview.accounting
    && ["ready", "saved", "failed"].includes(images.status) && !refreshEvidence && images.pictures.length > 0
    && (preview.remaining_calls === null || preview.remaining_calls >= 1 + Number(preview.status === "ready" || preview.retry_available) + Number(images.status === "ready" || images.retry_available)) ? images : undefined;
  const imageLesson = mode === "still_images" && !retry && !refreshEvidence && preview?.lesson_model
    && ["ready", "saved", "failed"].includes(preview.status) && preview.pictures.length > 0
    && (preview.remaining_calls === null || preview.remaining_calls >= 1 + Number(preview.status === "ready" || preview.retry_available));
  const combines = pair && Boolean(companion || imageLesson);
  const localOnly = Boolean(coachState?.local_only) || previews[mode]?.local_only || Object.values(previews).some(item => item?.local_only);
  const activePending = pendingTask && pendingTask.clip === clip.key && pendingTask.revision === (revisionKey ?? "") && pendingTask.mode === mode ? pendingTask : null;
  const pendingOnMedia = Boolean(activePending && preview?.fingerprint === activePending.fingerprint);
  const clearPending = () => {
    setPendingTask(null);
    try { sessionStorage.removeItem(storageKey); } catch { /* ignore storage access */ }
  };

  const blocked = !clip.active_revision && !clip.pending_seed ? "no_actor"
    : !clip.active_revision ? "no_actor"
      : clip.tracking_status === "running" || busy ? "preparing"
        : historical ? "historical"
          : !coachRange ? "no_range" : null;

  useEffect(() => {
    setPair(false);
    setApproved(false);
  }, [mode, images?.fingerprint, preview?.fingerprint]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(intentKey);
      setSynthIntent(raw && /^[A-Za-z0-9_-]{8,64}$/.test(raw) ? raw : null);
    } catch { setSynthIntent(null); }
  }, [intentKey]);

  useEffect(() => {
    setPreviews({}); setPlayed([]); setProgress({}); setApproved(false); setSecret("");
    setPreviewErrors({});
    setShowPreview(false);
    setWantSynth(false);
  }, [endpoint, revisionKey, coachRange?.join(":")]);

  useEffect(() => {
    if (wantSynth && (companion || imageLesson)) setPair(true);
  }, [wantSynth, companion, imageLesson, mode, images?.fingerprint, preview?.fingerprint]);

  useEffect(() => {
    if (blocked && blocked !== "preparing") return;
    if (historical) return;
    if (localOnly) return;
    const controller = new AbortController();
    setLoading(true);
    setPreviewErrors({});
    for (const path of modes) {
      void apiClient.get<Preview>(endpoint, {
        params: {revision: revisionKey, mode: path, include_sequence: path === "still_images" && sendSequence,
          refresh_evidence: path === "video" ? slowVideo : path === "still_images" && refreshEvidence},
        signal: controller.signal, timeout: 1195000,
      }).then(({data}) => {
        if (controller.signal.aborted) return;
        setPreviews(before => ({...before, [path]: data}));
        setPreviewErrors(before => ({...before, [path]: undefined}));
        setLoading(false);
      }).catch(e => {
        if (controller.signal.aborted) return;
        setPreviewErrors(before => ({...before, [path]: describeRequestError(e)}));
        setLoading(false);
      });
    }
    return () => controller.abort();
  }, [blocked, historical, localOnly, endpoint, revisionKey, coachRange?.join(":"), refresh, sequenceImage, sendSequence, refreshEvidence, slowVideo]);

  useEffect(() => {
    if (!deepReceipt) return;
    setHistoryChoice(deepReceipt);
    setHistoryError("");
  }, [deepReceipt]);
  useEffect(() => {
    followed.current = "";
  }, [deepReceipt, deepTime]);
  useEffect(() => {
    if (!historyChoice) { setSavedReport(undefined); return; }
    const controller = new AbortController();
    setSavedReport(undefined);
    setHistoryError("");
    apiClient.get<SavedReport>(`${base}/coach-history`, {params: {receipt: historyChoice}, signal: controller.signal})
      .then(({data}) => { if (!controller.signal.aborted) setSavedReport(data); })
      .catch(e => { if (!controller.signal.aborted) setHistoryError(describeRequestError(e)); });
    return () => controller.abort();
  }, [base, historyChoice, refresh]);
  useEffect(() => {
    if (!historyChoice || !savedReport || deepTime == null || !savedReport.saved?.review) return;
    const key = `${historyChoice}:${deepTime}`;
    if (followed.current === key) return;
    const link = savedReport.saved.review.observations.flatMap((item, i) => {
      const check = savedReport.checks[i];
      return [...sourceLinks(savedReport, item), ...(checkedObservation(check) && check?.demonstration ? [check.demonstration] : [])];
    }).find(item => item.time === Number(deepTime));
    if (link) {
      followed.current = key;
      const entry = history.find(item => item.fingerprint === historyChoice);
      const lesson = savedLessonOf(savedReport);
      const target: EvidenceTarget | undefined = entry ? {clip: entry.clip, revision: entry.revision}
        : lesson?.clip || lesson?.revision ? {clip: lesson?.clip, revision: lesson?.revision} : undefined;
      onSeekEvidence(link.index, link.time, target);
    }
  }, [historyChoice, savedReport, deepTime, onSeekEvidence, history]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {fingerprint: string; clip: string; revision: string; mode: Mode; at: number};
      if (Date.now() - parsed.at < 30 * 60 * 1000) setPendingTask(parsed);
      else sessionStorage.removeItem(storageKey);
    } catch { /* ignore storage access */ }
  }, [storageKey]);

  useEffect(() => {
    if (!activePending) return;
    const known = preview?.fingerprint === activePending.fingerprint
      || preview?.saved?.fingerprint === activePending.fingerprint
      || preview?.history?.some(item => item.fingerprint === activePending.fingerprint);
    if (known && preview?.status && preview.status !== "ready") clearPending();
  }, [activePending, preview]);

  const submit = async (projectMode = false, forcePair = false) => {
    const pairNow = forcePair ? Boolean(companion || imageLesson) : pair;
    const companionNow = pairNow ? companion : undefined;
    const imageLessonNow = pairNow ? imageLesson : undefined;
    const combinesNow = pairNow && Boolean(companionNow || imageLessonNow);
    if (submitting.current || pendingOnMedia || !preview || !preview.fingerprint || busySend || needsPlayback) return;
    if (projectMode) {
      if (!preview.project_authorized || !preview.project_ready) return;
    } else if (!approved || !secret) return;
    const canSendNow = combinesNow
      ? (companionNow || imageLessonNow) && ["ready", "saved", "failed"].includes(preview.status)
      : retry ? Boolean(preview.retry_available) : preview.status === "ready";
    if (!canSendNow) return;
    if (combinesNow && !projectMode && !parentPin) { void enterParentMode(); return; }
    submitting.current = true;
    setBusySend(true);
    setError("");
    setApproved(false);
    setSecret("");
    const fingerprint = preview.fingerprint;
    const generated = (globalThis.crypto as { randomUUID?: () => string } | undefined)?.randomUUID?.()
      ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    const intent = combinesNow ? (synthIntent || generated.replaceAll("-", "")) : undefined;
    if (intent && intent !== synthIntent) {
      setSynthIntent(intent);
      try { sessionStorage.setItem(intentKey, intent); } catch { /* ignore */ }
    }
    const task = {fingerprint, clip: clip.key, revision: revisionKey ?? "", mode, at: Date.now()};
    try { sessionStorage.setItem(storageKey, JSON.stringify(task)); setPendingTask(task); } catch { /* ignore */ }
    const poll = combinesNow ? window.setInterval(() => onRefreshHistory(), 4000) : undefined;
    try {
      const {data} = await apiClient.post<Receipt>(endpoint, {
        revision: revisionKey, mode, fingerprint, approved: true, retry,
        project_authorized: projectMode || undefined,
        image_fingerprint: combinesNow ? companionNow?.fingerprint : undefined,
        image_only_lesson: combinesNow && Boolean(imageLessonNow),
        synthesis_intent: intent,
        include_sequence: (mode === "still_images" || pairNow) && sendSequence,
        refresh_evidence: mode === "video" ? slowVideo : mode === "still_images" && refreshEvidence,
      }, {timeout: combinesNow ? 300000 : 180000,
        headers: projectMode ? {} : {"X-Coach-Send-Secret": secret, ...(parentPin && combinesNow ? {"X-Parent-Pin": parentPin} : {})}});
      if (!combinesNow) setPreviews(before => ({...before, [mode]: {...preview, status: data.status, saved: data, retry_available: false}}));
      else if (data.status === "failed") setError("这次没有生成练法。可以重新评价，已经收到的观察会直接复用。");
      if (combinesNow && data.status === "saved") {
        setSynthIntent(null);
        setWantSynth(false);
        try { sessionStorage.removeItem(intentKey); } catch { /* ignore */ }
      }
      clearPending();
      setRefresh(n => n + 1);
      onRefreshHistory();
    } catch (e) {
      setError(describeRequestError(e));
      setPreviews({}); setPlayed([]); setProgress({});
      setRefresh(n => n + 1);
    } finally {
      window.clearInterval(poll); submitting.current = false; setBusySend(false); setPair(false);
    }
  };

  const saveFrames = async () => {
    if (!images?.range || imageDraft.length < 2) return;
    setCropBusy(true); setError(""); setApproved(false); setSecret("");
    try {
      await apiClient.put(`${endpoint}/frames`, {revision: revisionKey, range: images.range, indexes: imageDraft});
      setPreviews(before => ({...before, still_images: undefined})); setImageDraft([]); setRefresh(n => n + 1);
    } catch (e) { setError(describeRequestError(e)); }
    finally { setCropBusy(false); }
  };
  const [imageDraft, setImageDraft] = useState<number[]>([]);

  const saveCrop = async () => {
    if (!cropBox || !coachRange) return;
    const crop: Box = [Math.ceil(cropBox[0]), Math.ceil(cropBox[1]), Math.floor(cropBox[2]), Math.floor(cropBox[3])];
    if (crop[2] - crop[0] < 8 || crop[3] - crop[1] < 16) { setError("送审圈定太小，请把全身和脚下冰面圈进去。"); return; }
    setCropBusy(true); setError("");
    try {
      await apiClient.put(`${endpoint}/crop`, {revision: revisionKey, range: coachRange, crop});
      setCropOpen(false); setPreviews({}); setPlayed([]); setProgress({}); setRefresh(n => n + 1);
    } catch (e) { setError(describeRequestError(e)); }
    finally { setCropBusy(false); }
  };
  const cropPointer = (e: ReactPointerEvent<SVGSVGElement>, start = false) => {
    if (!frame || !cropSvg.current) return;
    const matrix = cropSvg.current.getScreenCTM();
    if (!matrix) return;
    const point = cropSvg.current.createSVGPoint(); point.x = e.clientX; point.y = e.clientY;
    const local = point.matrixTransform(matrix.inverse());
    const x = Math.round(Math.max(0, Math.min(frame.width, local.x)));
    const y = Math.round(Math.max(0, Math.min(frame.height, local.y)));
    if (start) {
      cropGesture.current = {start: [x, y]};
      setCropBox([x, y, x, y]);
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }
    const origin = cropGesture.current?.start;
    if (!origin) return;
    setCropBox([Math.min(origin[0], x), Math.min(origin[1], y), Math.max(origin[0], x), Math.max(origin[1], y)]);
  };

  const switchHistory = (choice: string | null) => {
    setHistoryChoice(choice); setHistoryError(""); setSavedReport(undefined);
  };

  const review = savedReport?.saved?.review;
  const savedLesson = savedLessonOf(savedReport);
  const currentEntries = Object.entries(previews).flatMap(([path, report]) => (report?.saved?.review?.observations ?? []).map((item, i) => ({path: path as Mode, report: report!, item, i, check: report!.checks[i]})));
  const currentLesson = preview?.saved?.lesson;
  const savedLessonInfo = preview?.saved_lesson ?? images?.saved_lesson ?? undefined;
  const savedLessonHistory = savedLessonInfo ? history.find(item => item.fingerprint === savedLessonInfo.fingerprint) : undefined;
  const localDraft = savedLessonInfo?.local_draft ?? savedLessonHistory?.local_draft ?? undefined;
  const savedLessonEntry = [...history].reverse().find(item => item.clip === clip.key
    && item.revision === revisionKey && item.current && item.mode === "lesson" && item.status === "saved");
  const savedFingerprint = savedLessonInfo?.fingerprint ?? savedLessonEntry?.fingerprint;
  const hasLesson = Boolean(coachState?.has_lesson || savedLessonInfo || savedLessonEntry?.practice);
  const staleMaterial = Boolean(coachState?.material_stale);
  const consolidate = coachState?.action === "consolidate_strength";
  const clearerPicture = coachState?.action === "need_clearer_picture";
  const supplement = coachState?.action === "supplement_practice" || consolidate || clearerPicture;
  const showMaterials = showPreview || (!staleMaterial && !supplement && !hasLesson);
  const briefSource = localDraft?.fields ?? savedLessonInfo?.lesson ?? savedLessonEntry?.practice;
  const brief = briefSource ? {
    action: briefSource.action ?? "", strength: briefSource.strength ?? "",
    priority: briefSource.priority ?? "", drill: briefSource.drill ?? "",
    check: briefSource.check ?? "",
  } : undefined;
  const activeHistory = history.find(item => item.fingerprint === historyChoice);
  const historyTarget: EvidenceTarget | undefined = activeHistory ? {clip: activeHistory.clip, revision: activeHistory.revision} : undefined;
  const renderLinks = (report: SavedReport | Preview, item: NonNullable<Receipt["review"]>["observations"][number], check?: Check, target?: EvidenceTarget) => <div className="sr-row-actions">
    {checkedObservation(check) && check?.demonstration && <button type="button" className="sr-chip-btn" onClick={() => onSeekEvidence(check.demonstration!.index, check.demonstration!.time, target)}>看练习示范 · {check.demonstration.time.toFixed(3)} 秒</button>}
    {sourceLinks(report as SavedReport, item).map(link => <button key={link.label} type="button" className="sr-chip-btn" onClick={() => onSeekEvidence(link.index, link.time, target)}>{link.label}</button>)}
  </div>;
  const rangeText = coachRange ? `第 ${coachRange[0] + 1}–${coachRange[1] + 1} 帧 · ${clip.frames[coachRange[0]]?.seek_time?.toFixed(3) ?? "?"}–${clip.frames[coachRange[1]]?.seek_time?.toFixed(3) ?? "?"} 秒` : "还没定动作范围";

  return <section className="sr-coach" aria-label="AI 教练评价">
    <div className="sr-coach-head">
      <div>
        <h2>{historical ? "历史 AI 评价 · 只读" : "AI 教练评价"}</h2>
        <p>{actorName} · {action} · {rangeText}</p>
      </div>
      {historicalChoiceBack()}
    </div>
    {blocked === "no_actor" && <div className="sr-state-card">
      <strong>还没确认主角</strong>
      <p>先确认画面里是孩子，才会准备送审短片和图片。现在还没有对外发送。</p>
      <button type="button" className="primary" onClick={onOpenSelection}>去确认主角</button>
    </div>}
    {blocked === "preparing" && <div className="sr-state-card"><strong>正在准备主角和动作</strong><p>这一步完成后才能预览要发送的材料，不会自动发送。</p></div>}
    {blocked === "no_range" && <div className="sr-state-card">
      <strong>还没定动作范围</strong>
      <p>先在逐帧时间线上用起点、终点定好这次要看的动作；没有范围就不会生成预览或发送。</p>
      <button type="button" className="primary" disabled={busy} onClick={() => { const last = clip.frames.length - 1; void onSaveRange(0, Math.max(1, last)); }}>先用整段作为动作范围</button>
    </div>}
    {blocked === "historical" && <div className="sr-state-card">
      <strong>历史修订 · 只读</strong>
      <p>这条评价属于当时选的人和当时的材料，保留供回看。要重新评价，请切回当前修订。</p>
      {onSwitchCurrent && <button type="button" className="primary" onClick={onSwitchCurrent}>切回当前修订</button>}
    </div>}
    {!blocked && <>
      {deepReceipt && !historyChoice && <p className="sr-state-card">历史来源链接：<button type="button" className="primary" onClick={() => switchHistory(deepReceipt)}>打开这条历史回答</button></p>}
      {!historyChoice && !localOnly && !showPreview && (staleMaterial || supplement || hasLesson) && <section className="sr-coach-hero" aria-label="下一步">
        {staleMaterial ? <>
          <span className="sr-eyebrow">先更新关键图</span>
          <h3>旧关键图还没有按当前模型核对</h3>
          <p>{coachState?.note || "旧关键图可能仍带着已不可用的膝踝角度。先在 NAS 重算并预览，不会发送。"}</p>
          <div className="sr-row-actions">
            {onRefreshKeyframes && <button type="button" className="primary" onClick={onRefreshKeyframes}>更新关键图并预览</button>}
            {savedFingerprint && <button type="button" className="secondary" onClick={() => switchHistory(savedFingerprint)}>看旧回答（旧版）</button>}
          </div>
        </> : clearerPicture ? <>
          <span className="sr-eyebrow">关键部位还看不清</span>
          <h3>先换一张更清楚的画面</h3>
          <p>{coachState?.note || "已有观察，但关键部位仍被挡住、模糊或不清楚；先换画面，不拿看不清的部分编练法。"}</p>
          {localDraft && <LocalDraftCard draft={localDraft}/>}
          <div className="sr-row-actions">
            <button type="button" className="primary" onClick={() => { setMode("still_images"); setShowPreview(true); }}>看材料并换更清楚的关键帧</button>
            {savedFingerprint && <button type="button" className="secondary" onClick={() => switchHistory(savedFingerprint)}>先看已有观察</button>}
          </div>
          <p className="sr-fine">换一张原画或补拍更清楚的角度后再评价；只重开或刷新不会重新发送。</p>
        </> : consolidate ? <>
          <span className="sr-eyebrow">已有可核实的优点</span>
          <h3>把它做成下一次能做出来的一件事</h3>
          <p>{coachState?.note}</p>
          {localDraft && <LocalDraftCard draft={localDraft}/>}
          <div className="sr-row-actions">
            <button type="button" className="primary" onClick={() => { setShowPreview(true); setWantSynth(true); }}>用已核实的优点做一次巩固</button>
            {savedFingerprint && <button type="button" className="secondary" onClick={() => switchHistory(savedFingerprint)}>先看已有观察</button>}
          </div>
          <p className="sr-fine">下一步会列出这次真正要用的材料；有项目授权时可由项目直接发送，否则核对后输入外发口令再发送。已成功的观察不重复上传，只补一条同人、同部位、同时刻的巩固练法。</p>
        </> : supplement ? <>
          <span className="sr-eyebrow">已有观察，还缺练法</span>
          <h3>补一条下次上冰能照着做的</h3>
          <p>{coachState?.note}</p>
          {localDraft && <LocalDraftCard draft={localDraft}/>}
          <div className="sr-row-actions">
            <button type="button" className="primary" onClick={() => { setShowPreview(true); setWantSynth(true); }}>补一条上冰练法</button>
            {savedFingerprint && <button type="button" className="secondary" onClick={() => switchHistory(savedFingerprint)}>先看已有观察</button>}
          </div>
          <p className="sr-fine">下一步会列出这次真正要用的材料；核对并输入外发口令后才会发送。已有观察和视频不重传。</p>
        </> : <>
          <span className="sr-eyebrow">已保存的练法</span>
          <h3>这次先练这一件事</h3>
          {brief ? <dl className="sr-brief">
            {([["做了什么", brief.action], ["做得好", brief.strength], ["先改一点", brief.priority],
              ["下次上冰怎么练", brief.drill], ["怎样知道做到", brief.check]] as [string, string][])
              .filter(([, value]) => Boolean(value)).map(([label, value]) =>
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl> : <p role="status">正在读取已保存的练法…</p>}
          <div className="sr-row-actions">
            {savedFingerprint && <button type="button" className="primary" onClick={() => switchHistory(savedFingerprint)}>看完整回答与依据</button>}
            <button type="button" className="secondary" onClick={() => setShowPreview(true)}>重新评价（会重新预览）</button>
          </div>
          <p className="sr-fine">打开已有回答不会重新发送；重新评价会先展示实际要发的短片、图片和资料。</p>
        </>}
      </section>}
      {historyChoice && activeHistory && <div className="sr-history-view">
        <div className="sr-history-head">
          <div><strong>历史回答 · 只读{activeHistory.revision !== clip.active_revision || coachState?.material_stale ? " · 旧版" : ""}</strong><small>{activeHistory.mode === "lesson" ? "教练综合" : modeLabels[activeHistory.mode as Mode]} · {activeHistory.times.map(t => t?.toFixed(3) ?? "未知").join("–")} 秒 · {activeHistory.model} · 回执 {activeHistory.fingerprint.slice(0, 6)}{activeHistory.revision !== clip.active_revision ? " · 修订 " + activeHistory.revision.slice(0, 6) : coachState?.material_stale ? " · 旧关键图" : ""}</small></div>
          <button type="button" className="primary" onClick={() => switchHistory(null)}>回到当前评价</button>
        </div>
        {historyError && <p className="sr-banner error" role="alert">{historyError}</p>}
        {!savedReport && !historyError && <p role="status">正在打开当时送审的材料…</p>}
        {savedReport && <>
          {coachVideos(savedReport).map(video => <figure key={video.url} className="sr-coach-video">
            <video controls playsInline preload="metadata" aria-label="当时送审的静音短片" src={video.url}/>
            <figcaption>原片 {video.time.toFixed(3)}–{video.end.toFixed(3)} 秒 <button type="button" className="sr-chip-btn" onClick={() => onSeekEvidence(null, video.time, historyTarget)}>回到这段原片</button></figcaption>
          </figure>)}
          <div className="sr-coach-pictures">{savedReport.pictures.map((image, i) => "moments" in image
            ? <SequencePicture key={image.sha} picture={image} saved onSeek={(index, time) => onSeekEvidence(index, time, historyTarget)}/>
            : <figure key={image.sha ?? i} className="sr-coach-picture">
              {image.url ? <img src={image.url} alt={`当时送审的图 ${i + 1}`}/> : <p>未能核实当时的送审图</p>}
              <figcaption><button type="button" className="sr-chip-btn" onClick={() => onSeekEvidence(image.index, image.time, historyTarget)}>{image.evidence_id ?? `图 ${i + 1}`} · 原片 {image.index + 1}{image.time == null ? "" : ` · ${image.time.toFixed(3)} 秒`}</button></figcaption>
            </figure>)}</div>
          {review ? <>
            {review.observations.map((item, i) => <div className="sr-observation" key={i}>
              <p>模型说：{item.observation ?? item.interpretation}</p>
              <ReviewCheck check={savedReport.checks[i]}/>
              {savedReport.checks[i]?.next_focus && <p>人工建议：{savedReport.checks[i].next_focus}</p>}
              {renderLinks(savedReport, item, savedReport.checks[i], historyTarget)}
            </div>)}
            {savedLesson && <LessonSummary lesson={savedLesson} onSeek={onSeekEvidence} base={base} clip={savedLesson.clip ?? activeHistory.clip} target={historyTarget}/>}
            <p className="sr-fine">{review.limitations}</p>
            {review.raw_reply && <details><summary>模型原话</summary><pre>{review.raw_reply}</pre></details>}
          </> : savedLesson ? <LessonSummary lesson={savedLesson} onSeek={onSeekEvidence} base={base} clip={savedLesson.clip ?? activeHistory.clip} target={historyTarget}/>
            : <p>这次没有可回看的模型回答。</p>}
        </>}
        {savedReport?.local_draft && <LocalDraftCard draft={savedReport.local_draft}/>}
      </div>}
      {!historyChoice && <>
        {localOnly ? <div className="sr-state-card local-only" role="status">
          <strong>仅本地复盘</strong>
          <p>{coachState?.local_only_reason || preview?.local_only_reason || Object.values(previews).find(item => item?.local_only_reason)?.local_only_reason || "这段多人或受限原片只在本机回看，没有对外请求。"}</p>
          <p>{preview?.local_only_detail || "原片、骨架和分解仍可正常使用；外发入口已关闭。"}</p>
          {onCropRequest && <button type="button" className="secondary" onClick={onCropRequest}>回到画面继续本地复盘</button>}
        </div> : !showMaterials ? null : <>
          {showPreview && (staleMaterial || supplement || hasLesson) && <div className="sr-row-actions">
            <button type="button" className="secondary" onClick={() => setShowPreview(false)}>回到当前练法</button>
          </div>}
          {loading && !preview && <p role="status" className="sr-banner info">正在准备本地预览：检查要发出的短片、图片、摘要和收件方…</p>}
          {(error || previewErrors[mode]) && <p className="sr-banner error" role="alert">{error || previewErrors[mode]}</p>}
          {activePending && <p className="sr-banner info" role="status">
            上次发送任务还没确认返回（{modeLabels[activePending.mode]} · 回执 {activePending.fingerprint.slice(0, 6)}）。已防止重复提交，先读取最新状态或从下方“发送记录”找回结果。
            {pendingOnMedia && preview?.status === "ready" && <button type="button" className="sr-chip-btn" onClick={clearPending}>确认没有发出，允许重新发送</button>}
            {!pendingOnMedia && <button type="button" className="sr-chip-btn" onClick={clearPending}>换用当前预览</button>}
            <button type="button" className="sr-chip-btn" onClick={() => { setRefresh(n => n + 1); onRefreshHistory(); }}>读取最新状态</button>
          </p>}
          <div className="sr-coach-tabs" role="group" aria-label="送审素材类型">
            {modes.map(path => <button key={path} type="button" aria-pressed={mode === path} disabled={busySend}
              onClick={() => { setMode(path); setApproved(false); setPlayed([]); setProgress({}); setSecret(""); setRetry(false); setError(""); }}>{modeLabels[path]}</button>)}
          </div>
          {preview && <>
            <div className="sr-coach-summary">
              <div><span>当前主角</span><strong>{actorName}</strong></div>
              <div><span>动作范围</span><strong>{rangeText}</strong></div>
              <div><span>状态</span><strong>{preview.status === "ready" ? "可以预览并确认发送" : statusText[preview.status] ?? preview.status}</strong></div>
              <div><span>收件方</span><strong>{preview.saved?.provider ?? preview.recipient}</strong></div>
              <div><span>模型</span><strong>{preview.saved?.model ?? preview.model}{preview.lesson_model ? " ＋ 综合 " + preview.lesson_model : ""}</strong></div>
              <div><span>数据与用途</span><strong>只发送下方列出的静音短片/图片、时间与目标摘要给上列收件方，用于这次动作点评。不会发送整库或无关人物。</strong></div>
            </div>
            {statusText[preview.status] && !["ready"].includes(preview.status) && <p className="sr-state-card" role="status">{statusText[preview.status]}</p>}
            {preview.day ? <p className="sr-fine">今日外评（北京时间）：{preview.remaining_calls === null ? `已用 ${preview.used_calls} 次，不限次数` : `已用 ${preview.used_calls}/${preview.used_calls + preview.remaining_calls} 次，剩余 ${preview.remaining_calls} 次`}。失败也计入。</p>
              : preview.accounting === "opencode_go_formal" || preview.request_fen !== null ? <p className="sr-fine">{preview.accounting === "opencode_go_formal" ? "正式课次台账" : "外评台账"}已用 {preview.used_calls} 次；失败也计入。</p> : null}
            {preview.request_fen !== null && <p className="sr-fine">本次预留上限 ¥{(preview.request_fen / 100).toFixed(2)}；累计已预留 ¥{((preview.reserved_fen ?? 0) / 100).toFixed(2)}；批准总额 ¥{((preview.budget_fen ?? 0) / 100).toFixed(2)}。</p>}
            {preview.status === "ready" && preview.accounting === "opencode_go_formal" && <p className="sr-fine">正式课次已有指定材料的发送授权。</p>}
            {preview.retry_available && <button type="button" className="secondary" aria-pressed={retry} disabled={busySend}
              onClick={() => { setRetry(!retry); setApproved(false); setSecret(""); }}>{retry ? "取消重试" : "再试一次"}</button>}
            {!!preview.coverage?.length && <section className="sr-coverage" aria-label="动作分段与缺口">
              <strong>分段看原片</strong>
              <p className="sr-fine">看得清的片段分开分析；中间认不出是谁的时刻留空。</p>
              <ul>{preview.coverage.map(part => <li key={part.segment}>
                <button type="button" className="sr-chip-btn" onClick={() => onSeekEvidence(null, part.time)}>原片 {part.time.toFixed(3)}–{part.end.toFixed(3)} 秒</button>
                {" "}{part.status === "target_unconfirmed" ? "未确认滑手" : part.video_missing ?? part.picture_missing ?? (part.pictures ? (part.pictures.join("、") || "没有可用的送审原画") : "已确认滑手")}
              </li>)}</ul>
            </section>}
            {mode !== "technical" && !preview.saved && !localOnly && <div className="sr-crop-actions">
              <button type="button" className="secondary" disabled={busySend} onClick={() => {
                setCropOpen(!cropOpen);
                if (!cropBox && frame) {
                  const fromClip = clip.coach_crops?.[revisionKey ?? ""]?.[coachRange?.join(":") ?? ""];
                  const rowBox = rows?.[frameIndex]?.box;
                  const seed = asBox(fromClip ?? rowBox) ?? [frame.width * 0.2, frame.height * 0.15, frame.width * 0.8, frame.height * 0.95];
                  const bw = seed[2] - seed[0], bh = seed[3] - seed[1];
                  setCropBox([Math.max(0, seed[0] - bw * 0.12), Math.max(0, seed[1] - bh * 0.08), Math.min(frame.width, seed[2] + bw * 0.12), Math.min(frame.height, seed[3] + bh * 0.12)]);
                }
              }}>{cropOpen ? "收起送审圈定" : preview.status === "needs_coach_crop" ? "圈定送审画面" : "调整送审圈定"}</button>
            </div>}
            {cropOpen && frame && <div className="sr-crop-editor">
              <p className="sr-fine">在画面上按住拖动画出送审范围：保留全身和脚下冰面，尽量不圈进旁边的人。</p>
              {rows?.[frameIndex]?.box && <p className="sr-fine">绿框是当前主角，可作参考。</p>}
              <div className="sr-crop-frame" style={{aspectRatio: `${frame.width} / ${frame.height}`}}>
                <svg ref={cropSvg} viewBox={`0 0 ${frame.width} ${frame.height}`} onPointerDown={e => cropPointer(e, true)} onPointerMove={e => cropPointer(e)} onPointerUp={e => cropPointer(e)}>
                  <image href={`/api${base}/${clip.key}/image/${frameIndex}`} width={frame.width} height={frame.height}/>
                  {rows?.[frameIndex]?.box && <rect className="sr-actor-box" x={rows[frameIndex].box![0]} y={rows[frameIndex].box![1]} width={rows[frameIndex].box![2] - rows[frameIndex].box![0]} height={rows[frameIndex].box![3] - rows[frameIndex].box![1]} vectorEffect="non-scaling-stroke"/>}
                  {cropBox && <rect className="sr-hand-box" x={cropBox[0]} y={cropBox[1]} width={Math.max(0, cropBox[2] - cropBox[0])} height={Math.max(0, cropBox[3] - cropBox[1])} vectorEffect="non-scaling-stroke"/>}
                </svg>
              </div>
              <div className="sr-row-actions"><button type="button" className="primary" disabled={cropBusy || !cropBox} onClick={() => void saveCrop()}>{cropBusy ? "正在保存…" : "保存送审圈定并重新预览"}</button></div>
            </div>}
            {mode === "still_images" && <>
              {preview.saved && <p className="sr-fine">已送审的原帧 · 保留当时图片</p>}
              {!refreshEvidence && preview.saved?.status === "saved" && <button type="button" className="secondary" disabled={busySend} onClick={() => {
                setApproved(false); setSecret(""); setRetry(false); setError(""); setImageDraft([]); setEditingCheck(null);
                setPreviews(before => ({...before, still_images: undefined})); setRefreshEvidence(true);
              }}>用新增依据重评</button>}
              {refreshEvidence && <>
                <p role="status" className="sr-banner info">{preview.saved?.status === "saved" ? "这批依据已有回答，可在历史中回看。" : "新增依据预览 · 确认后才会发送。"}</p>
                <button type="button" className="secondary" disabled={busySend} onClick={() => { setApproved(false); setSecret(""); setRetry(false); setError(""); setEditingCheck(null); setPreviews(before => ({...before, still_images: undefined})); setRefreshEvidence(false); setRefresh(n => n + 1); }}>返回原评价</button>
              </>}
              {!refreshEvidence && (!preview.saved || Object.values(preview.checks).some(check => check.status === "partial" || check.status === "disputed")) && <div className="sr-row-actions">
                {!imageDraft.length ? <button type="button" className="secondary" disabled={busySend} onClick={() => { setImageDraft([]); setApproved(false); }}>手选 2–3 张送审原帧</button> : <>
                  <button type="button" className="secondary" aria-pressed={imageDraft.includes(frameIndex)} disabled={busySend || frame?.seek_time == null || !coachRange || frameIndex < coachRange[0] || frameIndex > coachRange[1] || (imageDraft.length === 3 && !imageDraft.includes(frameIndex))}
                    onClick={() => setImageDraft(list => list.includes(frameIndex) ? list.filter(i => i !== frameIndex) : [...list, frameIndex].sort((a, b) => a - b))}>{imageDraft.includes(frameIndex) ? "移除" : "加入"} F{frameIndex + 1}</button>
                  <span>{imageDraft.length ? imageDraft.map(i => `F${i + 1}`).join("、") : "尚未选图"}</span>
                  <button type="button" className="secondary" disabled={cropBusy || imageDraft.length < 2} onClick={() => void saveFrames()}>保存选图并预览</button>
                  <button type="button" className="secondary" disabled={cropBusy} onClick={() => setImageDraft([])}>取消手选</button>
                </>}
              </div>}
              {preview.image_selection === "manual" && <p className="sr-fine">人工挑选 · 按原片时间排列</p>}
            </>}
            {videos.length > 0 && <section className="sr-outbound" aria-label="实际待发送静音短片">
              <div className="sr-outbound-head">
                <strong>实际待发送的静音短片（{videos.length} 段）</strong>
                <span className={needsPlayback ? "sr-chip warn" : "sr-chip ok"}>{needsPlayback ? `已完整播放 ${played.filter(url => videos.some(v => v.url === url)).length}/${videos.length} 段` : "全部短片已播完"}</span>
              </div>
              <div className="sr-progress" aria-hidden="true">{videos.map(video => <i key={video.url} className={played.includes(video.url) ? "done" : ""} style={{width: `${Math.max(4, clamp(progress[video.url] ?? 0, 0, 1) * 100)}%`}}/>)}</div>
              {videos.map((video, index) => <figure key={video.url} className="sr-coach-video">
                <video aria-label={`第 ${index + 1} 段实际待发送短片`} src={video.url} controls playsInline preload="metadata"
                  onTimeUpdate={e => { const v = e.currentTarget; if (v.duration > 0 && v.currentTime >= v.duration - 0.08 && !played.includes(video.url)) setPlayed(list => [...new Set([...list, video.url])]); setProgress(before => ({...before, [video.url]: v.duration > 0 ? Math.min(1, v.currentTime / v.duration) : 0})); }}
                  onEnded={() => { setPlayed(list => [...new Set([...list, video.url])]); setProgress(before => ({...before, [video.url]: 1})); }}
                  onError={() => { setPlayed(list => list.filter(url => url !== video.url)); setApproved(false); setError("待发送短片预览失败，请重新预览后再确认。"); }}/>
                <figcaption>第 {index + 1} 段 · 原片 {video.time.toFixed(3)}–{video.end.toFixed(3)} 秒 · 片内 0.000–{video.duration.toFixed(3)} 秒 · {video.rate === 0.5 ? "半速原帧" : "原速"} · 无音轨 · 预览即送审素材</figcaption>
                {segmented && <button type="button" className="sr-chip-btn" onClick={() => onSeekEvidence(null, video.time)}>回到这段原片</button>}
              </figure>)}
              {preview.video && !segmented && preview.video.targets && <details className="sr-evidence-detail"><summary>{preview.video.targets.length} 处同帧目标定位</summary>
                <ul>{preview.video.targets.map(({evidence_id, clip_time, target}) => <li key={evidence_id}>{evidence_id} · 片内 {clip_time.toFixed(3)} 秒 · {targetMethod(target)} · {target.box.join("、")}</li>)}</ul>
              </details>}
            </section>}
            {mode === "still_images" && !preview.saved && sequenceImage && !refreshEvidence && !sendSequence && !preview.pictures.some(p => "moments" in p) && <button type="button" className="secondary" disabled={busySend} onClick={() => { setApproved(false); setSecret(""); setPreviews(before => ({...before, still_images: undefined})); setIncludeSequence(true); }}>带分解图预览新评价</button>}
            {preview.pictures.length > 0 && <section className="sr-outbound" aria-label="实际待发送图片">
              <div className="sr-outbound-head"><strong>实际待发送的图片（{preview.pictures.length} 张）</strong></div>
              <div className="sr-coach-pictures">{preview.pictures.map((image, index) => "moments" in image
                ? <SequencePicture key={image.sha} picture={image} onSeek={(i, time) => onSeekEvidence(i, time)}/>
                : <figure key={image.sha ?? index} className="sr-coach-picture">
                  {!image.url ? <p>未能核实当时的送审图</p> : image.target && image.image_size ? <svg role="img" aria-label={`图 ${index + 1} 的同帧目标位置`} viewBox={`0 0 ${image.image_size.join(" ")}`}>
                    <image href={image.url} width={image.image_size[0]} height={image.image_size[1]}/>
                    <rect x={image.target.box[0]} y={image.target.box[1]} width={image.target.box[2] - image.target.box[0]} height={image.target.box[3] - image.target.box[1]} fill="none" stroke="#16a34a" strokeWidth={2} vectorEffect="non-scaling-stroke"/>
                  </svg> : <img src={image.url} alt={`待核对图片 ${index + 1}`}/>}
                  <figcaption>
                    <button type="button" className="sr-chip-btn" onClick={() => onSeekEvidence(image.index, image.time)}>{image.evidence_id ?? `图 ${index + 1}`} · 回看原帧 {image.index + 1}{image.time == null ? "" : ` · ${image.time.toFixed(3)} 秒`}</button>
                    {image.target ? <small>{targetMethod(image.target)} · 绿框仅用于本页核对</small> : image.target_status === "crop_only" ? <small>只有裁区，未确认同帧人物框</small> : null}
                    {mode === "still_images" && <small>片内 {image.clip_time?.toFixed(3)} 秒 · PTS {image.pts} × {image.time_base}</small>}
                    {image.points && <details><summary>同帧关节 · {image.points.values.length} 个</summary><p>{image.points.source}。{image.points.columns}</p>{image.points.values.map((row, i) => <div key={i}>{row.join(" · ")}</div>)}</details>}
                    {image.same_frame && <details><summary>同帧依据 · {image.same_frame.side === "left" ? "左" : "右"}肩髋 {image.same_frame.value}°</summary><p>{image.same_frame.definition}。{image.same_frame.coordinates}。</p><ul>{image.same_frame.joints.map(j => <li key={j.id}>关节 {j.id} · ({j.x}, {j.y}) px · 可见度 {j.visibility}</li>)}</ul></details>}
                  </figcaption>
                </figure>)}</div>
            </section>}
            {preview.technical && <section className="sr-technical" aria-label="本地测量报告">
              <h4>本地测量 · {preview.technical.frames.length} 条 / {preview.pictures.length} 张代表图</h4>
              <p>{preview.saved?.review ? "已有该技术包的外部解释" : "外部未评"}。人工仅确认单帧，不验证连续身份。</p>
              <ul>{preview.technical.frames.map(item => <li key={item.measurement_id}>
                <p>看到了什么：{item.measurement.side === "left" ? "左" : "右"}肩髋线相对画面竖直 {item.measurement.value}°。</p>
                <button type="button" className="sr-chip-btn" onClick={() => onSeekEvidence(item.index, item.time)}>回看依据 {item.evidence_id} · 原片 {item.time.toFixed(3)} 秒</button>
                <small> · {item.image === null ? gaps[item.image_reason ?? "picture_limit"] : `代表图 ${item.image}`}</small>
              </li>)}</ul>
              <p className="sr-fine">不能判断：三维角度、用刃、准确起落冰时刻、腾空时间、周数、跳种。</p>
              <details className="sr-evidence-detail"><summary>逐帧缺项及将发送的技术数据</summary>
                <p>{preview.technical.gaps.map(gap => `${gap.evidence_id}：${gaps[gap.reason] ?? gap.reason}`).join("；") || "无逐帧缺项"}</p>
                <pre>{JSON.stringify(preview.technical, null, 2)}</pre>
              </details>
            </section>}
            {mode === "video" && preview.video && !historical && (slowVideo || preview.status === "saved" || preview.status === "failed") && <button type="button" className="secondary" disabled={busySend} onClick={() => {
              setPreviews(prev => ({...prev, video: undefined})); setPlayed([]); setProgress({}); setApproved(false); setSlowVideo(!slowVideo);
            }}>{slowVideo ? "回到原速视频" : "准备半速视频复评"}</button>}
            {!!preview.history?.length && <details className="sr-evidence-detail"><summary>发送记录（{preview.history.length} 次）</summary>
              <ol>{preview.history.map(item => <li key={item.fingerprint}>{item.status === "saved" ? "报告已保存" : item.status === "claimed" ? "已登记，结果未明" : `失败：${failureReasons[item.diagnostic?.reason ?? ""] ?? "未取得可用报告"}${item.diagnostic?.http_status ? `（HTTP ${item.diagnostic.http_status}）` : ""}`}</li>)}</ol>
            </details>}
            {preview.status === "claimed" && <button type="button" className="secondary" onClick={() => { setRefresh(n => n + 1); onRefreshHistory(); }}>读取已保存结果</button>}
            <div className="sr-send-box">
              {preview.status === "saved" || currentLesson || currentEntries.length > 0 ? <p className="sr-fine">当前材料已有回答；下面是保留的回答与逐句核对。换材料后需要重新预览。</p> : null}
              {pair && preview.status !== "ready" && <p className="sr-fine">这次会复用已成功的视频/图片观察，不重跑、不重传它们；只新发一次综合请求，重新附上当前这组图片和随图数据。双击、断线重开或重试只算同一次，成功后再次点击才是新一轮。</p>}
              {!historical && !localOnly && preview.project_authorized && (showPreview || !hasLesson)
                && (preview.project_ready || preview.status === "saved") && !staleMaterial
                && Boolean(companion || imageLesson) && <>
                <p className="sr-fine"><strong>项目已获长期授权。</strong>点击后会把上方实际预览的材料交给 {preview.recipient}，并自动生成练法；不会在刷新或重开时重复发送。</p>
                <button type="button" className="primary sr-send-btn" disabled={busySend || needsPlayback || pendingOnMedia} onClick={() => void submit(true, true)}>{busySend ? "正在自动评价并等待回答…" : "按项目授权自动生成评价"}</button>
              </>}
              {!historical && ((preview.status === "ready" && preview.accounting !== "opencode_go_formal" && !preview.project_authorized) || (retry && preview.retry_available) || ((companion || imageLesson) && ["saved", "failed"].includes(preview.status))) && <>
                {companion && <><label className="sr-check"><input type="checkbox" disabled={busySend} checked={pair} onChange={e => { setPair(e.target.checked); setApproved(false); }}/>视频与图片独立观察，再综合为一条练法</label>
                  {pair && <p className="sr-fine">{preview.recipient} · {preview.model} 看静音短片，{companion.model} 看原画及随图数据。综合评价会读取下方关键原画、观察、时间和关节数据。已成功的观察直接复用；如有关键画面遗漏或练法依据不足，会用同一批已确认的图片复看一次。最多使用 {2 + Number(preview.status === "ready" || preview.retry_available) + Number(companion.status === "ready" || companion.retry_available)} 次订阅次数。</p>}</>}
                {imageLesson && <><label className="sr-check"><input type="checkbox" disabled={busySend} checked={pair} onChange={e => { setPair(e.target.checked); setApproved(false); }}/>只用已确认的原画生成练法</label>
                  {pair && <p className="sr-fine">本次只发送上方顺序图和随图数据。如需复看，会再用同一批图片一次。最多使用 {preview.saved?.status === "saved" ? 2 : 3} 次订阅次数。只看图片，结论只支持所见姿势和两张图的差别，不能判断连续动作。</p>}</>}
                <label className="sr-check"><input type="checkbox" disabled={busySend || needsPlayback} checked={approved} onChange={e => setApproved(e.target.checked)}/>{pair && companion ? "我已核对短片、图片和随图数据，同意上述接收方、用途和订阅用量。" : mode === "video"
                  ? "我已核对实际短片：滑手全身和脚下冰面在画内。我有权发送所有可见画面给上列接收方，并同意费用。"
                  : mode === "technical" || preview.pictures.some(p => "same_frame" in p) ? "我核对了每张图、技术数据和缺项，有权发送给上列接收方，并同意费用。"
                    : "我核对了每张图的目标；我有权发送这些画面给上列接收方，并同意费用。"}</label>
                <label>家长外发口令<input type="password" autoComplete="off" value={secret} disabled={busySend} onChange={e => setSecret(e.target.value)}/></label>
                {pair && !parentPin ? <button type="button" className="secondary" onClick={() => void enterParentMode()}>验证家长 PIN</button>
                  : <button type="button" className="primary sr-send-btn" disabled={!approved || !secret || busySend || needsPlayback || pendingOnMedia || (preview.status !== "ready" && !pair && !retry)} onClick={() => void submit()}>{busySend ? "正在发送并等待回答…" : retry ? "确认并重试评价" : pair && preview.status !== "ready" ? "用原观察重新综合" : "确认并发送评价"}</button>}
              </>}
              {historical && <p className="sr-fine">历史修订只读，不能发送或重试。</p>}
            </div>
          </>}
          {currentEntries.length > 0 && <section className="sr-answer" aria-label="当前评价回答">
            <h3>当前评价回答 · 逐句核对</h3>
            {currentEntries.map(({path, report, item, i, check}) => {
              const receipt = report.saved!;
              const draft = editingCheck?.path === path && editingCheck.index === i ? editingCheck.draft : null;
              const measurement = (receipt.technical ?? report.technical)?.frames.find(f => f.measurement_id === item.measurement_id);
              return <div key={`${path}-${i}`} className="sr-observation">
                <small>{modeLabels[path]} · {receipt.model} · 三路独立核对</small>
                {measurement ? <><p>本地测值：{measurement.measurement.side === "left" ? "左" : "右"}肩髋线相对画面竖直 {measurement.measurement.value}°（{measurement.measurement_id}）。</p><p>模型解释（不是测量）：{item.interpretation}</p></>
                  : <>{item.opening && <p>模型看到的起点：{item.opening}</p>}{item.closing && <p>模型看到的终点：{item.closing}</p>}<p>模型观察：{item.observation}</p></>}
                <ReviewCheck check={check}/>
                {check?.next_focus && <p><strong>{checkedObservation(check) ? "人工建议：" : "旧人工备注："}</strong>{check.next_focus}</p>}
                <details><summary>查看模型原建议（未核对练习效果）</summary><p>{item.suggestion}</p></details>
                {renderLinks(report, item, check)}
                {draft ? <form className="sr-check-form" onSubmit={async e => {
                  e.preventDefault(); setBusySend(true); setError("");
                  try {
                    const {demonstration, ...fields} = draft;
                    const {data: checks} = await apiClient.put<Preview["checks"]>(`${endpoint}/check`, {receipt: receipt.fingerprint, revision: revisionKey, mode: path, index: i, ...fields, demonstration_index: demonstration?.index});
                    setPreviews(before => ({...before, [path]: {...report, checks}})); setEditingCheck(null); onRefreshHistory();
                  } catch (reason) { setError(describeRequestError(reason)); }
                  finally { setBusySend(false); }
                }}>
                  <label>核对结果<select value={draft.status} onChange={e => setEditingCheck({path, index: i, draft: {...draft, status: e.target.value as Check["status"]}})}>
                    <option value="unchecked">待核对</option><option value="matches">画面相符</option><option value="partial">部分相符</option><option value="disputed">画面有出入</option>
                  </select></label>
                  <label>{draft.status === "partial" ? "与画面相符" : "核对备注"}<textarea value={draft.note} maxLength={500} onChange={e => setEditingCheck({path, index: i, draft: {...draft, note: e.target.value}})}/></label>
                  {draft.status === "partial" && <label>画面无法确认<textarea value={draft.unconfirmed ?? ""} maxLength={500} onChange={e => setEditingCheck({path, index: i, draft: {...draft, unconfirmed: e.target.value}})}/></label>}
                  {(draft.status === "matches" || draft.status === "partial") && <>
                    <label>人工建议<textarea value={draft.next_focus ?? ""} maxLength={240} onChange={e => setEditingCheck({path, index: i, draft: {...draft, next_focus: e.target.value}})}/></label>
                    <div className="sr-row-actions"><button type="button" className="secondary" disabled={frame?.seek_time == null || !coachRange || frameIndex < coachRange[0] || frameIndex > coachRange[1]}
                      onClick={() => setEditingCheck({path, index: i, draft: {...draft, demonstration: frame?.seek_time == null ? undefined : {index: frameIndex, time: frame.seek_time}}})}>用当前原帧作示范</button>
                      {draft.demonstration && <><span>F{draft.demonstration.index + 1} · {draft.demonstration.time.toFixed(3)} 秒</span><button type="button" className="secondary" onClick={() => setEditingCheck({path, index: i, draft: {...draft, demonstration: undefined}})}>移除示范</button></>}
                    </div>
                  </>}
                  <div className="sr-row-actions"><button type="submit" className="primary" disabled={busySend || (draft.status === "partial" && (!draft.note.trim() || !draft.unconfirmed?.trim()))}>保存核对</button><button type="button" className="secondary" disabled={busySend} onClick={() => setEditingCheck(null)}>取消</button></div>
                </form> : <button type="button" className="secondary" disabled={busySend} onClick={() => setEditingCheck({path, index: i, draft: check?.status === "matches" && check.unconfirmed === undefined ? {...check, status: "unchecked"} : check ?? {status: "unchecked", note: ""}})}>核对这一条</button>}
              </div>;
            })}
            <p className="sr-fine">不代表连续身份、起落冰时刻、用刃、跳种或周数。阶段和备注仍是人工记录。</p>
          </section>}
          {currentLesson && <section className="sr-answer" aria-label="当前综合练法">
            <h3>{currentLesson && practiceModeOf(currentLesson) === "consolidate" ? "已经核实的一个优点、下次巩固练法" : "一个优点、下次先关注、下次练法"}</h3>
            <LessonSummary lesson={currentLesson} onSeek={onSeekEvidence} base={base} clip={clip.key} target={{clip: clip.key, revision: revisionKey ?? undefined}}/>
          </section>}
        </>}
        {!localOnly && history.length > 0 && <details className="sr-history-list">
          <summary>本课已存回答（{history.length} 条）</summary>
          <label>选择一条历史回答
            <select value={historyChoice ?? ""} onChange={e => switchHistory(e.target.value || null)}>
              <option value="">选择一条历史回答</option>
              {[...history].reverse().map(item => <option key={item.fingerprint} value={item.fingerprint}>
                {(item.mode === "lesson" ? "教练综合" : modeLabels[item.mode as Mode] ?? item.mode)} · {item.times.map(t => t?.toFixed(3) ?? "未知").join("–")} 秒 · {item.model} · 回执 {item.fingerprint.slice(0, 6)}{item.revision !== clip.active_revision || coachState?.material_stale ? " · 旧版" : ""}{item.status === "saved" ? "" : item.status === "claimed" ? " · 等待结果" : " · 未取得回答"}
              </option>)}
            </select>
          </label>
        </details>}
      </>}
    </>}
    {!historical && revisionKey && <LessonFocus id={id} base={base} clipKey={clip.key} revisionKey={revisionKey} role={coachRange ? `${clip.key}/${revisionKey}/${coachRange.join(":")}` : ""}
      parentPin={parentPin} canConfirm={canConfirm} who={who} history={history} onConfirm={onConfirm} onSeekEvidence={onSeekEvidence} onRefreshHistory={onRefreshHistory}/>}
  </section>;

  function historicalChoiceBack() {
    if (!historyChoice) return null;
    return <button type="button" className="secondary" onClick={() => switchHistory(null)}>回到当前评价</button>;
  }
}

function clamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(high, value));
}
function asBox(value: unknown): Box | null {
  if (!Array.isArray(value) || value.length < 4) return null;
  return [Number(value[0]), Number(value[1]), Number(value[2]), Number(value[3])];
}

function LocalDraftCard({draft}: {draft: LocalDraft}) {
  const labels: [string, string][] = [
    ["做了什么", "action"], ["做得好", "strength"], ["下次先关注", "priority"],
    ["下次上冰怎么练", "drill"], ["怎样知道做到", "check"],
  ];
  const rows = labels.filter(([, key]) => Boolean(draft.fields[key as keyof LocalDraft["fields"]]));
  return <div className="sr-fine" aria-label="根据旧回答整理的候选">
    <p><strong>根据旧回答整理（候选，不是新评价）</strong></p>
    {rows.length > 0 && <ul>{rows.map(([label, key]) =>
      <li key={key}><strong>{label}</strong>：{draft.fields[key as keyof LocalDraft["fields"]]}</li>)}</ul>}
    {draft.missing.length > 0 && <p>还缺：{draft.missing.join("、")}。</p>}
    {draft.notes.map((note, i) => <p key={i}>{note}</p>)}
    <p>{draft.hint}</p>
  </div>;
}

function LessonSummary({lesson, onSeek, base, clip, target}: {
  lesson: LessonDraft; onSeek: (index: number | null, time: number | null, target?: EvidenceTarget) => void;
  base: string; clip: string; target?: EvidenceTarget;
}) {
  const rows: [string, string, string][] = [
    ["做得好", "strength", lesson.strength ?? ""],
    ["下次先关注", "priority", lesson.priority ?? ""],
    ["下次上冰怎么练", "drill", lesson.drill ?? ""],
    ["滑完看哪里（成功信号）", "checkpoint", lessonCheckText(lesson)],
    ["做了什么", "action", lesson.action ?? ""],
  ].filter(([, , content]) => Boolean(content)) as [string, string, string][];
  const linkTarget = target ?? (lesson.clip || lesson.revision ? {clip: lesson.clip, revision: lesson.revision} : undefined);
  return <div className="sr-lesson-summary">
    {!lesson.action && <p className="sr-fine">这段动作还认不准。下面只列可以从原画核对的部分。</p>}
    {rows.map(([label, key, content]) => <div key={label} className="sr-claim">
      <strong>{label}</strong>
      <p>{content}</p>
      <div className="sr-claim-links">{claimFramesFor(lesson, key)?.map((frame, i) => <button key={`${key}-${i}-${frame.label ?? frame.time}`} type="button" className="sr-chip-btn"
        onClick={() => onSeek(frame.frame ?? null, frame.time, linkTarget)}>
        {frame.frame !== undefined
          ? `${frame.label ?? `F${frame.frame + 1}`} · ${frame.time.toFixed(3)} 秒`
          : `${frame.receipt ? "视频" : "原片"} · ${frame.time.toFixed(3)}${frame.end !== undefined ? `–${frame.end.toFixed(3)}` : ""} 秒`}
      </button>)}</div>
      {(lesson.claim_facts?.[key] ?? (key === "checkpoint" ? lesson.claim_facts?.check : undefined))?.map(fact => <span key={fact.id} className="sr-fact">{fact.text}</span>)}
    </div>)}
    <DroppedClauses lesson={lesson} label="已去掉的无依据说法"/>
    {lesson.facts && lesson.facts.length > 0 && <details className="sr-evidence-detail"><summary>本次可引用事实（{lesson.facts.length} 条）</summary>{lesson.facts.slice(0, 24).map(fact => <p key={fact.id}><code>{fact.id}</code> · {fact.text}</p>)}</details>}
    {lesson.limitation && <p className="sr-fine">无法判断：{lesson.limitation}</p>}
    {lesson.camera && <p className="sr-fine">下次拍摄：{lesson.camera}</p>}
    {lesson.text && <p className="sr-fine">练法原文：{lesson.text}</p>}
  </div>;
}
