import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Application from 'expo-application';
import { useTheme } from '@/lib/theme';
import { usePreferences } from '@/lib/preferences-context';
import { useSession } from '@/lib/session-context';
import { useTranslation } from '@/hooks/useTranslation';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { GestureSettingsSection } from '@/components/GestureSettingsSection';
import { ActiveSessionsSection } from '@/components/ActiveSessionsSection';
import type { SwipeSpeed, ThemeMode } from '@/types';

const MODES: { id: ThemeMode; label: string }[] = [
  { id: 'light', label: 'settings.theme.light' },
  { id: 'dark', label: 'settings.theme.dark' },
  { id: 'system', label: 'settings.theme.system' },
];

const SWIPE_SPEEDS: { id: SwipeSpeed; label: string }[] = [
  { id: 'normal', label: 'settings.swipeSpeed.normal' },
  { id: 'fast', label: 'settings.swipeSpeed.fast' },
  { id: 'instant', label: 'settings.swipeSpeed.instant' },
];

interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

function SegmentedRow<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  const { bg, text, muted, border } = useTheme();
  const { t } = useTranslation();

  return (
    <View style={styles.segmentRow}>
      <Text style={[styles.rowText, styles.segmentRowTitle, { color: text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.segmentWrap, { borderColor: border, backgroundColor: bg }]}>
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <Pressable
              key={opt.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onChange(opt.id)}
              style={[styles.segmentItem, active && { backgroundColor: text }]}>
              <Text style={[styles.segmentText, { color: active ? bg : muted }]} numberOfLines={1}>
                {t(opt.label)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** 基礎設定（規格 §4.4）：只保留必要項目 + 整理進度管理 */
export default function SettingsScreen() {
  const { bg, text, muted, border, card, mode, setMode } = useTheme();
  const { t } = useTranslation();
  const session = useSession();
  const {
    confirmBeforeTrash,
    updateConfirmBeforeTrash,
    openTutorial,
    swipeSpeed,
    updateSwipeSpeed,
    highSensitivity,
    updateHighSensitivity,
  } = usePreferences();
  const [preferenceError, setPreferenceError] = useState(false);

  return (
    // 有原生 header，已處理頂部安全區；這裡只避開左右+底部導覽列（圖1底部被遮住問題）
    <SafeAreaView edges={['left', 'right', 'bottom']} style={[styles.root, { backgroundColor: bg }]}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, { borderColor: border, backgroundColor: card }]}>
          <SegmentedRow
            title={t('settings.appearanceSection')}
            options={MODES}
            value={mode}
            onChange={setMode}
          />
        </View>

        <Text style={[styles.label, { color: muted }]}>{t('settings.photoSortTitle')}</Text>
        <View style={[styles.card, { borderColor: border, backgroundColor: card }]}>
          <Pressable onPress={() => session.setSortOrder('newest')} style={styles.row}>
            <Text style={[styles.rowText, { color: text }]}>{t('settings.sortNewestToOldest')}</Text>
            {session.sortOrder === 'newest' ? <Text style={{ color: muted }}>✓</Text> : null}
          </Pressable>
          <Pressable onPress={() => session.setSortOrder('oldest')} style={styles.row}>
            <Text style={[styles.rowText, { color: text }]}>{t('settings.sortOldestToNewest')}</Text>
            {session.sortOrder === 'oldest' ? <Text style={{ color: muted }}>✓</Text> : null}
          </Pressable>
        </View>

        {/* ── 手勢方向自訂 ── */}
        <GestureSettingsSection sourceId={session.source.id} />

        <Text style={[styles.label, { color: muted }]}>{t('settings.swipeFeelSection')}</Text>
        <View style={[styles.card, { borderColor: border, backgroundColor: card }]}>
          <SegmentedRow
            title={t('settings.swipeSpeedTitle')}
            options={SWIPE_SPEEDS}
            value={swipeSpeed}
            onChange={(next) => {
              void updateSwipeSpeed(next).catch(() => setPreferenceError(true));
            }}
          />
          <View style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border }]}>
            <View style={styles.switchTextWrap}>
              <Text style={[styles.rowText, { color: text }]}>{t('settings.highSensitivityTitle')}</Text>
              <Text style={[styles.subText, { color: muted }]}>{t('settings.highSensitivityDesc')}</Text>
            </View>
            <Switch
              accessibilityLabel={t('settings.highSensitivityTitle')}
              value={highSensitivity}
              onValueChange={(value) => {
                void updateHighSensitivity(value).catch(() => setPreferenceError(true));
              }}
            />
          </View>
        </View>

        <Text style={[styles.label, { color: muted }]}>{t('common.trash')}</Text>
        <View style={[styles.card, { borderColor: border, backgroundColor: card }]}>
          <View style={styles.row}>
            <Text style={[styles.rowText, { color: text, flex: 1, paddingRight: 12 }]}>{t('settings.switchConfirmBeforeTrash')}</Text>
            <Switch
              accessibilityLabel={t('settings.switchConfirmBeforeTrash')}
              value={!confirmBeforeTrash}
              onValueChange={(value) => {
                void updateConfirmBeforeTrash(!value).catch(() => setPreferenceError(true));
              }}
            />
          </View>
        </View>

        {/* ── 操作教學 ── */}
        <Text style={[styles.label, { color: muted }]}>{t('settings.tutorialTitle')}</Text>
        <View style={[styles.card, { borderColor: border, backgroundColor: card }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              openTutorial();
              router.back();
            }}
            style={styles.row}>
            <Text style={[styles.rowText, { color: text }]}>{t('settings.retakeTutorial')}</Text>
            <Text style={{ color: muted }}>›</Text>
          </Pressable>
        </View>

        {/* ── 進行中的整理 ── */}
        <ActiveSessionsSection
          currentSessionId={session.sessionId}
          onResumeSession={session.resumeSession}
          onRestartFresh={session.restartFresh}
        />

        <View style={styles.aboutCard}>
          <Text style={[styles.aboutLine, { color: muted }]}>
            {t('settings.brandName')} · {t('settings.versionLine', { version: Application.nativeApplicationVersion || '1.0.2' })}
          </Text>
          <Text style={[styles.aboutMeta, { color: muted }]}>
            {t('settings.privacyLine')} · © 2026 PicSorter
          </Text>
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={preferenceError}
        title={t('settings.dialogPrefErrorTitle')}
        message={t('settings.dialogPrefErrorMessage')}
        confirmText={t('settings.dialogPrefErrorConfirm')}
        onConfirm={() => setPreferenceError(false)}
        onCancel={() => setPreferenceError(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 16, gap: 8, paddingBottom: 20 },
  label: { fontSize: 12, marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 11 },
  rowText: { fontSize: 15 },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: 10,
  },
  segmentRowTitle: {
    flexShrink: 1,
  },
  segmentWrap: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 8,
    padding: 2,
    gap: 2,
    flexShrink: 0,
  },
  segmentItem: {
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
  },
  switchTextWrap: {
    flex: 1,
    paddingRight: 12,
    gap: 2,
  },
  subText: {
    fontSize: 11,
  },
  aboutCard: {
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 12,
    gap: 2,
  },
  aboutLine: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  aboutMeta: {
    fontSize: 10,
    opacity: 0.75,
    textAlign: 'center',
    lineHeight: 15,
  },
});
