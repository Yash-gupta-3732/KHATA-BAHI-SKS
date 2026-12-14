import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const PIN_KEY_PREFIX = 'khata_bahi_pin_';

function pinStorageKey(uid: string): string {
  // SecureStore keys allow alphanumeric, '.', '-', '_'
  const safeUid = uid.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${PIN_KEY_PREFIX}${safeUid}`;
}

export async function getAppPin(uid: string): Promise<string | null> {
  const key = pinStorageKey(uid);
  try {
    if (Platform.OS === 'web') {
      return await AsyncStorage.getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function setAppPin(uid: string, pin: string): Promise<void> {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const key = pinStorageKey(uid);
  if (Platform.OS === 'web') {
    await AsyncStorage.setItem(key, pin);
    return;
  }
  await SecureStore.setItemAsync(key, pin, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearAppPin(uid: string): Promise<void> {
  const key = pinStorageKey(uid);
  if (Platform.OS === 'web') {
    await AsyncStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function verifyAppPin(uid: string, attempt: string): Promise<boolean> {
  const saved = await getAppPin(uid);
  if (!saved) return true;
  return saved === attempt;
}
