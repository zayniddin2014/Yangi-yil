import type {
  AchievementDef,
  BenchPlacement,
  CollectiblePlacement,
  FishingHolePlacement,
  GraphicsPresetConfig,
  GraphicsPresetId,
  HousePlacement,
  LampPlacement,
  SnowmanPlacement,
  WardrobeColorId,
} from './types';

export const WORLD_HALF = 140;

// Spawn directly on the entrance road facing the "Yangi yil bilan!" arch (north: -Z)
export const SPAWN_POS = { x: 0, z: 60, yaw: Math.PI };
export const ARCH_POS = { x: 0, z: 46 };
export const TREE_POS = { x: 0, z: 0, radius: 5.5 };
export const CLOCK_TOWER_POS = { x: 15, z: -22, halfW: 3.4, halfD: 3.4 };

export const ROAD_WIDTH = 10;
// Main cross roads and outer loop
export const RING_ROAD_RADIUS = 38;
export const OUTER_RING_RADIUS = 108;

export const CAROUSEL_POS = { x: -20, z: -17, radius: 6.2 };
export const FERRIS_1_POS = { x: -58, z: -12, rotY: Math.PI / 2, radius: 13.5 };
export const FERRIS_2_POS = { x: 60, z: -14, rotY: -Math.PI / 2, radius: 12.5 };

export const TRAIN_CENTER = { x: 0, z: 0 };
export const TRAIN_TRACK_RADIUS_X = 16.5;
export const TRAIN_TRACK_RADIUS_Z = 16.5;

export const MARKET_CENTER = { x: 20, z: 16 };
export const COCOA_STALL_POS = { x: 18, z: 15 };
export const CAMPFIRE_POS = { x: -19.5, z: 17.5 };

export const ICE_RINK = { x: -24, z: -56, halfW: 11.5, halfD: 8.5 };
export const FISHING_HOLES: FishingHolePlacement[] = [
  { id: 'hole-1', x: 52, z: -42, radius: 2.1 },
  { id: 'hole-2', x: 62, z: -48, radius: 2.0 },
  { id: 'hole-3', x: 55, z: -55, radius: 1.9 },
];

export const SKI_SLOPE = {
  x: -54,
  z: -56,
  width: 18,
  length: 42,
  topHeight: 15,
};

export const SLEIGH_DOCK = { x: 10.5, z: 48.5 };

export const WARDROBE_COLORS: Record<
  WardrobeColorId,
  { name: string; hex: number; css: string }
> = {
  red: { name: 'Qizil', hex: 0xc92a2a, css: '#e03131' },
  blue: { name: 'Ko‘k', hex: 0x1971c2, css: '#228be6' },
  green: { name: 'Yashil', hex: 0x2b8a3e, css: '#37b24d' },
  gold: { name: 'Oltin', hex: 0xd99b1e, css: '#f5b727' },
};

export const GRAPHICS_PRESETS: Record<GraphicsPresetId, GraphicsPresetConfig> = {
  high: {
    id: 'high',
    label: 'Yuqori',
    desc: 'To‘liq soyalar, boy qor, barcha chiroqlar',
    pixelRatioCap: 2,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    snowCount: 2800,
    trailBudget: 260,
    extraLights: true,
    fogScale: 1,
    treeCount: 110,
  },
  medium: {
    id: 'medium',
    label: 'O‘rta',
    desc: 'Muvozanatli 60fps rejim',
    pixelRatioCap: 1.5,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    snowCount: 1400,
    trailBudget: 150,
    extraLights: true,
    fogScale: 1.08,
    treeCount: 75,
  },
  low: {
    id: 'low',
    label: 'Past',
    desc: 'Maksimal unumdorlik',
    pixelRatioCap: 1,
    shadowMapSize: 512,
    shadowsEnabled: false,
    snowCount: 650,
    trailBudget: 70,
    extraLights: false,
    fogScale: 1.2,
    treeCount: 45,
  },
};

