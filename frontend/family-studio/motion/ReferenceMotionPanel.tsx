import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FigureScene } from './figureScene';
import {
  AXEL_PHASES,
  REFERENCE_CATALOG,
  findReferencePhase,
  loadReferenceMotion,
  phaseAt,
  phaseImageUrl,
  type MotionClip,
  type ReferenceBodyMode,
  type ReferencePhase,
  type ReferenceView,
} from './reference';
import './motion.css';

export interface ReferencePhaseRequest {
  id: string;
  nonce: number;
}

export interface ReferenceMotionPanelProps {
  referenceId?: string;
  assetBase?: string;
  className?: string;
  initialView?: ReferenceView;
  initialBodyMode?: ReferenceBodyMode;
  /** 主线请求跳到某个同名阶段时递增 nonce；只跳到示范自身，不动原片。 */
  phaseRequest?: ReferencePhaseRequest | null;
  onPhaseChange?: (phase: ReferencePhase) => void;
  onTimeChange?: (timeSec: number) => void;
  onFallbackChange?: (fallback: boolean) => void;
}

const VIEW_LABELS: Record<ReferenceView, string> = { front: '前', side: '侧', back: '后' };
const SPEEDS = [0.25, 0.5, 1];
const PHASE_HINTS: Record<string, string> = {
  approach: '沿冰面助滑进入',
  crouch: '下蹲蓄力',
  takeoff: '蹬冰离起',
  rotation: '腾空转体',
  landing: '落冰缓冲',
  exit: '滑出',
};

function timeText(t: number) {
  return t.toFixed(2);
}

