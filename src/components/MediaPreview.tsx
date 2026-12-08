import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image as RNImage, PixelRatio, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useTheme } from '@/lib/theme';
import { useTranslation } from '@/hooks/useTranslation';
import type { ClassifyItem } from '@/types';

/** 渲染階段狀態，用於多層自癒備援 */
export type RenderStage = 'expo-primary' | 'expo-fallback' | 'native-primary' | 'native-fallback' | 'exhausted';

function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return '';
  const totalSecs = Math.round(ms / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * 圖片多階段載入自癒狀態機：
 * 1. expo-primary 失敗 -> 嘗試 expo-fallback（例如切換 content:// 或 file://）。
 * 2. expo-fallback 失敗（或無 fallbackUri）-> 切換到 native-primary（React Native 原生 Fresco 解碼引擎）。
 * 3. native-primary 失敗 -> 切換到 native-fallback 或顯示失敗狀態。
 * 4. native-fallback 失敗 -> 顯示失敗狀態，等待使用者點按重試。
 */
export function useMediaLoadStage(item: ClassifyItem | null) {
  const [stageState, setStageState] = useState<{ id: string; stage: RenderStage }>({
    id: '',
    stage: 'expo-primary',
  });

  const stage = stageState.id === item?.assetId ? stageState.stage : 'expo-primary';

  const activeUri = useMemo(() => {
    if (!item) return '';
    if (stage === 'expo-fallback' || stage === 'native-fallback') {
      return item.fallbackUri || item.uri;
    }
    return item.uri;
  }, [item, stage]);

  const itemId = item?.assetId;
  const fallbackUri = item?.fallbackUri;
  const primaryUri = item?.uri;

  const handleLoadError = useCallback(
    (failedStage: RenderStage) => {
      const id = itemId ?? '';
      if (!id) return;
      setStageState((prev) => {
        const currentStage = prev.id === id ? prev.stage : 'expo-primary';
        // 舊 URI 的延遲錯誤事件不可覆蓋目前階段。
        if (currentStage !== failedStage) return prev;

        const hasFallback = Boolean(fallbackUri && fallbackUri !== primaryUri);
        let nextStage: RenderStage;
        switch (currentStage) {
          case 'expo-primary':
            nextStage = hasFallback ? 'expo-fallback' : 'native-primary';
            break;
          case 'expo-fallback':
            nextStage = 'native-primary';
            break;
          case 'native-primary':
            nextStage = hasFallback ? 'native-fallback' : 'exhausted';
            break;
          default:
            nextStage = 'exhausted';
        }
        return { id, stage: nextStage };
      });
    },
    [itemId, fallbackUri, primaryUri],
  );

  const retryLoad = useCallback(() => {
    if (!itemId) return;
    setStageState({ id: itemId, stage: 'expo-primary' });
  }, [itemId]);

  return { stage, activeUri, handleLoadError, retryLoad };
}

export function VideoPreview({
  uri,
  width,
  height,
  controls,
  playing = true,
  muted = false,
}: {
  uri: string;
  width: number;
  height: number;
  controls: boolean;
  playing?: boolean;
  muted?: boolean;
}) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = muted;
    if (playing) {
      p.play();
    } else {
      p.pause();
    }
  });

  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    if (playing) {
      player.play();
    } else {
      player.pause();
    }
  }, [player, playing]);

  return <VideoView player={player} style={{ width, height, borderRadius: 12 }} contentFit="contain" nativeControls={controls} />;
}

interface MediaPreviewProps {
  item: ClassifyItem;
  width: number;
  height: number;
  stage: RenderStage;
  activeUri: string;
  onLoadError: (failedStage: RenderStage) => void;
  videoPlaying?: boolean;
  videoMuted?: boolean;
}

/**
 * 照片／影片媒體預覽元件：
 * 圖片依 RenderStage 執行四階段降級渲染，影片以靜音循環 VideoPreview 呈現並疊加長度徽章。
 */
export function MediaPreview({
  item,
  width,
  height,
  stage,
  activeUri,
  onLoadError,
  videoPlaying = true,
  videoMuted = false,
}: MediaPreviewProps) {
  const { bg, muted } = useTheme();
  const { t } = useTranslation();

  const pixelRatio = Math.min(PixelRatio.get(), 2);
  const sampleW = Math.max(1, Math.round(width * pixelRatio));
  const sampleH = Math.max(1, Math.round(height * pixelRatio));
  const isNativeFallback = stage === 'native-primary' || stage === 'native-fallback';

  return (
    <>
      {item.mediaType === 'video' ? (
        <VideoPreview
          uri={activeUri}
          width={width}
          height={height}
          controls={false}
          playing={videoPlaying}
          muted={videoMuted}
        />
      ) : stage === 'exhausted' ? (
        <View style={[styles.loadFailed, { width, height, backgroundColor: bg }]}>
          <Text style={{ color: muted, textAlign: 'center' }}>{t('classifyPhoto.loadFailed')}</Text>
        </View>
      ) : isNativeFallback ? (
        <RNImage
          key={`native-${item.assetId}:${activeUri}:${stage}`}
          source={{ uri: activeUri }}
          style={{ width, height, borderRadius: 12 }}
          resizeMode="contain"
          onError={() => onLoadError(stage)}
        />
      ) : (
        <Image
          key={`expo-${item.assetId}:${activeUri}:${stage}`}
          source={{
            uri: activeUri,
            width: sampleW,
            height: sampleH,
          }}
          style={{ width, height, borderRadius: 12 }}
          contentFit="contain"
          priority="high"
          transition={0}
          recyclingKey={`${item.assetId}:${activeUri}:${stage}`}
          cachePolicy="memory-disk"
          onError={() => onLoadError(stage)}
        />
      )}
      {item.mediaType === 'video' ? (
        <View style={styles.videoBadge}>
          <Text style={styles.videoBadgeText}>
            {t('common.videoBadge')}{item.duration ? ` ${formatDuration(item.duration)}` : ''}
          </Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  videoBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    zIndex: 5,
  },
  videoBadgeText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  loadFailed: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    padding: 24,
  },
});