function makeHouse(
  id: string,
  name: string,
  x: number,
  z: number,
  rotY: number,
  wallColor: number,
  roofColor: number,
  width = 7.4,
  depth = 6.2,
): HousePlacement {
  const doorOffsetX = 0;
  const doorOffsetZ = depth / 2 + 1.3;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return {
    id,
    name,
    x,
    z,
    rotY,
    wallColor,
    roofColor,
    width,
    depth,
    doorOffsetX,
    doorOffsetZ,
    doorWorldX: x + doorOffsetX * cos + doorOffsetZ * sin,
    doorWorldZ: z - doorOffsetX * sin + doorOffsetZ * cos,
  };
}

// Target houses: 7 in the centre, 8 along the outer ring
export const HOUSES: HousePlacement[] = [
  makeHouse('house-1', '1-uy: Qorbo‘ron', 18, 52, -Math.PI / 2, 0xe8d5c4, 0x9b2226),
  makeHouse('house-2', '2-uy: Archazor', -18, 52, Math.PI / 2, 0xd8e2dc, 0x2d6a4f),
  makeHouse('house-3', '3-uy: Yulduzcha', -48, 28, Math.PI / 2, 0xf2e9e4, 0x1d3557),
  makeHouse('house-4', '4-uy: Qishki Ertak', -48, 10, Math.PI / 2, 0xf4e4c1, 0xae2012),
  makeHouse('house-5', '5-uy: Muz saroyi', 48, 28, -Math.PI / 2, 0xdbe7e4, 0x3a5a40),
  makeHouse('house-6', '6-uy: Shamchiroq', 48, 10, -Math.PI / 2, 0xefd9ce, 0x7f1d1d),
  makeHouse('house-7', '7-uy: Yangi Umid', 22, -52, 0, 0xe5e0ff, 0x2b2d42, 8.0, 6.4),
  makeHouse('house-8', '8-uy: Qorparcha', 114, 41, -Math.PI / 2, 0xf1faee, 0x9b2226),
  makeHouse('house-9', '9-uy: Bayram', 69, 99, Math.PI, 0xffe5d9, 0x2d6a4f),
  makeHouse('house-10', '10-uy: Sovg‘a', -69, 99, Math.PI, 0xe2ece9, 0x1d3557),
  makeHouse('house-11', '11-uy: Mandarin', -114, 41, Math.PI / 2, 0xfff1e6, 0xae2012),
  makeHouse('house-12', '12-uy: Qo‘ng‘iroq', -114, -41, Math.PI / 2, 0xf1faee, 0x9b2226),
  makeHouse('house-13', '13-uy: Nur', -69, -99, 0, 0xffe5d9, 0x2d6a4f),
  makeHouse('house-14', '14-uy: Sehr', 69, -99, 0, 0xe2ece9, 0x1d3557),
  makeHouse('house-15', '15-uy: Baxt', 114, -41, -Math.PI / 2, 0xfff1e6, 0xae2012),
];

export const SNOWMEN: SnowmanPlacement[] = [
  { id: 'snowman-1', x: -10, z: 28 },
  { id: 'snowman-2', x: 13, z: 27 },
  { id: 'snowman-3', x: -11.5, z: -4 },
];

export const UNLIT_LAMPS: LampPlacement[] = [
  { id: 'lamp-1', x: -10, z: 48 },
  { id: 'lamp-2', x: 9.5, z: 22 },
  { id: 'lamp-3', x: -24, z: 12 },
  { id: 'lamp-4', x: 24, z: -12 },
  { id: 'lamp-5', x: 8, z: -26 },
];

export const BENCHES: BenchPlacement[] = [
  { id: 'bench-1', x: -19.5, z: 14.0, rotY: 0 },
  { id: 'bench-2', x: -23.0, z: 17.5, rotY: Math.PI / 2 },
  { id: 'bench-3', x: -16.0, z: 17.5, rotY: -Math.PI / 2 },
  { id: 'bench-4', x: 7.5, z: 7.5, rotY: -Math.PI * 0.75 },
  { id: 'bench-5', x: -7.5, z: -7.5, rotY: Math.PI * 0.25 },
];

