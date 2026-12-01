import type { RefObject } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { AlbumEntry } from '@/lib/album-order';
import { useTheme } from '@/lib/theme';
import { useTranslation } from '@/hooks/useTranslation';

const ACCENT = '#168BFF';

interface GestureAlbumSelectPageProps {
  listRef: RefObject<FlatList<AlbumEntry> | null>;
  anchor: 'up' | 'down';
  available: AlbumEntry[];
  upId: string | null;
  downId: string | null;
  shortcutIds: string[];
  query: string;
  keyword: string;
  saving: boolean;
  onSelect: (albumId: string) => void;
}

/**
 * 手勢目標相簿選擇列表（支援上滑 / 下滑分頁切換與捷徑標記）。
 */
export function GestureAlbumSelectPage({
  listRef,
  anchor,
  available,
  upId,
  downId,
  shortcutIds,
  query,
  keyword,
  saving,
  onSelect,
}: GestureAlbumSelectPageProps) {
  const { card, text, muted, border } = useTheme();
  const { t } = useTranslation();

  return (
    <FlatList
      ref={listRef}
      key={anchor}
      data={available}
      keyExtractor={(entry) => entry.id}
      style={styles.body}
      contentContainerStyle={styles.listContent}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={
        <Text style={{ color: muted, paddingVertical: 24 }}>
          {query ? t('gestureAlbumSheet.emptySearch', { keyword: keyword.trim() }) : t('gestureAlbumSheet.emptyAll')}
        </Text>
      }
      renderItem={({ item }) => {
        const index = shortcutIds.indexOf(item.id);
        const selected = anchor === 'up' ? upId === item.id : downId === item.id;
        return (
          <Pressable
            disabled={saving}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`${item.title}${anchor === 'down' && index >= 0 ? t('gestureAlbumSheet.shortcutPositionSuffix', { index: index + 1 }) : ''}`}
            style={[
              styles.albumRow,
              {
                backgroundColor: selected ? '#168bff1c' : card,
                borderColor: selected ? ACCENT : border,
                borderWidth: selected ? 1.5 : StyleSheet.hairlineWidth,
              },
            ]}
            onPress={() => onSelect(item.id)}>
            <View style={styles.albumName}>
              <Text
                numberOfLines={1}
                style={{
                  color: selected ? (anchor === 'up' ? ACCENT : text) : text,
                  fontSize: 14.5,
                  fontWeight: selected ? '600' : '400',
                }}>
                {item.title}
              </Text>
            </View>
            <Text
              style={{
                width: 22,
                color: selected ? ACCENT : 'transparent',
                fontSize: 16,
                textAlign: 'center',
                fontWeight: '700',
              }}>
              ✓
            </Text>
            {/* 上滑不用快捷設定，僅下滑且已被設為快捷時顯示標籤 */}
            {anchor === 'down' && index >= 0 && (
              <View style={[styles.shortcutBadge, { borderColor: ACCENT }]}>
                <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ color: text, fontSize: 11, fontWeight: '700' }}>
                  {index + 1}
                </Text>
              </View>
            )}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, minHeight: 0, marginHorizontal: 16 },
  listContent: { paddingVertical: 4, gap: 6, paddingBottom: 16 },
  albumRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    gap: 8,
  },
  albumName: { flex: 1, minWidth: 0 },
  shortcutBadge: {
    borderWidth: 1,
    borderRadius: 8,
    minWidth: 24,
    height: 22,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#168bff18',
  },
});
