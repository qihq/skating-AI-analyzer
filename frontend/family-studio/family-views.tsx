import {useEffect, useRef, useState} from 'react';
import {Link, Navigate, Route, Routes, useLocation, useParams, type Location} from 'react-router-dom';
import {Album, Check, ChevronLeft, ChevronRight, Film, Heart, Play, Snowflake, Star, Target, Video} from 'lucide-react';
import {fetchAnalysis, type AnalysisDetail} from '@family/api/client';
import {readySources} from '@family/selfuse/selfuseCopy';
import {date, playable, status, type Archive, type Row} from './data';
import {Loading} from './main';
import {More,Thumb} from './shelf';
import {TaskLink,SaveSteps} from './family-ui';
import {Upload} from './workspace';
import {StudioPlayer} from './player';

export const views={child:'小朋友', elder:'陪练长辈', parent:'家长'};
export type View=keyof typeof views;
export type Reminder={who:string; text:string; day:string};
export function skater(a:Archive){
  const p=a.people.find(p=>p.id===a.who);
  return p?.display_name||p?.name||'请先选择档案';
}

export function Cover({row,to,title}:{row:Row;to:string;title:string}){
  return <Link className="film-cover" to={to}><Thumb r={row} cover/><span><Play fill="currentColor"/>{title}</span></Link>;
}

function StarButton({row}:{row:Row}){
  const key='icebuddy.star.'+row.skater_id+':'+row.id;
  const [active,setActive]=useState(()=>localStorage.getItem(key)==='1');
  return <button type="button" aria-label={active?'取消收藏':'收藏到本机'} aria-pressed={active} className="star-toggle" onClick={()=>{
    if(active)localStorage.removeItem(key);else localStorage.setItem(key,'1');
    setActive(!active);
  }}><Star fill={active?'currentColor':'none'}/>{active?'已收藏':'收藏'}</button>;
}

function Watch({a}:{a:Archive}){
  const {id}=useParams(), row=a.rows.find(r=>r.id===id);
  const [detail,setDetail]=useState<AnalysisDetail>(),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!row)return;
    let live=true,timer:number;
    async function load(){
      try{
        const d=await fetchAnalysis(row!.id);
        if(!live)return;
        if(d.skater_id!==a.who||d.id!==row!.id)throw Error();
        setDetail(d);
        if(['pending','processing'].includes(d.media_status||''))timer=window.setTimeout(load,3000);
      }catch{if(live)setFailed(true)}
    }
    void load();return()=>{live=false;clearTimeout(timer)};
  },[row,a.who,retry]);
  if(!row)return <Navigate replace to="/review"/>;
  return <div className="family-watch"><h1>{skater(a)}的滑冰视频</h1>
    {failed?<button onClick={()=>{setFailed(false);setRetry(n=>n+1)}}>重新读取视频</button>:
      !detail?<p role="status">正在打开视频…</p>:readySources(detail.media_manifest).length?
        <StudioPlayer simple manifest={detail.media_manifest!}/>:<p role="status">{status(detail)}</p>}
    <div className="line-pair">{date(row.created_at)}<StarButton row={row}/></div>
    <Link className="task-link" to="/album"><Album/>全部视频<ChevronRight/></Link></div>;
}

function AlbumPage({a,child}:{a:Archive;child:boolean}){
  const [stars,setStars]=useState(false),[index,setIndex]=useState(0);
  const rail=useRef<HTMLDivElement>(null);
  function step(n:number){
    const pane=rail.current;
    if(pane)pane.scrollTo({left:n*pane.clientWidth});
  }
  const rows=a.rows.filter(r=>!stars||localStorage.getItem('icebuddy.star.'+a.who+':'+r.id)==='1');
  return <><div className="line-pair"><h1>{child?'成长相册':'回看视频'}</h1>
    <button aria-pressed={stars} onClick={()=>{setIndex(0);setStars(!stars)}}><Star size={21} fill={stars?'currentColor':'none'}/>只看收藏</button></div>
    {!rows.length&&<p>{stars?'还没有收藏的视频。':'还没有视频，等下次上冰吧。'}</p>}
    <div className="album-grid" key={String(stars)} ref={rail} onScroll={child?e=>setIndex(Math.round(e.currentTarget.scrollLeft/e.currentTarget.clientWidth)):undefined}>{rows.map(r=><Link key={r.id} to={'/watch/'+r.id}>
      <Thumb r={r}/><span><Play size={19} fill="currentColor"/>{date(r.created_at,true)} {playable(r)?'':status(r)}</span></Link>)}</div>
    {child&&rows.length>1&&<div className="line-pair album-nav"><button disabled={!index} onClick={()=>step(index-1)}><ChevronLeft/>上一个</button>
      <span aria-live="polite">{index+1} / {rows.length}</span><button disabled={index>=rows.length-1} onClick={()=>step(index+1)}>下一个<ChevronRight/></button></div>}<More a={a}/></>;
}

