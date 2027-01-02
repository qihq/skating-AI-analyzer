import {useEffect, useState} from "react";
import {apiClient} from "@family/api/client";
import {describeRequestError} from "@family/selfuse/selfuseCopy";
import type {Clip, Frame, KeyframeChange, Pose, Row, State} from "@family/selfuse/review-model";
import {Check, RotateCcw, X} from "lucide-react";

type CandidatePicture = {index: number; url?: string; evidence_id?: string; target_status?: string};
type CandidatePreview = {
  pictures: CandidatePicture[]; candidate?: boolean; status: string;
  revision?: string; range?: [number, number];
};
type Mode = "原画" | "旧骨架" | "新骨架";
type LoadStatus = {original: "wait" | "ok" | "error"; picture: "wait" | "ok" | "error"};

const jointNames: Record<number, string> = {
  0: "鼻", 11: "左肩", 12: "右肩", 13: "左肘", 14: "右肘", 15: "左腕", 16: "右腕",
  23: "左髋", 24: "右髋", 25: "左膝", 26: "右膝", 27: "左踝", 28: "右踝",
};
const leftJoints = new Set([11, 13, 15, 23, 25, 27, 29, 31]);

function jointList(ids: number[]) {
  return ids.map(id => jointNames[id] ?? id).join("、");
}

function changeText(change: KeyframeChange) {
  const parts: string[] = [];
  if (change.removed.length) parts.push(`去掉${jointList(change.removed)}`);
  if (change.added.length) parts.push(`新增${jointList(change.added)}`);
  if (change.before_knees !== change.after_knees) {
    parts.push(`可测膝角 ${change.before_knees}→${change.after_knees}`);
  }
  if (!change.pose_available) parts.push("画面保留，本帧没有关节数字");
  return parts.length ? parts.join("；") : "可定位点不变";
}

function headline(changes: KeyframeChange[]) {
  const lostKnee = changes.filter(item => item.before_knees > item.after_knees);
  if (!lostKnee.length) {
    return `还是这 ${changes.length} 张原画；新版模型重新核对后，可定位点${changes.some(item => item.added.length) ? "有增加" : "没有减少"}。`;
  }
  const frames = lostKnee.map(item => `F${item.frame}`).join("、");
  const gone = lostKnee.every(item => item.after_knees === 0);
  return `还是这 ${changes.length} 张原画；${frames} 的可测膝角${gone ? "都已去掉" : "已去掉不可靠的一侧"}。`;
}

function viewBoxFor(frame: Frame, rows: Row[], change: KeyframeChange) {
  const boxes = rows.map(row => row?.box).filter((box): box is number[] => Array.isArray(box) && box.length >= 4);
  if (!boxes.length) return `0 0 ${frame.width} ${frame.height}`;
  let left = Math.min(...boxes.map(box => box[0]));
  let top = Math.min(...boxes.map(box => box[1]));
  let right = Math.max(...boxes.map(box => box[2]));
  let bottom = Math.max(...boxes.map(box => box[3]));
  const padX = Math.max(12, (right - left) * .16);
  const padY = Math.max(18, (bottom - top) * .16);
  left = Math.max(0, left - padX);
  top = Math.max(0, top - padY);
  right = Math.min(frame.width, right + padX);
  bottom = Math.min(frame.height, bottom + padY);
  return `${left} ${top} ${right - left} ${bottom - top}`;
}

