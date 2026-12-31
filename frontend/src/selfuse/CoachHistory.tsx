import {useEffect, useRef, useState} from "react";
import {apiClient} from "../api/client";
import {checkedObservation, coachVideos, modeLabels, ReviewCheck, SequencePicture, sourceLinks, type Mode, type SavedReport} from "./ClipCoach";
import {describeRequestError} from "./selfuseCopy";

type Entry = {fingerprint: string; clip: string; revision: string; mode: Mode | 'lesson'; model: string; status: string;
  times: [number | null, number | null]};

export function CoachHistory({base, search, refresh, onFocus, onEvidence}: {base: string; search: string; refresh: number;
  onFocus?: (receipt: string, index: number) => void;
  onEvidence: (entry: Entry, index: number | null, time: number | null) => void}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const query = new URLSearchParams(search);
  const deepLink = query.get("coach");
  const seek = query.get("at");
  const followed = useRef("");
  const [choice, setChoice] = useState(deepLink ?? "");
  const [report, setReport] = useState<SavedReport>();
  const [error, setError] = useState("");
  const entry = entries.find(item=>item.fingerprint === choice);
  useEffect(()=>{
    const controller = new AbortController();
    apiClient.get<Entry[]>(`${base}/coach-history`, {signal:controller.signal})
      .then(({data})=>{if (!controller.signal.aborted) setEntries([...data].reverse());})
      .catch(e=>{if (!controller.signal.aborted) setError(describeRequestError(e));});
    return ()=>controller.abort();
  }, [base,refresh]);
  useEffect(()=>{
    if (!deepLink) return;
    setChoice(deepLink);setError("");
  }, [deepLink]);
  useEffect(()=>{followed.current = "";}, [search]);
  useEffect(()=>{
    if (!choice) return;
    setReport(undefined);
    const controller = new AbortController();
    apiClient.get<SavedReport>(`${base}/coach-history`, {params:{receipt:choice},signal:controller.signal})
      .then(({data})=>{if (!controller.signal.aborted) setReport(data);})
      .catch(e=>{if (!controller.signal.aborted) setError(describeRequestError(e));});
    return ()=>controller.abort();
  }, [base,choice,refresh]);
  useEffect(()=>{
    if (!entry || !report || report.saved?.fingerprint !== deepLink || seek === null || !report.saved.review) return;
    const key = `${deepLink}:${seek}`;
    if (followed.current === key) return;
    const link = report.saved.review.observations.flatMap((item,i)=>{
      const check = report.checks[i];
      return [...sourceLinks(report,item), ...(checkedObservation(check) && check?.demonstration ? [check.demonstration] : [])];
    }).find(item=>item.time === Number(seek));
    if (link) {followed.current=key;onEvidence(entry,link.index,link.time);}
  }, [entry,report,deepLink,seek,onEvidence]);
  if (!entries.length && !error) return null;
  const review = report?.saved?.review;
  return <section aria-label="本课已存 AI 回答" style={{display:"grid",gap:8}}>
    <label>本课已存 AI 回答 <select className="app-select" value={choice} onChange={e=>{
      setChoice(e.target.value);setReport(undefined);setError("");
    }}>
      <option value="">选择一条历史回答</option>
      {entries.map(item=><option key={item.fingerprint} value={item.fingerprint}>
        {item.mode === 'lesson' ? '教练综合' : modeLabels[item.mode]} · {item.times.map(t=>t?.toFixed(3) ?? "未知").join("–")} 秒 · {item.model}
        {` · 回执 ${item.fingerprint.slice(0,6)}`}
        {item.status === "saved" ? "" : item.status === "claimed" ? " · 等待结果" : " · 未取得回答"}
      </option>)}
    </select></label>
    {error && <p role="alert">{error}</p>}
    {entry && !report && !error && <p role="status">正在打开当时的素材…</p>}
    {entry && report && <>
      {coachVideos(report).map(video=><figure key={video.url} style={{margin:0}}>
        <video controls playsInline preload="metadata" aria-label="当时送审的静音短片" src={video.url} style={{width:"100%",maxWidth:480}}/>
        <figcaption>原片 {video.time.toFixed(3)}–{video.end.toFixed(3)} 秒</figcaption>
      </figure>)}
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{report.pictures.map(picture=>"moments" in picture
        ? <SequencePicture key={picture.sha} picture={picture} saved onSeek={(i,time)=>onEvidence(entry,i,time)}/>
        : <figure key={picture.index} style={{margin:0}}>
        {picture.url ? <img src={picture.url} alt={`当时送审的 ${picture.evidence_id}`} style={{display:"block",width:140,maxWidth:"100%"}}/>
          : <p>未能核实当时的送审图</p>}
        <figcaption><button type="button" className="app-button" onClick={()=>onEvidence(entry,picture.index,picture.time)}>
          {picture.evidence_id} · {picture.time?.toFixed(3) ?? "未知"} 秒
        </button></figcaption>
      </figure>)}</div>
      {review ? <>
        {entry.mode === 'video' && <p>视频模型原话。片内秒数只供查找，动作和方向需对照原帧。</p>}
        {review.observations.map((item,i)=>{
          const check = report.checks[i];
          const demo = checkedObservation(check) ? check?.demonstration : undefined;
          return <div key={i}>
          <p>模型说：{item.observation ?? item.interpretation}</p>
          <ReviewCheck check={report.checks[i]}/>
          {(report.checks[i]?.status === "partial" || (report.checks[i]?.status === "matches" && report.checks[i].unconfirmed !== undefined)) &&
            report.checks[i]?.next_focus && <p>人工建议：{report.checks[i].next_focus}</p>}
          {onFocus && report.checks[i]?.note && report.checks[i]?.next_focus &&
            (report.checks[i].status === "partial" || (report.checks[i].status === "matches" && report.checks[i].unconfirmed !== undefined)) &&
            <button type="button" className="app-button" onClick={()=>onFocus(entry.fingerprint,i)}>加入下次训练</button>}
          <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
            {demo && <button type="button" className="app-button" onClick={()=>onEvidence(entry,demo.index,demo.time)}>看练习示范 · {demo.time.toFixed(3)} 秒</button>}
            {sourceLinks(report,item).map(link=><button key={link.label} type="button" className="app-button"
            onClick={()=>onEvidence(entry,link.index,link.time)}>{link.label}</button>)}</div>
        </div>;})}
        <p>{review.limitations}</p>
        {review.raw_reply && <details><summary>模型原话</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{review.raw_reply}</pre></details>}
      </> : <p>这次没有可回看的模型回答。</p>}
    </>}
  </section>;
}
