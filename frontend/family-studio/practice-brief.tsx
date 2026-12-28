import {useEffect,useRef,useState} from 'react';
import {Heart,Undo2} from 'lucide-react';
import {apiClient} from '@family/api/client';
import {dayKey} from './data';

type Brief={skater_id:string;day:string;text:string};
const url=(who:string)=>'/skaters/'+encodeURIComponent(who)+'/practice-today';
const valid=(v:Brief,who:string)=>v?.skater_id===who&&v.day===dayKey()&&typeof v.text==='string'&&!!v.text.trim()&&v.text.length<=80&&!/[\r\n]/.test(v.text);

// 没有安全发布能力的旧服务返回 404。简版不能回退到受保护的 focus。
export function useBrief(who:string,enabled:boolean){
  const [result,set]=useState<{who:string;value?:Brief;version?:string;failed?:boolean}>();
  const [tick,refresh]=useState(0);
  useEffect(()=>{
    if(!enabled||!who){set(undefined);return}
    let request:AbortController|undefined;
    const load=async()=>{
      request?.abort();
      if(document.hidden||!navigator.onLine){set(undefined);return}
      const c=request=new AbortController();
      try{
        const r=await apiClient.get<Brief|null>(url(who),{signal:c.signal});
        if(c.signal.aborted)return;
        if(!r.headers.etag||!(r.data===null||valid(r.data,who)))throw Error();
        set({who,value:r.data??undefined,version:r.headers.etag});
      }catch(e){if(!c.signal.aborted)set({who,failed:(e as {response?:{status:number}}).response?.status!==404})}
    };
    const events=['online','offline','pageshow'];
    document.addEventListener('visibilitychange',load);
    events.forEach(e=>window.addEventListener(e,load));
    void load();const t=setInterval(load,30000);
    return()=>{clearInterval(t);request?.abort();document.removeEventListener('visibilitychange',load);events.forEach(e=>window.removeEventListener(e,load))};
  },[who,enabled,tick]);
  const row=enabled&&result?.who===who?result:undefined;
  return {unsupported:row?.failed===false,version:row?.version,failed:row?.failed,text:row?.value&&valid(row.value,who)?row.value.text:undefined,reload:()=>refresh(n=>n+1)};
}

type Source={course:string;receipt:string;index:number;kind?:string;clip:string;revision:string;range:number[];text:string};
export function Publish({who,pin,source,clear,local,locked}:{who:string;pin:string;source?:Source;clear:()=>void;local:()=>void;locked:boolean}){
  const {version,text,failed,reload,unsupported}=useBrief(who,true);
  const [sentence,edit]=useState(source?.text??''),[notice,say]=useState(''),[busy,setBusy]=useState(false);
  const guard=useRef(false);
  if(unsupported)return source?<><button disabled={locked} className="primary" onClick={local}><Heart size={18}/>今天一起练</button>
    <small>家庭发布未连接，只在本机临时展示。</small></>:null;
  if(!version)return <small>{failed?'家庭提醒暂时无法读取。':'正在核对家庭提醒…'}</small>;
  if(!source&&!text&&!notice)return null;
  async function submit(remove:boolean){
    if(guard.current||locked||!version)return;
    guard.current=true;setBusy(true);say('');
    const headers={'X-Parent-Pin':pin,'If-Match':version};
    try{
      if(remove)await apiClient.delete(url(who),{headers});
      else if(source){
        const {course,receipt,index,kind,clip,revision,range}=source;
        const {data}=await apiClient.put<Brief>(url(who),{course,receipt,index,kind,clip,revision,range,day:dayKey(),text:sentence.trim()},{headers});
        if(!valid(data,who)||data.text!==sentence.trim())throw Error();
      }
      clear();say(remove?'已撤回家庭提醒。':'已发布，今天有效。');
    }catch{say('未确认变更，请核对当前练习与家长权限。')}
    finally{reload();guard.current=false;setBusy(false)}
  }
  return <section className="publish-brief" aria-label="家庭提醒">
    {text&&<p>家人今天看到：{text}</p>}
    {source&&<><label>今天一起练 · 给家人的一句话<input maxLength={80} value={sentence} onChange={e=>edit(e.target.value)}/></label>
      <button className="primary" disabled={busy||locked||!sentence.trim()||sentence.trim().length>80||text===sentence.trim()} onClick={()=>submit(false)}><Heart size={18}/>{text?'更新家庭提醒':'发布给家人'}</button></>}
    {text&&<button disabled={busy||locked} onClick={()=>submit(true)}><Undo2 size={16}/>撤回家庭提醒</button>}
    <small role="status">{notice}</small>
  </section>;
}
