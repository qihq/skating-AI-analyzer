// 参考动作的目录、数据读取与逐帧采样；不依赖 three，也不发外部请求。

export type ReferenceView = 'front' | 'side' | 'back';
export type ReferenceBodyMode = 'clothed' | 'skeleton';

export interface ReferencePhase {
  id: string;
  label: string;
  upstream: string;
  startSec: number;
  endSec: number;
}

export interface ReferenceCatalogEntry {
  id: string;
  label: string;
  credit: string;
  assetBase: string;
  phases: ReferencePhase[];
}

/** 与 ek_axel.bin 头部一致；主线按同名 id 对照。 */
export const AXEL_PHASES: ReferencePhase[] = [
  { id: 'approach', label: '助滑', upstream: 'anlauf', startSec: 0, endSec: 0.34 },
  { id: 'crouch', label: '屈膝', upstream: 'beugen', startSec: 0.34, endSec: 0.76 },
  { id: 'takeoff', label: '起跳', upstream: 'absprung', startSec: 0.76, endSec: 0.98 },
  { id: 'rotation', label: '旋转', upstream: 'drehung', startSec: 0.98, endSec: 1.59 },
  { id: 'landing', label: '落冰', upstream: 'landung', startSec: 1.59, endSec: 2.03 },
  { id: 'exit', label: '滑出', upstream: 'ausfahrt', startSec: 2.03, endSec: 2.9 },
];

export const REFERENCE_CATALOG: Record<string, ReferenceCatalogEntry> = {
  axel: {
    id: 'axel',
    label: 'Booca 人工参考动画｜动作示意',
    credit: 'Booca 人工参考动画｜动作示意',
    assetBase: '/motion/reference/v1',
    phases: AXEL_PHASES,
  },
};

export function referencePhases(id: string): ReferencePhase[] {
  return REFERENCE_CATALOG[id]?.phases.slice() ?? [];
}

export function findReferencePhase(id: string, phaseId: string): ReferencePhase | undefined {
  return REFERENCE_CATALOG[id]?.phases.find(p => p.id === phaseId);
}

export interface RigJoint {
  name: string;
  parent: number;
  pos: [number, number, number];
}

export interface RigData {
  format: string;
  version: number;
  restRoot: [number, number, number];
  joints: RigJoint[];
}

export interface EquipmentDef {
  id: string;
  kind: 'boot' | 'blade';
  side: 'left' | 'right';
  sideSign: number;
  upstream: string;
}

export interface MotionClip {
  format: string;
  version: number;
  id: string;
  upstreamId: string;
  label: string;
  fps: number;
  frames: number;
  frameDurationSec: number;
  lastFrameSec: number;
  sourceDurationSec: number;
  displayEndSec: number;
  sampleMaxFrame: number;
  phases: ReferencePhase[];
  contactSec: number;
  noGround: boolean;
  dynamicJoints: number[];
  fixedJoints: number[];
  rootRest: [number, number, number];
  quatScale: number;
  equipment: EquipmentDef[];
  dynamicQuats: Int16Array;
  fixedQuats: Int16Array;
  root: Float32Array;
  equipmentTrack: Float32Array;
}

export interface SampledPose {
  quats: Float32Array;
  root: Float32Array;
  equipment: Float32Array;
}

export async function loadReferenceMotion(assetBase: string, id = 'axel'): Promise<{ rig: RigData; clip: MotionClip }> {
  const base = assetBase.replace(/\/+$/, '');
  const [rigRes, clipRes] = await Promise.all([
    fetch(`${base}/rig.json`),
    fetch(`${base}/${id}.bin`),
  ]);
  if (!rigRes.ok) throw new Error(`骨架数据不可用（${rigRes.status}）`);
  if (!clipRes.ok) throw new Error(`动作数据不可用（${clipRes.status}）`);
  const rig = (await rigRes.json()) as RigData;
  const clip = parseMotionBuffer(await clipRes.arrayBuffer(), rig);
  return { rig, clip };
}

export function parseMotionBuffer(buffer: ArrayBuffer, rig: RigData): MotionClip {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'IBM1') throw new Error('动作数据格式不正确');
  const version = view.getUint16(4, true);
  const headerLen = view.getUint32(6, true);
  const headerText = new TextDecoder().decode(new Uint8Array(buffer, 10, headerLen));
  const header = JSON.parse(headerText);
  const dataStart = (10 + headerLen + 3) & ~3;
  const { layout, frames, dynamicJoints, fixedJoints, equipment } = header;
  const readI16 = (offset: number, count: number) => {
    const out = new Int16Array(count);
    for (let i = 0; i < count; i++) out[i] = view.getInt16(offset + i * 2, true);
    return out;
  };
  const readF32 = (offset: number, count: number) => {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) out[i] = view.getFloat32(offset + i * 4, true);
    return out;
  };
  const dynCount = frames * dynamicJoints.length * 4;
  const clip: MotionClip = {
    format: header.format,
    version,
    id: header.id,
    upstreamId: header.upstreamId,
    label: header.label,
    fps: header.fps,
    frames,
    frameDurationSec: header.frameDurationSec,
    lastFrameSec: header.lastFrameSec,
    sourceDurationSec: header.sourceDurationSec,
    displayEndSec: header.displayEndSec,
    sampleMaxFrame: header.sampleMaxFrame,
    phases: header.phases,
    contactSec: header.contactSec,
    noGround: !!header.noGround,
    dynamicJoints,
    fixedJoints,
    rootRest: header.rootRest,
    quatScale: header.quatScale,
    equipment: equipment.map((e: EquipmentDef) => ({ ...e })),
    dynamicQuats: readI16(dataStart + layout.dynamicQuats.offset, dynCount),
    fixedQuats: readI16(dataStart + layout.fixedQuats.offset, fixedJoints.length * 4),
    root: readF32(dataStart + layout.root.offset, frames * 3),
    equipmentTrack: readF32(dataStart + layout.equipment.offset, equipment.length * frames * 7),
  };
  if (clip.dynamicJoints.length + clip.fixedJoints.length !== rig.joints.length) {
    throw new Error('关节数量与骨架不一致');
  }
  return clip;
}

