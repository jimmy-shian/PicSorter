import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAssetAlbumTitles } from '@/lib/media';
import { useTheme } from '@/lib/theme';
import { useTranslation } from '@/hooks/useTranslation';

interface AssetAlbumsModalProps {
  visible: boolean;
  assetId: string | null;
  creationTime?: number | null;
  onClose: () => void;
}

function formatCreationTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 查看照片建立時間與所在系統相簿位置的底部彈窗。
 */
export function AssetAlbumsModal({ visible, assetId, creationTime, onClose }: AssetAlbumsModalProps) {
  const { bg, text, muted, border, card } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<{ loading: boolean; albums: string[] }>({
    loading: false,
    albums: [],
  });

  useEffect(() => {
    if (!visible || !assetId) return;
    let active = true;
    void (async () => {
      await Promise.resolve();
      if (!active) return;
      setState({ loading: true, albums: [] });
      try {
        const titles = await getAssetAlbumTitles(assetId);
        if (active) setState({ loading: false, albums: titles });
      } catch {
        if (active) setState({ loading: false, albums: [] });
      }
    })();
    return () => {
      active = false;
    };
  }, [visible, assetId]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: bg, borderColor: border, paddingBottom: insets.bottom + 16 }]}
          onPress={() => {}}>
          <View style={styles.sheetHandle} />
          <Text style={[styles.sheetTitle, { color: text }]}>{t('home.whichAlbums')}</Text>
          {creationTime ? (
            <View style={[styles.inspectRow, { borderColor: border, backgroundColor: card }]}>
              <Text style={[styles.inspectMetaLabel, { color: muted }]}>{t('home.inspectDate')}</Text>
              <Text style={[styles.inspectText, { color: text }]}>{formatCreationTime(creationTime)}</Text>
            </View>
          ) : null}
          {state.loading ? (
            <Text style={[styles.sheetEmpty, { color: muted }]}>{t('common.reading')}</Text>
          ) : state.albums.length === 0 ? (
            <Text style={[styles.sheetEmpty, { color: muted }]}>{t('home.noAlbumInfo')}</Text>
          ) : (
            <ScrollView style={styles.albumList}>
              {state.albums.map((name) => (
                <View key={name} style={[styles.inspectRow, { borderColor: border, backgroundColor: card }]}>
                  <Text style={[styles.inspectText, { color: text }]} numberOfLines={1}>{name}</Text>
                </View>
              ))}
            </ScrollView>
          )}
          <Pressable style={[styles.sheetDone, { backgroundColor: text }]} onPress={onClose}>
            <Text style={[styles.sheetDoneText, { color: bg }]}>{t('common.close')}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 6,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#A8A29E',
    marginBottom: 6,
  },
  sheetTitle: { fontSize: 16, fontWeight: '800' },
  sheetEmpty: { fontSize: 13, textAlign: 'center', paddingVertical: 16, lineHeight: 19 },
  albumList: { maxHeight: 320 },
  inspectRow: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 8 },
  inspectMetaLabel: { fontSize: 11, fontWeight: '600', marginBottom: 2 },
  inspectText: { fontSize: 15 },
  sheetDone: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  sheetDoneText: { fontSize: 15, fontWeight: '700' },
});
