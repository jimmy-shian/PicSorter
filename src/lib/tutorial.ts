import type * as SQLite from 'expo-sqlite';
import { getPref, setPref } from './db';

export const TUTORIAL_VERSION = '2';
export const TUTORIAL_VERSION_PREF_KEY = 'tutorial_seen_version';
export const LEGACY_TUTORIAL_SEEN_KEY = 'has_seen_tutorial';

export interface TutorialModalVisibilityInput {
  splashSettled: boolean;
  announcementVisible: boolean;
  announcementSettled: boolean;
  tutorialVisible: boolean;
}

export function shouldShowTutorialOnLaunch(seenVersion: string): boolean {
  return seenVersion.trim() !== TUTORIAL_VERSION;
}

export function resolveTutorialModalVisible(input: TutorialModalVisibilityInput): boolean {
  return (
    input.splashSettled &&
    !input.announcementVisible &&
    input.announcementSettled &&
    input.tutorialVisible
  );
}

export async function hasSeenCurrentTutorial(db: SQLite.SQLiteDatabase): Promise<boolean> {
  const seenVersion = await getPref(db, TUTORIAL_VERSION_PREF_KEY, '');
  return !shouldShowTutorialOnLaunch(seenVersion);
}

export async function markCurrentTutorialSeen(db: SQLite.SQLiteDatabase): Promise<void> {
  await setPref(db, TUTORIAL_VERSION_PREF_KEY, TUTORIAL_VERSION);
  await setPref(db, LEGACY_TUTORIAL_SEEN_KEY, 'true');
}
