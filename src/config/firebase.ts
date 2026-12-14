import AsyncStorage from '@react-native-async-storage/async-storage';
import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import * as FirebaseAuthModule from 'firebase/auth';
import { Auth, getAuth, initializeAuth } from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { Platform } from 'react-native';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '',
};

export const allowedShopEmail = (process.env.EXPO_PUBLIC_SHOP_EMAIL || '').trim().toLowerCase();

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.appId &&
    !firebaseConfig.apiKey.startsWith('your-') &&
    !firebaseConfig.projectId.startsWith('your-')
);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

function ensureApp(): FirebaseApp {
  if (appInstance) return appInstance;
  if (getApps().length > 0) {
    appInstance = getApp();
    return appInstance;
  }
  const safeConfig = isFirebaseConfigured
    ? firebaseConfig
    : {
        apiKey: 'demo-unconfigured-key',
        authDomain: 'demo-unconfigured.firebaseapp.com',
        projectId: 'demo-unconfigured',
        storageBucket: 'demo-unconfigured.appspot.com',
        messagingSenderId: '000000000000',
        appId: '1:000000000000:web:000000000000',
      };
  appInstance = initializeApp(safeConfig);
  return appInstance;
}

function createAsyncStoragePersistence(): FirebaseAuthModule.Persistence {
  class AsyncStoragePersistence {
    static type = 'LOCAL' as const;
    readonly type = 'LOCAL' as const;

    async _isAvailable(): Promise<boolean> {
      try {
        const probeKey = '__firebase_auth_probe__';
        await AsyncStorage.setItem(probeKey, '1');
        await AsyncStorage.removeItem(probeKey);
        return true;
      } catch {
        return false;
      }
    }

    _set(key: string, value: unknown): Promise<void> {
      return AsyncStorage.setItem(key, JSON.stringify(value));
    }

    async _get<T>(key: string): Promise<T | null> {
      const raw = await AsyncStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    }

    _remove(key: string): Promise<void> {
      return AsyncStorage.removeItem(key);
    }

    _addListener(): void {}
    _removeListener(): void {}
  }

  return AsyncStoragePersistence as unknown as FirebaseAuthModule.Persistence;
}

export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance;
  const app = ensureApp();

  if (Platform.OS === 'web') {
    try {
      authInstance = initializeAuth(app, {
        persistence: [
          FirebaseAuthModule.indexedDBLocalPersistence,
          FirebaseAuthModule.browserLocalPersistence,
        ],
      });
    } catch {
      authInstance = getAuth(app);
      void FirebaseAuthModule.setPersistence(
        authInstance,
        FirebaseAuthModule.browserLocalPersistence
      ).catch(() => undefined);
    }
    return authInstance;
  }

  try {
    // Prefer native getReactNativePersistence when Metro resolves @firebase/auth RN build,
    // and fall back to an equivalent AsyncStorage adapter if needed so login always persists.
    const rnAuthModule = FirebaseAuthModule as typeof FirebaseAuthModule & {
      getReactNativePersistence?: (storage: typeof AsyncStorage) => FirebaseAuthModule.Persistence;
    };
    const persistence =
      typeof rnAuthModule.getReactNativePersistence === 'function'
        ? rnAuthModule.getReactNativePersistence(AsyncStorage)
        : createAsyncStoragePersistence();

    authInstance = initializeAuth(app, { persistence });
  } catch {
    authInstance = getAuth(app);
  }
  return authInstance;
}

export function getFirebaseDb(): Firestore {
  if (dbInstance) return dbInstance;
  const app = ensureApp();

  try {
    if (Platform.OS === 'web') {
      dbInstance = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } else {
      // Enable long-polling auto-detection for intermittent rural/shop mobile connections.
      // Combined with AsyncStorage snapshot caching in offlineCache.ts for instant cold starts.
      dbInstance = initializeFirestore(app, {
        localCache: memoryLocalCache(),
        experimentalAutoDetectLongPolling: true,
      });
    }
  } catch {
    dbInstance = getFirestore(app);
  }

  return dbInstance;
}
