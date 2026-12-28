import {forwardRef, useImperativeHandle, useRef,useState,useMemo,useEffect} from 'react';
import type {FilmTrack} from '@family/selfuse/ClipReview';
import {hasSourceTime} from '@family/selfuse/selfuseCopy';
import {Maximize,PersonStanding,Repeat2,Scissors,Pause, Play, SkipBack, SkipForward, StepBack, StepForward, Volume2, VolumeX} from 'lucide-react';
import {useMediaController} from '@family/media/useMediaController';
import {VideoSurface} from '@family/media/VideoSurface';
import {MediaTimeline} from '@family/media/MediaTimeline';
import {formatTime} from '@family/media/formatTime';
import type {MediaManifest, MediaQuality} from '@family/media/types';
import type {IceMediaPlayerHandle} from '@family/media/IceMediaPlayer';

function tickLabel(t:number,duration:number){
  if(duration>=60)return formatTime(t);
  return Number(t.toFixed(2))+'s';
}
function Filmstrip({track,c}:{track?:FilmTrack;c:ReturnType<typeof useMediaController>}){
  const {duration,currentTime,previewTime,buffered}=c.state;
  const frames=useMemo(()=>{
    const visible=track?.frames.filter(f=>f.time<=duration)??[];
    if(visible.length<=12)return visible;
    return Array.from({length:12},(_,i)=>visible[Math.round(i*(visible.length-1)/11)]);
  },[track,duration]);
  const [missing,mark]=useState<string[]>([]);
  const usable=frames.filter(f=>!missing.includes(f.image));
  const pct=(t:number)=>Math.min(100,Math.max(0,t/(duration||1)*100))+'%';
  const nearest=previewTime==null?null:usable.reduce<typeof usable[number]|null>((best,f)=>!best||Math.abs(f.time-previewTime)<Math.abs(best.time-previewTime)?f:best,null);
  const range=track?.range;
  return <div className="filmstrip">
    <div className="film-bed" aria-label={track?.frames.filter(f=>f.stage).map(f=>f.stage+' · '+f.time.toFixed(3)+' 秒').join('，')} role="img">
      {usable.map((f,i)=>{
        const left=i?(usable[i-1].time+f.time)/2:Math.max(0,f.time-(usable[1]?.time-f.time||.5)/2);
        const right=i+1<usable.length?(f.time+usable[i+1].time)/2:f.time+(f.time-usable[i-1]?.time||.5)/2;
        return <img key={f.index} src={f.image} alt="" onError={()=>mark(old=>old.concat(f.image))}
          style={{left:pct(left),width:pct(Math.min(duration,right)-left)}}/>;
      })}
      {range&&<b style={{left:pct(range[0]),width:pct(range[1]-range[0])}}/>}
      {track?.frames.filter(f=>f.stage).map(f=><i key={f.index} style={{left:pct(f.time)}} title={f.stage}/>)}
      <em style={{left:pct(previewTime??currentTime)}}/>
    </div>
    {nearest&&<output style={{left:'clamp(58px,'+pct(previewTime!)+',100% - 58px)'}}>
      <img alt="" src={nearest.image}/>{nearest.stage||'F'+(nearest.index+1)} · {nearest.time.toFixed(3)} 秒</output>}
    <MediaTimeline currentTime={currentTime} previewTime={previewTime} buffered={buffered} duration={duration} onCommit={c.commitSeek} onPreview={c.previewSeek} onCancel={c.cancelPreview}/>
    <div className="ruler">{[0,1,2,3,4].map(k=><span key={k}>{tickLabel(k*duration/4,duration)}</span>)}</div>
  </div>;
}

