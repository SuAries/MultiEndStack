import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';

const root = 'src';
const output = 'dist';
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const name of await readdir(root)) {
  if (!name.endsWith('.mjs') && name !== 'schema.sql') continue;
  const target = name === 'main.mjs' ? 'server.mjs' : name;
  await copyFile(path.join(root, name), path.join(output, target));
}
