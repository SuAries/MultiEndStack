#!/usr/bin/env node
/**
 * Load root / backend env files for a named app environment, then exec a command.
 *
 * Usage:
 *   node scripts/with-env.mjs [--mode <env>] -- <command> [args...]
 *   MULTIENDSTACK_APP_ENV=staging node scripts/with-env.mjs -- pnpm dev
 *
 * Modes: development | test | staging | production
 *
 * File precedence (later wins; process env always wins over files):
 *   .env
 *   .env.<mode>
 *   config/backend.env
 *   config/backend.env.<mode>
 *   .env.local
 *   .env.<mode>.local
 *   config/backend.env.local
 *   config/backend.env.<mode>.local
 *
 * Vite still reads frontend/.env* on its own via --mode.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

const MODES = new Set(['development', 'test', 'staging', 'production']);

function findProjectRoot(start) {
  let dir = start;
  for (;;) {
    if (
      existsSync(path.join(dir, 'package.json')) &&
      (existsSync(path.join(dir, 'multiendstack.preset.json')) || existsSync(path.join(dir, 'frontend')))
    ) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}

function mergeFile(filePath, target) {
  if (!existsSync(filePath)) return;
  Object.assign(target, parseEnv(readFileSync(filePath, 'utf8')));
}

function parseArgs(argv) {
  const out = { mode: undefined, command: [] };
  let i = 0;
  while (i < argv.length) {
    const arg = argv[i];
    if (arg === '--') {
      out.command = argv.slice(i + 1);
      break;
    }
    if (arg === '--mode' || arg === '-m') {
      out.mode = argv[i + 1];
      i += 2;
      continue;
    }
    if (arg.startsWith('--mode=')) {
      out.mode = arg.slice('--mode='.length);
      i += 1;
      continue;
    }
    out.command = argv.slice(i);
    break;
  }
  return out;
}

const projectRoot = findProjectRoot(process.cwd());
const { mode: modeArg, command } = parseArgs(process.argv.slice(2));
const mode = modeArg || process.env.MULTIENDSTACK_APP_ENV || 'development';

if (!MODES.has(mode)) {
  console.error(`with-env: invalid mode "${mode}". Use: ${[...MODES].join(' | ')}`);
  process.exit(1);
}
if (!command.length) {
  console.error('Usage: node scripts/with-env.mjs [--mode <env>] -- <command> [args...]');
  process.exit(1);
}

const fromFiles = {};
for (const relative of [
  '.env',
  `.env.${mode}`,
  'config/backend.env',
  `config/backend.env.${mode}`,
  '.env.local',
  `.env.${mode}.local`,
  'config/backend.env.local',
  `config/backend.env.${mode}.local`,
]) {
  mergeFile(path.join(projectRoot, relative), fromFiles);
}

const env = { ...process.env };
for (const [key, value] of Object.entries(fromFiles)) {
  if (process.env[key] === undefined) env[key] = value;
}
if (env.MULTIENDSTACK_APP_ENV === undefined) env.MULTIENDSTACK_APP_ENV = mode;

const child = spawn(command[0], command.slice(1), {
  cwd: projectRoot,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
child.on('error', (error) => {
  console.error(`with-env: failed to start ${command[0]}:`, error.message);
  process.exit(1);
});
