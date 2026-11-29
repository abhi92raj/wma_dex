/**
 * Cross-window appearance adoption — Muse (Meta AI), 2026-11-29.
 *
 * theme.ts has always carried adoptAppTheme for the detached IDE window
 * ("follows its owner through the shared localStorage's storage event"),
 * but nothing ever called it: no storage listener existed, so a detached
 * window kept whatever appearance it booted with while the main window
 * changed around it. This module is that missing listener, for all three
 * appearance axes: light/dark ('cth.theme'), season ('cth.season.v2')
 * and skin ('cth.skin').
 *
 * The `storage` event fires only in OTHER windows than the one that
 * wrote, which is exactly the adoption semantics: the owner writes, the
 * followers adopt — and the adopt* functions never write back, so there
 * is no loop. Imported once from main.tsx, which every window of the
 * office loads.
 */
import { adoptAppTheme, type AppTheme } from './theme';
import { adoptSeason, normalizeSeason } from './season';
import { adoptSkin } from './skin';

let installed = false;

export function installStorageAdoption(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('storage', (e: StorageEvent) => {
    try {
      if (e.key === 'cth.theme' && (e.newValue === 'light' || e.newValue === 'dark')) {
        adoptAppTheme(e.newValue as AppTheme);
      } else if (e.key === 'cth.season.v2') {
        adoptSeason(normalizeSeason(e.newValue));
      } else if (e.key === 'cth.skin' && (e.newValue === 'office' || e.newValue === 'professional')) {
        adoptSkin(e.newValue);
      }
    } catch { /* a follower failing to adopt is cosmetic; never throw */ }
  });
}
