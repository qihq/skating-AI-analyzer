import {useCallback,useEffect,useState} from 'react';
import {fetchAnalyses,fetchSkaters,fetchTrainingSessions,type AnalysisListItem,type Skater,type TrainingSessionRecord} from '@family/api/client';
export type Row=AnalysisListItem;
export function date(s:string,short=false){const d=new Date(s);return isNaN(+d)?'日期未记录':d.toLocaleDateString('zh-CN',short?{month:'2-digit',day:'2-digit'}:{year:'numeric',month:'long',day:'numeric'});}
export function caption(r:Row,ss:TrainingSessionRecord[]){const s=ss.find(s=>s.id===r.session_id);return s?.location || r.note?.split('\n')[0] || `${r.action_type}练习 · ${date(r.created_at,true)}`;}
export function status(r:Row){return ({ready:'可回放',partial:'部分可回放',pending:'排队中',processing:'处理中',failed:'处理失败'} as Record<string,string>)[r.media_status||''] || '已记录';}
export function playable(r:Row){return r.media_status==='ready'||r.media_status==='partial';}
export function movie(r:Row){return `/api/analysis/${encodeURIComponent(r.id)}/video?quality=original`;}
export const dayKey=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
export function courseDay(row:Row,ss:TrainingSessionRecord[]){
  return ss.find(s=>s.id===row.session_id)?.session_date?.slice(0,10);
}
const size=24;
export function useArchive(){
  const [rows,setRows]=useState<Row[]>([]),[sessions,setSessions]=useState<TrainingSessionRecord[]>([]);
  const [people,setPeople]=useState<Skater[]>([]),[who,choose]=useState(()=>localStorage.getItem('icebuddy.studio.skater')||'');
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[tick,setTick]=useState(0);
  const [offset,setOffset]=useState(0),[more,setMore]=useState(false),[pending,setPending]=useState(false);
  const [resuming,setResuming]=useState(false);
  const refresh=useCallback(()=>{setResuming(false);setOffset(0);setTick(n=>n+1)},[]);
  // 新上传会改变分页位置。保留已翻到的旧片，下一页从新首屏末尾接着读。
  const resume=useCallback(()=>{setResuming(true);setOffset(0);setTick(n=>n+1)},[]);
  const setWho=useCallback((id:string)=>{
    localStorage.setItem('icebuddy.studio.skater',id);
    setRows([]);setSessions([]);setMore(false);setLoading(true);choose(id);refresh();
  },[refresh]);
  useEffect(()=>{
    let live=true;setPending(true);setError('');
    (async()=>{
      const p=await fetchSkaters();if(!live)return;
      const key=who||p[0]?.id||'';
      if(key&&!p.some(v=>v.id===key)){setRows([]);setSessions([]);setPeople(p);throw Error('档案不可用')}
      // 绑定首次选择，防止后台档案重排后标题和视频分属两人。
      if(!who&&key){setPeople(p);choose(key);live=false;return}
      const [ss,page]=key?await Promise.all([fetchTrainingSessions(key),fetchAnalyses({skater_id:key,limit:size,offset})]):[[],[]];
      if(!live)return;
      const items=page.filter(r=>r.skater_id===key&&(r.media_status!=null||r.status==='media_only'));
      setPeople(p);setSessions(ss.filter(s=>s.skater_id===key));setMore(page.length===size);
      setRows(old=>{
        const keep=offset?old:resuming&&page.length===size?old.filter(r=>Date.parse(r.created_at)<=Date.parse(page[size-1].created_at)):[];
        return Array.from(new Map([...keep,...items].map(r=>[r.id,r])).values()).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
      });
    })().catch(()=>{if(live)setError('连不到家庭设备，暂时无法读取记录。')})
      .finally(()=>{if(live){setLoading(false);setPending(false)}});
    return()=>{live=false};
  },[who,tick,offset,resuming]);
  return {rows,sessions,people,who,setWho,loading,error,refresh,resume,more,pending,
    loadMore:()=>{if(!pending&&more){setResuming(false);setOffset(offset+size)}}};
}
export type Archive=ReturnType<typeof useArchive>;
