import * as THREE from 'three';
import type { TrainCarCollider } from '../attractions/AttractionsManager';
import { COLLECTIBLES, SNOWMEN, TRAIN_CENTER, TRAIN_TRACK_RADIUS_X } from '../core/constants';
import { ResourceTracker } from '../core/disposal';
import type { CircleCollider } from '../core/types';
import type { CollisionSystem } from '../systems/CollisionSystem';
import type { SnowballTarget } from '../systems/SnowballSystem';

interface Roamer {
  id: string;
  kind: 'elf' | 'npc' | 'reindeer' | 'rabbit' | 'puppy';
  group: THREE.Group;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  speed: number;
  waitTimer: number;
  throwCooldown: number;
  partyTimer?: number;
  followTimer?: number;
  angryTimer: number;
}

interface Bird {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  angle: number;
  radius: number;
  height: number;
  speed: number;
}

export interface SnowmanRuntime {
  id: string;
  x: number;
  z: number;
  stage: number; // 0..3
  group: THREE.Group;
  parts: {
    base: THREE.Mesh;
    mid: THREE.Mesh;
    head: THREE.Mesh;
    nose: THREE.Mesh;
    eyes: THREE.Group;
    hat: THREE.Group;
    scarf: THREE.Mesh;
    marker: THREE.Mesh;
  };
}

export interface CollectibleRuntime {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'gift' | 'star';
  mesh: THREE.Group;
  collected: boolean;
}

export class LivingEntities {
  public readonly group = new THREE.Group();
  private readonly tracker = new ResourceTracker();

  public readonly roamers: Roamer[] = [];
  public readonly snowmen: SnowmanRuntime[] = [];
  public readonly collectibles: CollectibleRuntime[] = [];
  public readonly roamerColliders: CircleCollider[] = [];
  private readonly birds: Bird[] = [];
  private elvesCount = 0;

  constructor(collision: CollisionSystem) {
    this.group.name = 'LivingEntities';
    this.buildElves();
    this.buildNPCs();
    this.buildAnimals();
    this.buildBirds();
    this.buildSnowmen(collision);
    this.buildCollectibles();
  }

  public getElvesCount(): number {
    return this.elvesCount;
  }

  public getSnowmenBuiltCount(): number {
    return this.snowmen.filter((s) => s.stage >= 3).length;
  }

  public getCollectiblesFoundCount(): number {
    return this.collectibles.filter((c) => c.collected).length;
  }

  public upgradeSnowman(id: string): number {
    const s = this.snowmen.find((item) => item.id === id);
    if (!s || s.stage >= 3) return s?.stage ?? 0;
    s.stage += 1;
    this.applySnowmanStage(s);
    return s.stage;
  }

  private applySnowmanStage(s: SnowmanRuntime): void {
    s.parts.base.visible = s.stage >= 1;
    s.parts.mid.visible = s.stage >= 1;
    s.parts.head.visible = s.stage >= 2;
    s.parts.eyes.visible = s.stage >= 2;
    s.parts.nose.visible = s.stage >= 2;
    s.parts.hat.visible = s.stage >= 3;
    s.parts.scarf.visible = s.stage >= 3;
    s.parts.marker.visible = s.stage < 3;
  }

  public markCollectibleFound(id: string): void {
    const c = this.collectibles.find((item) => item.id === id);
    if (!c) return;
    c.collected = true;
    c.mesh.visible = false;
  }