type SimpleProps={a:Archive;child:boolean;text?:string;failed?:boolean;online:boolean;onSaving:(busy:boolean)=>void};
function SimpleHome({a,child,text,online,onSaving}:SimpleProps){
  const preview=!!useLocation().state?.preview;
  const latest=a.rows.find(playable);
  const label=child?'今日练习':'下次怎么练';
  return <div className="simple-home"><h1>{skater(a)}{child?'的冰上时光':'的训练'}</h1>
    {child?(latest?<Cover row={latest} to={'/watch/'+latest.id} title="看我的视频"/>:
      <div className="no-video"><Snowflake size={44}/>{a.rows.length?'视频准备中':'期待你的第一段视频'}</div>):
      <Upload a={a} simple online={online} onSaving={onSaving}/>}
    {!preview&&<>{!child&&<TaskLink to="/album"><Film/>{'回看视频'}{latest&&<Thumb r={latest}/>}</TaskLink>}
    <TaskLink to="/practice">{child?<Heart/>:<Target/>}<span>{label}
      {text&&<small>{text}</small>}</span></TaskLink>
    {child&&<TaskLink to="/album"><Album/>成长相册</TaskLink>}</>}
  </div>;
}

export function SimpleRoutes({a,child,text,failed,online,at:loc,onSaving}:SimpleProps & {at:Location}){
  // 保存回执已到，后台刷新片库时保留成功提示和下一步操作。
  const saved=!child&&loc.pathname.startsWith('/saved/')&&loc.state?.saved&&loc.state.who===a.who;
  if(!saved&&(a.loading||(a.error&&!a.people.some(p=>p.id===a.who))))return <Loading a={a}/>;
  if(!a.who)return <p className="state">请家长先在设置里添加孩子的档案。</p>;
  return <>{!saved&&a.error&&<Loading a={a}/>}<Routes location={loc}>
    <Route path="/review" element={<SimpleHome onSaving={onSaving} a={a} child={child} text={text} online={online}/>}/>
    <Route path="/watch/:id" element={<Watch key={a.who+loc.pathname} a={a}/>}/>
    <Route path="/album" element={<AlbumPage a={a} child={child}/>}/>
    <Route path="/practice" element={<div className="day-reminder"><Snowflake size={46}/><h1>{child?'今日练习':'下次怎么练'}</h1>
      <p>{text||(failed?'暂时读不到家庭提醒。':'等家长确认今天的练习。')}</p>{text&&<small><Check/>家长已确认</small>}</div>}/>
    {!child&&<Route path="/saved/:id" element={<Saved a={a}/>}/>}
    <Route path="*" element={<Navigate replace to="/review"/>}/>
  </Routes></>;
}

function Saved({a}:{a:Archive}){
  const {id}=useParams(),loc=useLocation();
  if(!loc.state?.saved||loc.state.who!==a.who)return <Navigate replace to="/review"/>;
  return <div className="saved-video"><SaveSteps step={2}/><Check className="success-tick" size={44}/>
    <h1 role="status">视频已保存</h1><p>已放进{skater(a)}的家庭片库，没有发给 AI。</p>
    <Link replace className="primary" to="/review"><Video/>继续添加</Link>
    <Link replace className="secondary" to={a.rows.some(r=>r.id===id)?'/watch/'+id:'/album'}><Play/>回看视频</Link></div>;
}
