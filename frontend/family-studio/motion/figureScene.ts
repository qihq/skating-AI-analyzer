// 自绘简洁骨架、穿衣简模与冰鞋；three.js 0.180.0（MIT）只在本文件及其动态导入的代码块里出现。
import {
  Scene, PerspectiveCamera, WebGLRenderer, Color, Fog, HemisphereLight, DirectionalLight,
  Group, Mesh, SphereGeometry, CapsuleGeometry, CylinderGeometry, BoxGeometry, CircleGeometry,
  MeshStandardMaterial, MeshBasicMaterial, Vector3, Quaternion, Object3D, GridHelper,
} from 'three';
import type { MotionClip, ReferenceBodyMode, ReferenceView, RigData, SampledPose } from './reference';
import { samplePose } from './reference';

export interface FigureSceneOptions {
  canvas: HTMLCanvasElement;
  rig: RigData;
  clip: MotionClip;
  onContextLost?: () => void;
}

export interface FigureScene {
  setPose: (timeSec: number) => void;
  setView: (view: ReferenceView) => void;
  setBodyMode: (mode: ReferenceBodyMode) => void;
  resize: () => void;
  dispose: () => void;
  isLost: () => boolean;
}

const UP = new Vector3(0, 1, 0);

export function createFigureScene({ canvas, rig, clip, onContextLost }: FigureSceneOptions): FigureScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene();
  scene.background = new Color('#142a27');
  scene.fog = new Fog('#142a27', 9.5, 23);

  const camera = new PerspectiveCamera(38, 1, 0.05, 60);
  const viewCamera: Record<ReferenceView, (target: Vector3, y: number) => { pos: Vector3; look: Vector3 }> = {
    front: (t, y) => ({ pos: new Vector3(t.x, y + 0.44, t.z + 4.9), look: new Vector3(t.x, y, t.z) }),
    side: (t, y) => ({ pos: new Vector3(t.x + 4.9, y + 0.44, t.z), look: new Vector3(t.x, y, t.z) }),
    back: (t, y) => ({ pos: new Vector3(t.x, y + 0.44, t.z - 4.9), look: new Vector3(t.x, y, t.z) }),
  };

  scene.add(new HemisphereLight('#f4fbff', '#1b3a34', 1.55));
  const sun = new DirectionalLight('#fff5e8', 1.9);
  sun.position.set(2.5, 6, 4);
  scene.add(sun);
  const rim = new DirectionalLight('#a7d6e8', 0.7);
  rim.position.set(-3, 3, -5);
  scene.add(rim);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const ice = new Group();
  const iceMat = track(new MeshStandardMaterial({ color: '#264640', roughness: 0.92, metalness: 0 }));
  const icePlane = new Mesh(track(new BoxGeometry(34, 0.04, 60)), iceMat);
  icePlane.position.set(0, -0.02, 7);
  ice.add(icePlane);
  const grid = new GridHelper(36, 36, '#4b7d73', '#355e56');
  grid.position.set(0, 0.002, 7);
  grid.material.transparent = true;
  grid.material.opacity = 0.55;
  ice.add(grid);
  const laneMat = track(new MeshBasicMaterial({ color: '#6da79a', transparent: true, opacity: 0.35 }));
  for (const x of [-1.6, 1.6]) {
    const stripe = new Mesh(track(new BoxGeometry(0.05, 0.006, 36)), laneMat);
    stripe.position.set(x, 0.004, 7);
    ice.add(stripe);
  }
  scene.add(ice);

  // 关节树：所有静止旋转为单位四元数，子关节的本地平移直接来自 rig.json。
  const jointNodes: Object3D[] = rig.joints.map(joint => {
    const node = new Object3D();
    node.name = joint.name;
    node.position.fromArray(joint.pos);
    return node;
  });
  rig.joints.forEach((joint, i) => {
    if (joint.parent >= 0) jointNodes[joint.parent].add(jointNodes[i]);
  });
  const restWorld: Vector3[] = rig.joints.map((_, i) => {
    const chain: number[] = [];
    let k = i;
    while (k >= 0) { chain.unshift(k); k = rig.joints[k].parent; }
    const v = new Vector3();
    for (const j of chain) v.add(new Vector3().fromArray(rig.joints[j].pos));
    return v;
  });
  const jointNames = rig.joints.map(j => j.name);
  const jointIndex = new Map(jointNames.map((n, i) => [n, i]));
  const J = (name: string) => {
    const i = jointIndex.get(name);
    if (i === undefined) throw new Error('骨架缺少关节：' + name);
    return i;
  };
  const figureRoot = jointNodes[0];
  scene.add(figureRoot);

  const mat = {
    jacket: track(new MeshStandardMaterial({ color: '#e2684f', roughness: 0.72, metalness: 0.02 })),
    pants: track(new MeshStandardMaterial({ color: '#2f4658', roughness: 0.8 })),
    skin: track(new MeshStandardMaterial({ color: '#e9b696', roughness: 0.7 })),
    hair: track(new MeshStandardMaterial({ color: '#3a2b25', roughness: 0.85 })),
    glove: track(new MeshStandardMaterial({ color: '#22303a', roughness: 0.7 })),
    boot: track(new MeshStandardMaterial({ color: '#23282b', roughness: 0.55, metalness: 0.05 })),
    sole: track(new MeshStandardMaterial({ color: '#3d474c', roughness: 0.8 })),
    blade: track(new MeshStandardMaterial({ color: '#d9e3e8', roughness: 0.32, metalness: 0.55 })),
    bone: track(new MeshStandardMaterial({ color: '#f2e7c9', roughness: 0.62 })),
    joint: track(new MeshStandardMaterial({ color: '#ffb457', roughness: 0.5 })),
    lace: track(new MeshBasicMaterial({ color: '#aebac0' })),
  };

  const sphereGeo = new Map<number, SphereGeometry>();
  const getSphere = (r: number, seg = 12) => {
    const key = r * 1000 + seg;
    let g = sphereGeo.get(key);
    if (!g) { g = track(new SphereGeometry(r, seg, Math.max(8, seg - 2))); sphereGeo.set(key, g); }
    return g;
  };

  const clothedMeshes: Mesh[] = [];
  const skeletonMeshes: Mesh[] = [];

  const localInBone = (bone: number, world: Vector3) => world.clone().sub(restWorld[bone]);

  function addBall(list: Mesh[], bone: number, at: number | Vector3, radius: number, material: MeshStandardMaterial, scale?: [number, number, number]) {
    const m = new Mesh(getSphere(radius), material);
    const p = typeof at === 'number' ? restWorld[at] : at;
    m.position.copy(localInBone(bone, p));
    if (scale) m.scale.set(...scale);
    jointNodes[bone].add(m);
    list.push(m);
    return m;
  }

  function addSegment(list: Mesh[], bone: number, from: number | Vector3, to: number | Vector3, rFrom: number, rTo: number, material: MeshStandardMaterial, capStart = true, capEnd = true) {
    const a = typeof from === 'number' ? restWorld[from] : from;
    const b = typeof to === 'number' ? restWorld[to] : to;
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 0.004) return;
    const geo = track(new CylinderGeometry(rTo, rFrom, len, 12, 1, false));
    const m = new Mesh(geo, material);
    m.position.copy(localInBone(bone, a.clone().add(b).multiplyScalar(0.5)));
    m.quaternion.setFromUnitVectors(UP, dir.normalize());
    jointNodes[bone].add(m);
    list.push(m);
    if (capStart) addBall(list, bone, a, rFrom, material);
    if (capEnd) addBall(list, bone, b, rTo, material);
  }

  function buildClothed() {
    const L = clothedMeshes;
    const hips = J('Hips'), spine = J('Spine'), spine1 = J('Spine1'), spine2 = J('Spine2'), neck = J('Neck'), head = J('Head');
    // 骨盆与上衣
    addBall(L, hips, restWorld[hips].clone().add(new Vector3(0, 0.015, -0.005)), 0.15, mat.pants, [1.06, 0.86, 0.78]);
    addSegment(L, spine, restWorld[hips].clone().add(new Vector3(0, 0.07, -0.005)), restWorld[spine1].clone().add(new Vector3(0, 0.02, 0)), 0.13, 0.14, mat.jacket, true, true);
    addSegment(L, spine2, restWorld[spine1], restWorld[neck].clone().add(new Vector3(0, -0.01, 0)), 0.15, 0.135, mat.jacket, true, true);
    // 领口
    const collar = new Mesh(track(new CylinderGeometry(0.062, 0.07, 0.05, 14, 1, true)), track(new MeshStandardMaterial({ color: '#b94f3c', roughness: 0.75, side: 2 })));
    collar.position.copy(localInBone(neck, restWorld[neck].clone().add(new Vector3(0, 0.012, 0))));
    jointNodes[neck].add(collar);
    L.push(collar);
    // 颈与头
    addSegment(L, neck, restWorld[neck], restWorld[head], 0.048, 0.046, mat.skin, false, false);
    addBall(L, head, restWorld[head].clone().add(new Vector3(0, 0.085, 0.012)), 0.095, mat.skin, [0.94, 1.06, 0.98]);
    addBall(L, head, restWorld[head].clone().add(new Vector3(0, 0.132, -0.012)), 0.099, mat.hair, [0.97, 0.66, 1.02]);
    addBall(L, head, restWorld[head].clone().add(new Vector3(0, 0.105, -0.105)), 0.05, mat.hair, [1, 1, 0.9]);

    for (const side of ['Left', 'Right']) {
      const arm = J(side + 'Arm'), armTw = J(side + 'ArmTw'), fore = J(side + 'ForeArm'), hand = J(side + 'Hand');
      const upLeg = J(side + 'UpLeg'), leg = J(side + 'Leg'), foot = J(side + 'Foot');
      const handEnd = J(side + 'HandMiddle2');
      // 肩、上臂、前臂与手套
      addBall(L, arm, restWorld[arm], 0.076, mat.jacket, [1.05, 0.95, 1.0]);
      addSegment(L, arm, restWorld[arm], restWorld[armTw], 0.062, 0.056, mat.jacket, false, true);
      addSegment(L, armTw, restWorld[armTw], restWorld[fore], 0.055, 0.05, mat.jacket, false, true);
      addSegment(L, fore, restWorld[fore], restWorld[hand], 0.05, 0.038, mat.jacket, true, true);
      addSegment(L, hand, restWorld[hand].clone().add(new Vector3(side === 'Left' ? 0.015 : -0.015, 0, 0)), restWorld[handEnd], 0.041, 0.032, mat.glove, true, true);
      // 裤腿
      addBall(L, upLeg, restWorld[upLeg], 0.088, mat.pants, [1, 1, 1]);
      addSegment(L, upLeg, restWorld[upLeg], restWorld[leg], 0.088, 0.064, mat.pants, false, true);
      addSegment(L, leg, restWorld[leg], restWorld[foot], 0.064, 0.045, mat.pants, false, true);
    }
  }

  function buildSkeleton() {
    const L = skeletonMeshes;
    const isFinger = (name: string) => /Hand(Index|Middle|Ring|Pinky|Thumb)/.test(name);
    rig.joints.forEach((joint, i) => {
      if (joint.parent < 0) return;
      const p = joint.parent;
      const a = restWorld[p], b = restWorld[i];
      const len = a.distanceTo(b);
      if (len < 0.004) return;
      const thin = isFinger(joint.name) && isFinger(rig.joints[p].name) ? 0.006 : 0.012;
      const geo = track(new CylinderGeometry(thin * 0.85, thin, len, 7, 1));
      const m = new Mesh(geo, mat.bone);
      m.position.copy(localInBone(p, a.clone().add(b).multiplyScalar(0.5)));
      m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
      jointNodes[p].add(m);
      L.push(m);
    });
    rig.joints.forEach((joint, i) => {
      const thin = isFinger(joint.name) ? 0.008 : 0.017;
      addBall(L, i, restWorld[i], thin, mat.joint);
    });
  }

  buildClothed();
  buildSkeleton();
  for (const m of skeletonMeshes) m.visible = false;

  // 冰鞋：两件靴子轨道；冰刀按上游固定偏移 (0, -0.093, 0) 挂在靴子坐标系里。
  function buildSkate(materialBoot: MeshStandardMaterial, materialSole: MeshStandardMaterial, materialBlade: MeshStandardMaterial, materialLace: MeshBasicMaterial) {
    const g = new Group();
    const cuff = new Mesh(track(new CylinderGeometry(0.054, 0.06, 0.17, 14, 1, false)), materialBoot);
    cuff.position.set(0, 0.05, -0.02);
    g.add(cuff);
    const body = new Mesh(track(new BoxGeometry(0.086, 0.085, 0.235)), materialBoot);
    body.position.set(0, -0.01, -0.075);
    g.add(body);
    const toe = new Mesh(getSphere(0.044), materialBoot);
    toe.position.set(0, -0.015, 0.035);
    toe.scale.set(0.98, 0.92, 1.0);
    g.add(toe);
    const sole = new Mesh(track(new BoxGeometry(0.092, 0.014, 0.275)), materialSole);
    sole.position.set(0, -0.048, -0.062);
    g.add(sole);
    for (let i = 0; i < 4; i++) {
      const lace = new Mesh(track(new BoxGeometry(0.062, 0.006, 0.008)), materialLace);
      lace.position.set(0, 0.035 - i * 0.022, 0.045 - i * 0.028);
      g.add(lace);
    }
    const blade = new Mesh(track(new BoxGeometry(0.006, 0.03, 0.31)), materialBlade);
    blade.position.set(0, -0.074, -0.05);
    g.add(blade);
    const pick = new Mesh(track(new BoxGeometry(0.008, 0.02, 0.024)), materialBlade);
    pick.position.set(0, -0.064, 0.096);
    g.add(pick);
    for (const z of [0.04, -0.15]) {
      const holder = new Mesh(track(new BoxGeometry(0.014, 0.032, 0.038)), materialBlade);
      holder.position.set(0, -0.056, z);
      g.add(holder);
    }
    return g;
  }

  const skates: Group[] = [];
  const bootEquipmentIndices: number[] = [];
  clip.equipment.forEach((e, idx) => {
    if (e.kind !== 'boot') return;
    bootEquipmentIndices.push(idx);
    const skate = buildSkate(mat.boot, mat.sole, mat.blade, mat.lace);
    scene.add(skate);
    skates.push(skate);
  });

  const shadowMat = track(new MeshBasicMaterial({ color: '#051516', transparent: true, opacity: 0.24, depthWrite: false }));
  const shadow = new Mesh(track(new CircleGeometry(0.36, 26)), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.006;
  scene.add(shadow);

  let view: ReferenceView = 'side';
  let pose: SampledPose = {
    quats: new Float32Array(rig.joints.length * 4),
    root: new Float32Array(3),
    equipment: new Float32Array(clip.equipment.length * 7),
  };
  let lastTime = 0;
  let lost = false;
  const tmpQ = new Quaternion();
  const target = new Vector3();
  const camPos = new Vector3();
  const camLook = new Vector3();

  function applyPose(timeSec: number) {
    lastTime = timeSec;
    pose = samplePose(clip, timeSec, pose);
    const q = pose.quats;
    for (let i = 0; i < jointNodes.length; i++) {
      tmpQ.set(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]);
      jointNodes[i].quaternion.copy(tmpQ);
    }
    figureRoot.position.set(pose.root[0], pose.root[1], pose.root[2]);
    figureRoot.updateMatrixWorld(true);
    for (let s = 0; s < skates.length; s++) {
      const e = bootEquipmentIndices[s];
      const base = e * 7;
      skates[s].position.set(pose.equipment[base], pose.equipment[base + 1], pose.equipment[base + 2]);
      skates[s].quaternion.set(pose.equipment[base + 3], pose.equipment[base + 4], pose.equipment[base + 5], pose.equipment[base + 6]);
    }
    const lift = Math.max(0, pose.root[1] - 0.95);
    const shrink = Math.max(0.55, 1.08 - lift * 0.42);
    shadow.position.set(pose.root[0], 0.006, pose.root[2]);
    shadow.scale.setScalar(shrink);
    shadowMat.opacity = Math.max(0.07, 0.25 - lift * 0.16);
    target.set(pose.root[0] * 0.75, 0, pose.root[2]);
    const lookY = 0.98 + lift * 0.35;
    const c = viewCamera[view](target, lookY);
    camPos.copy(c.pos);
    camLook.copy(c.look);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  function render() {
    if (lost) return;
    renderer.render(scene, camera);
  }

  function resize() {
    if (lost) return;
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 400;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h, false);
    }
    camera.aspect = w / Math.max(1, h);
    camera.fov = camera.aspect > 1.1 ? 36 : 38;
    camera.updateProjectionMatrix();
  }

  const onLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    onContextLost?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);

  const ro = new ResizeObserver(() => { if (!lost) { resize(); render(); } });
  ro.observe(canvas);

  resize();
  applyPose(0);
  render();

  return {
    setPose(timeSec: number) {
      if (lost) return;
      applyPose(timeSec);
      render();
    },
    setView(next: ReferenceView) {
      view = next;
      applyPose(lastTime);
      render();
    },
    setBodyMode(mode: ReferenceBodyMode) {
      const showClothed = mode === 'clothed';
      for (const m of clothedMeshes) m.visible = showClothed;
      for (const m of skeletonMeshes) m.visible = !showClothed;
      render();
    },
    resize() {
      resize();
      applyPose(lastTime);
      render();
    },
    dispose() {
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      for (const d of disposables) d.dispose();
      grid.geometry.dispose();
      (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach((m: { dispose: () => void }) => m.dispose());
      scene.clear();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch { /* 释放上下文失败不影响界面 */ }
    },
    isLost() { return lost; },
  };
}