/** 与上游 figur.js 的 zeit(t) 一致：非循环片段，夹到 [0, n - 1.001] 帧；四元数球面插值，位移线性插值。 */
export function samplePose(clip: MotionClip, timeSec: number, out?: SampledPose): SampledPose {
  const target: SampledPose = out ?? {
    quats: new Float32Array(66 * 4),
    root: new Float32Array(3),
    equipment: new Float32Array(clip.equipment.length * 7),
  };
  const n = clip.frames;
  const clamped = Math.min(clip.sampleMaxFrame, Math.max(0, timeSec * clip.fps));
  const i = Math.floor(clamped);
  const u = clamped - i;
  const j = Math.min(n - 1, i + 1);
  const F = clip.dynamicJoints.length;
  const scale = clip.quatScale;
  let q = target.quats;
  q.fill(0);
  for (let b = 0; b < F; b++) {
    const joint = clip.dynamicJoints[b];
    const a = (i * F + b) * 4;
    const e = (j * F + b) * 4;
    slerpTo(
      clip.dynamicQuats[a] / scale, clip.dynamicQuats[a + 1] / scale, clip.dynamicQuats[a + 2] / scale, clip.dynamicQuats[a + 3] / scale,
      clip.dynamicQuats[e] / scale, clip.dynamicQuats[e + 1] / scale, clip.dynamicQuats[e + 2] / scale, clip.dynamicQuats[e + 3] / scale,
      u, q, joint * 4,
    );
  }
  for (let b = 0; b < clip.fixedJoints.length; b++) {
    const joint = clip.fixedJoints[b];
    const a = b * 4;
    const x = clip.fixedQuats[a] / scale, y = clip.fixedQuats[a + 1] / scale, z = clip.fixedQuats[a + 2] / scale, w = clip.fixedQuats[a + 3] / scale;
    const len = Math.hypot(x, y, z, w) || 1;
    q[joint * 4] = x / len; q[joint * 4 + 1] = y / len; q[joint * 4 + 2] = z / len; q[joint * 4 + 3] = w / len;
  }
  const r = clip.root;
  target.root[0] = r[i * 3] + (r[j * 3] - r[i * 3]) * u;
  target.root[1] = r[i * 3 + 1] + (r[j * 3 + 1] - r[i * 3 + 1]) * u;
  target.root[2] = r[i * 3 + 2] + (r[j * 3 + 2] - r[i * 3 + 2]) * u;
  const E = clip.equipment.length;
  const et = clip.equipmentTrack;
  for (let e = 0; e < E; e++) {
    const baseI = (e * n + i) * 7;
    const baseJ = (e * n + j) * 7;
    const outBase = e * 7;
    for (let k = 0; k < 3; k++) target.equipment[outBase + k] = et[baseI + k] + (et[baseJ + k] - et[baseI + k]) * u;
    slerpTo(
      et[baseI + 3], et[baseI + 4], et[baseI + 5], et[baseI + 6],
      et[baseJ + 3], et[baseJ + 4], et[baseJ + 5], et[baseJ + 6],
      u, target.equipment, outBase + 3,
    );
  }
  return target;
}

function slerpTo(ax: number, ay: number, az: number, aw: number, bx: number, by: number, bz: number, bw: number, t: number, out: Float32Array, offset: number) {
  let al = Math.hypot(ax, ay, az, aw) || 1;
  let bl = Math.hypot(bx, by, bz, bw) || 1;
  ax /= al; ay /= al; az /= al; aw /= al;
  bx /= bl; by /= bl; bz /= bl; bw /= bl;
  let cos = ax * bx + ay * by + az * bz + aw * bw;
  if (cos < 0) { cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let s0: number, s1: number;
  if (cos > 0.9995) {
    s0 = 1 - t; s1 = t;
  } else {
    const theta = Math.acos(Math.min(1, cos));
    const sin = Math.sin(theta);
    s0 = Math.sin((1 - t) * theta) / sin;
    s1 = Math.sin(t * theta) / sin;
  }
  let x = ax * s0 + bx * s1, y = ay * s0 + by * s1, z = az * s0 + bz * s1, w = aw * s0 + bw * s1;
  const len = Math.hypot(x, y, z, w) || 1;
  out[offset] = x / len; out[offset + 1] = y / len; out[offset + 2] = z / len; out[offset + 3] = w / len;
}

export function phaseAt(clip: { phases: ReferencePhase[] }, timeSec: number): ReferencePhase {
  const t = Math.max(0, timeSec);
  for (const phase of clip.phases) if (t < phase.endSec) return phase;
  return clip.phases[clip.phases.length - 1];
}

export function phaseImageUrl(assetBase: string, phaseId: string, view: ReferenceView): string {
  return `${assetBase.replace(/\/+$/, '')}/phases/${phaseId}-${view}.webp`;
}
