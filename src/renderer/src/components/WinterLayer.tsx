import { useEffect } from 'react';
import { useSeason } from '@/design/season';
import { watchWindowHidden } from './season/windowHidden';
import './winter.css';

/**
 * The Winter decorations of the WINDOW (season 'winter', 2026-11-29,
 * Muse (Meta AI)): snow that falls gently over the app and a breath of
 * frost in the top corners. Same contract as HalloweenLayer/KrakenLayer:
 * mounted once in its own root (main.tsx), never takes a click
 * (pointer-events: none), keeps clear of the middle of the screen, and
 * stills completely under prefers-reduced-motion (winter.css). Season
 * 'winter' only; every other season renders nothing.
 */
export function WinterLayer() {
  const season = useSeason();
  useEffect(() => {
    if (season !== 'winter') return;
    return watchWindowHidden();
  }, [season]);
  if (season !== 'winter') return null;
  const flakes = Array.from({ length: 18 }, (_, i) => i + 1);
  return (
    <div className="cth-wn" aria-hidden="true">
      <div className="cth-wn-frost cth-wn-frost-left" />
      <div className="cth-wn-frost cth-wn-frost-right" />
      <div className="cth-wn-snow">
        {flakes.map((n) => (
          <span key={n} className={`cth-wn-flake cth-wn-flake-${n}`} />
        ))}
      </div>
    </div>
  );
}
