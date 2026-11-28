/**
 * Context trigger sanitising — moved verbatim from src/main/index.ts so the desktop app and the web
 * server clamp the same way (`triggers:setContext`, src/main/ipc/data.ts). The renderer is not
 * trusted with the arming maths.
 */
import type { ContextRule, ContextTriggerConfig } from './triggers';
import { sanitizeSwitchClear } from './switchClear';

export const nextContextTrigger = (arg: unknown, current: ContextTriggerConfig): ContextTriggerConfig => {
  // `arg` is a screen's, or an office's stored value: anything but an object is no change.
  const p = (arg && typeof arg === 'object' && !Array.isArray(arg) ? arg : {}) as Partial<ContextTriggerConfig>;
  const half = (v: unknown): Partial<ContextRule> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? v as Partial<ContextRule> : undefined);
  return { compact: sanitizeContextRule(half(p.compact), current.compact), clear: sanitizeContextRule(half(p.clear), current.clear), switchClear: sanitizeSwitchClear(p.switchClear, current.switchClear) };
};

/** Clamp one half of the context trigger. The renderer is not trusted with the
 *  arming maths: a zero/negative/NaN `everyMs` would arm a runaway timer, and an
 *  out-of-range percentage would silently disable (or permanently trip) the
 *  pressure gate. */
export function sanitizeContextRule(patch: Partial<ContextRule> | undefined, current: ContextRule): ContextRule {
  const p = (patch ?? {}) as Partial<ContextRule>;
  const num = (v: unknown, fallback: number, min: number, max: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  // Force compact (19 Oct 2026): kept only while on, so a rule saved off reads as before.
  const force = typeof p.force === 'boolean' ? p.force : current.force === true;
  return {
    enabled: typeof p.enabled === 'boolean' ? p.enabled : current.enabled,
    everyMs: num(p.everyMs, current.everyMs, 60_000, 86_400_000),
    minContextPct: num(p.minContextPct, current.minContextPct, 0, 100),
    minContextPctLargeWindow: num(p.minContextPctLargeWindow, current.minContextPctLargeWindow, 0, 100),
    // Never cut here: a save past the cap is refused where the value is
    // stored (`contextMessageOverCap`), and a longer message already stored
    // is shown and kept whole, so a save of another field writes back the
    // words that were there.
    message: typeof p.message === 'string' ? p.message : current.message,
    ...(force ? { force: true } : {})
  };
}