// 播放、画质与原帧定位沿用家庭版控制器。
export const StudioPlayer = forwardRef<IceMediaPlayerHandle, {manifest: MediaManifest; simple?:boolean;track?:FilmTrack;openTool?:(fn:()=>void)=>void; actions?: (node: HTMLDivElement|null)=>void}>(function StudioPlayer({manifest,simple,actions,track,openTool}, ref) {
  const c = useMediaController(manifest), s = c.state, video = useRef<HTMLVideoElement>(null);
  const [loop,repeat]=useState(false),[notice,tell]=useState('');
  const range=track?.range;
  const mapped=()=>!!video.current?.videoWidth&&hasSourceTime(video.current,manifest);
  useEffect(()=>{repeat(false);tell('')},[track?.scope,s.quality]);
  useEffect(()=>{
    const v=video.current;
    if(!v||!loop||!range)return;
    let handle:number|undefined;
    const replay=()=>{
      if(!v.seeking&&v.currentTime>=range[1]&&(!v.paused||v.ended)){
        const ended=v.ended;c.commitSeek(range[0]);if(ended)void c.play();
      }
    };
    const frame=()=>{replay();handle=v.requestVideoFrameCallback(frame)};
    if(typeof v.requestVideoFrameCallback==='function')handle=v.requestVideoFrameCallback(frame);
    else v.addEventListener('timeupdate',replay);
    v.addEventListener('ended',replay);
    return()=>{
      if(handle!==undefined)v.cancelVideoFrameCallback(handle);
      v.removeEventListener('timeupdate',replay);v.removeEventListener('ended',replay);
    };
  },[loop,range,c.commitSeek,c.play]);
  function toggleLoop(){
    if(loop){repeat(false);return}
    if(!range||!mapped()||range[1]>s.duration||range[0]>=range[1]){tell('缺少已核对的动作起止时间。');return}
    tell('');repeat(true);c.commitSeek(range[0]);void c.play();
  }
  async function fullscreen(){
    const v=video.current as (HTMLVideoElement&{webkitEnterFullscreen?:()=>void})|null;
    try{if(v?.requestFullscreen)await v.requestFullscreen();else if(v?.webkitEnterFullscreen)v.webkitEnterFullscreen();else throw Error()}
    catch{tell('这台设备暂不支持视频全屏。')}
  }
  useImperativeHandle(ref, () => ({video: () => video.current, pause: c.pause, seek: (time, options) => {
    repeat(false);c.commitSeek(time); if (options?.play) void c.play();
  }}), [c]);
  const at = s.previewTime ?? s.currentTime;
  return <section className="ice-media-player studio-player" aria-label="原片播放器">
    <VideoSurface ref={video} controller={c} manifest={manifest}/>
    {actions&&<div className="action-dock" ref={actions}/>}
    <div className="transport">
      <div className="transport-time"><b>{formatTime(at)}</b><span>／ {formatTime(s.duration)}</span>{s.buffering && <small role="status">正在缓冲…</small>}</div>
      {!simple?<Filmstrip c={c} track={mapped()?track:undefined}/>:<MediaTimeline currentTime={s.currentTime} previewTime={s.previewTime} buffered={s.buffered} duration={s.duration} onCommit={c.commitSeek} onPreview={c.previewSeek} onCancel={c.cancelPreview}/>}
      <div className="transport-row"><button className="transport-play" aria-label={s.paused?'播放':'暂停'} title={s.paused?'播放':'暂停'} onClick={c.togglePlay}>{s.paused?<Play/>:<Pause/>}</button>
        {!simple&&<><button aria-label="后退五秒" title="后退五秒" onClick={()=>c.commitSeek(at-5)}><SkipBack size={17}/><small>5s</small></button>
        <button aria-label="前进五秒" title="前进五秒" onClick={()=>c.commitSeek(at+5)}><small>5s</small><SkipForward size={17}/></button></>}
        <button aria-label={s.muted?'取消静音':'静音'} title={s.muted?'取消静音':'静音'} onClick={()=>c.setMuted(!s.muted)}>{s.muted?<VolumeX/>:<Volume2/>}</button>
        {!simple&&<><select aria-label="播放速度" value={s.playbackRate} onChange={e=>c.setPlaybackRate(Number(e.target.value))}>{[.5,.75,1,1.25,1.5,2].map(v=><option key={v} value={v}>{v} 倍</option>)}</select>
        <select aria-label="播放画质" value={s.quality} onChange={e=>void c.setQuality(e.target.value as MediaQuality)}>{c.availableQualities.map(q=><option key={q} value={q}>{q==='auto'?'自动画质':q==='original'?'原画':q}</option>)}</select></>}
      </div>
      {!simple && s.sourceFrame && s.timingStatus==='exact' && <div className="transport-row step-row"><button aria-label="上一原帧" title="上一原帧" onClick={()=>c.stepSourceFrame(-1)}><StepBack/></button><span>原帧 {s.sourceFrame.sourceFrameIndex}</span><button aria-label="下一原帧" title="下一原帧" onClick={()=>c.stepSourceFrame(1)}><StepForward/></button></div>}
      {!simple&&<div className="review-tools">
        <button onClick={toggleLoop} aria-pressed={loop}><Repeat2/>{loop?'取消循环':'循环'}</button>
        <button onClick={()=>track?.openPose?openTool?.(track.openPose):tell('这段动作没有可显示的采样骨架。')}><PersonStanding/>骨架</button>
        <button onClick={()=>track?.openRange?openTool?.(track.openRange):tell('请先在证据页准备原帧。')}><Scissors/>调范围</button>
        <button aria-label="全屏" title="全屏" onClick={fullscreen}><Maximize/></button>
      </div>}
      {!simple&&track&&s.duration>0&&!mapped()&&<small>当前画质没有可靠的原片时间，只显示刻度。</small>}
      {notice&&<small role="status">{notice}</small>}
      {!simple && s.timingWarning && <small className="timing-note">{s.timingStatus==='approximate_legacy'?'旧记录的逐帧时间为估算值。':'这段视频没有逐帧时间表。'}</small>}
      {s.error && <p role="alert">视频暂时无法播放，请检查连接或更换画质。</p>}
    </div>
  </section>;
});
