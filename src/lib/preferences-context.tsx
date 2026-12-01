import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { getPref, setPref } from '@/lib/db';
import type { GestureAction, GestureDirection, GestureSettings } from '@/types';

export const DEFAULT_GESTURES: GestureSettings = {
  up: 'album',
  down: 'inspect',
  left: 'skip',
  right: 'trash',
};

export interface PreferencesState {
  gestureSettings: GestureSettings;
  updateGestureSetting: (dir: GestureDirection, action: GestureAction) => Promise<void>;
  confirmBeforeTrash: boolean;
  updateConfirmBeforeTrash: (value: boolean) => Promise<void>;
  showAllAlbums: boolean;
  setShowAllAlbums: (b: boolean) => Promise<void>;
  tutorialVisible: boolean;
  setTutorialVisible: (b: boolean) => void;
  openTutorial: () => void;
}

const PreferencesContext = createContext<PreferencesState | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [gestureSettings, setGestureSettings] = useState<GestureSettings>(DEFAULT_GESTURES);
  const [confirmBeforeTrash, setConfirmBeforeTrash] = useState(true);
  const [showAllAlbums, setShowAllAlbumsState] = useState(true);
  const [tutorialVisible, setTutorialVisibleState] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const up = (await getPref(db, 'gesture_up', 'album')) as GestureAction;
        const down = (await getPref(db, 'gesture_down', 'inspect')) as GestureAction;
        const left = (await getPref(db, 'gesture_left', 'skip')) as GestureAction;
        const right = (await getPref(db, 'gesture_right', 'trash')) as GestureAction;
        const confirm = (await getPref(db, 'confirmBeforeTrash', 'true')) !== 'false';
        const showAll = (await getPref(db, 'show_all_albums', 'true')) === 'true';
        // 手勢相簿目標由 TargetsProvider.loadTargets 統一讀取，避免啟動偏好載入覆蓋有效性檢查。
        const seenTut = (await getPref(db, 'has_seen_tutorial', 'false')) === 'true';

        if (!active) return;
        setGestureSettings({ up, down, left, right });
        setConfirmBeforeTrash(confirm);
        setShowAllAlbumsState(showAll);
        if (!seenTut) {
          setTutorialVisibleState(true);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, [db]);

  const updateGestureSetting = useCallback(
    async (dir: GestureDirection, action: GestureAction) => {
      setGestureSettings((prev) => ({ ...prev, [dir]: action }));
      await setPref(db, `gesture_${dir}`, action);
    },
    [db],
  );

  const updateConfirmBeforeTrash = useCallback(
    async (value: boolean) => {
      await setPref(db, 'confirmBeforeTrash', String(value));
      setConfirmBeforeTrash(value);
    },
    [db],
  );

  const setShowAllAlbums = useCallback(
    async (b: boolean) => {
      setShowAllAlbumsState(b);
      await setPref(db, 'show_all_albums', b ? 'true' : 'false');
    },
    [db],
  );

  const openTutorial = useCallback(() => {
    setTutorialVisibleState(true);
  }, []);

  const setTutorialVisible = useCallback(
    (b: boolean) => {
      setTutorialVisibleState(b);
      if (!b) {
        void setPref(db, 'has_seen_tutorial', 'true');
      }
    },
    [db],
  );

  const value = useMemo<PreferencesState>(
    () => ({
      gestureSettings,
      updateGestureSetting,
      confirmBeforeTrash,
      updateConfirmBeforeTrash,
      showAllAlbums,
      setShowAllAlbums,
      tutorialVisible,
      setTutorialVisible,
      openTutorial,
    }),
    [
      gestureSettings,
      updateGestureSetting,
      confirmBeforeTrash,
      updateConfirmBeforeTrash,
      showAllAlbums,
      setShowAllAlbums,
      tutorialVisible,
      setTutorialVisible,
      openTutorial,
    ],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesState {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider');
  return ctx;
}
