import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {ArrowUpRight,Film,Search} from 'lucide-react';
import {type Archive,type Row,caption,date,movie,playable,status} from './data';
import {Add,Heading,Loading} from './main';

export function More({a}:{a:Archive}){return a.more?<button className="secondary more-films" disabled={a.pending} onClick={a.loadMore}>{a.pending?'正在读取…':'加载更早的视频'}</button>:null}

export function Thumb({r,cover=false}:{r:Row;cover?:boolean}){const holder=useRef<HTMLSpanElement>(null),[on,setOn]=useState(false);useEffect(()=>{const network=(navigator as Navigator & {connection?:{saveData:boolean;effectiveType:string}}).connection;
  if(!holder.current||(!cover&&(network?.saveData||/2g/.test(network?.effectiveType||''))))return;const ob=new IntersectionObserver(e=>{setOn(e[0].isIntersecting)},{rootMargin:'35px'});ob.observe(holder.current);return()=>ob.disconnect()},[]);return <span className="thumb" ref={holder}><Film size={17}/>{on&&playable(r)&&<video key={r.id} src={movie(r)+'#t=0.12'} preload="metadata" muted playsInline aria-hidden="true"/>}</span>}

export function Library({a}:{a:Archive}){
  const loc=useLocation(), navigate=useNavigate();
  const saved=loc.state?.library;
  const {query='',filter='全部',sort='new',expanded=false}=saved??{};
  function change(patch:Record<string,string|boolean>){
    navigate(loc.pathname,{replace:true,state:{...loc.state,library:{...saved,...patch}}});
  }
  const types=[...new Set(a.rows.map(r=>r.action_type))];
  const rows=a.rows.filter(r=>(filter==='全部'||filter===r.action_type)&&
    [caption(r,a.sessions),r.note,r.action_type,r.skater_name,r.created_at]
      .filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  if(sort==='old')rows.reverse();
  const filtered=filter!=='全部'||sort!=='new';
  return <>
    <Heading title="视频片库" eyebrow="FILM LIBRARY">{!!a.rows.length&&<Add/>}</Heading>
    <div className="library-tools">
      <label className="search"><Search size={18}/>
        <input type="search" placeholder="搜索课次、备注或动作" aria-label="搜索视频"
          value={query} onChange={e=>change({query:e.target.value})}/>
      </label>
      <button aria-expanded={expanded} aria-controls="film-filter" onClick={()=>change({expanded:!expanded})}>
        {expanded?'收起':filtered?'已筛选':'筛选'}
      </button>
    </div>
    <div id="film-filter" className="filters" hidden={!expanded}>
      <label>动作<select value={filter} onChange={e=>change({filter:e.target.value})}>
        {['全部',...types].map(t=><option key={t}>{t}</option>)}
      </select></label>
      <label>排序<select value={sort} onChange={e=>change({sort:e.target.value})}>
        <option value="new">最近保存优先</option><option value="old">最早保存优先</option>
      </select></label>
      {filtered&&<button onClick={()=>change({filter:'全部',sort:'new'})}>重置</button>}
    </div>
    <Loading a={a}/>
    {!a.loading&&!a.error&&(rows.length?<div className="shelf-grid">
      {rows.map(r=><Link className="shelf-item" to={'/analysis/'+r.id} key={r.id}>
        <Thumb r={r}/><small>{date(r.created_at,true)} · {status(r)}</small>
        <strong>{caption(r,a.sessions)}</strong><span>{r.action_type}<ArrowUpRight size={15}/></span>
      </Link>)}
    </div>:<div className="empty"><Film/><h2>{a.rows.length?'已加载的视频中没有匹配项':'片库里还没有视频'}</h2>
      {a.rows.length?<button onClick={()=>change({query:'',filter:'全部'})}>清除筛选</button>:<Add/>}
    </div>)}
    <More a={a}/>
  </>;
}
