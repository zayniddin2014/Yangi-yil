import * as THREE from 'three';
import type { CollisionSystem } from '../systems/CollisionSystem';

export const ZOO = { x: 55, z: 60, halfW: 14, halfD: 11 };
export const ZOO_ANIMALS = [
  { id: 'fil', name: 'Fil', x: 47, z: 66 },
  { id: 'jirafa', name: 'Jirafa', x: 63, z: 66 },
  { id: 'ayiq', name: 'Ayiq', x: 47, z: 55 },
  { id: 'panda', name: 'Panda', x: 63, z: 55 },
];
/** Areas the forest must leave empty. */
export const CLEAR_ZONES = [
  { x: ZOO.x, z: ZOO.z, r: 20 },
  { x: -62, z: 55, r: 12 },
  { x: 50, z: -76, r: 10 },
];

type Tracker = {
  trackGeometry<T extends THREE.BufferGeometry>(g: T): T;
  trackMaterial<T extends THREE.Material>(m: T): T;
};

export function buildExtras(group: THREE.Group, tracker: Tracker, collision: CollisionSystem): (dt: number, time: number) => void {
  const mats = new Map<number, THREE.Material>();
  const mat = (color: number) => {
    let m = mats.get(color);
    if (!m) mats.set(color, (m = tracker.trackMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.75 }))));
    return m;
  };
  const sphere = tracker.trackGeometry(new THREE.SphereGeometry(1, 14, 10));
  const box = tracker.trackGeometry(new THREE.BoxGeometry(1, 1, 1));
  const cyl = tracker.trackGeometry(new THREE.CylinderGeometry(1, 1, 1, 10));
  // Animal parts go into their own group so the whole animal can walk
  let target: THREE.Group = group;
  const walkers: Array<{
    a: (typeof ZOO_ANIMALS)[number];
    g: THREE.Group;
    box: { id: string; minX: number; maxX: number; minZ: number; maxZ: number; height: number };
    tx: number;
    tz: number;
    wait: number;
  }> = [];
  const put = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    m.position.sub(target.position);
    target.add(m);
    return m;
  };
  const solid = (id: string, x: number, z: number, hw: number, hd: number, height = 2) =>
    collision.addBox({ id, minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, height });

  // Zoo fence with a gate in the middle of the side facing the city (-Z)
  const { x: zx, z: zz, halfW: w, halfD: d } = ZOO;
  const fence = (id: string, x: number, z: number, hw: number, hd: number) => {
    for (const y of [0.55, 1.1]) put(box, 0x8d5524, x, y, z, hw * 2, 0.14, hd * 2);
    const n = Math.ceil(Math.max(hw, hd) / 1.2);
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * 2 - 1;
      put(box, 0x6f4518, x + (hw > hd ? t * hw : 0), 0.7, z + (hw > hd ? 0 : t * hd), 0.22, 1.4, 0.22);
    }
    solid(id, x, z, hw, hd, 1.4);
  };
  fence('zoo-back', zx, zz + d, w, 0.15);
  fence('zoo-left', zx - w, zz, 0.15, d);
  fence('zoo-right', zx + w, zz, 0.15, d);
  const side = (w - 3) / 2;
  fence('zoo-front-l', zx - 3 - side, zz - d, side, 0.15);
  fence('zoo-front-r', zx + 3 + side, zz - d, side, 0.15);

  // Gate arch and sign
  for (const sx of [-3, 3]) {
    put(cyl, 0x2d6a4f, zx + sx, 2, zz - d, 0.25, 4, 0.25);
    solid(`zoo-gate-${sx}`, zx + sx, zz - d, 0.25, 0.25, 4);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff5db';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#2d6a4f';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HAYVONOT BOG‘I', 256, 50);
  const tex = new THREE.CanvasTexture(canvas);
  const signMat = tracker.trackMaterial(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  const sign = new THREE.Mesh(tracker.trackGeometry(new THREE.PlaneGeometry(6.4, 1.2)), signMat);
  sign.position.set(zx, 4.4, zz - d);
  sign.rotation.y = Math.PI; // readable from the city side
  group.add(sign);

  // Animals face the gate (-Z)
  for (const a of ZOO_ANIMALS) {
    const { x, z } = a;
    target = new THREE.Group();
    target.position.set(x, 0, z);
    group.add(target);
    const legs = (color: number, h: number, r: number, gx: number, gz: number) => {
      for (const sx of [-gx, gx]) for (const sz of [-gz, gz]) put(cyl, color, x + sx, h / 2, z + sz, r, h, r);
    };
    const eyes = (y: number, gap: number, fz: number) => {
      for (const sx of [-gap, gap]) put(sphere, 0x111111, x + sx, y, z - fz, 0.08, 0.08, 0.08);
    };
    if (a.id === 'fil') {
      const c = 0x8d99ae;
      legs(c, 1.2, 0.3, 0.7, 0.9);
      put(sphere, c, x, 1.9, z, 1.3, 1.1, 1.6);
      put(sphere, c, x, 2.4, z - 1.5, 0.8, 0.8, 0.7);
      put(cyl, c, x, 1.55, z - 2.2, 0.2, 1.6, 0.2).rotation.x = 0.35;
      for (const sx of [-1, 1]) put(sphere, c, x + sx * 0.85, 2.45, z - 1.3, 0.55, 0.7, 0.12);
      eyes(2.6, 0.35, 2.13);
    } else if (a.id === 'jirafa') {
      const c = 0xf4b942;
      legs(c, 1.8, 0.14, 0.4, 0.6);
      put(sphere, c, x, 2.2, z, 0.65, 0.6, 1.05);
      put(cyl, c, x, 3.5, z - 0.9, 0.2, 2.4, 0.2).rotation.x = -0.25;
      put(sphere, c, x, 4.75, z - 1.3, 0.34, 0.34, 0.55);
      for (const sx of [-0.15, 0.15]) put(cyl, 0x6f4518, x + sx, 5.15, z - 1.15, 0.05, 0.4, 0.05);
      for (const [sx, y, sz] of [[0.6, 2.3, -0.3], [-0.6, 2.1, 0.3], [0.55, 2, 0.5], [-0.55, 2.4, -0.4]])
        put(sphere, 0x8d5524, x + sx, y, z + sz, 0.1, 0.22, 0.22);
      eyes(4.85, 0.25, 1.65);
    } else {
      const panda = a.id === 'panda';
      const c = panda ? 0xf8f9fa : 0x7f4f24;
      const dark = panda ? 0x22252b : 0x5c3a1e;
      legs(dark, 0.7, 0.26, 0.5, 0.45);
      put(sphere, c, x, 1.25, z, 0.95, 0.9, 1.05);
      put(sphere, c, x, 2.3, z - 0.6, 0.65, 0.6, 0.6);
      for (const sx of [-0.45, 0.45]) {
        put(sphere, dark, x + sx, 2.85, z - 0.55, 0.22, 0.22, 0.15);
        if (panda) put(sphere, dark, x + sx * 0.55, 2.4, z - 1.12, 0.17, 0.2, 0.08);
      }
      put(sphere, panda ? c : 0xc68642, x, 2.1, z - 1.15, 0.28, 0.2, 0.2);
      put(sphere, 0x111111, x, 2.17, z - 1.36, 0.09, 0.07, 0.06);
      eyes(2.42, 0.25, 1.2);
    }
    const box = { id: `zoo-${a.id}`, minX: x - 1.1, maxX: x + 1.1, minZ: z - 1.1, maxZ: z + 1.1, height: 2 };
    collision.addBox(box);
    walkers.push({ a, g: target, box, tx: x, tz: z, wait: Math.random() * 3 });
  }
  target = group;

  // Igloo village
  for (const [i, [x, z]] of [[-66, 58], [-58, 51], [-58, 62]].entries()) {
    put(sphere, 0xe8f4ff, x, 0, z, 2.6, 2.4, 2.6);
    put(cyl, 0xd4e8f7, x, 0.6, z - 2.4, 0.9, 1.2, 0.9).rotation.x = Math.PI / 2;
    put(sphere, 0x1d2a3a, x, 0.55, z - 3, 0.6, 0.7, 0.1);
    solid(`igloo-${i}`, x, z, 2.2, 2.6, 2.4);
  }

  // Giant presents and candy canes
  for (const [i, [x, z, s, c]] of [[47, -76, 3, 0xc92a2a], [52, -73, 2, 0x1971c2], [53, -79, 2.4, 0x2b8a3e]].entries()) {
    put(box, c, x, s / 2, z, s, s, s);
    put(box, 0xf7c948, x, s / 2, z, s * 1.04, s * 1.02, s * 0.18);
    put(box, 0xf7c948, x, s / 2, z, s * 0.18, s * 1.03, s * 1.04);
    for (const sx of [-1, 1]) put(sphere, 0xf7c948, x + sx * s * 0.16, s * 1.1, z, s * 0.18, s * 0.12, s * 0.12);
    solid(`gift-${i}`, x, z, s / 2, s / 2, s);
  }
  const hook = tracker.trackGeometry(new THREE.TorusGeometry(0.6, 0.18, 8, 14, Math.PI));
  for (const [x, z] of [[43, -72], [57, -75], [45, -82], [-63, 46], [-68, 50]]) {
    put(cyl, 0xe63946, x, 1.5, z, 0.18, 3, 0.18);
    solid(`cane-${x}-${z}`, x, z, 0.18, 0.18, 3);
    for (const y of [0.6, 1.5, 2.4]) put(cyl, 0xffffff, x, y, z, 0.19, 0.3, 0.19);
    put(hook, 0xe63946, x + 0.6, 3, z, 1, 1, 1);
  }

  // Slow wandering inside the fence
  return (dt, time) => {
    walkers.forEach((w, i) => {
      const p = w.g.position;
      const dx = w.tx - p.x;
      const dz = w.tz - p.z;
      const dist = Math.hypot(dx, dz);
      if (w.wait > 0) {
        w.wait -= dt;
        p.y = 0;
      } else if (dist < 0.3) {
        // New spot in this animal's own quarter, so animals never overlap
        const qx = i % 2 === 0 ? -1 : 1;
        const qz = i < 2 ? 1 : -1;
        w.tx = ZOO.x + qx * (3 + Math.random() * 7.5);
        w.tz = ZOO.z + qz * (2.5 + Math.random() * 5);
        w.wait = 1 + Math.random() * 3;
      } else {
        const step = Math.min(dist, 1.4 * dt);
        p.x += (dx / dist) * step;
        p.z += (dz / dist) * step;
        p.y = Math.abs(Math.sin(time * 6 + i)) * 0.12;
        w.g.rotation.y = Math.atan2(dx, dz) + Math.PI; // models face -Z
      }
      w.a.x = p.x;
      w.a.z = p.z;
      w.box.minX = p.x - 1.1;
      w.box.maxX = p.x + 1.1;
      w.box.minZ = p.z - 1.1;
      w.box.maxZ = p.z + 1.1;
    });
  };
}
