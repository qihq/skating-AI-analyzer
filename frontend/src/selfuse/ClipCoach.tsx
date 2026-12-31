import {useEffect, useRef, useState} from "react";
import {apiClient} from "../api/client";
import {useAppMode} from "../components/AppModeContext";
import {describeRequestError} from "./selfuseCopy";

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
type Preview = {status: string; fingerprint: string; range: [number, number]; recipient: string; model: string; image_selection?: "manual" | null;
  lesson_model?: string | null;
  request_fen: number | null; budget_fen: number | null; reserved_fen: number | null; used_calls: number; remaining_calls: number | null; saved: Receipt | null;
  checks: Record<number, Check>; accounting?: string | null; prior_attempt?: Receipt | null;
  day?: string | null; retry_available?: boolean;
  history?: {status: string; fingerprint: string; diagnostic?: {reason: string; http_status?: number} | null}[];
  technical: {frames: TechnicalFrame[]; gaps: {evidence_id: string; reason: string}[]; unavailable: string[]} | null;
  video: VideoAsset | null; videos?: VideoAsset[]; coverage?: Coverage[];
  pictures: Picture[]};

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
export type SavedReport = Pick<Preview, "range" | "video" | "videos" | "pictures" | "technical" | "checks" | "saved">;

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

export function ClipCoach({endpoint, revision, hasCrop, checkpoints, currentFrame, onEvidence, onCrop, readOnly, sequenceImage, onHistoryChange, onNotes}: {endpoint: string; revision: string; hasCrop: boolean; readOnly: boolean; sequenceImage?: string;
  onHistoryChange?: () => void; onNotes?:(node:HTMLElement|null)=>void;
  checkpoints: {index: number; time: number; image: string; width: number; height: number; bound: boolean}[];
  currentFrame: {index: number; time: number | null};
  onEvidence: (index: number | null, sourceTime?: number) => void; onCrop: (index?: number) => void}) {
  const [previews, setPreviews] = useState<Partial<Record<Mode, Preview>>>({});
  const [mode, setMode] = useState<Mode>("video");
  const [secret, setSecret] = useState("");
  const [played, setPlayed] = useState<string[]>([]);
  const [approved, setApproved] = useState(false);
  const [pair, setPair] = useState(false);
  const [retry, setRetry] = useState(false);
  const [includeSequence, setIncludeSequence] = useState(false);
  const [refreshEvidence, setRefreshEvidence] = useState(false);
  const [slowVideo, setSlowVideo] = useState(false);
  const [opened, setOpened] = useState(hasCrop);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewErrors,setPreviewErrors] = useState<Partial<Record<Mode,string>>>({});
  const [refresh, setRefresh] = useState(0);
  const [checkpoint, setCheckpoint] = useState<number | null>(null);
  const [imageDraft, setImageDraft] = useState<number[] | null>(null);
  const [editingCheck, setEditingCheck] = useState<{path: Mode; index: number; draft: Check} | null>(null);
  const outbound = useRef<HTMLVideoElement>(null);
  const preview = previews[mode];
  const videos = coachVideos(preview);
  const needsPlayback = videos.some(v=>!played.includes(v.url));
  const segmented = videos.some(v=>v.segment != null);
  const {parentPin, enterParentMode} = useAppMode();
  const images = previews.still_images;
  const sendSequence = Boolean(sequenceImage && !readOnly) || includeSequence;
  const companion = mode === 'video' && !retry && preview?.lesson_model &&
    images && images.accounting === preview.accounting && ['ready','saved','failed'].includes(images.status) && !refreshEvidence &&
    images.pictures.length > 0 && (preview.remaining_calls === null || preview.remaining_calls >=
      1 + Number(preview.status === 'ready' || preview.retry_available) +
      Number(images.status === 'ready' || images.retry_available)) ? images : undefined;
  const imageLesson = mode === 'still_images' && !retry && !refreshEvidence && preview?.lesson_model &&
    ['ready','saved','failed'].includes(preview.status) && !!preview.pictures.length &&
    (preview.remaining_calls === null || preview.remaining_calls >= 1 + Number(preview.status === 'ready' || preview.retry_available));
  const combines = pair && !!(companion || imageLesson);
  useEffect(()=>{setPair(false);setApproved(false);},[mode,images?.fingerprint,preview?.fingerprint]);
  const technical = previews.technical;
  const activeCheckpoint = checkpoints.find(frame=>frame.index===checkpoint);
  const renderLinks = (report: Preview,item: Observation,check?: Check) => <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
    {checkedObservation(check) && check?.demonstration && <button type="button" className="app-button"
      onClick={()=>onEvidence(check.demonstration!.index,check.demonstration!.time)}>看练习示范 · {check.demonstration.time.toFixed(3)} 秒</button>}
    {sourceLinks(report,item).map(link=><button key={link.label} className="app-button" onClick={()=>onEvidence(link.index,link.time ?? undefined)}>{link.label}</button>)}
  </div>;
  const observations = modes.flatMap(path=>{
    const report = previews[path];
    return (report?.saved?.review?.observations ?? []).map((item,i)=>({path,report:report!,item,i,check:report!.checks[i]}));
  });
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    for (const path of modes) {
      void apiClient.get<Preview>(endpoint, {params:{revision,mode:path,include_sequence:path === "still_images" && sendSequence,
        refresh_evidence:path === "video" ? slowVideo : path === "still_images" && refreshEvidence}, signal:controller.signal, timeout:1195000})
        .then(({data})=>{if (!controller.signal.aborted) {
          setPreviews(before=>({...before,[path]:data}));setPreviewErrors(before=>({...before,[path]:undefined}));
        }})
        .catch(e=>{if (!controller.signal.aborted) setPreviewErrors(before=>({...before,[path]:describeRequestError(e)}));});
    }
    return ()=>controller.abort();
  }, [opened, endpoint, revision, refresh, sequenceImage, sendSequence, refreshEvidence, slowVideo]);
  const submitting = useRef(false);
  const send = async () => {
    if (submitting.current || !preview || !approved || !secret || busy || needsPlayback
        || (retry ? !preview.retry_available : preview.status !== "ready" && !combines)) return;
    if (combines && !parentPin) {void enterParentMode();return;}
    submitting.current=true;setBusy(true);setError("");setApproved(false);setSecret("");setRetry(false);
    const poll = combines ? window.setInterval(()=>{onHistoryChange?.();},4000) : undefined;
    try {
      const {data} = await apiClient.post<Receipt>(endpoint, {revision, mode, fingerprint:preview.fingerprint, approved:true,retry,
        image_fingerprint:combines ? companion?.fingerprint : undefined,
        image_only_lesson: combines && !!imageLesson,
        include_sequence:(mode === "still_images" || pair) && sendSequence, refresh_evidence:mode === "video" ? slowVideo : mode === "still_images" && refreshEvidence},
        {timeout:combines ? 300000 : 180000,headers:{"X-Coach-Send-Secret":secret, ...(parentPin && combines ? {"X-Parent-Pin":parentPin} : {})}});
      if (!combines) setPreviews(before=>({...before,[mode]:{...preview,status:data.status,saved:data,retry_available:false}}));
      else if (data.status === 'failed') setError('这次没有生成练法。可以重新评价，已经收到的观察会直接复用。');
      setRefresh(n=>n+1);
    } catch (e) {setError(describeRequestError(e));setPreviews({});setPlayed([]);setRefresh(n=>n+1);}
    finally {window.clearInterval(poll);submitting.current=false;setBusy(false);setPair(false);onHistoryChange?.();}
  };
  const saveFrames = async () => {
    if (!imageDraft || !preview || imageDraft.length < 2) return;
    setBusy(true);setError("");setApproved(false);setSecret("");
    try {
      await apiClient.put(`${endpoint}/frames`, {revision,range:preview.range,indexes:imageDraft});
      setPreviews(before=>({...before,still_images:undefined}));setImageDraft(null);setRefresh(n=>n+1);
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy(false);}
  };
  return <section id="coach-review" aria-label="AI 评价" style={{borderBlock:"1px solid var(--app-border, #cbd5e1)",paddingBlock:12}}>
    <button className="app-button" disabled={busy} onClick={()=>{setOpened(!opened);setApproved(false);setSecret("");setPlayed([]);setPreviews({});setError("");setEditingCheck(null);setRetry(false);setRefreshEvidence(false);}}>
      {opened ? "关闭评价" : "AI 评价：预览或查看"}
    </button>
    {opened && <>
      {!!observations.length && <section ref={onNotes} aria-label="下次看什么" style={{marginBlock:12}}>
        <h3>下次看什么</h3>
        {[...observations].sort((a,b)=>Number(checkedObservation(b.check))-Number(checkedObservation(a.check))).map(({path,report,item,i,check})=><div key={`${path}-${i}`} style={{marginBlock:10}}>
          <p><strong>{modeLabels[path]}</strong></p>
          <ReviewCheck check={check}/>
          {checkedObservation(check) && check?.next_focus && <p><strong>人工建议：</strong>{check.next_focus}</p>}
          {renderLinks(report,item,check)}
        </div>)}
      </section>}
      <label>送审素材 <select className="app-select" value={mode} disabled={busy} onChange={e=>{
        setError("");setApproved(false);setPlayed([]);setSecret("");setRetry(false);setMode(e.target.value as Mode);
      }}>{modes.map(path=><option key={path} value={path}>{modeLabels[path]}</option>)}</select></label>
      {(error || previewErrors[mode]) && <p role="alert">{error || previewErrors[mode]}</p>}
      {readOnly && <p>历史修订 · 保留当时的素材和评价</p>}
      {!readOnly && mode !== "technical" && !(previews.still_images?.saved || previews.video?.saved) && <button className="app-button" disabled={busy} onClick={()=>onCrop(activeCheckpoint?.index)}>{hasCrop ? "重圈送审画面" : "圈定送审画面"}</button>}
      {!preview && !error && !previewErrors[mode] && <p role="status">正在读取本地预览…</p>}
      {preview && <>
        <p>{preview.saved?.provider ?? preview.recipient} · {preview.saved?.model ?? preview.model} · {modeLabels[mode]} · {videos.length ? `${videos.length} 段静音短片` : `${preview.pictures.length} 张送审图`}</p>
        <p>动作范围：第 {preview.range[0]+1}–{preview.range[1]+1} 帧。旁人仍可能可见。</p>
        {!!preview.coverage?.length && <section aria-label="动作分段与缺口">
          <strong>分段看原片</strong>
          <p>看得清的片段分开分析。中间认不出是谁的时刻留空。</p>
          <ul>{preview.coverage.map(part=><li key={part.segment}>
            <button type="button" className="app-button" onClick={()=>onEvidence(null,part.time)}>
              原片 {part.time.toFixed(3)}–{part.end.toFixed(3)} 秒</button>{" "}
            {part.status === "target_unconfirmed" ? "未确认滑手" : part.video_missing ?? part.picture_missing ??
              (part.pictures ? (part.pictures.join("、") || "没有可用的送审原画") : "已确认滑手")}
          </li>)}</ul>
        </section>}
        {mode === "still_images" && <>
          {preview.saved && <p>已送审的原帧 · 保留当时图片</p>}
          {!readOnly && !refreshEvidence && preview.saved?.status === "saved" && <button type="button" className="app-button" disabled={busy} onClick={()=>{
            setApproved(false);setSecret("");setRetry(false);setError("");setImageDraft(null);setEditingCheck(null);
            setPreviews(before=>({...before,still_images:undefined}));setRefreshEvidence(true);
          }}>用新增依据重评</button>}
          {refreshEvidence && <>
            <p role="status">{preview.saved?.status === "saved" ? "这批依据已有回答，可在历史中回看。" : "新增依据预览 · 确认后才会发送。"}</p>
            <button type="button" className="app-button" disabled={busy} onClick={()=>{
              setApproved(false);setSecret("");setRetry(false);setError("");setEditingCheck(null);
              setPreviews(before=>({...before,still_images:undefined}));setRefreshEvidence(false);
            }}>返回原评价</button>
          </>}
          {!readOnly && !refreshEvidence && hasCrop && (!preview.saved || Object.values(preview.checks).some(check=>check.status === "partial" || check.status === "disputed")) && <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",marginBlock:8}}>
            {imageDraft === null ? <button className="app-button" disabled={busy} onClick={()=>{setImageDraft([]);setApproved(false);}}>手选 2–3 张送审原帧</button> : <>
              <button className="app-button" aria-pressed={imageDraft.includes(currentFrame.index)} disabled={busy || currentFrame.time === null ||
                currentFrame.index < preview.range[0] || currentFrame.index > preview.range[1] || (imageDraft.length === 3 && !imageDraft.includes(currentFrame.index))}
                onClick={()=>setImageDraft(imageDraft.includes(currentFrame.index) ? imageDraft.filter(i=>i!==currentFrame.index) : [...imageDraft,currentFrame.index].sort((a,b)=>a-b))}>
                {imageDraft.includes(currentFrame.index) ? "移除" : "加入"} F{currentFrame.index+1}
              </button>
              <span>{imageDraft.length ? imageDraft.map(i=>`F${i+1}`).join("、") : "尚未选图"}</span>
              <button className="app-button" disabled={busy || imageDraft.length < 2} onClick={()=>void saveFrames()}>保存选图并预览</button>
              <button className="app-button" disabled={busy} onClick={()=>setImageDraft(null)}>取消手选</button>
            </>}
          </div>}
          {preview.image_selection === "manual" && <p>人工挑选 · 按原片时间排列</p>}
        </>}
        {videos.map(video=><figure key={video.url} style={{margin:0,width:"min(100%, 480px)"}}>
            <video ref={segmented ? undefined : outbound} data-testid="coach-outbound-video" aria-label="实际待发送短片" src={video.url} controls playsInline
              preload="metadata" onEnded={()=>setPlayed(ids=>[...new Set([...ids,video.url])])}
              onError={()=>{setPlayed(ids=>ids.filter(id=>id!==video.url));setApproved(false);}}
              style={{display:"block",width:"100%",maxHeight:420,background:"black"}} />
            <figcaption>原片 {video.time.toFixed(3)}–{video.end.toFixed(3)} 秒 · {video.rate === .5 ? "半速原帧" : "原速"} · 无音轨 · 预览即送审素材</figcaption>
            {segmented && <button type="button" className="app-button" onClick={()=>onEvidence(null,video.time)}>回到这段原片</button>}
          </figure>)}
        {preview.video && !segmented && <>
          {preview.video.targets && <details><summary>{preview.video.targets.length} 处同帧目标定位</summary>
            <ul>{preview.video.targets.map(({evidence_id, clip_time, target})=><li key={evidence_id}>
              {evidence_id} · 片内 {clip_time.toFixed(3)} 秒 · {targetMethod(target)} · {target.box.join("、")}
            </li>)}</ul>
          </details>}
          <section aria-label="送审画面核对" style={{display:"grid",gap:8,marginBlock:8}}>
            <strong>核对全身和脚下冰面</strong>
            <div style={{display:"flex",flexWrap:"wrap",gap:6}}>{checkpoints.map(frame=><button key={frame.index} className="app-button"
              aria-pressed={frame.index===checkpoint} disabled={busy} onClick={()=>{
                setCheckpoint(frame.index);
                const video = outbound.current;
                if (video) {
                  video.pause();
                  const clipTime = Math.max(0, (frame.time - preview.video!.time)/(preview.video!.rate ?? 1));
                  // Seek just inside the frame so MP4 clock rounding cannot land on the previous frame.
                  video.currentTime = clipTime === 0 ? 0 : clipTime + 0.0001;
                }
              }}>{frame.time.toFixed(3)} 秒{frame.bound ? "" : " · 待目视"}</button>)}</div>
            {activeCheckpoint && <figure style={{margin:0,width:"min(100%, 360px)"}}>
              <svg aria-label="原帧与实际送审边界" viewBox={`0 0 ${activeCheckpoint.width} ${activeCheckpoint.height}`} style={{display:"block",width:"100%"}}>
                <image href={activeCheckpoint.image} width={activeCheckpoint.width} height={activeCheckpoint.height}/>
                <rect x={preview.video.crop[0]} y={preview.video.crop[1]} width={preview.video.crop[2]-preview.video.crop[0]}
                  height={preview.video.crop[3]-preview.video.crop[1]} fill="none" stroke="#16a34a" strokeWidth={3} vectorEffect="non-scaling-stroke"/>
              </svg>
              <figcaption>原帧 {activeCheckpoint.time.toFixed(3)} 秒 · 绿框外不发送</figcaption>
            </figure>}
          </section>
        </>}
        {mode === "still_images" && !readOnly && sequenceImage && !refreshEvidence && !sendSequence &&
          !preview.pictures.some(p=>"moments" in p) && <button type="button" className="app-button" disabled={busy} onClick={()=>{
            setApproved(false);setSecret("");setPreviews(before=>({...before,still_images:undefined}));setIncludeSequence(true);
          }}>带分解图预览新评价</button>}
        <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>{preview.pictures.map((image,i)=>"moments" in image
          ? <SequencePicture key={image.sha} picture={image} onSeek={onEvidence}/>
          : <figure key={image.sha} style={{margin:0,maxWidth:"100%"}}>
          {!image.url ? <p>未能核实当时的送审图</p> : image.target && image.image_size ? <svg role="img" aria-label={`图 ${i+1} 的同帧目标位置`}
            viewBox={`0 0 ${image.image_size.join(" ")}`} width={140} height={140} style={{display:"block",maxWidth:"100%"}}>
            <image href={image.url} width={image.image_size[0]} height={image.image_size[1]}/>
            <rect x={image.target.box[0]} y={image.target.box[1]} width={image.target.box[2]-image.target.box[0]}
              height={image.target.box[3]-image.target.box[1]} fill="none" stroke="#16a34a" strokeWidth={2} vectorEffect="non-scaling-stroke"/>
          </svg> : <img src={image.url} alt={`待核对图片 ${i+1}`} style={{display:"block",width:140,maxWidth:"100%",height:140,objectFit:"contain"}} />}
          <figcaption><button className="app-button" onClick={()=>onEvidence(image.index, image.time ?? undefined)}>{image.evidence_id ?? `图 ${i+1}`} · 回看原帧 {image.index+1}{image.time == null ? "" : ` · ${image.time.toFixed(3)} 秒`}</button>
            {image.target ? <div><small>{targetMethod(image.target)} · 绿框仅用于本页核对</small></div>
              : image.target_status === "crop_only" && <div><small>只有裁区，未确认同帧人物框</small></div>}
            {mode === "still_images" && <div><small>片内 {image.clip_time?.toFixed(3)} 秒</small><details><summary>帧时间与裁剪</summary><small>PTS {image.pts} × {image.time_base} · 裁剪 {image.crop?.join("、")}</small></details></div>}
              {image.points && <details><summary>同帧关节 · {image.points.values.length} 个</summary><p>{image.points.source}。{image.points.columns}</p>{image.points.values.map((v,i)=><div key={i}>{v.join(' · ')}</div>)}</details>}
              {image.same_frame && <details><summary>同帧依据 · {image.same_frame.side === "left" ? "左" : "右"}肩髋 {image.same_frame.value}°</summary>
              <p>{image.same_frame.definition}。{image.same_frame.coordinates}。</p>
              <ul>{image.same_frame.joints.map(j=><li key={j.id}>关节 {j.id} · ({j.x}, {j.y}) px · 可见度 {j.visibility}</li>)}</ul>
            </details>}</figcaption>
        </figure>)}</div>
        {technical?.technical && <section aria-label="本地测量报告">
          <h4>本地测量 · {technical.technical.frames.length} 条 / {technical.pictures.length} 张代表图</h4>
          <p>{technical.saved?.review ? "已有该技术包的外部解释" : "外部未评"}。人工仅确认单帧，不验证连续身份。</p>
          <ul>{technical.technical.frames.map(f=><li key={f.measurement_id}>
            <p>看到了什么：{f.measurement.side === "left" ? "左" : "右"}肩髋线相对画面竖直 {f.measurement.value}°。</p>
            <button className="app-button" onClick={()=>onEvidence(f.index, f.time)}>
              回看依据 {f.evidence_id} · 原片 {f.time.toFixed(3)} 秒
            </button>
            <small> · {f.image === null ? gaps[f.image_reason ?? "picture_limit"] : `代表图 ${f.image}`}</small>
          </li>)}</ul>
          <p>不能判断：三维角度、用刃、准确起落冰时刻、腾空时间、周数、跳种。</p>
          <p>下次怎么拍：固定机位，保留全身和脚下冰面；脚部交叉或模糊时，从另一个方向补拍。</p>
          <details><summary>逐帧缺项及将发送的技术数据</summary>
            <p>{technical.technical.gaps.map(g=>`${g.evidence_id}：${gaps[g.reason] ?? g.reason}`).join("；") || "无逐帧缺项"}</p>
            <pre style={{overflowWrap:"anywhere",whiteSpace:"pre-wrap"}}>{JSON.stringify(technical.technical,null,2)}</pre>
          </details>
        </section>}
        {preview.day ? <p>今日外评（北京时间）：{preview.remaining_calls === null ? `已用 ${preview.used_calls} 次，不限次数` : `已用 ${preview.used_calls}/${preview.used_calls+preview.remaining_calls} 次，剩余 ${preview.remaining_calls} 次`}。失败也计入。</p>
          : preview.accounting === "opencode_go_formal" || preview.request_fen !== null ? <p>{preview.accounting === "opencode_go_formal" ? "正式课次台账" : "外评台账"}已用 {preview.used_calls} 次；失败也计入。</p> : null}
        {preview.request_fen !== null ? <p>本次预留上限 ¥{(preview.request_fen/100).toFixed(2)}；累计已预留 ¥{((preview.reserved_fen ?? 0)/100).toFixed(2)}；批准总额 ¥{((preview.budget_fen ?? 0)/100).toFixed(2)}。</p>
          : preview.accounting ? <p>使用 OpenCode Go 订阅次数；此处不显示人民币金额。</p> : null}
        {mode === "video" && !readOnly && preview.video && (slowVideo || preview.status === "saved" || preview.status === "failed") &&
          <button className="app-button" disabled={busy} onClick={()=>{
            setPreviews(p=>({...p,video:undefined}));setPlayed([]);setApproved(false);setSlowVideo(!slowVideo);
          }}>{slowVideo ? "回到原速视频" : "准备半速视频复评"}</button>}
        {!!preview.history?.length && <details><summary>发送记录（{preview.history.length} 次）</summary>
          <ol>{preview.history.map(item=><li key={item.fingerprint}>{item.status === "saved" ? "报告已保存" : item.status === "claimed" ? "已登记，结果未明"
            : `失败：${failureReasons[item.diagnostic?.reason ?? ""] ?? "未取得可用报告"}${item.diagnostic?.http_status ? `（HTTP ${item.diagnostic.http_status}）` : ""}`}</li>)}</ol>
        </details>}
        {preview.status === "ready" && preview.accounting === "opencode_go_formal" && <p>正式课次已有指定材料的发送授权。</p>}
        {labels[preview.status] && <p role="status">{labels[preview.status]}</p>}
        {preview.retry_available && <button className="app-button" aria-pressed={retry} disabled={busy} onClick={()=>{setRetry(!retry);setApproved(false);setSecret("");}}>{retry ? "取消重试" : "再试一次"}</button>}
        {!readOnly && ((preview.status === "ready" && preview.accounting !== "opencode_go_formal") || (retry && preview.retry_available) ||
          ((companion || imageLesson) && ['saved','failed'].includes(preview.status))) && <div style={{display:"grid",gap:8,justifyItems:"start"}}>
          {companion && <><label><input type="checkbox" disabled={busy} checked={pair} onChange={e=>{setPair(e.target.checked);setApproved(false);}}/>视频与图片独立观察，再综合为一条练法</label>
            {pair && <p>{preview.recipient} · {preview.model} 看静音短片，{companion.model} 看原画及随图数据。
              综合评价会读取下方关键原画、观察、时间和关节数据。已成功的观察直接复用，
              如有关键画面遗漏或练法依据不足，会用同一批已确认的图片复看一次。最多使用 {2 + Number(preview.status === 'ready' || preview.retry_available) +
                Number(companion.status === 'ready' || companion.retry_available)} 次订阅次数。</p>}
            {pair && companion.pictures.map((p,i)=><figure key={p.sha} style={{margin:0,overflowWrap:'anywhere'}}><img src={p.url ?? undefined} alt={`待发图 ${i+1}`} style={{maxWidth:'100%'}}/>{'same_frame' in p && p.same_frame && <figcaption>{JSON.stringify(p.same_frame)}</figcaption>}{'points' in p && p.points && <details><summary>{p.evidence_id} · {p.points.values.length} 个估计点</summary>{p.points.columns}：{JSON.stringify(p.points.values)}</details>}</figure>)}</>}
          {imageLesson && <><label><input type="checkbox" disabled={busy} checked={pair} onChange={e=>{setPair(e.target.checked);setApproved(false);}}/>只用已确认的原画生成练法</label>
            {pair && <p>本次只发送上方顺序图和随图数据。如需复看，会再用同一批图片一次。最多使用 {preview.saved?.status === 'saved' ? 2 : 3} 次订阅次数。</p>}</>}
          <label><input type="checkbox" disabled={busy || needsPlayback} checked={approved} onChange={e=>setApproved(e.target.checked)}/>{pair && companion ? '我已核对短片、图片和随图数据，同意上述接收方、用途和订阅用量。' : mode === "video"
            ? " 我已核对实际短片：滑手全身和脚下冰面在画内。我有权发送所有可见画面给上列接收方，并同意费用。"
            : mode === "technical" || preview.pictures.some(p=>"same_frame" in p) ? " 我核对了每张图、技术数据和缺项，有权发送给上列接收方，并同意费用。"
              : " 我核对了每张图的目标；我有权发送这些画面给上列接收方，并同意费用。"}</label>
          <label>家长外发口令 <input type="password" autoComplete="off" value={secret} disabled={busy} onChange={e=>setSecret(e.target.value)} /></label>
          {pair && !parentPin ? <button className="app-button" onClick={()=>void enterParentMode()}>验证家长 PIN</button> :
            <button className="app-button" disabled={!approved || !secret || busy || needsPlayback ||
              (preview.status !== 'ready' && !pair && !retry)} onClick={()=>void send()}>{busy ? "正在评价…" : retry ? "确认并重试评价" :
                pair && preview.status !== 'ready' ? "确认并重新评价" : "确认并发送评价"}</button>}
        </div>}
        {preview.status === "claimed" && <button className="app-button" onClick={()=>setRefresh(n=>n+1)}>读取已保存结果</button>}
        {modes.map(path=>{
          const report = previews[path];
          if (!report?.saved?.review) return null;
          const receipt = report.saved;
          const review = report.saved.review;
          return <div key={path}>
          <h3>模型回答 · {modeLabels[path]}</h3>
          <p>{receipt.model} · 三路独立核对。</p>
          {review.result_status === "invalid_reference" ? <p>模型定位或依据无效，没有可核对的结论。</p>
            : review.observability === "unobservable" ? <p>模型主动拒判，未给出可核对的观察。</p>
              : !!((review.invalid_references ?? 0)+(review.invalid_items ?? 0)) && <p>已排除 {(review.invalid_references ?? 0)+(review.invalid_items ?? 0)} 条格式或引用不符的内容；其余仍可回看。</p>}
          {path === 'video' && <p>视频原答，秒数待核对。请以对应原帧为准。</p>}
          <ul>{review.observations.map((item,i)=>{
            const check = report.checks[i];
            const draft = editingCheck?.path === path && editingCheck.index === i ? editingCheck.draft : null;
            const measurement = (receipt.technical ?? report.technical)?.frames.find(f=>f.measurement_id === item.measurement_id);
            return <li key={i}>
            {measurement ? <>
            <p>本地测值：{measurement.measurement.side === "left" ? "左" : "右"}肩髋线相对画面竖直 {measurement.measurement.value}°（{measurement.measurement_id}）。</p>
              <p>模型解释（不是测量）：{item.interpretation}</p>
            </> : <>
              {item.opening && <p>模型看到的起点：{item.opening}</p>}
              {item.closing && <p>模型看到的终点：{item.closing}</p>}
              <p>模型观察：{item.observation}</p>
            </>}
            <ReviewCheck check={check}/>
            {check?.next_focus && <p><strong>{checkedObservation(check) ? "人工建议：" : "旧人工备注："}</strong>{check.next_focus}</p>}
            <details><summary>查看模型原建议（未核对练习效果）</summary><p>{item.suggestion}</p></details>
            {renderLinks(report,item,check)}
            {draft ? <form style={{display:"grid",gap:8,maxWidth:"min(100%, 480px)"}} onSubmit={async e=>{
              e.preventDefault();setBusy(true);setError("");
              try {
                const {demonstration, ...fields} = draft;
                const {data:checks} = await apiClient.put<Preview["checks"]>(`${endpoint}/check`,{receipt:receipt.fingerprint,revision,mode:path,index:i,...fields,demonstration_index:demonstration?.index});
                setPreviews(before=>({...before,[path]:{...report,checks}}));setEditingCheck(null);onHistoryChange?.();
              } catch (error) {setError(describeRequestError(error));}
              finally {setBusy(false);}
            }}>
              <label>核对结果 <select value={draft.status} onChange={e=>setEditingCheck({path,index:i,draft:{...draft,status:e.target.value as Check["status"]}})}>
                <option value="unchecked">待核对</option><option value="matches">画面相符</option><option value="partial">部分相符</option><option value="disputed">画面有出入</option>
              </select></label>
              <label>{draft.status === "partial" ? "与画面相符" : "核对备注"} <textarea value={draft.note} maxLength={500} onChange={e=>setEditingCheck({path,index:i,draft:{...draft,note:e.target.value}})}/></label>
              {draft.status === "partial" && <label>画面无法确认 <textarea value={draft.unconfirmed ?? ""} maxLength={500} onChange={e=>setEditingCheck({path,index:i,draft:{...draft,unconfirmed:e.target.value}})}/></label>}
              {(draft.status === "matches" || draft.status === "partial") && <label>人工建议 <textarea value={draft.next_focus ?? ""} maxLength={240} onChange={e=>setEditingCheck({path,index:i,draft:{...draft,next_focus:e.target.value}})}/></label>}
              {(draft.status === "matches" || draft.status === "partial") && <div>
                <button className="app-button" type="button" disabled={currentFrame.time === null || currentFrame.index < report.range[0] || currentFrame.index > report.range[1]}
                  onClick={()=>setEditingCheck({path,index:i,draft:{...draft,demonstration:currentFrame.time === null ? undefined : {index:currentFrame.index,time:currentFrame.time}}})}>用当前原帧作示范</button>
                {draft.demonstration && <><span> · F{draft.demonstration.index+1} · {draft.demonstration.time.toFixed(3)} 秒 </span><button className="app-button" type="button"
                  onClick={()=>setEditingCheck({path,index:i,draft:{...draft,demonstration:undefined}})}>移除示范</button></>}
              </div>}
              <div><button className="app-button" disabled={busy || (draft.status === "partial" && (!draft.note.trim() || !draft.unconfirmed?.trim()))} type="submit">保存核对</button>{" "}<button className="app-button" disabled={busy} type="button" onClick={()=>setEditingCheck(null)}>取消</button></div>
            </form> : <button className="app-button" disabled={busy} onClick={()=>setEditingCheck({path,index:i,draft:check?.status === "matches" && check.unconfirmed === undefined ? {...check,status:"unchecked"} : check ?? {status:"unchecked",note:""}})}>核对这条</button>}
          </li>;})}</ul>
          <p>模型说明：{review.limitations}</p>
          {review.raw_reply && <details><summary>模型原话</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{review.raw_reply}</pre></details>}
          <p>不代表连续身份、起落冰时刻、用刃、跳种或周数。阶段和备注仍是人工记录。</p>
        </div>;})}
      </>}
    </>}
  </section>;
}
