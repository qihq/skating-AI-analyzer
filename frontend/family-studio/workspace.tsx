import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Link,useLocation,useNavigate,useParams} from 'react-router-dom';
import {Check,CloudUpload,FileVideo,FolderOpen,NotebookPen,Save,ShieldCheck,Video} from 'lucide-react';
import {fetchAnalysis,fetchTrialCapabilities,fetchTrainingSessions,retryAnalysis,updateAnalysisSession,updateAnalysisNote,uploadAnalysis,type AnalysisDetail,type TrainingSessionRecord} from '@family/api/client';
import type {IceMediaPlayerHandle} from '@family/media/IceMediaPlayer';
import type {FilmTrack} from '@family/selfuse/ClipReview';
import {SaveSteps} from './family-ui';
import {StudioPlayer} from './player';
import {ClipTools} from './clip-tools';
import {TrainingFocus,type FocusSource} from './training-focus';

import {ACTION_TYPES,actionSubtypes,describeRequestError,readySources} from '@family/selfuse/selfuseCopy';
import {Heading} from './main';
import {type Archive,caption,status} from './data';

export function Upload({a,simple=false,online=true,onSaving}:{a:Archive;onSaving:(busy:boolean)=>void;simple?:boolean;online?:boolean}){
  const nav=useNavigate(),loc=useLocation(),input=useRef<HTMLInputElement>(null),camera=useRef<HTMLInputElement>(null);
  const lock=useRef(false),owner=useRef('');
  const [file,setFile]=useState<File>(),[url,setUrl]=useState(''),[type,setType]=useState('自由滑'),[sub,setSub]=useState('未指定');
  const [session,setSession]=useState(''),[note,setNote]=useState(''),[ok,setOk]=useState(false),[err,setErr]=useState('');
  const [busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[pct,setPct]=useState<number>(),[drag,setDrag]=useState(false);
  const canCapture='capture' in document.createElement('input') && navigator.maxTouchPoints>0;
  useEffect(()=>{
    let live=true;setOk(false);
    if(online)fetchTrialCapabilities().then(c=>{if(live){
      const allowed=c.profile==='selfuse-review'&&c.video_upload===true;
      setOk(allowed);setErr(allowed?'':'当前家庭设备未开放保存视频。');
    }}).catch(()=>{if(live)setErr('暂时连不到家庭设备。')});
    return()=>{live=false};
  },[online]);
  useEffect(()=>{if(!file){setUrl('');return}const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u)},[file]);
  useEffect(()=>{setSession('')},[a.who]);
  useEffect(()=>{if(simple&&!loc.state?.preview&&!busy)setFile(undefined);
    if(simple&&loc.state?.preview&&!file)nav('/review',{replace:true})},[simple,loc.state,busy,file,nav]);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
  function pick(f?:File){
    if(!f||lock.current)return;
    if(!/\.(mp4|mov|avi)$/i.test(f.name)||!f.size||f.size>500*1024*1024){setFile(undefined);setErr('请选择 500 MB 以内的 MP4、MOV 或 AVI 视频。');return}
    if(simple&&!loc.state?.preview)nav('/review',{state:{preview:true}});
    owner.current=a.who;setErr('');setFile(f);setUncertain(false);
  }
  async function save(e:FormEvent){
    e.preventDefault();if(!file||!ok||!online||!a.who||lock.current||uncertain||a.loading||a.error||(simple&&owner.current!==a.who))return;
    lock.current=true;onSaving(true);setBusy(true);setPct(undefined);setErr('');
    try{
      const fd=new FormData();fd.append('file',file);fd.append('action_type',type);fd.append('action_subtype',sub);fd.append('skater_id',a.who);
      if(session)fd.append('session_id',session);if(note.trim())fd.append('note',note.trim());
      const r=await uploadAnalysis(fd,{onProgress:v=>{if(v.total>0)setPct(Math.floor(100*v.loaded/v.total))}});
      a.refresh();if(!mounted.current)return;
      if(simple)nav('/saved/'+r.id,{replace:true,state:{saved:true,who:a.who}});
      else nav('/analysis/'+r.id+'?discover=1',{replace:true});
    }catch(x){
      nav(loc.pathname+loc.search,{replace:true,state:loc.state});
      const code=(x as {response?:{status:number}}).response?.status;
      if(!code||code>=500||code<400){setUncertain(true);setErr('保存结果还不确定。请先查看片库，避免重复保存。')}
      else setErr(describeRequestError(x));
    }finally{lock.current=false;onSaving(false);setBusy(false)}
  }
  const person=a.people.find(p=>p.id===a.who);
  return <>{!simple&&<Heading eyebrow="VIDEO INTAKE" title="添加训练视频"/>}
    <form className={simple?'easy-add':file?'upload-layout':'upload-layout choose-file'} onSubmit={save}>
      {simple&&<SaveSteps step={file?1:0}/>}
      <div className={simple?'pick-video':'drop '+(drag?'over':'')} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);pick(e.dataTransfer.files[0])}}>
        {simple&&<h2>{file?'确认这段视频':'添加视频'}</h2>}
        {url?<video src={url} controls playsInline/>:!simple&&<CloudUpload size={44}/>}
        {!simple&&<><strong>{file?.name||'选择训练原片'}</strong><small>{file?(file.size/1048576).toFixed(1)+' MB':'MP4、MOV、AVI　·　最大 500 MB'}</small></>}
        <input ref={input} aria-label="选择训练视频" type="file" accept="video/*,.mp4,.mov,.avi" hidden onChange={e=>{pick(e.target.files?.[0]);e.target.value=''}}/>
        {canCapture&&<input ref={camera} aria-label="系统拍摄" type="file" accept="video/*" capture="environment" hidden onChange={e=>{pick(e.target.files?.[0]);e.target.value=''}}/>}
        <button type="button" className={!file?'primary':'secondary'} disabled={busy} onClick={()=>input.current?.click()}><FolderOpen/>{file?'更换视频':simple?'从相册选视频':'选择视频文件'}</button>
        {canCapture&&!file&&<button type="button" className="secondary" disabled={busy} onClick={()=>camera.current?.click()}><Video/>拍视频</button>}
      </div>
      <fieldset className={simple?'easy-confirm':'upload-fields'} disabled={busy}>
        {!simple && file?<><h2><FileVideo size={20}/>确认保存</h2><p>保存到 {person?.display_name||person?.name||'当前档案'}。</p>
          <details><summary>更改档案、课次或备注</summary><label>练习档案<select value={a.who} onChange={e=>a.setWho(e.target.value)}>{a.people.map(p=><option key={p.id} value={p.id}>{p.display_name||p.name}</option>)}</select></label>
          <label>关联课次<select value={session} onChange={e=>setSession(e.target.value)}><option value="">不关联课次</option>{a.sessions.map(s=><option key={s.id} value={s.id}>{s.session_date} · {s.location}</option>)}</select></label>
          <div className="field-pair"><label>手动分类<select value={type} onChange={e=>{setType(e.target.value);setSub(actionSubtypes(e.target.value)[0])}}>{ACTION_TYPES.map(t=><option key={t}>{t}</option>)}</select></label><label>动作细分<select value={sub} onChange={e=>setSub(e.target.value)}>{actionSubtypes(type).map(t=><option key={t}>{t}</option>)}</select></label></div>
          <label>训练备注<textarea rows={3} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)} placeholder="这次想回看什么？"/></label></details></>:
          file&&<strong>保存到：{person?.display_name||person?.name}</strong>}
        {!simple&&!a.loading&&!a.who&&!a.error&&<p role="status">请先从顶部菜单选择练习档案。</p>}
        {(err||a.error)&&<p role="alert">{err||a.error}</p>}
        {uncertain&&<Link className="secondary" to={simple?'/album':'/library'} onClick={a.refresh}>查看片库</Link>}
        {busy&&pct!==undefined&&pct<100&&<progress max="100" value={pct} aria-label="上传进度"/>}
        {file&&<button className="primary" disabled={!ok||!online||!a.who||a.loading||!!a.error||busy||uncertain}><Save/>
          <span aria-live="polite">{!busy?'保存到家庭片库':pct===undefined?'正在传到家庭设备…':pct===100?'正在确认保存…':'正在上传 '+pct+'%'}</span></button>}
        <small><ShieldCheck size={18}/>只存到家庭设备，不发送给 AI。</small>
      </fieldset>
    </form></>
}