function PositionedPose({base, clip, frame, row, mode, change}: {
  base: string; clip: Clip; frame: Frame; row: Row | undefined; mode: Mode; change: KeyframeChange;
}) {
  const [full, setFull] = useState(false);
  const stageStyle = {aspectRatio: `${frame.width} / ${frame.height}`};
  if (mode === "原画") {
    return <div className="sr-keyframe-stage" style={stageStyle}>
      <img src={`/api${base}/${clip.key}/image/${change.index}`} alt={`F${change.frame} 原画`}/>
    </div>;
  }
  const pose: Pose | undefined = row?.pose;
  const points = new Map((pose?.landmarks ?? []).map(point => [point.id, point]));
  const usable = Boolean(pose && pose.landmarks?.length && pose.connections?.length
    && !["insufficient", "attribution_unresolved"].includes(pose.status));
  const changed = new Set(mode === "新骨架" ? change.added : change.removed);
  return <div className="sr-keyframe-stage" style={stageStyle}>
    <div className="sr-keyframe-stage-tools">
      <button type="button" className="sr-chip-btn" onClick={() => setFull(value => !value)}>{full ? "跟随人物" : "全景"}</button>
    </div>
    {usable ? <svg className="sr-keyframe-svg" viewBox={full ? `0 0 ${frame.width} ${frame.height}` : viewBoxFor(frame, [row].filter(Boolean) as Row[], change)} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`F${change.frame} ${mode}`}>
      <image href={`/api${base}/${clip.key}/image/${change.index}`} x="0" y="0" width={frame.width} height={frame.height}/>
      {pose!.connections.map(([a, b], index) => {
        const first = points.get(a), second = points.get(b);
        if (!first || !second) return null;
        return <line key={`bone-${a}-${b}-${index}`} className={"sr-keyframe-bone " + (leftJoints.has(a) || leftJoints.has(b) ? "left" : "right")}
          x1={first.x} y1={first.y} x2={second.x} y2={second.y} vectorEffect="non-scaling-stroke"/>;
      })}
      {[...points.values()].map(point => <g key={`joint-${point.id}`}>
        <circle cx={point.x} cy={point.y} r={Math.max(4, frame.width / 145)}
          className={"sr-keyframe-joint " + (leftJoints.has(point.id) ? "left" : "right")}/>
        {changed.has(point.id) && <circle cx={point.x} cy={point.y} r={Math.max(9, frame.width / 72)}
          className={"sr-keyframe-change " + (mode === "新骨架" ? "added" : "removed")} fill="none" vectorEffect="non-scaling-stroke"/>}
      </g>)}
    </svg> : <div className="sr-keyframe-unmeasurable" role="status">
      <img src={`/api${base}/${clip.key}/image/${change.index}`} alt={`F${change.frame} 原画`}/>
      <strong>此处不能测</strong>
      <span>原画仍然清楚；这一帧没有可靠的关节数字，不画假骨骼，也不评价动作对错。</span>
    </div>}
  </div>;
}

function FramePair({base, clip, change, review, status, onRetry, picture}: {
  base: string; clip: Clip; change: KeyframeChange; review: NonNullable<Clip["revision_review"]>;
  status: LoadStatus | undefined; onRetry: () => void; picture: CandidatePicture | undefined;
}) {
  const [mode, setMode] = useState<Mode>("新骨架");
  const oldRow = clip.review_rows[review.parent]?.[change.index];
  const newRow = clip.review_rows[review.child]?.[change.index];
  const frame = clip.frames[change.index];
  const row = mode === "旧骨架" ? oldRow : mode === "新骨架" ? newRow : undefined;
  const broken = status?.original === "error";
  return <article className="sr-keyframe-frame">
    <div className="sr-keyframe-head">
      <div><strong>F{change.frame}</strong><span>原片 {change.time == null ? "时刻不可跳转" : `${change.time.toFixed(3)} 秒`}</span></div>
      <em>{changeText(change)}</em>
    </div>
    <div className="sr-keyframe-modes" role="group" aria-label={`F${change.frame} 画面模式`}>
      {(["原画", "旧骨架", "新骨架"] as Mode[]).map(item => <button key={item} type="button"
        aria-pressed={mode === item} onClick={() => setMode(item)}>{item}</button>)}
    </div>
    {broken
      ? <div className="sr-keyframe-missing" role="alert">F{change.frame} 的原画没有读出来，不能直接确认。<button type="button" className="sr-chip-btn" onClick={onRetry}>重试这张</button></div>
      : <PositionedPose base={base} clip={clip} frame={frame} row={row} mode={mode} change={change}/>}
    <p className="sr-fine">
      可定位点 {change.before.usable.length}→{change.after.usable.length}；
      可测膝角 {change.before_knees}→{change.after_knees}。{mode === "新骨架" && change.added.length ? `新增：${jointList(change.added)}。` : ""}
      {mode === "旧骨架" && change.removed.length ? `这次去掉：${jointList(change.removed)}。` : ""}
    </p>
    {picture?.url && status?.picture !== "ok" && <p className="sr-fine">候选发审图正在读取{status?.picture === "error" ? "失败" : "…"}。
      {status?.picture === "error" && <button type="button" className="sr-chip-btn" onClick={onRetry}>重试这一张</button>}</p>}
    {status?.original === "ok" && status?.picture === "ok" && <span className="sr-sr-only">这张原画和候选发审图已就绪</span>}
  </article>;
}

