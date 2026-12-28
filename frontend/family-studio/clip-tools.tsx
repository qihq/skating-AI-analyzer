import {useState, type RefObject} from 'react';
import {BookOpen, ChevronUp} from 'lucide-react';
import {useLocation} from 'react-router-dom';
import type {IceMediaPlayerHandle} from '@family/media/IceMediaPlayer';
import type {AnalysisDetail} from '@family/api/client';
import {ClipReview,type FilmTrack} from '@family/selfuse/ClipReview';
import {ReviewPose} from '@family/selfuse/ReviewPose';

export function ClipTools({analysis, player, ready, onFocus, onHistoryChange, onActionChange, actionDock,onTrack,original}: {analysis: AnalysisDetail;
  onTrack:(track?:FilmTrack)=>void; original:()=>void;
  actionDock: HTMLDivElement | null;
  player: RefObject<IceMediaPlayerHandle | null>; ready: boolean; onFocus: (receipt: string,index: number)=>void;
  onHistoryChange: ()=>void; onActionChange: (scope: string | null)=>void}) {
  const {id, media_manifest: manifest} = analysis;
  const {search} = useLocation();
  const [notes,setNotes]=useState<HTMLElement|null>(null);
  const [revision, setRevision] = useState(0);
  function show(el?: HTMLElement | null) {
    if (!el) return;
    el.tabIndex = -1; el.focus({preventScroll:true}); el.scrollIntoView({block:'start'});
  }

  return <div className="legacy clip-pane">
    <div className="clip-shortcuts">{notes && <button onClick={()=>show(notes)}><BookOpen size={16}/>查看已存建议</button>}
      {ready && <button className="to-film" onClick={original}><ChevronUp size={16}/>回到原片</button>}</div>
    <ClipReview onNotes={setNotes} onTrack={onTrack} onOriginal={original} key={search} actionDock={actionDock} id={id} search={search} analysis={analysis} player={player} manifest={manifest} onMark={()=>setRevision(n=>n+1)}
      onFocus={onFocus} onHistoryChange={onHistoryChange} onActionChange={onActionChange}/>
    <details><summary>关键帧工具</summary><ReviewPose key={revision} id={id} player={player} playable={ready} manifest={manifest}/></details>
  </div>;
}
