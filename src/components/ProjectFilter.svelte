<script lang="ts">
  import { onMount } from 'svelte';
  import {
    buildPrivateInquiryHref,
    formatDateRange,
    formatStatusLabel,
    type PortfolioProject as OrderedProject,
    type ProjectStatus,
  } from '../lib/format.js';

  interface Props {
    projects: OrderedProject[];
    contactEmail: string;
  }

  let { projects, contactEmail }: Props = $props();

  let selectedCategory = $state('all');
  let selectedStatus = $state('all');

  const categories = $derived(
    Array.from(new Set(projects.map((p) => p.category))).sort((a, b) => a.localeCompare(b)),
  );

  const statuses = $derived(
    Array.from(
      new Set(
        projects
          .map((p) => p.status)
          .filter((s): s is ProjectStatus => Boolean(s)),
      ),
    ),
  );

  const filteredProjects = $derived(
    projects.filter((project) => {
      const catOk = selectedCategory === 'all' || project.category === selectedCategory;
      const statusOk =
        selectedStatus === 'all' ||
        (selectedStatus === 'unspecified' ? !project.status : project.status === selectedStatus);
      return catOk && statusOk;
    }),
  );

  onMount(() => {
    const params = new URLSearchParams(window.location.search);
    const cat = params.get('category');
    const status = params.get('status');
    if (cat && (cat === 'all' || categories.includes(cat))) {
      selectedCategory = cat;
    }
    if (
      status &&
      (status === 'all' ||
        status === 'unspecified' ||
        statuses.includes(status as ProjectStatus))
    ) {
      selectedStatus = status;
    }
  });

  function syncUrl() {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (selectedCategory === 'all') url.searchParams.delete('category');
    else url.searchParams.set('category', selectedCategory);
    if (selectedStatus === 'all') url.searchParams.delete('status');
    else url.searchParams.set('status', selectedStatus);
    window.history.replaceState({}, '', url.toString());
  }

  function setCategory(value: string) {
    selectedCategory = value;
    syncUrl();
  }

  function setStatus(value: string) {
    selectedStatus = value;
    syncUrl();
  }

  function resetFilters() {
    selectedCategory = 'all';
    selectedStatus = 'all';
    syncUrl();
  }
</script>

<div class="space-y-8">
  <section
    aria-label="Project filters"
    class="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
  >
    <div class="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
      <div class="space-y-1.5 md:col-span-5">
        <label
          for="filter-category"
          class="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted)]"
        >
          Category
        </label>
        <select
          id="filter-category"
          value={selectedCategory}
          onchange={(e) => setCategory((e.currentTarget as HTMLSelectElement).value)}
          class="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
        >
          <option value="all">All categories ({projects.length})</option>
          {#each categories as category}
            <option value={category}>{category}</option>
          {/each}
        </select>
      </div>

      <div class="space-y-1.5 md:col-span-5">
        <span class="block font-mono text-[11px] uppercase tracking-wider text-[var(--muted)]">
          Status
        </span>
        <div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          <button
            type="button"
            onclick={() => setStatus('all')}
            aria-pressed={selectedStatus === 'all'}
            class={`cursor-pointer rounded-lg border px-3 py-1.5 font-mono text-xs transition-colors active:translate-y-px ${
              selectedStatus === 'all'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            All
          </button>
          {#each statuses as st}
            <button
              type="button"
              onclick={() => setStatus(st)}
              aria-pressed={selectedStatus === st}
              class={`cursor-pointer rounded-lg border px-3 py-1.5 font-mono text-xs transition-colors active:translate-y-px ${
                selectedStatus === st
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {formatStatusLabel(st)}
            </button>
          {/each}
        </div>
      </div>

      <div class="flex items-center justify-between gap-3 md:col-span-2 md:justify-end">
        <span class="font-mono text-xs tabular-nums text-[var(--muted)]">
          {filteredProjects.length} / {projects.length}
        </span>
        {#if selectedCategory !== 'all' || selectedStatus !== 'all'}
          <button
            type="button"
            onclick={resetFilters}
            class="cursor-pointer rounded-lg border border-[var(--border)] px-2.5 py-1.5 font-mono text-xs text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            Reset
          </button>
        {/if}
      </div>
    </div>
  </section>

  {#if filteredProjects.length === 0}
    <div class="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
      <p class="text-sm text-[var(--muted)]">No projects match those filters.</p>
      <button
        type="button"
        onclick={resetFilters}
        class="mt-3 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
      >
        Show all projects
      </button>
    </div>
  {:else}
    <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
      {#each filteredProjects as project (project.slug)}
        <article class="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--accent)]/60 sm:p-6">
          <div class="space-y-3">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="space-y-1">
                <p class="font-mono text-[11px] uppercase tracking-wider text-[var(--muted)]">
                  {project.category}{project.visibility === 'private' && formatDateRange(project.started, project.last_active, project.status) ? ` · ${formatDateRange(project.started, project.last_active, project.status)}` : ''}
                </p>
                <h2 class="text-lg font-semibold tracking-tight text-[var(--text)]">
                  <a
                    href={`/projects/${project.slug}`}
                    class="no-underline hover:text-[var(--accent)]"
                  >
                    {project.title}
                  </a>
                </h2>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                {#if project.status}
                  <span class={`status-badge status-${project.status}`}>
                    {formatStatusLabel(project.status)}
                  </span>
                {/if}
                {#if project.visibility === 'private'}
                  <span class="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--muted)]">
                    Private
                  </span>
                {/if}
              </div>
            </div>

            <p class="text-sm leading-relaxed text-[var(--muted)]">
              {project.summary}
            </p>
          </div>

          <div class="space-y-3 pt-1">
            <ul class="flex flex-wrap gap-1.5" aria-label="Stack">
              {#each project.stack.slice(0, 6) as tech}
                <li class="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]">
                  {tech}
                </li>
              {/each}
              {#if project.stack.length > 6}
                <li class="px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted)]">
                  +{project.stack.length - 6}
                </li>
              {/if}
            </ul>

            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-xs">
              {#if project.visibility === 'private'}
                <a
                  href={buildPrivateInquiryHref(contactEmail, project.title)}
                  class="font-mono tabular-nums text-[var(--muted)] no-underline transition-colors hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  Private repository — details on request
                </a>
              {:else}
                <span class="font-mono tabular-nums text-[var(--muted)]">
                  {formatDateRange(project.started, project.last_active, project.status) || 'Open-source'}
                </span>
              {/if}
              <a
                href={`/projects/${project.slug}`}
                class="font-medium text-[var(--accent)] no-underline hover:underline"
              >
                Details &rarr;
              </a>
            </div>
          </div>
        </article>
      {/each}
    </div>
  {/if}
</div>
