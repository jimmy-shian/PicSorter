import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTheme } from '@/lib/theme';
import {
  ArrowCircle,
  EyeIcon,
  GearIcon,
  InfoIcon,
  PinIcon,
  PlayIcon,
  SortIcon,
  UndoIcon,
  VolumeOnIcon,
} from '@/components/GestureIcons';
import { useTranslation } from '@/hooks/useTranslation';

interface Props {
  visible: boolean;
  onClose: () => void;
}

interface Step {
  badge: string;
  title: string;
  bullets: string[];
  renderIllustration: (
    textColor: string,
    mutedColor: string,
    cardBg: string,
    borderColor: string,
    bgColor: string,
  ) => React.ReactNode;
}

const ACCENT_BLUE = '#168BFF';
const DANGER_RED = '#DC2626';
const AUTO_ADVANCE_MS = 5000;
const TICK_MS = 50;

export function SpotlightTutorial({ visible, onClose }: Props) {
  if (!visible) return null;
  return <SpotlightTutorialContent onClose={onClose} />;
}

function SpotlightTutorialContent({ onClose }: { onClose: () => void }) {
  const { bg, text, muted, border, card } = useTheme();
  const { t } = useTranslation();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [paused, setPaused] = useState(false);
  const [pageWidth, setPageWidth] = useState(0);
  const pagerRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const stepIndexRef = useRef(0);
  const effectivePageWidth = pageWidth > 0 ? pageWidth : Math.max(220, Math.floor(windowWidth - 68));

  const steps: Step[] = [
    {
      badge: t('tutorial.step1Badge'),
      title: t('tutorial.step1Title'),
      bullets: [t('tutorial.step1Line1'), t('tutorial.step1Line2')],
      renderIllustration: (tc, mc, cbg) => (
        <View style={styles.gestureGrid}>
          <View style={styles.gridTop}>
            <ArrowCircle direction="up" size={22} color={tc} />
            <Text style={[styles.gridLabel, { color: tc }]}>{t('tutorial.illuUpLabel')}</Text>
          </View>
          <View style={styles.gridMid}>
            <View style={styles.gridMidItem}>
              <ArrowCircle direction="left" size={22} color={mc} />
              <Text style={[styles.gridLabel, { color: mc }]}>{t('tutorial.illuLeftLabel')}</Text>
            </View>
            <View style={[styles.gridCard, { backgroundColor: cbg, borderColor: tc }]}>
              <Text style={[styles.gridCardText, { color: tc }]}>{t('tutorial.illuCardLabel')}</Text>
            </View>
            <View style={styles.gridMidItem}>
              <ArrowCircle direction="right" size={22} color={DANGER_RED} />
              <Text style={[styles.gridLabel, { color: DANGER_RED }]}>{t('tutorial.illuRightLabel')}</Text>
            </View>
          </View>
          <View style={styles.gridBottom}>
            <ArrowCircle direction="down" size={22} color={ACCENT_BLUE} />
            <Text style={[styles.gridLabel, { color: ACCENT_BLUE }]}>{t('tutorial.illuDownLabel')}</Text>
          </View>
        </View>
      ),
    },
    {
      badge: t('tutorial.step2Badge'),
      title: t('tutorial.step2Title'),
      bullets: [t('tutorial.step2Line1'), t('tutorial.step2Line2'), t('tutorial.step2Line3')],
      renderIllustration: (tc, mc, _cbg, bc, bgc) => (
        <View style={styles.compactIllu}>
          <Text style={[styles.zoomPinchText, { color: tc }]}>{t('tutorial.illuTapLabel')}</Text>
          <View style={styles.pillRow}>
            <View style={[styles.miniPill, { backgroundColor: bgc, borderColor: bc }]}>
              <PlayIcon size={13} color={tc} />
              <VolumeOnIcon size={13} color={tc} />
              <Text style={[styles.miniPillText, { color: tc }]}>{t('common.video')}</Text>
            </View>
            <View style={[styles.miniPill, { backgroundColor: bgc, borderColor: bc }]}>
              <UndoIcon size={13} color={tc} />
              <Text style={[styles.miniPillText, { color: tc }]}>{t('home.undo')}</Text>
            </View>
            <View style={[styles.miniPill, { backgroundColor: bgc, borderColor: bc }]}>
              <InfoIcon size={13} color={tc} />
              <Text style={[styles.miniPillText, { color: tc }]}>{t('home.inspect')}</Text>
            </View>
          </View>
        </View>
      ),
    },
    {
      badge: t('tutorial.step3Badge'),
      title: t('tutorial.step3Title'),
      bullets: [t('tutorial.step3Line1'), t('tutorial.step3Line2'), t('tutorial.step3Line3')],
      renderIllustration: (tc, mc, _cbg, bc, bgc) => (
        <View style={styles.albumIllu}>
          <View style={styles.slotPreviewRow}>
            {[1, 2, 3, 4].map((slot) => (
              <View
                key={slot}
                style={[
                  styles.slotPreviewChip,
                  {
                    backgroundColor: slot === 1 ? '#168bff1c' : bgc,
                    borderColor: slot === 1 ? ACCENT_BLUE : bc,
                  },
                ]}>
                <Text style={[styles.slotPreviewText, { color: slot === 1 ? ACCENT_BLUE : tc }]}>
                  {slot}
                </Text>
              </View>
            ))}
          </View>
          <View style={styles.pillRow}>
            <View style={[styles.miniPill, { backgroundColor: bgc, borderColor: bc }]}>
              <Text style={[styles.handleIconText, { color: mc }]}>☷</Text>
              <Text style={[styles.miniPillText, { color: tc }]}>{t('tutorial.illuDragLabel')}</Text>
            </View>
            <View style={[styles.miniPill, { backgroundColor: bgc, borderColor: bc }]}>
              <PinIcon size={13} color={ACCENT_BLUE} pinned />
              <Text style={[styles.miniPillText, { color: tc }]}>{t('common.pin')}</Text>
            </View>
            <View style={[styles.miniPill, { backgroundColor: bgc, borderColor: bc }]}>
              <EyeIcon size={13} color={ACCENT_BLUE} />
              <Text style={[styles.miniPillText, { color: tc }]}>{t('common.hide')}</Text>
            </View>
          </View>
        </View>
      ),
    },
    {
      badge: t('tutorial.step4Badge'),
      title: t('tutorial.step4Title'),
      bullets: [t('tutorial.step4Line1'), t('tutorial.step4Line2'), t('tutorial.step4Line3')],
      renderIllustration: (tc, mc, _cbg, bc, bgc) => (
        <View style={styles.settingsIllu}>
          <View style={[styles.settingsPreviewRow, { backgroundColor: bgc, borderColor: bc }]}>
            <GearIcon size={15} color={tc} />
            <Text style={[styles.settingsPreviewTitle, { color: tc }]}>{t('navigation.settings')}</Text>
            <View style={[styles.swapChip, { borderColor: ACCENT_BLUE }]}>
              <Text style={[styles.swapChipText, { color: ACCENT_BLUE }]}>{t('tutorial.illuSwapBadge')}</Text>
            </View>
          </View>
          <View style={styles.pillRow}>
            <View style={[styles.miniPill, { backgroundColor: bgc, borderColor: bc }]}>
              <SortIcon size={13} color={mc} />
              <Text style={[styles.miniPillText, { color: mc }]}>{t('settings.swipeFeelSection')}</Text>
            </View>
            <View style={[styles.miniPill, { backgroundColor: bgc, borderColor: bc }]}>
              <Text style={[styles.miniPillText, { color: mc }]}>{t('settings.appearanceSection')}</Text>
            </View>
            <View style={[styles.miniPill, { backgroundColor: bgc, borderColor: bc }]}>
              <Text style={[styles.miniPillText, { color: mc }]}>{t('common.trash')}</Text>
            </View>
          </View>
        </View>
      ),
    },
    {
      badge: t('tutorial.step5Badge'),
      title: t('tutorial.step5Title'),
      bullets: [t('tutorial.step5Line1'), t('tutorial.step5Line2'), t('tutorial.step5Line3')],
      renderIllustration: (tc, mc, _cbg, bc, bgc) => (
        <View style={styles.flowIllu}>
          <View style={styles.flowRow}>
            <View style={[styles.flowNode, { backgroundColor: bgc, borderColor: bc }]}>
              <Text style={[styles.flowNodeText, { color: tc }]}>{t('tutorial.illuFlowSort')}</Text>
            </View>
            <Text style={[styles.flowArrow, { color: mc }]}>›</Text>
            <View style={[styles.flowNode, { backgroundColor: bgc, borderColor: bc }]}>
              <Text style={[styles.flowNodeText, { color: tc }]}>{t('tutorial.illuFlowReview')}</Text>
            </View>
            <Text style={[styles.flowArrow, { color: mc }]}>›</Text>
            <View style={[styles.flowNode, { backgroundColor: tc, borderColor: tc }]}>
              <Text style={[styles.flowNodeText, { color: bgc }]}>{t('tutorial.illuFlowApply')}</Text>
            </View>
          </View>
          <Text style={[styles.flowSubText, { color: mc }]}>{t('tutorial.illuOfflineBadge')}</Text>
        </View>
      ),
    },
  ];

  const totalSteps = steps.length;
  const current = steps[stepIndex] ?? steps[0];
  const isLast = stepIndex === totalSteps - 1;

  const goToStep = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(totalSteps - 1, nextIndex));
      stepIndexRef.current = clamped;
      setStepIndex(clamped);
      setElapsedMs(0);
      pagerRef.current?.scrollTo({ x: clamped * effectivePageWidth, animated: true });
    },
    [effectivePageWidth, totalSteps],
  );

  useEffect(() => {
    stepIndexRef.current = stepIndex;
  }, [stepIndex]);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setElapsedMs((prev) => {
        const next = prev + TICK_MS;
        if (next >= AUTO_ADVANCE_MS) {
          if (stepIndexRef.current < totalSteps - 1) {
            const target = stepIndexRef.current + 1;
            stepIndexRef.current = target;
            setStepIndex(target);
            pagerRef.current?.scrollTo({ x: target * effectivePageWidth, animated: true });
            return 0;
          }
          return AUTO_ADVANCE_MS;
        }
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [paused, effectivePageWidth, totalSteps]);

  const handleScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      setPaused(false);
      if (effectivePageWidth <= 0) return;
      const offsetX = event.nativeEvent.contentOffset.x;
      const next = Math.max(0, Math.min(totalSteps - 1, Math.round(offsetX / effectivePageWidth)));
      if (next !== stepIndexRef.current) {
        stepIndexRef.current = next;
        setStepIndex(next);
        setElapsedMs(0);
      }
    },
    [effectivePageWidth, totalSteps],
  );

  const progress = Math.min(1, elapsedMs / AUTO_ADVANCE_MS);

  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: bg,
              borderColor: border,
              maxHeight: windowHeight * 0.86,
            },
          ]}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={[styles.badge, { backgroundColor: card, borderColor: border }]}>
                <Text style={[styles.badgeText, { color: text }]} numberOfLines={1}>
                  {current.badge}
                </Text>
              </View>
              <Text style={[styles.stepCounter, { color: muted }]}>
                {stepIndex + 1} / {totalSteps}
              </Text>
            </View>
            {!isLast ? (
              <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10} style={styles.skipBtn}>
                <Text style={[styles.skipText, { color: muted }]} numberOfLines={1}>
                  {t('tutorial.skipTutorial')}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View
            style={styles.pagerWrap}
            onLayout={(event) => {
              const measured = Math.floor(event.nativeEvent.layout.width);
              if (measured > 0 && measured !== pageWidth) {
                setPageWidth(measured);
                requestAnimationFrame(() => {
                  pagerRef.current?.scrollTo({ x: stepIndexRef.current * measured, animated: false });
                });
              }
            }}>
            <ScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              snapToInterval={effectivePageWidth}
              decelerationRate="fast"
              disableIntervalMomentum
              showsHorizontalScrollIndicator={false}
              bounces={false}
              scrollEventThrottle={16}
              style={{ width: effectivePageWidth }}
              onTouchStart={() => setPaused(true)}
              onTouchEnd={() => setPaused(false)}
              onTouchCancel={() => setPaused(false)}
              onScrollBeginDrag={() => setPaused(true)}
              onScrollEndDrag={handleScrollEnd}
              onMomentumScrollEnd={handleScrollEnd}>
              {steps.map((step, idx) => (
                <View key={idx} style={[styles.page, { width: effectivePageWidth }]}>
                  <Text style={[styles.title, { color: text }]}>{step.title}</Text>
                  <View style={[styles.illuBox, { backgroundColor: card, borderColor: border }]}>
                    {step.renderIllustration(text, muted, card, border, bg)}
                  </View>
                  <View style={styles.bulletList}>
                    {step.bullets.map((line, lineIdx) => (
                      <View key={lineIdx} style={styles.bulletRow}>
                        <View style={[styles.bulletDot, { backgroundColor: muted }]} />
                        <Text style={[styles.bulletText, { color: muted }]}>{line}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>

          <View style={styles.progressRow}>
            {steps.map((_, i) => {
              const fillRatio = i < stepIndex ? 1 : i === stepIndex ? progress : 0;
              return (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`${i + 1} / ${totalSteps}`}
                  onPress={() => goToStep(i)}
                  hitSlop={8}
                  style={styles.progressSegmentHit}>
                  <View style={[styles.progressTrack, { backgroundColor: border }]}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          backgroundColor: muted,
                          width: `${fillRatio * 100}%`,
                        },
                      ]}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.actionSlot}>
            {isLast ? (
              <Pressable
                accessibilityRole="button"
                onPress={onClose}
                style={[styles.startBtn, { backgroundColor: ACCENT_BLUE }]}>
                <Text style={styles.startBtnText} numberOfLines={1}>
                  {t('tutorial.buttonStart')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.86)',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  card: {
    borderWidth: 1.5,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepCounter: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 0,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 3,
    flexShrink: 1,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  skipBtn: {
    flexShrink: 0,
  },
  skipText: {
    fontSize: 13,
  },
  pagerWrap: {
    width: '100%',
    overflow: 'hidden',
  },
  page: {
    gap: 10,
    paddingVertical: 2,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  illuBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  bulletList: {
    gap: 7,
    paddingHorizontal: 2,
    paddingTop: 2,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 8,
    opacity: 0.7,
  },
  bulletText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 20,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 12,
  },
  progressSegmentHit: {
    flex: 1,
    paddingVertical: 4,
  },
  progressTrack: {
    height: 2.5,
    borderRadius: 2,
    overflow: 'hidden',
    opacity: 0.6,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  actionSlot: {
    height: 30,
    marginTop: 8,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  startBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  startBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  gestureGrid: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  gridTop: {
    alignItems: 'center',
    gap: 2,
  },
  gridBottom: {
    alignItems: 'center',
    gap: 2,
  },
  gridMid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 4,
  },
  gridMidItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 2,
  },
  gridCard: {
    borderWidth: 1.5,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexShrink: 0,
  },
  gridCardText: {
    fontSize: 12,
    fontWeight: '700',
  },
  gridLabel: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  compactIllu: {
    alignItems: 'center',
    paddingVertical: 6,
    gap: 8,
  },
  zoomPinchText: {
    fontSize: 15,
    fontWeight: '700',
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  miniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  miniPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  albumIllu: {
    gap: 8,
    paddingVertical: 2,
  },
  slotPreviewRow: {
    flexDirection: 'row',
    gap: 6,
  },
  slotPreviewChip: {
    flex: 1,
    borderWidth: 1.2,
    borderRadius: 8,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotPreviewText: {
    fontSize: 12,
    fontWeight: '700',
  },
  handleIconText: {
    fontSize: 13,
    lineHeight: 15,
  },
  settingsIllu: {
    gap: 8,
    paddingVertical: 2,
  },
  settingsPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  settingsPreviewTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  swapChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: '#168bff18',
  },
  swapChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  flowIllu: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  flowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  flowNode: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  flowNodeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  flowArrow: {
    fontSize: 15,
    fontWeight: '700',
  },
  flowSubText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
});
