import * as THREE from 'three';

interface Snowball {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  radius: number;
  fromPlayer: boolean;
  life: number;
  active: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface SnowballTarget {
  id: string;
  type: 'npc' | 'elf' | 'car' | 'snowman' | 'player';
  getPosition: () => THREE.Vector3;
  radius: number;
  onHit?: (fromPlayer: boolean) => void;
}

export class SnowballSystem {
  public readonly group = new THREE.Group();
  private readonly sphereGeo = new THREE.SphereGeometry(1, 12, 10);
  private readonly ballMat = new THREE.MeshStandardMaterial({
    color: 0xf4f9ff,
    roughness: 0.65,
    metalness: 0.05,
  });
  private readonly enemyBallMat = new THREE.MeshStandardMaterial({
    color: 0xd9eeff,
    roughness: 0.55,
    metalness: 0.08,
  });
  private readonly balls: Snowball[] = [];
  private readonly bursts: BurstParticle[] = [];

  public thrownCount = 0;
  public hitCount = 0;

  constructor() {
    this.group.name = 'SnowballSystem';
  }

  public spawn(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    charge: number,
    fromPlayer: boolean,
  ): void {
    const clamped = Math.max(0, Math.min(1, charge));
    const radius = fromPlayer ? 0.19 + clamped * 0.24 : 0.18;
    const speed = fromPlayer ? 19 + clamped * 16 : 14;
    const lift = fromPlayer ? 4.2 + clamped * 3.8 : 4.5;

    const mesh = new THREE.Mesh(
      this.sphereGeo,
      fromPlayer ? this.ballMat : this.enemyBallMat,
    );
    mesh.scale.setScalar(radius);
    mesh.position.copy(origin);
    mesh.castShadow = false;
    this.group.add(mesh);

    const vel = direction.clone().normalize().multiplyScalar(speed);
    vel.y += lift;

    this.balls.push({
      mesh,
      vel,
      radius,
      fromPlayer,
      life: 3.4,
      active: true,
    });

    if (fromPlayer) this.thrownCount += 1;
  }

  public update(
    dt: number,
    targets: SnowballTarget[],
    getGroundHeight: (x: number, z: number) => number,
    onHitEvent: (type: SnowballTarget['type'] | 'world', fromPlayer: boolean, targetId: string) => void,
    isSolid: (x: number, y: number, z: number) => boolean,
  ): void {
    const gravity = 19;

    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.life -= dt;
      b.vel.y -= gravity * dt;
      b.mesh.position.addScaledVector(b.vel, dt);

      let hit = false;
      const pos = b.mesh.position;

      // Target hit checks
      for (let j = 0; j < targets.length; j++) {
        const t = targets[j];
        if (b.fromPlayer && t.type === 'player') continue;
        if (!b.fromPlayer && t.type !== 'player') continue;
        const tp = t.getPosition();
        const dx = pos.x - tp.x;
        const dy = pos.y - (tp.y + 0.9);
        const dz = pos.z - tp.z;
        const r = b.radius + t.radius;
        if (dx * dx + dy * dy + dz * dz < r * r) {
          this.spawnBurst(pos, 8);
          t.onHit?.(b.fromPlayer);
          if (b.fromPlayer) this.hitCount += 1;
          onHitEvent(t.type, b.fromPlayer, t.id);
          hit = true;
          break;
        }
      }

      // Walls, trees, cars and other solid things stop the ball
      if (!hit && isSolid(pos.x, pos.y, pos.z)) {
        this.spawnBurst(pos, 6);
        onHitEvent('world', b.fromPlayer, 'obstacle');
        hit = true;
      }

      // Ground check
      const groundY = getGroundHeight(pos.x, pos.z);
      if (!hit && pos.y <= groundY + b.radius) {
        this.spawnBurst(new THREE.Vector3(pos.x, groundY + 0.1, pos.z), 6);
        onHitEvent('world', b.fromPlayer, 'ground');
        hit = true;
      }

      if (hit || b.life <= 0) {
        this.group.remove(b.mesh);
        this.balls.splice(i, 1);
      }
    }

    // Update impact bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const p = this.bursts[i];
      p.life -= dt;
      p.vel.y -= 12 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const s = Math.max(0.01, (p.life / p.maxLife) * 0.14);
      p.mesh.scale.setScalar(s);
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        this.bursts.splice(i, 1);
      }
    }
  }

  private spawnBurst(pos: THREE.Vector3, count: number): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sphereGeo, this.ballMat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(0.12);
      this.group.add(mesh);
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 2.0 + Math.random() * 3.5;
      this.bursts.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 2.2 + Math.random() * 2.5, Math.sin(angle) * spd),
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
      });
    }
  }

  public reset(): void {
    for (const b of this.balls) this.group.remove(b.mesh);
    for (const p of this.bursts) this.group.remove(p.mesh);
    this.balls.length = 0;
    this.bursts.length = 0;
    this.thrownCount = 0;
    this.hitCount = 0;
  }

  public dispose(): void {
    this.reset();
    this.sphereGeo.dispose();
    this.ballMat.dispose();
    this.enemyBallMat.dispose();
  }
}

