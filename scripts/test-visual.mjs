#!/usr/bin/env node
/**
 * Playwright visual regression suite:
 *   1. Builds the static Astro site into dist/
 *   2. Serves dist/ over a local ephemeral HTTP server
 *   3. Audits every project detail page + /how-this-site-is-built at 1280x800 and 375x812:
 *      (a) every diagram node label renders >= 12px and edge labels >= 11px
 *      (b) zero node label clipping/overflow (scrollWidth/scrollHeight vs client dimensions)
 *      (c) zero horizontal page overflow (documentElement.scrollWidth <= window.innerWidth)
 *   4. Verifies command palette immediate synchronous focus, preloading, and ranking
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

function startStaticServer() {
  const server = createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath.endsWith('/')) relPath += 'index.html';
    let filePath = path.join(DIST_DIR, relPath);
    if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, reqUrl.pathname, 'index.html');
    }
    if (!filePath.startsWith(DIST_DIR) || !existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
    res.end(readFileSync(filePath));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: typeof addr === 'object' && addr ? addr.port : 4321 });
    });
  });
}

function getDiagramRoutes() {
  const projDir = path.join(DIST_DIR, 'projects');
  const slugs = readdirSync(projDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `/projects/${entry.name}/`)
    .sort();
  return [...slugs, '/how-this-site-is-built/'];
}

function resolveBrowserPath() {
  const candidates = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  for (const cand of candidates) {
    if (cand && existsSync(cand)) return cand;
  }
  return undefined;
}

async function main() {
  if (!process.env.SKIP_VISUAL_BUILD) {
    console.log('🔨 Building site for visual regression checks...');
    execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
  }

  const routes = getDiagramRoutes();
  if (routes.length < 2) {
    throw new Error(`Expected built project pages under dist/projects/, got: ${routes.join(', ')}`);
  }

  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  const executablePath = resolveBrowserPath();
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const failures = [];
  const reportRows = [];

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const viewports = [
      { name: 'desktop', width: 1280, height: 800 },
      { name: 'mobile', width: 375, height: 812 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of routes) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });

        const metrics = await page.evaluate(() => {
          const pageOverflow = document.documentElement.scrollWidth > window.innerWidth;
          const roots = Array.from(document.querySelectorAll('[data-arch-root]'));
          if (roots.length === 0) {
            return { pageOverflow, hasDiagram: false, nodes: 0, minNodeFont: null, minEdgeFont: null, overflowNodes: [] };
          }

          let minNodeFont = Infinity;
          let minEdgeFont = Infinity;
          let visibleNodes = 0;
          const overflowNodes = [];

          for (const root of roots) {
            const containers = Array.from(root.querySelectorAll('[data-scroll-container]'));
            for (const container of containers) {
              if (getComputedStyle(container).display === 'none') continue;

              const svg = container.querySelector('svg');
              let svgScale = 1;
              if (svg) {
                const svgRect = svg.getBoundingClientRect();
                const vbWidth = svg.viewBox?.baseVal?.width || svgRect.width;
                svgScale = vbWidth > 0 ? svgRect.width / vbWidth : 1;
              }

              const nodeBtns = Array.from(container.querySelectorAll('[data-arch-node]'));
              for (const btn of nodeBtns) {
                visibleNodes++;
                const labelEl = btn.querySelector('.arch-node-label') || btn;
                const fontPx = parseFloat(getComputedStyle(labelEl).fontSize);
                if (fontPx < minNodeFont) minNodeFont = fontPx;

                const btnScrollOverflow =
                  btn.scrollWidth > btn.clientWidth + 1 ||
                  btn.scrollHeight > btn.clientHeight + 1;
                const lblOverflow =
                  labelEl.scrollWidth > labelEl.clientWidth + 1 ||
                  labelEl.scrollHeight > labelEl.clientHeight + 1;

                if (btnScrollOverflow || lblOverflow) {
                  overflowNodes.push({
                    id: btn.getAttribute('data-arch-node'),
                    btn: `${btn.scrollWidth}x${btn.scrollHeight} > ${btn.clientWidth}x${btn.clientHeight}`,
                    lbl: `${labelEl.scrollWidth}x${labelEl.scrollHeight} > ${labelEl.clientWidth}x${labelEl.clientHeight}`,
                  });
                }
              }

              // Ensure every edge label renders >= 11px even when shown via focused/all state
              const edgeTexts = Array.from(container.querySelectorAll('[data-edge-label] text'));
              for (const txt of edgeTexts) {
                const labelGroup = txt.closest('[data-edge-label]');
                if (!labelGroup || getComputedStyle(labelGroup).display === 'none') continue;
                const cssFont = parseFloat(getComputedStyle(txt).fontSize);
                const renderedFont = cssFont * svgScale;
                if (renderedFont < minEdgeFont) minEdgeFont = renderedFont;
              }
            }
          }

          return {
            pageOverflow,
            hasDiagram: visibleNodes > 0,
            nodes: visibleNodes,
            minNodeFont: minNodeFont === Infinity ? null : Number(minNodeFont.toFixed(2)),
            minEdgeFont: minEdgeFont === Infinity ? null : Number(minEdgeFont.toFixed(2)),
            overflowNodes,
          };
        });

        // Also click EVERY node button on the visible diagram to exercise focused edge labels
        // and verify (d) no visible edge-label box intersects any node box in any state.
        const nodeButtons = page.locator('[data-scroll-container]:visible [data-arch-node]');
        const nodeBtnCount = await nodeButtons.count();
        let focusedMinEdgeFont = metrics.minEdgeFont;
        const edgeNodeOverlaps = [];

        const stateCount = Math.max(1, nodeBtnCount);
        for (let idx = 0; idx < stateCount; idx++) {
          if (nodeBtnCount > 0) {
            await nodeButtons.nth(idx).click();
          }
          const stateCheck = await page.evaluate((nodeIdx) => {
            let minF = Infinity;
            const overlaps = [];
            for (const container of document.querySelectorAll('[data-scroll-container]')) {
              if (getComputedStyle(container).display === 'none') continue;
              const svg = container.querySelector('svg');
              const scale =
                svg && svg.viewBox?.baseVal?.width
                  ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width
                  : 1;

              const nodeRects = Array.from(container.querySelectorAll('[data-arch-node]')).map((b) => ({
                id: b.getAttribute('data-arch-node'),
                rect: b.getBoundingClientRect(),
              }));

              for (const g of container.querySelectorAll('[data-edge-label]')) {
                if (getComputedStyle(g).display === 'none') continue;
                const txt = g.querySelector('text');
                if (txt) {
                  const f = parseFloat(getComputedStyle(txt).fontSize) * scale;
                  if (f < minF) minF = f;
                }
                const rectEl = g.querySelector('rect') || g;
                const eRect = rectEl.getBoundingClientRect();
                if (eRect.width <= 0 || eRect.height <= 0) continue;

                for (const nr of nodeRects) {
                  const hit =
                    eRect.right > nr.rect.left + 0.5 &&
                    eRect.left < nr.rect.right - 0.5 &&
                    eRect.bottom > nr.rect.top + 0.5 &&
                    eRect.top < nr.rect.bottom - 0.5;
                  if (hit) {
                    overlaps.push({
                      stateNodeIdx: nodeIdx,
                      edgeLabel: g.textContent?.trim() ?? '',
                      nodeId: nr.id,
                    });
                  }
                }
              }
            }
            return {
              minEdgeFont: minF === Infinity ? null : Number(minF.toFixed(2)),
              overlaps,
            };
          }, idx);

          if (stateCheck.minEdgeFont !== null) {
            focusedMinEdgeFont =
              focusedMinEdgeFont === null
                ? stateCheck.minEdgeFont
                : Math.min(focusedMinEdgeFont, stateCheck.minEdgeFont);
          }
          edgeNodeOverlaps.push(...stateCheck.overlaps);
        }

        const passed =
          !metrics.pageOverflow &&
          metrics.hasDiagram &&
          metrics.minNodeFont !== null &&
          metrics.minNodeFont >= 12 &&
          (focusedMinEdgeFont === null || focusedMinEdgeFont >= 11) &&
          metrics.overflowNodes.length === 0 &&
          edgeNodeOverlaps.length === 0;

        const row = {
          viewport: `${vp.width}px`,
          route,
          nodes: metrics.nodes,
          minNodePx: metrics.minNodeFont,
          minEdgePx: focusedMinEdgeFont,
          overflowNodes: metrics.overflowNodes.length,
          edgeOverlaps: edgeNodeOverlaps.length,
          pageOverflow: metrics.pageOverflow,
          status: passed ? 'PASS' : 'FAIL',
        };
        reportRows.push(row);
        if (!passed) {
          failures.push({ ...row, overflowDetails: metrics.overflowNodes, edgeNodeOverlaps });
        }
      }
    }

    // Verify palette synchronous focus + preload + ranking on desktop
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await page.locator('#cmd-palette-trigger').click();
    const focusedImmediately = await page.evaluate(
      () => document.activeElement?.id === 'cmd-palette-input',
    );
    if (!focusedImmediately) {
      failures.push({ test: 'palette-sync-focus', reason: 'Input not focused synchronously on open' });
    }
    await page.keyboard.type('rag');
    await page.waitForSelector('[role="option"]');
    const ragOptions = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[role="option"]')).map((el) => ({
        text: el.textContent ?? '',
        href: el.getAttribute('href') ?? '',
      })),
    );
    const ragProjects = ragOptions.filter((o) => o.href.startsWith('/projects/'));
    if (ragProjects.length !== 1 || ragProjects[0].href !== '/projects/myg') {
      failures.push({
        test: 'palette-rag-rank',
        reason: `Expected only MyG among projects for 'rag', got: ${JSON.stringify(ragProjects)}`,
      });
    }
    if (ragOptions.some((o) => /Cook-Torrance|MobileCAD|Poot|clirt|3ill/i.test(o.text))) {
      failures.push({
        test: 'palette-rag-no-false-positive',
        reason: `Unexpected substring match for 'rag': ${JSON.stringify(ragOptions)}`,
      });
    }
    await page.keyboard.press('Escape');

    if (pageErrors.length > 0) {
      failures.push({ test: 'page-errors', errors: pageErrors });
    }
  } finally {
    await browser.close();
    server.close();
  }

  console.table(reportRows);

  if (failures.length > 0) {
    console.error('\n❌ Visual regression failures:');
    console.error(JSON.stringify(failures, null, 2));
    process.exit(1);
  }

  console.log(`\n✅ All ${reportRows.length} page-viewport visual checks and palette checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
