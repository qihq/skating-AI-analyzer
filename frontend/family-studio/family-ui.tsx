import {useRef,type ReactNode} from 'react';
import {Link} from 'react-router-dom';
import {ChevronRight, X} from 'lucide-react';

export function TaskLink({to,children}:{to:string;children:ReactNode}){
  return <Link className="task-link" to={to}>{children}<ChevronRight/></Link>;
}

export function FrameView({src,label,onSeek}:{src:string;label:string;onSeek?:()=>boolean}){
  const dialog=useRef<HTMLDialogElement>(null);
  return <>
    <button className="cite-frame" aria-label={(onSeek?'定位原片':'放大原帧')+' · '+label}
      onClick={()=>{if(!onSeek?.())dialog.current?.showModal()}}>
      <img src={src} loading="lazy" alt=""/><span>{label}</span>
    </button>
    <dialog className="frame-view" ref={dialog} aria-label={label}>
      <div className="line-pair">{label}<button aria-label="关闭原帧" onClick={()=>dialog.current?.close()}><X/></button></div>
      <img src={src} loading="lazy" alt={label}/>
    </dialog>
  </>;
}

export function SaveSteps({step}:{step:number}){
  return <ol className="save-steps" aria-label="保存步骤">{['选视频','确认','已保存'].map((title,i)=>
    <li key={title} aria-current={step===i?'step':undefined} data-reached={step>=i}>{title}</li>)}</ol>;
}
