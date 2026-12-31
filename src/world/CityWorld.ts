import * as THREE from 'three';
import {
  ARCH_POS,
  BENCHES,
  CAMPFIRE_POS,
  CLOCK_TOWER_POS,
  COCOA_STALL_POS,
  FISHING_HOLES,
  HOUSES,
  OUTER_RING_RADIUS,
  ICE_RINK,
  MARKET_CENTER,
  RING_ROAD_RADIUS,
  ROAD_WIDTH,
  SKI_SLOPE,
  TREE_POS,
  UNLIT_LAMPS,
  WORLD_HALF,
} from '../core/constants';
import { buildExtras, CLEAR_ZONES } from './Extras';
import { createCanvasTexture, ResourceTracker } from '../core/disposal';
import type { CircleCollider, HousePlacement } from '../core/types';
import type { CollisionSystem } from '../systems/CollisionSystem';

export interface HouseRuntime {
  def: HousePlacement;
  group: THREE.Group;
  marker: THREE.Group;
  deliveredGift: THREE.Group;
  delivered: boolean;
}

export interface LampRuntime {
  id: string;
  x: number;
  z: number;
  lit: boolean;
  bulbMat: THREE.MeshStandardMaterial;
  halo: THREE.Mesh;
  light: THREE.PointLight | null;
}

interface MovingCar {
  group: THREE.Group;
  angle: number;
  radius: number;
  speed: number;
  x: number;
  z: number;
}

interface SnowDropPuff {
  mesh: THREE.Mesh;
  vy: number;
  life: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  age: number;
  maxAge: number;
  driftX: number;
}

export class CityWorld {
  public readonly group = new THREE.Group();
  private readonly tracker = new ResourceTracker();
  public readonly houses: HouseRuntime[] = [];
  public readonly lamps: LampRuntime[] = [];
  public readonly cars: MovingCar[] = [];
  public readonly carColliders: CircleCollider[] = [];
  private readonly treeColliders: CircleCollider[] = [];

  private readonly treeLights: THREE.MeshStandardMaterial[] = [];
  private readonly houseLightMats: THREE.MeshStandardMaterial[] = [];
  private houseWinMat: THREE.MeshStandardMaterial | null = null;
  private wreathBerryMat: THREE.MeshStandardMaterial | null = null;
  private zoomGlowBoost = 0;
  private readonly treeStar: THREE.Mesh;
  private readonly archTextMat: THREE.MeshStandardMaterial;
  private clockCanvas: HTMLCanvasElement;
  private clockCtx: CanvasRenderingContext2D | null;
  private clockTexture: THREE.CanvasTexture;
  private lastClockStr = '';

  private campfireLight: THREE.PointLight;
  private campfireFlames: THREE.Mesh[] = [];
  private smokePuffs: SmokePuff[] = [];
  private branchDrops: SnowDropPuff[] = [];
  private branchDropTimer = 2.5;
  private readonly branchDropGeo: THREE.SphereGeometry;
  private readonly branchDropMat: THREE.MeshBasicMaterial;
  private forestTrunkMesh: THREE.InstancedMesh;
  private forestConeMesh1: THREE.InstancedMesh;
  private forestConeMesh2: THREE.InstancedMesh;
  private forestSnowCapMesh: THREE.InstancedMesh;
  private streetLightBulbMat: THREE.MeshStandardMaterial;
  private extraLights: THREE.PointLight[] = [];
  private cocoaSteam: SmokePuff[] = [];

