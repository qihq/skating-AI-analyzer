#!/usr/bin/env node
// 把 Booca 固定提交的 ek_axel.bin 与共用骨架静止位姿转换成 IceBuddy 参考动作用数据。
// 用法：node tools/motion-review/convert.mjs --source <baseline/booca> [--out-runtime <dir>] [--out-tools <dir>]
// 仅使用 Node 内置模块，可反复运行；不访问网络。

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// 汇总文件里只写仓库内相对路径；源目录在仓库外时只记目录名，避免带出本机路径。
const rel = p => { const r = path.relative(ROOT, p); return r && !r.startsWith('..') ? r.replaceAll('\\', '/') : path.basename(p); };
const COMMIT = '2936410d66c0657d5ce4e97ecfb26ba676ddc3f6';
const REPO = 'marcohildebrandmh-ops/booca-all-sports';

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--help' || a === '-h') { console.log('node tools/motion-review/convert.mjs --source <booca目录> [--out-runtime <目录>] [--out-tools <目录>]'); process.exit(0); }
  if (a.startsWith('--')) args[a.slice(2)] = process.argv[++i];
}
const sourceDir = path.resolve(args.source || process.env.BOOCA_DIR || path.join(ROOT, 'baseline/booca'));
const outRuntime = path.resolve(args['out-runtime'] || path.join(ROOT, 'frontend/family-studio/motion/public/motion/reference/v1'));
const outTools = path.resolve(args['out-tools'] || path.join(ROOT, 'tools/motion-review/out'));

const PHASE_LABELS = {
  anlauf: ['approach', '助滑'],
  beugen: ['crouch', '屈膝'],
  absprung: ['takeoff', '起跳'],
  drehung: ['rotation', '旋转'],
  landung: ['landing', '落冰'],
  ausfahrt: ['exit', '滑出'],
};

function readSource(rel) {
  const file = path.join(sourceDir, rel);
  if (!existsSync(file)) throw new Error('找不到源文件：' + file);
  return readFileSync(file);
}

function parseGlbJson(buf) {
  const magic = buf.toString('ascii', 0, 4);
  const version = buf.readUInt32LE(4);
  if (magic !== 'glTF' || version !== 2) throw new Error('不是 glTF 2.0 二进制');
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.toString('ascii', 16, 20);
  if (jsonType !== 'JSON') throw new Error('GLB 首块不是 JSON');
  return JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
}

function parseRig(glb) {
  const g = parseGlbJson(glb);
  const skin = g.skins?.[0];
  if (!skin || skin.joints.length !== 66) throw new Error('muskel.glb 关节数不是 66：' + (skin?.joints.length));
  const nodes = g.nodes;
  const parent = new Map();
  nodes.forEach((n, i) => (n.children || []).forEach(c => parent.set(c, i)));
  const joints = skin.joints.map((nodeIndex, i) => {
    const node = nodes[nodeIndex];
    if (!node?.name?.startsWith('m_')) throw new Error('关节 ' + i + ' 名称不符合 m_ 前缀：' + node?.name);
    const p = parent.get(nodeIndex);
    return {
      name: node.name.slice(2),
      parent: p === undefined ? -1 : skin.joints.indexOf(p),
      pos: (node.translation || [0, 0, 0]).map(v => Math.round(v * 1e6) / 1e6),
    };
  });
  if (joints[0].parent !== -1) throw new Error('根关节 0 不是根');
  return joints;
}

