import { http, resolveBaseURL } from '../../utils/http';

export type DatabaseEngine = 'postgresql' | 'mysql';
export type DatabaseTlsMode = 'prefer' | 'require' | 'verify';

export interface DatabaseConnectionInput {
  engine: DatabaseEngine;
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  tlsMode: DatabaseTlsMode;
}

export interface DatabaseConnectionView extends Omit<DatabaseConnectionInput, 'password'> {
  hasPassword: boolean;
}

export interface DatabaseSettingsView {
  activeEngine: DatabaseEngine | 'h2' | 'unknown';
  activeConnection: DatabaseConnectionView | null;
  profiles: Partial<Record<DatabaseEngine, DatabaseConnectionView>>;
}

interface DatabaseSwitchResult {
  id: string;
  status: 'switching' | 'active' | 'failed' | 'unknown';
  message: string;
}

export const databaseEngines = [
  { label: 'PostgreSQL', value: 'postgresql' },
  { label: 'MySQL', value: 'mysql' },
];

export const databaseTlsModes = [
  { label: '优先使用 TLS', value: 'prefer' },
  { label: '必须使用 TLS', value: 'require' },
  { label: '验证证书和主机名', value: 'verify' },
];

export function isDatabaseEngine(value: unknown): value is DatabaseEngine {
  return value === 'postgresql' || value === 'mysql';
}

export function isDatabaseTlsMode(value: unknown): value is DatabaseTlsMode {
  return value === 'prefer' || value === 'require' || value === 'verify';
}

export function databaseEngineName(engine: DatabaseSettingsView['activeEngine']): string {
  return databaseEngines.find((option) => option.value === engine)?.label ??
    (engine === 'h2' ? 'H2 本地库' : '启动配置');
}

export function databaseDraft(engine: DatabaseEngine, view?: DatabaseSettingsView): DatabaseConnectionInput {
  const saved = view?.profiles[engine];
  return {
    engine,
    host: saved?.host ?? '127.0.0.1',
    port: saved?.port ?? (engine === 'postgresql' ? 5432 : 3306),
    database: saved?.database ?? 'multiendstack',
    username: saved?.username ?? 'multiendstack',
    tlsMode: saved?.tlsMode ?? 'prefer',
    password: '',
  };
}

export function hasSavedDatabasePassword(form: DatabaseConnectionInput, view?: DatabaseSettingsView): boolean {
  const saved = view?.profiles[form.engine];
  return !!saved?.hasPassword && saved.host.toLowerCase() === form.host.trim().toLowerCase() &&
    saved.port === form.port && saved.database === form.database && saved.username === form.username.trim();
}

export function getDatabaseSettings(signal?: AbortSignal) {
  return http.get<DatabaseSettingsView>('/api/admin/database', { signal });
}

export function testDatabase(input: DatabaseConnectionInput, signal?: AbortSignal) {
  return http.post<{ latencyMs: number }>('/api/admin/database/test', input, { signal });
}

export function activateDatabase(input: DatabaseConnectionInput, signal?: AbortSignal) {
  return http.post<{ id: string }>('/api/admin/database/activate', input, { signal });
}

export async function waitForDatabaseSwitch(id: string, signal: AbortSignal): Promise<DatabaseSwitchResult> {
  const path = resolveBaseURL() + '/api/health?' + new URLSearchParams({ databaseSwitchId: id });
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline && !signal.aborted) {
    try {
      const response = await fetch(path, {
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
      });
      if (response.ok) {
        const result = (await response.json()).databaseSwitch as DatabaseSwitchResult | undefined;
        if (result?.id === id && (result.status === 'active' || result.status === 'failed')) {
          return result;
        }
      }
    } catch {
      // The service can briefly close its HTTP listener while changing the connection.
    }
    if (!signal.aborted) await new Promise((resolve) => setTimeout(resolve, 650));
  }
  signal.throwIfAborted();
  throw new Error('切换仍在进行中，请稍后刷新页面查看当前连接');
}
