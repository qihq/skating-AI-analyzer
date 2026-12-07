import {useEffect, useRef, useState} from "react";
import {fetchManualPose, fetchManualPoses, fetchSegmentSavedImage, generateManualPose, previewManualPose,
  type ManualPoseDiagnostic as Diagnostic, type ManualPoseDiagnosticSummary, type ManualPosePreview,
  type SegmentAnchorSelection} from "../api/client";

const statusLabel = {
  claimed: "已占用生成许可，尚无保存结果（可重新读取，不会重试推理）",
  failed: "生成失败，未自动重试",
  insufficient: "关键点证据不足",
  attribution_unresolved: "未确认归属：裁剪范围内有竞争候选",
  review_required: "骨架归属待人工复核",
};

function SavedFrame({detail, pin}: {detail: Diagnostic; pin: string}) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true; let objectUrl = "";
    void fetchSegmentSavedImage(detail.image_url, pin).then(blob => {
      if (active) {objectUrl = URL.createObjectURL(blob); setSrc(objectUrl);}
    }).catch(() => {if (active) setFailed(true);});
    return () => {active = false; if (objectUrl) URL.revokeObjectURL(objectUrl);};
  }, [detail.image_url, pin]);
  const {width, height} = detail.evidence.canvas;
  const points = new Map(detail.result?.landmarks.map(p => [p.id, p]));
  return src ? <svg role="img" aria-label="保存原图与单帧诊断" viewBox={`0 0 ${width} ${height}`}
    width={width} height={height} style={{display: "block", width: "100%", height: "auto", maxWidth: 720}}>
    <image href={src} width={width} height={height}/>
    {detail.evidence.receipt.candidates.map(([x,y,r,b], i) => <rect key={i} x={x} y={y} width={r-x} height={b-y}
      fill="none" stroke={i === detail.candidate_index ? "#fde047" : "#22d3ee"} strokeWidth={2}/>)}
    {detail.result?.connections.map(([a,b]) => {
      const p = points.get(a); const q = points.get(b);
      return p && q ? <line key={`${a}-${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#fb923c" strokeWidth={2}/> : null;
    })}
    {[...points.values()].map(p => <circle key={p.id} cx={p.x} cy={p.y} r={2} fill="#fff" stroke="#9a3412"/>)}
  </svg> : <p role="status">{failed ? "诊断原图读取失败" : "正在读取诊断原图"}</p>;
}

function Generate({id, pin, selection, onGenerated}: {id: string; pin: string; selection: SegmentAnchorSelection;
  onGenerated: (d: Diagnostic) => void}) {
  const [preview, setPreview] = useState<ManualPosePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [generated, setGenerated] = useState(false);
  const pending = useRef(false);
  const active = useRef(false);
  useEffect(() => {active.current = true; return () => {active.current = false;};}, []);
  async function perform(make: boolean) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setMessage("");
    try {
      if (make && preview?.run_key) {
        const detail = await generateManualPose(id, selection, preview, pin);
        if (active.current) {setGenerated(true); onGenerated(detail);}
      } else {
        setPreview(null);
        const p = await previewManualPose(id, selection, pin);
        if (active.current) setPreview(p);
      }
    } catch {
      if (active.current) setMessage(make ? "未收到生成结果，请先重新读取保存记录。" : "预览失败：检查所选证据或当前版本。");
    } finally {pending.current = false; if (active.current) setBusy(false);}
  }
  return <>
    <button type="button" disabled={busy} onClick={() => void perform(false)}>预览单帧诊断</button>
    {preview ? <div>
      {preview.overlapping_candidate_indexes.length ? <p>裁剪范围内有竞争候选，骨架归属待复核。</p> : null}
      {preview.run_key ? <button type="button" disabled={busy || generated} onClick={() => void perform(true)}>
        {preview.model?.backend_kind === "stub" ? "生成测试单帧骨架" : "生成单帧骨架"}
      </button> : <p role="status">未批准运行姿态模型。</p>}
    </div> : null}
    {message ? <p role="status">{message}</p> : null}
  </>;
}

export function ManualPoseDiagnostics({id, pin, selection}: {id: string; pin: string; selection: SegmentAnchorSelection | null}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ManualPoseDiagnosticSummary[]>([]);
  const [detail, setDetail] = useState<Diagnostic | null>(null);
  const [message, setMessage] = useState("");
  const sequence = useRef(0);
  async function load(diagnosticId?: string) {
    const version = ++sequence.current;
    setMessage("");
    try {
      const list = await fetchManualPoses(id, pin);
      if (version !== sequence.current) return;
      setRows(list);
      if (!diagnosticId) return;
      const saved = await fetchManualPose(id, diagnosticId, pin);
      if (version === sequence.current) setDetail(saved);
    } catch {if (version === sequence.current) setMessage("保存诊断读取失败。");}
  }
  useEffect(() => () => {sequence.current++;}, []);
  return <section aria-label="手选单帧骨架诊断">
    <h3>手选单帧骨架诊断</h3>
    <p>人工选择 / 连续身份未验证</p>
    {selection ? <Generate key={`${selection.binding_digest}:${selection.receipt_digest}:${selection.candidate_index}:${selection.expected_revision}`}
      id={id} pin={pin} selection={selection} onGenerated={saved => {
        setOpen(true); setDetail(saved); void load(saved.id);
      }}/> : null}
    <button type="button" onClick={() => {setOpen(true); void load(detail?.id);}}>{open ? "重新读取保存诊断" : "查看保存诊断"}</button>
    {open ? <ul>{rows.map(row => <li key={row.id}><button type="button" onClick={() => {setDetail(null); void load(row.id);}}>
      观测 {row.observation_index} · 候选 {row.candidate_index + 1} · {statusLabel[row.status]}{row.superseded ? " · 历史" : ""}
    </button></li>)}</ul> : null}
    {message ? <p role="status">{message}</p> : null}
    {detail ? <div>
      <p role="status">{statusLabel[detail.status]}</p>
      {detail.superseded ? <p>旧版本，仅供历史查看。</p> : null}
      {detail.result?.call_receipt.model.backend_kind === "stub" ? <p>测试关键点，非真实模型骨架。</p> : null}
      <SavedFrame key={detail.id} detail={detail} pin={pin}/>
    </div> : null}
  </section>;
}
