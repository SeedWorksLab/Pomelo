import { createContext, useContext, useEffect, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { SeedCloudClient } from './client';
import { onNotesChanged } from '../services/note-events';
import { hostedWeb } from './seed-login';

const Context = createContext<SeedCloudClient | null>(null);
export function CloudProvider({ children }: PropsWithChildren) {
  const [client] = useState(() => new SeedCloudClient());
  useEffect(() => {
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    const run = async () => {
      if (AppState.currentState !== null && AppState.currentState !== 'active') return;
      if (!client.getSnapshot().signedIn) {
        if (!hostedWeb()) await client.restore().catch(() => undefined);
      }
      else await client.sync();
      const status = client.getSnapshot();
      failures = status.error || status.offline ? Math.min(failures + 1, 5) : 0;
    };
    const schedule = () => {
      if (!active) return;
      clearTimeout(timer);
      // Fast foreground polling, exponential failure backoff; no background service.
      const foreground = AppState.currentState === null || AppState.currentState === 'active';
      const delay = failures ? Math.min(60_000, 2000 * 2 ** failures)
        : foreground && client.getSnapshot().continuing ? 150 : 15_000;
      timer = setTimeout(() => { void run().finally(schedule); }, delay);
    };
    const unsubscribeStatus = client.subscribe(() => {
      if (!client.getSnapshot().busy) schedule();
    });
    void run().finally(schedule);
    const unsubscribe = onNotesChanged((source) => {
      if (source !== 'local') return;
      clearTimeout(debounce);
      debounce = setTimeout(() => { void run(); }, 150);
    });
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run();
    });
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(debounce);
      unsubscribe();
      unsubscribeStatus();
      listener.remove();
    };
  }, [client]);
  return <Context.Provider value={client}>{children}</Context.Provider>;
}
export function useCloud() {
  const client = useContext(Context);
  if (!client) throw new Error('Cloud provider is missing.');
  const status = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  return { client, ...status };
}
