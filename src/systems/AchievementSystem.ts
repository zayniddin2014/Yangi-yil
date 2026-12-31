import { ACHIEVEMENTS } from '../core/constants';
import type { AchievementDef } from '../core/types';

export class AchievementSystem {
  public readonly unlocked = new Set<string>();
  private readonly onUnlock: (def: AchievementDef) => void;

  constructor(onUnlock: (def: AchievementDef) => void) {
    this.onUnlock = onUnlock;
  }

  public unlock(id: string): boolean {
    if (this.unlocked.has(id)) return false;
    const def = ACHIEVEMENTS[id];
    if (!def) return false;
    this.unlocked.add(id);
    this.onUnlock(def);
    return true;
  }

  public getList(): string[] {
    return Array.from(this.unlocked);
  }

  public reset(): void {
    this.unlocked.clear();
  }
}

