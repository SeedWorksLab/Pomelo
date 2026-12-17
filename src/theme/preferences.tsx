import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  defaultPreferences, loadNoteDisplayModes, loadPreferences, saveNoteDisplayMode, savePreferences,
  type Preferences,
} from '../database/preferences';
import type { NoteDisplayMode, NoteDisplayModes, NoteViewKey } from '../models/note';

const Context = createContext({
  preferences: defaultPreferences,
  displayModes: {} as NoteDisplayModes,
  error: '',
  update: async (_value: Preferences): Promise<void> => { throw new Error('Preferences unavailable'); },
  updateDisplayMode: async (_viewKey: NoteViewKey, _mode: NoteDisplayMode): Promise<void> => {
    throw new Error('Display preferences unavailable');
  },
});

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [displayModes, setDisplayModes] = useState<NoteDisplayModes>({});
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void Promise.all([loadPreferences(), loadNoteDisplayModes()]).then(([nextPreferences, nextModes]) => {
      if (!active) return;
      setPreferences(nextPreferences);
      setDisplayModes(nextModes);
    }).catch(() => {
      if (active) setError('Could not load settings. Your notes have not been cleared.');
    });
    return () => { active = false; };
  }, []);
  const update = async (value: Preferences) => {
    await savePreferences(value);
    setPreferences(value);
    setError('');
  };
  const updateDisplayMode = async (viewKey: NoteViewKey, mode: NoteDisplayMode) => {
    await saveNoteDisplayMode(viewKey, mode);
    setDisplayModes((previous) => ({ ...previous, [viewKey]: mode }));
    setError('');
  };
  return <Context.Provider value={{ preferences, displayModes, error, update, updateDisplayMode }}>
    {children}
  </Context.Provider>;
}

export const usePreferences = () => useContext(Context);
