import * as THREE from 'three';
import {
  CAROUSEL_POS,
  FERRIS_1_POS,
  FERRIS_2_POS,
  SLEIGH_DOCK,
  TRAIN_CENTER,
  TRAIN_TRACK_RADIUS_X,
  TRAIN_TRACK_RADIUS_Z,
} from '../core/constants';
import { ResourceTracker } from '../core/disposal';
import type { RideType } from '../core/types';
import type { CollisionSystem } from '../systems/CollisionSystem';

export interface TrainCarCollider {
  id: string;
  x: number;
  z: number;
  yaw: number;
  halfWidth: number;
  halfLength: number;
  radius: number;
  height: number;
}

interface FerrisRuntime {
  id: 'ferris-1' | 'ferris-2';
  root: THREE.Group;
  wheel: THREE.Group;
  gondolas: THREE.Group[];
  angle: number;
  x: number;
  z: number;
}

export class AttractionsManager {
  public readonly group = new THREE.Group();
  private readonly tracker = new ResourceTracker();

  private readonly ferrises: FerrisRuntime[] = [];
  private readonly carouselDeck: THREE.Group;
  private readonly carouselHorses: THREE.Mesh[] = [];
  private readonly carouselSeat = new THREE.Object3D();

  private readonly trainCars: THREE.Group[] = [];
  private readonly trainCarColliders: TrainCarCollider[] = [];
  private readonly trainSeat = new THREE.Object3D();
  private trainAngle = 0.6;

  private readonly sleighGroup: THREE.Group;
  private readonly sleighSeat = new THREE.Object3D();
  private sleighFlightActive = false;
  private sleighAngle = 0;
  // Covers hull, runners and both reindeer (parked facing -Z)
  private readonly sleighCollider = {
    id: 'sleigh-dock',
    minX: SLEIGH_DOCK.x - 1.1,
    maxX: SLEIGH_DOCK.x + 1.1,
    minZ: SLEIGH_DOCK.z - 4.9,
    maxZ: SLEIGH_DOCK.z + 2.0,
    height: 2.0,
  };

  private readonly tempPos = new THREE.Vector3();
  private readonly tempQuat = new THREE.Quaternion();
  private readonly tempEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  private readonly collision: CollisionSystem;

  constructor(collision: CollisionSystem) {
    this.collision = collision;
    this.group.name = 'AttractionsManager';

    // 2 Ferris wheels
    this.ferrises.push(
      this.buildFerrisWheel('ferris-1', FERRIS_1_POS.x, FERRIS_1_POS.z, FERRIS_1_POS.rotY, 12.2, collision),
    );
    this.ferrises.push(
      this.buildFerrisWheel('ferris-2', FERRIS_2_POS.x, FERRIS_2_POS.z, FERRIS_2_POS.rotY, 11.4, collision),
    );

    // Red-and-white roofed Carousel
    this.carouselDeck = this.buildCarousel(collision);

    // Mini Holiday Train on circular track
    this.buildTrain();

    // Toggleable Flying Reindeer Sleigh
    this.sleighGroup = this.buildFlyingSleigh();
    this.collision.addBox(this.sleighCollider);
  }

  public setSleighFlying(flying: boolean): void {
    this.sleighFlightActive = flying;
    // The parked collider only exists while the sleigh is on the ground
    const boxes = this.collision.boxes;
    const i = boxes.indexOf(this.sleighCollider);
    if (flying && i >= 0) boxes.splice(i, 1);
    if (!flying && i < 0) boxes.push(this.sleighCollider);
    if (!flying) {
      this.sleighGroup.position.set(SLEIGH_DOCK.x, 0.35, SLEIGH_DOCK.z);
      this.sleighGroup.rotation.set(0, Math.PI, 0);
    }
  }

  public getSleighPosition(): THREE.Vector3 {
    return this.sleighGroup.position.clone();
  }

  public getTrainHeadPosition(): THREE.Vector3 {
    return this.trainCars[0].position.clone();
  }

  public getTrainCarColliders(): readonly TrainCarCollider[] {
    return this.trainCarColliders;
  }

  public getFerrisPosition(id: 'ferris-1' | 'ferris-2'): { x: number; z: number } {
    const f = this.ferrises.find((item) => item.id === id);
    return f ? { x: f.x, z: f.z } : { x: 0, z: 0 };
  }

