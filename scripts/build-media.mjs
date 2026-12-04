#!/usr/bin/env node
/**
 * Converts local source captures under media-src/<slug>/ using ffmpeg:
 *   - videos (.mp4, .mov, .webm, .mkv, .avi) -> <=720p H.264 MP4 (CRF 28, veryfast, no audio, faststart) + JPG poster
 *   - images (.png, .jpg, .jpeg, .webp) -> copied (or re-encoded if oversized) to public/media/<slug>/
 * Prints warnings for outputs > 4 MB and emits a ready-to-paste YAML media snippet.
 */

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_ROOT = path.join(ROOT, 'media-src');
const OUT_ROOT = path.join(ROOT, 'public', 'media');
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.avi']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const WARN_BYTES = 4 * 1024 * 1024;

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], {
    stdio: 'inherit',
  });
}

function checkSizeWarning(filePath) {
  const bytes = statSync(filePath).size;
  if (bytes > WARN_BYTES) {
    const mb = (bytes / (1024 * 1024)).toFixed(2);
    console.warn(`⚠️  ${path.relative(ROOT, filePath)} is ${mb} MB (> 4.00 MB target)`);
  }
}

function main() {
  if (!existsSync(SRC_ROOT)) {
    console.log('No media-src/ directory found. Create media-src/<slug>/ with video or image files and re-run.');
    process.exit(0);
  }

  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    console.error('❌ ffmpeg was not found on PATH.');
    process.exit(1);
  }

  const slugDirs = readdirSync(SRC_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
  if (slugDirs.length === 0) {
    console.log('media-src/ has no project subdirectories.');
    process.exit(0);
  }

  for (const dir of slugDirs) {
    const slug = dir.name;
    const inDir = path.join(SRC_ROOT, slug);
    const outDir = path.join(OUT_ROOT, slug);
    mkdirSync(outDir, { recursive: true });

    const files = readdirSync(inDir, { withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => f.name)
      .sort();

    const yamlItems = [];

    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      const stem = path.basename(file, path.extname(file));
      const inPath = path.join(inDir, file);

      if (VIDEO_EXTS.has(ext)) {
        const outVideo = `${stem}.mp4`;
        const outPoster = `${stem}-poster.jpg`;
        const outVideoPath = path.join(outDir, outVideo);
        const outPosterPath = path.join(outDir, outPoster);

        runFfmpeg([
          '-i',
          inPath,
          '-vf',
          "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2",
          '-c:v',
          'libx264',
          '-crf',
          '28',
          '-preset',
          'veryfast',
          '-an',
          '-movflags',
          '+faststart',
          '-pix_fmt',
          'yuv420p',
          outVideoPath,
        ]);

        runFfmpeg(['-i', outVideoPath, '-frames:v', '1', '-q:v', '3', outPosterPath]);

        checkSizeWarning(outVideoPath);
        checkSizeWarning(outPosterPath);

        yamlItems.push({
          type: 'video',
          src: outVideo,
          poster: outPoster,
          alt: `${slug} demonstration (${stem})`,
        });
      } else if (IMAGE_EXTS.has(ext)) {
        const outImgPath = path.join(outDir, file);
        copyFileSync(inPath, outImgPath);
        checkSizeWarning(outImgPath);

        yamlItems.push({
          type: 'image',
          src: file,
          alt: `${slug} screenshot (${stem})`,
        });
      }
    }

    if (yamlItems.length > 0) {
      console.log(`\n# Paste under slug: ${slug} in babaolu/portfolio/projects.yaml`);
      console.log('  media:');
      for (const item of yamlItems) {
        console.log(`  - type: ${item.type}`);
        console.log(`    src: ${item.src}`);
        if (item.poster) {
          console.log(`    poster: ${item.poster}`);
        }
        console.log(`    alt: ${item.alt}`);
      }
    }
  }
}

main();
