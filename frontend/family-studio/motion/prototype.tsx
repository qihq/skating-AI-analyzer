import { createRoot } from 'react-dom/client';
import { useCallback, useMemo, useState } from 'react';
import { ReferenceMotionPanel } from './ReferenceMotionPanel';
import { REFERENCE_CATALOG, loadReferenceMotion, phaseAt, type ReferencePhase, type ReferenceView } from './reference';
import type { ReferenceBodyMode } from './reference';
import './prototype.css';

const params = new URLSearchParams(location.search);
const assetBase = new URL('./motion/reference/v1', document.baseURI).href.replace(/\/+$/, '');

function StillView() {
  const view = (params.get('view') as ReferenceView) || 'side';
  const mode = (params.get('mode') as ReferenceBodyMode) || 'clothed';
  const time = Number(params.get('time') ?? '1.6');
  const rootRef = useCallback((root: HTMLDivElement | null) => {
    if (!root) return;
    root.innerHTML = '<canvas></canvas>';
    const canvas = root.querySelector('canvas') as HTMLCanvasElement;
    (async () => {
      try {
        const [{ rig, clip }, mod] = await Promise.all([
          loadReferenceMotion(assetBase, 'axel'),
          import('./figureScene'),
        ]);
        const scene = mod.createFigureScene({ canvas, rig, clip });
        scene.setView(view);
        scene.setBodyMode(mode);
        scene.setPose(time);
        // 等两帧让首帧真正画到画布，截图脚本据此判断就绪。
        requestAnimationFrame(() => requestAnimationFrame(() => {
          document.documentElement.dataset.motionReady = '1';
        }));
        window.addEventListener('beforeunload', () => scene.dispose());
      } catch (e) {
        root.innerHTML = `<p class="proto-error">阶段图渲染失败：${e instanceof Error ? e.message : String(e)}</p>`;
        document.documentElement.dataset.motionReady = 'error';
      }
    })();
  }, [view, mode, time]);
  return <div className="proto-still" ref={rootRef} />;
}

function Interactive() {
  const [request, setRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [log, setLog] = useState('等待操作');
  const [fallback, setFallback] = useState(false);
  const phases = useMemo(() => REFERENCE_CATALOG.axel.phases, []);
  const ask = (id: string, nonce: number) => {
    setRequest({ id, nonce });
  };
  const onPhase = (phase: ReferencePhase) => setLog(`当前阶段：${phase.id} ${phase.label}`);
  const onTime = (t: number) => {
    const phase = phaseAt({ phases }, t);
    setLog(`参考秒 ${t.toFixed(2)} · 第 ${Math.round(t * 60) + 1} 帧 · ${phase.label}${fallback ? ' · 阶段图降级' : ''}`);
  };
  return (
    <main className="proto">
      <header className="proto__head">
        <div>
          <h1>参考动作隔离原型 · 阿克塞尔跳</h1>
          <p>自包含 React + three 参考动作面板，不接入主线默认构建，不发外部请求。</p>
        </div>
        <span className="proto__badge">v31 隔离原型</span>
      </header>
      <div className="proto__grid">
        <ReferenceMotionPanel
          referenceId="axel"
          assetBase={assetBase}
          phaseRequest={request}
          onPhaseChange={onPhase}
          onTimeChange={onTime}
          onFallbackChange={setFallback}
        />
        <div className="proto__side">
          <section className="proto__card">
            <h2>阶段数据（供主线按同名对照）</h2>
            <p>主线只按同一个阶段 id 请求示范跳转；示范秒数、帧号与总时长比例不会套给原片。</p>
            <div className="proto__buttons">
              {phases.map((p, i) => (
                <button key={p.id} type="button" onClick={() => ask(p.id, Date.now() + i)}>
                  主线请求：{p.label}
                </button>
              ))}
            </div>
            <pre className="proto__log">{JSON.stringify(phases.map(p => ({ id: p.id, label: p.label, startSec: p.startSec, endSec: p.endSec })), null, 1)}</pre>
          </section>
          <section className="proto__card">
            <h2>状态</h2>
            <pre className="proto__log" data-testid="proto-log">{log}</pre>
            <p className="proto__stage-copy">默认暂停。打开面板后才加载 three 与 Axel 数据；离屏暂停，关闭释放 WebGL。浏览器禁用 WebGL 或图形上下文丢失时，画面区域换成同版阶段图与文字。</p>
          </section>
          <section className="proto__card">
            <h2>素材体积</h2>
            <p>三.js 代码块与动作数据同源加载；无 CDN。动作数据 axel.bin 74,416 字节，骨架 rig.json 4,935 字节，阶段图 18 张（每张 &lt; 120 KiB）。</p>
          </section>
        </div>
      </div>
    </main>
  );
}

const root = document.getElementById('root')!;
createRoot(root).render(params.get('still') === '1' ? <StillView /> : <Interactive />);
