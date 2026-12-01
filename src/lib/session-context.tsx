import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import type {
  ClassifyItem,
  DecisionAction,
  SortOrder,
  SourceAlbum,
} from '@/types';
import i18n from '@/i18n';
import {
  abandonEmptySessions,
  abandonSession,
  getLatestOpenSession,
  getSessionDecisions,
  getSessionRow,
  newSessionId,
  type DecisionRow,
} from '@/lib/db';
import { getPhotoCount, getPhotoPage, getItemById, isRootDcim } from '@/lib/media';
import { useTargets } from '@/lib/targets-context';
import {
  runApplyPipeline,
  type ApplyProgress,
  type ApplyResult,
} from '@/lib/apply';

export { DEFAULT_GESTURES } from '@/lib/preferences-context';

export interface RunApplyOpts {
  onProgress?: (p: ApplyProgress) => void;
  isCancelled?: () => boolean;
  requestTrashConfirm?: (count: number) => Promise<'trash' | 'permanent' | 'skip'>;
}

export interface Decision {
  assetId: string;
  action: DecisionAction;
  targetAlbumId: string | null;
  targetAlbumTitle: string | null;
  /** 縮圖顯示用（P5 存入 DB，舊列由 backfill 補齊） */
  uri: string | null;
  width: number | null;
  height: number | null;
  /** P6 套用狀態：applied 後凍結 undo/update/remove（由管線重建 Map） */
  applied: boolean;
  failed: number;
  lastError: string | null;
}

export type BootState = 'idle' | 'checking' | 'choice' | 'ready';

export interface PendingResume {
  sessionId: string;
  sourceTitle: string;
  processed: number;
  trash: number;
  createdAt: number;
}

