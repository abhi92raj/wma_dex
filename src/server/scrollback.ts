/**
 * Per-PTY scrollback ring buffer (default 256 KB per terminal).
 * Captures PTY output even when zero browser clients are connected so
 * refreshing or reconnecting a browser tab replays recent terminal output.
 */
export class ScrollbackBuffer {
  private buffers = new Map<string, { chunks: string[]; bytes: number; offset: number }>();
  private freeTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly maxBytes = 256 * 1024) {}

  append(id: string, data: string): void {
    if (!data) return;
    const existingTimer = this.freeTimers.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.freeTimers.delete(id);
    }

    let entry = this.buffers.get(id);
    if (!entry) {
      entry = { chunks: [], bytes: 0, offset: 0 };
      this.buffers.set(id, entry);
    }
    const len = Buffer.byteLength(data, 'utf8');
    entry.chunks.push(data);
    entry.bytes += len;
    entry.offset += len;

    while (entry.bytes > this.maxBytes && entry.chunks.length > 1) {
      const removed = entry.chunks.shift()!;
      entry.bytes -= Buffer.byteLength(removed, 'utf8');
    }
  }

  get(id: string): { data: string; offset: number } {
    const entry = this.buffers.get(id);
    if (!entry) return { data: '', offset: 0 };
    return { data: entry.chunks.join(''), offset: entry.offset };
  }

  scheduleFree(id: string, delayMs = 60_000): void {
    const existing = this.freeTimers.get(id);
    if (existing) clearTimeout(existing);
    const t = setTimeout(() => {
      this.buffers.delete(id);
      this.freeTimers.delete(id);
    }, delayMs);
    t.unref?.();
    this.freeTimers.set(id, t);
  }
}
