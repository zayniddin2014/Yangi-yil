import * as THREE from 'three';

interface Spark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const COLORS = [0xff4d6d, 0xf7c948, 0x4cc9f0, 0x2dc653, 0xb5179e, 0xffffff];

export class FireworksSystem {
  public readonly group = new THREE.Group();
  private readonly geo = new THREE.SphereGeometry(0.18, 6, 6);
  private readonly mats: THREE.MeshBasicMaterial[];
  private readonly sparks: Spark[] = [];
  private active = false;
  private spawnTimer = 0;

  constructor() {
    this.group.name = 'FireworksSystem';
    this.mats = COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c }));
  }

  public setActive(active: boolean): void {
    this.active = active;
  }

  public burstAt(origin: THREE.Vector3): void {
    const mat = this.mats[Math.floor(Math.random() * this.mats.length)];
    const count = 26;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.position.copy(origin);
      this.group.add(mesh);

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = 6 + Math.random() * 8;
      const vel = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd + 2,
        Math.sin(phi) * Math.sin(theta) * spd,
      );
      this.sparks.push({
        mesh,
        vel,
        life: 1.4 + Math.random() * 0.6,
        maxLife: 2.0,
      });
    }
  }

  public update(dt: number, onBurstSound?: () => void): void {
    if (this.active) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 0.75 + Math.random() * 0.55;
        const bx = (Math.random() - 0.5) * 26;
        const by = 22 + Math.random() * 14;
        const bz = (Math.random() - 0.5) * 22;
        this.burstAt(new THREE.Vector3(bx, by, bz));
        onBurstSound?.();
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      s.vel.multiplyScalar(0.98);
      s.vel.y -= 5.2 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      const scale = Math.max(0.01, (s.life / s.maxLife) * 1.3);
      s.mesh.scale.setScalar(scale);
      if (s.life <= 0) {
        this.group.remove(s.mesh);
        this.sparks.splice(i, 1);
      }
    }
  }

  public reset(): void {
    this.active = false;
    for (const s of this.sparks) this.group.remove(s.mesh);
    this.sparks.length = 0;
  }

  public dispose(): void {
    this.reset();
    this.geo.dispose();
    for (const m of this.mats) m.dispose();
  }
}

