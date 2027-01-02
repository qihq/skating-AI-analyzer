import {useEffect,useState} from 'react';
import {GrowthPair,sameMove} from './growth-pair';
import {Link,useParams} from 'react-router-dom';
import {ChevronRight,Target} from 'lucide-react';
import {apiClient} from '@family/api/client';
import type {Archive,Row} from './data';
import {caption,date,playable,status} from './data';
import {Add,Loading} from './main';
import {More,Thumb} from './shelf';
import {Cover} from './family-views';
import {RecordLinks} from './record-routes';
import {useAppMode} from '@family/components/AppModeContext';
import {courseDay,dayKey} from './data';
import type {HistoryRow,Focus,FocusData} from './studio-coach';

function Recent({a,rows}:{a:Archive;rows:Row[]}){
  return <div>{rows.map(r=><Link className="recent-row" key={r.id} to={'/analysis/'+r.id}><Thumb r={r}/>
    <span>{caption(r,a.sessions)}<small>{date(r.created_at,true)} · {status(r)}</small></span><ChevronRight size={18}/></Link>)}</div>;
}

export function Today({a}:{a:Archive}){
  const {parentPin}=useAppMode();
  const [today,setToday]=useState(dayKey);
  useEffect(()=>{
    const update=()=>setToday(dayKey());
    const timer=setInterval(update,30000);
    document.addEventListener('visibilitychange',update);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update)};
  },[]);
  const dated=a.rows.filter(r=>(courseDay(r,a.sessions)??'9999')<=today)
    .sort((x,y)=>courseDay(y,a.sessions)!.localeCompare(courseDay(x,a.sessions)!));
  const recent=dated[0]??a.rows[0],head=recent?.id,day=recent&&courseDay(recent,a.sessions);
  const [receipt,setReceipt]=useState<{head:string;id:string;unlocked:boolean;rows?:HistoryRow[];focus?:Focus}>();
  useEffect(()=>{
    if(!head)return;
    const c=new AbortController(),signal=c.signal,unlocked=!!parentPin;
    const base=(key:string)=>'/analysis/'+encodeURIComponent(key)+'/clip-review/';
    const history=(key:string)=>apiClient.get<HistoryRow[]>(base(key)+'coach-history',{signal});
    (async()=>{
      const plan=parentPin?await apiClient.get<FocusData>(base(head)+'focus',{signal,headers:{'X-Parent-Pin':parentPin}}):null;
      const candidate=plan?.data.items.find((v):v is Focus=>v.available&&!v.historical&&!v.practice_unsafe&&!v.disputed?.length&&
        (v.course===head||!!day&&a.rows.some(r=>r.id===v.course&&courseDay(r,a.sessions)===day)));
      const id=candidate?.course??head;
      const {data:rows}=await history(id);
      const focus=candidate&&rows.some(h=>h.status==='saved'&&h.current&&h.fingerprint===candidate.receipt&&
        h.clip===candidate.clip&&h.revision===candidate.revision&&h.range.join(':')===candidate.range.join(':'))?candidate:undefined;
      if(!signal.aborted)setReceipt({head,id,unlocked,rows,focus});
    })().catch(()=>{if(!signal.aborted)setReceipt({head,id:head,unlocked})});
    return()=>c.abort();
  },[head,parentPin,a.rows,a.sessions,day,today]);
  const valid=receipt?.head===head&&receipt?.unlocked===!!parentPin?receipt:undefined;
  const latest=a.rows.find(r=>r.id===valid?.id)??recent,id=latest?.id;
  const history=valid?.rows;
  const completePractice=(r: HistoryRow) => {
    const practice=r.practice;
    return Boolean(practice?.drill && (practice.check || practice.checkpoint));
  };
  const eligible=history?.filter(r=>r.current&&r.status==='saved'&&r.practice&&completePractice(r)&&!r.practice.historical&&!r.practice.practice_unsafe&&!r.practice.disputed?.length&&
    r.clip===r.practice.clip&&r.revision===r.practice.revision&&r.range.join(':')===r.practice.range.join(':'));
  const draft=valid?.focus??(eligible?.findLast(r=>r.mode==='lesson')??eligible?.findLast(r=>r.mode==='still_images'))?.practice;
  const when=day===today?'今日':day&&day<today?'上次':'最近上传';
  const label=!valid?'读取中':!history?'读取失败':!draft?'暂无评价':valid.focus?'已采纳的重点':draft.kind==='manual'?'人工核对':'AI 建议';
  const frame=draft?.frames.find(f=>f.frame!==undefined&&Number.isFinite(f.time));
  const target='/analysis/'+id+(draft?'?'+new URLSearchParams(frame?{clip:draft.clip,revision:draft.revision,frame:String(frame.frame)}:{coach:draft.receipt}):'');
  return <><div className="line-pair today-title"><div><h1>今日训练</h1><small>{new Date().toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'long'})}</small></div><Add/></div>
    <Loading a={a}/>{!a.loading&&!a.error&&(latest?<div className="today-grid">
      <div className="today-main">
        <Link className="today-focus" to={target}><span><Target size={18}/>{when} · {label}</span>
          <h2>{valid?.focus?.text||draft?.priority||draft?.text||caption(latest,a.sessions)}<ChevronRight size={20}/></h2>

          <small>{day?'课次 '+day:'上传于 '+date(latest.created_at)} · {draft?'查看来源':"进入复盘"}</small></Link>
        {playable(latest)?<Cover row={latest} to={'/analysis/'+id} title="回看动作"/>:<small>{status(latest)}</small>}
      </div>
      <div>{valid&&!history&&<button onClick={a.refresh}>重新读取</button>}
        <div className="line-pair"><h2>最近练习</h2><Link to="/sessions">全部课次 <ChevronRight size={15}/></Link></div>
        {a.rows.length>1?<Recent a={a} rows={a.rows.filter(r=>r.id!==id).slice(0,2)}/>:<p>还没有更早的视频。</p>}</div>
    </div>:<p className="state">添加第一段训练视频，留住这次上冰的画面。</p>)}</>;
}

