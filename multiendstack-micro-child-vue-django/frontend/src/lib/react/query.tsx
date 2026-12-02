import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SessionStore } from '../runtime/index';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const clientIds = new WeakMap<QueryClient, number>(); let nextClientId = 0;
function identity(client: QueryClient) { if (!clientIds.has(client)) clientIds.set(client, ++nextClientId); return clientIds.get(client)!; }
export function createMultiEndStackQueryClient() { return new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: false } } }); }
export function MultiEndStackQueryProvider({ client, session, children }: { client?: QueryClient; session?: SessionStore; children: ReactNode }) {
  const [internalClient] = useState(createMultiEndStackQueryClient);
  const activeClient = client ?? internalClient;
  const [revision, setRevision] = useState(0);
  const previous = useRef({ session, client: activeClient });
  useEffect(() => {
    const clear = () => { void activeClient.cancelQueries().catch(() => {}); activeClient.clear(); setRevision(value => value + 1); };
    if (previous.current.session !== session && previous.current.client === activeClient) clear();
    previous.current = { session, client: activeClient };
    return session?.subscribe(clear);
  }, [session, activeClient]);
  return <QueryClientProvider key={`${identity(activeClient)}:${revision}`} client={activeClient}>{children}</QueryClientProvider>;
}
export { QueryClient, QueryClientProvider, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
