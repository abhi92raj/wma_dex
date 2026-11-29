import { useEffect } from 'react';
import { useSeason } from '@/design/season';
import { watchWindowHidden } from './season/windowHidden';
import './kraken.css';

/**
 * The Kraken decorations of the WINDOW (season 'kraken', 2026-11-29,
 * Muse (Meta AI)): two tentacles that rise from the harbour at the bottom
 * corners and sway, and bubbles that drift up now and then. The village
 * itself — Town Hall and the builders' houses — is data in
 * scene/office/krakenVillage.ts; this layer is only the watcher in the
 * water.
 *
 * Same contract as HalloweenLayer: mounted once, in its own root (main.tsx),
 * over both skins. It never takes a click (pointer-events: none on the whole
 * layer) and keeps to the bottom corners, so nothing a person reads or
 * clicks is covered. With prefers-reduced-motion nothing moves (kraken.css).
 * Season 'kraken' only; every other season renders nothing.
 */
export function KrakenLayer() {
  const season = useSeason();
  useEffect(() => {
    if (season !== 'kraken') return;
    return watchWindowHidden();
  }, [season]);
  if (season !== 'kraken') return null;
  return (
    <div className="cth-kr" aria-hidden="true">
      <Tentacle className="cth-kr-tentacle cth-kr-tentacle-left" />
      <Tentacle className="cth-kr-tentacle cth-kr-tentacle-right" />
      <div className="cth-kr-bubbles">
        <span className="cth-kr-bubble cth-kr-bubble-1" />
        <span className="cth-kr-bubble cth-kr-bubble-2" />
        <span className="cth-kr-bubble cth-kr-bubble-3" />
        <span className="cth-kr-bubble cth-kr-bubble-4" />
      </div>
    </div>
  );
}

/** One tentacle: a curled arm with suckers down its inner edge. Drawn flat
 *  in the season's teals (season.css `--cth-season-tentacle*`), so light and
 *  dark water both read. The sway lives in kraken.css (transform only). */
function Tentacle({ className }: { className?: string }) {
  return (
    <svg className={className} width="110" height="200" viewBox="0 0 110 200" fill="none" aria-hidden="true">
      <path
        d="M38 200 C30 150 34 120 52 96 C66 77 84 70 88 52 C91 39 82 30 72 33 C63 36 62 46 68 51"
        stroke="var(--cth-season-tentacle-sh, #084C54)"
        strokeWidth="21"
        strokeLinecap="round"
      />
      <path
        d="M38 200 C30 150 34 120 52 96 C66 77 84 70 88 52 C91 39 82 30 72 33 C63 36 62 46 68 51"
        stroke="var(--cth-season-tentacle, #0E7C86)"
        strokeWidth="15"
        strokeLinecap="round"
      />
      <g fill="var(--cth-season-foam, #EAF7F2)" opacity="0.85">
        <circle cx="40" cy="168" r="3.4" />
        <circle cx="44" cy="140" r="3" />
        <circle cx="54" cy="114" r="2.7" />
        <circle cx="68" cy="94" r="2.4" />
        <circle cx="80" cy="76" r="2.1" />
        <circle cx="86" cy="58" r="1.8" />
      </g>
    </svg>
  );
}