export function Progress({a}:{a:Archive}){
  const {id_a,id_b}=useParams();
  const [linked,setLinked]=useState<Row[]>(),[retry,setRetry]=useState(0);
  const ready=a.people.some(p=>p.id===a.who);
  useEffect(()=>{
    if(!id_a||!id_b||!ready)return;
    const request=new AbortController();
    async function read(id:string){
      if(!/^[a-zA-Z0-9_-]+$/.test(id))throw Error();
      const {data}=await apiClient.get<Row>('/analysis/'+encodeURIComponent(id),{signal:request.signal});
      if(data.id!==id||data.skater_id!==a.who||!playable(data))throw Error();
      return data;
    }
    Promise.all([read(id_a),read(id_b)]).then(pair=>{
      if(!request.signal.aborted)setLinked(pair);
    }).catch(()=>{if(!request.signal.aborted)setLinked([])});
    return()=>request.abort();
  },[id_a,id_b,a.who,ready,retry]);
  const [first,setFirst]=useState(id_a),[second,setSecond]=useState(id_b);
  if(!ready&&!a.error&&!a.loading)return <p className="state">请先添加孩子的档案。</p>;
  if(id_a&&id_b&&(!ready||!linked?.length))return <div className="progress-page"><h1>成长记录</h1><Loading a={a}/>
    {!a.loading&&!a.error&&(linked?<div className="state" role="alert">当前档案无法回放链接中的两段原片。<button onClick={()=>{setLinked(undefined);setRetry(n=>n+1)}}>重新读取</button><Link to="/progress-view">手动选择视频</Link></div>:<p role="status">正在核对两段原片…</p>)}</div>;
  const rows=Array.from(new Map([...a.rows.filter(playable),...linked??[]].map(r=>[r.id,r])).values());
  const dated=rows.filter(r=>courseDay(r,a.sessions)).sort((a1,b)=>courseDay(b,a.sessions)!.localeCompare(courseDay(a1,a.sessions)!));
  const recent=dated.find(r=>dated.some(p=>sameMove(r,p)&&courseDay(r,a.sessions)!==courseDay(p,a.sessions)));
  const earlier=recent&&dated.find(p=>sameMove(p,recent)&&courseDay(p,a.sessions)!==courseDay(recent,a.sessions));
  const selected=[first?rows.find(r=>r.id===first):earlier??rows[1],second?rows.find(r=>r.id===second):recent??rows[0]];
  const [before,now]=selected;
  return <div className="progress-page"><h1>成长记录</h1><Loading a={a}/>
    {before&&now?<><h2>对比两次练习</h2><div className="pair-grid">
      {[before,now].map((r,i)=><div key={i}><Cover row={r} to={'/analysis/'+r.id} title={courseDay(r,a.sessions)??'回看原片'}/>
        <select aria-label={i?'第二段原片':'第一段原片'} value={r.id} onChange={e=>{(i?setSecond:setFirst)(e.target.value)}}>
          {rows.map(x=><option key={x.id} value={x.id}>{courseDay(x,a.sessions)??date(x.created_at,true)} · {caption(x,a.sessions)}</option>)}
        </select></div>)}
    </div>
    {before.id===now.id?<p>请选择不同的两段视频。</p>:<GrowthPair key={JSON.stringify([before.id,now.id])} a={a} before={before} now={now}/>}</>:
      !a.loading&&<p>有两段可回放的视频后，就能放在一起看。</p>}
    <More a={a}/>
    {!!a.rows.length&&<details className="record-menu"><summary>练习足迹</summary>
      <Recent a={a} rows={a.rows.slice(0,3)}/><Link className="secondary" to="/library">查看片库</Link>
    </details>}
    <RecordLinks/></div>;
}
