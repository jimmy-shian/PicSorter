import { useCallback, useEffect, useRef, useState } from 'react';
import { useNativeAd } from 'react-native-google-mobile-ads';
import { useAdBypass } from '@/lib/ad-bypass';
import { initMobileAds, isMobileAdsInitialized } from '@/lib/ads';

/** 統一倒數長度（秒） */
export const DEFAULT_AD_DURATION = 5;
/** 廣告載入逾時上限（毫秒） */
const DEFAULT_LOAD_TIMEOUT_MS = 3000;
/** 後門略過：5 秒內累計 5 次點擊 */
const BACKDOOR_WINDOW_MS = 5000;
const BACKDOOR_CLICKS = 5;

export interface UseTimedNativeAdOptions {
  adUnitId: string | null | undefined;
  visible: boolean;
  onClose: () => void;
  /** true：未顯示時預先載入（如里程碑廣告）；false：僅在 visible 時載入（如開場廣告） */
  preload?: boolean;
  durationSeconds?: number;
  loadTimeoutMs?: number;
}

/**
 * 整合原生進階廣告載入、3 秒載入逾時、5 秒自動倒數關閉、
 * closeOnce 防重複關閉，以及 5 秒內連點 5 次的後門略過。
 */
export function useTimedNativeAd({
  adUnitId,
  visible,
  onClose,
  preload = false,
  durationSeconds = DEFAULT_AD_DURATION,
  loadTimeoutMs = DEFAULT_LOAD_TIMEOUT_MS,
}: UseTimedNativeAdOptions) {
  const { bypassed, ready, enableBypass } = useAdBypass();
  const [adsReady, setAdsReady] = useState(() => isMobileAdsInitialized());
  const [prevVisible, setPrevVisible] = useState(visible);
  const [countdown, setCountdown] = useState(durationSeconds);
  const [loadWaitTimedOut, setLoadWaitTimedOut] = useState(false);
  const [retryPhase, setRetryPhase] = useState<'idle' | 'queued' | 'loading' | 'done'>('idle');
  const clickTimestampsRef = useRef<number[]>([]);
  const closedRef = useRef(false);
  const onCloseRef = useRef(onClose);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    setLoadWaitTimedOut(false);
    setRetryPhase('idle');
  }

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const closeOnce = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    onCloseRef.current();
  }, []);

  useEffect(() => {
    if (adsReady) return;
    let active = true;
    void initMobileAds().then(() => {
      if (active) setAdsReady(true);
    });
    return () => {
      active = false;
    };
  }, [adsReady]);

  const hasNativeUnit = typeof adUnitId === 'string' && adUnitId.startsWith('ca-app-pub-');
  const autoLoad = preload ? ready && adsReady && !bypassed : ready && adsReady && !bypassed && visible;

  const { status, nativeAd, retry } = useNativeAd({
    adUnitId: hasNativeUnit ? adUnitId : null,
    autoLoad,
  });

  if (
    ready &&
    visible &&
    !bypassed &&
    hasNativeUnit &&
    preload &&
    retryPhase === 'idle' &&
    (status === 'error' || status === 'no-fill')
  ) {
    setRetryPhase('queued');
    setLoadWaitTimedOut(false);
  } else if (retryPhase === 'queued' && status === 'loading') {
    setRetryPhase('loading');
  } else if (retryPhase === 'loading' && status !== 'loading') {
    setRetryPhase('done');
  }

  // 後門略過：5 秒內累計 5 次點擊
  const handleBackdoorTap = useCallback(async () => {
    const now = Date.now();
    const recent = [...clickTimestampsRef.current.filter((ts) => now - ts <= BACKDOOR_WINDOW_MS), now];
    clickTimestampsRef.current = recent;

    if (recent.length >= BACKDOOR_CLICKS) {
      try {
        await enableBypass();
      } catch (error) {
        console.warn('Failed to persist ad bypass preference:', error);
      } finally {
        closeOnce();
      }
    }
  }, [closeOnce, enableBypass]);

  useEffect(() => {
    if (retryPhase === 'queued') {
      retry();
    }
  }, [retryPhase, retry]);

  const waitingForLoad =
    hasNativeUnit && (!adsReady || status === 'loading' || (autoLoad && status === 'idle') || retryPhase === 'queued');

  useEffect(() => {
    if (!ready || !visible || bypassed || !waitingForLoad) return;
    const timer = setTimeout(() => setLoadWaitTimedOut(true), loadTimeoutMs);
    return () => clearTimeout(timer);
  }, [ready, visible, bypassed, waitingForLoad, loadTimeoutMs]);

  const canStartCountdown = ready && visible && !bypassed && (!waitingForLoad || loadWaitTimedOut);

  useEffect(() => {
    if (!ready) return;
    if (!visible || bypassed) {
      if (bypassed && visible) closeOnce();
      return;
    }
    if (!canStartCountdown) return;

    let active = true;
    let remaining = durationSeconds;
    const timer = setInterval(() => {
      remaining -= 1;
      if (active) {
        setCountdown(Math.max(0, remaining));
      }
      if (remaining <= 0) {
        clearInterval(timer);
        // 原生廣告渲染在版位內（非全螢幕蓋版），倒數結束直接關閉；no-fill 也一樣
        if (active) closeOnce();
      }
    }, 1000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [visible, closeOnce, ready, bypassed, canStartCountdown, durationSeconds]);

  const showNative = status === 'loaded' && nativeAd !== null;

  return {
    bypassed,
    ready,
    status,
    nativeAd,
    showNative,
    countdown,
    durationSeconds,
    handleBackdoorTap,
    closeOnce,
  };
}
