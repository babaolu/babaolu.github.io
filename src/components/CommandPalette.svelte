<script lang="ts">
  import { flushSync, onMount } from 'svelte';
  import { filterSearchItems, type SearchIndexItem } from '../lib/search.js';

  interface Props {
    initialOpen?: boolean;
    initialQuery?: string;
    initialItems?: SearchIndexItem[] | null;
    onClose?: () => void;
  }

  let {
    initialOpen = true,
    initialQuery = '',
    initialItems = null,
    onClose,
  }: Props = $props();

  let open = $state(false);
  let query = $state('');
  let activeIndex = $state(0);
  let items = $state<SearchIndexItem[]>([]);
  let loading = $state(true);
  let loadError = $state(false);

  let dialogEl = $state<HTMLDivElement | null>(null);
  let inputEl = $state<HTMLInputElement | null>(null);
  let restoreFocusEl: HTMLElement | null = null;

  $effect(() => {
    open = initialOpen;
    if (initialQuery) query = initialQuery;
    if (initialItems) {
      items = initialItems;
      loading = false;
    }
  });

  let results = $derived(filterSearchItems(items, query));

  $effect(() => {
    if (activeIndex >= results.length) {
      activeIndex = 0;
    }
  });

  async function ensureIndexLoaded() {
    if (items.length > 0 || loadError) {
      loading = false;
      return;
    }
    try {
      const response = await fetch('/search-index.json');
      if (!response.ok) throw new Error('HTTP error');
      const data = (await response.json()) as SearchIndexItem[];
      items = data;
    } catch {
      loadError = true;
    } finally {
      loading = false;
    }
  }

  export function setLoadedItems(preloaded: SearchIndexItem[]) {
    items = preloaded;
    loading = false;
    loadError = false;
  }

  export function openPalette(triggerEl?: HTMLElement | null, seedQuery = '') {
    restoreFocusEl = triggerEl ?? (document.activeElement as HTMLElement | null);
    flushSync(() => {
      open = true;
      query = seedQuery;
      activeIndex = 0;
    });
    inputEl?.focus();
    void ensureIndexLoaded();
  }

  function closePalette() {
    open = false;
    restoreFocusEl?.focus();
    onClose?.();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!open) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closePalette();
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (results.length > 0) {
        activeIndex = (activeIndex + 1) % results.length;
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length > 0) {
        activeIndex = (activeIndex - 1 + results.length) % results.length;
      }
      return;
    }

    if (event.key === 'Enter' && results.length > 0) {
      const selected = results[activeIndex] ?? results[0];
      if (selected) {
        event.preventDefault();
        window.location.assign(selected.href);
        closePalette();
      }
      return;
    }

    if (event.key === 'Tab' && dialogEl) {
      const focusable = Array.from(
        dialogEl.querySelectorAll<HTMLElement>(
          'input, button, a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.hasAttribute('disabled'));

      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  onMount(() => {
    if (open) {
      inputEl?.focus();
    }
    void ensureIndexLoaded();
  });
</script>

{#if open}
  <div
    class="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-16 sm:pt-24"
    role="presentation"
    onclick={(event) => {
      if (event.target === event.currentTarget) closePalette();
    }}
  >
    <div
      bind:this={dialogEl}
      role="dialog"
      aria-modal="true"
      aria-label="Search site"
      tabindex="-1"
      onkeydown={handleKeydown}
      class="w-full max-w-xl overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
    >
      <div class="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3">
        <label for="cmd-palette-input" class="sr-only">Search projects, skills, experience, pages</label>
        <input
          bind:this={inputEl}
          id="cmd-palette-input"
          type="search"
          bind:value={query}
          placeholder="Search projects, skills, experience, or pages…"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls="cmd-palette-listbox"
          aria-activedescendant={results[activeIndex] ? `cmd-opt-${activeIndex}` : undefined}
          class="w-full bg-transparent text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none"
        />
        <button
          type="button"
          onclick={closePalette}
          class="rounded border border-[var(--border)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted)] hover:text-[var(--text)]"
        >
          Esc
        </button>
      </div>

      <div
        id="cmd-palette-listbox"
        role="listbox"
        aria-label="Search results"
        class="max-h-80 overflow-y-auto p-2"
      >
        {#if loading}
          <p class="px-3 py-6 text-center text-xs text-[var(--muted)]">Loading index…</p>
        {:else if loadError}
          <p class="px-3 py-6 text-center text-xs text-[var(--muted)]">Search index unavailable.</p>
        {:else if results.length === 0}
          <p class="px-3 py-6 text-center text-xs text-[var(--muted)]">
            No matching pages, projects, or skills.
          </p>
        {:else}
          {#each results as item, i (item.id)}
            <a
              id={`cmd-opt-${i}`}
              href={item.href}
              role="option"
              aria-selected={activeIndex === i ? 'true' : 'false'}
              onmouseenter={() => {
                activeIndex = i;
              }}
              onclick={() => closePalette()}
              class={`flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm no-underline transition-colors ${
                activeIndex === i
                  ? 'bg-[var(--accent-soft)] text-[var(--text)]'
                  : 'text-[var(--text)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <span class="min-w-0">
                <span class="block truncate font-medium">{item.title}</span>
                <span class="block truncate text-xs text-[var(--muted)]">{item.subtitle}</span>
              </span>
              <span class="shrink-0 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">
                {item.section}
              </span>
            </a>
          {/each}
        {/if}
      </div>

      <div class="flex items-center justify-between border-t border-[var(--border)] px-4 py-2 font-mono text-[11px] text-[var(--muted)]">
        <span>↑↓ navigate · ↵ open</span>
        <span>Cmd/Ctrl + K</span>
      </div>
    </div>
  </div>
{/if}
