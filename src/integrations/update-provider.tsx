import { createContext, useContext, useEffect, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import { UpdateController } from '../services/update-controller';

const UpdateContext = createContext<UpdateController | null>(null);

export function UpdateProvider({ children }: PropsWithChildren) {
  const [updates] = useState(() => new UpdateController(undefined, undefined, undefined, undefined,
    () => AppState.currentState === 'active' || AppState.currentState === null));
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const detach = updates.attach();
    void updates.resume(true);
    const state = AppState.addEventListener('change', (value) => { if (value === 'active') void updates.resume(); });
    const interval = setInterval(() => { void updates.resume(); }, 15 * 60_000);
    return () => { detach(); state.remove(); clearInterval(interval); };
  }, [updates]);
  return <UpdateContext.Provider value={updates}>{children}</UpdateContext.Provider>;
}

export function useUpdates() {
  const controller = useContext(UpdateContext);
  if (!controller) throw new Error('Update provider is missing.');
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  return { controller, ...state };
}
