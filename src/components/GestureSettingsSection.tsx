import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { usePreferences } from '@/lib/preferences-context';
import { useTargets } from '@/lib/targets-context';
import { useTranslation } from '@/hooks/useTranslation';
import { GestureAlbumSheet } from '@/components/GestureAlbumSheet';
import type { GestureAction, GestureDirection } from '@/types';

const GESTURE_DIRS: { dir: GestureDirection; label: string; icon: string }[] = [
  { dir: 'up', label: 'settings.gesture.up', icon: '↑' },
  { dir: 'down', label: 'settings.gesture.down', icon: '↓' },
  { dir: 'left', label: 'settings.gesture.left', icon: '←' },
  { dir: 'right', label: 'settings.gesture.right', icon: '→' },
];

const GESTURE_ACTIONS: { action: GestureAction; label: string; desc: string }[] = [
  { action: 'album', label: 'settings.gesture.actionAlbum', desc: 'settings.gesture.actionAlbumDesc' },
  { action: 'trash', label: 'settings.gesture.actionTrash', desc: 'settings.gesture.actionTrashDesc' },
  { action: 'skip', label: 'settings.gesture.actionSkip', desc: 'settings.gesture.actionSkipDesc' },
  { action: 'inspect', label: 'settings.gesture.actionInspect', desc: 'settings.gesture.actionInspectDesc' },
  { action: 'none', label: 'settings.gesture.actionNone', desc: 'settings.gesture.actionNoneDesc' },
];

function actionLabel(act: GestureAction): string {
  return GESTURE_ACTIONS.find((a) => a.action === act)?.label ?? act;
}

interface GestureSettingsSectionProps {
  sourceId: string | null;
}

/**
 * 設定頁「手勢方向自訂」區塊：管理目標相簿入口與四方向動作互換選擇器。
 */
