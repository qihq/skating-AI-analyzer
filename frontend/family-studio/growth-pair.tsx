import {useState,useEffect,useRef} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {ArrowLeftRight} from 'lucide-react';
import {apiClient,createAnalysisComparison,fetchAnalysisComparisons} from '@family/api/client';
import {phaseNames,type State} from '@family/selfuse/review-model';
import {FrameView} from './family-ui';
import {courseDay,type Archive,type Row} from './data';

type Mark={stage:string;src:string;index:number};
async function marks(id:string,signal:AbortSignal){
  const base='/analysis/'+id+'/clip-review';
  const {data}=await apiClient.get<State>(base,{signal});
  const clip=data.active&&data.clips[data.active];
  if(!clip||!clip.active_revision||!clip.revisions[clip.active_revision]||!clip.review_range)return [];
  const [start,end]=clip.review_range;
  return Object.entries(clip.jump_story_manual?.[clip.active_revision]??{}).flatMap(([stage,index]):Mark[]=>
    phaseNames[stage]&&Number.isInteger(index)&&index>=start&&index<=end&&clip.frames[index]?
      [{stage,index,src:'/api'+base+'/'+clip.key+'/image/'+index}]:[]);
}
export function sameMove(a:Row,b:Row){
  return a.skater_id===b.skater_id&&a.action_type===b.action_type&&!!a.action_subtype&&
    !['未指定','其他','未知','不确定'].includes(a.action_subtype)&&a.action_subtype===b.action_subtype;
}
export function GrowthPair({a,before,now}:{a:Archive;before:Row;now:Row}){
  const [saved,setSaved]=useState<string>(),[proof,setProof]=useState<Mark[][]>(),[stage,setStage]=useState('');
  const [checked,setChecked]=useState(false),[ask,confirm]=useState(false),[status,tell]=useState(''),[busy,setBusy]=useState(false);
  const locked=useRef(false),live=useRef(true),navigate=useNavigate();
  const one=before.id,two=now.id;
  useEffect(()=>{
    live.current=true;
    const c=new AbortController();
    Promise.all([marks(one,c.signal),marks(two,c.signal)]).then(pair=>{if(!c.signal.aborted)setProof(pair)})
      .catch(()=>{if(!c.signal.aborted)setProof([])});
    fetchAnalysisComparisons({skater_id:a.who,limit:50}).then(rows=>{
      if(c.signal.aborted)return;
      const pair=rows.filter(r=>r.skater_id===a.who&&((r.analysis_a_id===one&&r.analysis_b_id===two)||(r.analysis_a_id===two&&r.analysis_b_id===one)));
      setChecked(true);setSaved((pair.find(r=>r.status==='completed')??pair[0])?.id);
    }).catch(()=>{if(!c.signal.aborted)tell('暂时查不到已有对比，请先核对历史记录。')});
    return()=>{live.current=false;c.abort()};
  },[one,two,a.who]);
  async function create(){
    if(locked.current||!ask)return;
    locked.current=true;setBusy(true);
    try{
      const r=await createAnalysisComparison(one,two);
      if(!live.current)return;
      if(r.skater_id!==a.who||r.analysis_a_id!==one||r.analysis_b_id!==two)throw Error();
      navigate('/compare/results/'+r.id,{replace:true});
    }catch{if(live.current){setBusy(false);confirm(false);setChecked(false);tell('创建结果还不确定，请先查看历史记录。')}}
  }
  const days=[courseDay(before,a.sessions),courseDay(now,a.sessions)];
  const common=proof?.[0]?.filter(f=>proof[1].some(g=>g.stage===f.stage))??[];
  const phase=stage||common[0]?.stage;
  const paired=phase&&days[0]&&days[1]&&days[0]!==days[1]&&sameMove(before,now);
  return <>
    {paired?<section className="matched-frames">
      <div className="line-pair"><h2>{before.action_subtype} · {phaseNames[phase]}</h2>
      {common.length>1&&<select aria-label="对照阶段" value={phase} onChange={e=>setStage(e.target.value)}>
        {common.map(f=><option value={f.stage} key={f.stage}>{phaseNames[f.stage]}</option>)}
      </select>}</div>
      <div className="frame-pair">{proof!.map((group,i)=>{
        const f=group.find(g=>g.stage===phase)!;
        return <FrameView key={i} src={f.src} label={days[i]+' · 人工选帧 F'+(f.index+1)}/>;
      })}</div>
      <small>两次记录的拍摄角度待核对。</small>
    </section>:<p>{!proof?'正在读取原帧…':!proof.length?'暂时读不到分镜。':'独立记录 · 缺少两次同动作、同阶段的人工选帧。'}</p>}
    {saved&&<Link className="secondary" to={'/compare/results/'+saved}>打开已有对比</Link>}
    {status&&<p role="status">{status}</p>}
    {checked&&(!busy&&!ask?<button className={saved?'secondary':'primary'} onClick={()=>confirm(true)}><ArrowLeftRight/>对照两段原片</button>:
      <div className="line-pair"><button disabled={busy} onClick={()=>confirm(false)}>取消</button>
      <button disabled={busy} className="primary" onClick={create}>{busy?'等待对比回执':'确认创建对比任务'}</button></div>)}
  </>;
}
