import * as THREE from 'three';

interface TrailMark {
  x: number;
  y: number;
  z: number;
  yaw: number;
  age: number;
  maxAge: number;
  isSkate: boolean;
}

export class TrailSystem {
  public readonly group = new THREE.Group();
  private readonly maxCapacity = 260;
  private budget = 260;
  private readonly geo = new THREE.PlaneGeometry(0.28, 0.46);
  private readonly mat = new THREE.MeshBasicMaterial({
    color: 0x8db2d9,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  private readonly skateMat = new THREE.MeshBasicMaterial({
    color: 0xe6f6ff,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  private readonly footMesh: THREE.InstancedMesh;
  private readonly skateMesh: THREE.InstancedMesh;
  private readonly marks: TrailMark[] = [];
  private readonly dummy = new THREE.Object3D();
  private writeIndex = 0;
  private footTimer = 0;
  private stepLeft = false;

  constructor() {
    this.group.name = 'TrailSystem';
    this.geo.rotateX(-Math.PI / 2);

    this.footMesh = new THREE.InstancedMesh(this.geo, this.mat, this.maxCapacity);
    this.footMesh.count = 0;
    this.footMesh.frustumCulled = false;

    this.skateMesh = new THREE.InstancedMesh(this.geo, this.skateMat, this.maxCapacity);
    this.skateMesh.count = 0;
    this.skateMesh.frustumCulled = false;

    this.group.add(this.footMesh, this.skateMesh);
  }

  public setBudget(budget: number): void {
    this.budget = Math.max(20, Math.min(this.maxCapacity, budget));
  }

  public emitStep(
    x: number,
    y: number,
    z: number,
    yaw: number,
    moving: boolean,
    onIce: boolean,
    dt: number,
  ): void {
    if (!moving) {
      this.footTimer = 0;
      return;
    }
    this.footTimer += dt;
    const interval = onIce ? 0.05 : 0.22;
    if (this.footTimer < interval) return;
    this.footTimer = 0;
    this.stepLeft = !this.stepLeft;

    const side = this.stepLeft ? -0.2 : 0.2;
    const mx = x + Math.cos(yaw) * side;
    const mz = z - Math.sin(yaw) * side;

    const mark: TrailMark = {
      x: mx,
      y: y + 0.03,
      z: mz,
      yaw,
      age: 0,
      maxAge: onIce ? 6.5 : 8.5,
      isSkate: onIce,
    };

    if (this.marks.length < this.budget) {
      this.marks.push(mark);
    } else {
      this.marks[this.writeIndex % this.marks.length] = mark;
      this.writeIndex += 1;
    }
  }

  public update(dt: number): void {
    let fCount = 0;
    let sCount = 0;

    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.age += dt;
      if (m.age >= m.maxAge) {
        this.marks.splice(i, 1);
        continue;
      }
      const fade = 1 - m.age / m.maxAge;
      this.dummy.position.set(m.x, m.y, m.z);
      this.dummy.rotation.set(0, m.yaw, 0);

      if (m.isSkate) {
        this.dummy.scale.set(0.32, 1, 1.35 * fade + 0.2);
        this.dummy.updateMatrix();
        this.skateMesh.setMatrixAt(sCount++, this.dummy.matrix);
      } else {
        this.dummy.scale.set(fade * 0.9 + 0.2, 1, fade * 0.9 + 0.2);
        this.dummy.updateMatrix();
        this.footMesh.setMatrixAt(fCount++, this.dummy.matrix);
      }
    }

    this.footMesh.count = fCount;
    this.skateMesh.count = sCount;
    this.footMesh.instanceMatrix.needsUpdate = true;
    this.skateMesh.instanceMatrix.needsUpdate = true;
  }

  public reset(): void {
    this.marks.length = 0;
    this.footMesh.count = 0;
    this.skateMesh.count = 0;
  }

  public dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.skateMat.dispose();
  }
}

