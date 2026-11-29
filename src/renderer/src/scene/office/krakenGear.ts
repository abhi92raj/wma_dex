// Kraken Village gear: what every character wears while the kraken season
// is on — the village counterpart of costumes.ts, in its exact pattern
// (recipe tweak + overlay painted after the head, same pixel budget: hats
// in rows 0..5, never the eyes; bodies only over opaque clothing pixels).
//
// The gear follows the village (scene/office/krakenVillage.ts): the
// orchestrator is the harbourmaster of the Town Hall, and every builder
// wears the gear of the house their skill belongs to — a hard hat at the
// cottages, an apron at the Forge, a lantern at the Lantern Studio.
// portraitArt.ts calls both halves only while the season is 'kraken', so
// with the season off the cast draws exactly the pinned pixels.
// Added 2026-11-29 by Muse (Meta AI).

import type { AvatarRecipe, RGB } from '@shared/avatars';
import { recipeKey } from '@shared/avatars';
import type { CostumeCtx, Px } from './costumes';

export const GEAR = [
  'harbourmaster', 'master-builder', 'foreman', 'smith', 'lantern-maker', 'archivist',
  'ledger-keeper', 'lookout', 'roster-keeper', 'innkeeper', 'sailor', 'builder',
] as const;
export type Gear = typeof GEAR[number];

/** Who wears what in the village, picked for the person and their house. */
export const CAST_GEAR: Readonly<Record<string, Gear>> = {
  michael: 'harbourmaster',
  dwight: 'foreman',
  jim: 'sailor',
  pam: 'lantern-maker',
  kevin: 'builder',
  angela: 'archivist',
  oscar: 'ledger-keeper',
  stanley: 'lookout',
  phyllis: 'innkeeper',
  andy: 'roster-keeper',
  kelly: 'lantern-maker',
  ryan: 'builder',
  toby: 'archivist',
  creed: 'smith',
  meredith: 'smith',
};

/** Custom avatars and presets draw from the gear that reads on anyone. */
export const GEAR_POOL: readonly Gear[] = ['builder', 'sailor', 'smith', 'lantern-maker', 'archivist'];
export function gearForRecipe(r: AvatarRecipe): Gear {
  const k = recipeKey(r);
  let h = 2166136261;
  for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 16777619); }
  return GEAR_POOL[(h >>> 0) % GEAR_POOL.length];
}

const TEAL: RGB = [14, 124, 134];
const TEAL_D: RGB = [10, 90, 100];
const AMBER: RGB = [255, 198, 92];
const AMBER_SH: RGB = [214, 158, 44];
const RUST: RGB = [184, 108, 50];
const NAVY: RGB = [32, 48, 84];
const NAVY_D: RGB = [22, 34, 62];
const BONE: RGB = [240, 236, 222];
const INK: RGB = [34, 30, 42];
const CORAL: RGB = [217, 106, 98];
const GREEN: RGB = [92, 169, 122];
const GREEN_SH: RGB = [58, 122, 84];
const LILAC: RGB = [148, 130, 211];
const LEATHER: RGB = [122, 84, 50];
const LEATHER_D: RGB = [94, 62, 36];
const STEEL: RGB = [120, 144, 156];

/** The recipe a set of gear starts from: work clothes in village colours.
 *  Face, hair and skin stay the person's own, as with the costumes. */
export function gearRecipe(r: AvatarRecipe, g: Gear): AvatarRecipe {
  switch (g) {
    case 'harbourmaster': return { ...r, cloth: 'suit', c1: NAVY, c2: BONE, tie: AMBER, pants: NAVY_D };
    case 'master-builder': return { ...r, cloth: 'dressshirt', c1: STEEL, c2: undefined, tie: undefined, pants: INK };
    case 'foreman': return { ...r, cloth: 'dressshirt', c1: RUST, c2: undefined, tie: undefined, pants: INK };
    case 'smith': return { ...r, cloth: 'tee', c1: INK, c2: undefined, tie: undefined, pants: LEATHER_D };
    case 'lantern-maker': return { ...r, cloth: 'sweater', c1: TEAL, c2: undefined, tie: undefined, pants: TEAL_D };
    case 'archivist': return { ...r, cloth: 'turtleneck', c1: GREEN_SH, c2: undefined, tie: undefined, pants: INK };
    case 'ledger-keeper': return { ...r, cloth: 'dressshirt', c1: BONE, c2: undefined, tie: AMBER_SH, pants: NAVY_D };
    case 'lookout': return { ...r, cloth: 'tee', c1: BONE, c2: TEAL, tie: undefined, pants: NAVY };
    case 'roster-keeper': return { ...r, cloth: 'sweater', c1: LILAC, c2: undefined, tie: undefined, pants: INK };
    case 'innkeeper': return { ...r, cloth: 'blouse', c1: CORAL, c2: undefined, tie: undefined, pants: LEATHER_D };
    case 'sailor': return { ...r, cloth: 'tee', c1: BONE, c2: undefined, tie: undefined, pants: NAVY };
    case 'builder': return { ...r, cloth: 'tee', c1: AMBER, c2: undefined, tie: undefined, pants: TEAL_D };
  }
}

