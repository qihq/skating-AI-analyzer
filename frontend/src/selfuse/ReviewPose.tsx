import {useEffect, useRef, useState, type PointerEvent, type RefObject} from "react";
import {apiClient, type MediaManifest} from "../api/client";
import type {IceMediaPlayerHandle} from "../media/IceMediaPlayer";
import {describeRequestError, hasSourceTime} from "./selfuseCopy";

type Frame = {id: string; observation_index: number; output_space: string; source_pts: number; source_time_base: string;
  playback_time: number | null; seek_time: number | null; requested_playback_time?: number};
type Box = [number, number, number, number];
type Joint = {id: number; x: number; y: number};
type SavedResult = {
  id: string; candidate_index: number; origin: string; status: string;
  evidence: {box_sha256?: string};
  result: null | {reason: string; landmarks: Joint[]; connections: [number, number][];
    call_receipt: {model: {backend_kind: string; model_version: string}; forward_calls: number | null}};
};
type FrameDetail = {binding_sha256: string; evidence: {width: number; height: number; candidates: number[][]; origin?: string};
  approved_candidates: number[]; results: SavedResult[]; manual_box: Box | null; box_sha256: string | null;
  stage: string; note: string; manual_generation_enabled: boolean};

const stages = {unmarked: "未标", preparation: "准备", takeoff: "起跳", airborne: "腾空", landing: "落冰", other: "其他"};
const reasons: Record<string, string> = {no_valid_single_pose: "未返回有效的单人姿态。",
  visible_body_evidence_insufficient: "可见的身体关键点不足。", landmarks_outside_bound_crop: "关键点超出选框。"};

const origin: Record<string, string> = {
  historical_native: "历史真实诊断", historical_jpeg: "历史 JPEG 诊断", candidate_run: "本次单帧诊断",
};
const states: Record<string, string> = {
  claimed: "已领取生成许可，尚无结果；未自动重试。", failed: "本次生成失败，原图仍可查看。",
  insufficient: "关键点证据不足，未保存可画骨架。", attribution_unresolved: "骨架归属待核对：裁剪内有竞争候选。",
  review_required: "骨架归属待核对。",
};

