import { ZOO_ANIMALS } from '../world/Extras';
import * as THREE from 'three';
import { AttractionsManager } from '../attractions/AttractionsManager';
import { AudioSystem } from '../audio/AudioSystem';
import {
  BENCHES,
  CAROUSEL_POS,
  COCOA_STALL_POS,
  MARKET_CENTER,
  FISHING_HOLES,
  GRAPHICS_PRESETS,
  HOUSES,
  SLEIGH_DOCK,
  ICE_RINK,
  NPC_TOASTS,
  SKI_SLOPE,
  SNOWMEN,
  SPAWN_POS,
} from './constants';
import { EventBus } from './eventBus';
import { EngineScheduler } from './scheduler';
import type {
  CameraMode,
  GameEvents,
  GraphicsPresetId,
  HudSnapshot,
  InteractPrompt,
  MinimapEntity,
  ModalId,
  RideType,
  ToastMessage,
  WardrobeColorId,
  WardrobeState,
} from './types';
import { LivingEntities } from '../entities/LivingEntities';
import { SantaRig } from '../entities/SantaRig';
import { PlayerCar, type CarInput } from '../entities/PlayerCar';
import { AchievementSystem } from '../systems/AchievementSystem';
import { CollisionSystem } from '../systems/CollisionSystem';
import { FireworksSystem } from '../systems/FireworksSystem';
import { FishingSystem } from '../systems/FishingSystem';
import { SnowballSystem } from '../systems/SnowballSystem';
import { TrailSystem } from '../systems/TrailSystem';
import { CityWorld } from '../world/CityWorld';
import { SkyWeather } from '../world/SkyWeather';

const CAMERA_LABELS: Record<CameraMode, string> = {
  'first-person': 'Ko‘rinish: 1-shaxs',
  close: 'Ko‘rinish: Yaqin',
  far: 'Ko‘rinish: Uzoq',
};

const ZOOM_PRESETS: Record<CameraMode, number> = {
  'first-person': 0.0,
  close: 0.38,
  far: 1.0,
};

export class GameEngine {
  private readonly host: HTMLElement;
  public readonly events = new EventBus<GameEvents>();

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly scheduler: EngineScheduler;

  private readonly collision = new CollisionSystem();
  private readonly audio = new AudioSystem();
  private readonly sky: SkyWeather;
  private readonly world: CityWorld;
  private readonly attractions: AttractionsManager;
  private readonly santa: SantaRig;
  private readonly car = new PlayerCar();
  private readonly entities: LivingEntities;
  private readonly snowballs = new SnowballSystem();
  private readonly trails = new TrailSystem();
  private readonly fishing = new FishingSystem();
  private readonly fireworks = new FireworksSystem();
  private readonly achievements: AchievementSystem;

  // Player state
  private playerPos = new THREE.Vector3(SPAWN_POS.x, 0, SPAWN_POS.z);
  private playerVel = new THREE.Vector3(0, 0, 0);
  private playerYaw = SPAWN_POS.yaw;
  private isGrounded = true;
  private isCrouching = false;
  private isSitting = false;
  private sittingBenchId: string | null = null;
  private activeRide: RideType = 'none';
  private cocoaBoostRemaining = 0;
  private money = 0;
  private sweets = 0;
  private toys = 0;
  private veggies = 0;
  private fedAt: Record<string, number> = {};

  // Camera state (zoomT: 0 = 1-shaxs, 0.38 = Yaqin, 1.0 = Uzoq)
  private cameraMode: CameraMode = 'close';
  private camYaw = SPAWN_POS.yaw; // look north (-Z) toward entrance arch
  private camPitch = 0.18; // positive = look down, negative = look up
  private camZoom = 0.38;
  private camZoomTarget = 0.38;
  private camFov = 58;
  private lastZoomBlend = -1;
  private camPos = new THREE.Vector3(SPAWN_POS.x, 5.2, SPAWN_POS.z + 10.2);
  private draggingCam = false;
  private pointerLocked = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Input state
  private readonly keys = new Set<string>();
  private chargingSnowball = false;
  private snowballCharge = 0;
  private footstepSfxTimer = 0;

  // Gameplay / UI state
  private graphicsPreset: GraphicsPresetId = 'high';
  private wardrobe: WardrobeState = { hat: 'red', scarf: 'red', sack: 'gold' };
  private altOverlayVisible = false;
  private photoMode = false;
  private activeModal: ModalId = 'none';
  private victory = false;
  private currentPrompt: InteractPrompt | null = null;
  private giftWrapActive = false;
  private giftWrapProgress = 0;
  private giftWrapHouseId: string | null = null;
  private giftWrapHouseName = '';

  private toastSeq = 1;
  private toasts: Array<ToastMessage & { expiresAt: number }> = [];
  private achievementPopup: (HudSnapshot['achievementPopup'] & { expiresAt: number }) | null = null;
  private hudEmitTimer = 0;
  private lastHour = new Date().getHours();
  private elapsedTotal = 0;
  private disposed = false;

  constructor(host: HTMLElement) {
    this.host = host;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.15,
      280,
    );
    this.camera.rotation.order = 'YXZ';

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(host.clientWidth, host.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);

    // Core world systems
    this.sky = new SkyWeather(this.scene);
    this.world = new CityWorld(this.collision);
    this.attractions = new AttractionsManager(this.collision);
    this.santa = new SantaRig();
    this.entities = new LivingEntities(this.collision);

    this.scene.add(
      this.sky.group,
      this.world.group,
      this.attractions.group,
      this.santa.root,
      this.car.group,
      this.entities.group,
      this.snowballs.group,
      this.trails.group,
      this.fishing.visualGroup,
      this.fireworks.group,
    );

    this.santa.root.position.copy(this.playerPos);
    this.santa.root.rotation.y = this.playerYaw;
    this.santa.applyWardrobe(this.wardrobe);
    this.santa.setGiftsRemaining(HOUSES.length, HOUSES.length);

    this.achievements = new AchievementSystem((def) => {
      this.achievementPopup = { ...def, shownAt: performance.now(), expiresAt: performance.now() + 4500 };
      this.audio.playDelivery();
      this.events.emit('achievement', def);
    });

    this.scheduler = new EngineScheduler((dt, elapsed) => this.tick(dt, elapsed));

    this.applyGraphicsPreset('high', true);
    this.bindEvents();
    this.pushToast('Xush kelibsiz! Sovg‘alarni yetkazing va qor odam quring!', 'gold');

