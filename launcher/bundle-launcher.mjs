// Bundles the Electron launcher (main + preload + UI assets) into launcher/dist-bundle.
// Run via `npm run launcher:bundle`; the EXE step (electron-builder) consumes this folder.

import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const launcherDir = path.join(rootDir, 'launcher');
const outDir = path.join(launcherDir, 'dist-bundle');
const uiDir = path.join(launcherDir, 'electron-ui');

async function main() {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const repoDefine = JSON.stringify(rootDir.replace(/\\/g, '/'));

  await build({
    entryPoints: [path.join(launcherDir, 'electron', 'main.mjs')],
    outfile: path.join(outDir, 'main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    define: { 'process.env.SL_BUILD_REPO': repoDefine },
    logLevel: 'info',
  });

  await build({
    entryPoints: [path.join(launcherDir, 'electron', 'preload.mjs')],
    outfile: path.join(outDir, 'preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    logLevel: 'info',
  });

  // UI + assets (stadium photo, fonts) copied next to the bundle.
  const uiOut = path.join(outDir, 'ui');
  await rm(uiOut, { recursive: true, force: true });
  await mkdir(uiOut, { recursive: true });
  for (const file of ['index.html', 'styles.css', 'app.js']) {
    await cp(path.join(uiDir, file), path.join(uiOut, file));
  }
  const assetsOut = path.join(uiOut, 'assets');
  await mkdir(path.join(assetsOut, 'fonts'), { recursive: true });
  const stadiumSrc = path.join(rootDir, 'assets', 'super-league-stadium.jpg');
  if (existsSync(stadiumSrc)) {
    await cp(stadiumSrc, path.join(assetsOut, 'super-league-stadium.jpg'));
  }
  for (const font of ['Panchang-Variable.woff2', 'Satoshi-500.woff2', 'Satoshi-700.woff2']) {
    const fontSrc = path.join(rootDir, 'assets', 'fonts', font);
    if (existsSync(fontSrc)) await cp(fontSrc, path.join(assetsOut, 'fonts', font));
  }

  await writeFile(path.join(outDir, 'BUILD_INFO.json'), `${JSON.stringify({
    builtAt: new Date().toISOString(),
    repo: rootDir.replace(/\\/g, '/'),
  }, null, 2)}\n`, 'utf8');

  console.log('[launcher] bundle ready:', outDir);
}

main().catch((error) => {
  console.error('[launcher] bundle failed:', error);
  process.exit(1);
});