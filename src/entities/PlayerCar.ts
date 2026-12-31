import * as THREE from 'three';
import { ResourceTracker } from '../core/disposal';
import type { CircleCollider } from '../core/types';
import type { CollisionSystem } from '../systems/CollisionSystem';

/** Parked right behind the sleigh, nose pointing away from it. */
export const PLAYER_CAR_SPAWN = { x: 10, z: 53.5, yaw: 0 };

const MAX_FORWARD = 16;
const MAX_REVERSE = 6;
const RADIUS = 1.15;
const OFFSETS = [-1.0, 0, 1.0];

export interface CarInput {
  throttle: number; // 1 = gas, -1 = reverse
  steer: number; // 1 = left, -1 = right
  brake: boolean;
}

/** Santa's own open-top car. City traffic is separate and cannot be entered. */
export class PlayerCar {
  public readonly group = new THREE.Group();
  public readonly colliders: CircleCollider[] = OFFSETS.map((_, i) => ({
    id: `player-car-${i}`,
    x: 0,
    z: 0,
    radius: RADIUS,
    height: 2.0,
  }));
  public x = PLAYER_CAR_SPAWN.x;
  public z = PLAYER_CAR_SPAWN.z;
  public yaw = PLAYER_CAR_SPAWN.yaw;
  public speed = 0;
  private readonly tracker = new ResourceTracker();

  constructor() {
    this.group.name = 'PlayerCar';
    const mat = (color: number) =>
      this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25 }));
    const paint = mat(0x12b5b0);
    const gold = mat(0xf7c948);
    const dark = mat(0x16191f);
    const light = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));
    const tail = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xff2a2a }));

    const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(w, h, d)), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      this.group.add(mesh);
    };

    box(paint, 2.0, 0.3, 3.8, 0, 0.48, 0); // floor
    box(paint, 2.0, 0.55, 1.1, 0, 0.9, 1.35); // hood
    box(paint, 2.0, 0.55, 0.8, 0, 0.9, -1.5); // trunk
    for (const sx of [-1, 1]) {
      box(paint, 0.16, 0.45, 1.9, sx * 0.92, 0.85, -0.15); // doors
      box(light, 0.35, 0.2, 0.1, sx * 0.62, 0.9, 1.92);
      box(tail, 0.35, 0.2, 0.1, sx * 0.62, 0.9, -1.92);
    }
    box(dark, 1.4, 0.5, 0.14, 0, 0.85, -0.75); // seat back
    box(gold, 1.9, 0.08, 0.12, 0, 1.22, 0.82); // windscreen rail

    const wheelGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12));
    wheelGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.0, 1.0]) {
      for (const sz of [-1.25, 1.25]) {
        const wheel = new THREE.Mesh(wheelGeo, dark);
        wheel.position.set(sx, 0.38, sz);
        this.group.add(wheel);
      }
    }
    this.sync(0);
  }

  /** Distance from a point to the nearest part of the car. */
  public distanceTo(x: number, z: number): number {
    return Math.min(...this.colliders.map((c) => Math.hypot(x - c.x, z - c.z)));
  }

  public update(
    dt: number,
    input: CarInput | null,
    collision: CollisionSystem,
    obstacles: CircleCollider[],
    groundY: (x: number, z: number) => number,
  ): void {
    if (input) {
      if (input.brake) {
        this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 30 * dt);
      } else if (input.throttle !== 0) {
        this.speed += input.throttle * 11 * dt;
      } else {
        this.speed *= Math.pow(0.35, dt);
      }
      this.speed = Math.max(-MAX_REVERSE, Math.min(MAX_FORWARD, this.speed));
      // Steering only bites while rolling, and flips naturally in reverse
      this.yaw += input.steer * 2.1 * dt * Math.max(-1, Math.min(1, this.speed / 5));
    } else {
      this.speed = 0;
    }

    this.x += Math.sin(this.yaw) * this.speed * dt;
    this.z += Math.cos(this.yaw) * this.speed * dt;

    collision.setDynamicCircles(obstacles);
    let pushX = 0;
    let pushZ = 0;
    for (const offset of OFFSETS) {
      const px = this.x + Math.sin(this.yaw) * offset;
      const pz = this.z + Math.cos(this.yaw) * offset;
      const res = collision.resolveXZ(px, pz, RADIUS, 0);
      this.x += res.x - px;
      this.z += res.z - pz;
      pushX += res.x - px;
      pushZ += res.z - pz;
    }
    // Lose speed only when the obstacle is against the direction of travel
    const against = (pushX * Math.sin(this.yaw) + pushZ * Math.cos(this.yaw)) * Math.sign(this.speed);
    if (against < -0.001) this.speed *= 0.3;

    this.sync(groundY(this.x, this.z));
  }

  public reset(): void {
    this.x = PLAYER_CAR_SPAWN.x;
    this.z = PLAYER_CAR_SPAWN.z;
    this.yaw = PLAYER_CAR_SPAWN.yaw;
    this.speed = 0;
    this.sync(0);
  }

  public dispose(): void {
    this.tracker.disposeAll();
  }

  private sync(y: number): void {
    this.group.position.set(this.x, y, this.z);
    this.group.rotation.y = this.yaw;
    OFFSETS.forEach((offset, i) => {
      this.colliders[i].x = this.x + Math.sin(this.yaw) * offset;
      this.colliders[i].z = this.z + Math.cos(this.yaw) * offset;
    });
  }
}
