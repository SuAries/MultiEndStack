#!/usr/bin/env node
/**
 * Switch UI library inside a published/self-contained app (no main-repo required when ui-packs present).
 * Usage: node scripts/set-ui.mjs --ui naive
 *        node scripts/set-ui.mjs --app /path/to/app --ui arco
 *
 * UI catalog: scripts/ui-registry.json (copied next to this file in published apps).
 */
import { cp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const registryPath = path.join(here, 'ui-registry.json');
const registry = JSON.parse(await readFile(registryPath, 'utf8'));
const UI_LIBRARIES = { vue: registry.vue, react: registry.react };
const REACT_DEFAULTS = registry.reactDefaults ?? {
  react: '19.3.1',
  'react-dom': '19.3.1',
  '@types/react': '19.3.0',
  '@types/react-dom': '19.3.0',
};

function parseArgs(argv) {
  const values = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (arg === '--ui') values.ui = argv[++i];
    else if (arg.startsWith('--ui=')) values.ui = arg.slice(5);
    else if (arg === '--app') values.app = argv[++i];
    else if (arg.startsWith('--app=')) values.app = arg.slice(6);
    else if (arg === '--help' || arg === '-h') values.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return values;
}

async function exists(file) {
  try { await stat(file); return true; } catch { return false; }
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.ui) {
  console.log('Usage: node scripts/set-ui.mjs --ui <library> [--app <project-root>]');
  process.exit(args.help ? 0 : 1);
}

const appRoot = path.resolve(args.app ?? process.cwd());
const presetPath = path.join(appRoot, 'multiendstack.preset.json');
if (!(await exists(presetPath))) throw new Error(`Missing multiendstack.preset.json in ${appRoot}`);
const preset = JSON.parse(await readFile(presetPath, 'utf8'));
const frontend = preset.frontend;
const table = UI_LIBRARIES[frontend];
if (!table?.[args.ui]) throw new Error(`UI ${args.ui} is not compatible with ${frontend}. Supported: ${Object.keys(table ?? {}).join(', ')}`);

const packName = table[args.ui].pack;
const localPack = path.join(appRoot, 'ui-packs', packName);
const mainRepoPack = path.join(here, '../shared/ui-adapters', packName);
const packSource = (await exists(localPack)) ? localPack : mainRepoPack;
if (!(await exists(packSource))) throw new Error(`UI pack not found: ${packName}`);

const uiDest = path.join(appRoot, 'frontend/src/ui');
await rm(uiDest, { recursive: true, force: true });
await cp(packSource, uiDest, { recursive: true, filter: (src) => path.basename(src) !== '.DS_Store' });

const pkgPath = path.join(appRoot, 'frontend/package.json');
const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
pkg.dependencies ??= {};
const removePackages = new Set();
for (const entry of Object.values(table)) {
  removePackages.add(entry.package);
  for (const extra of Object.keys(entry.extras ?? {})) removePackages.add(extra);
}
for (const name of removePackages) delete pkg.dependencies[name];
const next = table[args.ui];
pkg.dependencies[next.package] = next.version;
for (const [name, version] of Object.entries(next.extras ?? {})) pkg.dependencies[name] = version;

if (frontend === 'react' && args.ui === 'arco') {
  const pin = next.reactPin ?? {};
  pkg.dependencies.react = pin.react ?? '18.3.1';
  pkg.dependencies['react-dom'] = pin['react-dom'] ?? '18.3.1';
  pkg.devDependencies ??= {};
  pkg.devDependencies['@types/react'] = pin['@types/react'] ?? '18.3.31';
  pkg.devDependencies['@types/react-dom'] = pin['@types/react-dom'] ?? '18.3.7';
} else if (frontend === 'react' && args.ui !== 'arco') {
  const arcoPin = UI_LIBRARIES.react?.arco?.reactPin ?? {};
  const pinnedReact = arcoPin.react ?? '18.3.1';
  const pinnedReactDom = arcoPin['react-dom'] ?? '18.3.1';
  const pinnedTypesReact = arcoPin['@types/react'] ?? '18.3.31';
  const pinnedTypesReactDom = arcoPin['@types/react-dom'] ?? '18.3.7';
  if (pkg.dependencies.react === pinnedReact) pkg.dependencies.react = REACT_DEFAULTS.react;
  if (pkg.dependencies['react-dom'] === pinnedReactDom) pkg.dependencies['react-dom'] = REACT_DEFAULTS['react-dom'];
  if (pkg.devDependencies?.['@types/react'] === pinnedTypesReact) {
    pkg.devDependencies['@types/react'] = REACT_DEFAULTS['@types/react'];
  }
  if (pkg.devDependencies?.['@types/react-dom'] === pinnedTypesReactDom) {
    pkg.devDependencies['@types/react-dom'] = REACT_DEFAULTS['@types/react-dom'];
  }
}

await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

preset.ui = args.ui;
await writeFile(presetPath, `${JSON.stringify(preset, null, 2)}\n`);
console.log(`UI switched to ${args.ui}. Re-install frontend deps, then restart dev.`);
