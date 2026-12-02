import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, chmod, link, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

async function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    let bytes = 0;
    const stream = createReadStream(filePath);
    stream.on('data', chunk => { bytes += chunk.length; hash.update(chunk); });
    stream.on('error', reject);
    stream.on('end', () => resolve({ bytes, sha256: hash.digest('hex') }));
  });
}

async function run(args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill('SIGTERM'); }, 180000);
    child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-1000000); });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-32000); });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`Docker operation failed (${code}): ${stderr || stdout}`));
    });
  });
}

export async function databaseBackup({ action, engine, project, file, directory = process.cwd(), envFile = 'config/deploy.env' }) {
  if (!['backup', 'restore'].includes(action)) throw new Error('Action must be backup or restore');
  if (!['postgresql', 'mysql'].includes(engine)) throw new Error('Engine must be postgresql or mysql');
  if (!/^[a-z0-9][a-z0-9_-]{1,62}$/.test(project ?? '')) throw new Error('An explicit Compose --project name is required');
  if (!file) throw new Error('--file is required');
  directory = path.resolve(directory);
  file = path.resolve(directory, file);
  envFile = path.resolve(directory, envFile);
  await access(envFile);
  const args = ['compose', '--project-name', project, '--env-file', envFile,
    '-f', path.join(directory, 'deploy/compose.app.yml'),
    '-f', path.join(directory, `deploy/compose.${engine === 'postgresql' ? 'postgres' : 'mysql'}.yml`)];
  const compose = extra => run([...args, ...extra], directory);
  const active = (await compose(['ps', '--status', 'running', '--services'])).split(/\s+/);
  if (active.includes('app') || active.includes('edge')) throw new Error('Stop app and edge before taking or restoring a backup');
  const container = await compose(['ps', '--status', 'running', '-q', 'db']);
  if (!/^[a-f0-9]{12,64}$/.test(container)) throw new Error('Exactly one running database container is required');
  const exec = command => run(['exec', container, 'sh', '-ec', command], directory);
  const temporary = `/tmp/multiendstack-backup-${randomUUID()}.${engine === 'postgresql' ? 'dump' : 'sql'}`;
  try {
    if (action === 'backup') {
      for (const target of [file, file + '.json']) {
        try { await access(target); throw new Error(`Refusing to overwrite existing backup: ${target}`); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      const staging = await mkdtemp(path.join(path.dirname(file), '.multiendstack-backup-'));
      const stagedFile = path.join(staging, 'database');
      try {
        await exec(engine === 'postgresql'
          ? `PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --file=${temporary}`
          : `MYSQL_PWD="$MYSQL_PASSWORD" mysqldump -u "$MYSQL_USER" --single-transaction --no-tablespaces --set-gtid-purged=OFF --routines --events --triggers "$MYSQL_DATABASE" > ${temporary}`);
        await run(['cp', `${container}:${temporary}`, stagedFile], directory);
        await chmod(stagedFile, 0o600);
        const digest = await hashFile(stagedFile);
        if (!digest.bytes) throw new Error('Database dump was empty');
        const metadata = { schemaVersion: 1, engine, createdAt: new Date().toISOString(), bytes: digest.bytes,
          sha256: digest.sha256 };
        await link(stagedFile, file);
        await writeFile(file + '.json', JSON.stringify(metadata, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
        return metadata;
      } finally { await rm(staging, { recursive: true, force: true }); }
    }
    const metadata = JSON.parse(await readFile(file + '.json', 'utf8'));
    const digest = await hashFile(file);
    if (metadata.schemaVersion !== 1 || metadata.engine !== engine || metadata.bytes !== digest.bytes ||
      metadata.sha256 !== digest.sha256) throw new Error('Backup checksum or engine mismatch; restore refused');
    const count = await exec(engine === 'postgresql'
      ? `PGPASSWORD="$POSTGRES_PASSWORD" psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'"`
      : `MYSQL_PWD="$MYSQL_PASSWORD" mysql -u "$MYSQL_USER" -N -B "$MYSQL_DATABASE" -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()"`);
    if (count !== '0') throw new Error('Restore target must be empty; existing tables will never be overwritten');
    await run(['cp', file, `${container}:${temporary}`], directory);
    await exec(engine === 'postgresql'
      ? `PGPASSWORD="$POSTGRES_PASSWORD" pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --exit-on-error --single-transaction --no-owner --no-acl ${temporary}`
      : `MYSQL_PWD="$MYSQL_PASSWORD" mysql -u "$MYSQL_USER" "$MYSQL_DATABASE" < ${temporary}`);
    // Recovered business data must not resurrect browser sessions from the snapshot.
    const sessions = await exec(engine === 'postgresql'
      ? `PGPASSWORD="$POSTGRES_PASSWORD" psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public' AND lower(table_name)='os_session'"`
      : `MYSQL_PWD="$MYSQL_PASSWORD" mysql -u "$MYSQL_USER" -N -B "$MYSQL_DATABASE" -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND upper(table_name)='OS_SESSION'"`);
    if (sessions === '1') await exec(engine === 'postgresql'
      ? `PGPASSWORD="$POSTGRES_PASSWORD" psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c 'DELETE FROM OS_SESSION'`
      : `MYSQL_PWD="$MYSQL_PASSWORD" mysql -u "$MYSQL_USER" "$MYSQL_DATABASE" -e 'DELETE FROM OS_SESSION'`);
    return { ...metadata, restored: true, clearedSessions: sessions === '1' };
  } finally { await exec(`rm -f ${temporary}`).catch(() => {}); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      engine: { type: 'string' }, project: { type: 'string' }, file: { type: 'string' },
      directory: { type: 'string' }, 'env-file': { type: 'string' },
    } });
    const result = await databaseBackup({ ...values, action: positionals[0], envFile: values['env-file'] });
    console.log(`PASS ${positionals[0]} ${values.engine}: ${result.bytes} bytes, SHA-256 ${result.sha256}`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