export interface SessionState {
  boot: BootState;
  pendingResume: PendingResume | null;
  startBoot: () => Promise<void>;
  chooseResume: () => Promise<void>;
  chooseFresh: () => Promise<void>;
  /** 設定頁「進行中的整理」由此回到某個工作 */
  resumeSession: (id: string) => Promise<boolean>;
  /** 清除紀錄後重建目前來源的新工作，避免寫入孤兒列 */
  restartFresh: () => Promise<void>;
  sessionId: string | null;
  source: SourceAlbum;
  sortOrder: SortOrder;
  queue: ClassifyItem[];
  index: number;
  current: ClassifyItem | null;
  positionLabel: string;
  hasMore: boolean;
  loading: boolean;
  /** true 表示正在整批重建待處理列（切換來源/排序），畫面應顯示載入中而非殘影 */
  reloading: boolean;
  limitedAccess: boolean;
  decisions: Map<string, Decision>;
  trashCount: number;
  processedCount: number;
  canUndo: boolean;
  setSource: (s: SourceAlbum) => void;
  setSortOrder: (o: SortOrder) => void;
  setLimitedAccess: (b: boolean) => void;
  /** 從系統相片檢視器返回時，同步目前照片是否仍存在。 */
  refreshCurrentAsset: () => Promise<'available' | 'missing' | 'none'>;
  classifyCurrent: (action: DecisionAction, targetId?: string) => Promise<boolean>;
  /** 左滑略過：留下 skip 紀錄避免恢復工作時再次出現，但不會進入套用管線 */
  skipCurrent: () => Promise<boolean>;
  undo: () => Promise<void>;
  loadMore: () => Promise<void>;
  /**
   * P6 套用（只改待執行紀錄，不動系統）：
   * - updateDecisions：重新分類 / 改為待刪除（同批套用相同目標）
   * - removeDecisions：移除本次分類或取消刪除，照片插回待處理列
   * 檢查頁的編輯會將涉及照片移出撤銷鏈，避免撤銷語意混亂。
   * 已 applied 的列一律拒絕異動（SQL 與記憶體雙守衛）。
   */
  updateDecisions: (
    assetIds: string[],
    patch: { action: DecisionAction; targetAlbumId?: string | null },
  ) => Promise<void>;
  removeDecisions: (assetIds: string[]) => Promise<void>;
  /** 補齊缺漏或舊檔案路徑 URI；系統中已消失且沒有 URI 的照片清掉幽靈決定 */
  backfillMissingUris: () => Promise<void>;
  /**
   * P6 執行套用管線：跑完後從 DB 重建 decisions（含 applied/failed），
   * 並清空撤銷歷史（已套用不可撤銷；未套用的歷史也因順序失真而凍結）。
   */
  runApply: (opts: RunApplyOpts) => Promise<ApplyResult>;
  reloadDecisions: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

const DEFAULT_SOURCE: SourceAlbum = { id: null, title: i18n.t('session.defaultSource') };
const FIRST_BATCH = 12;
const PAGE_SIZE = 30;

function toDecision(r: DecisionRow): Decision {
  return {
    assetId: r.asset_id,
    action: r.action === 'trash' ? 'trash' : r.action === 'skip' ? 'skip' : 'album',
    targetAlbumId: r.target_album_id,
    targetAlbumTitle: r.target_album_title,
    uri: r.uri ?? null,
    width: r.width ?? null,
    height: r.height ?? null,
    applied: (r.applied ?? 0) === 1,
    failed: r.failed ?? 0,
    lastError: r.last_error ?? null,
  };
}

/** 記憶體決定 → 資料列形狀：切換排序/來源時帶入 startSession，避免已分紀錄被清空 */
function toDecisionRows(map: Map<string, Decision>): DecisionRow[] {
  return [...map.values()].map((d) => ({
    asset_id: d.assetId,
    action: d.action,
    target_album_id: d.targetAlbumId,
    target_album_title: d.targetAlbumTitle,
    uri: d.uri,
    width: d.width,
    height: d.height,
    applied: d.applied ? 1 : 0,
    failed: d.failed,
    last_error: d.lastError,
    created_at: 0,
  }));
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { targets, selectedTargetId, loadTargets } = useTargets();

  const [boot, setBoot] = useState<BootState>('idle');
  const [pendingResume, setPendingResume] = useState<PendingResume | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [source, setSourceState] = useState<SourceAlbum>(DEFAULT_SOURCE);
  const [sortOrder, setSortOrderState] = useState<SortOrder>('newest');
  const [queue, setQueue] = useState<ClassifyItem[]>([]);
  const [index, setIndex] = useState(0);
  const [loadedCount, setLoadedCount] = useState(0);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [totalCountResolved, setTotalCountResolved] = useState(false);
  const [positions, setPositions] = useState<Map<string, number>>(new Map());
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [limitedAccess, setLimitedAccess] = useState(false);
  const [decisions, setDecisions] = useState<Map<string, Decision>>(new Map());
  const [canUndo, setCanUndo] = useState(false);

  // 以 ref 鏡像 targets 與 selectedTargetId，避免目標相簿異動時造成 SessionContext 無關重繪
  const targetsRef = useRef(targets);
  const selectedTargetIdRef = useRef(selectedTargetId);
  const loadTargetsRef = useRef(loadTargets);

  useLayoutEffect(() => {
    targetsRef.current = targets;
    selectedTargetIdRef.current = selectedTargetId;
    loadTargetsRef.current = loadTargets;
  }, [targets, selectedTargetId, loadTargets]);

  const sessionRef = useRef<string | null>(null);
  const sourceRef = useRef<SourceAlbum>(DEFAULT_SOURCE);
  const sortOrderRef = useRef<SortOrder>('newest');
  /** 統一歷史鏈：分類與略過按時間順序混排，撤銷才不會亂序 */
  const historyRef = useRef<{ id: string; skipped: boolean }[]>([]);
  const offsetRef = useRef(0);
  const reqIdRef = useRef(0);
  const bootRef = useRef<BootState>('idle');
  /** queue/index 的 ref 鏡像：撤銷恢復等非同步流程需要讀取最新值，避免閉包過期 */
  const queueRef = useRef<ClassifyItem[]>([]);
  const indexRef = useRef(0);
  /** 已載入素材在目前排序中的原始位置，包含已分類或略過的項目。 */
  const positionsRef = useRef<Map<string, number>>(new Map());
  const actionLockRef = useRef(false);
  /** 翻頁鎖：loading state 在同一 tick 內可能過期，以 ref 確保不重入 */
  const loadMoreLockRef = useRef(false);

  const setBootState = useCallback((b: BootState) => {
    bootRef.current = b;
    setBoot(b);
  }, []);

  /**
   * 開啟一個工作：新建（寫入 sessions 列）或接手既有（恢復決定）。
   * 首屏持續翻頁直到湊滿一批未處理照片，恢復時已決定的會被跳過。
   */
  const startSession = useCallback(
    async (
      src: SourceAlbum,
      order: SortOrder,
      opts?: { existingId?: string; preloaded?: DecisionRow[] },
    ): Promise<void> => {
      const req = ++reqIdRef.current;
      sourceRef.current = src;
      sortOrderRef.current = order;
      setSourceState(src);
      setSortOrderState(order);
      setLoading(true);
      setReloading(true);
      setTotalCount(null);
      setTotalCountResolved(false);
      void getPhotoCount(src)
        .then((count) => {
          if (req === reqIdRef.current) {
            setTotalCount(count);
            setTotalCountResolved(true);
          }
        })
        .catch(() => {
          // 總數查詢失敗時仍用已載入張數顯示進度，不影響照片整理。
          if (req === reqIdRef.current) setTotalCountResolved(true);
        });
      try {
        let sid = opts?.existingId;
        if (!sid) {
          sid = newSessionId();
          await db.runAsync(
            'INSERT INTO sessions (id, source_album_id, source_album_title, sort_order, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            sid,
            src.id,
            src.title,
            order,
            'open',
            Date.now(),
          );
        } else {
          // 同一工作內切換來源/排序：只更新欄位讓下次恢復沿用最新設定，
          // 既有分類紀錄全數保留，已分照片不會重新出現在待處理列。
          await db.runAsync(
            'UPDATE sessions SET source_album_id = ?, source_album_title = ?, sort_order = ? WHERE id = ?',
            src.id,
            src.title,
            order,
            sid,
          );
        }
        if (req !== reqIdRef.current) return;
        sessionRef.current = sid;
        setSessionId(sid);

        const pre = opts?.preloaded ?? [];
        const map = new Map<string, Decision>();
        const hist: { id: string; skipped: boolean }[] = [];
        for (const r of pre) {
          map.set(r.asset_id, toDecision(r));
          // skip 的 applied=1 代表「不需套用系統變更」，仍可撤銷；
          // 只有已套用的分類或刪除決定才從撤銷歷史排除。
          if (r.action === 'skip' || !(r.applied ?? 0)) {
            hist.push({ id: r.asset_id, skipped: r.action === 'skip' });
          }
        }
        historyRef.current = hist;
        setCanUndo(hist.length > 0);
        setDecisions(map);
        setIndex(0);
        indexRef.current = 0;

        void loadTargetsRef.current(src.id);

        const decidedIds = new Set(map.keys());
        const acc: ClassifyItem[] = [];
        const queuedIds = new Set<string>();
        const nextPositions = new Map<string, number>();
        let offset = 0;
        let more = true;
        while (acc.length < FIRST_BATCH && more) {
          // 單頁讀取失敗（來源相簿被刪、權限異動）就停在這裡：
          // 有拿到幾張就顯示幾張，寧可顯示空頁也不讓啟動卡死。
          let page;
          try {
            page = await getPhotoPage(src, offset, order, PAGE_SIZE);
          } catch {
            more = false;
            break;
          }
          if (req !== reqIdRef.current) return;
          const pageStart = offset;
          // offset 以原始素材數累加：getUri 失敗被略過的張數也要計入，
          // 否則下一頁會從中間重抓，產生重複照片。
          offset += page.fetched;
          more = page.hasMore;
          for (let i = 0; i < page.items.length; i += 1) {
            const it = page.items[i];
            if (!nextPositions.has(it.assetId)) nextPositions.set(it.assetId, pageStart + (it.sourceIndex ?? i) + 1);
            if (!decidedIds.has(it.assetId) && !queuedIds.has(it.assetId)) {
              acc.push(it);
              queuedIds.add(it.assetId);
            }
          }
          if (page.fetched === 0) break;
        }
        if (req !== reqIdRef.current) return;
        positionsRef.current = nextPositions;
        setPositions(nextPositions);
        offsetRef.current = offset;
        setLoadedCount(offset);
        queueRef.current = acc;
        setQueue(acc);
        setHasMore(more);
        setBootState('ready');
      } catch {
        if (req !== reqIdRef.current) return;
        // 兜底：建工作失敗（DB 寫入失敗等）也不卡在 loading，
        // 給空佇列讓畫面可用（顯示「沒有更多照片了」而非無限轉圈）。
        offsetRef.current = 0;
        positionsRef.current = new Map();
        setPositions(new Map());
        setLoadedCount(0);
        queueRef.current = [];
        setQueue([]);
        setHasMore(false);
        setBootState('ready');
      } finally {
        if (req === reqIdRef.current) {
          setLoading(false);
          setReloading(false);
        }
      }
    },
    [db, setBootState],
  );

  /** 取得權限後由分類頁呼叫一次：有未完成工作就讓使用者選擇，否則直接開新工作 */
  const startBoot = useCallback(async () => {
    if (bootRef.current !== 'idle') return;
    setBootState('checking');
    try {
      await abandonEmptySessions(db);
      const latest = await getLatestOpenSession(db);
      if (latest && latest.decision_count > 0) {
        setPendingResume({
          sessionId: latest.id,
          sourceTitle: latest.source_album_title,
          processed: latest.decision_count,
          trash: latest.trash_count,
          createdAt: latest.created_at,
        });
        setBootState('choice');
        return;
      }
    } catch {
      // 查詢失敗就當作無進度，直接開新工作
    }
    await startSession(DEFAULT_SOURCE, 'newest');
  }, [db, setBootState, startSession]);

  const chooseResume = useCallback(async () => {
    const p = pendingResume;
    if (!p) {
      await startSession(DEFAULT_SOURCE, 'newest');
      return;
    }
    try {
      const row = await getSessionRow(db, p.sessionId);
      if (!row) {
        setPendingResume(null);
        await startSession(DEFAULT_SOURCE, 'newest');
        return;
      }
      const rows = await getSessionDecisions(db, p.sessionId);
      setPendingResume(null);
      const isBadDcim = isRootDcim(row.source_album_title);
      await startSession(
        isBadDcim ? DEFAULT_SOURCE : { id: row.source_album_id, title: row.source_album_title },
        row.sort_order === 'oldest' ? 'oldest' : 'newest',
        { existingId: p.sessionId, preloaded: rows },
      );
    } catch {
      // 恢復失敗（紀錄損毀等）：捨棄殘留選擇，直接開新工作，不卡在選擇頁
      setPendingResume(null);
      await startSession(DEFAULT_SOURCE, 'newest');
    }
  }, [db, pendingResume, startSession]);

  const chooseFresh = useCallback(async () => {
    try {
      if (pendingResume) {
        await abandonSession(db, pendingResume.sessionId);
      }
    } catch {
      // 捨棄舊工作失敗不阻斷：繼續開新工作
    }
    setPendingResume(null);
    await startSession(DEFAULT_SOURCE, 'newest');
  }, [db, pendingResume, startSession]);

  const resumeSession = useCallback(
    async (id: string): Promise<boolean> => {
      const row = await getSessionRow(db, id);
      if (!row) return false;
      const rows = await getSessionDecisions(db, id);
      setPendingResume(null);
      const isBadDcim = isRootDcim(row.source_album_title);
      await startSession(
        isBadDcim ? DEFAULT_SOURCE : { id: row.source_album_id, title: row.source_album_title },
        row.sort_order === 'oldest' ? 'oldest' : 'newest',
        { existingId: id, preloaded: rows },
      );
      return true;
    },
    [db, startSession],
  );

  const restartFresh = useCallback(async () => {
    await startSession(sourceRef.current, sortOrderRef.current);
  }, [startSession]);

  const setSource = useCallback(
    (s: SourceAlbum) => {
      if (bootRef.current !== 'ready') return;
      // 帶著原工作與既有決定重建待處理列：已分照片不會重新出現，計數不會歸零
      void startSession(s, sortOrderRef.current, {
        existingId: sessionRef.current ?? undefined,
        preloaded: toDecisionRows(decisions),
      });
    },
    [startSession, decisions],
  );

  const setSortOrder = useCallback(
    (o: SortOrder) => {
      if (bootRef.current !== 'ready') return;
      // 帶著原工作與既有決定重建待處理列：已分照片不會重新出現，計數不會歸零
      void startSession(sourceRef.current, o, {
        existingId: sessionRef.current ?? undefined,
        preloaded: toDecisionRows(decisions),
      });
    },
    [startSession, decisions],
  );

  const loadMore = useCallback(async () => {
    if (loadMoreLockRef.current || !hasMore) return;
    loadMoreLockRef.current = true;
    setLoading(true);
    const req = reqIdRef.current;
    try {
      const page = await getPhotoPage(sourceRef.current, offsetRef.current, sortOrderRef.current, PAGE_SIZE);
      // 等待期間已切換工作（換來源/換排序/重開）：過期分頁一律丟棄，
      // 否則舊排序的照片會被附加到新佇列、offset 也會被重複累加。
      if (req !== reqIdRef.current) return;
      const pageStart = offsetRef.current;
      const decided = new Set(decisions.keys());
      const queued = new Set(queueRef.current.map((it) => it.assetId));
      const nextPositions = new Map(positionsRef.current);
      const fresh: ClassifyItem[] = [];
      for (let i = 0; i < page.items.length; i += 1) {
        const item = page.items[i];
        if (!nextPositions.has(item.assetId)) nextPositions.set(item.assetId, pageStart + (item.sourceIndex ?? i) + 1);
        if (!decided.has(item.assetId) && !queued.has(item.assetId)) {
          fresh.push(item);
          queued.add(item.assetId);
        }
      }
      positionsRef.current = nextPositions;
      setPositions(nextPositions);
      offsetRef.current += page.fetched;
      setLoadedCount(offsetRef.current);
      const next = [...queueRef.current, ...fresh];
      queueRef.current = next;
      setQueue(next);
      setHasMore(page.hasMore);
    } catch {
      // 翻頁失敗不斷線：保持現有佇列，使用者仍可分類已載入的照片
    } finally {
      loadMoreLockRef.current = false;
      if (req === reqIdRef.current) setLoading(false);
    }
  }, [decisions, hasMore]);

  const refreshCurrentAsset = useCallback(async (): Promise<'available' | 'missing' | 'none'> => {
    const current = queueRef.current[indexRef.current];
    if (!current) return 'none';
    const latest = await getItemById(current.assetId).catch(() => null);
    if (latest) {
      const next = [...queueRef.current];
      next[indexRef.current] = latest;
      queueRef.current = next;
      setQueue(next);
      return 'available';
    }

    // 外部檢視器已刪除這張照片：從待處理列移除，索引留在原位以顯示下一張。
    const next = [...queueRef.current];
    next.splice(indexRef.current, 1);
    queueRef.current = next;
    setQueue(next);
    return 'missing';
  }, []);

  /** 每次分類立即寫入 SQLite（規格 4.1 自動保存），回傳是否成功 */
  const classifyCurrent = useCallback(
    async (action: DecisionAction, targetId?: string): Promise<boolean> => {
      if (actionLockRef.current) return false;
      const item = queueRef.current[indexRef.current];
      const sid = sessionRef.current;
      if (!item || !sid) return false;
      actionLockRef.current = true;
      try {
        // 已結案的工作若被繼續分類（使用者從檢查頁直接返回），先重開為 open，
        // 避免新決定寫入 finished 工作導致重啟後無法恢復。
        try {
          await db.runAsync(
            "UPDATE sessions SET status = 'open', finished_at = NULL WHERE id = ? AND status = 'finished'",
            sid,
          );
        } catch {
          // 重開失敗不阻斷分類，寫入本身仍可成功
        }
        if (action === 'album') {
          const tid = targetId ?? selectedTargetIdRef.current;
          const target = targetsRef.current.find((t) => t.id === tid);
          if (!target) return false;
          const decision: Decision = {
            assetId: item.assetId,
            action: 'album',
            targetAlbumId: target.id,
            targetAlbumTitle: target.title,
            uri: item.uri,
            width: item.width,
            height: item.height,
            applied: false,
            failed: 0,
            lastError: null,
          };
          await db.runAsync(
            `INSERT INTO decisions (session_id, asset_id, action, target_album_id, target_album_title, created_at, uri, width, height)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(session_id, asset_id) DO UPDATE SET action=excluded.action, target_album_id=excluded.target_album_id, target_album_title=excluded.target_album_title, uri=excluded.uri, width=excluded.width, height=excluded.height`,
            sid,
            item.assetId,
            'album',
            target.id,
            target.title,
            Date.now(),
            item.uri,
            item.width,
            item.height,
          );
          setDecisions((prev) => new Map(prev).set(item.assetId, decision));
          historyRef.current.push({ id: item.assetId, skipped: false });
          setCanUndo(true);
          indexRef.current += 1;
          setIndex(indexRef.current);
          return true;
        }
        const decision: Decision = {
          assetId: item.assetId,
          action: 'trash',
          targetAlbumId: null,
          targetAlbumTitle: null,
          uri: item.uri,
          width: item.width,
          height: item.height,
          applied: false,
          failed: 0,
          lastError: null,
        };
        await db.runAsync(
          `INSERT INTO decisions (session_id, asset_id, action, target_album_id, target_album_title, created_at, uri, width, height)
           VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?)
           ON CONFLICT(session_id, asset_id) DO UPDATE SET action='trash', target_album_id=NULL, target_album_title=NULL, uri=excluded.uri, width=excluded.width, height=excluded.height`,
          sid,
          item.assetId,
          'trash',
          Date.now(),
          item.uri,
          item.width,
          item.height,
        );
        setDecisions((prev) => new Map(prev).set(item.assetId, decision));
        historyRef.current.push({ id: item.assetId, skipped: false });
        setCanUndo(true);
        indexRef.current += 1;
        setIndex(indexRef.current);
        return true;
      } finally {
        actionLockRef.current = false;
      }
    },
    [db],
  );

  const skipCurrent = useCallback(async (): Promise<boolean> => {
    if (actionLockRef.current) return false;
    const item = queueRef.current[indexRef.current];
    const sid = sessionRef.current;
    if (!item || !sid) return false;
    actionLockRef.current = true;
    try {
      await db.runAsync(
        `INSERT INTO decisions (session_id, asset_id, action, target_album_id, target_album_title, created_at, applied, uri, width, height)
         VALUES (?, ?, 'skip', NULL, NULL, ?, 1, ?, ?, ?)
         ON CONFLICT(session_id, asset_id) DO UPDATE SET action='skip', target_album_id=NULL, target_album_title=NULL, applied=1, uri=excluded.uri, width=excluded.width, height=excluded.height`,
        sid,
        item.assetId,
        Date.now(),
        item.uri,
        item.width,
        item.height,
      );
      setDecisions((prev) => new Map(prev).set(item.assetId, {
        assetId: item.assetId,
        action: 'skip',
        targetAlbumId: null,
        targetAlbumTitle: null,
        uri: item.uri,
        width: item.width,
        height: item.height,
        applied: true,
        failed: 0,
        lastError: null,
      }));
      historyRef.current.push({ id: item.assetId, skipped: true });
      setCanUndo(true);
      indexRef.current += 1;
      setIndex(indexRef.current);
      return true;
    } finally {
      actionLockRef.current = false;
    }
  }, [db]);

  const undo = useCallback(async () => {
    if (actionLockRef.current) return;
    const last = historyRef.current.pop();
    setCanUndo(historyRef.current.length > 0);
    const sid = sessionRef.current;
    if (!last || !sid) return;
    actionLockRef.current = true;
    try {
      // 略過會留下不套用的 skip 紀錄；撤銷時刪除紀錄並把照片放回佇列。
      // 已套用不可撤銷（歷史鏈理論上只含未套用，此為雙保險）
      if (last.skipped) {
        await db.runAsync("DELETE FROM decisions WHERE session_id = ? AND asset_id = ? AND action = 'skip'", sid, last.id);
      } else {
        await db.runAsync('DELETE FROM decisions WHERE session_id = ? AND asset_id = ? AND applied = 0', sid, last.id);
      }
      setDecisions((prev) => {
        const next = new Map(prev);
        next.delete(last.id);
        return next;
      });
      // 被撤銷的照片若不在目前 queue（常見於恢復後），把它取回插到目前位置；
      // 若已在 queue（如正常流程），只需退回 index。取不回則單純取消決定。
      const exists = queueRef.current.some((q) => q.assetId === last.id);
      if (!exists) {
        const restored = await getItemById(last.id).catch(() => null);
        if (restored) {
          const at = Math.min(indexRef.current, queueRef.current.length);
          const next = [...queueRef.current];
          next.splice(at, 0, restored);
          queueRef.current = next;
          setQueue(next);
          return;
        }
      }
      indexRef.current = Math.max(0, indexRef.current - 1);
      setIndex(indexRef.current);
    } finally {
      actionLockRef.current = false;
    }
  }, [db]);

  const updateDecisions = useCallback(
    async (assetIds: string[], patch: { action: DecisionAction; targetAlbumId?: string | null }) => {
      const sid = sessionRef.current;
      if (!sid || assetIds.length === 0) return;
      let tid: string | null = null;
      let ttitle: string | null = null;
      if (patch.action === 'album') {
        const t = targetsRef.current.find((x) => x.id === patch.targetAlbumId);
        if (!t) return;
        tid = t.id;
        ttitle = t.title;
      }
      const placeholders = assetIds.map(() => '?').join(',');
      await db.runAsync(
        `UPDATE decisions SET action = ?, target_album_id = ?, target_album_title = ? WHERE session_id = ? AND applied = 0 AND asset_id IN (${placeholders})`,
        patch.action,
        tid,
        ttitle,
        sid,
        ...assetIds,
      );
      const gone = new Set(assetIds);
      historyRef.current = historyRef.current.filter((h) => !gone.has(h.id));
      setCanUndo(historyRef.current.length > 0);
      setDecisions((prev) => {
        const next = new Map(prev);
        for (const id of assetIds) {
          const cur = next.get(id);
          if (cur && !cur.applied) next.set(id, { ...cur, action: patch.action, targetAlbumId: tid, targetAlbumTitle: ttitle });
        }
        return next;
      });
    },
    [db],
  );

  const removeDecisions = useCallback(
    async (assetIds: string[]) => {
      const sid = sessionRef.current;
      if (!sid || assetIds.length === 0) return;
      // 已套用不可移除：先過濾，剩餘才進 DB 與待處理列
      const removableIds = assetIds.filter((id) => !decisions.get(id)?.applied);
      if (removableIds.length === 0) return;
      const placeholders = removableIds.map(() => '?').join(',');
      await db.runAsync(
        `DELETE FROM decisions WHERE session_id = ? AND applied = 0 AND asset_id IN (${placeholders})`,
        sid,
        ...removableIds,
      );
      const gone = new Set(removableIds);
      historyRef.current = historyRef.current.filter((h) => !gone.has(h.id));
      setCanUndo(historyRef.current.length > 0);
      setDecisions((prev) => {
        const next = new Map(prev);
        for (const id of removableIds) next.delete(id);
        return next;
      });
      // 回到待處理：插回目前分類位置，返回即可繼續分
      const restored = (
        await Promise.all(removableIds.map((id) => getItemById(id).catch(() => null)))
      ).filter((x): x is ClassifyItem => x !== null);
      if (restored.length > 0) {
        const at = Math.min(indexRef.current, queueRef.current.length);
        const next = [...queueRef.current];
        next.splice(at, 0, ...restored);
        queueRef.current = next;
        setQueue(next);
      }
    },
    [db, decisions],
  );

  const backfillMissingUris = useCallback(async () => {
    const sid = sessionRef.current;
    if (!sid) return;
    // 舊版本把 file:// 位置寫入決定列；改用可重新查詢的資產 URI，避免檔案搬動後縮圖失效。
    const needsRefresh = [...decisions.values()].filter((d) =>
      !d.uri || ((d.assetId.startsWith('content://') || d.assetId.startsWith('ph://')) && d.uri !== d.assetId),
    );
    if (needsRefresh.length === 0) return;
    const next = new Map(decisions);
    for (const d of needsRefresh) {
      const got = await getItemById(d.assetId).catch(() => null);
      if (got) {
        await db.runAsync(
          'UPDATE decisions SET uri = ?, width = ?, height = ? WHERE session_id = ? AND asset_id = ?',
          got.uri,
          got.width,
          got.height,
          sid,
          d.assetId,
        );
        next.set(d.assetId, { ...d, uri: got.uri, width: got.width, height: got.height });
      } else if (!d.uri) {
        // 保留仍有舊 URI 的決定；權限或索引暫時不可用時不刪使用者資料。
        await db.runAsync('DELETE FROM decisions WHERE session_id = ? AND asset_id = ? AND applied = 0', sid, d.assetId);
        next.delete(d.assetId);
        historyRef.current = historyRef.current.filter((h) => h.id !== d.assetId);
      }
    }
    setDecisions(next);
  }, [db, decisions]);

  /** 從 DB 重建 decisions 鏡像（套用後同步 applied/failed） */
  const reloadDecisions = useCallback(async () => {
    const sid = sessionRef.current;
    if (!sid) return;
    const rows = await getSessionDecisions(db, sid);
    const next = new Map<string, Decision>();
    for (const r of rows) next.set(r.asset_id, toDecision(r));
    setDecisions(next);
  }, [db]);

  const runApply = useCallback(
    async (opts: RunApplyOpts): Promise<ApplyResult> => {
      const sid = sessionRef.current;
      if (!sid) return { appliedAlbum: 0, appliedTrash: 0, pendingCount: 0 };
      const result = await runApplyPipeline(db, sid, opts);
      await reloadDecisions();
      // 套用後凍結撤銷：已套用不可逆，未套用的歷史順序亦已失真
      historyRef.current = [];
      setCanUndo(false);
      return result;
    },
    [db, reloadDecisions],
  );

  const value = useMemo<SessionState>(() => {
    const current = queue[index] ?? null;
    const processedCount = decisions.size;
    const trashCount = [...decisions.values()].filter((d) => d.action === 'trash').length;
    const currentPosition = current ? positions.get(current.assetId) : undefined;
    const visiblePosition = currentPosition ?? (current ? Math.min(index + 1, loadedCount) : loadedCount);
    return {
      boot,
      pendingResume,
      startBoot,
      chooseResume,
      chooseFresh,
      resumeSession,
      restartFresh,
      sessionId,
      source,
      sortOrder,
      queue,
      index,
      current,
      positionLabel: !totalCountResolved
        ? `${visiblePosition} / …`
        : totalCount === null
          ? loadedCount === 0
            ? '0 / 0'
            : `${visiblePosition} / ${loadedCount}${hasMore ? '+' : ''}`
          : `${visiblePosition} / ${totalCount}`,
      hasMore,
      loading,
      reloading,
      limitedAccess,
      decisions,
      trashCount,
      processedCount,
      canUndo,
      setSource,
      setSortOrder,
      setLimitedAccess,
      refreshCurrentAsset,
      classifyCurrent,
      skipCurrent,
      undo,
      loadMore,
      updateDecisions,
      removeDecisions,
      backfillMissingUris,
      runApply,
      reloadDecisions,
    };
  }, [
    queue,
    index,
    loadedCount,
    totalCount,
    totalCountResolved,
    positions,
    hasMore,
    decisions,
    boot,
    pendingResume,
    startBoot,
    chooseResume,
    chooseFresh,
    resumeSession,
    restartFresh,
    sessionId,
    source,
    sortOrder,
    loading,
    reloading,
    limitedAccess,
    canUndo,
    setSource,
    setSortOrder,
    setLimitedAccess,
    refreshCurrentAsset,
    classifyCurrent,
    skipCurrent,
    undo,
    loadMore,
    updateDecisions,
    removeDecisions,
    backfillMissingUris,
    runApply,
    reloadDecisions,
  ]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within SessionProvider');
  return ctx;
}
