import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Palette, Radii, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { getPinLockoutRemainingMs } from '@/services/pinService';
import { confirmAction } from '@/utils/dialogs';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

export function PinLockScreen() {
  const { uid, unlockWithPin, signOut } = useAuth();
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [checking, setChecking] = useState(false);
  const [lockSeconds, setLockSeconds] = useState(0);

  useEffect(() => {
    if (!uid) return;
    void getPinLockoutRemainingMs(uid).then((ms) => {
      if (ms > 0) {
        setLockSeconds(Math.ceil(ms / 1000));
      }
    });
  }, [uid]);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = setTimeout(() => {
      setLockSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [lockSeconds]);

  const handleDigit = async (d: string) => {
    if (checking || lockSeconds > 0) return;
    setErrorMsg('');
    if (d === 'del') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    if (!d || pin.length >= 4) return;
    const next = pin + d;
    setPin(next);

    if (next.length === 4) {
      setChecking(true);
      const res = await unlockWithPin(next);
      setChecking(false);
      if (!res.valid) {
        setPin('');
        if (res.lockedRemainingMs > 0) {
          const secs = Math.ceil(res.lockedRemainingMs / 1000);
          setLockSeconds(secs);
          setErrorMsg(`Bahut zyada galat tries — ${secs}s baad dobara koshish karein.`);
        } else {
          setErrorMsg(`Galat PIN (${res.attemptsRemaining} tries remaining)`);
        }
      }
    }
  };

  const handleForgotPin = () => {
    confirmAction({
      title: 'Sign Out?',
      message: 'PIN bhool gaye hain toh account sign out karke dobara login kar sakte hain.',
      confirmText: 'Sign Out',
      destructive: true,
      onConfirm: () => signOut(),
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.brandBox}>
        <View style={styles.iconCircle}>
          <Ionicons name="lock-closed" size={28} color={Palette.gold} />
        </View>
        <Text style={styles.shopTitle}>Jewellers Surya Kumar & Sons</Text>
        <Text style={styles.subtitle}>4-Digit Quick Khata PIN Daalein</Text>
      </View>

      <View style={styles.dotsRow}>
        {[0, 1, 2, 3].map((idx) => {
          const filled = idx < pin.length;
          return <View key={idx} style={[styles.dot, filled && styles.dotFilled]} />;
        })}
      </View>

      {lockSeconds > 0 ? (
        <Text style={styles.errorText}>
          Too many wrong PIN attempts — {lockSeconds}s baad dobara koshish karein.
        </Text>
      ) : errorMsg ? (
        <Text style={styles.errorText}>{errorMsg}</Text>
      ) : (
        <View style={styles.errorPlaceholder} />
      )}

      <View style={styles.keypad}>
        {DIGITS.map((item, idx) => {
          if (item === '') {
            return <View key={idx} style={styles.keyEmpty} />;
          }
          if (item === 'del') {
            return (
              <Pressable
                key={idx}
                onPress={() => void handleDigit('del')}
                style={({ pressed }) => [styles.keyBtn, pressed && styles.keyBtnPressed]}>
                <Ionicons name="backspace-outline" size={24} color={Palette.maroon} />
              </Pressable>
            );
          }
          return (
            <Pressable
              key={idx}
              onPress={() => void handleDigit(item)}
              style={({ pressed }) => [styles.keyBtn, pressed && styles.keyBtnPressed]}>
              <Text style={styles.keyText}>{item}</Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable onPress={handleForgotPin} style={styles.forgotBtn}>
        <Text style={styles.forgotText}>PIN bhool gaye? Sign Out karein</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.ivoryBg,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xxxl,
    paddingHorizontal: Spacing.xl,
  },
  brandBox: {
    alignItems: 'center',
    marginTop: Spacing.lg,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Palette.maroon,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Palette.gold,
    marginBottom: Spacing.md,
  },
  shopTitle: {
    ...Typography.title,
    color: Palette.maroon,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.body,
    color: Palette.textSecondary,
    marginTop: Spacing.xs,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: Spacing.lg,
    marginVertical: Spacing.md,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: Palette.maroon,
    backgroundColor: Palette.white,
  },
  dotFilled: {
    backgroundColor: Palette.maroon,
    borderColor: Palette.gold,
  },
  errorText: {
    color: Palette.baakiRed,
    fontSize: 13,
    fontWeight: '600',
    height: 20,
  },
  errorPlaceholder: {
    height: 20,
  },
  keypad: {
    width: '100%',
    maxWidth: 300,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: Spacing.md,
  },
  keyBtn: {
    width: 78,
    height: 62,
    borderRadius: Radii.lg,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyBtnPressed: {
    backgroundColor: Palette.goldTint,
  },
  keyEmpty: {
    width: 78,
    height: 62,
  },
  keyText: {
    fontSize: 24,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  forgotBtn: {
    padding: Spacing.sm,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.maroon,
  },
});