function parseMotion(buf) {
  const hl = buf.readUInt32LE(0);
  const h = JSON.parse(buf.toString('utf8', 4, 4 + hl));
  const n = h.n, fps = h.fps, F = h.frei.length, Fe = h.fest.length;
  let o = 4 + hl;
  const dyn = new Int16Array(n * F * 4);
  for (let i = 0; i < dyn.length; i++) dyn[i] = buf.readInt16LE(o + i * 2);
  o += n * F * 8;
  const fixed = new Int16Array(Fe * 4);
  for (let i = 0; i < fixed.length; i++) fixed[i] = buf.readInt16LE(o + i * 2);
  o += Fe * 8;
  o += (4 - (o - 4 - hl) % 4) % 4;
  const root = new Float32Array(n * 3);
  for (let i = 0; i < root.length; i++) root[i] = buf.readFloatLE(o + i * 4);
  o += n * 12;
  const equipment = [];
  const skipped = [];
  for (const art of h.ding) {
    if (art.art === 'eisfeld') {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < pos.length; i++) pos[i] = buf.readFloatLE(o + i * 4);
      o += n * 12;
      o += n * 16;
      skipped.push({ art: 'eisfeld', r: art.r, note: '静态冰面圆盘（位置仅随根节点平移），不由数据携带，渲染器自绘' });
      continue;
    }
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = buf.readFloatLE(o + i * 4);
    o += n * 12;
    const quat = new Float32Array(n * 4);
    for (let i = 0; i < quat.length; i++) quat[i] = buf.readFloatLE(o + i * 4);
    o += n * 16;
    const side = art.seite > 0 ? 'left' : 'right';
    const kind = art.art === 'kunstkufe' ? 'blade' : 'boot';
    equipment.push({ id: side + (kind === 'blade' ? 'Blade' : 'Boot'), kind, side, sideSign: art.seite, part: art.art, pos, quat, art });
  }
  if (o !== buf.length) throw new Error('动作文件尾部还有 ' + (buf.length - o) + ' 字节未读取');
  return { h, n, fps, dyn, fixed, root, equipment, skipped };
}

function align4(v) { return (v + 3) & ~3; }

function buildRuntimeBinary(motion, rig, sourceBytes) {
  const { h, n, fps, dyn, fixed, root, equipment, skipped } = motion;
  const F = h.frei.length, Fe = h.fest.length;
  const phases = h.phasen.map(([de, startSec, endSec]) => {
    const [id, label] = PHASE_LABELS[de] || [de, de];
    return { id, label, upstream: de, startSec, endSec };
  });
  if (phases.length !== 6) throw new Error('阶段数不是 6：' + phases.length);
  const frameDurationSec = 1 / fps;
  const sourceDurationSec = n / fps;
  const displayEndSec = phases[phases.length - 1].endSec;
  const header = {
    format: 'icebuddy.motion',
    version: 1,
    id: 'axel',
    upstreamId: 'ek_axel',
    label: 'Booca 人工参考动画｜动作示意',
    source: { repo: REPO, commit: COMMIT, file: 'app/a/clips/ek_axel.bin', bytes: sourceBytes },
    fps,
    frames: n,
    frameDurationSec,
    lastFrameSec: Math.round((n - 1) / fps * 1e6) / 1e6,
    sourceDurationSec: Math.round(sourceDurationSec * 1e6) / 1e6,
    displayEndSec,
    sampleMaxFrame: n - 1.001,
    phases,
    contactSec: h.kontakt,
    noGround: !!h.ohneboden,
    dynamicJoints: h.frei,
    fixedJoints: h.fest,
    rootRest: rig[0].pos,
    quatScale: 32767,
    equipment: equipment.map(e => ({ id: e.id, kind: e.kind, side: e.side, sideSign: e.sideSign, upstream: e.part })),
    skipped,
    layout: {},
  };
  const parts = [];
  let cursor = 0;
  const add = (name, meta, bytes) => {
    header.layout[name] = { ...meta, offset: cursor };
    parts.push(bytes, Buffer.alloc(align4(bytes.length) - bytes.length));
    cursor = align4(cursor + bytes.length);
  };
  add('dynamicQuats', { dtype: 'int16', shape: [n, F, 4] }, Buffer.from(dyn.buffer, dyn.byteOffset, dyn.byteLength));
  add('fixedQuats', { dtype: 'int16', shape: [Fe, 4] }, Buffer.from(fixed.buffer, fixed.byteOffset, fixed.byteLength));
  add('root', { dtype: 'float32', shape: [n, 3] }, Buffer.from(root.buffer, root.byteOffset, root.byteLength));
  const eq = new Float32Array(equipment.length * n * 7);
  let q = 0;
  for (let e = 0; e < equipment.length; e++) {
    for (let f = 0; f < n; f++) {
      eq[q++] = equipment[e].pos[f * 3]; eq[q++] = equipment[e].pos[f * 3 + 1]; eq[q++] = equipment[e].pos[f * 3 + 2];
      eq[q++] = equipment[e].quat[f * 4]; eq[q++] = equipment[e].quat[f * 4 + 1]; eq[q++] = equipment[e].quat[f * 4 + 2]; eq[q++] = equipment[e].quat[f * 4 + 3];
    }
  }
  add('equipment', { dtype: 'float32', shape: [equipment.length, n, 7], fields: ['px', 'py', 'pz', 'qx', 'qy', 'qz', 'qw'] }, Buffer.from(eq.buffer, eq.byteOffset, eq.byteLength));
  header.payloadBytes = cursor;
  const headerBytes = Buffer.from(JSON.stringify(header), 'utf8');
  const prefix = Buffer.alloc(10 + headerBytes.length);
  prefix.write('IBM1', 0, 'ascii');
  prefix.writeUInt16LE(1, 4);
  prefix.writeUInt32LE(headerBytes.length, 6);
  headerBytes.copy(prefix, 10);
  const pad = align4(prefix.length) - prefix.length;
  return { header, bytes: Buffer.concat([prefix, Buffer.alloc(pad), ...parts]), headerBytes };
}

