import { createRoot } from 'react-dom/client';
import { useMemo, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AppModeProvider } from '@family/components/AppModeContext';
import { apiClient, type AnalysisDetail, type MediaManifest } from '@family/api/client';
import type { State } from '@family/selfuse/review-model';
import { StudioReview, type ReferenceReviewContext } from '../studio-review';
import { ReferenceMotionPanel } from './ReferenceMotionPanel';
import { AXEL_PHASES, type ReferencePhase } from './reference';
import '../records.css';
import '@family/media/media-player.css';
import '../studio.css';
import '../review.css';
import '../transport.css';
import '../family.css';
import './studio-prototype.css';

const COURSE_ID = 'proto-demo';
const BASE = `/analysis/${COURSE_ID}/clip-review`;
const CLIP_BASE = `${BASE}/take`;
const NO_LANDING = new URLSearchParams(window.location.search).has('no-landing');
const assetBase = new URL('./motion/reference/v1', document.baseURI).href.replace(/\/+$/, '');

const frameBoxes: [number, number, number, number][] = [
  [104, 120, 172, 266],
  [204, 114, 272, 262],
  [304, 126, 372, 274],
  [404, 114, 472, 262],
];
const SAMPLE_POSE_IDS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28] as const;
function poseFor(box: [number, number, number, number]) {
  const [x, y, r, b] = box;
  const w = r - x, h = b - y;
  const at = (fx: number, fy: number, id: number) => ({ id, x: x + w * fx, y: y + h * fy, visibility: 0.92 });
  const landmarks = [
    at(.42, .32, 11), at(.58, .32, 12), at(.22, .38, 13), at(.78, .38, 14),
    at(.10, .48, 15), at(.90, .48, 16), at(.40, .58, 23), at(.60, .58, 24),
    at(.34, .76, 25), at(.66, .76, 26), at(.32, .94, 27), at(.68, .94, 28),
  ];
  const visible = new Set<number>(SAMPLE_POSE_IDS);
  const connections: [number, number][] = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [23, 25], [25, 27], [12, 24], [24, 26], [26, 28], [11, 12], [23, 24]];
  return {
    status: 'review_required', reason: 'target_attribution_requires_visual_review', landmarks, connections,
    skeleton_state: {
      wired: true, complete: true, aligned: true, coach_ready: true, connections: connections.length,
      limbs: {
        arms: { left: { complete: visible.has(15) }, right: { complete: visible.has(16) } },
        legs: { left: { complete: visible.has(27), foot: false }, right: { complete: visible.has(28), foot: false } },
        torso: true,
      },
    },
  };
}

const timeline = {
  timestamp_status: 'exact',
  frames: Array.from({ length: 96 }, (_, i) => ({ source_frame_index: i, pts_sec: i / 24, duration_sec: 1 / 24, status: 'exact' })),
};
const frames = frameBoxes.map((box, i) => ({
  seek_time: i, playback_time: i, width: 640, height: 360,
  candidates: [[...box, 0.95]], source_pts: i * 12288, source_time_base: '1/12288', source_frame_index: i * 24, image_sha256: `proto-frame-${i}`,
}));
const rows = frameBoxes.map(box => ({ status: 'associated', reason: '', box: [...box, 0.95], source: 'yolo', segment: 'one', pose: poseFor(box) }));
const manualStory: Record<string, number> = NO_LANDING ? { takeoff: 0 } : { takeoff: 0, landing: 2 };
let state: State = {
  active: 'take',
  discovery_complete: true,
  clips: {
    take: {
      key: 'take', window: [0, 4], anchor: 1, frames,
      annotations: {}, review_range: [0, 2], active_revision: 'one',
      review_rows: { one: rows },
      revisions: { one: { choice: { index: 1, candidate: 0, box: [...frameBoxes[1], 0.95] }, rows, association_version: 'source-pts-guided-v31', guided: true, saved_review_range: [0, 2] } },
      jump_attempts: [{ start: 0, end: 2, peak: 1 }], motion_frames: [0, 1, 2],
      motion_marks: [{ index: 1, label: '动作候选最高点', time: 1.0, clip_time: 1.0 }],
      jump_story_manual: { one: manualStory },
      jump_sequences: { one: { '0:2': {
        image: 'seq', coach_image: 'seq', size: [640, 360], continuous_identity: true,
        indexes: [0, 1, 2],
        figures: [
          { index: 0, point: [138, 175], target_status: 'associated' },
          { index: 1, point: [238, 170], target_status: 'associated' },
          { index: 2, point: [338, 188], target_status: 'manual_keyframe' },
        ],
      } } },
    } as unknown as State['clips'][string],
  },
};