  public getSeatTransform(ride: RideType): { pos: THREE.Vector3; yaw: number } | null {
    if (ride === 'carousel') {
      this.carouselSeat.getWorldPosition(this.tempPos);
      this.carouselSeat.getWorldQuaternion(this.tempQuat);
      this.tempEuler.setFromQuaternion(this.tempQuat);
      return { pos: this.tempPos.clone(), yaw: this.tempEuler.y };
    }
    if (ride === 'train') {
      this.trainSeat.getWorldPosition(this.tempPos);
      this.trainSeat.getWorldQuaternion(this.tempQuat);
      this.tempEuler.setFromQuaternion(this.tempQuat);
      return { pos: this.tempPos.clone(), yaw: this.tempEuler.y };
    }
    if (ride === 'sleigh') {
      this.sleighSeat.getWorldPosition(this.tempPos);
      this.sleighSeat.getWorldQuaternion(this.tempQuat);
      this.tempEuler.setFromQuaternion(this.tempQuat);
      return { pos: this.tempPos.clone(), yaw: this.tempEuler.y };
    }
    if (ride === 'ferris-1' || ride === 'ferris-2') {
      const f = this.ferrises.find((item) => item.id === ride);
      if (!f) return null;
      f.gondolas[0].getWorldPosition(this.tempPos);
      return { pos: this.tempPos.clone().add(new THREE.Vector3(0, -0.5, 0)), yaw: f.root.rotation.y };
    }
    return null;
  }

  public update(dt: number, elapsed: number): void {
    // Rotate Ferris wheels and keep gondolas upright
    for (let i = 0; i < this.ferrises.length; i++) {
      const f = this.ferrises[i];
      f.angle += (i === 0 ? 0.28 : -0.32) * dt;
      f.wheel.rotation.z = f.angle;
      for (let g = 0; g < f.gondolas.length; g++) {
        f.gondolas[g].rotation.z = -f.angle;
      }
    }

    // Spin Carousel and bob horses
    this.carouselDeck.rotation.y += 0.58 * dt;
    for (let i = 0; i < this.carouselHorses.length; i++) {
      this.carouselHorses[i].position.y = 1.65 + Math.sin(elapsed * 3.0 + i * 0.9) * 0.35;
    }

    // Drive Mini Holiday Train (spacing scaled to R=16.5 so cars clear smoothly)
    this.trainAngle += 0.34 * dt;
    const spacing = 0.24;
    for (let i = 0; i < this.trainCars.length; i++) {
      const a = this.trainAngle - i * spacing;
      const x = TRAIN_CENTER.x + Math.cos(a) * TRAIN_TRACK_RADIUS_X;
      const z = TRAIN_CENTER.z + Math.sin(a) * TRAIN_TRACK_RADIUS_Z;
      const yaw = -a;
      const car = this.trainCars[i];
      car.position.set(x, 0.08, z);
      car.rotation.y = yaw;

      const col = this.trainCarColliders[i];
      if (col) {
        col.x = x;
        col.z = z;
        col.yaw = yaw;
      }
    }

    // Flying sleigh orbit or parked gentle hover
    if (this.sleighFlightActive) {
      this.sleighAngle += 0.32 * dt;
      const r = 34;
      const x = Math.cos(this.sleighAngle) * r;
      const z = Math.sin(this.sleighAngle) * r;
      const y = 18.5 + Math.sin(elapsed * 1.5) * 2.4;
      this.sleighGroup.position.set(x, y, z);
      this.sleighGroup.rotation.set(
        Math.sin(elapsed * 1.5) * 0.05,
        -this.sleighAngle,
        -0.12,
      );
    } else {
      this.sleighGroup.position.set(
        SLEIGH_DOCK.x,
        0.35 + Math.sin(elapsed * 1.8) * 0.06,
        SLEIGH_DOCK.z,
      );
    }
  }