function makeGlb(motion, rig, sourceBytes) {
  const { h, n, fps, dyn, fixed, root } = motion;
  const F = h.frei.length, Fe = h.fest.length;
  const times = new Float32Array(n);
  for (let i = 0; i < n; i++) times[i] = i / fps;
  const rootPos = new Float32Array(root);
  const parts = [];
  const bufferViews = [];
  const accessors = [];
  let cursor = 0;
  const addView = (typed, target) => {
    const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = align4(bytes.length) - bytes.length;
    const view = { buffer: 0, byteOffset: cursor, byteLength: bytes.length, ...(target ? { target } : {}) };
    bufferViews.push(view);
    parts.push(bytes, Buffer.alloc(pad));
    cursor = align4(cursor + bytes.length);
    return bufferViews.length - 1;
  };
  const addAccessor = (typed, type, componentType, extra = {}) => {
    const view = addView(typed, 0);
    accessors.push({ bufferView: view, componentType, count: typed.length / ({ SCALAR: 1, VEC3: 3, VEC4: 4 }[type]), type, ...extra });
    return accessors.length - 1;
  };
  const timeAcc = addAccessor(times, 'SCALAR', 5126, { min: [0], max: [times[n - 1]] });
  const time2 = new Float32Array([0, times[n - 1]]);
  const time2Acc = addAccessor(time2, 'SCALAR', 5126, { min: [0], max: [times[n - 1]] });
  const samplers = [], channels = [];
  const dynIndex = new Map(h.frei.map((j, b) => [j, b]));
  const fixedIndex = new Map(h.fest.map((j, b) => [j, b]));
  for (let j = 0; j < 66; j++) {
    let out, input;
    if (dynIndex.has(j)) {
      const b = dynIndex.get(j);
      out = new Float32Array(n * 4);
      for (let f = 0; f < n; f++) {
        const a = (f * F + b) * 4;
        let x = dyn[a] / 32767, y = dyn[a + 1] / 32767, z = dyn[a + 2] / 32767, w = dyn[a + 3] / 32767;
        const len = Math.hypot(x, y, z, w) || 1;
        out[f * 4] = x / len; out[f * 4 + 1] = y / len; out[f * 4 + 2] = z / len; out[f * 4 + 3] = w / len;
      }
      input = timeAcc;
    } else {
      const b = fixedIndex.get(j);
      if (b === undefined) throw new Error('关节既不在 frei 也不在 fest：' + j);
      let x = fixed[b * 4] / 32767, y = fixed[b * 4 + 1] / 32767, z = fixed[b * 4 + 2] / 32767, w = fixed[b * 4 + 3] / 32767;
      const len = Math.hypot(x, y, z, w) || 1;
      x /= len; y /= len; z /= len; w /= len;
      out = new Float32Array([x, y, z, w, x, y, z, w]);
      input = time2Acc;
    }
    const outAcc = addAccessor(out, 'VEC4', 5126);
    samplers.push({ input, output: outAcc, interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: j, path: 'rotation' } });
  }
  const rootAcc = addAccessor(rootPos, 'VEC3', 5126);
  samplers.push({ input: timeAcc, output: rootAcc, interpolation: 'LINEAR' });
  channels.push({ sampler: samplers.length - 1, target: { node: 0, path: 'translation' } });
  const nodes = rig.map((j, i) => {
    const node = { name: 'm_' + j.name, translation: j.pos };
    const children = rig.map((c, ci) => (c.parent === i ? ci : -1)).filter(ci => ci >= 0);
    if (children.length) node.children = children;
    return node;
  });
  const gltf = {
    asset: { version: '2.0', generator: 'IceBuddy tools/motion-review/convert.mjs', extras: { source: REPO + '@' + COMMIT, file: 'app/a/clips/ek_axel.bin', bytes: sourceBytes, note: '骨架与动作轨道；不含网格与贴图' } },
    scene: 0,
    scenes: [{ name: 'axel-reference', nodes: [0] }],
    nodes,
    animations: [{ name: 'ek_axel', samplers, channels }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: cursor }],
  };
  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  if (jsonBuf.length % 4) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(4 - jsonBuf.length % 4, 0x20)]);
  const binBuf = Buffer.concat(parts);
  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const head = Buffer.alloc(12);
  head.write('glTF', 0, 'ascii'); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.write('JSON', 4, 'ascii');
  const bh = Buffer.alloc(8); bh.writeUInt32LE(binBuf.length, 0); bh.write('BIN\0', 4, 'ascii');
  return Buffer.concat([head, jh, jsonBuf, bh, binBuf]);
}

