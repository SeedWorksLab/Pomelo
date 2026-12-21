import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { readLanguage, writeLanguage } from '../database/language';

export const languages = { en: 'English', de: 'Deutsch', hu: 'Magyar' } as const;
export type Language = keyof typeof languages;
const messages = {
  notes: ['Notes', 'Notizen', 'Jegyzetek'],
  archive: ['Archive', 'Archiv', 'Archívum'],
  trash: ['Trash', 'Papierkorb', 'Kuka'],
  labels: ['Labels', 'Labels', 'Címkék'],
  addLabel: ['Add label', 'Label hinzufügen', 'Címke hozzáadása'],
  settings: ['Settings', 'Einstellungen', 'Beállítások'],
  account: ['Account', 'Konto', 'Fiók'],
  appearance: ['Appearance', 'Darstellung', 'Megjelenés'],
  releaseNotes: ['Release notes', 'Versionshinweise', 'Kiadási megjegyzések'],
  updates: ['Android updates', 'Android-Updates', 'Android-frissítések'],
  about: ['About', 'Über Pomelo', 'Névjegy'],
  language: ['Language', 'Sprache', 'Nyelv'],
  search: ['Search notes', 'Notizen suchen', 'Jegyzetek keresése'],
  add: ['Add note', 'Notiz hinzufügen', 'Jegyzet hozzáadása'],
  openMenu: ['Open navigation menu', 'Navigationsmenü öffnen', 'Navigációs menü megnyitása'],
  closeMenu: ['Close navigation menu', 'Navigationsmenü schließen', 'Navigációs menü bezárása'],
  text: ['Text note', 'Textnotiz', 'Szöveges jegyzet'],
  checklist: ['Checklist', 'Checkliste', 'Ellenőrzőlista'],
  canvas: ['Canvas', 'Leinwand', 'Vászon'],
  drawWithTouchOn: ['Draw with touch: on', 'Mit Touch zeichnen: an', 'Rajzolás érintéssel: be'],
  drawWithTouchOff: ['Draw with touch: off', 'Mit Touch zeichnen: aus', 'Rajzolás érintéssel: ki'],
  canvasReadOnly: ['Canvas is read-only on web.', 'Leinwand ist im Web schreibgeschützt.', 'A vászon a weben csak olvasható.'],
  canvasReadOnlyHint: ['Read-only on web. Open on Android to draw.', 'Im Web schreibgeschützt. Zum Zeichnen auf Android öffnen.', 'Weben csak olvasható. Rajzoláshoz nyisd meg Androidon.'],
  canvasHint: ['Use pen to draw. Use touch to pan, or enable touch drawing.', 'Stift zum Zeichnen. Touch zum Verschieben oder Touch-Zeichnen aktivieren.', 'Tollal rajzolj. Érintéssel mozgasd, vagy kapcsold be az érintéses rajzolást.'],
  canvasText: ['Text box', 'Textfeld', 'Szövegdoboz'],
  'canvasBg_plain': ['Plain', 'Leer', 'Üres'],
  'canvasBg_grid-small': ['Grid S', 'Karo S', 'Rács S'],
  'canvasBg_grid-medium': ['Grid M', 'Karo M', 'Rács M'],
  'canvasBg_grid-large': ['Grid L', 'Karo L', 'Rács L'],
  'canvasBg_lined-small': ['Lined S', 'Linien S', 'Vonalas S'],
  'canvasBg_lined-medium': ['Lined M', 'Linien M', 'Vonalas M'],
  'canvasBg_lined-large': ['Lined L', 'Linien L', 'Vonalas L'],
  'canvasBg_dotted-small': ['Dots S', 'Punkte S', 'Pont S'],
  'canvasBg_dotted-medium': ['Dots M', 'Punkte M', 'Pont M'],
  'canvasBg_dotted-large': ['Dots L', 'Punkte L', 'Pont L'],
  canvasTools: ['Tools', 'Werkzeuge', 'Eszközök'],
  canvasColors: ['Colors', 'Farben', 'Színek'],
  canvasSizes: ['Stroke width', 'Strichbreite', 'Vonalvastagság'],
  canvasShape: ['Shape', 'Form', 'Alak'],
  canvasShapeKind: ['Shape type', 'Formart', 'Alaktípus'],
  'canvasShape_triangle': ['Triangle', 'Dreieck', 'Háromszög'],
  'canvasShape_circle': ['Circle', 'Kreis', 'Kör'],
  'canvasShape_square': ['Square', 'Quadrat', 'Négyzet'],
  'canvasShape_pentagon': ['Pentagon', 'Fünfeck', 'Ötszög'],
  canvasBackground: ['Paper', 'Papier', 'Papír'],
  canvasPaperColor: ['Paper color', 'Papierfarbe', 'Papírszín'],
  canvasPaperImage: ['Paper image', 'Papierbild', 'Papírkép'],
  closeTextEditor: ['Close text editor', 'Texteditor schließen', 'Szövegszerkesztő bezárása'],
  noteBackground: ['Note background', 'Notizhintergrund', 'Jegyzetháttér'],
  label: ['Label', 'Label', 'Címke'],
  chooseLabel: ['Choose label', 'Label auswählen', 'Címke választása'],
  undo: ['Undo', 'Rückgängig', 'Visszaállítás'],
  redo: ['Redo', 'Wiederholen', 'Előre'],
  moreOptions: ['More options', 'Weitere Optionen', 'Több lehetőség'],
  delete: ['Delete', 'Löschen', 'Törlés'],
  addItem: ['Add item', 'Eintrag hinzufügen', 'Elem hozzáadása'],
  title: ['Title', 'Titel', 'Cím'],
  paragraph: ['Take a note…', 'Notiz schreiben…', 'Jegyzet írása…'],
  back: ['Back to notes', 'Zurück zu den Notizen', 'Vissza a jegyzetekhez'],
  fullscreen: ['Expand note', 'Notiz erweitern', 'Jegyzet nagyítása'],
  exitFullscreen: ['Minimize note', 'Notiz verkleinern', 'Jegyzet kicsinyítése'],
  save: ['Save', 'Speichern', 'Mentés'],
  cancel: ['Cancel', 'Abbrechen', 'Mégse'],
  signIn: ['Log in with Seed', 'Mit Seed anmelden', 'Bejelentkezés Seeddel'],
  signOut: ['Sign out', 'Abmelden', 'Kijelentkezés'],
  syncNow: ['Sync now', 'Jetzt synchronisieren', 'Szinkronizálás most'],
  manage: ['Manage Seed account', 'Seed-Konto verwalten', 'Seed-fiók kezelése'],
  syncing: ['Syncing', 'Synchronisierung läuft', 'Szinkronizálás folyamatban'],
  synced: ['Up to date', 'Aktuell', 'Naprakész'],
  syncError: ['Sync failed', 'Synchronisierung fehlgeschlagen', 'Sikertelen szinkronizálás'],
  offline: ['Offline', 'Offline', 'Offline'],
  offlineLocal: ['Offline. Notes stay on this device until sync reconnects.', 'Offline. Notizen bleiben bis zur Wiederverbindung auf diesem Gerät.', 'Offline. A jegyzetek a kapcsolat visszaállításáig ezen az eszközön maradnak.'],
  shared: ['Shared notes', 'Geteilte Notizen', 'Megosztott jegyzetek'],
  collaborators: ['Collaborators', 'Mitwirkende', 'Közreműködők'],
  personal: ['Private', 'Privat', 'Személyes'],
  work: ['Work', 'Arbeit', 'Munka'],
  projects: ['Projects', 'Projekte', 'Projektek'],
  addProject: ['Add project', 'Projekt hinzufügen', 'Projekt hozzáadása'],
  notebooks: ['Notebooks', 'Notizbücher', 'Jegyzetfüzetek'],
  addNotebook: ['Add notebook', 'Notizbuch hinzufügen', 'Jegyzetfüzet hozzáadása'],
  defaultWorkspace: ['Default workspace', 'Standardbereich', 'Alapértelmezett munkaterület'],
  noteDisplay: ['Note display', 'Notizanzeige', 'Jegyzetmegjelenés'],
  displayComfortable: ['Comfortable cards', 'Komfortable Karten', 'Kényelmes kártyák'],
  displayCompact: ['Compact rows', 'Kompakte Zeilen', 'Kompakt sorok'],
  displaySuperCompact: ['Super compact rows', 'Sehr kompakte Zeilen', 'Szuperkompakt sorok'],
  changeDisplayMode: ['Tap to change the note display', 'Tippen, um die Notizanzeige zu ändern', 'Koppintson a jegyzetmegjelenés módosításához'],
  colorScheme: ['Color scheme', 'Farbschema', 'Színséma'],
  moveTo: ['Move to', 'Verschieben nach', 'Áthelyezés ide'],
} as const;
type Key = keyof typeof messages;
export const translate = (language: Language, key: Key) => messages[key][language === 'de' ? 1 : language === 'hu' ? 2 : 0];
const LanguageContext = createContext({ language: 'en' as Language, set: async (_: Language) => {}, t: (key: Key) => translate('en', key) });

export function LanguageProvider({ children }: PropsWithChildren) {
  const [language, setLanguage] = useState<Language>('en');
  useEffect(() => {
    let active = true;
    void readLanguage().then((value) => { if (active) setLanguage(value); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  return <LanguageContext.Provider value={{ language, t: (key) => translate(language, key), set: async (value) => {
    await writeLanguage(value);
    setLanguage(value);
  } }}>{children}</LanguageContext.Provider>;
}
export const useLanguage = () => useContext(LanguageContext);
