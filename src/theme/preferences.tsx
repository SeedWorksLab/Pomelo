import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { defaultPreferences, loadPreferences, savePreferences, type Preferences } from '../database/preferences';

const Context = createContext({
  preferences: defaultPreferences,
  error: '',
  update: async (_value: Preferences): Promise<void> => { throw new Error('Preferences unavailable'); },
});

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [error, setError] = useState('');
  useEffect(() => {
    void loadPreferences().then(setPreferences).catch(() => setError('Could not load settings. Your notes have not been cleared.'));
  }, []);
  const update = async (value: Preferences) => {
    await savePreferences(value);
    setPreferences(value);
    setError('');
  };
  return <Context.Provider value={{ preferences, error, update }}>{children}</Context.Provider>;
}

export const usePreferences = () => useContext(Context);
