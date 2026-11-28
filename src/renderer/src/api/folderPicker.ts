/**
 * Browser replacement for Electron's native "choose folder" dialog (cth.chooseFolder).
 * Plain DOM (no React) so the bridge can use it before the app renders.
 *
 * Lists folders through the server's web-only `web:listFolders` RPC. Keyboard: type or paste a
 * path and press Enter to go there; Escape cancels. Returns the same shape as the desktop dialog.
 */
export type FolderListing =
  | { ok: true; path: string; parent: string | null; home: string; roots: string[]; folders: Array<{ name: string; path: string }> }
  | { ok: false; error: string };

export type ChooseFolderResult = { ok: true; path: string } | { ok: false; error: string };

const CSS = `
.mdfp-backdrop{position:fixed;inset:0;z-index:2147483000;background:rgba(20,18,16,.45);display:flex;align-items:center;justify-content:center;padding:16px;font-family:var(--cth-font-ui,system-ui,sans-serif)}
.mdfp{width:min(640px,100%);max-height:min(560px,100%);display:flex;flex-direction:column;background:var(--cth-cream-50,#fbf8f1);color:var(--cth-ink-900,#1d1b18);border:1px solid var(--cth-ink-300,#b9b2a6);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);overflow:hidden}
.mdfp h2{margin:0;padding:14px 16px 6px;font-size:15px;font-weight:600}
.mdfp .bar{display:flex;gap:6px;padding:6px 16px 10px;align-items:center;flex-wrap:wrap}
.mdfp input{flex:1;min-width:200px;padding:7px 9px;border:1px solid var(--cth-ink-300,#b9b2a6);border-radius:6px;background:#fff;color:inherit;font:inherit;font-size:13px}
.mdfp button{padding:6px 11px;border:1px solid var(--cth-ink-300,#b9b2a6);border-radius:6px;background:var(--cth-cream-100,#f4efe3);color:inherit;font:inherit;font-size:13px;cursor:pointer}
.mdfp button:hover{background:var(--cth-cream-200,#ebe3d0)}
.mdfp button.primary{background:var(--cth-lemon,#f4d35e);border-color:var(--cth-ink-500,#7b7468);font-weight:600}
.mdfp button:disabled{opacity:.5;cursor:default}
.mdfp ul{list-style:none;margin:0;padding:4px 8px;overflow:auto;flex:1;border-top:1px solid var(--cth-cream-200,#ebe3d0);border-bottom:1px solid var(--cth-cream-200,#ebe3d0)}
.mdfp li button{width:100%;text-align:left;border:0;background:transparent;padding:6px 8px;border-radius:5px}
.mdfp li button:hover,.mdfp li button:focus{background:var(--cth-cream-200,#ebe3d0);outline:none}
.mdfp .err{color:#9b1c1c;padding:0 16px 8px;font-size:12px;min-height:16px}
.mdfp .foot{display:flex;justify-content:space-between;gap:8px;padding:10px 16px;align-items:center}
.mdfp .cur{font-size:12px;color:var(--cth-ink-700,#4a453d);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`;

let styled = false;
function ensureStyle(): void {
  if (styled) return;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.appendChild(s);
  styled = true;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  if (text !== undefined) e.textContent = text;
  return e;
}

export function chooseFolderInBrowser(list: (path?: string) => Promise<FolderListing>, title = 'Choose a folder'): Promise<ChooseFolderResult> {
  ensureStyle();
  return new Promise((resolve) => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const backdrop = el('div', { className: 'mdfp-backdrop' });
    const box = el('div', { className: 'mdfp' });
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', title);
    const h = el('h2', {}, title);
    const bar = el('div', { className: 'bar' });
    const input = el('input', { type: 'text', spellcheck: false, placeholder: 'Type or paste a folder path, then Enter' });
    input.setAttribute('aria-label', 'Folder path');
    const up = el('button', { type: 'button', title: 'Parent folder' }, '↑ Up');
    const homeBtn = el('button', { type: 'button' }, 'Home');
    const roots = el('select') as HTMLSelectElement;
    roots.setAttribute('aria-label', 'Drive');
    roots.style.cssText = 'padding:6px;border-radius:6px;border:1px solid var(--cth-ink-300,#b9b2a6);font:inherit;font-size:13px';
    bar.append(input, up, homeBtn, roots);
    const err = el('div', { className: 'err' });
    err.setAttribute('role', 'alert');
    const ul = el('ul');
    ul.setAttribute('aria-label', 'Folders');
    const foot = el('div', { className: 'foot' });
    const cur = el('div', { className: 'cur' });
    const actions = el('div');
    actions.style.cssText = 'display:flex;gap:8px;flex-shrink:0';
    const cancel = el('button', { type: 'button' }, 'Cancel');
    const pick = el('button', { type: 'button', className: 'primary' }, 'Use this folder');
    actions.append(cancel, pick);
    foot.append(cur, actions);
    box.append(h, bar, err, ul, foot);
    backdrop.append(box);
    document.body.append(backdrop);

    let current: Extract<FolderListing, { ok: true }> | null = null;
    let busy = false;

    const finish = (r: ChooseFolderResult) => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      try { prevFocus?.focus(); } catch { /* noop */ }
      resolve(r);
    };

    const go = async (p?: string) => {
      if (busy) return;
      busy = true;
      err.textContent = '';
      try {
        const r = await list(p);
        if (!r.ok) { err.textContent = r.error; return; }
        current = r;
        input.value = r.path;
        cur.textContent = r.path;
        cur.title = r.path;
        up.disabled = !r.parent;
        if (!roots.options.length) {
          for (const root of r.roots) roots.append(el('option', { value: root }, root));
        }
        ul.replaceChildren(...r.folders.map((f) => {
          const li = el('li');
          const b = el('button', { type: 'button' }, `📁 ${f.name}`);
          b.addEventListener('click', () => void go(f.path));
          li.append(b);
          return li;
        }));
        if (!r.folders.length) ul.replaceChildren(el('li', {}, '(no subfolders)'));
      } catch (e) {
        err.textContent = e instanceof Error ? e.message : String(e);
      } finally {
        busy = false;
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); finish({ ok: false, error: 'cancelled' }); }
      if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); void go(input.value); }
    };
    document.addEventListener('keydown', onKey, true);
    up.addEventListener('click', () => { if (current?.parent) void go(current.parent); });
    homeBtn.addEventListener('click', () => void go(current?.home));
    roots.addEventListener('change', () => void go(roots.value));
    cancel.addEventListener('click', () => finish({ ok: false, error: 'cancelled' }));
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) finish({ ok: false, error: 'cancelled' }); });
    pick.addEventListener('click', () => {
      if (current) finish({ ok: true, path: current.path });
    });

    void go().then(() => input.focus());
  });
}
