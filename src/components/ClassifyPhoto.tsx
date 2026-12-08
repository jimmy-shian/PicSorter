import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '@/lib/theme';
import { useTranslation } from '@/hooks/useTranslation';
import { computeSimulatedDrag, resolveSwipePhysics } from '@/lib/swipe-physics';
import type { ClassifyItem, GestureAction, GestureSettings, SwipeSpeed } from '@/types';
import { ArrowCircle, PauseIcon, PlayIcon, VolumeOffIcon, VolumeOnIcon } from '@/components/GestureIcons';
import { MediaPreview, useMediaLoadStage } from '@/components/MediaPreview';
import { openSystemPhotoViewer } from '@/lib/system-viewer';

const FLY_DISTANCE = 680;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;
const ZOOM_ACTIVE_THRESHOLD = 1.05;

export interface DragPoint {
  x: number;
  y: number;
}

interface Props {
  item: ClassifyItem | null;
  targetTitle: string | null;
  /** 下滑目標名稱：下滑手勢現為分類（非查看），提示用 */
  downTargetTitle?: string | null;
  canSwipeUp: boolean;
  gestureSettings?: GestureSettings;
  swipeSpeed?: SwipeSpeed;
  highSensitivity?: boolean;
  videoMuted?: boolean;
  onToggleVideoMuted?: () => void;
  onSwipeUp: () => void;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  onSwipeDown?: () => void;
  onTrash?: () => void;
  onNeedTarget: () => void;
  onError: () => void;
  onDragStart: () => void;
  onDragMove: (point: DragPoint) => void;
  onDrop: (point: DragPoint) => Promise<boolean>;
  onDragCancel: () => void;
  highlightTitle?: string | null;
}

function snapBack(
  tx: SharedValue<number>,
  ty: SharedValue<number>,
  damping: number,
  stiffness: number,
) {
  'worklet';
  tx.value = withSpring(0, { damping, stiffness });
  ty.value = withSpring(0, { damping, stiffness });
}

