import {useEffect, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Download, Save, Undo2} from 'lucide-react';
import {apiClient} from '@family/api/client';
import {useAppMode} from '@family/components/AppModeContext';
import {describeRequestError} from '@family/selfuse/selfuseCopy';

export type FocusSource = {receipt: string; index: number};
type Frame = {time: number; frame?: number; label?: string};
type SelectedFrame = Frame & {frame: number; clip: string; revision: string};
type Feedback = SelectedFrame & {completed: boolean; note: string};
type Focus = FocusSource & {course: string; available: true; text: string; observed: string; limitation: string;
  clip: string; frames: Frame[]; feedback?: Record<string, Feedback>};
type FocusData = {items: (Focus | {course: string; available: false})[]; frames: SelectedFrame[]; month: string};

const api = (id: string) => `/analysis/${id}/clip-review/focus`;
const picture = (id: string, clip: string, frame: number) => `/api/analysis/${id}/clip-review/${clip}/image/${frame}`;
const sourcePath = (focus: Focus, frame: Frame) => `/analysis/${focus.course}?coach=${focus.receipt}&at=${frame.time}`;
const practicePath = (id: string, frame: SelectedFrame) => `/analysis/${id}?${new URLSearchParams({clip:frame.clip,revision:frame.revision,frame:String(frame.frame)})}`;
const frameKey = (frame: SelectedFrame) => `${frame.clip}:${frame.revision}:${frame.frame}`;
const frameLabel = (frame: Frame) => `${frame.label ?? '原片'} · ${frame.time.toFixed(3)} 秒`;