export function ReferenceMotionPanel({
  referenceId = 'axel',
  assetBase,
  className = '',
  initialView = 'side',
  initialBodyMode = 'clothed',
  phaseRequest = null,
  onPhaseChange,
  onTimeChange,
  onFallbackChange,
}: ReferenceMotionPanelProps) {
  const entry = REFERENCE_CATALOG[referenceId] ?? REFERENCE_CATALOG.axel;
  const base = assetBase ?? entry.assetBase;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<FigureScene | null>(null);
  const clipRef = useRef<MotionClip | null>(null);
  const timeRef = useRef(0);
  const lastUiRef = useRef(0);
  const lastPhaseRef = useRef(entry.phases[0].id);
  const lastRequestNonceRef = useRef<number | null>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [errorText, setErrorText] = useState('');
  const [phases, setPhases] = useState<ReferencePhase[]>(entry.phases.length ? entry.phases : AXEL_PHASES);
  const [timeUi, setTimeUi] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState<ReferenceView>(initialView);
  const [bodyMode, setBodyMode] = useState<ReferenceBodyMode>(initialBodyMode);
  const [visible, setVisible] = useState(true);
  const [scrubbing, setScrubbing] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const resumeAfterScrub = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  const bodyRef = useRef(bodyMode);
  viewRef.current = view;
  bodyRef.current = bodyMode;

  const activePhase = useMemo(() => phaseAt({ phases }, timeUi), [phases, timeUi]);
  const endSec = clipRef.current?.displayEndSec ?? entry.phases[entry.phases.length - 1].endSec;

  const emitTime = useCallback((t: number, force = false) => {
    const clip = clipRef.current;
    const phase = phaseAt({ phases: clip?.phases ?? phases }, t);
    onTimeChange?.(t);
    if (force || phase.id !== lastPhaseRef.current) {
      lastPhaseRef.current = phase.id;
      onPhaseChange?.(phase);
    }
  }, [onPhaseChange, onTimeChange, phases]);

  // 进入可见区域才初始化；离屏暂停。关闭时释放。
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(entries => {
      const entryNow = entries[0];
      setVisible(!!entryNow?.isIntersecting);
    }, { threshold: 0.05 });
    io.observe(el);
    const onVisibility = () => { if (document.hidden) setVisible(false); else setVisible(true); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVisibility); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let created: FigureScene | null = null;
    setStatus('loading');
    setErrorText('');
    (async () => {
      try {
        const [{ rig, clip }, mod] = await Promise.all([
          loadReferenceMotion(base, referenceId),
          import('./figureScene'),
        ]);
        if (cancelled) return;
        clipRef.current = clip;
        setPhases(clip.phases);
        const canvas = canvasRef.current;
        if (!canvas) throw new Error('画布不可用');
        try {
          created = mod.createFigureScene({
            canvas,
            rig,
            clip,
            onContextLost: () => {
              if (cancelled) return;
              setStatus('fallback');
              setPlaying(false);
            },
          });
        } catch {
          if (!cancelled) { setStatus('fallback'); setPlaying(false); }
          return;
        }
        if (cancelled) { created.dispose(); return; }
        sceneRef.current = created;
        created.setView(viewRef.current);
        created.setBodyMode(bodyRef.current);
        created.setPose(timeRef.current);
        setStatus('ready');
      } catch (e) {
        if (!cancelled) {
          setStatus('error');
          setErrorText(e instanceof Error ? e.message : String(e));
        }
      }
    })();
    return () => {
      cancelled = true;
      created?.dispose();
      if (sceneRef.current === created) sceneRef.current = null;
    };
  }, [base, referenceId, attempt]);

  useEffect(() => { sceneRef.current?.setView(view); }, [view]);
  useEffect(() => { sceneRef.current?.setBodyMode(bodyMode); }, [bodyMode]);
  useEffect(() => { setImageBroken(false); }, [activePhase.id, view, base]);

  useEffect(() => {
    onFallbackChange?.(status === 'fallback');
  }, [status, onFallbackChange]);

  const seek = useCallback((t: number, force = true) => {
    const clip = clipRef.current;
    const clamped = Math.max(0, Math.min(clip?.displayEndSec ?? endSec, t));
    timeRef.current = clamped;
    setTimeUi(clamped);
    sceneRef.current?.setPose(clamped);
    lastUiRef.current = performance.now();
    emitTime(clamped, force);
  }, [emitTime, endSec]);

  // 播放循环：只有可见、正在播放、三维就绪时才逐帧推进。
  useEffect(() => {
    if (status !== 'ready' || !playing || !visible || scrubbing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const clip = clipRef.current;
      if (!clip) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      let t = timeRef.current + dt * speed;
      if (t >= clip.displayEndSec) {
        t = clip.displayEndSec;
        timeRef.current = t;
        sceneRef.current?.setPose(t);
        setTimeUi(t);
        emitTime(t, true);
        setPlaying(false);
        return;
      }
      timeRef.current = t;
      sceneRef.current?.setPose(t);
      const phaseNow = phaseAt({ phases: clip.phases }, t);
      if (phaseNow.id !== lastPhaseRef.current || now - lastUiRef.current > 90) {
        lastUiRef.current = now;
        setTimeUi(t);
        if (phaseNow.id !== lastPhaseRef.current) emitTime(t, true);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [status, playing, visible, speed, scrubbing, emitTime]);

  const togglePlay = useCallback(() => {
    if (status !== 'ready' && status !== 'fallback') return;
    setPlaying(p => {
      if (p) return false;
      if (timeRef.current >= endSec - 0.001) seek(0, true);
      return true;
    });
  }, [status, endSec, seek]);

  const jumpToPhase = useCallback((phaseId: string) => {
    const phase = findReferencePhase(referenceId, phaseId) ?? phases.find(p => p.id === phaseId);
    if (!phase) return;
    setPlaying(false);
    seek(phase.startSec, true);
  }, [referenceId, phases, seek]);

  useEffect(() => {
    if (!phaseRequest || phaseRequest.nonce === lastRequestNonceRef.current) return;
    lastRequestNonceRef.current = phaseRequest.nonce;
    jumpToPhase(phaseRequest.id);
  }, [phaseRequest?.nonce, phaseRequest?.id, jumpToPhase]);

  const onScrubDown = useCallback(() => {
    if (status === 'ready' || status === 'fallback') {
      resumeAfterScrub.current = playing;
      setScrubbing(true);
      if (playing) setPlaying(false);
    }
  }, [status, playing]);
  const onScrubUp = useCallback(() => {
    setScrubbing(false);
    if (resumeAfterScrub.current) { resumeAfterScrub.current = false; setPlaying(true); }
  }, []);

  const fallback = status === 'fallback';
  const showCanvas = status === 'ready' || status === 'loading';
  const currentFrame = Math.min(clipRef.current?.frames ? clipRef.current.frames - 1 : 174, Math.round(timeUi * (clipRef.current?.fps ?? 60)));
  const phaseLabel = activePhase?.label ?? phases[0]?.label ?? '';
  const fallbackSrc = activePhase ? phaseImageUrl(base, activePhase.id, view) : '';

  return (
    <section className={`motion-ref ${className}`.trim()} aria-label="Booca 人工参考动画｜动作示意">
      <header className="motion-ref__head">
        <div className="motion-ref__title">
          <span className="motion-ref__credit">Booca 人工参考动画｜动作示意</span>
          <h3>阿克塞尔跳 · 参考阶段</h3>
        </div>
        <span className="motion-ref__phase" aria-live="polite">{phaseLabel}</span>
      </header>

      <div className="motion-ref__stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          className="motion-ref__canvas"
          style={{ display: showCanvas ? 'block' : 'none' }}
          aria-label="Booca 参考动作三维示意"
        />
        {fallback && (
          <div className="motion-ref__fallback" role="status">
            {!imageBroken && fallbackSrc ? (
              <img
                src={fallbackSrc}
                alt={`${phaseLabel}阶段图（${VIEW_LABELS[view]}视）`}
                onError={() => setImageBroken(true)}
              />
            ) : (
              <div className="motion-ref__fallback-text">
                <b>{phaseLabel}</b>
                <span>当前设备或网络无法显示阶段图，仍可切换阶段与时间查看文字说明。</span>
              </div>
            )}
            <p className="motion-ref__fallback-note">
              {imageBroken ? '三维与阶段图暂不可用。' : '当前设备无法显示三维动作，已换成同版阶段图。'}
              {PHASE_HINTS[activePhase?.id ?? ''] ? ` ${phaseLabel}：${PHASE_HINTS[activePhase.id]}。` : ''}
            </p>
          </div>
        )}
        {status === 'loading' && (
          <div className="motion-ref__loading" role="status">正在准备参考动作…</div>
        )}
        {status === 'error' && (
          <div className="motion-ref__error" role="alert">
            <b>参考动作暂时打不开</b>
            <span>{errorText || '素材没有加载成功，请稍后再试。'}</span>
            <button type="button" onClick={() => setAttempt(a => a + 1)}>重新加载</button>
          </div>
        )}
      </div>

      <div className="motion-ref__transport">
        <button
          type="button"
          className="motion-ref__play"
          onClick={togglePlay}
          disabled={status === 'loading' || status === 'error'}
          aria-label={playing ? '暂停参考动画' : '播放参考动画'}
        >
          {playing ? '暂停' : '播放'}
        </button>
        <label className="motion-ref__scrub">
          <span className="motion-ref__sr">参考时间</span>
          <input
            type="range"
            min={0}
            max={endSec}
            step={0.01}
            value={Math.min(endSec, timeUi)}
            onPointerDown={onScrubDown}
            onPointerUp={onScrubUp}
            onPointerCancel={onScrubUp}
            onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') setPlaying(false); }}
            onChange={e => seek(Number(e.target.value))}
            aria-label="参考时间（秒）"
            aria-valuetext={`${timeText(timeUi)} 参考秒，${phaseLabel}`}
          />
        </label>
        <span className="motion-ref__clock" aria-hidden="true">
          <b>{timeText(timeUi)}</b> / {timeText(endSec)} 参考秒
          <small>第 {currentFrame + 1} 帧</small>
        </span>
      </div>

      <div className="motion-ref__rows">
        <div className="motion-ref__row" role="group" aria-label="参考动画慢放速度">
          <span className="motion-ref__row-label">慢放</span>
          <div className="motion-ref__seg">
            {SPEEDS.map(s => (
              <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)} aria-label={s === 1 ? '原速播放' : `${s} 倍慢放`}>
                {s === 1 ? '原速' : `${s}×`}
              </button>
            ))}
          </div>
        </div>
        <div className="motion-ref__row" role="group" aria-label="参考动画视角">
          <span className="motion-ref__row-label">视角</span>
          <div className="motion-ref__seg">
            {(['front', 'side', 'back'] as ReferenceView[]).map(v => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
                {VIEW_LABELS[v]}
              </button>
            ))}
          </div>
        </div>
        <div className="motion-ref__row" role="group" aria-label="参考动画人物显示">
          <span className="motion-ref__row-label">人物</span>
          <div className="motion-ref__seg">
            <button type="button" aria-pressed={bodyMode === 'clothed'} onClick={() => setBodyMode('clothed')}>穿衣简模</button>
            <button type="button" aria-pressed={bodyMode === 'skeleton'} onClick={() => setBodyMode('skeleton')}>骨骼</button>
          </div>
        </div>
      </div>

      <div className="motion-ref__phases" role="group" aria-label="参考阶段跳转">
        {phases.map(phase => (
          <button
            key={phase.id}
            type="button"
            aria-pressed={activePhase?.id === phase.id}
            onClick={() => jumpToPhase(phase.id)}
            title={`${phase.label} · ${phase.startSec.toFixed(2)}–${phase.endSec.toFixed(2)} 参考秒`}
          >
            <span>{phase.label}</span>
            <small>{phase.startSec.toFixed(2)}s</small>
          </button>
        ))}
      </div>

      <footer className="motion-ref__foot">
        <p>来源：Booca All Sports（CC BY 4.0，动作与骨骼数据经转换）。此动画只作动作示意，不驱动原片、识别或评价。</p>
        <details>
          <summary>来源与许可</summary>
          <p>
            动作数据取自 Booca All Sports 的 <code>ek_axel.bin</code>，关节名称与静止位移取自 <code>muskel.glb</code>，均为 CC BY 4.0；人体外观为本项目自绘简模。署名：Booca 人工参考动画｜动作示意。
          </p>
          <p><a href={`${base}/ATTRIBUTION.md`} target="_blank" rel="noreferrer">完整署名与来源</a></p>
        </details>
      </footer>
    </section>
  );
}

export default ReferenceMotionPanel;