export function ReviewPose({id, player, playable, manifest}: {id: string; player: RefObject<IceMediaPlayerHandle | null>; playable: boolean; manifest?: MediaManifest | null}) {
  const base = `/analysis/${encodeURIComponent(id)}/review-pose`;
  const [frames, setFrames] = useState<Frame[] | null>(null);
  const [frameId, setFrameId] = useState("");
  const [error, setError] = useState("");
  const [captureStatus, setCaptureStatus] = useState("");
  const [captureError, setCaptureError] = useState("");
  const [capturing, setCapturing] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void apiClient.get<Frame[]>(base, {signal: controller.signal}).then(({data}) => {
      setFrames(data); setFrameId(data[0]?.id ?? "");
    }).catch(e => {if (!controller.signal.aborted) setError(describeRequestError(e));});
    return () => controller.abort();
  }, [base]);
  const active = frames?.find(f => f.id === frameId);
  async function capture() {
    const video = player.current?.video();
    if (!video || !video.videoWidth || !video.videoHeight || video.readyState < 2 || video.seeking) {
      setCaptureError("当前画面未就绪，请等定位完成后再保存。"); return;
    }
    if (!hasSourceTime(video, manifest)) {
      setCaptureError("当前播放源未验证原帧时间映射。"); return;
    }
    player.current?.pause();
    const requested = video.currentTime;
    setCapturing(true); setCaptureError(""); setCaptureStatus("");
    try {
      const {data} = await apiClient.post<Frame>(base, {playback_time: requested}, {timeout: 45000});
      setFrames(old => [...(old ?? []).filter(f => f.id !== data.id), data]
        .sort((a,b) => (a.playback_time ?? -1) - (b.playback_time ?? -1)));
      setFrameId(data.id);
      setCaptureStatus(`已保存 ${data.playback_time?.toFixed(3)} 秒 · 播放位置 ${requested.toFixed(3)} 秒`);
    } catch (e) {setCaptureError(describeRequestError(e));}
    finally {setCapturing(false);}
  }
  return <section className="app-card" style={{padding: 20}} aria-labelledby="review-pose-heading">
    <h2 id="review-pose-heading" style={{fontSize: 18, fontWeight: 700, marginTop: 0}}>关键帧复盘</h2>
    <button type="button" className="app-pill" disabled={!playable || !frames || capturing} onClick={() => void capture()}>
      {capturing ? "正在保存原帧…" : "保存这一帧"}</button>
    {captureError && <p role="alert">保存原帧失败：{captureError}</p>}
    {captureStatus && <p role="status">{captureStatus}</p>}
    {error ? <p role="alert">读取单帧失败：{error}</p> : !frames ? <p role="status">正在读取已绑定帧…</p>
      : frames.length === 0 ? <p>尚无已保存的关键帧。</p> : <>
        <label style={{marginLeft: 12}}>观察帧 <select className="app-select" value={frameId} disabled={capturing}
          onChange={e => {setFrameId(e.target.value); setCaptureStatus("");}}>
          {frames.map(f => <option key={f.id} value={f.id}>
            {f.playback_time != null ? `${f.playback_time.toFixed(3)} 秒 · 原帧 · PTS ${f.source_pts}` :
              `观察 ${f.observation_index} · ${f.output_space === "native_frame_pixels" ? "原分辨率" : "旧 JPEG"} · PTS ${f.source_pts}`}
          </option>)}
        </select></label>
        {active?.seek_time != null && <button type="button" className="app-pill" disabled={!playable} onClick={() => {
          const video = player.current?.video();
          if (!video?.videoWidth || !video.videoHeight || video.error || !hasSourceTime(video, manifest)) {
            setCaptureError("当前没有可核对时间的播放画面。"); return;
          }
          setCaptureError("");
          player.current?.pause(); player.current?.seek(active.seek_time!);
        }}>跳回该时刻</button>}
        {active?.playback_time != null && active.seek_time == null && <p>播放时间未能验证，仅查看保存原帧。</p>}
        <BoundFrame key={frameId} url={`${base}/${frameId}`}/>
      </>}
  </section>;
}

