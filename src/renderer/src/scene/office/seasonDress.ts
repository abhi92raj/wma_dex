// Winter and Spring dress for the cast — the two newer seasons' counterpart
// of costumes.ts (Halloween) and krakenGear.ts (Kraken), in the same
// pattern: a recipe tweak plus an overlay painted after the head, inside
// the same pixel budget (hats in rows 0..5, never the eyes; scarves at the
// neck rows the vampire's collar already uses; bodies only over opaque
// clothing). portraitArt.ts calls these only while the season is 'winter'
// or 'spring', read from the page, so with the season off the cast draws
// exactly the pinned pixels. Added 2026-11-29 by Muse (Meta AI).

import type { AvatarRecipe, RGB } from '@shared/avatars';
import { recipeKey } from '@shared/avatars';
import type { CostumeCtx, Px } from './costumes';

export type SeasonDressSeason = 'winter' | 'spring';

export const WINTER_DRESS = ['boss-coat', 'trapper', 'beanie', 'beret', 'puffer', 'earmuffs', 'coat'] as const;
export type WinterDress = typeof WINTER_DRESS[number];
export const SPRING_DRESS = ['cap', 'flower', 'cardigan', 'sunhat'] as const;
export type SpringDress = typeof SPRING_DRESS[number];
export type Dress = WinterDress | SpringDress;

export const CAST_WINTER: Readonly<Record<string, WinterDress>> = {
  michael: 'boss-coat', dwight: 'trapper', jim: 'beanie', pam: 'beret', kevin: 'puffer',
  angela: 'earmuffs', oscar: 'coat', stanley: 'beanie', phyllis: 'beret', andy: 'trapper',
  kelly: 'earmuffs', ryan: 'beanie', toby: 'earmuffs', creed: 'trapper', meredith: 'puffer',
};
export const CAST_SPRING: Readonly<Record<string, SpringDress>> = {
  michael: 'cap', dwight: 'cap', jim: 'cap', pam: 'flower', kevin: 'sunhat',
  angela: 'cardigan', oscar: 'cardigan', stanley: 'sunhat', phyllis: 'flower', andy: 'cap',
  kelly: 'flower', ryan: 'cap', toby: 'cardigan', creed: 'sunhat', meredith: 'flower',
};

const WINTER_POOL: readonly WinterDress[] = ['beanie', 'earmuffs', 'coat', 'trapper'];
const SPRING_POOL: readonly SpringDress[] = ['cap', 'flower', 'cardigan', 'sunhat'];

function hashPick<T>(r: AvatarRecipe, pool: readonly T[]): T {
  const k = recipeKey(r);
  let h = 2166136261;
  for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); }
  return pool[(h >>> 0) % pool.length];
}
export function winterDressForRecipe(r: AvatarRecipe): WinterDress { return hashPick(r, WINTER_POOL); }
export function springDressForRecipe(r: AvatarRecipe): SpringDress { return hashPick(r, SPRING_POOL); }

const RED: RGB = [178, 44, 44];
const RED_D: RGB = [140, 32, 32];
const WOOL: RGB = [64, 84, 110];
const WOOL_HI: RGB = [96, 118, 148];
const CREAM: RGB = [238, 232, 218];
const FUR: RGB = [122, 94, 62];
const FUR_D: RGB = [94, 70, 44];
const PINK: RGB = [232, 130, 170];
const PINK_D: RGB = [198, 96, 138];
const LEAF: RGB = [76, 154, 63];
const LEAF_D: RGB = [47, 107, 38];
const SKY: RGB = [110, 175, 220];
const STRAW: RGB = [232, 200, 110];
const INK: RGB = [34, 30, 42];

/** The recipe a dress starts from: heavier clothes for winter, lighter for
 *  spring. Face, hair and skin stay the person's own. */
export function dressRecipe(r: AvatarRecipe, season: SeasonDressSeason, d: Dress): AvatarRecipe {
  if (season === 'winter') {
    switch (d as WinterDress) {
      case 'boss-coat': return { ...r, cloth: 'suit', c1: INK, c2: CREAM, tie: RED, pants: INK };
      case 'trapper': return { ...r, cloth: 'sweater', c1: FUR_D, c2: undefined, tie: undefined, pants: INK };
      case 'beanie': return { ...r, cloth: 'sweater', c1: WOOL, c2: undefined, tie: undefined, pants: INK };
      case 'beret': return { ...r, cloth: 'blouse', c1: RED_D, c2: undefined, tie: undefined, pants: INK };
      case 'puffer': return { ...r, cloth: 'hoodie', c1: SKY, c2: WOOL_HI, tie: undefined, pants: WOOL };
      case 'earmuffs': return { ...r, cloth: 'turtleneck', c1: CREAM, c2: undefined, tie: undefined, pants: WOOL };
      case 'coat': return { ...r, cloth: 'suit', c1: WOOL, c2: CREAM, tie: WOOL_HI, pants: INK };
    }
  }
  switch (d as SpringDress) {
    case 'cap': return { ...r, cloth: 'tee', c1: CREAM, c2: undefined, tie: undefined, pants: LEAF_D };
    case 'flower': return { ...r, cloth: 'blouse', c1: PINK, c2: undefined, tie: undefined, pants: CREAM };
    case 'cardigan': return { ...r, cloth: 'sweater', c1: LEAF, c2: undefined, tie: undefined, pants: INK };
    case 'sunhat': return { ...r, cloth: 'tee', c1: STRAW, c2: undefined, tie: undefined, pants: WOOL };
  }
}