const previewBase = {
  fingerprint: 'proto-fp', range: [0, 2], recipient: '本地示例收件方（不会外发）', model: '本地示例模型',
  request_fen: 0, budget_fen: 0, reserved_fen: 0, used_calls: 0, remaining_calls: 0,
  saved: null, checks: {}, accounting: 'prototype_local_only', retry_available: false, day: null,
};
const previewVideo = {
  time: 0, end: 2, duration: 2, rate: 1, sha: 'proto-video',
  url: `/api${CLIP_BASE}/coach/video/scope.mp4`, crop: [40, 90, 240, 290],
  targets: [{ evidence_id: 'F2', clip_time: 1, target: { box: [...frameBoxes[1]], method: 'associated', source: 'yolo' } }],
};
const previewStill = {
  sha: 'proto-still', url: `/api${CLIP_BASE}/image/1`, index: 1, evidence_id: 'F2', time: 1, clip_time: 1,
  target: { box: [...frameBoxes[1]], method: 'associated', source: 'yolo' }, image_size: [640, 360],
  points: { source: '同帧骨架', columns: '关节,坐标', values: poseFor(frameBoxes[1]).landmarks.filter(p => [15, 16, 23, 24, 25, 26, 27, 28].includes(p.id)).map(p => [String(p.id), `${Math.round(p.x)},${Math.round(p.y)}`]) },
};
const previews: Record<string, unknown> = {
  video: { ...previewBase, status: 'ready', lesson_model: '本地示例模型', fingerprint: 'proto-fp-video', video: previewVideo, videos: [previewVideo], coverage: [{ segment: 1, time: 0, end: 2, status: 'confirmed', range: [0, 2] }], pictures: [], history: [] },
  still_images: { ...previewBase, status: 'ready', fingerprint: 'proto-fp-stills', video: null, videos: [], coverage: [], pictures: [previewStill], history: [] },
  technical: { ...previewBase, status: 'ready', fingerprint: 'proto-fp-tech', video: null, videos: [], coverage: [], pictures: [], technical: { frames: [], gaps: [], unavailable: [] }, history: [] },
};

function ok(config: any, data: unknown, status = 200) {
  return { data, status, statusText: 'OK', headers: {}, config, request: {} };
}