export function KeyframePreview({id, base, clip, onApplied, onClose}: {
  id: string; base: string; clip: Clip;
  onApplied: (state: State, action: "accept" | "discard") => void; onClose: () => void;
}) {
  const review = clip.revision_review;
  const [preview, setPreview] = useState<CandidatePreview | null>(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Record<number, LoadStatus>>({});
  const child = review?.child;
  const changes = review?.keyframes ?? [];
  const expectedKey = changes.map(item => item.index).join(",");

  useEffect(() => {
    if (!child) return;
    const controller = new AbortController();
    setPreview(null); setFailed("");
    apiClient.get<CandidatePreview>(`${base}/${clip.key}/coach`, {
      params: {revision: child, mode: "still_images", candidate: true},
      signal: controller.signal, timeout: 1195000,
    }).then(({data}) => { if (!controller.signal.aborted) setPreview(data); })
      .catch(reason => { if (!controller.signal.aborted) setFailed(describeRequestError(reason)); });
    return () => controller.abort();
  }, [base, clip.key, child]);

  useEffect(() => {
    if (!child || !preview) {
      setStatus({});
      return;
    }
    let alive = true;
    const pictureFor = (index: number) => preview.pictures.find(item => item.index === index && item.url);
    const loadPair = async (index: number) => {
      setStatus(current => ({...current, [index]: {original: "wait", picture: "wait"}}));
      const original = await new Promise<boolean>(resolve => {
        const image = new Image();
        image.onload = () => resolve(true);
        image.onerror = () => resolve(false);
        image.src = `/api${base}/${clip.key}/image/${index}`;
      });
      const picture = pictureFor(index)?.url;
      const candidate = picture ? await new Promise<boolean>(resolve => {
        const image = new Image();
        image.onload = () => resolve(true);
        image.onerror = () => resolve(false);
        image.src = picture;
      }) : false;
      if (!alive) return;
      setStatus(current => ({...current, [index]: {
        original: original ? "ok" : "error", picture: candidate ? "ok" : "error",
      }}));
    };
    setStatus({});
    changes.forEach(change => void loadPair(change.index));
    return () => { alive = false; };
  }, [base, child, clip.key, preview, expectedKey]);

  async function decide(action: "accept" | "discard") {
    if (!child || !review || busy || !ready) return;
    setBusy(true); setError("");
    try {
      await apiClient.post(`${base}/${clip.key}/revision-review/${action}`, {revision: child});
      const {data} = await apiClient.get<State>(base);
      onApplied(data, action);
    } catch (reason) {
      setError(describeRequestError(reason));
    } finally {
      setBusy(false);
    }
  }

  if (!review || review.kind !== "keyframes" || review.status !== "pending" || !child) return null;
  const pictureFor = (index: number) => preview?.pictures.find(item => item.index === index && item.url);
  const previewIndexes = (preview?.pictures ?? []).map(item => item.index).sort((a, b) => a - b);
  const expectedIndexes = [...changes.map(item => item.index)].sort((a, b) => a - b);
  const sameScope = Boolean(preview && preview.candidate === true && preview.revision === child
    && JSON.stringify(preview.range) === JSON.stringify(clip.review_range)
    && previewIndexes.length === expectedIndexes.length
    && previewIndexes.every((value, index) => value === expectedIndexes[index]));
  const ready = Boolean(preview && sameScope && expectedIndexes.every(index =>
    status[index]?.original === "ok" && status[index]?.picture === "ok"));
  const brokenIndexes = expectedIndexes.filter(index =>
    status[index]?.original === "error" || status[index]?.picture === "error");
  return <section className="sr-keyframe-review" aria-label="更新关键图预览">
    <div className="sr-keyframe-title">
      <div>
        <span className="sr-eyebrow">本机处理 · 不会发送</span>
        <h2>先看新版关键图，再决定用哪一版</h2>
        <p>{changes.length ? headline(changes) : "正在核对关键图差异。"} 本机骨架对照不发给 AI；切到新版后还要进入教练页核对候选发审图。</p>
      </div>
      <button type="button" className="sr-chip-btn" onClick={onClose}><X size={16}/>稍后再定</button>
    </div>
    {error && <p className="sr-banner error" role="alert">{error}</p>}
    {failed && <p className="sr-banner error" role="alert">{failed}<button type="button" className="sr-chip-btn" onClick={() => location.reload()}>重新读取</button></p>}
    {!preview && !failed && <p role="status" className="sr-banner info">正在从新版模型读取这 {changes.length} 张原画和候选发审图…</p>}
    {preview && !sameScope && <p className="sr-banner error" role="alert">这份预览不是当前范围、当前修订或这 {changes.length} 张关键图的完整结果，不能直接确认，请重新生成。</p>}
    <div className="sr-keyframe-list">
      {changes.map(change => <FramePair key={change.index} base={base} clip={clip}
        change={change} review={review} status={status[change.index]} picture={pictureFor(change.index)}
        onRetry={() => {
          setStatus(current => ({...current, [change.index]: {original: "wait", picture: "wait"}}));
          // 重建这一个 URL 的加载状态；不调用外部模型。
          const picture = pictureFor(change.index);
          const original = new Image();
          const candidate = picture?.url ? new Image() : null;
          let left = candidate ? 2 : 1;
          const finish = () => {
            left -= 1;
            if (left > 0) return;
            setStatus(current => ({...current, [change.index]: {
              original: original.complete && original.naturalWidth > 0 ? "ok" : "error",
              picture: candidate && candidate.complete && candidate.naturalWidth > 0 ? "ok" : "error",
            }}));
          };
          original.onload = finish; original.onerror = finish;
          original.src = `/api${base}/${clip.key}/image/${change.index}`;
          if (candidate) {
            candidate.onload = finish; candidate.onerror = finish;
            candidate.src = picture!.url!;
          }
        }}/>)}
    </div>
    {preview && preview.pictures.length > 0 && <section className="sr-keyframe-candidates" aria-label="候选发审图">
      <h3>候选发审图 · 这些才可能发给 AI</h3>
      <p>本机骨架对照图不会外发。这里是与当前关键图对应的候选发审图；切到新版并进入教练页后，我会再按当前圈定和隐私遮罩生成最终材料，仍需你核对。</p>
      <div className="sr-keyframe-candidate-grid">
        {preview.pictures.map(picture => <figure key={picture.index}>
          {picture.url ? <img src={picture.url} alt={`F${picture.index + 1} 候选发审图`}
            onError={() => setStatus(current => ({...current, [picture.index]: {
              original: current[picture.index]?.original ?? "wait", picture: "error"}}))}/> : <div className="sr-keyframe-missing">这一张没有可发的图</div>}
          <figcaption>F{picture.index + 1} · 候选发审图</figcaption>
        </figure>)}
      </div>
    </section>}
    <p className="sr-fine">原画没有变；变化的是当前模型对同一张原画的关节判断。旧回答保留在历史里，不会被新版自动改写。</p>
    {brokenIndexes.length > 0 && <p className="sr-banner error" role="alert">
      {brokenIndexes.map(index => `F${index + 1}`).join("、")} 还没有完整读出；对应卡片可单张重试，全部就绪后才能确认。
    </p>}
    <div className="sr-keyframe-actions">
      <button type="button" className="secondary" disabled={busy} onClick={() => void decide("discard")}><RotateCcw size={17}/>保留原版</button>
      <button type="button" className="primary" disabled={busy || !ready} onClick={() => void decide("accept")}>
        <Check size={18}/>{busy ? "正在处理…" : ready ? "用新版并继续评价" : "等新版画面都就绪"}
      </button>
      {!ready && <small>{preview && sameScope ? "正在核对每张原画和候选发审图；单张失败可在对应卡片重试。" : "预览尚未就绪。"}</small>}
    </div>
  </section>;
}