function clampValue(value: number, min: number, max: number) {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

export function ClassifyPhoto({
  item,
  targetTitle,
  downTargetTitle,
  canSwipeUp,
  gestureSettings = { up: 'album', down: 'inspect', left: 'skip', right: 'trash' },
  swipeSpeed = 'normal',
  highSensitivity = false,
  videoMuted = false,
  onToggleVideoMuted,
  onSwipeUp,
  onSwipeRight,
  onSwipeLeft,
  onSwipeDown,
  onTrash,
  onNeedTarget, onError, onDragStart, onDragMove, onDrop, onDragCancel,
  highlightTitle,
}: Props) {
  const { bg, muted } = useTheme();
  const { t } = useTranslation();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const physics = useMemo(
    () => resolveSwipePhysics(swipeSpeed, highSensitivity),
    [swipeSpeed, highSensitivity],
  );
  const pointerBounds = useMemo(
    () => (highSensitivity ? { width: windowWidth, height: windowHeight, margin: 12 } : undefined),
    [highSensitivity, windowWidth, windowHeight],
  );

  const [area, setArea] = useState({ width: 0, height: 0 });
  const [zoomed, setZoomed] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(true);
  const { stage, activeUri, handleLoadError, retryLoad } = useMediaLoadStage(item);
  const isVideo = item?.mediaType === 'video';

  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const lock = useSharedValue(false);
  const scale = useSharedValue(MIN_ZOOM);
  const savedScale = useSharedValue(MIN_ZOOM);
  const zoomPanX = useSharedValue(0);
  const zoomPanY = useSharedValue(0);
  const savedZoomPanX = useSharedValue(0);
  const savedZoomPanY = useSharedValue(0);
  const panModeZoom = useSharedValue(false);
  const hoveringAlbum = useSharedValue(false);

  useEffect(() => {
    hoveringAlbum.value = Boolean(highlightTitle);
  }, [highlightTitle, hoveringAlbum]);

  const aspect = item && item.width && item.height ? item.width / item.height : 1;
  const maxW = Math.max(1, area.width - 16);
  const maxH = Math.max(1, area.height - 16);
  let w = maxW;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }

  const resetZoom = useCallback(() => {
    scale.value = withTiming(MIN_ZOOM, { duration: 160 });
    zoomPanX.value = withTiming(0, { duration: 160 });
    zoomPanY.value = withTiming(0, { duration: 160 });
    savedScale.value = MIN_ZOOM;
    savedZoomPanX.value = 0;
    savedZoomPanY.value = 0;
    setZoomed(false);
  }, [scale, zoomPanX, zoomPanY, savedScale, savedZoomPanX, savedZoomPanY]);

  const openSystemViewer = useCallback(async () => {
    if (!item) return;
    if (stage === 'exhausted') {
      retryLoad();
      return;
    }
    if (item.mediaType === 'video') {
      setVideoPlaying(false);
    }
    try {
      await openSystemPhotoViewer(item.assetId, activeUri || item.uri, item.mediaType);
    } catch (error) {
      console.warn('Failed to open system photo viewer:', error);
    }
  }, [item, activeUri, retryLoad, stage]);

  const handleRight = useMemo(() => {
    if (onSwipeRight) return onSwipeRight;
    if (onTrash) return onTrash;
    return () => {};
  }, [onSwipeRight, onTrash]);

  const completeSwipe = useCallback(async (action: GestureAction) => {
    try {
      if (action === 'album') await onSwipeUp();
      else if (action === 'inspect') await onSwipeDown?.();
      else if (action === 'trash') await handleRight();
      else if (action === 'skip') await (onSwipeLeft ?? handleRight)();
    } catch { onError(); }
    finally { snapBack(tx, ty, physics.springDamping, physics.springStiffness); lock.value = false; onDragCancel(); }
  }, [onSwipeUp, onSwipeDown, handleRight, onSwipeLeft, onError, tx, ty, lock, onDragCancel, physics.springDamping, physics.springStiffness]);

  const dispatchAction = useCallback((action: GestureAction, flyX: number, flyY: number): boolean => {
    if (action === 'none') {
      snapBack(tx, ty, physics.springDamping, physics.springStiffness);
      return false;
    }
    if (action === 'album' && !canSwipeUp) {
      snapBack(tx, ty, physics.springDamping, physics.springStiffness);
      onNeedTarget();
      return false;
    }
    lock.value = true;
    tx.value = withTiming(flyX, { duration: physics.flyDuration });
    ty.value = withTiming(flyY, { duration: physics.flyDuration }, (done) => {
      if (done) runOnJS(completeSwipe)(action);
      else lock.value = false;
    });
    return true;
  }, [canSwipeUp, onNeedTarget, completeSwipe, lock, tx, ty, physics.flyDuration, physics.springDamping, physics.springStiffness]);

  const handleDropOrSwipeDown = useCallback(
    async ({ x, y, dy, vy, horizontal }: { x: number; y: number; dy: number; vy: number; horizontal: boolean }) => {
      let keepLocked = false;
      try {
        const dropped = await onDrop({ x, y });
        if (dropped) {
          keepLocked = true;
          tx.value = withTiming(0, { duration: physics.dropXDuration });
          ty.value = withTiming(FLY_DISTANCE, { duration: physics.dropYDuration }, (done) => {
            lock.value = false;
            if (done) snapBack(tx, ty, physics.springDamping, physics.springStiffness);
          });
          return;
        }

        if (
          !horizontal &&
          dy > 0 &&
          (dy > physics.downThreshold || (vy > physics.velocityThreshold && dy > physics.velocityMinDistance))
        ) {
          keepLocked = dispatchAction(gestureSettings.down, 0, FLY_DISTANCE);
          return;
        }

        snapBack(tx, ty, physics.springDamping, physics.springStiffness);
      } catch {
        onError();
        snapBack(tx, ty, physics.springDamping, physics.springStiffness);
      } finally {
        if (!keepLocked) lock.value = false;
        onDragCancel();
      }
    },
    [dispatchAction, gestureSettings.down, lock, onDragCancel, onDrop, onError, tx, ty, physics],
  );

  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .enabled(!isVideo)
        .onStart(() => {
          savedScale.value = scale.value;
          savedZoomPanX.value = zoomPanX.value;
          savedZoomPanY.value = zoomPanY.value;
          if (tx.value !== 0 || ty.value !== 0) {
            tx.value = 0;
            ty.value = 0;
            runOnJS(onDragCancel)();
          }
        })
        .onUpdate((e) => {
          if (lock.value) return;
          scale.value = clampValue(savedScale.value * e.scale, 0.85, MAX_ZOOM);
        })
        .onEnd(() => {
          if (scale.value <= ZOOM_ACTIVE_THRESHOLD) {
            scale.value = withTiming(MIN_ZOOM, { duration: 150 });
            zoomPanX.value = withTiming(0, { duration: 150 });
            zoomPanY.value = withTiming(0, { duration: 150 });
            savedScale.value = MIN_ZOOM;
            savedZoomPanX.value = 0;
            savedZoomPanY.value = 0;
            runOnJS(setZoomed)(false);
          } else {
            const clampedScale = clampValue(scale.value, MIN_ZOOM, MAX_ZOOM);
            const maxX = Math.max(0, (w * (clampedScale - 1)) / 2);
            const maxY = Math.max(0, (h * (clampedScale - 1)) / 2);
            scale.value = clampedScale;
            savedScale.value = clampedScale;
            zoomPanX.value = withTiming(clampValue(zoomPanX.value, -maxX, maxX), { duration: 120 });
            zoomPanY.value = withTiming(clampValue(zoomPanY.value, -maxY, maxY), { duration: 120 });
            savedZoomPanX.value = clampValue(zoomPanX.value, -maxX, maxX);
            savedZoomPanY.value = clampValue(zoomPanY.value, -maxY, maxY);
            runOnJS(setZoomed)(true);
          }
        }),
    [isVideo, lock, scale, savedScale, zoomPanX, zoomPanY, savedZoomPanX, savedZoomPanY, tx, ty, onDragCancel, w, h],
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .maxPointers(1)
        .activeOffsetX([-physics.activationOffset, physics.activationOffset])
        .activeOffsetY([-physics.activationOffset, physics.activationOffset])
        .onStart(() => {
          if (!isVideo && scale.value > ZOOM_ACTIVE_THRESHOLD) {
            panModeZoom.value = true;
            savedZoomPanX.value = zoomPanX.value;
            savedZoomPanY.value = zoomPanY.value;
            return;
          }
          panModeZoom.value = false;
          runOnJS(onDragStart)();
        })
        .onUpdate((e) => {
          if (lock.value) return;
          if (panModeZoom.value) {
            const maxX = Math.max(0, (w * (scale.value - 1)) / 2);
            const maxY = Math.max(0, (h * (scale.value - 1)) / 2);
            zoomPanX.value = clampValue(savedZoomPanX.value + e.translationX, -maxX, maxX);
            zoomPanY.value = clampValue(savedZoomPanY.value + e.translationY, -maxY, maxY);
            return;
          }
          const drag = computeSimulatedDrag(
            e.absoluteX,
            e.absoluteY,
            e.translationX,
            e.translationY,
            physics,
            pointerBounds,
          );
          tx.value = drag.tx;
          ty.value = drag.ty;
          runOnJS(onDragMove)({ x: drag.pointerX, y: drag.pointerY });
        })
        .onEnd((e) => {
          if (lock.value) return;
          if (panModeZoom.value) {
            savedZoomPanX.value = zoomPanX.value;
            savedZoomPanY.value = zoomPanY.value;
            panModeZoom.value = false;
            return;
          }
          const dx = e.translationX;
          const dy = e.translationY;
          const vx = e.velocityX ?? 0;
          const vy = e.velocityY ?? 0;
          const drag = computeSimulatedDrag(e.absoluteX, e.absoluteY, dx, dy, physics, pointerBounds);
          const horizontal = Math.abs(drag.tx) >= Math.abs(drag.ty);

          if (hoveringAlbum.value) {
            lock.value = true;
            runOnJS(handleDropOrSwipeDown)({
              x: drag.pointerX,
              y: drag.pointerY,
              dy,
              vy,
              horizontal,
            });
            return;
          }

          if (
            !horizontal &&
            dy < 0 &&
            (dy < physics.upThreshold || (vy < -physics.velocityThreshold && dy < -physics.velocityMinDistance))
          ) {
            runOnJS(dispatchAction)(gestureSettings.up, 0, -FLY_DISTANCE);
            return;
          }
          if (
            horizontal &&
            dx > 0 &&
            (dx > physics.horizontalThreshold || (vx > physics.velocityThreshold && dx > physics.velocityMinDistance))
          ) {
            runOnJS(dispatchAction)(gestureSettings.right, FLY_DISTANCE, 0);
            return;
          }
          if (
            horizontal &&
            dx < 0 &&
            (-dx > physics.horizontalThreshold || (vx < -physics.velocityThreshold && -dx > physics.velocityMinDistance))
          ) {
            runOnJS(dispatchAction)(gestureSettings.left, -FLY_DISTANCE, 0);
            return;
          }

          lock.value = true;
          runOnJS(handleDropOrSwipeDown)({
            x: drag.pointerX,
            y: drag.pointerY,
            dy,
            vy,
            horizontal,
          });
        })
        .onFinalize(() => {
          if (panModeZoom.value) {
            panModeZoom.value = false;
            return;
          }
          if (!lock.value) {
            if (tx.value !== 0 || ty.value !== 0) {
              snapBack(tx, ty, physics.springDamping, physics.springStiffness);
            }
            runOnJS(onDragCancel)();
          }
        }),
    [
      isVideo,
      scale,
      panModeZoom,
      savedZoomPanX,
      savedZoomPanY,
      zoomPanX,
      zoomPanY,
      w,
      h,
      dispatchAction,
      gestureSettings,
      lock,
      tx,
      ty,
      handleDropOrSwipeDown,
      onDragStart,
      onDragMove,
      onDragCancel,
      physics,
      pointerBounds,
      hoveringAlbum,
    ],
  );

  const doubleTap = useMemo(
    () =>
      Gesture.Tap()
        .enabled(!isVideo)
        .numberOfTaps(2)
        .maxDelay(220)
        .onEnd((_e, success) => {
          if (!success || lock.value) return;
          if (scale.value > ZOOM_ACTIVE_THRESHOLD) {
            scale.value = withTiming(MIN_ZOOM, { duration: 160 });
            zoomPanX.value = withTiming(0, { duration: 160 });
            zoomPanY.value = withTiming(0, { duration: 160 });
            savedScale.value = MIN_ZOOM;
            savedZoomPanX.value = 0;
            savedZoomPanY.value = 0;
            runOnJS(setZoomed)(false);
          } else {
            scale.value = withTiming(DOUBLE_TAP_ZOOM, { duration: 180 });
            savedScale.value = DOUBLE_TAP_ZOOM;
            zoomPanX.value = withTiming(0, { duration: 180 });
            zoomPanY.value = withTiming(0, { duration: 180 });
            savedZoomPanX.value = 0;
            savedZoomPanY.value = 0;
            runOnJS(setZoomed)(true);
          }
        }),
    [isVideo, lock, scale, savedScale, zoomPanX, zoomPanY, savedZoomPanX, savedZoomPanY],
  );

  const singleTap = useMemo(
    () =>
      Gesture.Tap().onEnd((_e, success) => {
        if (success) runOnJS(openSystemViewer)();
      }),
    [openSystemViewer],
  );

  const composed = useMemo(() => {
    const tapGesture = isVideo ? singleTap : Gesture.Exclusive(doubleTap, singleTap);
    return Gesture.Race(Gesture.Simultaneous(pinch, pan), tapGesture);
  }, [isVideo, pinch, pan, doubleTap, singleTap]);

  const cardStyle = useAnimatedStyle(() => {
    const isCurrentlyZoomed = scale.value > ZOOM_ACTIVE_THRESHOLD;
    const dragScale = isCurrentlyZoomed
      ? 1
      : interpolate(ty.value, [0, 45, 180], [1, 0.88, 0.46], Extrapolation.CLAMP);
    const dragOpacity = isCurrentlyZoomed
      ? 1
      : interpolate(ty.value, [0, 180, 360], [1, 0.96, 0.88], Extrapolation.CLAMP);

    return {
      transform: [
        { translateX: tx.value + zoomPanX.value },
        { translateY: ty.value + zoomPanY.value },
        {
          rotate: isCurrentlyZoomed
            ? '0deg'
            : `${interpolate(tx.value, [-320, 320], [-12, 12], Extrapolation.CLAMP)}deg`,
        },
        { scale: dragScale * scale.value },
      ],
      opacity: dragOpacity,
    };
  });

  const upHintStyle = useAnimatedStyle(() => {
    if (scale.value > ZOOM_ACTIVE_THRESHOLD) return { opacity: 0, borderWidth: 0 };
    const ax = Math.abs(tx.value);
    const ay = Math.abs(ty.value);
    const dominant = ty.value < 0 && ay > ax;
    const baseOpacity = dominant ? interpolate(ty.value, [-85, -17], [1, 0], Extrapolation.CLAMP) : 0;
    const diagonalFade = dominant ? interpolate(ay - ax, [0, 30], [0.45, 1], Extrapolation.CLAMP) : 0;
    return {
      opacity: baseOpacity * diagonalFade,
      borderWidth: dominant && ty.value <= -85 ? 2 : 0,
    };
  });
  const rightHintStyle = useAnimatedStyle(() => {
    if (scale.value > ZOOM_ACTIVE_THRESHOLD) return { opacity: 0 };
    const ax = Math.abs(tx.value);
    const ay = Math.abs(ty.value);
    const dominant = tx.value > 0 && ax >= ay;
    const baseOpacity = dominant ? interpolate(tx.value, [18, 90], [0, 1], Extrapolation.CLAMP) : 0;
    const diagonalFade = dominant ? interpolate(ax - ay, [0, 30], [0.45, 1], Extrapolation.CLAMP) : 0;
    return {
      opacity: baseOpacity * diagonalFade,
    };
  });
  const leftHintStyle = useAnimatedStyle(() => {
    if (scale.value > ZOOM_ACTIVE_THRESHOLD) return { opacity: 0 };
    const ax = Math.abs(tx.value);
    const ay = Math.abs(ty.value);
    const dominant = tx.value < 0 && ax >= ay;
    const baseOpacity = dominant ? interpolate(tx.value, [-90, -18], [1, 0], Extrapolation.CLAMP) : 0;
    const diagonalFade = dominant ? interpolate(ax - ay, [0, 30], [0.45, 1], Extrapolation.CLAMP) : 0;
    return {
      opacity: baseOpacity * diagonalFade,
    };
  });
  const downHintStyle = useAnimatedStyle(() => {
    if (scale.value > ZOOM_ACTIVE_THRESHOLD) return { opacity: 0, borderWidth: 0 };
    const ax = Math.abs(tx.value);
    const ay = Math.abs(ty.value);
    const dominant = ty.value > 0 && ay > ax;
    const baseOpacity = dominant ? interpolate(ty.value, [17, 85], [0, 1], Extrapolation.CLAMP) : 0;
    const diagonalFade = dominant ? interpolate(ay - ax, [0, 30], [0.45, 1], Extrapolation.CLAMP) : 0;
    return {
      opacity: baseOpacity * diagonalFade,
      borderWidth: dominant && ty.value >= 85 ? 2 : 0,
    };
  });

  if (!item) {
    return (
      <View style={[styles.empty, { backgroundColor: bg }]}>
        <Text style={{ color: muted }}>{t('home.noMorePhotos')}</Text>
      </View>
    );
  }

  // 取得各方向文案
  const getActionCopy = (act: GestureAction) => {
    switch (act) {
      case 'album':
        return targetTitle ? targetTitle : t('classifyPhoto.hintAlbum');
      case 'trash':
        return t('classifyPhoto.hintTrash');
      case 'skip':
        return t('classifyPhoto.hintSkip');
      case 'inspect':
        // 下滑手勢已改為「分入下滑目標」，查看改走工具列 ⓘ 按鈕
        return downTargetTitle ? downTargetTitle : t('classifyPhoto.hintDown');
      case 'none':
        return '';
    }
  };

  const body = (
    <Animated.View style={[styles.card, { width: w, height: h }, cardStyle]}>
      <MediaPreview
        item={item}
        width={w}
        height={h}
        stage={stage}
        activeUri={activeUri}
        onLoadError={handleLoadError}
        videoPlaying={videoPlaying}
        videoMuted={videoMuted}
      />
    </Animated.View>
  );

  return (
    <View style={styles.wrap} onLayout={(event) => {
      const { width, height } = event.nativeEvent.layout;
      setArea((previous) => previous.width === width && previous.height === height ? previous : { width, height });
    }}>
      {/* 頂端統一手勢預覽提示條（不隨卡片移動，不會被手指擋住） */}
      {gestureSettings.up !== 'none' ? (
        <Animated.View style={[styles.unifiedTopHint, styles.upHintBanner, upHintStyle]} pointerEvents="none">
          <ArrowCircle direction="up" size={18} color="#fff" />
          <Text numberOfLines={1} style={styles.hintText}>{getActionCopy(gestureSettings.up)}</Text>
        </Animated.View>
      ) : null}

      {gestureSettings.right !== 'none' ? (
        <Animated.View
          style={[
            styles.unifiedTopHint,
            gestureSettings.right === 'trash' ? styles.trashHintBanner : styles.normalHintBanner,
            rightHintStyle,
          ]}
          pointerEvents="none">
          <Text numberOfLines={1} style={styles.hintText}>{getActionCopy(gestureSettings.right)}</Text>
          <ArrowCircle direction="right" size={18} color="#fff" />
        </Animated.View>
      ) : null}

      {gestureSettings.left !== 'none' ? (
        <Animated.View style={[styles.unifiedTopHint, styles.normalHintBanner, leftHintStyle]} pointerEvents="none">
          <ArrowCircle direction="left" size={18} color="#fff" />
          <Text numberOfLines={1} style={styles.hintText}>{getActionCopy(gestureSettings.left)}</Text>
        </Animated.View>
      ) : null}

      {highlightTitle ? (
        <View style={[styles.unifiedTopHint, styles.dropHighlightBanner]} pointerEvents="none">
          <ArrowCircle direction="down" size={18} color="#fff" />
          <Text numberOfLines={1} style={styles.hintText}>{t('classifyPhoto.actionMove', { title: highlightTitle })}</Text>
        </View>
      ) : gestureSettings.down !== 'none' ? (
        <Animated.View style={[styles.unifiedTopHint, styles.normalHintBanner, downHintStyle]} pointerEvents="none">
          <ArrowCircle direction="down" size={18} color="#fff" />
          <Text numberOfLines={1} style={styles.hintText}>{getActionCopy(gestureSettings.down)}</Text>
        </Animated.View>
      ) : null}

      <GestureDetector gesture={composed}>
        <Animated.View style={[styles.touchArea, zoomed && styles.touchAreaZoomed]} collapsable={false}>
          {body}
        </Animated.View>
      </GestureDetector>

      {isVideo ? (
        <View style={styles.mediaControls} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={videoPlaying ? t('classifyPhoto.accessibilityPause') : t('classifyPhoto.accessibilityPlay')}
            onPress={() => setVideoPlaying((prev) => !prev)}
            hitSlop={8}
            style={styles.mediaControlBtn}>
            {videoPlaying ? <PauseIcon size={17} color="#fff" /> : <PlayIcon size={17} color="#fff" />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={videoMuted ? t('classifyPhoto.accessibilityUnmute') : t('classifyPhoto.accessibilityMute')}
            onPress={() => onToggleVideoMuted?.()}
            hitSlop={8}
            style={styles.mediaControlBtn}>
            {videoMuted ? <VolumeOffIcon size={17} color="#fff" /> : <VolumeOnIcon size={17} color="#fff" />}
          </Pressable>
        </View>
      ) : zoomed ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('classifyPhoto.accessibilityResetZoom')}
          onPress={resetZoom}
          hitSlop={8}
          style={styles.resetZoomBtn}>
          <Text style={styles.resetZoomText}>1×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  touchArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.001)',
  },
  touchAreaZoomed: {
    overflow: 'hidden',
  },
  mediaControls: {
    position: 'absolute',
    right: 16,
    bottom: 14,
    zIndex: 15,
    flexDirection: 'row',
    gap: 8,
  },
  mediaControlBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetZoomBtn: {
    position: 'absolute',
    right: 16,
    bottom: 14,
    zIndex: 15,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  resetZoomText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  card: { alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 280 },
  unifiedTopHint: {
    borderColor: '#fafaf9',
    maxWidth: '94%',
    position: 'absolute',
    top: 8,
    alignSelf: 'center',
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 9,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  upHintBanner: {
    backgroundColor: 'rgba(28,25,23,0.92)',
  },
  normalHintBanner: {
    backgroundColor: 'rgba(41,37,36,0.92)',
  },
  trashHintBanner: {
    backgroundColor: 'rgba(220,38,38,0.92)',
  },
  dropHighlightBanner: {
    backgroundColor: 'rgba(22,139,255,0.95)',
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  hintText: { color: '#fff', fontSize: 14, fontWeight: '700' },
});
