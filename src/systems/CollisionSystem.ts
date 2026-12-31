import type { BoxCollider, CircleCollider } from '../core/types';
import { WORLD_HALF } from '../core/constants';

export class CollisionSystem {
  public boxes: BoxCollider[] = [];
  public circles: CircleCollider[] = [];
  public dynamicCircles: CircleCollider[] = [];

  public addBox(box: BoxCollider): void {
    this.boxes.push(box);
  }

  public addCircle(circle: CircleCollider): void {
    this.circles.push(circle);
  }

  public setDynamicCircles(circles: CircleCollider[]): void {
    this.dynamicCircles = circles;
  }

  public resolveXZ(
    x: number,
    z: number,
    radius: number,
    y = 0,
  ): { x: number; z: number; hitId: string | null } {
    return this.resolveInternal(x, z, radius, y, true);
  }

  public resolveStaticXZ(
    x: number,
    z: number,
    radius: number,
    y = 0,
  ): { x: number; z: number; hitId: string | null } {
    return this.resolveInternal(x, z, radius, y, false);
  }

  private resolveInternal(
    x: number,
    z: number,
    radius: number,
    y: number,
    includeDynamic: boolean,
  ): { x: number; z: number; hitId: string | null } {
    let rx = Math.max(-WORLD_HALF + 3, Math.min(WORLD_HALF - 3, x));
    let rz = Math.max(-WORLD_HALF + 3, Math.min(WORLD_HALF - 3, z));
    let hitId: string | null = null;

    // Static AABBs
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (y > b.height) continue;
      const closestX = Math.max(b.minX, Math.min(rx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(rz, b.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Inside box: push out along shortest axis
          const dl = Math.abs(rx - b.minX);
          const dr = Math.abs(b.maxX - rx);
          const dt = Math.abs(rz - b.minZ);
          const db = Math.abs(b.maxZ - rz);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) rx = b.minX - radius;
          else if (m === dr) rx = b.maxX + radius;
          else if (m === dt) rz = b.minZ - radius;
          else rz = b.maxZ + radius;
        }
        hitId = b.id;
      }
    }

    // Static & optional dynamic circles
    const checkCircles = (arr: CircleCollider[]) => {
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        if (y > c.height) continue;
        const dx = rx - c.x;
        const dz = rz - c.z;
        const minDist = radius + c.radius;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.0001;
          const push = minDist - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
          hitId = c.id;
        }
      }
    };

    checkCircles(this.circles);
    if (includeDynamic) {
      checkCircles(this.dynamicCircles);
    }

    return { x: rx, z: rz, hitId };
  }

  /** True if a flying object at this point is inside a building, prop or one of the extra circles. */
  public isPointSolid(x: number, y: number, z: number, extra: readonly CircleCollider[] = []): boolean {
    const inCircle = (o: CircleCollider) =>
      y <= o.height && !o.id.startsWith('hole-') && Math.hypot(x - o.x, z - o.z) < o.radius;
    return (
      this.boxes.some((b) => y <= b.height && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) ||
      this.circles.some(inCircle) ||
      extra.some(inCircle)
    );
  }

  public isPointBlockedForCamera(x: number, y: number, z: number): boolean {
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      if (!b.blocksCamera) continue;
      if (y > b.height + 0.4) continue;
      if (x >= b.minX - 0.5 && x <= b.maxX + 0.5 && z >= b.minZ - 0.5 && z <= b.maxZ + 0.5) {
        return true;
      }
    }
    return false;
  }

  public clear(): void {
    this.boxes.length = 0;
    this.circles.length = 0;
    this.dynamicCircles.length = 0;
  }
}

