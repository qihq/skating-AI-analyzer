import {useCallback,useEffect,useState} from 'react';
import {fetchAnalyses,fetchSkaters,fetchTrainingSessions,type AnalysisListItem,type Skater,type TrainingSessionRecord} from '@family/api/client';
export type Row=AnalysisListItem;
export function date(s:string,short=false){const d=new Date(s);return isNaN(+d)?'日期未记录':d.toLocaleDateString('zh-CN',short?{month:'2-digit',day:'2-digit'}:{year:'numeric',month:'long',day:'numeric'});}
export function caption(r:Row,ss:TrainingSessionRecord[]){const s=ss.find(s=>s.id===r.session_id);return s?.location || r.note?.split('\n')[0] || `${r.action_type}练习 · ${date(r.created_at,true)}`;}
export function status(r:Row){return ({ready:'可回放',partial:'部分可回放',pending:'排队中',processing:'处理中',failed:'处理失败'} as Record<string,string>)[r.media_status||''] || '已记录';}
export function playable(r:Row){return r.media_status==='ready'||r.media_status==='partial';}
export function movie(r:Row){return `/api/analysis/${encodeURIComponent(r.id)}/video?quality=original`;}
export function useArchive(){
  const [rows,setRows]=useState<Row[]>([]),[sessions,setSessions]=useState<TrainingSessionRecord[]>([]),[people,setPeople]=useState<Skater[]>([]),[who,choose]=useState(()=>localStorage.getItem('icebuddy.studio.skater')||''),[error,setError]=useState(''),[loading,setLoading]=useState(true),[tick,setTick]=useState(0);
  const refresh=useCallback(()=>setTick(n=>n+1),[]);
  const setWho=useCallback((id:string)=>{
    localStorage.setItem('icebuddy.studio.skater',id);
    setRows([]);setSessions([]);setLoading(true);choose(id);refresh();
  },[refresh]);
  useEffect(()=>{let live=true; setLoading(true); setError(''); setRows([]);setSessions([]);
    (async()=>{const p=await fetchSkaters();if(!live)return;setPeople(p);
      const key=p.find(v=>v.id===who)?.id || (!who?p[0]?.id:'') || '';
      if(who&&!key)throw Error('档案不可用');
      const ss=key?await fetchTrainingSessions(key):[];let items:Row[]=[];
      for(let offset=0;live&&key;offset+=100){const page=await fetchAnalyses({skater_id:key,limit:100,offset});items.push(...page);if(page.length<100)break;}
      if(live){setSessions(ss);setRows(items.filter(r=>r.skater_id===key&&(r.media_status!=null||r.status==='media_only')).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)));}
    })().catch(()=>{if(live)setError('连不到家庭设备，暂时无法读取记录。');}).finally(()=>{if(live)setLoading(false);});return()=>{live=false};},[who,tick]);
  return {rows,sessions,people,who:who||people[0]?.id||'',setWho,loading,error,refresh};
}
export type Archive=ReturnType<typeof useArchive>;
