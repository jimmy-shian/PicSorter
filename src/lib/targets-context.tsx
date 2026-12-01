import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { setPref } from '@/lib/db';
import { listTargetAlbums } from '@/lib/media';
import { ensureOrderRows, getAlbumEntries } from '@/lib/album-order';
import { loadGestureAlbumSettings } from '@/lib/gesture-album-storage';
import { usePreferences } from '@/lib/preferences-context';
import type { TargetAlbum } from '@/types';

export interface TargetsState {
  targets: TargetAlbum[];
  selectedTargetId: string | null;
  downTargetId: string | null;
  shortcutIds: string[];
  selectTarget: (id: string) => void;
  selectDownTarget: (id: string) => void;
  loadTargets: (excludeAlbumId: string | null, strict?: boolean) => Promise<void>;
  refreshTargets: () => Promise<void>;
  addTarget: (t: TargetAlbum) => Promise<void>;
}

const TargetsContext = createContext<TargetsState | null>(null);

export function TargetsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { showAllAlbums } = usePreferences();
  const [targets, setTargets] = useState<TargetAlbum[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [downTargetId, setDownTargetId] = useState<string | null>(null);
  const [shortcutIds, setShortcutIds] = useState<string[]>([]);

  const excludeAlbumIdRef = useRef<string | null>(null);
  const hasLoadedRef = useRef(false);
  const targetsRef = useRef<TargetAlbum[]>([]);

  useLayoutEffect(() => {
    targetsRef.current = targets;
  }, [targets]);

  const loadTargets = useCallback(
    async (excludeAlbumId: string | null, strict = false) => {
      excludeAlbumIdRef.current = excludeAlbumId;
      hasLoadedRef.current = true;
      try {
        // P4：系統相簿套用本機自訂順序（固定→一般，隱藏的不顯示）
        const live = await listTargetAlbums(excludeAlbumId, showAllAlbums);
        const { visible } = await getAlbumEntries(db, live);
        const list: TargetAlbum[] = visible.map((e) => ({ id: e.id, title: e.title }));
        setTargets(list);
        const settings = await loadGestureAlbumSettings(db, list);
        setSelectedTargetId(settings.upId);
        setShortcutIds(settings.shortcutIds);
        setDownTargetId(settings.downId);
      } catch (error) {
        if (strict) throw error;
        // 讀取系統相簿失敗（權限異動等）：不斷線，給空目標讓畫面可用
        setTargets([]);
        setSelectedTargetId(null);
        setDownTargetId(null);
        setShortcutIds([]);
      }
    },
    [db, showAllAlbums],
  );

  // 切換「顯示全部相簿」偏好時自動重載目標清單
  useEffect(() => {
    if (!hasLoadedRef.current) return;
    void loadTargets(excludeAlbumIdRef.current);
  }, [loadTargets]);

  const selectTarget = useCallback(
    (id: string) => {
      setSelectedTargetId(id);
      void setPref(db, 'up_target_id', id);
    },
    [db],
  );

  const selectDownTarget = useCallback(
    (id: string) => {
      if (!targetsRef.current.some((album) => album.id === id)) return;
      setDownTargetId(id);
      void setPref(db, 'down_target_id', id);
    },
    [db],
  );

  /** 新增相簿後立即持久化排序列（接在最後），再重載並保留既有手勢目標 */
  const addTarget = useCallback(
    async (t: TargetAlbum) => {
      await ensureOrderRows(db, [{ id: t.id, title: t.title }]);
      await loadTargets(excludeAlbumIdRef.current);
      // 新增相簿只加入列表；保留原有手勢目標。
    },
    [db, loadTargets],
  );

  const refreshTargets = useCallback(async () => {
    await loadTargets(excludeAlbumIdRef.current, true);
  }, [loadTargets]);

  const value = useMemo<TargetsState>(
    () => ({
      targets,
      selectedTargetId,
      downTargetId,
      shortcutIds,
      selectTarget,
      selectDownTarget,
      loadTargets,
      refreshTargets,
      addTarget,
    }),
    [
      targets,
      selectedTargetId,
      downTargetId,
      shortcutIds,
      selectTarget,
      selectDownTarget,
      loadTargets,
      refreshTargets,
      addTarget,
    ],
  );

  return <TargetsContext.Provider value={value}>{children}</TargetsContext.Provider>;
}

export function useTargets(): TargetsState {
  const ctx = useContext(TargetsContext);
  if (!ctx) throw new Error('useTargets must be used within TargetsProvider');
  return ctx;
}
