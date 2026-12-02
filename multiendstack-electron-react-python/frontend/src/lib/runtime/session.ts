export interface SessionUser { id: string; name?: string; roles?: readonly string[]; permissions?: readonly string[] }
export interface SessionSnapshot { readonly user: Readonly<SessionUser> | null; readonly authenticated: boolean }
export interface SessionStore {
  getSnapshot(): SessionSnapshot;
  getToken(): string | undefined;
  set(user: SessionUser, token?: string): void;
  clear(): void;
  can(permission: string | readonly string[], mode?: 'all' | 'any'): boolean;
  subscribe(listener: () => void): () => void;
}

/** Credentials stay in memory; persistence is an explicit application decision. */
export function createSessionStore(): SessionStore {
  let snapshot: SessionSnapshot = Object.freeze({ user: null, authenticated: false });
  let token: string | undefined;
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of [...listeners]) listener(); };
  return {
    getSnapshot: () => snapshot,
    getToken: () => token,
    set(user, credential) {
      if (!user.id || /[\r\n]/.test(credential ?? '')) throw new TypeError('Invalid session identity or credential');
      const identity = Object.freeze({ ...user, roles: Object.freeze([...(user.roles ?? [])]), permissions: Object.freeze([...(user.permissions ?? [])]) });
      token = credential;
      snapshot = Object.freeze({ user: identity, authenticated: true });
      notify();
    },
    clear() { if (!snapshot.authenticated && token === undefined) return; token = undefined; snapshot = Object.freeze({ user: null, authenticated: false }); notify(); },
    can(permission, mode = 'all') {
      if (!snapshot.authenticated) return false;
      const required = typeof permission === 'string' ? [permission] : permission;
      const allowed = new Set(snapshot.user?.permissions ?? []);
      return mode === 'any' ? required.some(value => allowed.has(value)) : required.every(value => allowed.has(value));
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
