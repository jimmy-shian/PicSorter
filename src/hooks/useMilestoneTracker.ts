import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import {
  clearLegacyMilestonePrefs,
  evaluateSessionMilestone,
  loadSessionMilestoneWatermark,
  resolveSessionBaseline,
  saveSessionMilestoneWatermark,
} from '@/lib/milestone';

interface HydratedSession {
  sessionId: string;
  watermark: number;
  needsSave: boolean;
}

interface ActiveMilestoneModal {
  sessionId: string;
  count: number;
}

export function useMilestoneTracker(sessionId: string | null, processedCount: number) {
  const db = useSQLiteContext();
  const [hydrated, setHydrated] = useState<HydratedSession | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveMilestoneModal | null>(null);
  const processedCountRef = useRef(processedCount);
  const legacyCleanedRef = useRef(false);

  useLayoutEffect(() => {
    processedCountRef.current = processedCount;
  }, [processedCount]);

  useEffect(() => {
    if (legacyCleanedRef.current) return;
    legacyCleanedRef.current = true;
    void clearLegacyMilestonePrefs(db).catch(() => {});
  }, [db]);

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    const entryCount = processedCountRef.current;

    const applyHydrated = (savedWatermark: number) => {
      if (!active) return;
      const baseline = resolveSessionBaseline(entryCount, savedWatermark);
      const evaluation = evaluateSessionMilestone(processedCountRef.current, baseline);
      if (evaluation.triggered) {
        setHydrated({ sessionId, watermark: evaluation.nextMilestone, needsSave: true });
        setActiveModal({ sessionId, count: evaluation.nextMilestone });
      } else {
        setHydrated({ sessionId, watermark: baseline, needsSave: false });
      }
    };

    void loadSessionMilestoneWatermark(db, sessionId)
      .then(applyHydrated)
      .catch(() => applyHydrated(0));

    return () => {
      active = false;
    };
  }, [db, sessionId]);

  if (sessionId && hydrated && hydrated.sessionId === sessionId) {
    const evaluation = evaluateSessionMilestone(processedCount, hydrated.watermark);
    if (evaluation.triggered) {
      setHydrated({ sessionId, watermark: evaluation.nextMilestone, needsSave: true });
      setActiveModal({ sessionId, count: evaluation.nextMilestone });
    }
  }

  useEffect(() => {
    if (!hydrated || !hydrated.needsSave || hydrated.watermark <= 0) return;
    void saveSessionMilestoneWatermark(db, hydrated.sessionId, hydrated.watermark).catch(() => {});
  }, [db, hydrated]);

  const dismissMilestone = useCallback(() => {
    setActiveModal(null);
  }, []);

  const isCurrentModal = activeModal !== null && activeModal.sessionId === sessionId;

  return {
    sortedCount: isCurrentModal ? activeModal.count : 0,
    milestoneVisible: isCurrentModal,
    dismissMilestone,
  };
}