function buildLicenses(rigBytes, motionBytes, glbBytes, runtimeBytes) {
  const files = [
    {
      id: 'ek_axel.bin',
      upstreamPath: 'app/a/clips/ek_axel.bin',
      upstreamBytes: motionBytes,
      author: 'Booca, Inc. (booca.org)',
      license: 'CC BY 4.0（LICENSE-DATA）',
      modification: '解析头部与数据块；阶段名译为中文并加稳定 id；重新打包为自有二进制 IBM1；另导出仅含骨架与动作的 GLB；冰面圆盘未随包携带。',
      outputs: ['axel.bin', 'out/axel.glb', '阶段图 phases/*.webp（由导出数据渲染）'],
      attribution: '面板页脚「Booca 人工参考动画｜动作示意」、ATTRIBUTION.md、licenses.json',
    },
    {
      id: 'muskel.glb（仅离线读取）',
      upstreamPath: 'app/a/muskel/muskel.glb',
      upstreamBytes: rigBytes,
      author: 'Booca, Inc.（肌肉人体模型由其制作，THIRD_PARTY.md 记为自研）',
      license: 'CC BY 4.0（LICENSE-DATA）；不随运行时包分发原文件',
      modification: '仅读取 66 个关节的名称、父子关系与静止局部位移；未使用网格、贴图、权重或品牌元素。',
      outputs: ['rig.json'],
      attribution: 'ATTRIBUTION.md、licenses.json',
    },
    {
      id: 'figur.js / skelett.js / skelett_lage.js / app.js / schuhe.js / kleidung.js / garderobe.js / geraete_handschuhe.js / geraete.js / geraete_stiefel.js / geraete_komp2.js / hallenschuhe.js',
      upstreamPath: 'app/js/（固定提交内）',
      upstreamBytes: null,
      author: 'Booca, Inc. (booca.org)',
      license: 'Apache 2.0（LICENSE）；仅阅读核对，未复制代码',
      modification: '仅阅读以核对二进制格式、四元数球面插值、根位移线性插值、装备姿态、冰鞋/冰面含义及冰刀相对靴子的固定偏移 (0, -0.093, 0)；转换脚本、渲染器与简化冰鞋均为独立实现。',
      outputs: [],
      attribution: '报告与 ATTRIBUTION.md',
    },
    {
      id: 'LICENSE / LICENSE-DATA / NOTICE / THIRD_PARTY.md',
      upstreamPath: '根目录',
      upstreamBytes: null,
      author: 'Booca, Inc. (booca.org)',
      license: 'Apache 2.0 / CC BY 4.0；NOTICE 保留品牌、Logo、宣传片与音乐权利',
      modification: '原样阅读，未分发；未使用 Booca 名称作为产品品牌、Logo、宣传片、音乐或配音。',
      outputs: ['licenses.json', 'ATTRIBUTION.md'],
      attribution: '面板页脚与 ATTRIBUTION.md',
    },
    {
      id: 'three.js 0.180.0',
      upstreamPath: 'npm three@0.180.0',
      upstreamBytes: null,
      author: 'three.js authors，copyright 2010-2025',
      license: 'MIT',
      modification: '按原样作为 npm 依赖安装并随隔离原型本地打包，无 CDN 引用。',
      outputs: ['隔离原型构建产物中的 three 代码块'],
      attribution: 'frontend/family-studio/package.json、licenses.json、ATTRIBUTION.md',
    },
  ];
  return {
    format: 'icebuddy.reference-licenses',
    version: 1,
    source: { repo: REPO, commit: COMMIT, url: 'https://github.com/' + REPO + '/tree/' + COMMIT },
    creditLine: 'Booca 人工参考动画｜动作示意',
    files,
    excluded: [
      'Booca 名称、Logo、动画、宣传片 promo/booca-all-sports.mp4 及音乐和配音（NOTICE 保留权利）',
      'muskel.glb 的网格、贴图与权重，人体改用自绘简模',
      'app/a/karte.bin、app/a/skelett/*、app/a/kleid/* 等未使用的资源',
      'MediaPipe、字体、马模型、CMU 动作库内容（本原型未使用）',
    ],
    runtimeOutputs: ['rig.json', 'axel.bin', 'AXEL_MOTION.md', 'ATTRIBUTION.md', 'licenses.json', 'phases/*.webp', 'out/axel.glb（仅工具目录）'],
    runtimeBytes: runtimeBytes,
    glbBytes: glbBytes,
  };
}

