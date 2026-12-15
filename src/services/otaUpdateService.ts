import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

import { confirmAction, showAlert } from '@/utils/dialogs';

let checkInFlight = false;

export function getInstalledUpdateSummary(): string {
  if (Platform.OS === 'web' || !Updates.isEnabled) {
    return 'Installed App Version';
  }
  const channel = Updates.channel ? `Channel: ${Updates.channel}` : 'OTA Ready';
  const runtime = Updates.runtimeVersion ? `v${Updates.runtimeVersion}` : '';
  return [runtime, channel].filter(Boolean).join(' • ') || 'OTA Ready';
}

export async function checkAndPromptForOtaUpdate(manual = false): Promise<void> {
  if (checkInFlight) return;

  if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) {
    if (manual) {
      showAlert(
        'App Updates',
        'Automatic in-app updates sirf installed mobile APK build par active hote hain.'
      );
    }
    return;
  }

  checkInFlight = true;
  try {
    const checkResult = await Updates.checkForUpdateAsync();
    if (!checkResult.isAvailable) {
      if (manual) {
        showAlert('Up-To-Date', 'Aapke phone par Khata Bahi ka latest version chal raha hai.');
      }
      return;
    }

    const fetchResult = await Updates.fetchUpdateAsync();
    if (fetchResult.isNew || manual) {
      confirmAction({
        title: 'Naya App Update Taiyaar Hai!',
        message:
          'Khata Bahi ka naya update download ho chuka hai. Abhi app restart karke latest features paayein?',
        confirmText: 'Update & Restart',
        cancelText: 'Baad Mein',
        destructive: false,
        onConfirm: async () => {
          await Updates.reloadAsync();
        },
      });
    }
  } catch (err) {
    if (manual) {
      showAlert(
        'Update Check Failed',
        err instanceof Error ? err.message : 'Internet check karke dobara koshish karein.'
      );
    }
  } finally {
    checkInFlight = false;
  }
}
