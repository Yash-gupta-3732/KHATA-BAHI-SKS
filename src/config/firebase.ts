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

export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance;
  const app = ensureApp();

  if (Platform.OS === 'web') {
    authInstance = getAuth(app);
    return authInstance;
  }

  try {
    // At runtime in Metro, firebase/auth resolves to @firebase/auth's react-native bundle
    // which exports getReactNativePersistence.
    const rnAuthModule = FirebaseAuthModule as typeof FirebaseAuthModule & {
      getReactNativePersistence?: (storage: typeof AsyncStorage) => FirebaseAuthModule.Persistence;
    };
    if (typeof rnAuthModule.getReactNativePersistence === 'function') {
      authInstance = initializeAuth(app, {
        persistence: rnAuthModule.getReactNativePersistence(AsyncStorage),
      });
    } else {
      authInstance = getAuth(app);
    }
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
