import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useTheme } from '@/lib/theme';
import { useTranslation } from '@/hooks/useTranslation';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  abandonSession,
  clearAllRecords,
  getOpenSessions,
  type OpenSessionInfo,
} from '@/lib/db';

function formatDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d
    .getMinutes()
    .toString()
    .padStart(2, '0')}`;
}

interface ActiveSessionsSectionProps {
  currentSessionId: string | null;
  onResumeSession: (id: string) => Promise<boolean>;
  onRestartFresh: () => Promise<void>;
}

/**
 * 設定頁「進行中的整理」區塊：列出未結案工作、恢復、捨棄與清除全部紀錄。
 */
export function ActiveSessionsSection({
  currentSessionId,
  onResumeSession,
  onRestartFresh,
}: ActiveSessionsSectionProps) {
  const { text, muted, border, card, danger } = useTheme();
  const { t } = useTranslation();
  const db = useSQLiteContext();

  const [records, setRecords] = useState<OpenSessionInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [discardTarget, setDiscardTarget] = useState<OpenSessionInfo | null>(null);
  const [clearAllVisible, setClearAllVisible] = useState(false);
  const [resumeFailed, setResumeFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setRecords(await getOpenSessions(db));
    } catch {
      // 讀取失敗不阻斷設定頁
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const handleResume = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await onResumeSession(id);
      if (!ok) {
        setResumeFailed(true);
        await refresh();
        return;
      }
      router.back();
    } finally {
      setBusy(false);
    }
  };

  const confirmDiscard = async () => {
    if (!discardTarget) return;
    const info = discardTarget;
    setDiscardTarget(null);
    setBusy(true);
    try {
      await abandonSession(db, info.id);
      // 捨棄的正是目前工作時，重建一個乾淨工作，避免後續寫入孤兒列
      if (info.id === currentSessionId) await onRestartFresh();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const confirmClearAll = async () => {
    setClearAllVisible(false);
    setBusy(true);
    try {
      await clearAllRecords(db);
      await onRestartFresh();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <View style={styles.sectionHeader}>
        <Text style={[styles.label, { color: muted }]}>{t('settings.progressSection')}</Text>
        <Pressable accessibilityRole="button" onPress={() => setClearAllVisible(true)} hitSlop={8}>
          <Text style={[styles.clearText, { color: danger }]}>{t('settings.clearHistoryShort')}</Text>
        </Pressable>
      </View>
      <View style={[styles.card, { borderColor: border, backgroundColor: card }]}>
        {records.length === 0 ? (
          <Text style={[styles.emptyText, { color: muted }]}>{t('settings.noActiveProgress')}</Text>
        ) : (
          records.map((r) => {
            const isCurrent = r.id === currentSessionId;
            return (
              <View key={r.id} style={styles.recordRow}>
                <View style={styles.recordText}>
                  {/* 時間即標題：單行不換行，（目前）以徽章呈現不擠標題 */}
                  <View style={styles.recordTitleRow}>
                    <Text style={[styles.recordDate, { color: text }]} numberOfLines={1}>
                      {formatDate(r.created_at)}
                    </Text>
                    {isCurrent ? (
                      <View style={[styles.currentBadge, { borderColor: border }]}>
                        <Text style={[styles.currentBadgeText, { color: muted }]}>{t('common.current')}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.rowText, { color: text }]} numberOfLines={1}>
                    {r.source_album_title}
                  </Text>
                  {/* 原位置改放總張數語意：共幾張＋待刪幾張，單行省略 */}
                  <Text style={[styles.recordSub, { color: muted }]} numberOfLines={1}>
                    {t('settings.progressStats', { total: r.decision_count, trash: r.trash_count })}
                  </Text>
                </View>
                <View style={styles.recordActions}>
                  <Pressable
                    onPress={() => void handleResume(r.id)}
                    style={[styles.miniBtn, { borderColor: text, backgroundColor: card }]}>
                    <Text style={[styles.miniBtnText, { color: text }]}>{t('settings.resumeShort')}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setDiscardTarget(r)}
                    style={[styles.miniBtn, { borderColor: border }]}>
                    <Text style={[styles.miniBtnText, { color: muted }]}>{t('common.discard')}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </View>

      <ConfirmDialog
        visible={discardTarget !== null}
        title={t('settings.dialogDiscardProgressTitle')}
        message={
          discardTarget
            ? t('settings.discardMessage', { title: discardTarget.source_album_title, done: discardTarget.decision_count })
            : undefined
        }
        confirmText={t('settings.dialogDiscardProgressConfirm')}
        destructive
        busy={busy}
        onConfirm={() => void confirmDiscard()}
        onCancel={() => setDiscardTarget(null)}
      />
      <ConfirmDialog
        visible={clearAllVisible}
        title={t('settings.dialogClearHistoryTitle')}
        message={t('settings.dialogClearHistoryMessage')}
        confirmText={t('settings.dialogClearHistoryConfirm')}
        destructive
        busy={busy}
        onConfirm={() => void confirmClearAll()}
        onCancel={() => setClearAllVisible(false)}
      />
      <ConfirmDialog
        visible={resumeFailed}
        title={t('settings.dialogProgressNotFoundTitle')}
        message={t('settings.dialogProgressNotFoundMessage')}
        confirmText={t('settings.dialogProgressNotFoundConfirm')}
        onConfirm={() => setResumeFailed(false)}
        onCancel={() => setResumeFailed(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  label: { fontSize: 12 },
  card: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14 },
  rowText: { fontSize: 15 },
  emptyText: { fontSize: 13, paddingVertical: 10 },
  recordRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10 },
  recordText: { flex: 1, flexShrink: 1, minWidth: 0, gap: 2 },
  recordTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  recordDate: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  currentBadge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, flexShrink: 0 },
  currentBadgeText: { fontSize: 11 },
  recordSub: { fontSize: 12, marginTop: 2 },
  recordActions: { flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center', gap: 6, flexShrink: 0 },
  miniBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 54,
  },
  miniBtnText: { fontSize: 12, fontWeight: '700' },
  clearText: { fontSize: 12, fontWeight: '600' },
});