export function TrainingFocus({id, requested, refresh, onRequestDone}: {id: string;
  requested?: FocusSource; refresh: number; onRequestDone: () => void}) {
  const {parentPin, enterParentMode} = useAppMode();
  const navigate = useNavigate();
  const [data, setData] = useState<FocusData>();
  const [origin, setOrigin] = useState('');
  const [correction, setCorrection] = useState<string>();
  const [choice, setChoice] = useState('');
  const [completed, setCompleted] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const focus = data?.items.find((item): item is Focus => item.available && item.course === origin);
  const current = data?.items.find((item): item is Focus => item.available && item.course === id);
  const older = data?.items.filter((item): item is Focus => item.available && item.course !== id) ?? [];
  const saved = focus?.feedback?.[id];
  const chosen = data?.frames.find(frame=>frameKey(frame)===choice);
  const headers = {'X-Parent-Pin': parentPin ?? ''};

  useEffect(()=>{
    if (!parentPin) {setData(undefined);return;}
    const controller = new AbortController();
    apiClient.get<FocusData>(api(id), {signal:controller.signal, headers:{'X-Parent-Pin':parentPin}})
      .then(({data})=>{if (!controller.signal.aborted) setData(data);})
      .catch(reason=>{if (!controller.signal.aborted) setError(describeRequestError(reason));});
    return ()=>controller.abort();
  },[id,parentPin,refresh,reload]);

  useEffect(()=>{
    setChoice(saved ? frameKey(saved) : '');setCompleted(!!saved?.completed);setNote(saved?.note ?? '');
  },[origin,saved?.clip,saved?.revision,saved?.frame,saved?.note,saved?.completed]);

  async function write(work: () => Promise<unknown>, success: string, refreshData = true) {
    setBusy(true);setError('');setMessage('');
    try {await work();if (refreshData) setReload(n=>n+1);setMessage(success);return true;}
    catch (reason) {setError(describeRequestError(reason));return false;}
    finally {setBusy(false);}
  }

  async function saveFeedback(source: Focus, frame: SelectedFrame) {
    const {data: feedback} = await apiClient.put<Feedback>(`${api(id)}/feedback`,
      {course:source.course,clip:frame.clip,revision:frame.revision,frame:frame.frame,completed,note},{headers});
    setData(prev=>prev && {...prev,items:prev.items.map(item=>item.available && item.course===source.course
      ? {...item,feedback:{...item.feedback,[id]:feedback}} : item)});
  }

  function download() {
    if (!focus || !saved || !data) return;
    const lines = [`${data.month} 冰上训练复盘`, '两段动作对照，不判断进步。', '', `下次训练：${focus.text}`,
      `人工核对：${focus.observed}`, `不能确认：${focus.limitation || '未记录'}`,
      ...focus.frames.map(frame=>`${frameLabel(frame)} ${location.origin}${sourcePath(focus,frame)}`),
      '', `本课：${frameLabel(saved)} ${location.origin}${practicePath(id,saved)}`, `练习：${saved.completed ? '已做' : '待做'}`,
      `复盘备注：${saved.note || '未记录'}`];
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/plain;charset=utf-8'}));
    const link = document.createElement('a'); link.href=url;link.download=`冰上训练复盘-${data.month}.txt`;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  return <section className="tool-pane" aria-label="下次训练重点">
    <h3>下次训练重点</h3>
    {!parentPin ? <button className="secondary" onClick={()=>void enterParentMode()}>进入家长模式</button> : <>
      {requested && <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <button className="primary" disabled={busy} onClick={async()=>{
          if (await write(()=>apiClient.put(api(id),requested,{headers}),'训练重点已保存。')) onRequestDone();
        }}><Save size={16}/>确认加入下次训练</button>
        <button className="secondary" disabled={busy} onClick={onRequestDone}>取消</button>
      </div>}
      {!current && !!data && !requested && <p>本课还没有训练重点。</p>}
      {data?.items.some(item=>!item.available) && <p>有一条旧建议已失效，暂不用于练习。</p>}
      {current && <>
        <p>{current.text}</p>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{current.frames.map(frame=><Link className="secondary" key={frame.time} to={sourcePath(current,frame)}>回看 {frameLabel(frame)}</Link>)}</div>
        <label>更正训练重点<textarea maxLength={240} value={correction ?? current.text} onChange={e=>setCorrection(e.target.value)}/></label>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          <button className="secondary" disabled={busy || !correction?.trim() || correction===current.text} onClick={async()=>{
            if (await write(()=>apiClient.put(api(id),{receipt:current.receipt,index:current.index,text:correction},{headers}),'更正已保存。')) setCorrection(undefined);
          }}><Save size={16}/>保存更正</button>
          <button className="secondary" disabled={busy} onClick={()=>void write(()=>apiClient.delete(api(id),{headers}),'训练重点已撤回。')}><Undo2 size={16}/>撤回训练重点</button>
        </div>
      </>}
      {older.length>0 && <label>带入另一课的训练重点<select value={origin} onChange={e=>{setOrigin(e.target.value);setMessage('');}}>
        <option value="">选择训练重点</option>{older.map(item=><option key={item.course} value={item.course}>{item.text}</option>)}
      </select></label>}
      {focus && <>
        <p>{focus.text}</p><p>人工核对：{focus.observed}</p>{focus.limitation && <p>不能确认：{focus.limitation}</p>}
        <p>两段动作对照，不判断进步。</p>
        <label>本课核对帧<select value={choice} onChange={e=>{
          setChoice(e.target.value);const frame=data?.frames.find(f=>frameKey(f)===e.target.value);if(frame) navigate(practicePath(id,frame),{replace:true});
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
            <Link className="secondary" to={practicePath(id,f)}>回看 {frameLabel(f)}</Link>
          </figure>;})()}</div>
        </div>
        <label><input type="checkbox" checked={completed} onChange={e=>setCompleted(e.target.checked)}/>这次已练</label>
        <label>本次复盘备注<textarea value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></label>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          <button className="primary" disabled={busy || !chosen} onClick={()=>chosen && void write(()=>saveFeedback(focus,chosen),
            '复盘已保存。',false)}><Save size={16}/>保存复盘</button>
          {saved && <button className="secondary" onClick={download}><Download size={16}/>导出本次复盘</button>}
        </div>
      </>}
    </>}
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
  </section>;
}