export function GestureSettingsSection({ sourceId }: GestureSettingsSectionProps) {
  const { bg, text, muted, border, card } = useTheme();
  const { t } = useTranslation();
  const { gestureSettings, updateGestureSetting } = usePreferences();
  const { targets, selectedTargetId, downTargetId, shortcutIds, refreshTargets } = useTargets();

  const [gestureTargetsVisible, setGestureTargetsVisible] = useState(false);
  const [pickingDir, setPickingDir] = useState<GestureDirection | null>(null);

  const upAlbumTitle = targets.find((item) => item.id === selectedTargetId)?.title ?? null;
  const downAlbumTitle = targets.find((item) => item.id === downTargetId)?.title ?? null;

  const actionDescription = (act: GestureAction, fallbackDescKey: string): string => {
    if (act === 'album' && upAlbumTitle) {
      return t('settings.gesture.actionAlbumDescWithName', { album: upAlbumTitle });
    }
    if (act === 'inspect' && downAlbumTitle) {
      return t('settings.gesture.actionInspectDescWithName', { album: downAlbumTitle });
    }
    return t(fallbackDescKey);
  };

  /** 選擇手勢動作：若與另一方向衝突則自動互換，none 允許多重 */
  const handlePickAction = async (action: GestureAction) => {
    if (!pickingDir) return;
    const dir = pickingDir;
    setPickingDir(null);

    if (action !== 'none') {
      // 找出已佔用這個 action 的方向
      const conflictDir = (Object.entries(gestureSettings) as [GestureDirection, GestureAction][]).find(
        ([d, a]) => d !== dir && a === action,
      );
      if (conflictDir) {
        // 互換：把衝突方向設為當前方向原本的 action
        const oldAction = gestureSettings[dir];
        await updateGestureSetting(conflictDir[0], oldAction);
      }
    }
    await updateGestureSetting(dir, action);
  };

  return (
    <>
      <Text style={[styles.label, { color: muted }]}>{t('settings.gestureSectionTitle')}</Text>
      <View style={[styles.card, { borderColor: border, backgroundColor: card }]}>
        <Pressable accessibilityRole="button" onPress={() => setGestureTargetsVisible(true)} style={styles.row}>
          <Text style={[styles.rowText, { color: text }]}>{t('settings.classifyAlbumSection')}</Text>
          <Text style={{ color: muted }}>›</Text>
        </Pressable>
        {GESTURE_DIRS.map((g) => {
          const currentAction = gestureSettings[g.dir];
          return (
            <Pressable key={g.dir} onPress={() => setPickingDir(g.dir)} style={styles.row}>
              <View style={styles.gestureRowLeft}>
                <Text style={[styles.gestureIcon, { color: muted }]}>{g.icon}</Text>
                <Text style={[styles.rowText, { color: text }]}>{t(g.label)}</Text>
              </View>
              <Text style={[styles.gestureAction, { color: muted }]}>{t(actionLabel(currentAction))} ›</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.gestureHint, { color: muted }]}>
        {t('settings.gestureHint')}
      </Text>

      {gestureTargetsVisible && (
        <GestureAlbumSheet
          visible
          sourceId={sourceId}
          anchor="up"
          upId={selectedTargetId}
          downId={downTargetId}
          shortcutIds={shortcutIds}
          onClose={() => setGestureTargetsVisible(false)}
          onSaved={refreshTargets}
        />
      )}

      {/* ── 手勢動作選擇器 Modal ── */}
      <Modal visible={pickingDir !== null} transparent animationType="fade" onRequestClose={() => setPickingDir(null)}>
        <Pressable style={styles.pickerBackdrop} onPress={() => setPickingDir(null)}>
          <Pressable style={[styles.pickerCard, { backgroundColor: bg, borderColor: border }]} onPress={() => {}}>
            <View style={styles.pickerHeader}>
              <Text style={[styles.pickerTitle, { color: text }]} numberOfLines={1}>
                {pickingDir ? t(GESTURE_DIRS.find((g) => g.dir === pickingDir)?.label ?? '') : ''}{t('settings.pickerSuffix')}
              </Text>
              <Pressable
                onPress={() => setPickingDir(null)}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                hitSlop={12}
                style={[styles.pickerCloseBtn, { backgroundColor: card, borderColor: border }]}>
                <Text style={[styles.pickerCloseText, { color: muted }]}>✕</Text>
              </Pressable>
            </View>
            <Text style={[styles.pickerSubtitle, { color: muted }]}>
              {t('settings.pickerSubtitle')}
            </Text>
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 10 }}>
              {GESTURE_ACTIONS.map((a) => {
                const isActive = pickingDir ? gestureSettings[pickingDir] === a.action : false;
                // 找出哪個方向已經佔用了此 action（排除 none 與自身）
                const occupiedBy =
                  a.action !== 'none' && pickingDir
                    ? (Object.entries(gestureSettings) as [GestureDirection, GestureAction][]).find(
                        ([d, act]) => d !== pickingDir && act === a.action,
                      )
                    : undefined;
                const occupiedDirection = occupiedBy
                  ? GESTURE_DIRS.find((g) => g.dir === occupiedBy[0])
                  : undefined;

                return (
                  <Pressable
                    key={a.action}
                    onPress={() => void handlePickAction(a.action)}
                    accessibilityLabel={
                      occupiedDirection
                        ? t('settings.accessibilitySwapBadge', {
                            pickingDirLabel: pickingDir ? t(GESTURE_DIRS.find((g) => g.dir === pickingDir)?.label ?? '') : '',
                            newLabel: t(a.label),
                            occupiedDirLabel: t(occupiedDirection.label),
                            oldLabel: pickingDir ? t(actionLabel(gestureSettings[pickingDir])) : '',
                          })
                        : undefined
                    }
                    style={[
                      styles.pickerRow,
                      { borderColor: isActive ? text : border, backgroundColor: isActive ? card : 'transparent' },
                    ]}>
                    <View style={styles.pickerContent}>
                      <Text style={[styles.rowText, { color: text, fontWeight: isActive ? '700' : '500' }]}>
                        {t(a.label)}
                      </Text>
                      <Text style={[styles.pickerDesc, { color: muted }]}>
                        {actionDescription(a.action, a.desc)}
                      </Text>
                      {occupiedDirection && (
                        <View style={[styles.swapTag, { borderColor: border, backgroundColor: card }]}>
                          <Text style={[styles.swapTagText, { color: muted }]}>
                            {t('settings.swapOccupiedTag', {
                              icon: occupiedDirection.icon,
                              dir: t(occupiedDirection.label),
                            })}
                          </Text>
                        </View>
                      )}
                    </View>
                    {isActive ? <Text style={{ color: text, fontSize: 16, fontWeight: '700' }}>✓</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  rowText: { fontSize: 15 },
  gestureRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  gestureIcon: { fontSize: 16, width: 20, textAlign: 'center' },
  gestureAction: { fontSize: 13, flexShrink: 1, textAlign: 'right', marginLeft: 12 },
  gestureHint: { fontSize: 11, marginTop: 2, paddingHorizontal: 4 },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  pickerCard: {
    maxHeight: '85%',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pickerTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
  },
  pickerCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerCloseText: {
    fontSize: 13,
    fontWeight: '700',
  },
  pickerSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 4,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  pickerContent: {
    flex: 1,
    minWidth: 0,
  },
  pickerDesc: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  swapTag: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 6,
  },
  swapTagText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