    this.scheduler.start();
    this.emitHud();
  }

  public setWardrobeColor(slot: keyof WardrobeState, color: WardrobeColorId): void {
    this.wardrobe = { ...this.wardrobe, [slot]: color };
    this.santa.applyWardrobe(this.wardrobe);
    this.emitHud();
  }

  public applyGraphicsPreset(id: GraphicsPresetId, silent = false): void {
    this.graphicsPreset = id;
    const cfg = GRAPHICS_PRESETS[id];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap));
    this.renderer.shadowMap.enabled = cfg.shadowsEnabled;
    this.sky.applyGraphicsPreset(cfg.snowCount, cfg.shadowMapSize, cfg.shadowsEnabled, cfg.fogScale);
    this.world.setGraphicsQuality(cfg.treeCount, cfg.extraLights);
    this.trails.setBudget(cfg.trailBudget);
    if (!silent) {
      this.pushToast(`Grafika: ${cfg.label}`, 'info');
    }
    this.emitHud();
  }

  public toggleNightMode(): void {
    const night = this.sky.toggleNight();
    this.lastZoomBlend = -1;
    this.world.setNightMode(night);
    this.pushToast(night ? 'Tungi bayram rejimi yoqildi' : 'Kunduzgi qish rejimi yoqildi', 'info');
    this.emitHud();
  }

  public toggleMusic(): void {
    const playing = this.audio.toggleMusic();
    this.pushToast(playing ? 'Yangi yil musiqasi yoqildi 🎵' : 'Musiqa to‘xtatildi', 'info');
    this.emitHud();
  }

  public toggleCameraMode(): void {
    const order: CameraMode[] = ['first-person', 'close', 'far'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    this.camZoomTarget = ZOOM_PRESETS[next];
    if (next !== 'first-person') {
      this.exitPointerLockSafe();
    }
    this.pushToast(CAMERA_LABELS[next], 'info');
    this.emitHud();
  }

  public setModal(modal: ModalId): void {
    this.activeModal = modal;
    if (modal !== 'none') {
      this.keys.clear();
      this.draggingCam = false;
      this.exitPointerLockSafe();
    }
    this.emitHud();
  }

  public togglePhotoMode(): void {
    this.photoMode = !this.photoMode;
    this.emitHud();
  }

  public toggleAltOverlay(visible?: boolean): void {
    this.altOverlayVisible = visible !== undefined ? visible : !this.altOverlayVisible;
    this.emitHud();
  }

  public restartGame(): void {
    this.playerPos.set(SPAWN_POS.x, 0, SPAWN_POS.z);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = SPAWN_POS.yaw;
    this.camYaw = SPAWN_POS.yaw;
    this.camPitch = 0.18;
    this.camZoom = 0.38;
    this.camZoomTarget = 0.38;
    this.camFov = 58;
    this.cameraMode = 'close';
    this.lastZoomBlend = -1;
    this.santa.root.visible = true;
    this.isGrounded = true;
    this.isCrouching = false;
    this.isSitting = false;
    this.activeRide = 'none';
    this.cocoaBoostRemaining = 0;
    this.money = 0;
    this.sweets = 0;
    this.toys = 0;
    this.veggies = 0;
    this.fedAt = {};
    this.giftWrapActive = false;
    this.giftWrapProgress = 0;
    this.giftWrapHouseId = null;
    this.victory = false;
    this.activeModal = 'none';
    this.photoMode = false;
    this.elapsedTotal = 0;

    this.world.resetInteractiveState();
    this.car.reset();
    this.entities.reset();
    this.snowballs.reset();
    this.trails.reset();
    this.fishing.reset();
    this.fireworks.reset();
    this.achievements.reset();
    this.attractions.setSleighFlying(false);
    this.santa.setGiftsRemaining(HOUSES.length, HOUSES.length);

    this.toasts.length = 0;
    this.achievementPopup = null;
    this.pushToast('Yangi o‘yin boshlandi! Barchaga omad!', 'gold');
    this.emitHud();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scheduler.stop();
    this.unbindEvents();
    this.audio.dispose();
    this.sky.dispose();
    this.world.dispose();
    this.attractions.dispose();
    this.santa.dispose();
    this.car.dispose();
    this.entities.dispose();
    this.snowballs.dispose();
    this.trails.dispose();
    this.fishing.dispose();
    this.fireworks.dispose();
    this.events.clear();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.host) {
      this.host.removeChild(this.renderer.domElement);
    }
  }

  private tick(dt: number, elapsed: number): void {
    if (this.disposed) return;
    const paused = this.activeModal !== 'none';

    if (!paused) {
      this.elapsedTotal += dt;
      this.updateGiftWrap(dt);
      this.updatePlayer(dt, elapsed);
      if (this.activeRide !== 'car') this.updateCar(dt, null);
      this.updateAttractionsAndEntities(dt, elapsed);
      this.updateSnowballs(dt);
      this.updateCollectibles();
      this.updateFishing(dt, elapsed);
      this.trails.update(dt);
      this.fireworks.update(dt, () => this.audio.playFirework());
    }

    const countdownText = this.getCountdownText();
    this.world.updateClockFace(countdownText);
    this.world.update(paused ? dt * 0.2 : dt, elapsed, this.sky.isNight);
    const { stormChanged } = this.sky.update(paused ? dt * 0.3 : dt, elapsed, this.playerPos.x, this.playerPos.z);
    if (stormChanged) {
      this.pushToast(
        this.sky.isStorm ? 'Diqqat! Qor bo‘roni boshlandi! 🌨️' : 'Osmon tinchlandi, yoqimli sayr!',
        this.sky.isStorm ? 'warn' : 'info',
      );
    }

    // Hourly clock chime check
    const curHour = new Date().getHours();
    if (curHour !== this.lastHour) {
      this.lastHour = curHour;
      this.audio.playClockChime(3);
      this.pushToast('Soat minorasi yangi soatni chaldi! 🔔', 'gold');
    }

    // Prune expired toasts & achievement popup
    const now = performance.now();
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      if (now >= this.toasts[i].expiresAt) this.toasts.splice(i, 1);
    }
    if (this.achievementPopup && now >= this.achievementPopup.expiresAt) {
      this.achievementPopup = null;
    }

    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0;
      this.emitHud(countdownText);
    }
  }

  private updatePlayer(dt: number, elapsed: number): void {
    if (this.cocoaBoostRemaining > 0) {
      this.cocoaBoostRemaining = Math.max(0, this.cocoaBoostRemaining - dt);
    }

    // Snowball charging
    if (this.chargingSnowball) {
      this.snowballCharge = Math.min(1, this.snowballCharge + dt * 1.15);
    }

    if (this.activeRide === 'car') {
      this.driveCar(dt, elapsed);
      return;
    }

    // While seated, keep Santa on the bench (no collision push-out). Movement keys stand him up.
    if (this.isSitting) {
      const wantsToMove = [
        'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
      ].some((code) => this.keys.has(code));
      if (!wantsToMove) {
        this.santa.update(dt, elapsed, 0, false, true, true);
        this.currentPrompt = { key: 'E', label: 'Turish', kind: 'bench', targetId: this.sittingBenchId ?? '' };
        return;
      }
      this.standUpFromBench();
    }

    // If riding an attraction, lock Santa to the seat transform
    if (this.activeRide !== 'none') {
      const seat = this.attractions.getSeatTransform(this.activeRide);
      if (seat) {
        this.playerPos.copy(seat.pos);
        this.playerYaw = seat.yaw;
        this.santa.root.position.copy(this.playerPos);
        this.santa.root.rotation.y = this.playerYaw;
        this.santa.update(dt, elapsed, 0, false, true, true);
      }
      this.currentPrompt = { key: 'E', label: 'Attraksiondan tushish', kind: 'carousel', targetId: 'dismount' };
      return;
    }

    if (this.giftWrapActive) {
      this.santa.root.position.copy(this.playerPos);
      this.santa.update(dt, elapsed, 0, false, false, true);
      return;
    }

    // Crouch (Ctrl)
    this.isCrouching = this.keys.has('ControlLeft') || this.keys.has('ControlRight');

    // Movement vector relative to camera yaw
    let fwd = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;

    const hasInput = fwd !== 0 || right !== 0;
    if (hasInput && (this.isSitting || this.fishing.phase !== 'idle')) {
      this.isSitting = false;
      if (this.fishing.phase !== 'idle') this.fishing.cancel();
    }

    const forwardX = Math.sin(this.camYaw);
    const forwardZ = Math.cos(this.camYaw);
    const rightX = -Math.cos(this.camYaw);
    const rightZ = Math.sin(this.camYaw);

    let dirX = forwardX * fwd + rightX * right;
    let dirZ = forwardZ * fwd + rightZ * right;
    const len = Math.hypot(dirX, dirZ);
    if (len > 0) {
      dirX /= len;
      dirZ /= len;
    }

    const onIce = this.world.isOnIceRink(this.playerPos.x, this.playerPos.z);
    const onSlope = this.world.isOnSkiSlope(this.playerPos.x, this.playerPos.z);
    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !this.isCrouching;
    const cocoaMult = this.cocoaBoostRemaining > 0 ? 1.4 : 1.0;
    const targetSpeed = (this.isCrouching ? 4.0 : sprinting ? 11.4 : 7.2) * cocoaMult;

    if (onIce) {
      // Smooth icy momentum
      this.playerVel.x += dirX * targetSpeed * 2.1 * dt;
      this.playerVel.z += dirZ * targetSpeed * 2.1 * dt;
      const damp = Math.pow(0.28, dt);
      this.playerVel.x *= damp;
      this.playerVel.z *= damp;
      const horizSpd = Math.hypot(this.playerVel.x, this.playerVel.z);
      if (horizSpd > 14) {
        this.playerVel.x = (this.playerVel.x / horizSpd) * 14;
        this.playerVel.z = (this.playerVel.z / horizSpd) * 14;
      }
    } else if (onSlope) {
      // Gravity sliding down ski slope (+Z direction)
      this.playerVel.x += dirX * targetSpeed * 4.5 * dt;
      this.playerVel.z += (dirZ * targetSpeed * 4.5 + 8.5) * dt;
      this.playerVel.x *= Math.pow(0.18, dt);
      this.playerVel.z *= Math.pow(0.32, dt);
    } else {
      const accel = 16;
      const targetVx = dirX * targetSpeed;
      const targetVz = dirZ * targetSpeed;
      this.playerVel.x += (targetVx - this.playerVel.x) * Math.min(1, accel * dt);
      this.playerVel.z += (targetVz - this.playerVel.z) * Math.min(1, accel * dt);
    }

    // Apply horizontal motion + dynamic collider sync
    this.collision.setDynamicCircles([
      ...this.world.carColliders,
      ...this.entities.roamerColliders,
      ...this.car.colliders,
    ]);
    const nextX = this.playerPos.x + this.playerVel.x * dt;
    const nextZ = this.playerPos.z + this.playerVel.z * dt;
    const resolved = this.collision.resolveXZ(nextX, nextZ, 0.58, this.playerPos.y);
    this.playerPos.x = resolved.x;
    this.playerPos.z = resolved.z;

    // Dynamic holiday train car collision for Santa (oriented local-space OBB push-out)
    const trainCars = this.attractions.getTrainCarColliders();
    for (let t = 0; t < trainCars.length; t++) {
      const tc = trainCars[t];
      if (this.playerPos.y > tc.height) continue;
      const rx = this.playerPos.x - tc.x;
      const rz = this.playerPos.z - tc.z;
      const maxR = tc.radius + 0.58;
      if (rx * rx + rz * rz > maxR * maxR) continue;
      const cos = Math.cos(tc.yaw);
      const sin = Math.sin(tc.yaw);
      const localX = rx * cos - rz * sin;
      const localZ = rx * sin + rz * cos;
      const padW = tc.halfWidth + 0.58;
      const padL = tc.halfLength + 0.58;
      if (Math.abs(localX) < padW && Math.abs(localZ) < padL) {
        const pushX = padW - Math.abs(localX);
        const pushZ = padL - Math.abs(localZ);
        let lnx = 0;
        let lnz = 0;
        if (pushX < pushZ) lnx = localX >= 0 ? pushX : -pushX;
        else lnz = localZ >= 0 ? pushZ : -pushZ;
        const wx = lnx * cos + lnz * sin;
        const wz = -lnx * sin + lnz * cos;
        this.playerPos.x += wx;
        this.playerPos.z += wz;
        const wLen = Math.hypot(wx, wz) || 1;
        this.playerVel.x = (wx / wLen) * 3.5;
        this.playerVel.z = (wz / wLen) * 3.5;
      }
    }

    // Gentle bounce if touching moving car
    if (resolved.hitId?.startsWith('car-')) {
      const speed = Math.hypot(this.playerVel.x, this.playerVel.z);
      if (speed < 2) {
        this.playerVel.x += (Math.random() - 0.5) * 4;
        this.playerVel.z += (Math.random() - 0.5) * 4;
      }
    }

    // Gravity & ground height
    const groundY = this.world.getGroundHeight(this.playerPos.x, this.playerPos.z);
    if (!this.isGrounded || this.playerPos.y > groundY + 0.04) {
      this.playerVel.y -= 24 * dt;
      this.playerPos.y += this.playerVel.y * dt;
      if (this.playerPos.y <= groundY) {
        this.playerPos.y = groundY;
        this.playerVel.y = 0;
        this.isGrounded = true;
        this.audio.playFootstep(onIce);
      }
    } else {
      this.playerPos.y = groundY;
    }

    // Face movement direction smoothly
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (horizSpeed > 0.6 && !this.isSitting) {
      const desiredYaw = Math.atan2(this.playerVel.x, this.playerVel.z);
      let diff = desiredYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 11);
    }

    this.santa.root.position.copy(this.playerPos);
    this.santa.root.rotation.y = this.playerYaw;
    this.santa.update(dt, elapsed, horizSpeed, this.isCrouching, this.isSitting, this.isGrounded);

    // Footprints / skate trails & snow crunch SFX
    const moving = horizSpeed > 0.8 && this.isGrounded && !this.isSitting;
    this.trails.emitStep(this.playerPos.x, this.playerPos.y, this.playerPos.z, this.playerYaw, moving, onIce || onSlope, dt);
    if (moving) {
      this.footstepSfxTimer -= dt;
      if (this.footstepSfxTimer <= 0) {
        this.footstepSfxTimer = sprinting ? 0.25 : 0.38;
        this.audio.playFootstep(onIce || onSlope);
      }
    }

    this.currentPrompt = this.findNearestPrompt();
  }

  private updateCar(dt: number, input: CarInput | null): void {
    const trains = this.attractions.getTrainCarColliders().map((t, i) => ({
      id: `train-${i}`,
      x: t.x,
      z: t.z,
      radius: t.radius,
      height: t.height,
    }));
    this.car.update(dt, input, this.collision, [...this.world.carColliders, ...trains], (x, z) =>
      this.world.getGroundHeight(x, z),
    );
  }

  private driveCar(dt: number, elapsed: number): void {
    const down = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    this.updateCar(dt, {
      throttle: down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown'),
      steer: down('KeyA', 'ArrowLeft') - down('KeyD', 'ArrowRight'),
      brake: down('Space') === 1,
    });

    this.playerPos.copy(this.car.group.position);
    this.playerYaw = this.car.yaw;
    this.santa.root.position.copy(this.playerPos);
    this.santa.root.rotation.y = this.playerYaw;
    this.santa.update(dt, elapsed, 0, false, true, true);

    // The camera swings in behind the car unless the player is dragging it
    if (!this.draggingCam && Math.abs(this.car.speed) > 0.5) {
      let diff = this.car.yaw - this.camYaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.camYaw += diff * Math.min(1, dt * 3);
    }
    this.currentPrompt = { key: 'E', label: 'Mashinadan tushish', kind: 'playercar', targetId: 'exit' };
  }

  private enterCar(): void {
    this.activeRide = 'car';
    this.isCrouching = false;
    this.isGrounded = true;
    this.chargingSnowball = false;
    this.playerVel.set(0, 0, 0);
    this.camYaw = this.car.yaw;
    this.pushToast('Mashinadasiz! W/S — yurish, A/D — burish, Space — tormoz, E — tushish', 'gold');
  }

  private exitCar(): void {
    const { x, z, yaw } = this.car;
    // Left door first, then right, rear and front: take the first free spot
    const spots = [Math.PI / 2, -Math.PI / 2, Math.PI, 0].map((turn, i) => {
      const dist = i < 2 ? 2.3 : 3.2;
      return { x: x + Math.sin(yaw + turn) * dist, z: z + Math.cos(yaw + turn) * dist };
    });
    this.collision.setDynamicCircles(this.world.carColliders);
    const free = spots.find((s) => !this.collision.resolveXZ(s.x, s.z, 0.58, 0).hitId) ?? spots[0];
    const safe = this.collision.resolveXZ(free.x, free.z, 0.58, 0);
    this.car.speed = 0;
    this.activeRide = 'none';
    this.playerPos.set(safe.x, this.world.getGroundHeight(safe.x, safe.z), safe.z);
    this.playerVel.set(0, 0, 0);
    this.santa.root.position.copy(this.playerPos);
    this.pushToast('Mashinadan tushdingiz', 'info');
  }

  private updateAttractionsAndEntities(dt: number, elapsed: number): void {
    this.attractions.update(dt, elapsed);
    this.entities.update(
      dt,
      elapsed,
      this.playerPos,
      this.collision,
      this.attractions.getTrainCarColliders(),
      (origin, target, kind) => {
        const dir = target.clone().sub(origin);
        dir.y = 0.2;
        this.snowballs.spawn(origin, dir, 0, false);
        this.audio.playThrow(0);
        if (kind === 'elf') {
          this.pushToast(NPC_TOASTS[Math.floor(Math.random() * NPC_TOASTS.length)], 'warn');
        } else {
          this.pushToast('Shaharliklar sizga qor to‘pi otdi!', 'warn');
        }
      },
      this.world.carColliders,
      this.car.colliders,
    );
  }

  private updateSnowballs(dt: number): void {
    const targets = this.entities.getSnowballTargets(this.playerPos, () => {
      this.audio.playHit(false);
    });
    this.snowballs.update(
      dt,
      targets,
      (x, z) => this.world.getGroundHeight(x, z),
      (type, fromPlayer) => {
        if (fromPlayer && (type === 'npc' || type === 'elf' || type === 'snowman')) {
          this.audio.playHit(true);
          this.achievements.unlock('sharp_throw');
          if (type === 'elf') this.pushToast('Elfga qor to‘pi tegdi! ❄️', 'success');
          if (type === 'npc') this.pushToast('Ajoyib nishon! Qor jangi davom etadi!', 'success');
        } else if (type === 'world') {
          this.audio.playHit(false);
        }
      },
      (x, y, z) =>
        this.collision.isPointSolid(
          x, y, z,
          this.activeRide === 'car' ? this.world.carColliders : [...this.world.carColliders, ...this.car.colliders],
        ),
    );
  }

  private updateCollectibles(): void {
    for (const c of this.entities.collectibles) {
      if (c.collected) continue;
      if (Math.hypot(this.playerPos.x - c.x, this.playerPos.z - c.z) < 1.9) {
        this.entities.markCollectibleFound(c.id);
        this.audio.playCollect();
        const found = this.entities.getCollectiblesFoundCount();
        this.pushToast(
          `${c.kind === 'star' ? 'Oltin yulduz' : 'Yashirin sovg‘a'} topildi! (${found}/${this.entities.collectibles.length})`,
          'gold',
        );
        if (found >= this.entities.collectibles.length) {
          this.achievements.unlock('collector');
        }
      }
    }
  }

  private updateFishing(dt: number, elapsed: number): void {
    const prev = this.fishing.phase;
    this.fishing.update(dt, elapsed, this.playerPos, this.playerYaw);
    if (prev !== 'bite' && this.fishing.phase === 'bite') {
      this.audio.playSplash();
      this.pushToast('Baliq ilindi! Tezda [E] ni bosing! 🎣', 'gold');
    }
  }

  private updateGiftWrap(dt: number): void {
    if (!this.giftWrapActive || !this.giftWrapHouseId) return;
    this.giftWrapProgress += dt / 2.2;
    if (this.giftWrapProgress >= 1) {
      const id = this.giftWrapHouseId;
      this.giftWrapActive = false;
      this.giftWrapProgress = 0;
      this.giftWrapHouseId = null;

      this.world.markHouseDelivered(id);
      const pay = this.toys > 0 ? 20 : 10;
      if (this.toys > 0) this.toys--;
      this.money += pay;
      const delivered = this.getDeliveredCount();
      this.santa.setGiftsRemaining(HOUSES.length - delivered, HOUSES.length);
      this.audio.playDelivery();
      this.pushToast(`Sovg‘a yetkazildi! +${pay}$ (${delivered}/${HOUSES.length}) 🎁`, 'success');

      if (delivered === 1) this.achievements.unlock('first_gift');
      if (delivered === HOUSES.length) this.achievements.unlock('all_gifts');
      this.checkVictory();
    }
  }

  private findNearestPrompt(): InteractPrompt | null {
    const px = this.playerPos.x;
    const pz = this.playerPos.z;

    if (this.fishing.phase !== 'idle') {
      return {
        key: 'E',
        label: this.fishing.phase === 'bite' ? 'Baliqni tortish!' : 'Qarmoqni yig‘ish',
        kind: 'fishing',
        targetId: 'fishing-active',
      };
    }

    // Only Santa's own car can be entered, never city traffic
    if (this.car.distanceTo(px, pz) < 2.4) {
      return { key: 'E', label: 'Mashinaga o‘tirish', kind: 'playercar', targetId: 'enter' };
    }

    const animal = this.nearZooAnimal();
    if (animal) {
      return { key: 'F', label: `${animal.name}ni boqish (🥕 1 ta → +10$)`, kind: 'zoo', targetId: animal.id };
    }

    // 1. Undelivered houses (doorway)
    for (const h of this.world.houses) {
      if (h.delivered) continue;
      if (Math.hypot(px - h.def.doorWorldX, pz - h.def.doorWorldZ) < 3.6) {
        return { key: 'E', label: `Sovg‘a yetkazish (${h.def.name})`, kind: 'house', targetId: h.def.id };
      }
    }

    // 2. Snowmen build/decorate with F
    for (const s of this.entities.snowmen) {
      if (s.stage >= 3) continue;
      if (Math.hypot(px - s.x, pz - s.z) < 3.2) {
        const nextLabel =
          s.stage === 0 ? 'Qor odam asosini yasash' : s.stage === 1 ? 'Bosh, ko‘z va sabzi qo‘yish' : 'Shlyapa va sharf bezash';
        return { key: 'F', label: nextLabel, kind: 'snowman', targetId: s.id };
      }
    }

    // 3. 5 unlit interactive lamps
    for (const lp of this.world.lamps) {
      if (Math.hypot(px - lp.x, pz - lp.z) < 2.9) {
        return {
          key: 'E',
          label: lp.lit ? 'Fonarni o‘chirish' : 'Fonarni yoqish',
          kind: 'lamp',
          targetId: lp.id,
        };
      }
    }

    // 4. Market stalls ($5 per item); the nearest one wins
    const shops = [
      { x: COCOA_STALL_POS.x, z: COCOA_STALL_POS.z, id: 'cocoa', label: 'Issiq kakao sotib olish (5$)' },
      { x: MARKET_CENTER.x + 5, z: MARKET_CENTER.z + 2, id: 'sweets', label: 'Shirinlik sotib olish (5$)' },
      { x: MARKET_CENTER.x + 1, z: MARKET_CENTER.z + 6, id: 'toys', label: 'O‘yinchoq sotib olish (5$)' },
      { x: 14, z: 21.5, id: 'veg', label: 'Sabzavot sotib olish (5$)' },
    ];
    const dist = (s: { x: number; z: number }) => Math.hypot(px - s.x, pz - s.z);
    const shop = shops.sort((a, b) => dist(a) - dist(b))[0];
    if (dist(shop) < 3.4) {
      return { key: 'E', label: shop.label, kind: 'cocoa', targetId: shop.id };
    }

    // 5. Flying Sleigh
    const sleighPos = this.attractions.getSleighPosition();
    if (Math.hypot(px - sleighPos.x, pz - sleighPos.z) < 4.5 && sleighPos.y < 3) {
      return { key: 'E', label: 'Bugu chanasida uchish', kind: 'sleigh', targetId: 'sleigh' };
    }

    // 6. Carousel
    if (Math.hypot(px - CAROUSEL_POS.x, pz - CAROUSEL_POS.z) < CAROUSEL_POS.radius + 1.8) {
      return { key: 'E', label: 'Karuselga chiqish', kind: 'carousel', targetId: 'carousel' };
    }

    // 7. Mini Train
    const trainPos = this.attractions.getTrainHeadPosition();
    if (Math.hypot(px - trainPos.x, pz - trainPos.z) < 6.0) {
      return { key: 'E', label: 'Bayram poyezdiga chiqish', kind: 'train', targetId: 'train' };
    }

    // 8. 2 Ferris wheels
    for (const id of ['ferris-1', 'ferris-2'] as const) {
      const fp = this.attractions.getFerrisPosition(id);
      if (Math.hypot(px - fp.x, pz - fp.z) < 7.0) {
        return { key: 'E', label: 'Charxpalakka chiqish', kind: id, targetId: id };
      }
    }

    // 9. Fishing holes
    for (const fh of FISHING_HOLES) {
      if (Math.hypot(px - fh.x, pz - fh.z) < fh.radius + 2.3) {
        return { key: 'E', label: 'Muz teshigiga qarmoq tashlash', kind: 'fishing', targetId: fh.id };
      }
    }

    // 10. Benches
    for (const b of BENCHES) {
      if (Math.hypot(px - b.x, pz - b.z) < 2.2) {
        return { key: 'E', label: 'O‘rindiqqa o‘tirish', kind: 'bench', targetId: b.id };
      }
    }

    return null;
  }

  private sitOnBench(benchId: string): void {
    const bench = BENCHES.find((b) => b.id === benchId);
    if (!bench) return;
    // Slightly in front of the seat centre so Santa clears the backrest
    this.playerPos.set(bench.x + Math.sin(bench.rotY) * 0.1, 0, bench.z + Math.cos(bench.rotY) * 0.1);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = bench.rotY;
    this.isGrounded = true;
    this.isCrouching = false;
    this.isSitting = true;
    this.sittingBenchId = bench.id;
    this.santa.root.position.copy(this.playerPos);
    this.santa.root.rotation.y = this.playerYaw;
  }

  private standUpFromBench(): void {
    const bench = BENCHES.find((b) => b.id === this.sittingBenchId);
    if (bench) {
      // Step out in front of the bench, just outside its collision circle
      this.playerPos.set(bench.x + Math.sin(bench.rotY) * 1.7, 0, bench.z + Math.cos(bench.rotY) * 1.7);
    }
    this.isSitting = false;
    this.sittingBenchId = null;
  }

  private handleInteractE(): void {
    if (this.activeModal !== 'none' || this.giftWrapActive) return;

    if (this.isSitting) {
      this.standUpFromBench();
      this.pushToast('O‘rindiqdan turdingiz', 'info');
      this.emitHud();
      return;
    }

    if (this.activeRide === 'car') {
      this.exitCar();
      this.emitHud();
      return;
    }

    // Dismount ride first
    if (this.activeRide !== 'none') {
      if (this.activeRide === 'sleigh') {
        this.attractions.setSleighFlying(false);
        this.playerPos.set(SLEIGH_DOCK.x - 2.3, 0, SLEIGH_DOCK.z);
      } else if (this.activeRide === 'carousel') {
        this.playerPos.set(CAROUSEL_POS.x + 7.2, 0, CAROUSEL_POS.z);
      } else if (this.activeRide === 'train') {
        this.playerPos.add(new THREE.Vector3(0, 0, 3.2));
        this.playerPos.y = 0;
      } else if (this.activeRide === 'ferris-1' || this.activeRide === 'ferris-2') {
        const fp = this.attractions.getFerrisPosition(this.activeRide);
        this.playerPos.set(fp.x, 0, fp.z + 7.5);
      }
      this.activeRide = 'none';
      this.isSitting = false;
      this.pushToast('Attraksiondan tushdingiz', 'info');
      this.emitHud();
      return;
    }

    const prompt = this.findNearestPrompt();
    if (!prompt) return;

    if (prompt.kind === 'playercar') {
      this.enterCar();
    } else if (prompt.kind === 'house') {
      const house = this.world.houses.find((h) => h.def.id === prompt.targetId);
      if (house && !house.delivered) {
        this.giftWrapActive = true;
        this.giftWrapProgress = 0;
        this.giftWrapHouseId = house.def.id;
        this.giftWrapHouseName = house.def.name;
        this.pushToast(`${house.def.name} uchun sovg‘a o‘ralmoqda...`, 'gold');
      }
    } else if (prompt.kind === 'lamp') {
      const lit = this.world.toggleLamp(prompt.targetId);
      this.audio.playLampToggle(lit);
      const totalLit = this.world.lamps.filter((l) => l.lit).length;
      this.pushToast(lit ? `Fonar yoqildi (${totalLit}/${this.world.lamps.length})` : 'Fonar o‘chirildi', lit ? 'gold' : 'info');
      if (totalLit === this.world.lamps.length) this.achievements.unlock('lamp_lighter');
    } else if (prompt.kind === 'cocoa') {
      if (this.money < 5) {
        this.pushToast('Pul yetarli emas! Sovg‘a yetkazib 10$ ishlang', 'warn');
      } else {
        this.money -= 5;
        this.audio.playCollect();
        if (prompt.targetId === 'veg') {
          this.veggies++;
          this.pushToast(`Sabzavot sotib oldingiz 🥕 (${this.veggies} ta)`, 'success');
        } else if (prompt.targetId === 'sweets') {
          this.sweets++;
          this.pushToast(`Shirinlik sotib oldingiz 🍭 (${this.sweets} ta)`, 'success');
        } else if (prompt.targetId === 'toys') {
          this.toys++;
          this.pushToast(`O‘yinchoq sotib oldingiz 🧸 (${this.toys} ta)`, 'success');
        } else {
          this.cocoaBoostRemaining = 25;
          this.pushToast('Issiq kakao! 25 soniya tez yugurasiz ☕', 'gold');
        }
      }
    } else if (prompt.kind === 'bench') {
      this.sitOnBench(prompt.targetId);
      this.pushToast('Gulxan yonida dam olyapsiz 🔥', 'info');
    } else if (prompt.kind === 'fishing') {
      if (this.fishing.phase === 'idle') {
        const fh = FISHING_HOLES.find((f) => f.id === prompt.targetId);
        if (fh) {
          this.fishing.startCast(new THREE.Vector3(fh.x, 0.05, fh.z));
          this.audio.playSplash();
          this.pushToast('Qarmoq tashlandi — baliq ilinishini kuting!', 'info');
        }
      } else {
        const res = this.fishing.triggerAction();
        if (res.result === 'caught') {
          this.audio.playReel();
          this.pushToast(`Tabriklaymiz! "${res.species}" tutdingiz! 🐟`, 'success');
          this.achievements.unlock('fisher');
        } else {
          this.pushToast('Qarmoq yig‘ib olindi', 'info');
        }
      }
    } else if (prompt.kind === 'sleigh') {
      this.activeRide = 'sleigh';
      this.attractions.setSleighFlying(true);
      this.achievements.unlock('sky_rider');
      this.pushToast('Bugu chanasida parvoz! [E] — tushish', 'gold');
    } else if (
      prompt.kind === 'carousel' ||
      prompt.kind === 'train' ||
      prompt.kind === 'ferris-1' ||
      prompt.kind === 'ferris-2'
    ) {
      this.activeRide = prompt.kind;
      this.pushToast(`${prompt.label}! [E] — tushish`, 'gold');
    }

    this.emitHud();
  }

  private nearZooAnimal() {
    return ZOO_ANIMALS.find((a) => Math.hypot(this.playerPos.x - a.x, this.playerPos.z - a.z) < 4);
  }

  private feedAnimal(id: string, name: string): void {
    const now = performance.now();
    if (now - (this.fedAt[id] ?? -Infinity) < 60000) {
      this.pushToast(`${name} hozircha to‘q. Birozdan keyin keling`, 'info');
    } else if (this.veggies <= 0) {
      this.pushToast('Ovqat yo‘q! Sabzavot rastasidan 5$ ga oling 🥕', 'warn');
    } else {
      this.veggies--;
      this.money += 10;
      this.fedAt[id] = now;
      this.audio.playCollect();
      this.pushToast(`${name} ovqatlandi! +10$ 🥕`, 'success');
    }
    this.emitHud();
  }

  private handleBuildSnowmanF(): void {
    const animal = this.nearZooAnimal();
    if (animal && this.activeRide === 'none' && this.activeModal === 'none') {
      this.feedAnimal(animal.id, animal.name);
      return;
    }
    if (this.activeModal !== 'none' || this.activeRide !== 'none') return;
    for (const s of this.entities.snowmen) {
      if (s.stage >= 3) continue;
      if (Math.hypot(this.playerPos.x - s.x, this.playerPos.z - s.z) < 3.4) {
        const stage = this.entities.upgradeSnowman(s.id);
        this.audio.playSnowmanBuild();
        const built = this.entities.getSnowmenBuiltCount();
        this.pushToast(
          stage >= 3
            ? `Qor odam tayyor! (${built}/${SNOWMEN.length}) ⛄`
            : `Qor odam bezatilmoqda (${stage}/3)`,
          stage >= 3 ? 'success' : 'gold',
        );
        if (built === SNOWMEN.length) this.achievements.unlock('snow_master');
        this.checkVictory();
        this.emitHud();
        return;
      }
    }
  }

  private checkVictory(): void {
    if (this.victory) return;
    if (this.getDeliveredCount() >= HOUSES.length && this.entities.getSnowmenBuiltCount() >= SNOWMEN.length) {
      this.victory = true;
      this.fireworks.setActive(true);
      this.audio.playClockChime(4);
      this.pushToast('YANGI YIL MUBORAK! Barcha vazifalar bajarildi! 🎆', 'gold');
      this.emitHud();
    }
  }

  private updateCamera(dt: number): void {
    // Smoothly lerp normalized zoom (0 = 1-shaxs, 0.38 = Yaqin, 1.0 = Uzoq)
    const zoomLerp = 1 - Math.pow(0.0005, dt);
    this.camZoom += (this.camZoomTarget - this.camZoom) * zoomLerp;
    const z = Math.max(0, Math.min(1, this.camZoom));

    // Sync HUD view mode label dynamically as wheel crosses perspective thresholds
    const inferredMode: CameraMode = z < 0.15 ? 'first-person' : z < 0.68 ? 'close' : 'far';
    if (inferredMode !== this.cameraMode) {
      this.cameraMode = inferredMode;
    }

    // Blend night aurora & distant house roof lights smoothly when zoomed out
    const farBlend = Math.max(0, (z - 0.35) / 0.65);
    if (Math.abs(farBlend - this.lastZoomBlend) > 0.008) {
      this.lastZoomBlend = farBlend;
      this.sky.setZoomBlend(farBlend);
      this.world.setZoomGlow(farBlend, this.sky.isNight);
    }

    // Smooth FOV framing: wider in 1st-person (68°), crisp close (55°), scenic far (62°)
    const targetFov =
      z < 0.38
        ? 68 - (z / 0.38) * 13
        : 55 + ((z - 0.38) / 0.62) * 7;
    this.camFov += (targetFov - this.camFov) * zoomLerp;
    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    // Hide Santa rig only in true 1st-person so hat/head never clips the camera
    const isFirstPerson = z < 0.12 && this.activeRide === 'none';
    this.santa.root.visible = !isFirstPerson;
    if (!isFirstPerson && this.pointerLocked) {
      this.exitPointerLockSafe();
    }

    const lerp = 1 - Math.pow(0.001, dt);

    if (isFirstPerson) {
      const eyeY = this.playerPos.y + (this.isCrouching ? 1.38 : this.isSitting ? 1.48 : 1.98);
      this.camPos.x += (this.playerPos.x - this.camPos.x) * Math.min(1, dt * 22);
      this.camPos.y += (eyeY - this.camPos.y) * Math.min(1, dt * 22);
      this.camPos.z += (this.playerPos.z - this.camPos.z) * Math.min(1, dt * 22);
      this.camera.position.copy(this.camPos);

      // Direct YXZ Euler look so no lookAt/auto-camera override resets yaw or pitch
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(-this.camPitch, this.camYaw + Math.PI, 0);
      return;
    }

    // Smooth non-linear distance/height curve from close (Yaqin) to far panorama (Uzoq)
    const rideBoost = this.activeRide === 'sleigh' ? 4.5 : this.activeRide === 'car' ? 3 : 0;
    const dist = 2.6 + Math.pow(z, 1.35) * 26.5 + rideBoost;
    const height = 1.95 + Math.pow(z, 1.4) * 16.5 + (this.activeRide === 'sleigh' ? 2.2 : 0);
    const orbitPitch = Math.max(-0.55, Math.min(1.05, this.camPitch));

    const desiredX = this.playerPos.x - Math.sin(this.camYaw) * dist;
    const desiredZ = this.playerPos.z - Math.cos(this.camYaw) * dist;
    let desiredY = this.playerPos.y + height + Math.sin(orbitPitch) * (1.8 + z * 3.2);

    // Collision-aware camera pullback so houses/props never clip at close range
    let finalX = desiredX;
    let finalZ = desiredZ;
    if (this.collision.isPointBlockedForCamera(desiredX, desiredY, desiredZ)) {
      for (let step = 0.88; step >= 0.25; step -= 0.12) {
        const tx = this.playerPos.x + (desiredX - this.playerPos.x) * step;
        const tz = this.playerPos.z + (desiredZ - this.playerPos.z) * step;
        if (!this.collision.isPointBlockedForCamera(tx, desiredY, tz)) {
          finalX = tx;
          finalZ = tz;
          break;
        }
      }
    }
    desiredY = Math.max(this.world.getGroundHeight(finalX, finalZ) + 1.15, desiredY);

    this.camPos.x += (finalX - this.camPos.x) * lerp;
    this.camPos.y += (desiredY - this.camPos.y) * lerp;
    this.camPos.z += (finalZ - this.camPos.z) * lerp;

    this.camera.position.copy(this.camPos);
    const lookY = this.playerPos.y + (this.activeRide === 'sleigh' ? 1.5 : 2.0 + z * 0.4);
    this.camera.lookAt(this.playerPos.x, lookY, this.playerPos.z);
  }

  private getDeliveredCount(): number {
    return this.world.houses.filter((h) => h.delivered).length;
  }

  private getCountdownText(): string {
    const now = new Date();
    const target = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0);
    const diff = Math.max(0, target.getTime() - now.getTime());
    const totalSec = Math.floor(diff / 1000);
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${String(days).padStart(2, '0')} ${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  private pushToast(text: string, tone: ToastMessage['tone'] = 'info'): void {
    const now = performance.now();
    this.toasts.push({ id: this.toastSeq++, text, tone, expiresAt: now + 3800 });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  private emitHud(countdownText?: string): void {
    const minimapItems: MinimapEntity[] = [
      { x: 0, z: 0, kind: 'tree' },
      { x: CAROUSEL_POS.x, z: CAROUSEL_POS.z, kind: 'carousel' },
      { x: -58, z: -12, kind: 'ferris' },
      { x: 60, z: -14, kind: 'ferris' },
      { x: ICE_RINK.x, z: ICE_RINK.z, kind: 'rink' },
      { x: SKI_SLOPE.x, z: SKI_SLOPE.z, kind: 'ski' },
      { x: 56, z: -48, kind: 'fishing' },
    ];
    for (const h of this.world.houses) {
      minimapItems.push({ x: h.def.x, z: h.def.z, kind: h.delivered ? 'house-done' : 'house' });
    }
    for (const s of this.entities.snowmen) {
      minimapItems.push({ x: s.x, z: s.z, kind: s.stage >= 3 ? 'snowman-done' : 'snowman' });
    }
    for (const c of this.entities.collectibles) {
      if (!c.collected) minimapItems.push({ x: c.x, z: c.z, kind: 'collectible' });
    }

    const snap: HudSnapshot = {
      giftsDelivered: this.getDeliveredCount(),
      giftsTotal: HOUSES.length,
      money: this.money,
      sweets: this.sweets,
      toys: this.toys,
      veggies: this.veggies,
      houseDelivered: this.world.houses.map((h) => h.delivered),
      snowmenBuilt: this.entities.getSnowmenBuiltCount(),
      snowmenTotal: SNOWMEN.length,
      snowmanStages: this.entities.snowmen.map((s) => s.stage),
      elvesCount: this.entities.getElvesCount(),
      lampsLit: this.world.lamps.filter((l) => l.lit).length,
      lampsTotal: this.world.lamps.length,
      collectiblesFound: this.entities.getCollectiblesFoundCount(),
      collectiblesTotal: this.entities.collectibles.length,
      fishCaught: this.fishing.fishCaught,
      countdownText: countdownText ?? this.getCountdownText(),
      isNight: this.sky.isNight,
      isStorm: this.sky.isStorm,
      musicPlaying: this.audio.musicPlaying,
      cameraMode: this.cameraMode,
      cameraLabel: CAMERA_LABELS[this.cameraMode],
      graphicsPreset: this.graphicsPreset,
      wardrobe: this.wardrobe,
      cocoaBoostRemaining: this.cocoaBoostRemaining,
      onIce: this.world.isOnIceRink(this.playerPos.x, this.playerPos.z),
      onSkiSlope: this.world.isOnSkiSlope(this.playerPos.x, this.playerPos.z),
      isCrouching: this.isCrouching,
      isSitting: this.isSitting,
      activeRide: this.activeRide,
      fishingPhase: this.fishing.phase,
      snowballCharge: this.snowballCharge,
      giftWrap: {
        active: this.giftWrapActive,
        progress: this.giftWrapProgress,
        houseName: this.giftWrapHouseName,
      },
      prompt: this.currentPrompt,
      altOverlayVisible: this.altOverlayVisible,
      photoMode: this.photoMode,
      activeModal: this.activeModal,
      victory: this.victory,
      snowballsThrown: this.snowballs.thrownCount,
      snowballHits: this.snowballs.hitCount,
      fps: this.scheduler?.fps ?? 0,
      playerX: this.playerPos.x,
      playerZ: this.playerPos.z,
      playerYaw: this.playerYaw,
      minimapItems,
      toasts: this.toasts.map(({ id, text, tone }) => ({ id, text, tone })),
      achievementPopup: this.achievementPopup
        ? {
          id: this.achievementPopup.id,
          title: this.achievementPopup.title,
          desc: this.achievementPopup.desc,
          icon: this.achievementPopup.icon,
          shownAt: this.achievementPopup.shownAt,
        }
        : null,
      unlockedAchievements: this.achievements.getList(),
      elapsedSeconds: Math.floor(this.elapsedTotal),
    };

    this.events.emit('hud:update', snap);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.audio.unlock();

    if (e.code === 'AltLeft' || e.code === 'AltRight') {
      e.preventDefault();
      if (!e.repeat) {
        this.altOverlayVisible = true;
        this.emitHud();
      }
      return;
    }

    if (e.ctrlKey && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].includes(e.code)) {
      e.preventDefault();
    }

    if (e.code === 'Escape' || e.code === 'KeyH') {
      if (!e.repeat) {
        if (this.photoMode && e.code === 'Escape') {
          this.photoMode = false;
        } else {
          this.setModal(this.activeModal === 'pause' ? 'none' : 'pause');
        }
        this.emitHud();
      }
      return;
    }

    if (e.code === 'KeyP' && !e.repeat) {
      this.togglePhotoMode();
      return;
    }

    if (this.activeModal !== 'none') return;

    this.keys.add(e.code);

    if (e.code === 'Space') e.preventDefault();
    if (e.code === 'Space' && !e.repeat) {
      if (this.isGrounded && !this.isSitting && this.activeRide === 'none') {
        this.isGrounded = false;
        this.playerVel.y = this.isCrouching ? 7.2 : 9.6;
        this.audio.playJump();
      }
    } else if (e.code === 'KeyE' && !e.repeat) {
      this.handleInteractE();
    } else if (e.code === 'KeyG' && !e.repeat && this.activeRide === 'none') {
      if (this.sweets <= 0) {
        this.pushToast('Shirinlik yo‘q! Rastadan 5$ ga sotib oling 🍭', 'warn');
      } else if (this.entities.giveSweet(this.playerPos.x, this.playerPos.z)) {
        this.sweets--;
        this.audio.playCollect();
        this.pushToast('Rahmat, Qorbobo! Raqs tushib, ortingizdan yuradi 💃', 'success');
      } else {
        this.pushToast('Yaqinroq boring: elf yoki odam yonida G bosing', 'info');
      }
      this.emitHud();
    } else if (e.code === 'KeyF' && !e.repeat) {
      this.handleBuildSnowmanF();
    } else if (e.code === 'KeyQ' && !e.repeat && this.activeRide === 'none') {
      this.chargingSnowball = true;
      this.snowballCharge = 0;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'AltLeft' || e.code === 'AltRight') {
      e.preventDefault();
      this.altOverlayVisible = false;
      this.emitHud();
      return;
    }

    this.keys.delete(e.code);

    if (e.code === 'KeyQ' && this.chargingSnowball) {
      const charge = this.snowballCharge;
      this.chargingSnowball = false;
      this.snowballCharge = 0;
      const isFp = this.cameraMode === 'first-person' && this.activeRide === 'none';
      const throwYaw = isFp ? this.camYaw : this.playerYaw;
      const throwPitchY = isFp ? Math.max(-0.4, Math.min(0.85, -this.camPitch)) : 0.14;
      const origin = new THREE.Vector3(
        this.playerPos.x + Math.sin(throwYaw) * 0.65,
        this.playerPos.y + 1.55,
        this.playerPos.z + Math.cos(throwYaw) * 0.65,
      );
      const dir = new THREE.Vector3(Math.sin(throwYaw), throwPitchY, Math.cos(throwYaw));
      this.snowballs.spawn(origin, dir, charge, true);
      this.santa.triggerThrowAnim();
      this.audio.playThrow(charge);
    }
  };

  private isDialogOpen(): boolean {
    return this.activeModal !== 'none' || Boolean(document.querySelector('dialog[open]'));
  }

  private requestPointerLockSafe(): void {
    if (this.isDialogOpen()) return;
    if (document.pointerLockElement === this.renderer.domElement) return;
    try {
      const maybePromise = this.renderer.domElement.requestPointerLock?.() as unknown as
        | Promise<void>
        | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          this.pointerLocked = false;
        });
      }
    } catch {
      this.pointerLocked = false;
    }
  }

  private exitPointerLockSafe(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore browser exit errors
      }
    }
    this.pointerLocked = false;
  }

  private applyLookDelta(dx: number, dy: number, sensitivity: number): void {
    this.camYaw -= dx * sensitivity;
    this.camPitch = Math.max(-1.4, Math.min(1.4, this.camPitch + dy * sensitivity));
  }

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked) {
      this.draggingCam = false;
    }
  };

  private onPointerLockError = (): void => {
    this.pointerLocked = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.isDialogOpen()) return;
    // Scroll up (negative deltaY) zooms IN toward 1-shaxs; scroll down zooms OUT toward Uzoq
    this.camZoomTarget = Math.max(0, Math.min(1, this.camZoomTarget + e.deltaY * 0.00095));
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.isDialogOpen()) return;
    if (e.target !== this.renderer.domElement) return;

    this.draggingCam = true;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;

    if (this.cameraMode === 'first-person' && this.activeRide === 'none') {
      this.requestPointerLockSafe();
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.isDialogOpen()) return;

    if (this.pointerLocked) {
      this.applyLookDelta(e.movementX || 0, e.movementY || 0, 0.0024);
      return;
    }

    if (!this.draggingCam) return;
    const dx = e.clientX - this.lastMouseX;
    const dy = e.clientY - this.lastMouseY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    this.applyLookDelta(dx, dy, 0.0055);
  };

  private onPointerUp = (): void => {
    this.draggingCam = false;
  };

  private onResize = (): void => {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.altOverlayVisible = false;
    this.draggingCam = false;
    this.chargingSnowball = false;
    this.snowballCharge = 0;
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    this.exitPointerLockSafe();
  }
}