export const COLLECTIBLES: CollectiblePlacement[] = [
  { id: 'col-1', x: 4, z: 50, y: 1.0, kind: 'star' },
  { id: 'col-2', x: -10, z: 18, y: 1.0, kind: 'gift' },
  { id: 'col-3', x: 12, z: 19, y: 1.0, kind: 'star' },
  { id: 'col-4', x: -34, z: -24, y: 1.0, kind: 'gift' },
  { id: 'col-5', x: 32, z: -14, y: 1.0, kind: 'star' },
  { id: 'col-6', x: 56, z: -36, y: 1.0, kind: 'gift' },
  { id: 'col-7', x: -54, z: -38, y: 1.4, kind: 'star' },
  { id: 'col-8', x: 0, z: -22, y: 1.0, kind: 'gift' },
  { id: 'col-9', x: 40, z: 42, y: 1.0, kind: 'star' },
  { id: 'col-10', x: -40, z: 42, y: 1.0, kind: 'gift' },
];

export const ACHIEVEMENTS: Record<string, AchievementDef> = {
  first_gift: {
    id: 'first_gift',
    title: 'Birinchi sovg‘a',
    desc: 'Birinchi xonadonga bayram sovg‘asini yetkazdingiz!',
    icon: '🎁',
  },
  all_gifts: {
    id: 'all_gifts',
    title: 'Qorbobo Chempioni',
    desc: 'Barcha 15 ta uyga sovg‘alar yetkazildi!',
    icon: '🎅',
  },
  snow_master: {
    id: 'snow_master',
    title: 'Qor ustasi',
    desc: 'Barcha 3 ta qor odamni to‘liq bezatdingiz!',
    icon: '⛄',
  },
  lamp_lighter: {
    id: 'lamp_lighter',
    title: 'Chiroqchi',
    desc: 'Barcha 5 ta katta fonarni yoqdingiz!',
    icon: '🏮',
  },
  sharp_throw: {
    id: 'sharp_throw',
    title: 'Snayper',
    desc: 'Qor to‘pi bilan nishonni urdingiz!',
    icon: '❄️',
  },
  fisher: {
    id: 'fisher',
    title: 'Muz baliqchisi',
    desc: 'Muz teshigidan birinchi baliqni tutdingiz!',
    icon: '🐟',
  },
  sky_rider: {
    id: 'sky_rider',
    title: 'Samoviy sayohat',
    desc: 'Bugu chanasida shahar uzra uchdingiz!',
    icon: '🦌',
  },
  collector: {
    id: 'collector',
    title: 'Xazina topuvchi',
    desc: 'Barcha 10 ta yashirin sovg‘a va yulduzni topdingiz!',
    icon: '⭐',
  },
};

export const KEYBIND_LIST = [
  { key: 'W A S D', action: 'Santa harakati' },
  { key: 'Shift', action: 'Tez yugurish' },
  { key: 'Space', action: 'Sakrash' },
  { key: 'Ctrl', action: 'Cho‘kkalab yurish' },
  { key: 'E', action: 'O‘zaro ta’sir (sovg‘a / chiroq / attraksion / baliq / o‘rindiq)' },
  { key: 'F', action: 'Qor odam qurish / hayvon boqish' },
  { key: 'Q', action: 'Qor to‘pi (bosib turish = kattaroq)' },
  { key: 'G', action: 'Shirinlik berish (elf / odam)' },
  { key: 'Alt', action: 'Tugmalar qo‘llanmasi' },
  { key: '🚗 E', action: 'Chana orqasidagi mashinaga o‘tirish / tushish' },
  { key: '🚗 WASD', action: 'Mashinani haydash (Space: tormoz)' },
  { key: 'P', action: 'Foto rejimi (HUD yashirish)' },
  { key: 'Esc / H', action: 'Pauza va yordam' },
  { key: 'G‘ildirak', action: 'Kamerani yaqinlashtirish / uzoqlashtirish' },
  { key: 'Sichqoncha', action: 'Kamera burchagi (bosib burish)' },
];

export const NPC_TOASTS = [
  'Elflar sizga qor otti!',
  'Ajoyib qor jangi! Xaxaxa!',
  'Ehtiyot bo‘ling, Qorbobo!',
  'Yangi yil muborak, qor to‘pi!',
];