function row(p: Px, y: number, x0: number, x1: number, c: RGB): void { for (let x = x0; x <= x1; x++) p.set(x, y, c); }
function clearRows(p: Px, y0: number, y1: number): void {
  for (let y = y0; y <= y1; y++) for (let x = 0; x < p.w; x++) p.clear(x, y);
}
function over(p: Px, x: number, y: number, c: RGB): void { if (p.alpha(x, y) === 255) p.set(x, y, c); }

/** A scarf at the neck rows (17..18 on the bust's collar, drawn over the
 *  collar the same way the vampire's collar is), with a short tail over
 *  the first clothing rows. Scene figures get the band only. */
function scarf(p: Px, ctx: CostumeCtx, c: RGB, cd: RGB): void {
  const bandY = 17;
  for (const x of [5, 6, 7, 8, 9, 10, 11, 12]) { over(p, x, bandY, c); over(p, x, bandY + 1, cd); }
  if (!ctx.scene) {
    for (let y = ctx.T; y <= ctx.T + 3; y++) { over(p, 10, y, c); over(p, 11, y, cd); }
  }
}

function beanie(p: Px, ctx: CostumeCtx): void {
  clearRows(p, 0, 4);
  p.set(8, 1, CREAM); p.set(9, 1, CREAM);
  row(p, 2, 6, 11, WOOL); row(p, 3, 5, 12, WOOL); p.set(5, 3, WOOL_HI);
  row(p, 4, 4, 13, WOOL);
  row(p, 5, 3, 14, RED);
  scarf(p, ctx, RED, RED_D);
}
function trapper(p: Px, ctx: CostumeCtx): void {
  clearRows(p, 0, 4);
  row(p, 2, 6, 11, FUR); row(p, 3, 5, 12, FUR); row(p, 4, 4, 13, FUR_D); row(p, 5, 3, 14, FUR_D);
  // ear flaps hang beside the face (columns 2..3 and 14..15, never the skin)
  for (let y = 6; y <= 9; y++) { p.set(2, y, FUR); p.set(3, y, FUR_D); p.set(14, y, FUR_D); p.set(15, y, FUR); }
  scarf(p, ctx, FUR_D, INK);
}
function beret(p: Px, ctx: CostumeCtx): void {
  clearRows(p, 0, 3);
  row(p, 3, 3, 13, RED_D); row(p, 4, 4, 13, RED_D); p.set(9, 2, RED_D);
  scarf(p, ctx, CREAM, WOOL_HI);
}
function earmuffs(p: Px, ctx: CostumeCtx): void {
  row(p, 3, 4, 13, PINK_D);
  for (let y = 6; y <= 9; y++) { p.set(2, y, PINK); p.set(3, y, PINK_D); p.set(14, y, PINK_D); p.set(15, y, PINK); }
  scarf(p, ctx, PINK, PINK_D);
}
function cap(p: Px): void {
  clearRows(p, 0, 3);
  row(p, 3, 5, 12, LEAF); row(p, 4, 4, 13, LEAF);
  row(p, 5, 2, 15, LEAF_D);
}
function flower(p: Px): void {
  // a blossom tucked at the side of the hair (rows 4..6, columns 13..15 —
  // hair and air, never the face)
  p.set(14, 4, PINK); p.set(13, 5, PINK); p.set(14, 5, PINK_D); p.set(15, 5, PINK); p.set(14, 6, PINK);
  p.set(14, 5, STRAW);
}
function sunhat(p: Px): void {
  clearRows(p, 0, 3);
  row(p, 3, 6, 11, STRAW); row(p, 4, 5, 12, STRAW);
  row(p, 5, 1, 16, STRAW); p.set(5, 4, PINK); p.set(12, 4, PINK);
}
function cardigan(p: Px, ctx: CostumeCtx): void {
  // a button line down the clothing, over the garment only
  const end = ctx.scene ? 24 : p.h - 1;
  for (let y = ctx.T + 2; y <= end; y += 3) over(p, 8, y, CREAM);
}

/** Paint a winter or spring dress's overlay. Same contract as
 *  paintCostume/paintGear: after the head group, before the outline. */
export function paintDress(p: Px, season: SeasonDressSeason, d: Dress, ctx: CostumeCtx): void {
  if (season === 'winter') {
    switch (d as WinterDress) {
      case 'beanie': beanie(p, ctx); break;
      case 'trapper': trapper(p, ctx); break;
      case 'beret': beret(p, ctx); break;
      case 'earmuffs': earmuffs(p, ctx); break;
      case 'boss-coat': scarf(p, ctx, RED, RED_D); break;
      case 'puffer': scarf(p, ctx, WOOL_HI, WOOL); break;
      case 'coat': scarf(p, ctx, WOOL_HI, WOOL); break;
    }
    return;
  }
  switch (d as SpringDress) {
    case 'cap': cap(p); break;
    case 'flower': flower(p); break;
    case 'sunhat': sunhat(p); break;
    case 'cardigan': cardigan(p, ctx); break;
  }
}
