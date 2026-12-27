import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowLeftRight,ChevronRight,Target} from 'lucide-react';
import {apiClient} from '@family/api/client';
import type {Archive,Row} from './data';
import {caption,date,playable,status} from './data';
import {Add,Loading} from './main';
import {Thumb} from './shelf';
import {Cover} from './family-views';
import {RecordLinks} from './record-routes';
import type {HistoryRow} from './training-focus';

function Recent({a,rows}:{a:Archive;rows:Row[]}){
  return <div>{rows.map(r=><Link className="recent-row" key={r.id} to={'/analysis/'+r.id}><Thumb r={r}/>
    <span>{caption(r,a.sessions)}<small>{date(r.created_at,true)} · {status(r)}</small></span><ChevronRight size={18}/></Link>)}</div>;
}

export function Today({a}:{a:Archive}){
  const latest=a.rows[0],id=latest?.id;
  const [receipt,setReceipt]=useState<{id:string;rows:HistoryRow[]}>();
  useEffect(()=>{
    if(!id)return;
    const c=new AbortController();
    apiClient.get<HistoryRow[]>('/analysis/'+id+'/clip-review/coach-history',{signal:c.signal})
      .then(({data})=>{if(!c.signal.aborted)setReceipt({id,rows:data})}).catch(()=>{});
    return()=>c.abort();
  },[id]);
  const history=receipt?.id===id?receipt?.rows:undefined;
  const eligible=history?.filter(r=>r.current&&r.status==='saved'&&r.practice&&!r.practice.historical&&!r.practice.practice_unsafe&&!r.practice.disputed?.length);
  const draft=(eligible?.findLast(r=>r.mode==='lesson')??eligible?.findLast(r=>r.mode==='still_images'))?.practice;
  return <><div className="line-pair today-title"><div><h1>今日训练</h1><small>{new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})}</small></div><Add/></div>
    <Loading a={a}/>{!a.loading&&!a.error&&(latest?<div className="today-grid">
      <div>{playable(latest)?<Cover row={latest} to={'/analysis/'+id} title="回看动作"/>:<Recent a={a} rows={[latest]}/>}
        <Link className="today-focus" to={'/analysis/'+id}><span><Target size={18}/>{draft?'今日重点':'最近一段'}</span>
          <h2>{draft?.priority||draft?.text||caption(latest,a.sessions)}<ChevronRight size={20}/></h2>
          {draft?.observed&&<p>{draft.observed}</p>}
          <small>{draft?(draft.kind==='manual'?'人工核对':'AI 推断')+' · '+caption(latest,a.sessions):'进入复盘'}</small></Link></div>
      <div>{history?.length===0&&<><h2>待分析</h2><Recent a={a} rows={[latest]}/></>}
        <div className="line-pair"><h2>上次练习</h2><Link to="/sessions">全部课次 <ChevronRight size={15}/></Link></div>
        {a.rows.length>1?<Recent a={a} rows={a.rows.slice(1,4)}/>:<p>还没有更早的视频。</p>}</div>
    </div>:<p className="state">添加第一段训练视频，留住这次上冰的画面。</p>)}</>;
}

export function Progress({a}:{a:Archive}){
  const rows=a.rows.filter(playable);
  const [first,setFirst]=useState(''),[second,setSecond]=useState(''),[ask,setAsk]=useState(false);
  const selected=[rows.find(r=>r.id===first)??rows[1],rows.find(r=>r.id===second)??rows[0]];
  const [before,now]=selected;
  return <div className="progress-page"><h1>成长记录</h1><Loading a={a}/>
    {before&&now?<><h2>两次练习，放在一起看</h2><div className="pair-grid">
      {selected.map((r,i)=><div key={i}><Cover row={r} to={'/analysis/'+r.id} title={i?'这次':'上次'}/>
        <select aria-label={i?'第二段原片':'第一段原片'} value={r.id} onChange={e=>{(i?setSecond:setFirst)(e.target.value);setAsk(false)}}>
          {rows.map(x=><option key={x.id} value={x.id}>{date(x.created_at,true)} · {caption(x,a.sessions)}</option>)}
        </select></div>)}
    </div><p>先选同一个动作，打开原片核对拍摄角度和动作阶段。</p>
    {before.id===now.id?<p>请选择不同的两段视频。</p>:ask?<div className="line-pair"><button onClick={()=>setAsk(false)}>取消</button>
      <Link className="primary" to={'/compare/'+before.id+'/'+now.id}>确认创建对比任务</Link></div>:
      <button className="primary" onClick={()=>setAsk(true)}><ArrowLeftRight/>对照两段原片</button>}</>:
      !a.loading&&<p>有两段可回放的视频后，就能放在一起看。</p>}
    <h2>练习足迹</h2><Recent a={a} rows={a.rows.slice(0,3)}/><RecordLinks group="growth"/></div>;
}