  private buildFerrisWheel(
    id: 'ferris-1' | 'ferris-2',
    x: number,
    z: number,
    rotY: number,
    radius: number,
    collision: CollisionSystem,
  ): FerrisRuntime {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = rotY;

    const frameMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xe9ecef, metalness: 0.65, roughness: 0.3 }),
    );
    const rimMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf7c948,
        emissive: 0xd99b1e,
        emissiveIntensity: 0.7,
        metalness: 0.5,
      }),
    );

    // Support A-frame legs
    const legGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.32, 0.45, radius + 3.2, 8));
    for (const sz of [-2.2, 2.2]) {
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, frameMat);
        leg.position.set(sx * 4.2, (radius + 2.2) / 2, sz);
        leg.rotation.z = sx * 0.28;
        leg.castShadow = true;
        root.add(leg);
      }
    }

    const wheel = new THREE.Group();
    wheel.position.set(0, radius + 2.2, 0);
    root.add(wheel);

    for (const sz of [-1.25, 1.25]) {
      const rim = new THREE.Mesh(this.tracker.trackGeometry(new THREE.TorusGeometry(radius, 0.24, 8, 32)), rimMat);
      rim.position.z = sz;
      wheel.add(rim);
    }

    const hub = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.CylinderGeometry(1.1, 1.1, 3.0, 12)),
      frameMat,
    );
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);

    const gondolas: THREE.Group[] = [];
    const gondolaColors = [0xe63946, 0x228be6, 0x2b8a3e, 0xf5b727];
    const spokeGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.08, 0.08, radius * 2, 6));
    const cabinGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(2.0, 1.6, 1.8));
    const count = 10;

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      if (i < count / 2) {
        const spoke = new THREE.Mesh(spokeGeo, frameMat);
        spoke.rotation.z = a;
        wheel.add(spoke);
      }

      const gGroup = new THREE.Group();
      gGroup.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      const cabin = new THREE.Mesh(
        cabinGeo,
        this.tracker.trackMaterial(
          new THREE.MeshStandardMaterial({
            color: gondolaColors[i % gondolaColors.length],
            emissive: gondolaColors[i % gondolaColors.length],
            emissiveIntensity: 0.2,
            roughness: 0.4,
          }),
        ),
      );
      cabin.position.y = -0.9;
      gGroup.add(cabin);
      wheel.add(gGroup);
      gondolas.push(gGroup);
    }

    // Center support collision
    collision.addCircle({ id: `${id}-base`, x, z, radius: 3.4, height: 12 });
    this.group.add(root);
    return { id, root, wheel, gondolas, angle: 0, x, z };
  }

  private buildCarousel(collision: CollisionSystem): THREE.Group {
    const root = new THREE.Group();
    root.position.set(CAROUSEL_POS.x, 0, CAROUSEL_POS.z);

    const redMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.45 }),
    );
    const whiteMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf8f9fa, roughness: 0.5 }),
    );
    const goldMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf7c948,
        emissive: 0xd99b1e,
        emissiveIntensity: 0.55,
        metalness: 0.65,
        roughness: 0.25,
      }),
    );

    // Base platform
    const base = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(5.6, 5.9, 0.55, 24)), redMat);
    base.position.y = 0.28;
    base.receiveShadow = true;
    root.add(base);

    const deck = new THREE.Group();
    root.add(deck);

    // Center pole
    const centerPole = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.65, 0.8, 5.0, 14)), goldMat);
    centerPole.position.y = 2.6;
    deck.add(centerPole);

    // Alternating red-and-white striped conical roof
    const slices = 12;
    const roofGroup = new THREE.Group();
    roofGroup.position.y = 5.0;
    for (let i = 0; i < slices; i++) {
      const a0 = (i / slices) * Math.PI * 2;
      const segGeo = this.tracker.trackGeometry(
        new THREE.ConeGeometry(6.1, 2.7, 3, 1, false, a0, (Math.PI * 2) / slices),
      );
      const seg = new THREE.Mesh(segGeo, i % 2 === 0 ? redMat : whiteMat);
      seg.position.y = 1.35;
      roofGroup.add(seg);
    }
    const rim = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(6.15, 6.15, 0.45, 24)), goldMat);
    roofGroup.add(rim);
    deck.add(roofGroup);

    // Ponies & brass poles
    const horseGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(0.55, 0.58, 1.35));
    const poleGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.06, 0.06, 4.5, 6));
    const horseColors = [0xffffff, 0xe9d8a6, 0xd4a373, 0xffccd5];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = 3.6;
      const pole = new THREE.Mesh(poleGeo, goldMat);
      pole.position.set(Math.cos(a) * r, 2.65, Math.sin(a) * r);
      deck.add(pole);

      const horse = new THREE.Mesh(
        horseGeo,
        this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: horseColors[i % horseColors.length], roughness: 0.4 })),
      );
      horse.position.set(Math.cos(a) * r, 1.65, Math.sin(a) * r);
      horse.rotation.y = -a;
      deck.add(horse);
      this.carouselHorses.push(horse);

      if (i === 0) {
        this.carouselSeat.position.set(0, 0.42, 0);
        horse.add(this.carouselSeat);
      }
    }

    const finial = new THREE.Mesh(this.tracker.trackGeometry(new THREE.OctahedronGeometry(0.65, 0)), goldMat);
    finial.position.y = 8.0;
    deck.add(finial);

    collision.addCircle({
      id: 'carousel-base',
      x: CAROUSEL_POS.x,
      z: CAROUSEL_POS.z,
      radius: CAROUSEL_POS.radius * 0.72,
      height: 7.5,
    });
    this.group.add(root);
    return deck;
  }

  private buildTrain(): THREE.Group {
    const trainRoot = new THREE.Group();

    // Circular rails around the plaza
    const railMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x495057, metalness: 0.7, roughness: 0.35 }),
    );
    for (const dr of [-0.55, 0.55]) {
      const rail = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.TorusGeometry(TRAIN_TRACK_RADIUS_X + dr, 0.08, 6, 72)),
        railMat,
      );
      rail.rotation.x = Math.PI / 2;
      rail.position.set(TRAIN_CENTER.x, 0.08, TRAIN_CENTER.z);
      trainRoot.add(rail);
    }

    // Wooden sleepers
    const sleeperGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(1.6, 0.08, 0.28));
    const sleeperMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }));
    const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, 54);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 54; i++) {
      const a = (i / 54) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * TRAIN_TRACK_RADIUS_X, 0.05, Math.sin(a) * TRAIN_TRACK_RADIUS_Z);
      dummy.rotation.set(0, -a, 0);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    trainRoot.add(sleepers);

    const redMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xae2012, roughness: 0.4 }));
    const greenMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.5 }));
    const goldMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf7c948, metalness: 0.6 }));
    const darkMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x1d232a, roughness: 0.7 }));

    for (let i = 0; i < 3; i++) {
      const car = new THREE.Group();
      if (i === 0) {
        // Locomotive
        const base = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(1.6, 0.7, 3.4)), darkMat);
        base.position.y = 0.65;
        car.add(base);
        const boiler = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.65, 0.65, 2.0, 12)), redMat);
        boiler.rotation.x = Math.PI / 2;
        boiler.position.set(0, 1.35, 0.6);
        car.add(boiler);
        const cab = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(1.6, 1.7, 1.3)), greenMat);
        cab.position.set(0, 1.65, -0.9);
        car.add(cab);
        const funnel = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.28, 0.18, 0.9, 8)), goldMat);
        funnel.position.set(0, 2.2, 1.25);
        car.add(funnel);
        const headLight = new THREE.Mesh(
          this.tracker.trackGeometry(new THREE.SphereGeometry(0.24, 8, 6)),
          this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfff3b0 })),
        );
        headLight.position.set(0, 1.4, 1.68);
        car.add(headLight);
      } else {
        // Passenger carriage
        const body = new THREE.Mesh(
          this.tracker.trackGeometry(new THREE.BoxGeometry(1.55, 1.1, 3.0)),
          i === 1 ? greenMat : redMat,
        );
        body.position.y = 0.95;
        body.castShadow = true;
        car.add(body);
        const roof = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(1.75, 0.18, 3.2)), goldMat);
        roof.position.y = 2.05;
        car.add(roof);
        if (i === 1) {
          this.trainSeat.position.set(0, 1.05, 0);
          car.add(this.trainSeat);
        }
      }
      trainRoot.add(car);
      this.trainCars.push(car);
      const isLoco = i === 0;
      const halfWidth = isLoco ? 0.9 : 0.92;
      const halfLength = isLoco ? 1.75 : 1.62;
      this.trainCarColliders.push({
        id: `train-car-${i}`,
        x: 0,
        z: 0,
        yaw: 0,
        halfWidth,
        halfLength,
        radius: Math.hypot(halfWidth, halfLength),
        height: 2.6,
      });
    }

    this.group.add(trainRoot);
    return trainRoot;
  }

  private buildFlyingSleigh(): THREE.Group {
    const sleigh = new THREE.Group();
    sleigh.position.set(SLEIGH_DOCK.x, 0.35, SLEIGH_DOCK.z);
    sleigh.rotation.y = Math.PI;

    const bodyMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xa4161a, roughness: 0.35, metalness: 0.25 }),
    );
    const goldMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf7c948, metalness: 0.75, roughness: 0.25 }),
    );
    const deerMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 }),
    );

    // Sleigh hull
    const hull = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(1.9, 1.0, 3.1)), bodyMat);
    hull.position.y = 0.8;
    hull.castShadow = true;
    sleigh.add(hull);

    // Golden runners
    for (const sx of [-0.9, 0.9]) {
      const r = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.14, 0.14, 3.9)), goldMat);
      r.position.set(sx, 0.12, 0.1);
      sleigh.add(r);
    }

    this.sleighSeat.position.set(0, 0.92, -0.35);
    sleigh.add(this.sleighSeat);

    // 2 Reindeer pulling ahead
    for (const sx of [-0.72, 0.72]) {
      const d = new THREE.Group();
      d.position.set(sx, 0.8, 3.8);
      const b = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.55, 0.65, 1.4)), deerMat);
      d.add(b);
      const neck = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.32, 0.75, 0.35)), deerMat);
      neck.position.set(0, 0.55, 0.5);
      d.add(neck);
      const head = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.36, 0.32, 0.52)), deerMat);
      head.position.set(0, 0.95, 0.72);
      d.add(head);
      const nose = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.SphereGeometry(0.1, 8, 6)),
        this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xff2e2e })),
      );
      nose.position.set(0, 0.92, 1.02);
      d.add(nose);
      sleigh.add(d);
    }

    this.group.add(sleigh);
    return sleigh;
  }

  public dispose(): void {
    this.tracker.disposeAll();
  }
}
