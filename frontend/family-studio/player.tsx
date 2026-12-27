import {forwardRef, useImperativeHandle, useRef} from 'react';
import {Pause, Play, SkipBack, SkipForward, StepBack, StepForward, Volume2, VolumeX} from 'lucide-react';
import {useMediaController} from '@family/media/useMediaController';
import {VideoSurface} from '@family/media/VideoSurface';
import {MediaTimeline} from '@family/media/MediaTimeline';
import {formatTime} from '@family/media/formatTime';
import type {MediaManifest, MediaQuality} from '@family/media/types';
import type {IceMediaPlayerHandle} from '@family/media/IceMediaPlayer';

// 播放、画质与原帧定位沿用家庭版控制器。
export const StudioPlayer = forwardRef<IceMediaPlayerHandle, {manifest: MediaManifest; simple?:boolean; actions?: (node: HTMLDivElement|null)=>void}>(function StudioPlayer({manifest,simple,actions}, ref) {
  const c = useMediaController(manifest), s = c.state, video = useRef<HTMLVideoElement>(null);
  useImperativeHandle(ref, () => ({video: () => video.current, pause: c.pause, seek: (time, options) => {
    c.commitSeek(time); if (options?.play) void c.play();
  }}), [c]);
  const at = s.previewTime ?? s.currentTime;
  return <section className="ice-media-player studio-player" aria-label="原片播放器">
    <VideoSurface ref={video} controller={c} manifest={manifest}/>
    {actions&&<div className="action-dock" ref={actions}/>}
    <div className="transport">
      <div className="transport-time"><b>{formatTime(at)}</b><span>／ {formatTime(s.duration)}</span>{s.buffering && <small role="status">正在缓冲…</small>}</div>
      <MediaTimeline currentTime={s.currentTime} previewTime={s.previewTime} buffered={s.buffered} duration={s.duration} onCommit={c.commitSeek} onPreview={c.previewSeek}/>
      <div className="transport-row"><button className="transport-play" aria-label={s.paused?'播放':'暂停'} title={s.paused?'播放':'暂停'} onClick={c.togglePlay}>{s.paused?<Play/>:<Pause/>}</button>
        {!simple&&<><button aria-label="后退五秒" title="后退五秒" onClick={()=>c.commitSeek(at-5)}><SkipBack size={17}/><small>5s</small></button>
        <button aria-label="前进五秒" title="前进五秒" onClick={()=>c.commitSeek(at+5)}><small>5s</small><SkipForward size={17}/></button></>}
        <button aria-label={s.muted?'取消静音':'静音'} title={s.muted?'取消静音':'静音'} onClick={()=>c.setMuted(!s.muted)}>{s.muted?<VolumeX/>:<Volume2/>}</button>
        {!simple&&<><select aria-label="播放速度" value={s.playbackRate} onChange={e=>c.setPlaybackRate(Number(e.target.value))}>{[.5,.75,1,1.25,1.5,2].map(v=><option key={v} value={v}>{v} 倍</option>)}</select>
        <select aria-label="播放画质" value={s.quality} onChange={e=>void c.setQuality(e.target.value as MediaQuality)}>{c.availableQualities.map(q=><option key={q} value={q}>{q==='auto'?'自动画质':q==='original'?'原画':q}</option>)}</select></>}
      </div>
      {!simple && s.sourceFrame && s.timingStatus==='exact' && <div className="transport-row"><button aria-label="上一原帧" title="上一原帧" onClick={()=>c.stepSourceFrame(-1)}><StepBack/></button><span>原帧 {s.sourceFrame.sourceFrameIndex}</span><button aria-label="下一原帧" title="下一原帧" onClick={()=>c.stepSourceFrame(1)}><StepForward/></button></div>}
      {!simple && s.timingWarning && <small className="timing-note">{s.timingStatus==='approximate_legacy'?'旧记录的逐帧时间为估算值。':'这段视频没有逐帧时间表。'}</small>}
      {s.error && <p role="alert">视频暂时无法播放，请检查连接或更换画质。</p>}
    </div>
  </section>;
});
