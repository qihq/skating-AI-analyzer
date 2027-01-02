
export type Mode = "video" | "still_images" | "technical";
type Target = {box: [number, number, number, number]; method: string; source: string};
type Check = {status: "unchecked" | "matches" | "partial" | "disputed"; note: string; unconfirmed?: string; next_focus?: string;
  demonstration?: {index: number; time: number}};
type Receipt = {status: string; fingerprint: string; provider?: string; model?: string; technical?: Preview["technical"]; review?: {observability: string; limitations: string;
  raw_reply?: string;
  result_status?: string; invalid_references?: number; invalid_items?: number;
  observations: {image?: number; segment?: number | null; measurement_id?: string; start?: number | null; end?: number | null;
    first_frame?: string; last_frame?: string; opening?: string; closing?: string;
    observation?: string; interpretation?: string; suggestion: string}[]}};
type TechnicalFrame = {index: number; evidence_id: string; measurement_id: string; image: number | null; image_reason: string | null;
  stream: number; pts: number; time_base: string; time: number; clip_time: number;
  binding: {state: string}; coordinates: {width: number; height: number};
  measurement: {value: number; unit: string; side: string; joints: {id: number; x: number; y: number; visibility: number}[]}};
type VideoAsset = {time: number; end: number; duration: number; rate?: number; segment?: number; sha: string; url: string;
  crop: [number,number,number,number]; targets?: {evidence_id: string; target: Target; clip_time: number}[]};
type Coverage = {segment: number; time: number; end: number; status: "confirmed" | "target_unconfirmed";
  range: [number, number] | null; video_missing?: string; picture_missing?: string; pictures?: string[]};
export type LocalDraft = {receipt: string; source: string; adopted: boolean; complete: boolean;
  practice_mode?: "correct" | "consolidate" | "observe";
  fields: Partial<Record<"action" | "strength" | "priority" | "drill" | "check", string>>;
  missing: string[]; notes: string[]; hint: string};
type Preview = {status: string; fingerprint: string; range: [number, number]; recipient: string; model: string; image_selection?: "manual" | null;
  lesson_model?: string | null;
  request_fen: number | null; budget_fen: number | null; reserved_fen: number | null; used_calls: number; remaining_calls: number | null; saved: Receipt | null;
  checks: Record<number, Check>; accounting?: string | null; prior_attempt?: Receipt | null;
  day?: string | null; retry_available?: boolean;
  history?: {status: string; fingerprint: string; diagnostic?: {reason: string; http_status?: number} | null}[];
  technical: {frames: TechnicalFrame[]; gaps: {evidence_id: string; reason: string}[]; unavailable: string[]} | null;
  video: VideoAsset | null; videos?: VideoAsset[]; coverage?: Coverage[];
  pictures: Picture[];
  local_draft?: LocalDraft | null;
  saved_lesson?: {fingerprint: string; inputs?: {video?: string | null; images?: string};
    lesson?: {action?: string | null; strength?: string | null; priority?: string | null; drill?: string | null; check?: string | null;
      limitation?: string | null; camera?: string | null; clip?: string; revision?: string; range?: [number, number]};
    local_draft?: LocalDraft | null} | null};

type PictureAsset = {sha: string; url: string | null};
type SequenceAsset = PictureAsset & {moments: {index: number; evidence_id: string; time: number; target_status?: string}[]};
type OriginalAsset = PictureAsset & {index: number; evidence_id?: string; time: number | null; clip_time?: number;
  segment?: number;
  points?: {source:string; columns:string; values:(string|number)[][]};
  same_frame?: TechnicalFrame["measurement"] & {definition: string; coordinates: string};
  pts?: number; time_base?: string; crop?: number[]; image_size?: [number, number]; target?: Target | null; target_status?: string};
type Picture = SequenceAsset | OriginalAsset;

export const figureSource: Record<string, string> = {
  associated: "自动跟到", manual_anchor: "人工选人", manual_keyframe: "人工核对",
  human_reviewed: "人工核对", unconfirmed: "未逐帧确认",
};

export function SequencePicture({picture, onSeek, saved = false}: {picture: SequenceAsset;
  onSeek: (index: number, time: number) => void; saved?: boolean}) {
  return <figure style={{margin:0,maxWidth:"100%"}}>
    {picture.url ? <img src={picture.url} alt={saved ? "当时送审的同一人跳跃分解图" : "待送审的同一人跳跃分解图"}
      style={{display:"block",width:360,maxWidth:"100%"}}/> : <p>未能核实当时的跳跃分解图</p>}
    <figcaption>同一滑手的不同时刻 · 只作画面辅助</figcaption>
    <div style={{display:"flex",flexWrap:"wrap",gap:6}}>{picture.moments.map(moment=><button key={moment.index}
      type="button" className="app-button" onClick={()=>onSeek(moment.index,moment.time)}>
        {moment.evidence_id} · {moment.time.toFixed(3)} 秒 · {figureSource[moment.target_status ?? "unconfirmed"]}</button>)}</div>
  </figure>;
}

