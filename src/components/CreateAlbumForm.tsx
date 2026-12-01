import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { useTranslation } from '@/hooks/useTranslation';

interface CreateAlbumFormProps {
  value: string;
  onChangeText: (text: string) => void;
  saving: boolean;
  onSubmit: () => void;
}

/**
 * 新增虛擬目標相簿的表單頁。
 */
export function CreateAlbumForm({ value, onChangeText, saving, onSubmit }: CreateAlbumFormProps) {
  const { text, muted, border } = useTheme();
  const { t } = useTranslation();

  return (
    <View style={styles.createBody}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        autoFocus
        editable={!saving}
        placeholder={t('gestureAlbumSheet.inputPlaceholder')}
        placeholderTextColor={muted}
        accessibilityLabel={t('gestureAlbumSheet.inputAccessibility')}
        style={[styles.input, { color: text, borderColor: border }]}
        returnKeyType="done"
        onSubmitEditing={onSubmit}
      />
      <Text style={[styles.subtitle, { color: muted, marginTop: 8 }]}>
        {t('gestureAlbumSheet.createHint')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  createBody: { flex: 1, paddingHorizontal: 20, paddingTop: 10 },
  input: { borderWidth: 1, borderRadius: 14, minHeight: 48, padding: 12, fontSize: 16 },
  subtitle: { fontSize: 12, lineHeight: 16, marginBottom: 6 },
});
