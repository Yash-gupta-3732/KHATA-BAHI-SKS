import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';

import { allowedShopEmail, getFirebaseAuth, isFirebaseConfigured } from '@/config/firebase';
import {
  PinVerifyResult,
  clearAppPin,
  getAppPin,
  setAppPin,
  verifyAppPinDetailed,
} from '@/services/pinService';

interface AuthContextValue {
  user: User | null;
  uid: string | null;
  isDemoMode: boolean;
  isLoading: boolean;
  isPinEnabled: boolean;
  isPinLocked: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  enterDemoMode: () => void;
  unlockWithPin: (pin: string) => Promise<PinVerifyResult>;
  enablePin: (pin: string) => Promise<void>;
  disablePin: () => Promise<void>;
  lockAppNow: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEMO_UID = 'demo-surya-jewellers';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [isLoading, setIsLoading] = useState(isFirebaseConfigured);
  const [isPinEnabled, setIsPinEnabled] = useState(false);
  const [isPinLocked, setIsPinLocked] = useState(false);

  const backgroundTimestampRef = useRef<number | null>(null);
  const activeUid = user?.uid ?? (isDemoMode ? DEMO_UID : null);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      return;
    }

    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (
        nextUser &&
        allowedShopEmail &&
        (nextUser.email || '').trim().toLowerCase() !== allowedShopEmail
      ) {
        await firebaseSignOut(auth);
        setUser(null);
        setIsPinEnabled(false);
        setIsPinLocked(false);
        setIsLoading(false);
        return;
      }

      setUser(nextUser);
      if (nextUser) {
        setIsDemoMode(false);
        const savedPin = await getAppPin(nextUser.uid);
        const hasPin = Boolean(savedPin);
        setIsPinEnabled(hasPin);
        setIsPinLocked(hasPin);
      } else {
        setIsPinEnabled(false);
        setIsPinLocked(false);
      }
      setIsLoading(false);
    });

    return unsub;
  }, []);

  // Re-lock automatically if app returns from background after > 15 seconds when PIN is enabled
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        backgroundTimestampRef.current = Date.now();
      } else if (nextState === 'active' && isPinEnabled && activeUid) {
        const leftAt = backgroundTimestampRef.current;
        if (leftAt && Date.now() - leftAt > 15_000) {
          setIsPinLocked(true);
        }
        backgroundTimestampRef.current = null;
      }
    });
    return () => subscription.remove();
  }, [isPinEnabled, activeUid]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!isFirebaseConfigured) {
      throw new Error(
        'Firebase is not configured yet. Add EXPO_PUBLIC_FIREBASE_* keys to .env or use Demo Preview.'
      );
    }
    const cleanEmail = email.trim();
    if (allowedShopEmail && cleanEmail.toLowerCase() !== allowedShopEmail) {
      throw new Error('Sirf authorized Official Shop ID se hi login ho sakta hai.');
    }
    const auth = getFirebaseAuth();
    await signInWithEmailAndPassword(auth, cleanEmail, password);
  }, []);

  const signOut = useCallback(async () => {
    setIsPinLocked(false);
    setIsPinEnabled(false);
    if (isDemoMode) {
      setIsDemoMode(false);
      return;
    }
    if (isFirebaseConfigured) {
      await firebaseSignOut(getFirebaseAuth());
    }
  }, [isDemoMode]);

  const enterDemoMode = useCallback(() => {
    setIsDemoMode(true);
    void getAppPin(DEMO_UID).then((savedPin) => {
      const hasPin = Boolean(savedPin);
      setIsPinEnabled(hasPin);
      setIsPinLocked(hasPin);
    });
  }, []);

  const unlockWithPin = useCallback(
    async (attempt: string): Promise<PinVerifyResult> => {
      if (!activeUid) {
        return { valid: false, lockedRemainingMs: 0, attemptsRemaining: 0 };
      }
      const res = await verifyAppPinDetailed(activeUid, attempt);
      if (res.valid) {
        setIsPinLocked(false);
      }
      return res;
    },
    [activeUid]
  );

  const enablePin = useCallback(
    async (pin: string) => {
      if (!activeUid) return;
      await setAppPin(activeUid, pin);
      setIsPinEnabled(true);
    },
    [activeUid]
  );

  const disablePin = useCallback(async () => {
    if (!activeUid) return;
    await clearAppPin(activeUid);
    setIsPinEnabled(false);
    setIsPinLocked(false);
  }, [activeUid]);

  const lockAppNow = useCallback(() => {
    if (isPinEnabled) {
      setIsPinLocked(true);
    }
  }, [isPinEnabled]);

  return (
    <AuthContext.Provider
      value={{
        user,
        uid: activeUid,
        isDemoMode,
        isLoading,
        isPinEnabled,
        isPinLocked,
        signIn,
        signOut,
        enterDemoMode,
        unlockWithPin,
        enablePin,
        disablePin,
        lockAppNow,
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