function row(p: Px, y: number, x0: number, x1: number, c: RGB): void { for (let x = x0; x <= x1; x++) p.set(x, y, c); }
function clearRows(p: Px, y0: number, y1: number): void {
  for (let y = y0; y <= y1; y++) for (let x = 0; x < p.w; x++) p.clear(x, y);
}
/** Paint only where clothing already is (opaque), so overlays hug the body. */
function over(p: Px, x: number, y: number, c: RGB): void { if (p.alpha(x, y) === 255) p.set(x, y, c); }

/** A hard hat: dome in rows 2..4, brim across row 5, brows stay clear. */
function hardHat(p: Px, dome: RGB, hi: RGB, brim: RGB): void {
  clearRows(p, 0, 4);
  row(p, 2, 6, 11, dome); p.set(8, 2, hi); p.set(9, 2, hi);
  row(p, 3, 5, 12, dome); p.set(5, 3, hi);
  row(p, 4, 4, 13, dome); p.set(4, 4, hi); p.set(13, 4, brim);
  row(p, 5, 2, 15, brim);
}

/** A flat peaked cap (harbourmaster, lookout, roster-keeper). */
function peakedCap(p: Px, top: RGB, band: RGB): void {
  clearRows(p, 0, 3);
  row(p, 3, 5, 12, top);
  row(p, 4, 4, 13, top);
  row(p, 5, 3, 14, band);
}

/** A work apron over the torso: a leather panel down the middle. */
function apron(p: Px, ctx: CostumeCtx, c: RGB, cd: RGB): void {
  const end = ctx.scene ? 24 : p.h - 1;
  for (let y = ctx.T + 1; y <= end; y++) {
    for (const x of [7, 8, 9, 10]) over(p, x, y, y % 3 === 0 ? cd : c);
  }
  for (const x of [7, 8, 9, 10]) over(p, x, ctx.T, cd);
}

/** A glowing lantern dot carried at the side of the torso. */
function lantern(p: Px, ctx: CostumeCtx): void {
  const y = ctx.T + 3;
  over(p, 13, y - 1, INK); over(p, 13, y, AMBER); over(p, 13, y + 1, AMBER_SH); over(p, 12, y, AMBER);
}

/** A sailor's neckerchief: a small triangle at the collar. */
function neckerchief(p: Px, ctx: CostumeCtx, c: RGB): void {
  for (const x of [7, 8, 9, 10]) over(p, x, ctx.T, c);
  for (const x of [8, 9]) over(p, x, ctx.T + 1, c);
  over(p, 8, ctx.T + 2, c);
}

/** An accountant's / archivist's visor: a shade band on row 5 only. */
function visor(p: Px, c: RGB): void {
  row(p, 5, 2, 15, c);
}

/** Paint a set of gear's overlay. Same contract as paintCostume: after the
 *  head group and the garment's collar, before the outline pass. */
export function paintGear(p: Px, g: Gear, ctx: CostumeCtx): void {
  switch (g) {
    case 'harbourmaster': peakedCap(p, NAVY, AMBER); break;
    case 'master-builder': hardHat(p, STEEL, BONE, TEAL_D); break;
    case 'foreman': hardHat(p, RUST, AMBER, AMBER_SH); break;
    case 'builder': hardHat(p, AMBER, BONE, AMBER_SH); break;
    case 'smith': row(p, 5, 3, 14, RUST); apron(p, ctx, LEATHER, LEATHER_D); break;
    case 'lantern-maker': peakedCap(p, TEAL, AMBER); lantern(p, ctx); break;
    case 'archivist': visor(p, GREEN_SH); break;
    case 'ledger-keeper': visor(p, INK); break;
    case 'lookout': peakedCap(p, BONE, NAVY); break;
    case 'roster-keeper': peakedCap(p, LILAC, BONE); break;
    case 'innkeeper': clearRows(p, 0, 2); row(p, 3, 4, 13, CORAL); row(p, 4, 4, 13, CORAL); row(p, 5, 3, 14, CORAL); apron(p, ctx, BONE, AMBER_SH); break;
    case 'sailor': peakedCap(p, BONE, NAVY); neckerchief(p, ctx, CORAL); break;
  }
}
