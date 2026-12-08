import { useState, useEffect } from 'react';
import { SplashAdModal } from '@/components/SplashAdModal';
import { SpotlightTutorial } from '@/components/SpotlightTutorial';
import { StudioAnnouncementModal } from '@/components/StudioAnnouncementModal';
import { RootErrorBoundary } from '@/components/RootErrorBoundary';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import * as SystemUI from 'expo-system-ui';
import { StyleSheet } from 'react-native';
import { migrateDbIfNeeded, DATABASE_NAME } from '@/lib/db';
import { initMobileAds } from '@/lib/ads';
import {
  fetchActiveAnnouncement,
  markAnnouncementDismissed,
  type StudioAnnouncement,
} from '@/lib/announcements';
import { bindCrashGuardDb, installGlobalErrorHandler } from '@/lib/crash-guard';
import { PreferencesProvider, usePreferences } from '@/lib/preferences-context';
import { TargetsProvider } from '@/lib/targets-context';
import { SessionProvider } from '@/lib/session-context';
import { resolveTutorialModalVisible } from '@/lib/tutorial';
import { ThemeProvider, useTheme } from '@/lib/theme';
import { useTranslation } from '@/hooks/useTranslation';

// Initialize i18n and global JS error guard early
import '@/i18n';
installGlobalErrorHandler();

function ThemedStack() {
  const [showSplash, setShowSplash] = useState(true);
  const [splashSettled, setSplashSettled] = useState(false);
  const [announcement, setAnnouncement] = useState<StudioAnnouncement | null>(null);
  const [announcementSettled, setAnnouncementSettled] = useState(true);
  const { dark, bg, text } = useTheme();
  const { t } = useTranslation();
  const db = useSQLiteContext();
  const { tutorialVisible, setTutorialVisible } = usePreferences();

  useEffect(() => {
    if (showSplash) return;
    const timer = setTimeout(() => setSplashSettled(true), 200);
    return () => clearTimeout(timer);
  }, [showSplash]);

  useEffect(() => {
    if (announcement !== null || announcementSettled) return;
    const timer = setTimeout(() => setAnnouncementSettled(true), 200);
    return () => clearTimeout(timer);
  }, [announcement, announcementSettled]);

  const isSplashSettled = !showSplash && splashSettled;
  const isTutorialModalVisible = resolveTutorialModalVisible({
    splashSettled: isSplashSettled,
    announcementVisible: announcement !== null,
    announcementSettled,
    tutorialVisible,
  });

  useEffect(() => {
    bindCrashGuardDb(db);
    void initMobileAds();
    let active = true;
    void fetchActiveAnnouncement(db).then((item) => {
      if (active && item) setAnnouncement(item);
    });
    return () => {
      active = false;
    };
  }, [db]);

  // 深淺色跟著 App 主題走：狀態列圖示 + 底部導覽列按鈕 + 根視圖底色同步，
  // 避免圖1那種「內容深色、系統列卻白色」的斷層。
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(bg);
    try {
      NavigationBar.setStyle(dark ? 'dark' : 'light');
    } catch {
      // iOS / 舊機無導覽列：忽略
    }
  }, [dark, bg]);

  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <NavigationBar style={dark ? 'dark' : 'light'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: bg },
          // 原生 header 也要吃主題，否則設定頁會出現白底黑字 header 配深色內容（圖1）
          headerStyle: { backgroundColor: bg },
          headerTintColor: text,
          headerTitleStyle: { color: text },
          headerShadowVisible: false,
        }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="review" options={{ presentation: 'card', headerShown: true, title: t('navigation.review') }} />
        <Stack.Screen name="review-detail" options={{ presentation: 'card', headerShown: false }} />
        <Stack.Screen name="apply" options={{ presentation: 'card', headerShown: true, title: t('navigation.apply') }} />
        <Stack.Screen name="settings" options={{ presentation: 'card', headerShown: true, title: t('navigation.settings') }} />
      </Stack>
      <SplashAdModal visible={showSplash} onClose={() => setShowSplash(false)} />
      <StudioAnnouncementModal
        visible={isSplashSettled && announcement !== null}
        announcement={announcement}
        onDismiss={() => {
          if (announcement) {
            void markAnnouncementDismissed(db, announcement);
          }
          setAnnouncementSettled(false);
          setAnnouncement(null);
        }}
      />
      <SpotlightTutorial
        visible={isTutorialModalVisible}
        onClose={() => setTutorialVisible(false)}
      />
    </>
  );
}

export default function RootLayout() {
  return (
    <RootErrorBoundary>
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider>
          <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDbIfNeeded}>
            <ThemeProvider>
              <PreferencesProvider>
                <TargetsProvider>
                  <SessionProvider>
                    <ThemedStack />
                  </SessionProvider>
                </TargetsProvider>
              </PreferencesProvider>
            </ThemeProvider>
          </SQLiteProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
