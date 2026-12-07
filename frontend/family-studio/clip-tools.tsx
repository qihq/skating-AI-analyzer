import {useEffect, useRef, useState, type RefObject} from 'react';
import {BookOpen, ChevronUp} from 'lucide-react';
import {useLocation} from 'react-router-dom';
import type {IceMediaPlayerHandle} from '@family/media/IceMediaPlayer';
import type {AnalysisDetail} from '@family/api/client';
import {ClipReview} from '@family/selfuse/ClipReview';
import {ReviewPose} from '@family/selfuse/ReviewPose';
import {TrainingFocus, type FocusSource} from './training-focus';

export function ClipTools({analysis, player, ready}: {analysis: AnalysisDetail; player: RefObject<IceMediaPlayerHandle | null>; ready: boolean}) {
  const {id, media_manifest: manifest} = analysis;
  const {key, search} = useLocation();
  const body = useRef<HTMLDivElement>(null);
  const focus = useRef<HTMLDivElement>(null);
  const [revision, setRevision] = useState(0), [hasNotes, setHasNotes] = useState(false);
  const [requested, setRequested] = useState<FocusSource>(), [historyRefresh, setHistoryRefresh] = useState(0);
  const notes = () => body.current?.querySelector<HTMLElement>('section[aria-label="下次看什么"]');
  useEffect(() => {
    if (!body.current) return;
    const observer = new MutationObserver(() => setHasNotes(!!notes()));
    observer.observe(body.current, {childList:true,subtree:true});
    return () => observer.disconnect();
  }, []);
  function show(el?: HTMLElement | null) {
    if (!el) return;
    el.tabIndex = -1; el.focus({preventScroll:true}); el.scrollIntoView({block:'start'});
  }
  const original = () => show(player.current?.video()?.closest<HTMLElement>('.studio-player'));
  return <div className="legacy clip-pane" ref={body}>
    <div className="clip-shortcuts">{hasNotes && <button onClick={()=>show(notes())}><BookOpen size={16}/>查看已存建议</button>}
      {ready && <button className="to-film" onClick={original}><ChevronUp size={16}/>回到原片</button>}</div>
    <div onClick={e=>{
      const text=(e.target as HTMLElement).closest('button')?.textContent ?? '';
      // 家庭组件独自决定是否跳转；没有原片秒数的图片留在原位。
      if (matchMedia('(max-width:719px)').matches && /^回看(原片|依据|模型引用)/.test(text.trim()) && /秒/.test(text)) original();
    }}><ClipReview key={search ? key : undefined} id={id} search={search} analysis={analysis} player={player} manifest={manifest} onMark={()=>setRevision(n=>n+1)}
      onFocus={(receipt,index)=>{setRequested({receipt,index});show(focus.current);}}
      onHistoryChange={()=>setHistoryRefresh(n=>n+1)}/></div>
    <div ref={focus}><TrainingFocus id={id} requested={requested} refresh={historyRefresh} onRequestDone={()=>setRequested(undefined)}/></div>
    <details><summary>关键帧工具</summary><ReviewPose key={revision} id={id} player={player} playable={ready} manifest={manifest}/></details>
  </div>;
}