function writeAttribution(dir) {
  const md = `# 署名与来源

本目录的参考动作素材来自 Booca All Sports（https://github.com/${REPO}，固定提交 \`${COMMIT}\`）。Copyright 2026 Booca, Inc. (booca.org)。

- 动作数据 \`ek_axel.bin\`：CC BY 4.0（上游 LICENSE-DATA）。已解析并重新打包为 \`axel.bin\`，阶段名称译为中文，另导出仅含骨架与轨道的 \`out/axel.glb\`。
- 关节名称、层级与静止位移取自上游 \`app/a/muskel/muskel.glb\`：CC BY 4.0（上游 LICENSE-DATA）。原文件不随包分发，仅保留测量值于 \`rig.json\`；人体外观为本项目自绘简模。
- 上游程序代码（\`figur.js\` 等）为 Apache 2.0，仅用于核对格式与插值方式，未复制进本项目。
- \`three.js\` 0.180.0：MIT，Copyright 2010-2025 three.js authors。

依上游 NOTICE，Booca 名称仅用于注明出处，「Booca 人工参考动画｜动作示意」为来源标注；未使用 Booca Logo、宣传片、音乐、配音或品牌元素。逐件来源、修改与输出见 \`licenses.json\`。
`;
  writeFileSync(path.join(dir, 'ATTRIBUTION.md'), md);
  const brief = `# Axel 参考动作\n\n来源：Booca All Sports（固定提交 ${COMMIT.slice(0, 12)}）。\n许可：数据 CC BY 4.0；three.js 0.180.0 MIT。\n署名：Booca 人工参考动画｜动作示意。\n\n本目录由 tools/motion-review/convert.mjs 生成。\n`;
  writeFileSync(path.join(dir, 'AXEL_MOTION.md'), brief);
}

