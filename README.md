# babaolu.github.io

Static Astro + TypeScript portfolio site built directly from [`babaolu/portfolio/profile.yaml`](https://github.com/babaolu/babaolu/blob/main/portfolio/profile.yaml) and [`babaolu/portfolio/projects.yaml`](https://github.com/babaolu/babaolu/blob/main/portfolio/projects.yaml).

## Development

```bash
npm install
PORTFOLIO_DATA_DIR=../babaolu/portfolio npm run dev
```

Checks & production build:

```bash
npm test
npm run check
npm run build
```

## Media Workflow (`npm run media`)

Raw recordings and screenshots live locally in `media-src/<slug>/` (git-ignored) and are compiled into `public/media/<slug>/`:

1. Drop raw `.mp4`/`.mov`/`.webm` clips or `.png`/`.jpg`/`.webp` screenshots into `media-src/<slug>/`.
2. Run:
   ```bash
   npm run media
   ```
   This converts videos with `ffmpeg` (`<=720p`, H.264 MP4, CRF `28`, `veryfast`, muted, `+faststart`) + extracts JPG posters, warns if any output exceeds `4 MB`, and prints the `media:` YAML block to paste into `babaolu/portfolio/projects.yaml`.