apiClient.defaults.adapter = async config => {
  const rawUrl = String(config.url ?? '');
  const url = rawUrl.startsWith('http') ? new URL(rawUrl).pathname + new URL(rawUrl).search : rawUrl;
  const path = url.replace(/^\/api(?=\/)/, '').split('?')[0];
  const method = String(config.method ?? 'get').toLowerCase();
  const query = new URLSearchParams(url.split('?')[1] ?? '');
  if (path === '/auth/has-pin') return ok(config, { has_pin: true, pin_length: 4 });
  if (path === '/auth/verify-pin') return ok(config, { valid: false });
  if (path === `${BASE}/coach-history`) return ok(config, []);
  if (path === `${CLIP_BASE}/coach/crop` || path === `${CLIP_BASE}/coach/frames`) return ok(config, state);
  if (path === `${CLIP_BASE}/coach/check` || path === `${CLIP_BASE}/coach/lesson-check`) return ok(config, {});
  if (path === `${CLIP_BASE}/coach` && method === 'get') {
    const params = (config.params ?? {}) as Record<string, string>;
    const data = previews[params.mode ?? query.get('mode') ?? 'video'] ?? previews.video;
    return ok(config, data);
  }
  if (path === `${CLIP_BASE}/coach` && method === 'post') {
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    return ok(config, { status: 'claimed', fingerprint: body?.fingerprint ?? 'proto-fp' });
  }
  if (path.startsWith(`${CLIP_BASE}/jump-story/`)) {
    const stage = decodeURIComponent(path.slice(`${CLIP_BASE}/jump-story/`.length));
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    const stages = (state.clips.take.jump_story_manual ??= {}) as Record<string, Record<string, number | null>>;
    stages[body?.revision ?? 'one'] = { ...(stages[body?.revision ?? 'one'] ?? {}) };
    if (body?.index == null) delete stages[body.revision ?? 'one'][stage];
    else stages[body.revision ?? 'one'][stage] = body.index;
    return ok(config, state);
  }
  if (path === `${CLIP_BASE}/review-range`) return ok(config, state);
  if (path === `${CLIP_BASE}/annotation/0` || /\/annotation\//.test(path)) return ok(config, state);
  if (path === `${BASE}`) return ok(config, state);
  if (path === `${BASE}/analyze` || path === `${BASE}/discover`) return ok(config, state);
  if (path === `/analysis/${COURSE_ID}/note`) return ok(config, { note: '' });
  if (path === `${BASE}/focus`) return ok(config, { items: [], frames: [], action: '跳跃', month: '2027-01' });
  return ok(config, {});
};

const analysis = {
  id: COURSE_ID, skater_id: 'proto-kid', skater_name: '虚构示例档案', action_type: '跳跃', action_subtype: '阿克塞尔跳示意',
  media_status: 'ready', note: '', session_date: '虚构示例课', created_at: '2027-01-01T00:00:00',
  media_manifest: {
    status: 'ready',
    source_timeline: timeline,
    sources: [{ quality: 'original', status: 'ready', url: '/motion/prototype/sample.mp4?quality=original', width: 640, height: 360, codec: 'h264' }],
  } as unknown as MediaManifest,
} as AnalysisDetail;

function PrototypeReference(context: ReferenceReviewContext) {
  const [phase, setPhase] = useState<ReferencePhase | undefined>();
  const [time, setTime] = useState(0);
  const bridgeIds = ['takeoff', 'rotation', 'landing', 'exit'] as const;
  const landing = context.manualStory.landing;
  const stageButtons = useMemo(() => bridgeIds.map(id => {
    const meta = AXEL_PHASES.find(item => item.id === id);
    const story = context.manualStory[id];
    return { id, label: meta?.label ?? id, story };
  }), [context.manualStory]);
  return <div className="proto-ref">
    <div className="proto-ref__switch">
      <strong>参考示范 · 阿克塞尔跳</strong>
      <span className="sr-chip">参考秒 {time.toFixed(2)}</span>
      <span className="sr-chip">{phase?.label ?? '助滑'}</span>
      <span className="sr-fine">本人原片停在 F{context.frameIndex + 1}{context.frameTime != null ? ` · ${context.frameTime.toFixed(3)} 秒` : ''}；示范不会驱动原片。</span>
    </div>
    <ReferenceMotionPanel
      referenceId="axel"
      assetBase={assetBase}
      phaseRequest={phase ? { id: phase.id, nonce: 1 } : null}
      onPhaseChange={setPhase}
      onTimeChange={setTime}
    />
    <section className="proto-ref__bridge" aria-label="原片同名阶段对照">
      <h4>和本人原片对照</h4>
      <p>只对照原片已经人工标出的同名阶段。点示范里的「落冰」只看示范自己的落冰，不会把示范秒数或帧号套给孩子。</p>
      <div className="proto-ref__stages">
        {stageButtons.filter(item => item.id !== 'landing' && item.story).map(item => (
          <button key={item.id} type="button" className="secondary" onClick={() => context.onSeekOriginal(item.story!.time)}>
            看原片同名{item.label} · {item.story!.frame}{item.story!.time != null ? ` · ${item.story!.time.toFixed(3)} 秒` : ''}
          </button>
        ))}
        {landing
          ? <button type="button" className="primary" onClick={() => context.onSeekOriginal(landing.time)}>看原片落冰 · {landing.frame}{landing.time != null ? ` · ${landing.time.toFixed(3)} 秒` : ''}</button>
          : <span className="proto-note warn" role="status">这段还没标出落冰</span>}
      </div>
      <p>当前原片：主角、修订、原片位置、动作范围和骨架开关都保留；当前放大 {Math.round(context.zoom * 100)}%，范围 {context.fitMode === 'actor' ? '跟随全身' : '全景'}。</p>
      <p className="sr-fine">参考图、示范秒数、人工阶段名只留在这个隔离原型里，不进入孩子的跟踪、骨架、跳跃判定、评价材料或练习记录。</p>
    </section>
  </div>;
}

(window as any).__protoMaterial = () => JSON.parse(JSON.stringify({ revision: state.clips.take.active_revision, range: state.clips.take.review_range, previews }));

function Shell() {
  return <>
    <div className="proto-banner" role="note">
      <span><strong>隔离原型</strong> · 虚构档案与合成原片 · 不改家庭课 · 不发外部请求</span>
      <a href={NO_LANDING ? location.pathname : `${location.pathname}?no-landing=1`}>{NO_LANDING ? '切到有落冰标记示例' : '切到缺落冰标记示例'}</a>
    </div>
    <StudioReview
      id={COURSE_ID}
      analysis={analysis}
      who="proto-kid"
      onConfirm={() => {}}
      reference={context => <PrototypeReference {...context}/>}
    />
  </>;
}

createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={[`/analysis/${COURSE_ID}`]}>
    <AppModeProvider sessionOnly>
      <Shell/>
    </AppModeProvider>
  </MemoryRouter>,
);
