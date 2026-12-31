import {useEffect, useState, useRef} from 'react';
import type {RefObject} from 'react';
import type {IceMediaPlayerHandle} from '@family/media/IceMediaPlayer';
import type {FilmTrack} from '@family/selfuse/ClipReview';
import type {MediaManifest} from '@family/media/types';
import {hasSourceTime} from '@family/selfuse/selfuseCopy';
import {FrameView} from './family-ui';
import {Publish} from './practice-brief';
import {Link, useNavigate} from 'react-router-dom';
import type {ReviewTab} from './workspace';
import {ArrowRight, CheckCircle2, Target, Download, Play, Save, Undo2} from 'lucide-react';
import {apiClient} from '@family/api/client';
import {useAppMode} from '@family/components/AppModeContext';
import {describeRequestError} from '@family/selfuse/selfuseCopy';

export type FocusSource = {receipt: string; index: number; kind?: 'ai' | 'manual'};
type Frame = {time: number; frame?: number; label?: string; receipt?: string; end?: number};
type SelectedFrame = Frame & {frame: number; clip: string; revision: string};
type Feedback = SelectedFrame & {completed: boolean; note: string};
type Advice = FocusSource & {text: string; observed: string; limitation: string; clip: string; revision: string; range: [number, number]; frames: Frame[];
  corrected?: boolean; historical?: boolean; camera?: string; priority?: string; checkpoint?: string; model?: string;
  action?: string; strength?: string; strength_frames?: (Frame & {frame: number})[];
  lesson_version?: number; drill?: string; check?: string; sources?: string[]; all_frames?: Frame[];
  evidence_gaps?: [number,number][];
  claim_frames?: Record<string, Frame[]>;
  claim_sources?: Record<string, string[]>; disputed?: string[]; direct_disputes?: string[]; practice_unsafe?: boolean;
  video_check?: string; comparison_frame?: (Frame & {frame: number}) | null;
  video_observations?: {start:number|null; end:number|null; observation:string; rate?:number; segment?:number; frames?: Frame[]}[];
  stages?: {phase:'start'|'change'|'finish'; observation:string; frames:(Frame & {frame:number})[]}[];
  video_checks?: {note:string; unconfirmed:string}[];
  local_observations?: {time:number; index:number; label:string}[];
  motion_review?: Record<string,string>;
  image_review?: string; comparison_frames?: (Frame & {frame: number})[]};
export type Focus = Advice & {course: string; available: true; feedback?: Record<string, Feedback>};
export type FocusData = {items: (Focus | {course: string; available: false})[]; frames: SelectedFrame[]; month: string};
export type HistoryRow = {fingerprint: string; clip: string; revision: string; range: [number, number]; current: boolean; practice?: Advice;
  observations?: {observation:string; frames:Frame[]}[]; mode:string; status:string};

const api = (id: string) => `/analysis/${id}/clip-review/focus`;
const picture = (id: string, clip: string, frame: number) => `/api/analysis/${id}/clip-review/${clip}/image/${frame}`;
const sourcePath = (focus: Advice & {course: string}, frame: Frame) => (focus.lesson_version === 3 || (focus.all_frames ?? focus.frames).length>2) && frame.frame!==undefined
  ? practicePath(focus.course,{...frame,frame:frame.frame,clip:focus.clip,revision:focus.revision})
  : `/analysis/${focus.course}?coach=${frame.receipt ?? focus.receipt}&at=${frame.time}`;
const practicePath = (id: string, frame: SelectedFrame) => `/analysis/${id}?${new URLSearchParams({clip:frame.clip,revision:frame.revision,frame:String(frame.frame)})}`;
const frameKey = (frame: SelectedFrame) => `${frame.clip}:${frame.revision}:${frame.frame}`;
const frameLabel = (frame: Frame) => `${frame.receipt ? '视频' : frame.label ?? '原片'} · ${frame.time.toFixed(3)}${frame.end === undefined ? '' : `–${frame.end.toFixed(3)}`} 秒`;
const originLabel = (focus: Advice) => focus.kind === 'ai' ? (focus.corrected ? '人工更正' : 'AI 建议 · 用户已采纳') : '人工建议';