  constructor(collision: CollisionSystem) {
    this.group.name = 'CityWorld';

    // Ground plane (snowy city base)
    const groundGeo = this.tracker.trackGeometry(new THREE.PlaneGeometry(WORLD_HALF * 2.9, WORLD_HALF * 2.9, 1, 1));
    groundGeo.rotateX(-Math.PI / 2);
    const snowMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xeef5fc,
        roughness: 0.92,
        metalness: 0.02,
      }),
    );
    const ground = new THREE.Mesh(groundGeo, snowMat);
    ground.receiveShadow = true;
    this.group.add(ground);

    // Outer snowy hills horizon ring
    this.buildHorizonHills();

    // Roads, snowy borders, crosswalks, streetlights, overhead light arches
    this.streetLightBulbMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xffe8a3,
        emissive: 0xffb703,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      }),
    );
    this.buildRoads();
    this.buildLightArches(collision);
    this.buildStreetlights(collision);
    this.buildMovingCars();

    // Welcome Entrance Arch ("Yangi yil bilan!")
    this.archTextMat = this.buildEntranceArch(collision);

    // Central Christmas Tree
    const { star } = this.buildCentralTree(collision);
    this.treeStar = star;

    // Clock Tower with live countdown canvas
    this.clockCanvas = document.createElement('canvas');
    this.clockCanvas.width = 256;
    this.clockCanvas.height = 256;
    this.clockCtx = this.clockCanvas.getContext('2d');
    this.clockTexture = this.tracker.trackTexture(new THREE.CanvasTexture(this.clockCanvas));
    this.clockTexture.colorSpace = THREE.SRGBColorSpace;
    this.buildClockTower(collision);
    this.updateClockFace('00:00:00');

    // 7 Decorated Target Houses
    this.buildHouses(collision);

    // Holiday Market & Hot Cocoa Stall
    this.buildMarket(collision);
    this.updateZoo = buildExtras(this.group, this.tracker, collision);

    // Flickering Campfire & Benches
    const { fireLight } = this.buildCampfireAndBenches(collision);
    this.campfireLight = fireLight;

    // Ice Rink
    this.buildIceRink(collision);

    // Frozen Pond & 3 Ice Fishing Holes
    this.buildFishingPond(collision);

    // Ski / Sledding Slope
    this.buildSkiSlope(collision);

    // 5 Unlit Large Interactive Lamps
    this.buildUnlitLamps(collision);

    // Instanced Pine Forest
    const forest = this.buildForest(collision);
    this.forestTrunkMesh = forest.trunk;
    this.forestConeMesh1 = forest.cone1;
    this.forestConeMesh2 = forest.cone2;
    this.forestSnowCapMesh = forest.cap;

    this.branchDropGeo = this.tracker.trackGeometry(new THREE.SphereGeometry(0.18, 6, 5));
    this.branchDropMat = this.tracker.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
    );
  }

  public getGroundHeight(x: number, z: number): number {
    // Ski slope ramp: south side (+Z) is bottom (y=0), north side (-Z) is top (y=topHeight)
    const halfW = SKI_SLOPE.width / 2;
    const halfL = SKI_SLOPE.length / 2;
    if (
      x >= SKI_SLOPE.x - halfW &&
      x <= SKI_SLOPE.x + halfW &&
      z >= SKI_SLOPE.z - halfL &&
      z <= SKI_SLOPE.z + halfL
    ) {
      const t = (SKI_SLOPE.z + halfL - z) / SKI_SLOPE.length; // 0 at bottom, 1 at top
      return Math.max(0, Math.min(1, t)) * SKI_SLOPE.topHeight;
    }
    // Ice rink slight raised lip
    return 0;
  }

  public isOnIceRink(x: number, z: number): boolean {
    return (
      Math.abs(x - ICE_RINK.x) <= ICE_RINK.halfW - 0.3 &&
      Math.abs(z - ICE_RINK.z) <= ICE_RINK.halfD - 0.3
    );
  }

  public isOnSkiSlope(x: number, z: number): boolean {
    return (
      Math.abs(x - SKI_SLOPE.x) <= SKI_SLOPE.width / 2 - 0.4 &&
      Math.abs(z - SKI_SLOPE.z) <= SKI_SLOPE.length / 2 - 0.4
    );
  }

  public setGraphicsQuality(treeCount: number, extraLightsOn: boolean): void {
    const count = Math.max(20, Math.min(110, treeCount));
    this.forestTrunkMesh.count = count;
    this.forestConeMesh1.count = count;
    this.forestConeMesh2.count = count;
    this.forestSnowCapMesh.count = count;
    // Trees hidden by the graphics preset must not stay solid
    for (let i = 0; i < this.treeColliders.length; i++) {
      this.treeColliders[i].height = i < count ? 7 : -1;
    }
    for (const light of this.extraLights) {
      light.visible = extraLightsOn;
    }
    for (const lamp of this.lamps) {
      if (lamp.light) lamp.light.visible = lamp.lit && extraLightsOn;
    }
  }

  public setNightMode(isNight: boolean): void {
    this.applyDecorationGlow(isNight, this.zoomGlowBoost);
  }

  public setZoomGlow(zoomT: number, isNight: boolean): void {
    this.zoomGlowBoost = Math.max(0, Math.min(1, zoomT));
    this.applyDecorationGlow(isNight, this.zoomGlowBoost);
  }

  private applyDecorationGlow(isNight: boolean, zoomT: number): void {
    const boost = 1 + zoomT * 0.65;
    this.streetLightBulbMat.emissiveIntensity = (isNight ? 2.4 : 0.45) * boost;
    this.archTextMat.emissiveIntensity = (isNight ? 0.95 : 0.3) * (1 + zoomT * 0.35);
    if (this.houseWinMat) {
      this.houseWinMat.emissiveIntensity = (isNight ? 1.85 : 0.65) * boost;
    }
    if (this.wreathBerryMat) {
      this.wreathBerryMat.emissiveIntensity = (isNight ? 1.5 : 0.45) * boost;
    }
    for (let i = 0; i < this.houseLightMats.length; i++) {
      this.houseLightMats[i].emissiveIntensity = (isNight ? 2.2 : 0.85) * boost;
    }
    for (let i = 0; i < this.treeLights.length; i++) {
      this.treeLights[i].emissiveIntensity = (isNight ? 2.3 : 0.8) * boost;
    }
    this.campfireLight.intensity = (isNight ? 24 : 10) * (1 + zoomT * 0.25);
  }

  public updateClockFace(countdownText: string): void {
    if (!this.clockCtx || countdownText === this.lastClockStr) return;
    this.lastClockStr = countdownText;
    const ctx = this.clockCtx;
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    const s = String(now.getSeconds()).padStart(2, '0');

    ctx.fillStyle = '#0e1b30';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#f7c948';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(128, 128, 114, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#fff5db';
    ctx.beginPath();
    ctx.arc(128, 128, 102, 0, Math.PI * 2);
    ctx.fill();

    // Hour marks
    ctx.strokeStyle = '#1b263b';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.lineWidth = i % 3 === 0 ? 5 : 2;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80);
      ctx.lineTo(128 + Math.cos(a) * 95, 128 + Math.sin(a) * 95);
      ctx.stroke();
    }

    // Hands
    const secA = (now.getSeconds() / 60) * Math.PI * 2 - Math.PI / 2;
    const minA = ((now.getMinutes() + now.getSeconds() / 60) / 60) * Math.PI * 2 - Math.PI / 2;
    const hrA = (((now.getHours() % 12) + now.getMinutes() / 60) / 12) * Math.PI * 2 - Math.PI / 2;

    ctx.lineCap = 'round';
    ctx.strokeStyle = '#14213d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 + Math.cos(hrA) * 48, 128 + Math.sin(hrA) * 48);
    ctx.stroke();

    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 + Math.cos(minA) * 72, 128 + Math.sin(minA) * 72);
    ctx.stroke();

    ctx.strokeStyle = '#d62828';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 + Math.cos(secA) * 82, 128 + Math.sin(secA) * 82);
    ctx.stroke();

    // Digital readout bar
    ctx.fillStyle = '#0e1b30';
    ctx.fillRect(62, 148, 132, 34);
    ctx.fillStyle = '#f7c948';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${h}:${m}:${s}`, 128, 165);

    this.clockTexture.needsUpdate = true;
  }

  private updateZoo: (dt: number, time: number) => void = () => {};

  public update(dt: number, elapsed: number, isNight: boolean): void {
    this.updateZoo(dt, elapsed);
    // Rotate central tree star & pulse garland colors (with zoom-aware visibility boost)
    const boost = 1 + this.zoomGlowBoost * 0.55;
    this.treeStar.rotation.y = elapsed * 0.9;
    this.treeStar.position.y = 18.8 + Math.sin(elapsed * 2.2) * 0.14;
    for (let i = 0; i < this.treeLights.length; i++) {
      const pulse = 0.65 + 0.35 * Math.sin(elapsed * 4 + i * 1.4);
      this.treeLights[i].emissiveIntensity = (isNight ? 2.4 : 0.9) * pulse * boost;
    }
    for (let i = 0; i < this.houseLightMats.length; i++) {
      const pulse = 0.72 + 0.28 * Math.sin(elapsed * 3.4 + i * 1.3);
      this.houseLightMats[i].emissiveIntensity = (isNight ? 2.2 : 0.85) * pulse * boost;
    }

    // House delivery floating markers
    for (let i = 0; i < this.houses.length; i++) {
      const h = this.houses[i];
      if (!h.delivered) {
        h.marker.visible = true;
        h.marker.rotation.y = elapsed * 1.8 + i;
        h.marker.position.y = 8.6 + Math.sin(elapsed * 2.8 + i) * 0.35;
      } else {
        h.marker.visible = false;
      }
    }

    // Moving cars on ring road
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      c.angle += c.speed * dt;
      c.x = Math.cos(c.angle) * c.radius;
      c.z = Math.sin(c.angle) * c.radius;
      c.group.position.set(c.x, 0, c.z);
      // Tangent heading
      c.group.rotation.y = -c.angle + (c.speed > 0 ? 0 : Math.PI);
      const col = this.carColliders[i];
      if (col) {
        col.x = c.x;
        col.z = c.z;
      }
    }

    // Campfire flicker
    const flicker = 0.85 + Math.sin(elapsed * 14) * 0.1 + Math.cos(elapsed * 23) * 0.08;
    this.campfireLight.intensity = (isNight ? 24 : 10) * flicker;
    for (let i = 0; i < this.campfireFlames.length; i++) {
      const fl = this.campfireFlames[i];
      const s = 0.8 + Math.sin(elapsed * 11 + i * 2) * 0.25;
      fl.scale.set(0.95 + (1 - s) * 0.2, s * 1.15, 0.95 + (1 - s) * 0.2);
    }

    // Smoke puffs (campfire + hot cocoa)
    const updateSmoke = (list: SmokePuff[]) => {
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        p.age += dt;
        if (p.age > p.maxAge) p.age = 0;
        const t = p.age / p.maxAge;
        p.mesh.position.set(
          p.origin.x + Math.sin(elapsed * 1.1 + i) * 0.28 + t * p.driftX,
          p.origin.y + t * 3.8,
          p.origin.z + Math.cos(elapsed * 0.9 + i) * 0.22,
        );
        const s = 0.35 + t * 1.15;
        p.mesh.scale.setScalar(s);
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, (1 - t) * 0.32);
      }
    };
    updateSmoke(this.smokePuffs);
    updateSmoke(this.cocoaSteam);

    // Occasional snow drop from tree branches (reuses shared geo/mat for O(1) memory)
    this.branchDropTimer -= dt;
    if (this.branchDropTimer <= 0) {
      this.branchDropTimer = 2.6 + Math.random() * 2.5;
      const a = Math.random() * Math.PI * 2;
      const r = 1.6 + Math.random() * 3.0;
      const puff = new THREE.Mesh(this.branchDropGeo, this.branchDropMat);
      puff.position.set(TREE_POS.x + Math.cos(a) * r, 4.5 + Math.random() * 6, TREE_POS.z + Math.sin(a) * r);
      this.group.add(puff);
      this.branchDrops.push({ mesh: puff, vy: 0, life: 2.0 });
    }
    for (let i = this.branchDrops.length - 1; i >= 0; i--) {
      const d = this.branchDrops[i];
      d.life -= dt;
      d.vy -= 9.5 * dt;
      d.mesh.position.y += d.vy * dt;
      if (d.mesh.position.y <= 0.12 || d.life <= 0) {
        this.group.remove(d.mesh);
        this.branchDrops.splice(i, 1);
      }
    }
  }

  public markHouseDelivered(id: string): void {
    const h = this.houses.find((item) => item.def.id === id);
    if (!h) return;
    h.delivered = true;
    h.marker.visible = false;
    h.deliveredGift.visible = true;
  }

  public toggleLamp(id: string): boolean {
    const lamp = this.lamps.find((l) => l.id === id);
    if (!lamp) return false;
    lamp.lit = !lamp.lit;
    lamp.bulbMat.emissive.setHex(lamp.lit ? 0xffc34d : 0x11151f);
    lamp.bulbMat.emissiveIntensity = lamp.lit ? 2.8 : 0.1;
    lamp.bulbMat.color.setHex(lamp.lit ? 0xfff3c4 : 0x5c677d);
    lamp.halo.visible = lamp.lit;
    if (lamp.light) lamp.light.visible = lamp.lit;
    return lamp.lit;
  }

  public resetInteractiveState(): void {
    for (const h of this.houses) {
      h.delivered = false;
      h.marker.visible = true;
      h.deliveredGift.visible = false;
    }
    for (const lamp of this.lamps) {
      lamp.lit = false;
      lamp.bulbMat.emissive.setHex(0x11151f);
      lamp.bulbMat.emissiveIntensity = 0.1;
      lamp.bulbMat.color.setHex(0x5c677d);
      lamp.halo.visible = false;
      if (lamp.light) lamp.light.visible = false;
    }
  }

  private buildHorizonHills(): void {
    const hillGeo = this.tracker.trackGeometry(new THREE.ConeGeometry(28, 22, 10));
    const hillMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xcbe0f5, roughness: 0.96 }),
    );
    const count = 20;
    const hills = new THREE.InstancedMesh(hillGeo, hillMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const dist = WORLD_HALF + 48 + (i % 3) * 6;
      dummy.position.set(Math.cos(a) * dist, 8 + (i % 4) * 2, Math.sin(a) * dist);
      dummy.scale.set(1.2 + (i % 3) * 0.4, 0.8 + (i % 4) * 0.25, 1.2 + (i % 2) * 0.3);
      dummy.rotation.y = a;
      dummy.updateMatrix();
      hills.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(hills);
  }

  private buildRoads(): void {
    const asphaltMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x353b47, roughness: 0.88, metalness: 0.05 }),
    );
    const borderMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xdce8f7, roughness: 0.9 }),
    );
    const dashMat = this.tracker.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xf4f6f9 }),
    );

    // Main N-S road: stops at the central plaza so it never runs under the tree
    const nsGeo = this.tracker.trackGeometry(new THREE.PlaneGeometry(ROAD_WIDTH, 70));
    nsGeo.rotateX(-Math.PI / 2);
    const curbGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(0.9, 0.16, 60));
    for (const sz of [-1, 1]) {
      const nsRoad = new THREE.Mesh(nsGeo, asphaltMat);
      nsRoad.position.set(0, 0.02, sz * 73);
      nsRoad.receiveShadow = true;
      this.group.add(nsRoad);

      // Snowy side curbs N-S
      for (const sx of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, borderMat);
        curb.position.set(sx * (ROAD_WIDTH / 2 + 0.45), 0.08, sz * 73);
        curb.receiveShadow = true;
        this.group.add(curb);
      }
    }

    // Ring road (around plaza)
    const ringGeo = this.tracker.trackGeometry(
      new THREE.RingGeometry(RING_ROAD_RADIUS - ROAD_WIDTH / 2, RING_ROAD_RADIUS + ROAD_WIDTH / 2, 64),
    );
    ringGeo.rotateX(-Math.PI / 2);
    const ringRoad = new THREE.Mesh(ringGeo, asphaltMat);
    ringRoad.position.y = 0.022;
    ringRoad.receiveShadow = true;
    this.group.add(ringRoad);

    // Outer ring road for the new district
    const outerGeo = this.tracker.trackGeometry(
      new THREE.RingGeometry(OUTER_RING_RADIUS - ROAD_WIDTH / 2, OUTER_RING_RADIUS + ROAD_WIDTH / 2, 128),
    );
    outerGeo.rotateX(-Math.PI / 2);
    const outerRoad = new THREE.Mesh(outerGeo, asphaltMat);
    outerRoad.position.y = 0.023;
    outerRoad.receiveShadow = true;
    this.group.add(outerRoad);

    // Central cobblestone plaza
    const plazaGeo = this.tracker.trackGeometry(new THREE.CircleGeometry(14, 36));
    plazaGeo.rotateX(-Math.PI / 2);
    const plazaMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x8d99ae, roughness: 0.85 }),
    );
    const plaza = new THREE.Mesh(plazaGeo, plazaMat);
    plaza.position.y = 0.025; // above the N-S/E-W asphalt so the roads end at the plaza
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Dashed center lines (Instanced)
    const dashGeo = this.tracker.trackGeometry(new THREE.PlaneGeometry(0.32, 2.6));
    dashGeo.rotateX(-Math.PI / 2);
    const dashes: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (let z = -99; z <= 99; z += 5.5) {
      if (Math.abs(z) < RING_ROAD_RADIUS + 6) continue;
      dummy.position.set(0, 0.03, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      dashes.push(dummy.matrix.clone());
    }
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * RING_ROAD_RADIUS, 0.03, Math.sin(a) * RING_ROAD_RADIUS);
      dummy.rotation.set(0, -a, 0);
      dummy.updateMatrix();
      dashes.push(dummy.matrix.clone());
    }
    const dashMesh = new THREE.InstancedMesh(dashGeo, dashMat, dashes.length);
    dashes.forEach((m, i) => dashMesh.setMatrixAt(i, m));
    this.group.add(dashMesh);

    // Zebra crosswalks
    const stripeGeo = this.tracker.trackGeometry(new THREE.PlaneGeometry(0.7, 3.0));
    stripeGeo.rotateX(-Math.PI / 2);
    const crosswalks: THREE.Matrix4[] = [];
    const zebraLocations = [
      { x: 0, z: 48.5, rot: 0 },
    ];
    for (const loc of zebraLocations) {
      for (let k = -3; k <= 3; k++) {
        const off = k * 1.25;
        dummy.position.set(
          loc.x + Math.cos(loc.rot) * off,
          0.032,
          loc.z + Math.sin(loc.rot) * off,
        );
        dummy.rotation.set(0, loc.rot, 0);
        dummy.updateMatrix();
        crosswalks.push(dummy.matrix.clone());
      }
    }
    const zebraMesh = new THREE.InstancedMesh(stripeGeo, dashMat, crosswalks.length);
    crosswalks.forEach((m, i) => zebraMesh.setMatrixAt(i, m));
    this.group.add(zebraMesh);
  }

  private buildLightArches(collision: CollisionSystem): void {
    const poleMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x2a3242, metalness: 0.6, roughness: 0.35 }),
    );
    const bulbGeo = this.tracker.trackGeometry(new THREE.SphereGeometry(0.22, 8, 6));
    const palette = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4];
    const mats = palette.map((c) =>
      this.tracker.trackMaterial(
        new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.8 }),
      ),
    );

    const zPositions = [54, 30, 19, -19];
    for (const z of zPositions) {
      const arch = new THREE.Group();
      arch.position.set(0, 0, z);
      const poleGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8));
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(poleGeo, poleMat);
        p.position.set(sx * 5.8, 3.1, 0);
        arch.add(p);
        collision.addCircle({ id: `arch-${z}-${sx}`, x: sx * 5.8, z, radius: 0.2, height: 6.2 });
      }
      const spanGeo = this.tracker.trackGeometry(new THREE.TorusGeometry(5.8, 0.08, 6, 20, Math.PI));
      const span = new THREE.Mesh(spanGeo, poleMat);
      span.position.set(0, 6.0, 0);
      arch.add(span);

      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI;
        const b = new THREE.Mesh(bulbGeo, mats[i % mats.length]);
        b.position.set(Math.cos(a) * 5.8, 6.0 + Math.sin(a) * 5.8 - 0.15, 0);
        arch.add(b);
      }
      this.group.add(arch);
    }
  }

  private buildStreetlights(collision: CollisionSystem): void {
    const positions: Array<[number, number]> = [];
    for (let z = 62; z >= -24; z -= 14) {
      if (Math.abs(z - ARCH_POS.z) < 4) continue;
      // Skip poles that would stand on the ring road asphalt
      if (Math.abs(Math.hypot(6.2, z) - RING_ROAD_RADIUS) < ROAD_WIDTH / 2 + 0.4) continue;
      positions.push([-6.2, z], [6.2, z]);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2;
      const sx = Math.cos(a) * (RING_ROAD_RADIUS + 6.2);
      const sz = Math.sin(a) * (RING_ROAD_RADIUS + 6.2);
      // Keep streetlights cleanly outside the ice rink borders + walkable margin
      if (
        Math.abs(sx - ICE_RINK.x) < ICE_RINK.halfW + 3.5 &&
        Math.abs(sz - ICE_RINK.z) < ICE_RINK.halfD + 3.5
      ) {
        continue;
      }
      positions.push([sx, sz]);
    }

    // Outer ring streetlights (kept off the N-S road)
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + 0.13;
      const x = Math.cos(a) * (OUTER_RING_RADIUS - 6.2);
      if (Math.abs(x) < 7) continue;
      positions.push([x, Math.sin(a) * (OUTER_RING_RADIUS - 6.2)]);
    }

    // Drop any pole that would stand on a straight road segment
    for (let i = positions.length - 1; i >= 0; i--) {
      const [px, pz] = positions[i];
      const onNS = Math.abs(px) < 5.6 && Math.abs(pz) > 37;
      if (onNS) positions.splice(i, 1);
    }

    const poleGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.12, 0.18, 5.2, 8));
    const poleMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x263140, metalness: 0.6, roughness: 0.4 }),
    );
    const globeGeo = this.tracker.trackGeometry(new THREE.SphereGeometry(0.36, 10, 8));

    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, positions.length);
    const globeMesh = new THREE.InstancedMesh(globeGeo, this.streetLightBulbMat, positions.length);
    const dummy = new THREE.Object3D();

    positions.forEach(([x, z], i) => {
      dummy.position.set(x, 2.6, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, 5.35, z);
      dummy.updateMatrix();
      globeMesh.setMatrixAt(i, dummy.matrix);

      collision.addCircle({ id: `sl-${i}`, x, z, radius: 0.35, height: 5 });
    });

    this.group.add(poleMesh, globeMesh);
  }

  private buildMovingCars(): void {
    const carColors = [0xd62828, 0x1d3557, 0x2d6a4f, 0xf77f00];
    const bodyGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(2.0, 0.9, 3.8));
    const roofGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(1.7, 0.72, 2.1));
    const wheelGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10));
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.9 }));
    const glassMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xaad4ff, emissive: 0x224466, roughness: 0.2 }),
    );
    const headMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfff3b0 }));
    const tailMat = this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
    const lampGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(0.35, 0.2, 0.1));

    for (let i = 0; i < 4; i++) {
      const car = new THREE.Group();
      const bodyMat = this.tracker.trackMaterial(
        new THREE.MeshStandardMaterial({ color: carColors[i % carColors.length], roughness: 0.35, metalness: 0.35 }),
      );
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 0.78;
      body.castShadow = true;
      car.add(body);

      const roof = new THREE.Mesh(roofGeo, glassMat);
      roof.position.set(0, 1.52, -0.15);
      car.add(roof);

      const snowCap = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.BoxGeometry(1.55, 0.14, 1.8)),
        this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.9 })),
      );
      snowCap.position.set(0, 1.94, -0.15);
      car.add(snowCap);

      for (const sx of [-0.95, 0.95]) {
        for (const sz of [-1.2, 1.2]) {
          const w = new THREE.Mesh(wheelGeo, wheelMat);
          w.position.set(sx, 0.36, sz);
          car.add(w);
        }
        const hl = new THREE.Mesh(lampGeo, headMat);
        hl.position.set(sx * 0.65, 0.85, 1.92);
        car.add(hl);
        const tl = new THREE.Mesh(lampGeo, tailMat);
        tl.position.set(sx * 0.65, 0.85, -1.92);
        car.add(tl);
      }

      const radius = i % 2 === 0 ? RING_ROAD_RADIUS - 2.3 : RING_ROAD_RADIUS + 2.3;
      const angle = (i / 4) * Math.PI * 2;
      const speed = i % 2 === 0 ? 0.22 : -0.19;
      this.group.add(car);
      this.cars.push({ group: car, angle, radius, speed, x: Math.cos(angle) * radius, z: Math.sin(angle) * radius });
      this.carColliders.push({ id: `car-${i}`, x: 0, z: 0, radius: 1.9, height: 2.2, isHazard: true });
    }
  }

  private buildEntranceArch(collision: CollisionSystem): THREE.MeshStandardMaterial {
    const arch = new THREE.Group();
    arch.position.set(ARCH_POS.x, 0, ARCH_POS.z);

    const pillarMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x9b2226, roughness: 0.55 }),
    );
    const trimMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf7c948, metalness: 0.6, roughness: 0.3 }),
    );

    const pillarGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(1.4, 8.2, 1.4));
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(sx * 7.0, 4.1, 0);
      p.castShadow = true;
      arch.add(p);

      const cap = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(1.8, 0.5, 1.8)), trimMat);
      cap.position.set(sx * 7.0, 8.35, 0);
      arch.add(cap);

      collision.addBox({
        id: `arch-pillar-${sx}`,
        minX: ARCH_POS.x + sx * 7.0 - 0.85,
        maxX: ARCH_POS.x + sx * 7.0 + 0.85,
        minZ: ARCH_POS.z - 0.85,
        maxZ: ARCH_POS.z + 0.85,
        height: 8.5,
      });
    }

    // Banner texture: "Yangi yil bilan!"
    const bannerTex = this.tracker.trackTexture(
      createCanvasTexture(1024, 256, (ctx, w, h) => {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#8d1924');
        grad.addColorStop(0.5, '#b8252d');
        grad.addColorStop(1, '#8d1924');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = '#f7c948';
        ctx.lineWidth = 14;
        ctx.strokeRect(10, 10, w - 20, h - 20);

        ctx.fillStyle = '#fff5d1';
        ctx.font = 'bold 92px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 12;
        ctx.fillText('Yangi yil bilan!', w / 2, h / 2 - 12);

        ctx.fillStyle = '#f7c948';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText('★  2 0 2 7  ★', w / 2, h / 2 + 64);
      }),
    );

    const bannerMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: bannerTex,
        emissiveMap: bannerTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.9,
        roughness: 0.4,
      }),
    );
    const banner = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.BoxGeometry(13.6, 2.8, 0.48)),
      [trimMat, trimMat, trimMat, trimMat, bannerMat, bannerMat],
    );
    banner.position.set(0, 8.2, 0);
    banner.castShadow = true;
    arch.add(banner);

    // Evergreen garland along arch top
    const greenMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.85 }),
    );
    const garland = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.BoxGeometry(14.2, 0.5, 0.72)),
      greenMat,
    );
    garland.position.set(0, 6.7, 0);
    arch.add(garland);

    this.group.add(arch);
    return bannerMat;
  }

  private buildCentralTree(collision: CollisionSystem): { star: THREE.Mesh } {
    const tree = new THREE.Group();
    tree.position.set(TREE_POS.x, 0, TREE_POS.z);

    // Circular decorative stone base
    const baseMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xd0d7e2, roughness: 0.8 }),
    );
    const base = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.CylinderGeometry(5.2, 5.6, 0.7, 24)),
      baseMat,
    );
    base.position.y = 0.35;
    base.receiveShadow = true;
    tree.add(base);

    const trunk = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.CylinderGeometry(0.8, 1.15, 3.2, 12)),
      this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 })),
    );
    trunk.position.y = 1.9;
    tree.add(trunk);

    const leafMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x174d32, roughness: 0.82 }),
    );
    const tiers = [
      { y: 4.5, r: 5.4, h: 5.2 },
      { y: 7.7, r: 4.3, h: 4.8 },
      { y: 10.7, r: 3.3, h: 4.4 },
      { y: 13.4, r: 2.3, h: 4.0 },
      { y: 15.8, r: 1.4, h: 3.4 },
    ];
    for (const t of tiers) {
      const cone = new THREE.Mesh(this.tracker.trackGeometry(new THREE.ConeGeometry(t.r, t.h, 16)), leafMat);
      cone.position.y = t.y;
      cone.castShadow = true;
      cone.receiveShadow = true;
      tree.add(cone);
    }

    // Ornaments & twinkling lights
    const orbGeo = this.tracker.trackGeometry(new THREE.SphereGeometry(0.24, 10, 8));
    const lightColors = [0xff4d6d, 0xf7c948, 0x4cc9f0, 0x2dc653, 0xff9f1c];
    for (const c of lightColors) {
      this.treeLights.push(
        this.tracker.trackMaterial(
          new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2.2, roughness: 0.2 }),
        ),
      );
    }

    for (let i = 0; i < 65; i++) {
      const frac = i / 65;
      const y = 2.6 + frac * 13.8;
      const r = (1 - frac * 0.82) * 5.05;
      const a = frac * Math.PI * 16;
      const orb = new THREE.Mesh(orbGeo, this.treeLights[i % this.treeLights.length]);
      orb.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      tree.add(orb);
    }

    // Top golden star
    const star = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.OctahedronGeometry(1.15, 0)),
      this.tracker.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xffdf6b,
          emissive: 0xf5b727,
          emissiveIntensity: 2.2,
          metalness: 0.7,
          roughness: 0.2,
        }),
      ),
    );
    star.position.y = 18.8;
    tree.add(star);

    // Gift boxes around tree base
    const boxGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(1.1, 0.9, 1.1));
    const giftColors = [0xe63946, 0x228be6, 0xf7c948, 0x2b8a3e];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const g = new THREE.Mesh(
        boxGeo,
        this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: giftColors[i % 4], roughness: 0.45 })),
      );
      g.position.set(Math.cos(a) * 3.8, 1.15, Math.sin(a) * 3.8);
      g.rotation.y = a;
      tree.add(g);
    }

    // Warm plaza point light
    const plazaLight = new THREE.PointLight(0xffd27d, 40, 28, 1.3);
    plazaLight.position.set(0, 7.5, 0);
    tree.add(plazaLight);
    this.extraLights.push(plazaLight);

    collision.addCircle({
      id: 'central-tree',
      x: TREE_POS.x,
      z: TREE_POS.z,
      radius: TREE_POS.radius,
      height: 18,
      blocksCamera: true,
    });

    this.group.add(tree);
    return { star };
  }

  private buildClockTower(collision: CollisionSystem): void {
    const tower = new THREE.Group();
    tower.position.set(CLOCK_TOWER_POS.x, 0, CLOCK_TOWER_POS.z);

    const wallMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xe3d5ca, roughness: 0.8 }),
    );
    const roofMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.6 }),
    );
    const trimMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf7c948, metalness: 0.55, roughness: 0.35 }),
    );

    const body = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(6.2, 22, 6.2)), wallMat);
    body.position.y = 11;
    body.castShadow = true;
    body.receiveShadow = true;
    tower.add(body);

    const roof = new THREE.Mesh(this.tracker.trackGeometry(new THREE.ConeGeometry(5.2, 8.2, 4)), roofMat);
    roof.position.y = 26.1;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    tower.add(roof);

    const spire = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.55, 10, 8)), trimMat);
    spire.position.y = 30.4;
    tower.add(spire);

    // 4 clock faces
    const faceGeo = this.tracker.trackGeometry(new THREE.CircleGeometry(2.1, 24));
    const faceMat = this.tracker.trackMaterial(
      new THREE.MeshBasicMaterial({ map: this.clockTexture }),
    );
    const dirs = [
      { pos: [0, 17.5, 3.16], rotY: 0 },
      { pos: [0, 17.5, -3.16], rotY: Math.PI },
      { pos: [3.16, 17.5, 0], rotY: Math.PI / 2 },
      { pos: [-3.16, 17.5, 0], rotY: -Math.PI / 2 },
    ];
    for (const d of dirs) {
      const f = new THREE.Mesh(faceGeo, faceMat);
      f.position.set(d.pos[0], d.pos[1], d.pos[2]);
      f.rotation.y = d.rotY;
      tower.add(f);
    }

    collision.addBox({
      id: 'clock-tower',
      minX: CLOCK_TOWER_POS.x - CLOCK_TOWER_POS.halfW,
      maxX: CLOCK_TOWER_POS.x + CLOCK_TOWER_POS.halfW,
      minZ: CLOCK_TOWER_POS.z - CLOCK_TOWER_POS.halfD,
      maxZ: CLOCK_TOWER_POS.z + CLOCK_TOWER_POS.halfD,
      height: 26,
      blocksCamera: true,
    });

    this.group.add(tower);
  }

  private buildHouses(collision: CollisionSystem): void {
    const winMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xffebb0,
        emissive: 0xffb703,
        emissiveIntensity: 1.85,
        roughness: 0.2,
      }),
    );
    this.houseWinMat = winMat;
    const doorMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x6b3e26, roughness: 0.7 }),
    );
    const wreathMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x2d6a4f, emissive: 0x103322, emissiveIntensity: 0.35, roughness: 0.75 }),
    );
    const berryMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xff4d6d, emissive: 0xe63946, emissiveIntensity: 1.5, roughness: 0.3 }),
    );
    this.wreathBerryMat = berryMat;
    const roofBulbPalette = [0xff595e, 0xffca3a, 0x4cc9f0, 0x2dc653];
    for (const c of roofBulbPalette) {
      this.houseLightMats.push(
        this.tracker.trackMaterial(
          new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2.2, roughness: 0.2 }),
        ),
      );
    }
    const roofBulbGeo = this.tracker.trackGeometry(new THREE.SphereGeometry(0.16, 8, 6));
    const berryGeo = this.tracker.trackGeometry(new THREE.SphereGeometry(0.08, 6, 6));
    const markerMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf7c948,
        emissive: 0xf59f00,
        emissiveIntensity: 1.6,
        metalness: 0.6,
        roughness: 0.2,
      }),
    );
    const deliveredMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.4 }),
    );
    const ribbonMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf7c948, roughness: 0.35 }),
    );

    for (const h of HOUSES) {
      const hg = new THREE.Group();
      hg.position.set(h.x, 0, h.z);
      hg.rotation.y = h.rotY;

      const wallMat = this.tracker.trackMaterial(
        new THREE.MeshStandardMaterial({ color: h.wallColor, roughness: 0.82 }),
      );
      const roofMat = this.tracker.trackMaterial(
        new THREE.MeshStandardMaterial({ color: h.roofColor, roughness: 0.7 }),
      );

      // Main walls
      const walls = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.BoxGeometry(h.width, 4.4, h.depth)),
        wallMat,
      );
      walls.position.y = 2.2;
      walls.castShadow = true;
      walls.receiveShadow = true;
      hg.add(walls);

      // Pitched snowy roof
      const roof = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.ConeGeometry(Math.max(h.width, h.depth) * 0.76, 3.0, 4)),
        roofMat,
      );
      roof.position.y = 5.85;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      hg.add(roof);

      // Holiday lights running up the four roof edges, with a golden cap on top
      const corner = (Math.max(h.width, h.depth) * 0.76) / Math.SQRT2;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          for (let k = 1; k <= 6; k++) {
            const t = k / 7;
            const bulb = new THREE.Mesh(roofBulbGeo, this.houseLightMats[k % this.houseLightMats.length]);
            bulb.position.set(sx * corner * (1 - t) * 1.03, 4.35 + 3.0 * t + 0.08, sz * corner * (1 - t) * 1.03);
            hg.add(bulb);
          }
        }
      }
      const topper = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.34, 12, 10)), markerMat);
      topper.position.y = 7.45;
      hg.add(topper);

      // Door & wreath
      const door = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(1.3, 2.3, 0.16)), doorMat);
      door.position.set(0, 1.15, h.depth / 2 + 0.05);
      hg.add(door);

      const wreath = new THREE.Mesh(this.tracker.trackGeometry(new THREE.TorusGeometry(0.36, 0.11, 6, 14)), wreathMat);
      wreath.position.set(0, 1.65, h.depth / 2 + 0.18);
      hg.add(wreath);

      // Wreath glowing red berries & bow so wreaths pop at every zoom distance
      for (let b = 0; b < 4; b++) {
        const ba = (b / 4) * Math.PI * 2 + Math.PI / 4;
        const berry = new THREE.Mesh(berryGeo, berryMat);
        berry.position.set(Math.cos(ba) * 0.34, 1.65 + Math.sin(ba) * 0.34, h.depth / 2 + 0.26);
        hg.add(berry);
      }

      // Roof eave colorful holiday string lights around all 4 sides
      const hwRoof = h.width / 2 + 0.22;
      const hdRoof = h.depth / 2 + 0.22;
      const eaveY = 4.35;
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        const px = -hwRoof + t * hwRoof * 2;
        const pz = -hdRoof + t * hdRoof * 2;
        const fBulb = new THREE.Mesh(roofBulbGeo, this.houseLightMats[i % this.houseLightMats.length]);
        fBulb.position.set(px, eaveY, hdRoof);
        hg.add(fBulb);

        const bkBulb = new THREE.Mesh(roofBulbGeo, this.houseLightMats[(i + 1) % this.houseLightMats.length]);
        bkBulb.position.set(px, eaveY, -hdRoof);
        hg.add(bkBulb);

        const lBulb = new THREE.Mesh(roofBulbGeo, this.houseLightMats[(i + 2) % this.houseLightMats.length]);
        lBulb.position.set(-hwRoof, eaveY, pz);
        hg.add(lBulb);

        const rBulb = new THREE.Mesh(roofBulbGeo, this.houseLightMats[(i + 3) % this.houseLightMats.length]);
        rBulb.position.set(hwRoof, eaveY, pz);
        hg.add(rBulb);
      }

      // Glowing windows
      const winGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(1.15, 1.1, 0.12));
      for (const sx of [-1, 1]) {
        const fw = new THREE.Mesh(winGeo, winMat);
        fw.position.set(sx * 2.1, 2.35, h.depth / 2 + 0.05);
        hg.add(fw);

        const sw = new THREE.Mesh(winGeo, winMat);
        sw.position.set(sx * (h.width / 2 + 0.05), 2.35, 0);
        sw.rotation.y = Math.PI / 2;
        hg.add(sw);
      }

      // Chimney
      const chimney = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.BoxGeometry(0.9, 2.2, 0.9)),
        this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x6c3d32, roughness: 0.9 })),
      );
      chimney.position.set(h.width * 0.28, 6.2, -h.depth * 0.2);
      hg.add(chimney);

      // Rotating golden target marker
      const marker = new THREE.Group();
      marker.position.set(0, 8.6, 0);
      const star = new THREE.Mesh(this.tracker.trackGeometry(new THREE.OctahedronGeometry(0.75, 0)), markerMat);
      marker.add(star);
      const ring = new THREE.Mesh(this.tracker.trackGeometry(new THREE.TorusGeometry(1.05, 0.08, 6, 18)), markerMat);
      ring.rotation.x = Math.PI / 2;
      marker.add(ring);
      hg.add(marker);

      // Delivered gift box placed on porch
      const deliveredGift = new THREE.Group();
      deliveredGift.position.set(1.1, 0.42, h.depth / 2 + 0.9);
      deliveredGift.visible = false;
      deliveredGift.add(new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.84, 0.72, 0.84)), deliveredMat));
      deliveredGift.add(new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.9, 0.14, 0.2)), ribbonMat));
      deliveredGift.add(new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.2, 0.14, 0.9)), ribbonMat));
      hg.add(deliveredGift);

      // Bounding box rotated for collision
      const c = Math.abs(Math.cos(h.rotY));
      const s = Math.abs(Math.sin(h.rotY));
      const hw = (h.width * c + h.depth * s) / 2;
      const hd = (h.width * s + h.depth * c) / 2;
      collision.addBox({
        id: h.id,
        minX: h.x - hw,
        maxX: h.x + hw,
        minZ: h.z - hd,
        maxZ: h.z + hd,
        height: 6.5,
        blocksCamera: true,
      });

      this.group.add(hg);
      this.houses.push({ def: h, group: hg, marker, deliveredGift, delivered: false });
    }
  }

  private buildMarket(collision: CollisionSystem): void {
    const stalls = [
      { x: COCOA_STALL_POS.x, z: COCOA_STALL_POS.z, color: 0x9b2226, label: 'Issiq Kakao' },
      { x: MARKET_CENTER.x + 5, z: MARKET_CENTER.z + 2, color: 0x2d6a4f, label: 'Shirinliklar' },
      { x: MARKET_CENTER.x + 1, z: MARKET_CENTER.z + 6, color: 0x1d3557, label: 'O‘yinchoqlar' },
      { x: 14, z: 21.5, color: 0xbc6c25, label: 'Sabzavotlar' },
    ];
    const woodMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x7f4f24, roughness: 0.85 }),
    );
    const whiteMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf8f9fa, roughness: 0.6 }),
    );

    for (let i = 0; i < stalls.length; i++) {
      const s = stalls[i];
      const st = new THREE.Group();
      st.position.set(s.x, 0, s.z);
      st.rotation.y = -Math.PI * 0.25;

      const counter = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(3.6, 1.1, 1.6)), woodMat);
      counter.position.y = 0.55;
      counter.castShadow = true;
      st.add(counter);

      const postGeo = this.tracker.trackGeometry(new THREE.BoxGeometry(0.16, 2.7, 0.16));
      for (const sx of [-1.65, 1.65]) {
        for (const sz of [-0.65, 0.65]) {
          const p = new THREE.Mesh(postGeo, woodMat);
          p.position.set(sx, 1.35, sz);
          st.add(p);
        }
      }

      const roofMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.5 }));
      const roof = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(4.0, 0.35, 2.4)), roofMat);
      roof.position.set(0, 2.8, 0);
      roof.rotation.x = 0.14;
      st.add(roof);

      // Signboard
      const signTex = this.tracker.trackTexture(
        createCanvasTexture(256, 64, (ctx, w, h) => {
          ctx.fillStyle = '#fff5db';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#222';
          ctx.font = 'bold 28px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(s.label, w / 2, h / 2);
        }),
      );
      const sign = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.PlaneGeometry(2.8, 0.65)),
        this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ map: signTex })),
      );
      sign.position.set(0, 2.65, 1.24);
      st.add(sign);

      // Vendor behind the counter
      const add = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(
          this.tracker.trackGeometry(geo),
          this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 })),
        );
        m.position.set(x, y, z);
        st.add(m);
        return m;
      };
      add(new THREE.CylinderGeometry(0.32, 0.4, 1.5, 12), s.color, 0, 0.75, -1.15);
      add(new THREE.SphereGeometry(0.27, 14, 12), 0xf0c0a0, 0, 1.78, -1.15);
      add(new THREE.SphereGeometry(0.28, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xf7c948, 0, 1.85, -1.15);
      for (const sx of [-1, 1]) {
        add(new THREE.SphereGeometry(0.035, 6, 6), 0x14161c, sx * 0.09, 1.82, -0.9);
        add(new THREE.CylinderGeometry(0.08, 0.08, 0.6, 8), s.color, sx * 0.4, 1.2, -0.95).rotation.x = -0.8;
      }

      // Goods on the counter
      const colors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0xff85c0];
      colors.forEach((c, k) => {
        const x = -1.2 + k * 0.6;
        if (i === 1) {
          add(new THREE.CylinderGeometry(0.025, 0.025, 0.35, 6), 0xffffff, x, 1.27, 0.35);
          add(new THREE.SphereGeometry(0.16, 10, 8), c, x, 1.55, 0.35);
        } else if (i === 2) {
          add(new THREE.SphereGeometry(0.17, 10, 8), c, x, 1.27, 0.35);
          add(new THREE.SphereGeometry(0.12, 10, 8), c, x, 1.52, 0.35);
          for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.05, 8, 6), c, x + sx * 0.09, 1.62, 0.35);
        } else if (i === 3) {
          // carrots, cabbages and tomatoes
          if (k % 2 === 0) add(new THREE.ConeGeometry(0.11, 0.5, 8), 0xf76707, x, 1.22, 0.35).rotation.x = Math.PI / 2;
          else add(new THREE.SphereGeometry(0.19, 10, 8), k === 1 ? 0x6ab04c : 0xd62828, x, 1.29, 0.35);
        } else if (k !== 2) {
          add(new THREE.CylinderGeometry(0.14, 0.11, 0.26, 10), c, x, 1.23, 0.35);
        }
      });

      // Hot cocoa mug on first stall
      if (i === 0) {
        const mug = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.24, 0.2, 0.42, 10)), whiteMat);
        mug.position.set(0, 1.32, 0.3);
        st.add(mug);
        const cocoa = new THREE.Mesh(
          this.tracker.trackGeometry(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 10)),
          this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x4a2511 })),
        );
        cocoa.position.set(0, 1.5, 0.3);
        st.add(cocoa);

        for (let k = 0; k < 5; k++) {
          const mat = this.tracker.trackMaterial(
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 }),
          );
          const puff = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.18, 6, 6)), mat);
          this.group.add(puff);
          this.cocoaSteam.push({
            mesh: puff,
            origin: new THREE.Vector3(s.x, 1.7, s.z),
            age: k * 0.4,
            maxAge: 2.0,
            driftX: 0.35,
          });
        }
      }

      collision.addCircle({ id: `market-${i}`, x: s.x, z: s.z, radius: 1.9, height: 2.8 });
      this.group.add(st);
    }
  }

  private buildCampfireAndBenches(collision: CollisionSystem): { fireLight: THREE.PointLight } {
    const cf = new THREE.Group();
    cf.position.set(CAMPFIRE_POS.x, 0, CAMPFIRE_POS.z);

    // Stone ring
    const stoneMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x6c757d, roughness: 0.9 }),
    );
    const stoneGeo = this.tracker.trackGeometry(new THREE.DodecahedronGeometry(0.32, 0));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const st = new THREE.Mesh(stoneGeo, stoneMat);
      st.position.set(Math.cos(a) * 1.15, 0.2, Math.sin(a) * 1.15);
      cf.add(st);
    }

    // Logs
    const logMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x4e342e, roughness: 0.95 }),
    );
    const logGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.14, 0.16, 1.5, 6));
    for (let i = 0; i < 3; i++) {
      const l = new THREE.Mesh(logGeo, logMat);
      l.position.y = 0.25;
      l.rotation.z = Math.PI / 2;
      l.rotation.y = (i * Math.PI) / 3;
      cf.add(l);
    }

    // Flames
    const flameColors = [0xff6b00, 0xffa600, 0xffe066];
    for (let i = 0; i < 3; i++) {
      const fMat = this.tracker.trackMaterial(
        new THREE.MeshBasicMaterial({ color: flameColors[i] }),
      );
      const flame = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.ConeGeometry(0.55 - i * 0.12, 1.45 - i * 0.2, 7)),
        fMat,
      );
      flame.position.set((i - 1) * 0.15, 0.85, (i % 2) * 0.08);
      cf.add(flame);
      this.campfireFlames.push(flame);
    }

    const fireLight = new THREE.PointLight(0xff9436, 22, 18, 1.6);
    fireLight.position.set(0, 1.8, 0);
    cf.add(fireLight);

    // Warm smoke puffs
    for (let i = 0; i < 8; i++) {
      const mat = this.tracker.trackMaterial(
        new THREE.MeshBasicMaterial({ color: 0xd8dee9, transparent: true, opacity: 0.25 }),
      );
      const p = new THREE.Mesh(this.tracker.trackGeometry(new THREE.SphereGeometry(0.32, 7, 6)), mat);
      this.group.add(p);
      this.smokePuffs.push({
        mesh: p,
        origin: new THREE.Vector3(CAMPFIRE_POS.x, 1.6, CAMPFIRE_POS.z),
        age: i * 0.45,
        maxAge: 3.6,
        driftX: 0.9,
      });
    }

    collision.addCircle({
      id: 'campfire',
      x: CAMPFIRE_POS.x,
      z: CAMPFIRE_POS.z,
      radius: 1.4,
      height: 1.8,
      isHazard: true,
    });
    this.group.add(cf);

    // Benches
    const benchMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x6f4518, roughness: 0.78 }),
    );
    const ironMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x222733, metalness: 0.6, roughness: 0.4 }),
    );
    for (const b of BENCHES) {
      const bg = new THREE.Group();
      bg.position.set(b.x, 0, b.z);
      bg.rotation.y = b.rotY;

      const seat = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(2.2, 0.14, 0.68)), benchMat);
      seat.position.y = 0.56;
      seat.castShadow = true;
      bg.add(seat);

      const back = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(2.2, 0.65, 0.12)), benchMat);
      back.position.set(0, 0.98, -0.32);
      bg.add(back);

      for (const sx of [-0.9, 0.9]) {
        const leg = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.14, 0.56, 0.6)), ironMat);
        leg.position.set(sx, 0.28, 0);
        bg.add(leg);
      }

      collision.addCircle({ id: b.id, x: b.x, z: b.z, radius: 1.0, height: 1.2 });
      this.group.add(bg);
    }

    return { fireLight };
  }

  private buildIceRink(collision: CollisionSystem): void {
    const rink = new THREE.Group();
    rink.position.set(ICE_RINK.x, 0, ICE_RINK.z);

    const iceMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xa8dfff,
        roughness: 0.08,
        metalness: 0.25,
        emissive: 0x163854,
        emissiveIntensity: 0.2,
      }),
    );
    const ice = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.PlaneGeometry(ICE_RINK.halfW * 2, ICE_RINK.halfD * 2)),
      iceMat,
    );
    ice.rotation.x = -Math.PI / 2;
    ice.position.y = 0.05;
    ice.receiveShadow = true;
    rink.add(ice);

    // Low wooden rails (leave front gap open)
    const railMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.78 }),
    );
    const north = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.BoxGeometry(ICE_RINK.halfW * 2 + 0.6, 0.65, 0.4)),
      railMat,
    );
    north.position.set(0, 0.32, -ICE_RINK.halfD);
    rink.add(north);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.BoxGeometry(0.4, 0.65, ICE_RINK.halfD * 2)),
        railMat,
      );
      side.position.set(sx * ICE_RINK.halfW, 0.32, 0);
      rink.add(side);
      collision.addBox({
        id: `rink-side-${sx}`,
        minX: ICE_RINK.x + sx * ICE_RINK.halfW - 0.3,
        maxX: ICE_RINK.x + sx * ICE_RINK.halfW + 0.3,
        minZ: ICE_RINK.z - ICE_RINK.halfD,
        maxZ: ICE_RINK.z + ICE_RINK.halfD,
        height: 1.0,
      });
    }
    collision.addBox({
      id: 'rink-north',
      minX: ICE_RINK.x - ICE_RINK.halfW,
      maxX: ICE_RINK.x + ICE_RINK.halfW,
      minZ: ICE_RINK.z - ICE_RINK.halfD - 0.3,
      maxZ: ICE_RINK.z - ICE_RINK.halfD + 0.3,
      height: 1.0,
    });

    this.group.add(rink);
  }

  private buildFishingPond(collision: CollisionSystem): void {
    const pondMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x9bd2f0, roughness: 0.14, metalness: 0.15 }),
    );
    const pond = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CircleGeometry(14, 28)), pondMat);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(56, 0.04, -48);
    this.group.add(pond);

    const waterMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x0b3954, roughness: 0.08, emissive: 0x051926 }),
    );
    const rimMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.9 }),
    );

    for (const h of FISHING_HOLES) {
      const water = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.CircleGeometry(h.radius * 0.72, 18)),
        waterMat,
      );
      water.rotation.x = -Math.PI / 2;
      water.position.set(h.x, 0.06, h.z);
      this.group.add(water);

      const rim = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.TorusGeometry(h.radius * 0.74, 0.22, 8, 18)),
        rimMat,
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.set(h.x, 0.12, h.z);
      this.group.add(rim);

      // Bucket prop beside hole
      const bucket = new THREE.Mesh(
        this.tracker.trackGeometry(new THREE.CylinderGeometry(0.28, 0.22, 0.45, 10)),
        this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.5 })),
      );
      bucket.position.set(h.x + h.radius * 0.9, 0.24, h.z);
      this.group.add(bucket);

      collision.addCircle({ id: `${h.id}-col`, x: h.x, z: h.z, radius: h.radius * 0.65, height: 1.5 });
    }
  }

  private buildSkiSlope(collision: CollisionSystem): void {
    const slope = new THREE.Group();
    const { x, z, width, length, topHeight } = SKI_SLOPE;

    const snowMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xeaf4ff, roughness: 0.78 }),
    );
    const angle = Math.atan2(topHeight, length);
    const hyp = Math.hypot(topHeight, length);

    const ramp = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(width, 0.8, hyp)), snowMat);
    ramp.position.set(x, topHeight / 2 - 0.35, z);
    ramp.rotation.x = angle;
    ramp.receiveShadow = true;
    slope.add(ramp);

    // Side structural block
    const wedge = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.BoxGeometry(width - 0.6, topHeight, 6)),
      this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xcadbee, roughness: 0.9 })),
    );
    wedge.position.set(x, topHeight / 2, z - length / 2 + 2.5);
    slope.add(wedge);
    // Only the back wall is solid, so the ramp on top stays skiable
    collision.addBox({
      id: 'ski-back',
      minX: x - width / 2,
      maxX: x + width / 2,
      minZ: z - length / 2 - 0.8,
      maxZ: z - length / 2,
      height: topHeight - 3,
    });

    // Slalom flags along edges
    const poleMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x343a40 }));
    const flagMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.5 }));
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const fz = z + length / 2 - t * length;
      const fy = t * topHeight;
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.06, 0.06, 1.8, 6)), poleMat);
        p.position.set(x + sx * (width / 2 - 0.4), fy + 0.9, fz);
        slope.add(p);
        collision.addCircle({ id: `ski-${i}-${sx}`, x: p.position.x, z: fz, radius: 0.15, height: fy + 1.8 });
        const f = new THREE.Mesh(this.tracker.trackGeometry(new THREE.BoxGeometry(0.7, 0.45, 0.06)), flagMat);
        f.position.set(x + sx * (width / 2 - 0.05), fy + 1.55, fz);
        slope.add(f);
      }
    }

    // "Chang'i tepaligi" sign at bottom
    const signTex = this.tracker.trackTexture(
      createCanvasTexture(256, 64, (ctx, w, h) => {
        ctx.fillStyle = '#1d3557';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f7c948';
        ctx.font = 'bold 26px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Chang‘i tepaligi', w / 2, h / 2);
      }),
    );
    const sign = new THREE.Mesh(
      this.tracker.trackGeometry(new THREE.PlaneGeometry(4.4, 1.1)),
      this.tracker.trackMaterial(new THREE.MeshBasicMaterial({ map: signTex })),
    );
    sign.position.set(x, 2.2, z + length / 2 + 1.2);
    slope.add(sign);

    this.group.add(slope);
  }

  private buildUnlitLamps(collision: CollisionSystem): void {
    const poleMat = this.tracker.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x2b303a, metalness: 0.65, roughness: 0.35 }),
    );
    const haloGeo = this.tracker.trackGeometry(new THREE.SphereGeometry(0.95, 10, 8));
    const haloMat = this.tracker.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.24, depthWrite: false }),
    );

    for (const lp of UNLIT_LAMPS) {
      const g = new THREE.Group();
      g.position.set(lp.x, 0, lp.z);

      const base = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.45, 0.58, 0.7, 10)), poleMat);
      base.position.y = 0.35;
      g.add(base);

      const pole = new THREE.Mesh(this.tracker.trackGeometry(new THREE.CylinderGeometry(0.14, 0.2, 4.8, 8)), poleMat);
      pole.position.y = 2.8;
      pole.castShadow = true;
      g.add(pole);

      const bulbMat = this.tracker.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x5c677d,
          emissive: 0x11151f,
          emissiveIntensity: 0.1,
          roughness: 0.25,
        }),
      );
      const bulb = new THREE.Mesh(this.tracker.trackGeometry(new THREE.OctahedronGeometry(0.55, 1)), bulbMat);
      bulb.position.y = 5.45;
      g.add(bulb);

      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.y = 5.45;
      halo.visible = false;
      g.add(halo);

      const light = new THREE.PointLight(0xffcb5c, 22, 16, 1.5);
      light.position.set(0, 5.45, 0);
      light.visible = false;
      g.add(light);

      collision.addCircle({ id: lp.id, x: lp.x, z: lp.z, radius: 0.58, height: 5.5 });
      this.group.add(g);
      this.lamps.push({ id: lp.id, x: lp.x, z: lp.z, lit: false, bulbMat, halo, light });
    }
  }

  private buildForest(collision: CollisionSystem) {
    const maxCount = 180;
    const trunkGeo = this.tracker.trackGeometry(new THREE.CylinderGeometry(0.24, 0.36, 2.2, 7));
    const cone1Geo = this.tracker.trackGeometry(new THREE.ConeGeometry(2.1, 4.2, 8));
    const cone2Geo = this.tracker.trackGeometry(new THREE.ConeGeometry(1.5, 3.4, 8));
    const capGeo = this.tracker.trackGeometry(new THREE.ConeGeometry(1.1, 1.6, 8));

    const trunkMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }));
    const leafMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.85 }));
    const snowMat = this.tracker.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf0f7ff, roughness: 0.92 }));

    const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, maxCount);
    const cone1 = new THREE.InstancedMesh(cone1Geo, leafMat, maxCount);
    const cone2 = new THREE.InstancedMesh(cone2Geo, leafMat, maxCount);
    const cap = new THREE.InstancedMesh(capGeo, snowMat, maxCount);

    const dummy = new THREE.Object3D();
    let placed = 0;
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let attempt = 0; attempt < 900 && placed < maxCount; attempt++) {
      const a = rand() * Math.PI * 2;
      const r = 48 + rand() * 88;
      if (Math.abs(Math.sin(a) * r) < 8 && r < 62) continue;
      if (CLEAR_ZONES.some((c) => Math.hypot(Math.cos(a) * r - c.x, Math.sin(a) * r - c.z) < c.r)) continue;
      // Keep both the N-S road and the outer ring clear
      if (Math.abs(Math.cos(a) * r) < 9 || Math.abs(r - OUTER_RING_RADIUS) < 8) continue;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      // Avoid entrance road, ski slope, pond, and ice rink borders + margin
      if (Math.abs(x) < 13 && z > 35) continue;
      if (Math.abs(x - SKI_SLOPE.x) < 14 && Math.abs(z - SKI_SLOPE.z) < 25) continue;
      if (
        Math.abs(x - ICE_RINK.x) < ICE_RINK.halfW + 4.2 &&
        Math.abs(z - ICE_RINK.z) < ICE_RINK.halfD + 4.2
      ) {
        continue;
      }
      if (Math.hypot(x - 56, z + 48) < 17) continue;
      if (Math.hypot(x + 58, z + 12) < 16) continue;
      if (Math.hypot(x - 60, z + 14) < 16) continue;
      if (HOUSES.some((h) => Math.hypot(x - h.x, z - h.z) < 9.5)) continue;

      const s = 0.78 + rand() * 0.65;
      dummy.position.set(x, 1.1 * s, z);
      dummy.scale.setScalar(s);
      dummy.rotation.y = rand() * Math.PI * 2;
      dummy.updateMatrix();
      trunk.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(x, 3.6 * s, z);
      dummy.updateMatrix();
      cone1.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(x, 5.7 * s, z);
      dummy.updateMatrix();
      cone2.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(x, 6.9 * s, z);
      dummy.updateMatrix();
      cap.setMatrixAt(placed, dummy.matrix);

      const collider = { id: `tree-${placed}`, x, z, radius: 0.9 * s, height: 7 * s };
      collision.addCircle(collider);
      this.treeColliders.push(collider);

      placed += 1;
    }

    trunk.count = placed;
    cone1.count = placed;
    cone2.count = placed;
    cap.count = placed;
    this.group.add(trunk, cone1, cone2, cap);
    return { trunk, cone1, cone2, cap };
  }

  public dispose(): void {
    this.tracker.disposeAll();
  }
}
