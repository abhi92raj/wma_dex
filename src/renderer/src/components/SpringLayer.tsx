import { useEffect } from 'react';
import { useSeason } from '@/design/season';
import { watchWindowHidden } from './season/windowHidden';
import './spring.css';

/**
 * The Spring decorations of the WINDOW (season 'spring', 2026-11-29,
 * Muse (Meta AI)): blossom petals that drift down and sideways on a slow
 * breeze, and a soft green light at the top corners. Same contract as the
 * other season layers: own root (main.tsx), pointer-events none, z-index
 * 40, and still under prefers-reduced-motion (spring.css). Season 'spring'
 * only; every other season renders nothing.
 */
export function SpringLayer() {
  const season = useSeason();
  useEffect(() => {
    if (season !== 'spring') return;
    return watchWindowHidden();
  }, [season]);
  if (season !== 'spring') return null;
  const petals = Array.from({ length: 12 }, (_, i) => i + 1);
  return (
    <div className="cth-sp" aria-hidden="true">
      <div className="cth-sp-light cth-sp-light-left" />
      <div className="cth-sp-light cth-sp-light-right" />
      <div className="cth-sp-petals">
        {petals.map((n) => (
          <span key={n} className={`cth-sp-petal cth-sp-petal-${n}`} />
        ))}
      </div>
    </div>
  );
}
