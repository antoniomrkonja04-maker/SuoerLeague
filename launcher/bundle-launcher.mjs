// Bundles the Electron launcher (main + preload + UI assets) into launcher/dist-bundle.
// Run via `npm run launcher:bundle`; the EXE step (electron-builder) consumes this folder.

import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// ESM->CJS: import.meta.url vanishes in the bundle. Rewrite it to a banner
// variable that resolves via __filename (CJS) — keeps module-root math alive
// for every bundled module (career-server, sync scripts, tunnels, ...).
const slImportMetaUrlPlugin = {
  name: 'sl-import-meta-url',
  setup(build) {
    build.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, async (args) => {
      const contents = await readFile(args.path, 'utf8');
      if (!contents.includes('import.meta.url')) return null;
      return {
        contents: contents.replaceAll('import.meta.url', '__SL_MODULE_URL__'),
        loader: args.path.endsWith('.ts') || args.path.endsWith('.tsx') ? 'ts' : 'js',
      };
    });
  },
};

const slBanner = {
  js: "var __SL_MODULE_URL__ = (typeof __filename !== 'undefined' && __filename) ? require('node:url').pathToFileURL(__filename).href : undefined;",
};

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
    plugins: [slImportMetaUrlPlugin],
    banner: slBanner,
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

  const overlaySrc = path.join(launcherDir, 'ingame-overlay.ps1');
  if (existsSync(overlaySrc)) {
    await cp(overlaySrc, path.join(outDir, 'ingame-overlay.ps1'));
  }

  // UI + assets (stadium photo, fonts) copied next to the bundle.
  const uiOut = path.join(outDir, 'ui');
  await rm(uiOut, { recursive: true, force: true });
  await mkdir(uiOut, { recursive: true });
  for (const file of ['index.html', 'styles.css', 'app.js']) {
    await cp(path.join(uiDir, file), path.join(uiOut, file));
  }
  const assetsOut = path.join(uiOut, 'assets');
  await mkdir(path.join(assetsOut, 'fonts'), { recursive: true });
  for (const img of ['super-league-stadium.jpg', 'mode-snake-draft.jpg', 'mode-bidding-war.jpg']) {
    const imgSrc = path.join(rootDir, 'assets', img);
    if (existsSync(imgSrc)) await cp(imgSrc, path.join(assetsOut, img));
  }
  const bundledFonts = [
    'Panchang-Variable.woff2',
    'ClashDisplay-600.woff2',
    'ClashDisplay-700.woff2',
    'GeneralSans-400.woff2',
    'GeneralSans-500.woff2',
    'GeneralSans-600.woff2',
    'GeneralSans-700.woff2',
    'Satoshi-500.woff2',
    'Satoshi-700.woff2',
  ];
  for (const font of bundledFonts) {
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