function verifyRuntime(bytes, header, motion) {
  const hl = bytes.readUInt32LE(6);
  const h = JSON.parse(bytes.toString('utf8', 10, 10 + hl));
  const ds = align4(10 + hl);
  const { layout, frames: n, dynamicJoints, fixedJoints, equipment } = h;
  const F = dynamicJoints.length, Fe = fixedJoints.length;
  const readI16 = (off, count) => { const a = new Int16Array(count); for (let i = 0; i < count; i++) a[i] = bytes.readInt16LE(ds + off + i * 2); return a; };
  const readF32 = (off, count) => { const a = new Float32Array(count); for (let i = 0; i < count; i++) a[i] = bytes.readFloatLE(ds + off + i * 4); return a; };
  const dyn = readI16(layout.dynamicQuats.offset, n * F * 4);
  const fix = readI16(layout.fixedQuats.offset, Fe * 4);
  const root = readF32(layout.root.offset, n * 3);
  const eq = readF32(layout.equipment.offset, equipment.length * n * 7);
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  let minNorm = Infinity, maxNorm = 0, zeroQuats = 0;
  for (let i = 0; i < dyn.length; i += 4) {
    const len = Math.hypot(dyn[i], dyn[i + 1], dyn[i + 2], dyn[i + 3]) / 32767;
    if (len === 0) zeroQuats++;
    minNorm = Math.min(minNorm, len); maxNorm = Math.max(maxNorm, len);
  }
  let eqSame = true;
  let q = 0;
  for (let e = 0; e < motion.equipment.length; e++) {
    for (let f = 0; f < n; f++) {
      const m = motion.equipment[e];
      if (eq[q] !== m.pos[f * 3] || eq[q + 1] !== m.pos[f * 3 + 1] || eq[q + 2] !== m.pos[f * 3 + 2]
        || eq[q + 3] !== m.quat[f * 4] || eq[q + 4] !== m.quat[f * 4 + 1] || eq[q + 5] !== m.quat[f * 4 + 2] || eq[q + 6] !== m.quat[f * 4 + 3]) eqSame = false;
      q += 7;
    }
  }
  let minY = Infinity, maxY = -Infinity;
  for (let f = 0; f < n; f++) { const y = root[f * 3 + 1]; minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const ok = h.id === 'axel' && h.frames === motion.n && h.fps === motion.fps && same(dyn, motion.dyn) && same(fix, motion.fixed) && same(root, motion.root) && eqSame && zeroQuats === 0;
  return {
    ok, bytes: bytes.length, dynamicQuats: dyn.length / 4, fixedQuats: fix.length / 4,
    quatNormRange: [Math.round(minNorm * 1000) / 1000, Math.round(maxNorm * 1000) / 1000], zeroQuats,
    rootStart: Array.from(motion.root.slice(0, 3)).map(v => Math.round(v * 1000) / 1000),
    rootEnd: Array.from(motion.root.slice(-3)).map(v => Math.round(v * 1000) / 1000),
    rootYRange: [Math.round(minY * 1000) / 1000, Math.round(maxY * 1000) / 1000],
    equipmentTracks: eq.length / (n * 7),
  };
}

function main() {
  const glb = readSource('app/a/muskel/muskel.glb');
  const bin = readSource('app/a/clips/ek_axel.bin');
  const rig = parseRig(glb);
  const motion = parseMotion(bin);
  const rt = buildRuntimeBinary(motion, rig, bin.length);
  const glbOut = makeGlb(motion, rig, bin.length);
  mkdirSync(outRuntime, { recursive: true });
  mkdirSync(path.join(outRuntime, 'phases'), { recursive: true });
  mkdirSync(outTools, { recursive: true });
  const rigDoc = {
    format: 'icebuddy.reference-rig',
    version: 1,
    source: { repo: REPO, commit: COMMIT, file: 'app/a/muskel/muskel.glb', bytes: glb.length },
    note: '关节名称、父子关系与静止局部平移取自共用人体骨架；静止旋转均为单位四元数。仅保留测量数据，不含上游网格与贴图。',
    restRoot: rig[0].pos,
    joints: rig,
  };
  const rigBytes = Buffer.from(JSON.stringify(rigDoc), 'utf8');
  writeFileSync(path.join(outRuntime, 'rig.json'), rigBytes);
  writeFileSync(path.join(outRuntime, 'axel.bin'), rt.bytes);
  writeFileSync(path.join(outTools, 'axel.glb'), glbOut);
  writeFileSync(path.join(outTools, 'axel.header.json'), JSON.stringify(rt.header, null, 2));
  const lic = buildLicenses(glb.length, bin.length, glbOut.length, rt.bytes.length + rigBytes.length);
  writeFileSync(path.join(outRuntime, 'licenses.json'), Buffer.from(JSON.stringify(lic, null, 2), 'utf8'));
  writeAttribution(outRuntime);
  // 从磁盘读回运行时文件，确认与源数据逐项一致。
  const verify = verifyRuntime(readFileSync(path.join(outRuntime, 'axel.bin')), rt.header, motion);
  const summary = {
    source: { dir: rel(sourceDir), ek_axel_bytes: bin.length, muskel_bytes: glb.length },
    frames: motion.n, fps: motion.fps,
    sourceDurationSec: rt.header.sourceDurationSec, lastFrameSec: rt.header.lastFrameSec, displayEndSec: rt.header.displayEndSec,
    phases: rt.header.phases,
    dynamicJoints: motion.h.frei.length, fixedJoints: motion.h.fest.length,
    equipment: rt.header.equipment,
    output: verify,
    outputs: {
      rig: { path: rel(path.join(outRuntime, 'rig.json')), bytes: rigBytes.length },
      motion: { path: rel(path.join(outRuntime, 'axel.bin')), bytes: rt.bytes.length, payload: rt.header.payloadBytes, header: rt.headerBytes.length },
      glb: { path: rel(path.join(outTools, 'axel.glb')), bytes: glbOut.length },
      headers: rel(path.join(outTools, 'axel.header.json')),
    },
  };
  console.log(JSON.stringify(summary, null, 2));
}

main();