export function TrainingFocus({player,manifest,track,original,id, requested, refresh, onRequestDone, tab, select, onConfirm, canConfirm, who, action}: {id: string; action?: string | null;
  requested?: FocusSource; refresh: number; onRequestDone: () => void; tab: ReviewTab; select:(t:ReviewTab)=>void;
  onConfirm:(text?:string)=>void; canConfirm:boolean;who:string;player:RefObject<IceMediaPlayerHandle|null>;manifest:MediaManifest|null;track?:FilmTrack;original:()=>void}) {
  const practice=tab==='练法', evidence=tab==='证据';
  const [failed,setFailed]=useState(false);
  const {parentPin, enterParentMode} = useAppMode();
  const navigate = useNavigate();
  const [data, setData] = useState<FocusData>();
  const [history, setHistory] = useState<HistoryRow[]>();
  const [origin, setOrigin] = useState<string>();
  const [correction, setCorrection] = useState<string>();
  const [choice, setChoice] = useState('');
  const [completed, setCompleted] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const stopPreview = useRef<() => void>(()=>{});
  const confirmation = useRef(0);
  useEffect(()=>()=>{confirmation.current++;stopPreview.current()},[id,action,parentPin,canConfirm]);
  const current = parentPin ? data?.items.find((item): item is Focus => item.available && item.course === id) : undefined;
  const currentAction = current && `${current.clip}/${current.revision}/${current.range.join(':')}` === action ? current : undefined;
  const currentHistory = history?.filter(item=>item.current &&
    `${item.clip}/${item.revision}/${item.range.join(':')}` === action);
  const currentLesson = currentHistory?.findLast(item=>item.practice && item.status === 'saved' && item.mode === 'lesson')?.practice;
  const draft = currentLesson ??
    currentHistory?.findLast(item=>item.practice && item.status === 'saved' && item.mode === 'still_images')?.practice;
  const isLesson = draft?.lesson_version === 3;
  const firstObservations = currentHistory?.filter(item=>item.observations?.length) ?? [];
  const claimLinks = (key: string) => draft?.claim_frames?.[key]?.map(frame=><Link className="secondary"
    key={frame.label} to={sourcePath({...draft,course:id},frame)}>{frameLabel(frame)}</Link>);
  const older = data?.items.filter((item): item is Focus => item.available && !item.historical && item.course !== id) ?? [];
  const selectedOrigin = origin ?? (!current ? older[0]?.course : undefined) ?? '';
  const focus = older.find(item=>item.course === selectedOrigin);
  const saved = focus?.feedback?.[id];
  const chosen = data?.frames.find(frame=>frameKey(frame)===choice);
  const headers = {'X-Parent-Pin': parentPin ?? ''};

  useEffect(()=>{
    onRequestDone();setCorrection(undefined);setMessage('');setError('');
  },[action]);

  useEffect(()=>{
    const controller = new AbortController();
    apiClient.get<HistoryRow[]>(`/analysis/${id}/clip-review/coach-history`, {signal:controller.signal})
      .then(({data})=>{if (!controller.signal.aborted) {setHistory(data);setFailed(false)}})
      .catch(()=>{if (!controller.signal.aborted) {setHistory(undefined);setFailed(true)}});
    return ()=>controller.abort();
  },[id,action,refresh,reload]);

  useEffect(()=>{
    if (!parentPin) {setData(undefined);return;}
    const controller = new AbortController();
    setData(undefined);
    apiClient.get<FocusData>(api(id), {signal:controller.signal, headers:{'X-Parent-Pin':parentPin}})
      .then(({data})=>{if (!controller.signal.aborted) setData(data);})
      .catch(reason=>{if (!controller.signal.aborted && reason?.response?.status !== 404) setError(describeRequestError(reason));});
    return ()=>controller.abort();
  },[id,action,parentPin,refresh,reload]);

  useEffect(()=>{
    setChoice(saved ? frameKey(saved) : '');setCompleted(!!saved?.completed);setNote(saved?.note ?? '');
  },[selectedOrigin,saved?.clip,saved?.revision,saved?.frame,saved?.note,saved?.completed]);

  const locked=useRef(false);
  async function write(work: () => Promise<unknown>, success: string, refreshData = true) {
    if(locked.current)return false;
    locked.current=true;setBusy(true);setError('');setMessage('');
    try {await work();if (refreshData) {onConfirm();setReload(n=>n+1);}setMessage(success);return true;}
    catch (reason) {setError(describeRequestError(reason));return false;}
    finally {locked.current=false;setBusy(false);}
  }

  async function saveFeedback(source: Focus, frame: SelectedFrame) {
    const {data: feedback} = await apiClient.put<Feedback>(`${api(id)}/feedback`,
      {course:source.course,clip:frame.clip,revision:frame.revision,frame:frame.frame,completed,note},{headers});
    setData(prev=>prev && {...prev,items:prev.items.map(item=>item.available && item.course===source.course
      ? {...item,feedback:{...item.feedback,[id]:feedback}} : item)});
  }

  async function download() {
    if (!focus || !saved || !data) return;
    const {data: latest} = await apiClient.get<FocusData>(api(id), {headers});
    if (!latest.items.some(item=>item.available && !item.historical && item.course===focus.course && item.receipt===focus.receipt)) {
      setData(latest);
      setError('这条建议已被家长标错，请选择其他练法。');
      return;
    }
    const lines = [`${data.month} 冰上训练复盘`, '两段动作对照，不判断进步。', '', `下次训练：${focus.text}`,
      `${originLabel(focus)} · ${focus.kind === 'ai' ? 'AI 观察' : '人工核对'}：${focus.observed}`, `不能确认：${focus.limitation || '未记录'}`,
      ...(focus.all_frames ?? focus.frames).map(frame=>`${frameLabel(frame)} ${location.origin}${sourcePath(focus,frame)}`),
      '', `本课：${frameLabel(saved)} ${location.origin}${practicePath(id,saved)}`, `练习：${saved.completed ? '已做' : '待做'}`,
      `复盘备注：${saved.note || '未记录'}`];
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/plain;charset=utf-8'}));
    const link = document.createElement('a'); link.href=url;link.download=`冰上训练复盘-${data.month}.txt`;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  async function shareToday(){
    if(!currentAction||!canConfirm||!parentPin)return;
    onConfirm();
    const request=++confirmation.current;
    await write(async()=>{
      const {data:latest}=await apiClient.get<FocusData>(api(id),{headers});
      if(request!==confirmation.current)throw Error('请重新确认当前练习。');
      setData(latest);
      const valid=latest.items.some(f=>f.available && f.course===id && f.receipt===currentAction.receipt &&
        f.index===currentAction.index && f.text===currentAction.text && !f.historical && !f.practice_unsafe && !f.disputed?.length &&
        [f.clip,f.revision,f.range.join(':')].join('/')===action);
      if(!valid)throw Error('请重新核对练法。');
      onConfirm(currentAction.text);
    },'今天的练习已确认，可以切换给家人看。',false);
  }
  const adopted = current?.receipt === draft?.receipt && current?.index === draft?.index && current?.kind === draft?.kind;
  const hasPractice = Boolean(draft && (isLesson ? draft.drill && draft.check : draft.text && draft.frames.length)
    && !draft.historical && !draft.practice_unsafe && !draft.disputed?.some(key=>['drill','checkpoint'].includes(key)));
  const linked=(f:Frame)=>action&&track?.scope===action&&track.frames.find(t=>t.index===f.frame&&Math.abs(t.time-f.time)<.001);
  function jump(f:Frame){
    const v=player.current?.video(),match=linked(f);
    if(!match||!v?.videoWidth||!hasSourceTime(v,manifest)||match.time>v.duration)return false;
    stopPreview.current();player.current?.pause();player.current?.seek(match.time);original();return true;
  }
  function keyPoint(good:boolean){
    if(!draft)return;
    const key=good?'strength':draft.priority?'priority':'drill';
    const text=good?draft.strength:draft.priority??(hasPractice?(draft.drill??draft.text):undefined);
    const frame=(draft.claim_frames?.[key]??(good?draft.strength_frames:draft.priority?undefined:draft.frames))?.find(f=>f.frame!==undefined);
    if(!text||draft.disputed?.includes(key))return;
    return <div className="key-point">
      <div><h3>{good?<CheckCircle2/>:<Target/>}{good?'做得好':hasPractice?'下次先练':'下次观察'}</h3><p>{text}</p></div>
      {frame?.frame!=null&&<FrameView src={picture(id,draft.clip,frame.frame)} label={frameLabel(frame)}
        onSeek={linked(frame)?()=>jump(frame):undefined}/>}
    </div>;
  }
  const samePictures = draft?.strength_frames?.length === draft?.frames.length &&
    draft?.strength_frames?.every((f,i)=>f.frame === draft.frames[i].frame);
  return <section className="tool-pane focus-pane" key={tab} aria-label={practice?'下次训练重点':tab+'内容'}>
    {practice&&<h3>下次训练重点</h3>}
    {!evidence&&!history&&<p role="status">{failed?'暂时读不到分析记录。':'正在读取分析记录…'}</p>}
    {failed&&<button onClick={()=>setReload(n=>n+1)}>重新读取</button>}
    {!evidence&&history&&!draft&&(practice||!firstObservations.length)&&<>
      <p role="status">{practice?'还没有可以采纳的上冰练法。':action?'这段还没有教练评价。可以先核对孩子和动作画面。':'先确认画面里跟到的是孩子。'}</p>
      <button className="primary" onClick={()=>select('证据')}>{action?'回看动作':'查看人物与骨架'}</button>
    </>}
    {draft && <section key={draft.receipt} aria-label={isLesson && draft.drill ? 'AI 练法' : '动作观察'}
      style={{display:'grid',gap:10,gridTemplateColumns:'minmax(0,1fr)'}}>
      {tab==='分析'&&<>
        <small>{draft.kind==='ai'?'AI 推断':'人工核对'}{draft.sources?.length?' · '+draft.sources.join('＋'):''}</small>
        {!draft.historical&&!draft.practice_unsafe?<>{(draft.action || draft.observed || draft.text) && <p className="coach-headline">{draft.action || draft.observed || draft.text}</p>}
          {draft.priority ? keyPoint(false) : keyPoint(true)}
          {draft.limitation&&<small>无法判断：{draft.limitation}</small>}
          <button className="primary" onClick={()=>select(hasPractice?'练法':'证据')}>
            {hasPractice?'查看练法':'回看动作与证据'}<ArrowRight size={18}/>
          </button></>:<p>这条建议需重新核对，暂不用于练习。</p>}
      </>}
      {practice && isLesson && draft.drill && !draft.historical && !draft.practice_unsafe && <div className="ice-next">
        <h4>下次上冰怎么练</h4><p>{draft.drill}</p>
        {draft.check && <><h4>滑完看哪里</h4><p>{draft.check}</p>{claimLinks('checkpoint')}</>}
      </div>}
      <details className="findings">
      <summary>{practice?'查看练法依据':'展开完整分析与核对记录'}</summary>
      <p><strong>{isLesson ? `AI 推断 · ${draft.sources?.join('＋')}` : draft.kind === 'ai' ? '历史 AI 观察' : '人工核对'}</strong>{draft.model && ` · ${draft.model}`}</p>
      {draft.historical && <p role="status">{draft.practice_unsafe ? '画面无法支持这份练法。' : '家长指出这份评价的依据有误。'}旧练法保留供回看，不能再采纳。
        {!evidence&&<button onClick={()=>select('证据')}>去 AI 评价重新核对</button>}</p>}
      {isLesson && !draft.action && <p>这段动作还认不准。下方是可以从原画核对的部分。</p>}
      {[
        ['action', '做了什么', draft.action],
        ['strength', '做得好', draft.strength],
        ['priority', draft.drill ? '下次先关注' : '下次观察', draft.priority],
        ['drill', '上冰怎么练', isLesson ? draft.drill : undefined],
        ['checkpoint', '怎么看练对了', isLesson ? draft.check : undefined],
      ].map(([key,label,content])=>!evidence && practice===(key==='drill'||key==='checkpoint') && content && <div key={key} aria-label={label}>
        <strong>{label}：</strong>{content}{claimLinks(key!)}
        {draft.disputed?.includes(key!) && <small>画面有出入</small>}
        {isLesson && <button type="button" className="secondary" disabled={busy}
          aria-label={`${draft.direct_disputes?.includes(key!) ? '撤销标错' : '这句看错了'} · ${label}`}
          onClick={()=>parentPin ? void write(()=>apiClient.put(
            `/analysis/${id}/clip-review/${draft.clip}/coach/lesson-check`,
            {receipt:draft.receipt,claim:key,disputed:!draft.direct_disputes?.includes(key!)},{headers}),
            draft.direct_disputes?.includes(key!) ? '已撤销标错。' : '已标错。可以到 AI 评价重新核对。')
            : void enterParentMode()}>
          {draft.direct_disputes?.includes(key!) ? '撤销标错' : '这句看错了'}
        </button>}
      </div>)}
      {evidence && !!draft.strength_frames?.length && <div role="group" aria-label="做得好的画面"
        style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}>
        {draft.strength_frames.map(f=><Link key={f.frame} style={{display:'grid',gap:4,textAlign:'center'}}
          to={practicePath(id,{...f,clip:draft.clip,revision:draft.revision})}>
          <img style={{width:'100%',height:156,objectFit:'contain'}} alt="" src={picture(id,draft.clip,f.frame)}/>
          <span>{frameLabel(f)}</span>
        </Link>)}
      </div>}
      {!isLesson && <p>{draft.text}</p>}
      {evidence && <>
      {!!draft.local_observations?.length && isLesson && <div aria-label="抬高前后原画">
        <p>对齐冰面背景后，能看到髋部抬高再回落。点开原画可以查看冰鞋，接触情况仍需辨认。</p>
        <ul>{draft.local_observations.map((view,i)=><li key={view.index}>
          {['抬高前','抬高时','回落后'][i]}{' '}
          <Link to={practicePath(id,{frame:view.index,time:view.time,clip:draft.clip,revision:draft.revision})}>
            {view.label} · {view.time.toFixed(3)} 秒
          </Link>{draft.motion_review?.[view.label] && <> · AI 复看：{draft.motion_review[view.label]}</>}
        </li>)}</ul>
      </div>}
      {draft.stages?.length ? <ul style={{display:'grid',gap:8,paddingInlineStart:20}}>
        {draft.stages.map(({phase,observation,frames})=><li key={phase}>
          <strong>{({start:'较早画面',change:'变化对照',finish:'较晚画面'})[phase]}　</strong>{observation}{' '}
          {frames.map(f=><Link key={f.frame} className="secondary"
            to={practicePath(id,{...f,clip:draft.clip,revision:draft.revision})}>{frameLabel(f)}</Link>)}
        </li>)}
      </ul> : <p><strong>画面观察：</strong>{draft.observed}</p>}
      {(draft.frames.length>=2 || !!draft.frames[0]?.end) && <div style={{display:'grid',gridTemplateColumns:`repeat(${Math.min(3,draft.frames.length)},minmax(0,1fr))`,gap:8}}>
        {!samePictures && draft.frames.map(f=>f.frame!==undefined && <Link key={f.time} to={sourcePath({...draft,course:id},f)}>
          <img style={{width:'100%',height:132,objectFit:'contain'}} alt={frameLabel(f)} src={picture(id,draft.clip,f.frame)}/></Link>)}
        {draft.evidence_gaps?.length ? <p style={{gridColumn:'1/-1'}}>中间有画面看不清，请分别点开对应时刻。</p> :
        <button type="button" style={{gridColumn:'1/-1'}} className="secondary" onClick={()=>{
          const v=player.current?.video();
          if(!v?.videoWidth||!hasSourceTime(v,manifest)||!draft.frames.every(f=>linked(f)||f.frame===undefined&&f.receipt&&f.time>=0&&f.time<=v.duration)){
            setMessage('无法确认原片时间，请查看静帧。');return;
          }
          stopPreview.current();
          const rate=v.playbackRate;
          const end=Math.min(v.duration,Math.max(...draft.frames.map(f=>f.end ?? f.time+.4)));
          const tick=()=>{if(v.currentTime>=end){v.pause();player.current?.seek(end);}};
          const stop=()=>{v.removeEventListener('timeupdate',tick);v.removeEventListener('pause',stop);v.playbackRate=rate;stopPreview.current=()=>{};};
          stopPreview.current=stop;
          player.current?.seek(Math.max(0,draft.frames[0].time-.35));v.playbackRate=.5;
          v.addEventListener('timeupdate',tick);v.addEventListener('pause',stop);
          v.scrollIntoView({block:'nearest'});void v.play().catch(stop);
        }}><Play size={16}/>半速回看 {draft.frames.map(f=>f.label).join(' 至 ')}</button>}
      </div>}
      {draft.video_check && !draft.image_review && !draft.stages && <p><strong>视频与原图对照：</strong>{draft.video_check}</p>}
      {draft.comparison_frame && <Link className="secondary" to={practicePath(id, {
        ...draft.comparison_frame, clip:draft.clip, revision:draft.revision,
      })}><Play size={16}/>回看低姿候选 · {frameLabel(draft.comparison_frame)}</Link>}
      {draft.camera && <p><strong>下次拍摄：</strong>{draft.camera}</p>}
      {(draft.image_review || !!draft.video_observations?.length || !!draft.local_observations?.length) && <details>
        <summary style={{cursor:'pointer',minHeight:44,paddingBlock:10,fontWeight:600}}>视频原话与本机定位</summary>
        {draft.local_observations?.map(m=><p key={m.index}><strong>本机定位　</strong>
          <Link to={practicePath(id,{frame:m.index,time:m.time,clip:draft.clip,revision:draft.revision})}>
            原片 {m.time.toFixed(3)} 秒</Link>　{m.label}</p>)}
        {draft.video_observations?.map(({start,end,observation,rate,frames,segment})=><p key={`${segment}:${start}:${end}:${observation}`}>
          <strong>{rate === .5 ? '半速视频原话' : '原速视频原话'}　</strong>
          {start !== null && end !== null ? `${segment == null ? '片内' : '第 '+segment+' 段内'} ${start}–${end} 秒　` : ''}「{observation}」
          {frames?.map(f=><Link key={f.label} className="secondary"
            to={sourcePath({...draft,course:id},f)}>{frameLabel(f)}</Link>)}</p>)}
        {draft.video_checks?.map(({note,unconfirmed})=><p key={note}><strong>人工复看　</strong>{note}{unconfirmed && ` ${unconfirmed}`}</p>)}
        {draft.image_review && <p><strong>图片模型观察：</strong>{draft.image_review}</p>}
        <p>{draft.video_check}</p>
        <div role="group" aria-label="模型对照原画" style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          {draft.comparison_frames?.map(f=><Link key={f.frame} className="secondary"
            to={practicePath(id,{...f,clip:draft.clip,revision:draft.revision})}>
            <Play size={16}/>{frameLabel(f)}</Link>)}
        </div>
      </details>}
      </>}
      {draft.limitation&&<p><strong>无法判断：</strong>{draft.limitation}</p>}
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{draft.frames.map(frame=><Link className="secondary" key={frame.time}
        to={sourcePath({...draft,course:id},frame)}>
        {frame.label === draft.checkpoint ? '回看练法依据' : '回看观察依据'} · {frameLabel(frame)}</Link>)}</div>
      </details>

      {practice && !draft.historical && !draft.practice_unsafe && (adopted ? <p role="status">用户已采纳{current?.corrected ? '，练法已人工更正。' : '。'}</p> : (!isLesson || draft.drill) && <button type="button" className="primary" disabled={busy}
        onClick={()=>parentPin ? void write(async()=>{
          const {data: focus} = await apiClient.put<Advice>(api(id),{receipt:draft.receipt,index:draft.index,kind:draft.kind},{headers});
          setData(prev=>prev && {...prev,items:[{...focus,course:id,available:true},...prev.items.filter(item=>item.course!==id)]});
        },'练法已采纳。') : void enterParentMode()}><Save size={16}/>{parentPin ? '采纳为下次训练重点' : '进入家长模式后采纳'}</button>)}
    </section>}
    {!practice && !draft && firstObservations.length > 0 && <section aria-label="已收到的 AI 观察">
      {firstObservations.map(item=><div key={item.fingerprint}>
        <p><strong>{item.mode === 'video' ? '视频观察 · 模型描述待核对' : '图片观察'}</strong></p>
        {item.observations?.map(({observation, frames}, index)=><p key={index}>{observation}{' '}
          {frames.map(frame=><Link key={frame.time} className="secondary"
            to={frame.frame === undefined ? `/analysis/${id}?coach=${item.fingerprint}&at=${frame.time}` :
              practicePath(id,{...frame,frame:frame.frame,clip:item.clip,revision:item.revision})}>{frameLabel(frame)}</Link>)}</p>)}
      </div>)}
    </section>}
    {practice&&draft&&isLesson&&!draft.drill&&<p>现有画面不足以给出练法。</p>}
    {practice&&(!parentPin ? (!draft?.drill || draft.historical) && <button className="secondary" onClick={()=>void enterParentMode()}>进入家长模式</button> : <>
      {requested && <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <button className="primary" disabled={busy} onClick={async()=>{
          if (await write(()=>apiClient.put(api(id),requested,{headers}),'训练重点已保存。')) onRequestDone();
        }}><Save size={16}/>确认加入下次训练</button>
        <button className="secondary" disabled={busy} onClick={onRequestDone}>取消</button>
      </div>}
      {!current && !!data && !requested && !draft && !focus && <p>本课还没有训练重点。</p>}
      {data?.items.some(item=>!item.available) && <p>有一条旧建议已失效，暂不用于练习。</p>}
      {canConfirm&&(!currentAction||current?.historical)&&<Publish who={who} pin={parentPin} local={shareToday} locked={busy} clear={()=>onConfirm()}/>}
      {current?.historical ? <>
        <details><summary>历史采纳记录 · 仅供回看</summary>{!!current.disputed?.length && <p>家长已指出这条建议的画面依据有争议。</p>}<p>{current.text}</p>
          {current.frames.map(f=><Link key={f.time} to={sourcePath(current,f)}>{frameLabel(f)}</Link>)}
        </details>
        <button className="secondary" disabled={busy}
          onClick={()=>void write(()=>apiClient.delete(api(id),{headers}),'训练重点已撤回。')}><Undo2 size={16}/>撤回历史训练重点</button>
      </> : current && (currentAction ? <>
        <p><strong>{draft && draft.receipt !== current.receipt ? '已采纳的旧建议' : '已存训练重点'} · {originLabel(current)}</strong>　{current.text}</p>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{current.frames.map(frame=><Link className="secondary" key={frame.time} to={sourcePath(current,frame)}>回看 {frameLabel(frame)}</Link>)}</div>
        {canConfirm&&<Publish key={action+current.text} who={who} pin={parentPin} local={shareToday} locked={busy}
          clear={()=>onConfirm()} source={!current.disputed?.length&&!current.practice_unsafe?current:undefined}/>}
        <label>更正训练重点<textarea maxLength={240} value={correction ?? current.text} onChange={e=>setCorrection(e.target.value)}/></label>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          <button className="secondary" disabled={busy || !correction?.trim() || correction===current.text} onClick={async()=>{
            if (await write(()=>apiClient.put(api(id),{receipt:current.receipt,index:current.index,kind:current.kind,text:correction},{headers}),'更正已保存。')) setCorrection(undefined);
          }}><Save size={16}/>保存更正</button>
          <button className="secondary" disabled={busy} onClick={()=>void write(()=>apiClient.delete(api(id),{headers}),'训练重点已撤回。')}><Undo2 size={16}/>撤回训练重点</button>
        </div>
      </> : <details><summary>本课另一段已存训练重点</summary>
        <p>{current.text}</p>
        {current.frames.map(frame=><Link className="secondary" key={frame.time} to={sourcePath(current,frame)}>回看 {frameLabel(frame)}</Link>)}
      </details>)}
      {older.length>0 && <label>带入另一课的训练重点<select value={selectedOrigin} onChange={e=>{setOrigin(e.target.value);setMessage('');}}>
        <option value="">选择训练重点</option>{older.map(item=><option key={item.course} value={item.course}>{item.text}</option>)}
      </select></label>}
      {focus && <>
        <p><strong>上次训练 · {originLabel(focus)}：</strong>{focus.text}</p>
        <p>{focus.kind === 'ai' ? 'AI 观察' : '人工核对'}：{focus.observed}</p>{focus.limitation && <p>不能确认：{focus.limitation}</p>}
        <p>两段动作对照，不判断进步。</p>
        <label>本课核对帧<select value={choice} onChange={e=>{
          setChoice(e.target.value);const frame=data?.frames.find(f=>frameKey(f)===e.target.value);if(frame) navigate(practicePath(id,frame),{replace:true,state:{tab:'练法'}});
        }}><option value="">选择原片时刻</option>{saved && !data?.frames.some(f=>frameKey(f)===frameKey(saved)) &&
          <option value={frameKey(saved)}>已存时刻 · {frameLabel(saved)}</option>}
          {data?.frames.map(f=><option key={frameKey(f)} value={frameKey(f)}>{frameLabel(f)}</option>)}</select></label>
        <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}>
          <div><strong>上次原片</strong>{focus.frames.map(frame=><figure key={frame.time} style={{margin:'8px 0'}}>
            {frame.frame !== undefined && <img src={picture(focus.course,focus.clip,frame.frame)} alt={`上次 ${frameLabel(frame)}`} style={{width:'100%',display:'block'}}/>}
            <Link to={sourcePath(focus,frame)}>回看 {frameLabel(frame)}</Link>
          </figure>)}</div>
          <div><strong>本次原片</strong>{(chosen ?? saved) && (()=>{const f=(chosen ?? saved)!;return <figure style={{margin:'8px 0'}}>
            <img src={picture(id,f.clip,f.frame)} alt={`本次 ${frameLabel(f)}`} style={{width:'100%',display:'block'}}/>
            <Link className="secondary" to={practicePath(id,f)} state={{tab:'练法'}}>回看 {frameLabel(f)}</Link>
          </figure>;})()}</div>
        </div>
        <label><input type="checkbox" checked={completed} onChange={e=>setCompleted(e.target.checked)}/>这次已练</label>
        <label>本次复盘备注<textarea value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></label>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          <button className="primary" disabled={busy || !chosen} onClick={()=>chosen && void write(()=>saveFeedback(focus,chosen),
            '复盘已保存。',false)}><Save size={16}/>保存复盘</button>
          {saved && <button className="secondary" disabled={busy} onClick={()=>void write(download,'',false)}><Download size={16}/>导出本次复盘</button>}
        </div>
      </>}
    </>)}
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
  </section>;
}