function BoundFrame({url}: {url: string}) {
  const [detail, setDetail] = useState<FrameDetail | null>(null);
  const [selected, setSelected] = useState(0);
  const [resultId, setResultId] = useState("");
  const [overlay, setOverlay] = useState(true);
  const [imageFailed, setImageFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [stage, setStage] = useState("unmarked");
  const [annotationStatus, setAnnotationStatus] = useState("");
  const [draft, setDraft] = useState<Box | null>(null);
  const dragStart = useRef<[number, number] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void apiClient.get<FrameDetail>(url, {signal: controller.signal}).then(({data}) => {
      setDetail(data); setSelected(data.results[0]?.candidate_index ?? 0);
      setNote(data.note); setStage(data.stage);
    }).catch(e => {if (!controller.signal.aborted) setError(describeRequestError(e));});
    return () => controller.abort();
  }, [url]);
  if (!detail) return error ? <p role="alert">读取绑定失败：{error}</p> : <p role="status">正在读取原图绑定…</p>;
  const {width, height, candidates} = detail.evidence;
  const manual = detail.evidence.origin === "manual_keyframe";
  const manualBox = draft ?? detail.manual_box;
  const saved = detail.results.filter(row => row.candidate_index === selected &&
    (!manual || (!draft && row.evidence.box_sha256 === detail.box_sha256)));
  const current = saved.find(row => row.id === resultId) ?? saved[0];
  const points = new Map(current?.result?.landmarks.map(p => [p.id, p]));
  const canGenerate = manual ? detail.manual_generation_enabled && detail.manual_box && !draft && !detail.results.length :
    detail.approved_candidates.includes(selected);
  function dragBox(e: PointerEvent<SVGSVGElement>) {
    const bounds = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(width, Math.round((e.clientX - bounds.left) * width / bounds.width)));
    const y = Math.max(0, Math.min(height, Math.round((e.clientY - bounds.top) * height / bounds.height)));
    if (!dragStart.current) dragStart.current = [x,y];
    const [a,b] = dragStart.current;
    setDraft([Math.min(a,x), Math.min(b,y), Math.max(a,x), Math.max(b,y)]);
  }
  async function saveBox(binding: FrameDetail, box: Box) {
    setBusy(true); setError("");
    try {
      const {data} = await apiClient.put<{box: Box; box_sha256: string}>(`${url}/box`, {box});
      setDetail({...binding, manual_box: data.box, box_sha256: data.box_sha256}); setDraft(null);
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy(false);}
  }
  async function saveAnnotation() {
    setBusy(true); setAnnotationStatus(""); setError("");
    try {
      await apiClient.put(`${url}/annotation`, {stage, note});
      setAnnotationStatus("该帧阶段与备注已保存。");
    } catch (e) {setError(describeRequestError(e));}
    finally {setBusy(false);}
  }
  async function generate(binding: FrameDetail) {
    setBusy(true); setError("");
    try {
      const {data} = await apiClient.post<SavedResult>(`${url}/generate`, {
        candidate_index: selected, binding_sha256: binding.binding_sha256, box_sha256: binding.box_sha256,
      }, {timeout: 120000});
      setDetail({...binding, results: [data, ...binding.results.filter(row => row.id !== data.id)],
        approved_candidates: binding.approved_candidates.filter(i => i !== selected)});
      setResultId(data.id); setOverlay(true);
    } catch (e) {setError(`未收到生成结果；请重新打开记录读取首次回执。${describeRequestError(e)}`);}
    finally {setBusy(false);}
  }
  return <div style={{display: "grid", gap: 10, marginTop: 10}}>
    <div style={{display: "flex", flexWrap: "wrap", gap: "8px 16px", alignItems: "center"}}>
      {!manual && <label>人物 <select className="app-select" disabled={busy} value={selected} onChange={e => {
        setSelected(Number(e.target.value)); setResultId(""); setError("");
      }}>
        {candidates.map((_, i) => <option key={i} value={i}>{`候选 ${i+1}（API${i}）`}</option>)}
      </select></label>}
      <button type="button" className="app-pill" aria-pressed={!overlay} onClick={() => setOverlay(false)}>原图</button>
      <button type="button" className="app-pill" aria-pressed={overlay} onClick={() => setOverlay(true)}>骨架叠图</button>
      {saved.length > 1 ? <label>结果 <select className="app-select" value={current.id} onChange={e => setResultId(e.target.value)}>
        {saved.map(row => <option value={row.id} key={row.id}>{origin[row.origin]} · {row.id.slice(0,8)}</option>)}
      </select></label> : null}
    </div>
    {imageFailed ? <p role="alert">无法读取与当前选择绑定的原图。</p> : <div style={{position: "relative",
      width: `min(100%, ${Math.round(640 * width / height)}px, ${width}px)`}}>
      <img data-testid="bound-frame-image" src={`/api${url}/image`} width={width} height={height}
        draggable={false} style={{display: "block", width: "100%", height: "auto"}} alt="所选观察帧原图" onError={() => setImageFailed(true)}/>
      {overlay && <svg role="img" aria-label="单帧候选框和骨架" viewBox={`0 0 ${width} ${height}`}
        onPointerDown={e => {if (manual && !busy && e.button === 0) {
          e.currentTarget.setPointerCapture(e.pointerId); dragBox(e);
        }}}
        onPointerMove={e => {if (dragStart.current) dragBox(e);}}
        onPointerUp={e => {if (dragStart.current) {dragBox(e); dragStart.current = null;}}}
        onPointerCancel={() => {dragStart.current = null; setDraft(null);}}
        style={{position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none",
          pointerEvents: manual ? "auto" : "none", cursor: manual && !busy ? "crosshair" : undefined}}>
        {manualBox && <rect data-testid="manual-frame-box" x={manualBox[0]} y={manualBox[1]}
          width={manualBox[2]-manualBox[0]} height={manualBox[3]-manualBox[1]} fill="none" stroke="#fde047"
          strokeWidth={2} vectorEffect="non-scaling-stroke"/>}
        {candidates.map(([x,y,r,b], i) => <g key={i} data-candidate-index={i}>
          <rect x={x} y={y} width={r-x} height={b-y} fill="none" stroke={i === selected ? "#fde047" : "#22d3ee"}
            strokeWidth={2} vectorEffect="non-scaling-stroke"/>
          <text x={i === selected ? r : x} y={i === selected ? Math.max(14,y-5) : Math.min(height-4,b+16)}
            textAnchor={i === selected ? "end" : "start"} fill={i === selected ? "#fde047" : "#22d3ee"}
            fontSize={Math.max(15,height/52)} paintOrder="stroke" stroke="#172033" strokeWidth={4}>
            {i+1} {i === selected ? "选中" : "竞争"}
          </text>
        </g>)}
        {current?.result?.connections.map(([a,b]) => {
          const p = points.get(a); const q = points.get(b);
          return p && q ? <line key={`${a}-${b}`} data-joints={`${a}-${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y}
            stroke="#fb923c" strokeWidth={2} vectorEffect="non-scaling-stroke"/> : null;
        })}
        {[...points.values()].map(p => <circle key={p.id} data-joint={p.id} cx={p.x} cy={p.y} r={Math.max(2,height/400)}
          fill="#fff" stroke="#9a3412"/>)}
      </svg>}
    </div>}
    <div style={{display: "flex", gap: 8}}>
      {draft && <button type="button" className="app-pill" disabled={busy || draft[2] <= draft[0] || draft[3] <= draft[1]}
        onClick={() => void saveBox(detail, draft)}>保存人物框</button>}
      {draft && <button type="button" className="app-pill" disabled={busy} onClick={() => setDraft(null)}>取消改框</button>}
      {canGenerate && <button type="button" className="app-pill" disabled={busy}
        onClick={() => void generate(detail)}>{busy ? "正在生成…" : "生成单帧骨架"}</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <p role="status" style={{margin: 0}}>{current ? `${origin[current.origin]} · ${states[current.status]}` :
      manual ? (manualBox ? "手动人物框" : "未框选人物") : "此人尚无保存结果。仅显示原图和候选框。"}</p>
    {current?.result && <p style={{margin: 0}}>{reasons[current.result.reason] ?? current.result.reason}</p>}
    {current?.result?.call_receipt.model.backend_kind === "stub" && <p>合成测试替身，非真人推理。</p>}
    {!current && !manual && !canGenerate && <p style={{margin: 0}}>未获准为该候选运行模型。</p>}
    {manual && !detail.manual_generation_enabled && !current && <p style={{margin: 0}}>本机单帧模型未启用或权重不可用。</p>}
    {manual && !current && detail.results.length > 0 && <p style={{margin: 0}}>本帧已有首次推理回执；当前框与推理框不同。</p>}
    {manual && <>
      <label>人工阶段 <select className="app-select" disabled={busy} value={stage} onChange={e => {
        setStage(e.target.value); setAnnotationStatus("");
      }}>{Object.entries(stages).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label style={{display: "grid", gap: 4}}>关键帧备注<textarea className="app-input" rows={2} maxLength={2000}
        disabled={busy} value={note} onChange={e => {setNote(e.target.value); setAnnotationStatus("");}}/></label>
      <div><button type="button" className="app-pill" disabled={busy} onClick={() => void saveAnnotation()}>保存该帧阶段和备注</button></div>
      {annotationStatus && <p role="status" style={{margin: 0}}>{annotationStatus}</p>}
    </>}
    <p style={{margin: 0, color: "#475569"}}>{width}×{height} · 人工选择 · 连续身份未验证，不进入时间轴、跳跃或评分。</p>
  </div>;
}