  public getSnowballTargets(playerPos: THREE.Vector3, onPlayerHit: () => void): SnowballTarget[] {
    const targets: SnowballTarget[] = [
      {
        id: 'player',
        type: 'player',
        getPosition: () => playerPos,
        radius: 0.75,
        onHit: onPlayerHit,
      },
    ];
    for (const r of this.roamers) {
      if (r.kind === 'elf' || r.kind === 'npc') {
        targets.push({
          id: r.id,
          type: r.kind,
          getPosition: () => r.group.position,
          radius: 0.75,
          onHit: (fromPlayer) => {
            if (fromPlayer) r.angryTimer = 6.0;
          },
        });
      }
    }
    for (const s of this.snowmen) {
      targets.push({
        id: s.id,
        type: 'snowman',
        getPosition: () => new THREE.Vector3(s.x, 0, s.z),
        radius: 0.9,
      });
    }
    return targets;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    collision: CollisionSystem,
    trainCars: readonly TrainCarCollider[],
    onEnemyThrow: (origin: THREE.Vector3, target: THREE.Vector3, kind: 'elf' | 'npc') => void,
    cars: readonly CircleCollider[],
    solids: readonly CircleCollider[] = [],
  ): void {
    // Roamers AI with static collider + moving holiday train car resolution
    for (let i = 0; i < this.roamers.length; i++) {
      const r = this.roamers[i];
      const col = this.roamerColliders[i];
      const radius = col?.radius ?? 0.55;
      if (r.angryTimer > 0) r.angryTimer -= dt;
      if (r.throwCooldown > 0) r.throwCooldown -= dt;

      // Sweet effect: dance on the spot, then tag along behind Santa
      if ((r.partyTimer ?? 0) > 0) {
        r.partyTimer! -= dt;
        r.group.rotation.y += dt * 9;
        r.group.position.set(r.x, Math.abs(Math.sin(elapsed * 9)) * 0.5, r.z);
        continue;
      }
      if ((r.followTimer ?? 0) > 0) {
        r.followTimer! -= dt;
        const near = Math.hypot(playerPos.x - r.x, playerPos.z - r.z) < 2.6;
        r.targetX = near ? r.x : playerPos.x;
        r.targetZ = near ? r.z : playerPos.z;
        r.waitTimer = 0;
      }

      const dx = r.targetX - r.x;
      const dz = r.targetZ - r.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.7 || r.waitTimer > 0) {
        if (r.waitTimer <= 0) {
          r.waitTimer = 1.0 + Math.random() * 2.0;
          // Pick a patrol waypoint outside static stalls/buildings and rail corridor
          for (let attempt = 0; attempt < 8; attempt++) {
            const a = Math.random() * Math.PI * 2;
            const rad = 4 + Math.random() * 9;
            const cx = r.homeX + Math.cos(a) * rad;
            const cz = r.homeZ + Math.sin(a) * rad;
            const trackDist = Math.hypot(cx - TRAIN_CENTER.x, cz - TRAIN_CENTER.z);
            const onTrack = Math.abs(trackDist - TRAIN_TRACK_RADIUS_X) < 1.9;
            if (!onTrack && !collision.resolveStaticXZ(cx, cz, radius + 0.15, 0).hitId) {
              r.targetX = cx;
              r.targetZ = cz;
              break;
            }
          }
        } else {
          r.waitTimer -= dt;
        }
      } else {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const step = r.speed * dt;
        const nextX = r.x + dirX * step;
        const nextZ = r.z + dirZ * step;

        const resolved = collision.resolveStaticXZ(nextX, nextZ, radius, 0);
        r.x = resolved.x;
        r.z = resolved.z;

        if (resolved.hitId) {
          // Deflect smoothly along the obstacle tangent so NPCs steer around stalls instead of clipping or getting stuck
          const nx = resolved.x - nextX;
          const nz = resolved.z - nextZ;
          const nLen = Math.hypot(nx, nz);
          const headingAngle = Math.atan2(dirX, dirZ);
          const steerSign = i % 2 === 0 ? 1 : -1;
          let deflectX: number;
          let deflectZ: number;
          if (nLen > 1e-4) {
            const ux = nx / nLen;
            const uz = nz / nLen;
            deflectX = -uz * steerSign + ux * 0.35;
            deflectZ = ux * steerSign + uz * 0.35;
          } else {
            const deflectedAngle = headingAngle + steerSign * 1.15;
            deflectX = Math.sin(deflectedAngle);
            deflectZ = Math.cos(deflectedAngle);
          }
          const dLen = Math.hypot(deflectX, deflectZ) || 1;
          deflectX /= dLen;
          deflectZ /= dLen;
          r.targetX = r.x + deflectX * 6.5;
          r.targetZ = r.z + deflectZ * 6.5;
          r.group.rotation.y = Math.atan2(deflectX, deflectZ);
        } else {
          r.group.rotation.y = Math.atan2(dirX, dirZ);
        }
      }

      // Dynamic collision against every moving holiday train car (oriented local-space OBB)
      for (let t = 0; t < trainCars.length; t++) {
        const tc = trainCars[t];
        const rx = r.x - tc.x;
        const rz = r.z - tc.z;
        // Fast bounding-circle reject
        const maxR = tc.radius + radius;
        if (rx * rx + rz * rz > maxR * maxR) continue;

        const cos = Math.cos(tc.yaw);
        const sin = Math.sin(tc.yaw);
        const localX = rx * cos - rz * sin;
        const localZ = rx * sin + rz * cos;

        const padW = tc.halfWidth + radius + 0.15;
        const padL = tc.halfLength + radius + 0.15;
        if (Math.abs(localX) < padW && Math.abs(localZ) < padL) {
          // Push colliding NPC outward away from the rail centerline
          let ox = r.x - TRAIN_CENTER.x;
          let oz = r.z - TRAIN_CENTER.z;
          const oLen = Math.hypot(ox, oz) || 1;
          ox /= oLen;
          oz /= oLen;

          const safeRadius = TRAIN_TRACK_RADIUS_X + tc.halfWidth + radius + 0.65;
          const pushed = collision.resolveStaticXZ(
            TRAIN_CENTER.x + ox * safeRadius,
            TRAIN_CENTER.z + oz * safeRadius,
            radius,
            0,
          );
          r.x = pushed.x;
          r.z = pushed.z;

          // Deflect heading outward + tangential so they walk cleanly away from the tracks
          const steerSign = i % 2 === 0 ? 1 : -1;
          let fx = ox * 0.8 + -oz * steerSign * 0.6;
          let fz = oz * 0.8 + ox * steerSign * 0.6;
          const fLen = Math.hypot(fx, fz) || 1;
          fx /= fLen;
          fz /= fLen;
          r.targetX = r.x + fx * 6.5;
          r.targetZ = r.z + fz * 6.5;
          r.waitTimer = 0;
          r.group.rotation.y = Math.atan2(fx, fz);
          break;
        }
      }

      const hop = r.kind === 'rabbit' ? Math.abs(Math.sin(elapsed * 8 + i)) * 0.35 : Math.abs(Math.sin(elapsed * 5 + i)) * 0.06;
      r.group.position.set(r.x, hop, r.z);
      // Walk cycle: joints swing while moving and rest while waiting
      const stride = r.waitTimer > 0 ? 0 : Math.sin(elapsed * 7 + i) * 0.5;
      for (const c of r.group.children) {
        if (c.userData.swing) c.rotation.x = stride * c.userData.swing;
      }

      if (col) {
        col.x = r.x;
        col.z = r.z;
      }

      // Elves & NPCs playfully throw snowballs back at Santa!
      if ((r.kind === 'elf' || r.kind === 'npc') && r.throwCooldown <= 0 && (r.followTimer ?? 0) <= 0) {
        const pDist = Math.hypot(playerPos.x - r.x, playerPos.z - r.z);
        const range = r.angryTimer > 0 ? 22 : 13;
        if (pDist < range && pDist > 3.2) {
          const chance = r.angryTimer > 0 ? 0.95 : 0.16;
          if (Math.random() < chance * dt * 2.0) {
            r.throwCooldown = r.angryTimer > 0 ? 3.2 : 9.0;
            r.group.rotation.y = Math.atan2(playerPos.x - r.x, playerPos.z - r.z);
            onEnemyThrow(new THREE.Vector3(r.x, 1.2, r.z), playerPos, r.kind);
          }
        }
      }
    }

