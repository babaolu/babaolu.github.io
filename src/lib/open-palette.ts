import type { SearchIndexItem } from './search.js';

interface PaletteController {
  openPalette: (triggerEl?: HTMLElement | null, seedQuery?: string) => void;
  setLoadedItems: (preloaded: SearchIndexItem[]) => void;
}

let cachedItems: SearchIndexItem[] | null = null;
let indexPromise: Promise<SearchIndexItem[] | null> | null = null;
let bundlePromise: Promise<PaletteController> | null = null;
let controller: PaletteController | null = null;
let lastTrigger: HTMLElement | null = null;

export function preloadSearchIndex(): Promise<SearchIndexItem[] | null> {
  if (cachedItems) return Promise.resolve(cachedItems);
  if (!indexPromise) {
    indexPromise = fetch('/search-index.json')
      .then((resp) => (resp.ok ? (resp.json() as Promise<SearchIndexItem[]>) : null))
      .then((data) => {
        if (data) {
          cachedItems = data;
          controller?.setLoadedItems(data);
        }
        return data;
      })
      .catch(() => null);
  }
  return indexPromise;
}

export function preloadPalette(): void {
  void preloadSearchIndex();
  if (!bundlePromise && !controller) {
    bundlePromise = Promise.all([
      import('svelte'),
      import('../components/CommandPalette.svelte'),
    ]).then(([{ mount }, mod]) => {
      if (!controller) {
        const host = document.createElement('div');
        document.body.appendChild(host);
        controller = mount(mod.default, {
          target: host,
          props: {
            initialOpen: false,
            initialItems: cachedItems,
            onClose: () => {
              lastTrigger?.focus();
            },
          },
        }) as unknown as PaletteController;
      }
      return controller;
    });
  }
}

export function triggerCommandPalette(triggerEl?: HTMLElement | null): void {
  lastTrigger = triggerEl ?? (document.activeElement as HTMLElement | null);

  if (controller) {
    controller.openPalette(lastTrigger);
    return;
  }

  // Synchronous fallback dialog + input so typing starts in the same tick even before chunk resolves
  let fallback = document.getElementById('cmd-palette-fallback');
  let input = document.getElementById('cmd-palette-input') as HTMLInputElement | null;
  if (!fallback) {
    fallback = document.createElement('div');
    fallback.id = 'cmd-palette-fallback';
    fallback.className = 'fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-16 sm:pt-24';
    fallback.innerHTML = `
      <div role="dialog" aria-modal="true" aria-label="Search site" class="w-full max-w-xl overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
        <div class="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3">
          <input id="cmd-palette-input" type="search" placeholder="Search projects, skills, experience, or pages…" class="w-full bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none" />
          <button type="button" data-close-fallback class="rounded border border-[var(--border)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted)]">Esc</button>
        </div>
        <p class="px-3 py-6 text-center text-xs text-[var(--muted)]">Loading index…</p>
      </div>
    `;
    document.body.appendChild(fallback);
    input = fallback.querySelector('#cmd-palette-input');
  }

  let aborted = false;
  const closeFallback = () => {
    aborted = true;
    fallback?.remove();
    lastTrigger?.focus();
  };

  fallback.addEventListener('click', (ev) => {
    if (ev.target === fallback || (ev.target as HTMLElement | null)?.closest('[data-close-fallback]')) {
      closeFallback();
    }
  });
  fallback.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeFallback();
    }
  });

  input?.focus();
  preloadPalette();

  void Promise.all([bundlePromise, preloadSearchIndex()]).then(([ctrl, items]) => {
    const typed = (document.getElementById('cmd-palette-input') as HTMLInputElement | null)?.value ?? '';
    fallback?.remove();
    if (aborted || !ctrl) return;
    if (items) ctrl.setLoadedItems(items);
    ctrl.openPalette(lastTrigger, typed);
  });
}
