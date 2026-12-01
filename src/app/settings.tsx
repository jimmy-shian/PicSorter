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
import type { ThemeMode } from '@/types';

const MODES: { id: ThemeMode; label: string }[] = [
  { id: 'light', label: 'settings.theme.light' },
  { id: 'dark', label: 'settings.theme.dark' },
  { id: 'system', label: 'settings.theme.system' },
];

/** 基礎設定（規格 §4.4）：只保留必要項目 + 整理進度管理 */
export default function SettingsScreen() {
  const { bg, text, muted, border, card, mode, setMode } = useTheme();
  const { t } = useTranslation();
  const session = useSession();
  const { confirmBeforeTrash, updateConfirmBeforeTrash, openTutorial } = usePreferences();
  const [preferenceError, setPreferenceError] = useState(false);

  return (
    // 有原生 header，已處理頂部安全區；這裡只避開左右+底部導覽列（圖1底部被遮住問題）
    <SafeAreaView edges={['left', 'right', 'bottom']} style={[styles.root, { backgroundColor: bg }]}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={[styles.label, { color: muted }]}>{t('settings.appearanceSection')}</Text>
        <View style={[styles.card, { borderColor: border, backgroundColor: card }]}>
          {MODES.map((m) => (
            <Pressable key={m.id} onPress={() => setMode(m.id)} style={styles.row}>
              <Text style={[styles.rowText, { color: text }]}>{t(m.label)}</Text>
              {mode === m.id ? <Text style={{ color: muted }}>✓</Text> : null}
            </Pressable>
          ))}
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
          <Text style={[styles.aboutAppName, { color: text }]}>
            {t('settings.brandName')}
          </Text>
          <Text style={[styles.aboutVersion, { color: muted }]}>
            {t('settings.versionLine', { version: Application.nativeApplicationVersion || '1.0.2' })}
          </Text>
          <View style={[styles.aboutDivider, { backgroundColor: border }]} />
          <Text style={[styles.aboutPrivacy, { color: muted }]}>
            {t('settings.privacyLine')}
          </Text>
          <Text style={[styles.aboutCopyright, { color: muted }]}>
            © 2026 PicSorter. All{'\u00A0'}rights{'\u00A0'}reserved.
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
  body: { padding: 16, gap: 8, paddingBottom: 32 },
  label: { fontSize: 12, marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  rowText: { fontSize: 15 },
  aboutCard: {
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 8,
    paddingHorizontal: 20,
    gap: 4,
  },
  aboutAppName: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  aboutVersion: {
    fontSize: 12,
    fontWeight: '500',
  },
  aboutDivider: {
    width: 36,
    height: 1,
    marginVertical: 8,
  },
  aboutPrivacy: {
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
    maxWidth: '92%',
  },
  aboutCopyright: {
    fontSize: 11,
    marginTop: 4,
    opacity: 0.7,
    textAlign: 'center',
    lineHeight: 16,
  },
});