    this.separateRoamers(playerPos, cars, solids, collision);

    // Birds circling overhead
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      b.angle += b.speed * dt;
      const x = Math.cos(b.angle) * b.radius;
      const z = Math.sin(b.angle) * b.radius;
      b.group.position.set(x, b.height + Math.sin(elapsed * 1.4 + i) * 1.2, z);
      b.group.rotation.y = -b.angle;
      const flap = Math.sin(elapsed * 10 + i * 1.7) * 0.65;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    // Snowman build markers
    for (let i = 0; i < this.snowmen.length; i++) {
      const s = this.snowmen[i];
      if (s.stage < 3) {
        s.parts.marker.rotation.y = elapsed * 2;
        s.parts.marker.position.y = 3.2 + Math.sin(elapsed * 3 + i) * 0.25;
      }
    }

    // Collectibles spin & hover
    for (let i = 0; i < this.collectibles.length; i++) {
      const c = this.collectibles[i];
      if (c.collected) continue;
      c.mesh.rotation.y = elapsed * 2.0 + i;
      c.mesh.position.y = c.y + Math.sin(elapsed * 2.8 + i) * 0.22;
    }
  }

  public reset(): void {
    for (const s of this.snowmen) {
      s.stage = 0;
      this.applySnowmanStage(s);
    }
    for (const c of this.collectibles) {
      c.collected = false;
      c.mesh.visible = true;
    }
    for (const r of this.roamers) {
      r.angryTimer = 0;
      r.throwCooldown = 3 + Math.random() * 5;
    }
  }

  /** Keeps people and animals from passing through moving cars, Santa and each other. */
  private separateRoamers(
    playerPos: THREE.Vector3,
    cars: readonly CircleCollider[],
    solids: readonly CircleCollider[],
    collision: CollisionSystem,
  ): void {
    for (let i = 0; i < this.roamers.length; i++) {
      const r = this.roamers[i];
      const col = this.roamerColliders[i];
      const radius = col.radius;
      const startX = r.x;
      const startZ = r.z;

      // Santa (ignored while he is up in the sleigh or on a high ride)
      if (playerPos.y < col.height) this.pushApart(r, playerPos.x, playerPos.z, radius + 0.55, 1);

      // Other people and animals: each side takes half of the push
      for (let j = i + 1; j < this.roamers.length; j++) {
        const other = this.roamers[j];
        const minDist = radius + this.roamerColliders[j].radius;
        const before = { x: r.x, z: r.z };
        this.pushApart(r, other.x, other.z, minDist, 0.5);
        this.pushApart(other, before.x, before.z, minDist, 0.5);
      }

      // Santa's own car, parked or moving
      for (const s of solids) this.pushApart(r, s.x, s.z, radius + s.radius, 1);

      // Cars drive around the city centre: treat each as a box and push out sideways
      for (const car of cars) {
        const len = Math.hypot(car.x, car.z) || 1;
        const ux = car.x / len;
        const uz = car.z / len;
        const side = (r.x - car.x) * ux + (r.z - car.z) * uz;
        const along = (r.z - car.z) * ux - (r.x - car.x) * uz;
        const halfWidth = 1.1 + radius;
        const halfLength = 1.97 + radius;
        if (Math.abs(side) < halfWidth && Math.abs(along) < halfLength) {
          const push = (side >= 0 ? halfWidth : -halfWidth) - side;
          r.x += ux * push;
          r.z += uz * push;
        }
      }

      if (r.x !== startX || r.z !== startZ) {
        const resolved = collision.resolveStaticXZ(r.x, r.z, radius, 0);
        r.x = resolved.x;
        r.z = resolved.z;
      }
    }

    for (let i = 0; i < this.roamers.length; i++) {
      const r = this.roamers[i];
      r.group.position.x = r.x;
      r.group.position.z = r.z;
      this.roamerColliders[i].x = r.x;
      this.roamerColliders[i].z = r.z;
    }
  }

  private pushApart(r: Roamer, x: number, z: number, minDist: number, share: number): void {
    const dx = r.x - x;
    const dz = r.z - z;
    const dist = Math.hypot(dx, dz);
    if (dist >= minDist || dist < 1e-4) return;
    const push = ((minDist - dist) / dist) * share;
    r.x += dx * push;
    r.z += dz * push;
  }

  private addRoamer(
    id: string,
    kind: Roamer['kind'],
    group: THREE.Group,
    homeX: number,
    homeZ: number,
    speed: number,
    radius: number,
  ): void {
    group.position.set(homeX, 0, homeZ);
    this.group.add(group);
    this.roamers.push({
      id,
      kind,
      group,
      homeX,
      homeZ,
      x: homeX,
      z: homeZ,
      targetX: homeX,
      targetZ: homeZ,
      speed,
      waitTimer: Math.random() * 1.5,
      throwCooldown: 4 + Math.random() * 6,
      angryTimer: 0,
    });
    this.roamerColliders.push({ id: `${id}-col`, x: homeX, z: homeZ, radius, height: 1.8 });
  }

  private part(
    g: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material,
    x: number, y: number, z: number, rx = 0, rz = 0,
  ): THREE.Mesh {
    const m = new THREE.Mesh(this.tracker.trackGeometry(geo), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, 0, rz);
    m.castShadow = true;
    g.add(m);
    return m;
  }

  // Joint that swings while walking; dir sets the phase
  private pivot(g: THREE.Group, x: number, y: number, z: number, dir: number): THREE.Group {
    const p = new THREE.Group();
    p.position.set(x, y, z);
    p.userData.swing = dir;
    g.add(p);
    return p;
  }

  /** Legs, boots, arms, mittens and a face for elves and townspeople (front is +Z). */
  private addLimbs(g: THREE.Group, coat: THREE.Material, skin: THREE.Material, headY: number, shoulderY: number): void {
    const dark = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x3a3f55, roughness: 0.8 }));
    for (const sx of [-1, 1]) {
      const leg = this.pivot(g, sx * 0.14, 0.47, 0, sx);
      this.part(leg, new THREE.CylinderGeometry(0.09, 0.09, 0.45, 8), dark, 0, -0.23, 0);
      this.part(leg, new THREE.BoxGeometry(0.17, 0.11, 0.3), dark, 0, -0.41, 0.07);
      const arm = this.pivot(g, sx * 0.3, shoulderY, 0, -sx);
      this.part(arm, new THREE.CylinderGeometry(0.07, 0.08, 0.58, 8), coat, sx * 0.07, -0.24, 0, 0, sx * 0.35);
      this.part(arm, new THREE.SphereGeometry(0.09, 8, 6), skin, sx * 0.18, -0.53, 0);
      this.part(g, new THREE.SphereGeometry(0.035, 6, 6), dark, sx * 0.09, headY + 0.04, 0.23);
    }
    this.part(g, new THREE.SphereGeometry(0.05, 8, 6), skin, 0, headY - 0.04, 0.26);
  }

  /** Gives a sweet to the closest elf or townsperson within reach. */
  giveSweet(x: number, z: number): boolean {
    const d = (r: { x: number; z: number }) => Math.hypot(r.x - x, r.z - z);
    const target = this.roamers
      .filter((r) => (r.kind === 'elf' || r.kind === 'npc') && d(r) < 3.5 && (r.followTimer ?? 0) <= 0)
      .sort((a, b) => d(a) - d(b))[0];
    if (!target) return false;
    target.partyTimer = 3;
    target.followTimer = 20;
    target.angryTimer = 0;
    return true;
  }

  private buildElves(): void {
    const spots: Array<[number, number]> = [
      [-8, 30], [9, 30], [-10, 8], [10, 6], [6, -12], [-8, -14],
    ];
    this.elvesCount = spots.length;

    const greenMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x2b8a3e, roughness: 0.6 }));
    const redMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.6 }));
    const skinMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf7cbb0, roughness: 0.75 }));
    const goldMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf7c948 }));

    spots.forEach(([x, z], i) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.ConeGeometry(0.4, 0.75, 10)),
        i % 2 === 0 ? greenMat : redMat,
      );
      body.position.y = 0.72;
      body.castShadow = true;
      g.add(body);

      const head = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.24, 10, 8)), skinMat);
      head.position.y = 1.15;
      g.add(head);

      const hat = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.ConeGeometry(0.26, 0.58, 10)),
        i % 2 === 0 ? redMat : greenMat,
      );
      hat.position.y = 1.56;
      g.add(hat);

      const bell = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.07, 6, 6)), goldMat);
      bell.position.y = 1.85;
      g.add(bell);

      this.addLimbs(g, i % 2 === 0 ? greenMat : redMat, skinMat, 1.15, 0.98);
      this.addRoamer(`elf-${i}`, 'elf', g, x, z, 2.3, 0.55);
    });
  }

  private buildNPCs(): void {
    const spots: Array<[number, number, number]> = [
      [14, 38, 0x3b82f6],
      [-14, 38, 0xec4899],
      [26, 18, 0x8b5cf6],
      [-28, 22, 0xf97316],
      [22, -6, 0x14b8a6],
    ];
    const skinMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf0c0a0, roughness: 0.75 }));
    const beanieMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf7c948, roughness: 0.7 }));

    spots.forEach(([x, z, color], i) => {
      const g = new THREE.Group();
      const coatMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
      const body = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.27, 0.34, 0.8, 10)), coatMat);
      body.position.y = 0.82;
      body.castShadow = true;
      g.add(body);
      const head = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.25, 10, 8)), skinMat);
      head.position.y = 1.45;
      this.addLimbs(g, coatMat, skinMat, 1.45, 1.18);
      g.add(head);
      const beanie = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.26, 10, 6)), beanieMat);
      beanie.scale.y = 0.6;
      beanie.position.y = 1.62;
      g.add(beanie);
      this.addRoamer(`npc-${i}`, 'npc', g, x, z, 1.6, 0.6);
    });
  }

  private buildAnimals(): void {
    const deerMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 }));
    const rabbitMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf8f9fa, roughness: 0.9 }));
    const puppyMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xc68642, roughness: 0.85 }));

    const darkMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.8 }));
    const creamMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf1e3c6, roughness: 0.8 }));
    const noseMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.5 }));
    const pinkMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf4a6b8, roughness: 0.8 }));

    // 2 Reindeer
    [[-34, 34], [34, 34]].forEach(([x, z], i) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.45, 12, 10)), deerMat);
      body.scale.set(0.8, 0.82, 1.7);
      body.position.y = 0.95;
      body.castShadow = true;
      g.add(body);
      const head = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.26, 10, 8)), deerMat);
      head.scale.z = 1.3;
      head.position.set(0, 1.55, 0.78);
      g.add(head);
      for (const sx of [-0.22, 0.22]) {
        for (const sz of [-0.52, 0.52]) {
          const leg = this.pivot(g, sx, 0.75, sz, sx * sz > 0 ? 1 : -1);
          this.part(leg, new THREE.CylinderGeometry(0.08, 0.055, 0.75, 8), deerMat, 0, -0.37, 0);
          this.part(leg, new THREE.CylinderGeometry(0.07, 0.08, 0.1, 8), darkMat, 0, -0.7, 0);
        }
      }
      this.part(g, new THREE.CylinderGeometry(0.15, 0.22, 0.7, 8), deerMat, 0, 1.35, 0.68, 0.55);
      this.part(g, new THREE.BoxGeometry(0.24, 0.22, 0.26), creamMat, 0, 1.47, 1.14);
      this.part(g, new THREE.SphereGeometry(0.08, 8, 6), noseMat, 0, 1.52, 1.29);
      this.part(g, new THREE.ConeGeometry(0.12, 0.34, 8), creamMat, 0, 1.08, -0.82, -1.1);
      for (const sx of [-1, 1]) {
        this.part(g, new THREE.SphereGeometry(0.045, 6, 6), darkMat, sx * 0.19, 1.65, 0.94);
        this.part(g, new THREE.ConeGeometry(0.08, 0.26, 6), deerMat, sx * 0.24, 1.8, 0.66, 0, -sx * 0.9);
        this.part(g, new THREE.CylinderGeometry(0.035, 0.05, 0.6, 6), creamMat, sx * 0.22, 2.02, 0.7, 0, -sx * 0.45);
        this.part(g, new THREE.CylinderGeometry(0.025, 0.035, 0.32, 6), creamMat, sx * 0.38, 2.14, 0.7, 0, -sx * 1.2);
      }
      this.addRoamer(`reindeer-${i}`, 'reindeer', g, x, z, 1.8, 0.9);
    });

    // 3 Rabbits
    [[-22, 42], [22, 44], [-38, -28]].forEach(([x, z], i) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.28, 8, 6)), rabbitMat);
      body.position.y = 0.28;
      g.add(body);
      const earGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.05, 0.06, 0.34, 6));
      for (const sx of [-0.1, 0.1]) {
        const ear = new THREE.Mesh(earGeo, rabbitMat);
        ear.position.set(sx, 0.78, 0.18);
        g.add(ear);
      }
      this.part(g, new THREE.SphereGeometry(0.19, 10, 8), rabbitMat, 0, 0.47, 0.22);
      this.part(g, new THREE.SphereGeometry(0.1, 8, 6), rabbitMat, 0, 0.32, -0.3);
      this.part(g, new THREE.SphereGeometry(0.035, 6, 6), pinkMat, 0, 0.45, 0.41);
      for (const sx of [-1, 1]) {
        this.part(g, new THREE.SphereGeometry(0.03, 6, 6), darkMat, sx * 0.09, 0.53, 0.37);
        this.part(g, new THREE.SphereGeometry(0.09, 8, 6), rabbitMat, sx * 0.17, 0.08, 0.14);
      }
      this.addRoamer(`rabbit-${i}`, 'rabbit', g, x, z, 2.2, 0.35);
    });

    // 2 Puppies
    [[6, 46], [-8, 12]].forEach(([x, z], i) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.23, 10, 8)), puppyMat);
      body.scale.z = 1.65;
      body.position.y = 0.42;
      g.add(body);
      const head = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.2, 8, 6)), puppyMat);
      head.position.set(0, 0.7, 0.42);
      g.add(head);
      this.part(g, new THREE.BoxGeometry(0.17, 0.13, 0.18), creamMat, 0, 0.65, 0.63);
      this.part(g, new THREE.SphereGeometry(0.05, 8, 6), darkMat, 0, 0.69, 0.73);
      this.part(g, new THREE.CylinderGeometry(0.035, 0.05, 0.36, 6), puppyMat, 0, 0.68, -0.44, -0.7);
      for (const sx of [-1, 1]) {
        this.part(g, new THREE.SphereGeometry(0.03, 6, 6), darkMat, sx * 0.08, 0.76, 0.6);
        this.part(g, new THREE.BoxGeometry(0.07, 0.24, 0.12), darkMat, sx * 0.21, 0.72, 0.4, 0, sx * 0.3);
        for (const sz of [-0.27, 0.27]) {
          const leg = this.pivot(g, sx * 0.13, 0.32, sz, sx * sz > 0 ? 1 : -1);
          this.part(leg, new THREE.CylinderGeometry(0.06, 0.05, 0.32, 8), puppyMat, 0, -0.16, 0);
        }
      }
      this.addRoamer(`puppy-${i}`, 'puppy', g, x, z, 2.5, 0.45);
    });
  }

  private buildBirds(): void {
    const birdMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xe6eef7, side: THREE.DoubleSide }));
    const wingGeo = this.tracker.trackGeometry(new THREE.PlaneGeometry(0.9, 0.32));
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const lw = new THREE.Mesh(wingGeo, birdMat);
      lw.position.x = -0.45;
      lw.rotation.x = Math.PI / 2;
      const rw = new THREE.Mesh(wingGeo, birdMat);
      rw.position.x = 0.45;
      rw.rotation.x = Math.PI / 2;
      g.add(lw, rw);
      this.group.add(g);
      this.birds.push({
        group: g,
        leftWing: lw,
        rightWing: rw,
        angle: (i / 8) * Math.PI * 2,
        radius: 18 + (i % 3) * 14,
        height: 20 + (i % 4) * 3.5,
        speed: 0.25 + (i % 3) * 0.08,
      });
    }
  }

  private buildSnowmen(collision: CollisionSystem): void {
    const snowMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.86 }));
    const carrotMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf76707, roughness: 0.5 }));
    const coalMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x1a1d24 }));
    const scarfMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.7 }));
    const markerMat = this.tracker.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0x67d1ff, transparent: true, opacity: 0.9 }),
    );

    for (const def of SNOWMEN) {
      const g = new THREE.Group();
      g.position.set(def.x, 0, def.z);

      // Mound always visible at stage 0
      const mound = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(1.1, 12, 8)), snowMat);
      mound.scale.set(1.2, 0.28, 1.2);
      mound.position.y = 0.1;
      g.add(mound);

      const base = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.85, 14, 12)), snowMat);
      base.position.y = 0.78;
      base.castShadow = true;
      g.add(base);

      const mid = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.62, 14, 12)), snowMat);
      mid.position.y = 1.85;
      mid.castShadow = true;
      g.add(mid);

      const head = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.42, 14, 12)), snowMat);
      head.position.y = 2.66;
      head.castShadow = true;
      g.add(head);

      const eyes = new THREE.Group();
      for (const sx of [-0.14, 0.14]) {
        const e = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.055, 6, 6)), coalMat);
        e.position.set(sx, 2.74, 0.37);
        eyes.add(e);
      }
      g.add(eyes);

      const nose = new THREE.Mesh(this.tracker.trackGeometry(new THREE.ConeGeometry(0.075, 0.48, 8)), carrotMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 2.65, 0.56);
      g.add(nose);

      const hat = new THREE.Group();
      const brim = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.48, 0.48, 0.08, 12)), coalMat);
      brim.position.y = 3.04;
      const top = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.28, 0.3, 0.56, 12)), coalMat);
      top.position.y = 3.36;
      hat.add(brim, top);
      g.add(hat);

      const scarf = new THREE.Mesh(this.tracker.trackGeometry(new THREE.TorusGeometry(0.42, 0.09, 8, 16)), scarfMat);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 2.28;
      g.add(scarf);

      const marker = new THREE.Mesh(this.tracker.trackGeometry(new THREE.OctahedronGeometry(0.38, 0)), markerMat);
      marker.position.y = 3.2;
      g.add(marker);

      const runtime: SnowmanRuntime = {
        id: def.id,
        x: def.x,
        z: def.z,
        stage: 0,
        group: g,
        parts: { base, mid, head, nose, eyes, hat, scarf, marker },
      };
      this.applySnowmanStage(runtime);
      this.group.add(g);
      this.snowmen.push(runtime);
      collision.addCircle({ id: def.id, x: def.x, z: def.z, radius: 1.0, height: 3.5 });
    }
  }

  private buildCollectibles(): void {
    const giftMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xe63946, emissive: 0x771111, roughness: 0.3 }),
    );
    const ribbonMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf7c948, emissive: 0xa67c00, metalness: 0.6 }),
    );
    const starMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xf5b727, emissiveIntensity: 1.4, metalness: 0.7 }),
    );

    for (const c of COLLECTIBLES) {
      const g = new THREE.Group();
      g.position.set(c.x, c.y, c.z);
      if (c.kind === 'gift') {
        g.add(new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.75, 0.75, 0.75)), giftMat));
        g.add(new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.8, 0.16, 0.2)), ribbonMat));
        g.add(new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.2, 0.16, 0.8)), ribbonMat));
      } else {
        g.add(new THREE.Mesh(this.tracker.trackGeometry(new THREE.OctahedronGeometry(0.55, 0)), starMat));
      }
      this.group.add(g);
      this.collectibles.push({ ...c, mesh: g, collected: false });
    }
  }

  public dispose(): void {
    this.tracker.disposeAll();
  }
}