const targetMethod = (target: Target) => target.method === "associated" ? "自动跟到" : "家长选人";

const labels: Record<string, string> = {
  no_evidence: "至少需要两张同一人的清楚原帧。请圈定送审画面，或逐帧选人。",
  no_technical_evidence: "技术依据不足：需要在同一原帧核对滑手和一侧肩髋。静音短片不受影响。",
  needs_coach_crop: "当前滑手和动作还没有送审圈定。",
  no_video_clock: "短片无法安全对应原片时间。可以单独看顺序图。",
  no_segment_video: "这一段动作暂时没有能安全使用的连续短片。可回原片，或查看已确认的顺序图。",
  pending_provider_setup: "未配置获准的外部模型凭据和费用上限。只可本地预览，不会发送。",
  budget_exhausted: "外评额度已用尽，原片复盘仍可使用。",
  failed: "外部请求未取得可用报告，可能已计费。不会自动重发。",
  claimed: "请求已登记，尚无结果。可刷新查看，不会自动重发。",
};
const gaps: Record<string, string> = {
  target_unconfirmed:"未确认目标", missing_pose:"没有骨架", needs_human_check:"未核对或证据已变更",
  unusable_joints_or_source_time:"关节或原片时间不可用", crop_unusable:"裁图过小",
  crop_competition:"裁图中有竞争目标", picture_limit:"合格测量，未附代表图",
};
const failureReasons: Record<string, string> = {
  truncated:"回答被截断", empty:"没有返回正文", schema:"正文格式不符", invalid_item:"条目格式不符",
  invalid_reference:"依据无法对应", transport:"连接中断", provider_http:"外评服务返回错误", provider_envelope:"未取得可读回执",
};
const modes: Mode[] = ["video", "still_images", "technical"];
export const modeLabels = {video:"看视频",still_images:"看顺序图",technical:"解释测量"};
type Observation = NonNullable<Receipt["review"]>["observations"][number];
export type SavedReport = Pick<Preview, "range" | "video" | "videos" | "pictures" | "technical" | "checks" | "saved" | "local_draft">;

export function coachVideos(report?: Pick<Preview, "video" | "videos">) {
  return report?.videos?.length ? report.videos : report?.video ? [report.video] : [];
}

export function checkedObservation(check?: Check) {
  return check?.status === "partial" || (check?.status === "matches" && check.unconfirmed !== undefined);
}

export function ReviewCheck({check}: {check?: Check}) {
  if (check?.status === "disputed") return <p><strong>有争议，暂不用于练习。</strong>{check.note}</p>;
  if (check?.status === "matches" && check.unconfirmed === undefined) return <p><strong>旧核对记录，未标明核对范围。</strong>{check.note}</p>;
  if (!checkedObservation(check) || !check) return <p>待与画面核对。{check?.note}</p>;
  return <>
    <p><strong>{check.status === "partial" ? "部分相符" : "画面相符"}：</strong>{check.note || "人工已对照原片。"}</p>
    {check.unconfirmed && <p><strong>画面无法确认：</strong>{check.unconfirmed}</p>}
  </>;
}

export function sourceLinks(report: SavedReport, item: Observation): {time: number | null; index: number | null; label: string}[] {
  const videos = coachVideos(report);
  const video = item.segment == null ? videos.find(v=>v.segment == null) : videos.find(v=>v.segment === item.segment);
  if (video) {
    if (item.start != null && item.end != null) {
      const time = Number((video.time + item.start*(video.rate ?? 1)).toFixed(6));
      return [{time,index:null,label:`回看模型引用 · 原片 ${time.toFixed(3)} 秒`}];
    }
    return [{time:video.time,index:video.segment == null ? report.range[0] : null,label:'从短片开头核对 · 模型秒数未确认'}];
  }
  const measurement = (report.saved?.technical ?? report.technical)?.frames.find(f=>f.measurement_id===item.measurement_id);
  if (measurement) return [{time:measurement.time,index:measurement.index,label:`回看模型引用 ${measurement.evidence_id} · 原片 ${measurement.time.toFixed(3)} 秒`}];
  const originals = report.pictures.filter((p): p is OriginalAsset=>!("moments" in p));
  const images = item.first_frame ? originals.filter(p=>p.evidence_id===item.first_frame || p.evidence_id===item.last_frame)
    : item.image ? originals.slice(item.image-1,item.image) : [];
  return images.map(image=>({time:image.time,index:image.index,label:`回看依据 ${image.evidence_id ?? `图 ${item.image}`} · ${image.time == null ? `原帧 ${image.index+1}` : `${image.time.toFixed(3)} 秒`}`}));
}
