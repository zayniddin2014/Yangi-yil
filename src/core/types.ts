export type GraphicsPresetId = 'high' | 'medium' | 'low';

export type WardrobeColorId = 'red' | 'blue' | 'green' | 'gold';

export interface WardrobeState {
  hat: WardrobeColorId;
  scarf: WardrobeColorId;
  sack: WardrobeColorId;
}

export interface GraphicsPresetConfig {
  id: GraphicsPresetId;
  label: string;
  desc: string;
  pixelRatioCap: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  snowCount: number;
  trailBudget: number;
  extraLights: boolean;
  fogScale: number;
  treeCount: number;
}

export type CameraMode = 'first-person' | 'close' | 'far';

export type RideType = 'none' | 'carousel' | 'train' | 'sleigh' | 'ferris-1' | 'ferris-2' | 'car';

export type FishingPhase = 'idle' | 'casting' | 'waiting' | 'bite' | 'caught';

export type ModalId = 'none' | 'wardrobe' | 'graphics' | 'pause';

export type InteractKind =
  | 'house'
  | 'lamp'
  | 'snowman'
  | 'bench'
  | 'playercar'
  | 'fishing'
  | 'cocoa'
  | 'zoo'
  | 'carousel'
  | 'train'
  | 'sleigh'
  | 'ferris-1'
  | 'ferris-2';

export interface InteractPrompt {
  key: 'E' | 'F';
  label: string;
  kind: InteractKind;
  targetId: string;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'success' | 'gold';
}

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
}

export interface AchievementPopup extends AchievementDef {
  shownAt: number;
}

export interface GiftWrapState {
  active: boolean;
  progress: number; // 0..1
  houseName: string;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'house' | 'house-done' | 'snowman' | 'snowman-done' | 'tree' | 'ferris' | 'carousel' | 'rink' | 'ski' | 'fishing' | 'elf' | 'collectible';
}

export interface HudSnapshot {
  giftsDelivered: number;
  giftsTotal: number;
  money: number;
  sweets: number;
  toys: number;
  veggies: number;
  houseDelivered: boolean[];
  snowmenBuilt: number;
  snowmenTotal: number;
  snowmanStages: number[];
  elvesCount: number;
  lampsLit: number;
  lampsTotal: number;
  collectiblesFound: number;
  collectiblesTotal: number;
  fishCaught: number;
  countdownText: string;
  isNight: boolean;
  isStorm: boolean;
  musicPlaying: boolean;
  cameraMode: CameraMode;
  cameraLabel: string;
  graphicsPreset: GraphicsPresetId;
  wardrobe: WardrobeState;
  cocoaBoostRemaining: number;
  onIce: boolean;
  onSkiSlope: boolean;
  isCrouching: boolean;
  isSitting: boolean;
  activeRide: RideType;
  fishingPhase: FishingPhase;
  snowballCharge: number; // 0..1
  giftWrap: GiftWrapState;
  prompt: InteractPrompt | null;
  altOverlayVisible: boolean;
  photoMode: boolean;
  activeModal: ModalId;
  victory: boolean;
  snowballsThrown: number;
  snowballHits: number;
  fps: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  minimapItems: MinimapEntity[];
  toasts: ToastMessage[];
  achievementPopup: AchievementPopup | null;
  unlockedAchievements: string[];
  elapsedSeconds: number;
}

export interface BoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  blocksCamera?: boolean;
}

export interface CircleCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  blocksCamera?: boolean;
  isHazard?: boolean;
}

export interface HousePlacement {
  id: string;
  name: string;
  x: number;
  z: number;
  rotY: number;
  wallColor: number;
  roofColor: number;
  width: number;
  depth: number;
  doorOffsetX: number;
  doorOffsetZ: number;
  doorWorldX: number;
  doorWorldZ: number;
}

export interface SnowmanPlacement {
  id: string;
  x: number;
  z: number;
}

export interface LampPlacement {
  id: string;
  x: number;
  z: number;
}

export interface BenchPlacement {
  id: string;
  x: number;
  z: number;
  rotY: number;
}

export interface FishingHolePlacement {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface CollectiblePlacement {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'gift' | 'star';
}

export interface GameEvents {
  'hud:update': HudSnapshot;
  'toast': { text: string; tone?: ToastMessage['tone'] };
  'achievement': AchievementDef;
  'gift:delivered': { houseId: string; total: number };
  'snowman:updated': { id: string; stage: number; completed: number };
  'lamp:toggled': { id: string; lit: boolean; totalLit: number };
  'collectible:picked': { id: string; kind: 'gift' | 'star'; total: number };
  'snowball:hit': { targetType: 'npc' | 'elf' | 'car' | 'snowman' | 'player' | 'world'; message?: string };
  'fish:caught': { total: number; species: string };
  'hour:chime': { hour: number };
}

