/**
 * True when the renderer runs in a browser against the local web server (client.ts sets
 * `platformKind: 'web'`). The Electron preload never sets it, so the desktop app always gets false.
 * Used to hide controls that only make sense in the desktop app (window menu, updates, graphics
 * mode, open at login). Their web handlers still answer `{ ok: false }` if called anyway.
 */
export function isWebHost(): boolean {
  return (window.cth as typeof window.cth & { platformKind?: string } | undefined)?.platformKind === 'web';
}
