<script lang="ts">
  import { onMount } from 'svelte';

  interface WorkflowStatus {
    name: string;
    repo: string;
    conclusion: string | null;
    status: string;
    updatedAt: string | null;
    htmlUrl: string | null;
    unavailable: boolean;
  }

  const CACHE_KEY = 'portfolio_ci_telemetry_v1';
  const CACHE_TTL_MS = 5 * 60 * 1000;

  const INITIAL_ROWS: WorkflowStatus[] = [
    {
      name: 'AI Profile Update',
      repo: 'babaolu/babaolu',
      conclusion: null,
      status: 'loading',
      updatedAt: null,
      htmlUrl: 'https://github.com/babaolu/babaolu/actions/workflows/update-profile.yml',
      unavailable: false,
    },
    {
      name: 'Deploy Portfolio to GitHub Pages',
      repo: 'babaolu/babaolu.github.io',
      conclusion: null,
      status: 'loading',
      updatedAt: null,
      htmlUrl: 'https://github.com/babaolu/babaolu.github.io/actions/workflows/deploy.yml',
      unavailable: false,
    },
  ];

  let workflows = $state<WorkflowStatus[]>(INITIAL_ROWS);
  let refreshedLabel = $state<string | null>(null);

  function formatRelativeTime(iso: string | null): string {
    if (!iso) return 'unknown time';
    const diffMs = Date.now() - Date.parse(iso);
    if (!Number.isFinite(diffMs) || diffMs < 0) return 'just now';
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }

  async function fetchWorkflowLatest(
    url: string,
    name: string,
    repo: string,
    fallbackUrl: string,
  ): Promise<WorkflowStatus> {
    try {
      const resp = await fetch(url, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as {
        workflow_runs?: Array<{
          conclusion?: string | null;
          status?: string;
          updated_at?: string;
          html_url?: string;
        }>;
      };
      const run = data.workflow_runs?.[0];
      if (!run) {
        return {
          name,
          repo,
          conclusion: null,
          status: 'unavailable',
          updatedAt: null,
          htmlUrl: fallbackUrl,
          unavailable: true,
        };
      }
      return {
        name,
        repo,
        conclusion: run.conclusion ?? run.status ?? 'unknown',
        status: run.status ?? 'completed',
        updatedAt: run.updated_at ?? null,
        htmlUrl: run.html_url ?? fallbackUrl,
        unavailable: false,
      };
    } catch {
      return {
        name,
        repo,
        conclusion: null,
        status: 'unavailable',
        updatedAt: null,
        htmlUrl: fallbackUrl,
        unavailable: true,
      };
    }
  }

  function statusClass(wf: WorkflowStatus): string {
    if (wf.unavailable) return 'status-completed';
    if (wf.conclusion === 'success') return 'status-active';
    if (wf.status === 'in_progress' || wf.status === 'queued') return 'status-ongoing';
    return 'status-prototype';
  }

  onMount(async () => {
    try {
      const cachedRaw = window.sessionStorage.getItem(CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as { savedAt: number; data: WorkflowStatus[] };
        if (Date.now() - cached.savedAt < CACHE_TTL_MS && Array.isArray(cached.data)) {
          workflows = cached.data;
          refreshedLabel = 'Cached in session';
          return;
        }
      }
    } catch {
      // Ignore blocked or unavailable sessionStorage.
    }

    const latest = await Promise.all([
      fetchWorkflowLatest(
        'https://api.github.com/repos/babaolu/babaolu/actions/workflows/update-profile.yml/runs?per_page=1',
        'AI Profile Update',
        'babaolu/babaolu',
        'https://github.com/babaolu/babaolu/actions/workflows/update-profile.yml',
      ),
      fetchWorkflowLatest(
        'https://api.github.com/repos/babaolu/babaolu.github.io/actions/workflows/deploy.yml/runs?per_page=1',
        'Deploy Portfolio to GitHub Pages',
        'babaolu/babaolu.github.io',
        'https://github.com/babaolu/babaolu.github.io/actions/workflows/deploy.yml',
      ),
    ]);

    workflows = latest;
    refreshedLabel = 'Fetched from GitHub API';

    if (latest.some((entry) => !entry.unavailable)) {
      try {
        window.sessionStorage.setItem(
          CACHE_KEY,
          JSON.stringify({ savedAt: Date.now(), data: latest }),
        );
      } catch {
        // Ignore sessionStorage quota or privacy errors.
      }
    }
  });
</script>

<div class="space-y-3">
  <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
    {#each workflows as wf (wf.repo + wf.name)}
      <div class="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p class="font-mono text-[11px] uppercase tracking-wider text-[var(--muted)]">
              {wf.repo}
            </p>
            <h3 class="mt-1 text-base font-semibold text-[var(--text)]">{wf.name}</h3>
          </div>
          <span class={`status-badge ${statusClass(wf)}`}>
            {wf.unavailable
              ? 'status unavailable'
              : wf.conclusion ?? wf.status}
          </span>
        </div>

        <div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
          <span class="font-mono tabular-nums">
            {#if wf.status === 'loading'}
              Checking GitHub Actions…
            {:else if wf.unavailable}
              status unavailable
            {:else}
              Updated {formatRelativeTime(wf.updatedAt)}
            {/if}
          </span>
          {#if wf.htmlUrl}
            <a
              href={wf.htmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="inline-link font-mono text-xs"
            >
              View workflow &nearr;
            </a>
          {/if}
        </div>
      </div>
    {/each}
  </div>
  {#if refreshedLabel}
    <p class="font-mono text-[11px] text-[var(--muted)]">{refreshedLabel}</p>
  {/if}
</div>
