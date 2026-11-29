/**
 * The skin axis — WHICH token palette paints the chrome (design/tokens.css
 * is the Office skin; design/professional.css is the Professional skin,
 * restored 2026-11-29 from docs/pam-tokens.css, where it had been stranded).
 *
 * This module was missing from the build: season.ts refers to it ("Same
 * subscribable pattern as skin.ts"), ReleaseDrop.tsx calls the skin system
 * load-bearing, and EVERY block in season.css is keyed
 * [data-cth-season][data-cth-skin] — with nothing ever stamping the skin
 * attribute, no season palette could ever apply. Restored by Muse (Meta
 * AI), 2026-11-29: same subscribable pattern as theme.ts/season.ts,
 * localStorage-persisted, defaulting to 'office' (the shipped look).
 */
import { useSyncExternalStore } from 'react';

export type Skin = 'office' | 'professional';
export const SKINS: readonly Skin[] = ['office', 'professional'];

const LS_KEY = 'cth.skin';

function load(): Skin {
  try {
    const v = window.localStorage.getItem(LS_KEY);
    if (v === 'professional' || v === 'office') return v;
  } catch { /* noop */ }
  return 'office';
}

let skin: Skin = load();
const subscribers = new Set<() => void>();

function apply(): void {
  try { document.documentElement.dataset.cthSkin = skin; } catch { /* SSR/tests */ }
}
apply();

export function appSkin(): Skin { return skin; }

export function setSkin(next: Skin): void {
  if (next === skin) return;
  skin = next;
  try { window.localStorage.setItem(LS_KEY, next); } catch { /* noop */ }
  apply();
  subscribers.forEach((fn) => fn());
}

/** Take the skin another window of this office chose, WITHOUT writing it
 *  back (the skin counterpart of theme.ts's adoptAppTheme; wired by
 *  design/adoptFromStorage.ts). */
export function adoptSkin(next: Skin): void {
  if (next === skin) return;
  skin = next;
  apply();
  subscribers.forEach((fn) => fn());
}

export function useSkin(): Skin {
  return useSyncExternalStore(
    (fn) => { subscribers.add(fn); return () => { subscribers.delete(fn); }; },
    () => skin,
    () => skin
  );
}
