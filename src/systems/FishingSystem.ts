import * as THREE from 'three';
import type { FishingPhase } from '../core/types';

const FISH_SPECIES = ['Oltin sazan', 'Qishki forel', 'Kumush baliq', 'Muz laqqasi'];

export class FishingSystem {
  public phase: FishingPhase = 'idle';
  public fishCaught = 0;
  public activeHolePos: THREE.Vector3 | null = null;
  private timer = 0;
  private biteDuration = 3.2;

  public readonly visualGroup = new THREE.Group();
  private readonly rod: THREE.Mesh;
  private readonly bobber: THREE.Mesh;
  private readonly line: THREE.Line;
  private readonly linePositions: Float32Array;

  constructor() {
    this.visualGroup.name = 'FishingVisuals';
    this.visualGroup.visible = false;

    const rodGeo = new THREE.CylinderGeometry(0.02, 0.035, 2.2, 6);
    rodGeo.translate(0, 1.1, 0);
    rodGeo.rotateX(Math.PI * 0.34);
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.7 });
    this.rod = new THREE.Mesh(rodGeo, rodMat);
    this.visualGroup.add(this.rod);

    const bobberGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const bobberMat = new THREE.MeshStandardMaterial({ color: 0xe63946, emissive: 0x661111 });
    this.bobber = new THREE.Mesh(bobberGeo, bobberMat);
    this.visualGroup.add(this.bobber);

    this.linePositions = new Float32Array(6);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 });
    this.line = new THREE.Line(lineGeo, lineMat);
    this.visualGroup.add(this.line);
  }

  public startCast(holePos: THREE.Vector3): void {
    this.activeHolePos = holePos.clone();
    this.phase = 'casting';
    this.timer = 0.45;
    this.visualGroup.visible = true;
  }

  public triggerAction(): { result: 'cast' | 'caught' | 'missed' | 'cancel'; species?: string } {
    if (this.phase === 'bite') {
      this.phase = 'caught';
      this.timer = 1.1;
      this.fishCaught += 1;
      const species = FISH_SPECIES[(this.fishCaught - 1) % FISH_SPECIES.length];
      return { result: 'caught', species };
    }
    if (this.phase === 'waiting' || this.phase === 'casting') {
      this.cancel();
      return { result: 'missed' };
    }
    return { result: 'cancel' };
  }

  public cancel(): void {
    this.phase = 'idle';
    this.activeHolePos = null;
    this.visualGroup.visible = false;
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3, playerYaw: number): void {
    if (this.phase === 'idle' || !this.activeHolePos) return;

    this.timer -= dt;
    if (this.phase === 'casting' && this.timer <= 0) {
      this.phase = 'waiting';
      this.timer = 2.0 + Math.random() * 2.5;
    } else if (this.phase === 'waiting' && this.timer <= 0) {
      this.phase = 'bite';
      this.timer = this.biteDuration;
    } else if (this.phase === 'bite' && this.timer <= 0) {
      this.phase = 'waiting';
      this.timer = 2.2 + Math.random() * 2.0;
    } else if (this.phase === 'caught' && this.timer <= 0) {
      this.cancel();
      return;
    }

    // Position rod near player hand
    this.rod.position.set(
      playerPos.x + Math.sin(playerYaw) * 0.4,
      playerPos.y + 1.05,
      playerPos.z + Math.cos(playerYaw) * 0.4,
    );
    this.rod.rotation.y = playerYaw;

    const tipX = playerPos.x + Math.sin(playerYaw) * 2.1;
    const tipY = playerPos.y + 2.05;
    const tipZ = playerPos.z + Math.cos(playerYaw) * 2.1;

    const bobDip =
      this.phase === 'bite'
        ? Math.sin(elapsed * 22) * 0.14 - 0.1
        : Math.sin(elapsed * 3) * 0.04;
    const bx = this.activeHolePos.x;
    const by = this.activeHolePos.y + 0.04 + bobDip;
    const bz = this.activeHolePos.z;
    this.bobber.position.set(bx, by, bz);

    this.linePositions[0] = tipX;
    this.linePositions[1] = tipY;
    this.linePositions[2] = tipZ;
    this.linePositions[3] = bx;
    this.linePositions[4] = by;
    this.linePositions[5] = bz;
    (this.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public reset(): void {
    this.cancel();
    this.fishCaught = 0;
  }

  public dispose(): void {
    this.rod.geometry.dispose();
    (this.rod.material as THREE.Material).dispose();
    this.bobber.geometry.dispose();
    (this.bobber.material as THREE.Material).dispose();
    this.line.geometry.dispose();
    (this.line.material as THREE.Material).dispose();
  }
}

