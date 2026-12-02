import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const cypressPkgDir = path.dirname(require.resolve('cypress/package.json'));
const cypressCli = path.join(cypressPkgDir, 'bin', 'cypress');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const result = spawnSync(process.execPath, [cypressCli, 'run', ...process.argv.slice(2)], {
  env,
  stdio: 'inherit',
});

if (result.error) {
  throw result.error;
}
process.exit(result.status ?? 1);