type ReviewProps={a:Archive;onConfirm:(who:string,text?:string)=>void};
const tabs=['分析','练法','证据'] as const;
export type ReviewTab=typeof tabs[number];
export function Review(props:ReviewProps){
  const {id=''}=useParams();
  if(!props.a.who||!props.a.people.some(p=>p.id===props.a.who))return <p role="status">正在核对档案…</p>;
  return <Record key={JSON.stringify([props.a.who,id])} id={id} {...props}/>;
}
function Record({id,a,onConfirm}:ReviewProps & {id:string}){
  const player=useRef<IceMediaPlayerHandle|null>(null),init=useRef(false);
  const [track,setTrack]=useState<FilmTrack>();
  const screen=useRef<HTMLDivElement>(null);
  const original=()=>screen.current?.scrollIntoView({block:'start'});
  const [dock,setDock]=useState<HTMLDivElement|null>(null);
  const [detail,setD]=useState<AnalysisDetail|null>(null),[ss,setSs]=useState<TrainingSessionRecord[]>([]);
  const d=detail?.id===id&&detail.skater_id===a.who?detail:null;
  const [error,setError]=useState(''),[note,setNote]=useState(''),[sid,setSid]=useState('');
  const [busy,setBusy]=useState(''),[message,setMessage]=useState(''),[tick,setTick]=useState(0);
  const loc=useLocation(),navigate=useNavigate();
  const query=new URLSearchParams(loc.search);
  const tab:ReviewTab=loc.state?.tab??(['coach','clip','discover'].some(k=>query.has(k))?'证据':'分析');
  const select=(tab:ReviewTab)=>navigate(loc.pathname+loc.search,{replace:true,state:{...loc.state,tab}});
  const focusSlot=useRef<HTMLDivElement>(null);
  const [focusRequest,setFocusRequest]=useState<FocusSource>(),[focusRefresh,setFocusRefresh]=useState(0);
  const [action,setAction]=useState<string|null>();
  useEffect(()=>{let live=true,t:ReturnType<typeof setTimeout>;async function read(){try{const v=await fetchAnalysis(id);if(!live)return;setD(v);setError('');if(!init.current){init.current=true;setNote(v.note||'');setSid(v.session_id||'')}if(v.id===id&&v.skater_id===a.who&&['pending','processing'].includes(v.media_status||''))t=setTimeout(read,2000)}catch(e){if(live)setError(describeRequestError(e))}}void read();return()=>{live=false;clearTimeout(t)}},[id,tick,a.who]);
  useEffect(()=>{let live=true;if(d?.skater_id)fetchTrainingSessions(d.skater_id).then(v=>{if(live)setSs(v)}).catch(()=>{});return()=>{live=false}},[d?.skater_id]);
  async function save(kind:string){if(busy||!d)return;setBusy(kind);setMessage('');try{if(kind==='note'){setD(await updateAnalysisNote(id,note.trim()||null));setMessage('备注已保存。')}else if(kind==='session'){setD(await updateAnalysisSession(id,sid||null));setMessage('关联课次已保存。')}else{const r=await retryAnalysis(id);setMessage(r.message);setTick(i=>i+1)}a.refresh()}catch(e){setMessage(describeRequestError(e))}finally{setBusy('')}}
  if(detail&&!d)return <div className="state" role="alert">这段视频不属于当前档案。<Link to="/library" replace>回到片库</Link></div>;
  const ready=!!readySources(d?.media_manifest).length;
  return <>
    <h1 className="film-title">{d?caption(d,ss):'视频复盘'}</h1>
    {error&&<p className="state" role="alert">{error}<button onClick={()=>setTick(i=>i+1)}>重新读取</button></p>}
    {!d&&!error&&<p role="status">正在读取原片…</p>}
    {d&&<div className="review-layout">
      <div ref={screen} className="screen-side">
        {ready?<StudioPlayer track={track} openTool={fn=>{select('证据');requestAnimationFrame(fn)}} ref={player} manifest={d.media_manifest!} actions={setDock}/>:<p role="status" className="no-film">{status(d)}</p>}
      </div>
      <section className="inspector" ref={focusSlot}>
        <div className="review-tabs" role="group" aria-label="复盘内容">
          {tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>select(t)}>{t==='分析'?'教练重点':t==='练法'?'怎么练':'看证据'}</button>)}
          <i style={{transform:'translateX('+100*tabs.indexOf(tab)+'%)'}}/>
        </div>
        <TrainingFocus player={player} manifest={d.media_manifest} track={track} original={original} who={a.who} id={id} action={action} requested={focusRequest} refresh={focusRefresh}
          onRequestDone={()=>setFocusRequest(undefined)} tab={tab} select={select}
          onConfirm={text=>{if(d.skater_id===a.who)onConfirm(a.who,text)}} canConfirm={!!a.who&&d.skater_id===a.who}/>
        <div className="evidence" hidden={tab!=='证据'}>
          <ClipTools original={original} onTrack={setTrack} analysis={d} player={player} ready={ready} actionDock={dock} onActionChange={setAction}
            onFocus={(receipt,index)=>{select('练法');setFocusRequest({receipt,index});focusSlot.current?.scrollIntoView({block:'start'});}}
            onHistoryChange={()=>{onConfirm(a.who);setFocusRefresh(n=>n+1)}}/>
        </div>
        <button className="bare return-film" onClick={original}>回到视频 ↑</button>
        <details className="film-notes"><summary><NotebookPen size={18}/>原片信息与训练备注</summary>
          <div className="tool-pane">
            <dl><dt>练习档案</dt><dd>{d.skater_name||'训练档案'}</dd><dt>媒体状态</dt><dd>{status(d)}</dd>
              <dt>手动标记</dt><dd>{d.action_type} · {d.action_subtype||'未指定'}</dd>
              <dt>原片清晰度</dt><dd>{readySources(d.media_manifest).map(s=>s.quality==='original'?'原画':s.quality).join('、')||'尚未就绪'}</dd></dl>
            <label>关联课次<select value={sid} onChange={e=>setSid(e.target.value)}><option value="">不关联课次</option>
              {ss.map(s=><option key={s.id} value={s.id}>{s.session_date} · {s.location}</option>)}</select></label>
            <button className="secondary" disabled={!!busy||sid===(d.session_id||'')} onClick={()=>save('session')}><Check size={16}/>保存关联</button>
            {(d.media_status==='failed'||d.media_status==='partial'||(d.media_manifest?.sources.length===1&&[null,'hevc'].includes(d.media_manifest.sources[0].codec??null)))&&<button disabled={!!busy} onClick={()=>save('retry')}>准备兼容播放源</button>}
            <label>人工备注<textarea rows={4} value={note} maxLength={2000} onChange={e=>{setNote(e.target.value);setMessage('')}} placeholder="记下这一段值得再看的地方。"/></label>
            <button className="primary" disabled={!!busy||note.trim()===(d.note||'')} onClick={()=>save('note')}><Save size={16}/>保存备注</button>
            {message&&<p role="status">{message}</p>}
          </div>
        </details>
      </section>
    </div>}
  </>;
}
