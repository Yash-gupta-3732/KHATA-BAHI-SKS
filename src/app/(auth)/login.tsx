import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isFirebaseConfigured } from '@/config/firebase';
import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { clearAllOfflineCache } from '@/services/offlineCache';
import { showAlert } from '@/utils/dialogs';

function formatAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Email address sahi format mein daalein.';
    case 'auth/weak-password':
      return 'Password kam se kam 6 characters ka hona chahiye.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Official Shop ID ya password galat hai.';
    case 'auth/too-many-requests':
      return 'Bahut zyada koshish ki gayi — kuch der baad dobara try karein.';
    case 'auth/network-request-failed':
      return 'Internet connection check karein aur dobara try karein.';
    default:
      return err instanceof Error ? err.message : 'Login failed';
  }
}

export default function LoginScreen() {
  const { signIn, signOut, enterDemoMode } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockSeconds, setLockSeconds] = useState(0);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = setTimeout(() => {
      setLockSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [lockSeconds]);

  const handleClearPreviousCredentials = async () => {
    setClearing(true);
    try {
      await signOut().catch(() => undefined);
      await clearAllOfflineCache();

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          Object.keys(window.localStorage || {}).forEach((k) => {
            if (k.startsWith('khata_bahi:') || k.startsWith('firebase:')) {
              window.localStorage.removeItem(k);
            }
          });
          Object.keys(window.sessionStorage || {}).forEach((k) => {
            if (k.startsWith('khata_bahi:') || k.startsWith('firebase:')) {
              window.sessionStorage.removeItem(k);
            }
          });
          if (typeof window.indexedDB !== 'undefined') {
            window.indexedDB.deleteDatabase('firebaseLocalStorageDb');
          }
        } catch {
          // Ignore browser storage restrictions
        }
      }

      setEmail('');
      setPassword('');
      setErrorMsg('');
      showAlert(
        'Credentials & Cache Cleared',
        'Pichla saved session aur local cache hata diya gaya hai. Ab apni official Shop ID se login karein.'
      );
    } finally {
      setClearing(false);
    }
  };

  const handleSubmit = async () => {
    if (lockSeconds > 0) return;
    setErrorMsg('');
    const sanitizedEmail = email.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, '').trim().slice(0, 120);
    if (!sanitizedEmail || !password) {
      setErrorMsg('Kripya Shop Email aur password dono daalein.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password kam se kam 6 characters ka hona chahiye.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(sanitizedEmail, password);
      setFailedAttempts(0);
    } catch (err) {
      const nextFailures = failedAttempts + 1;
      if (nextFailures >= 5) {
        setFailedAttempts(0);
        setLockSeconds(30);
        setErrorMsg('Bahut zyada failed attempts — 30s baad dobara koshish karein.');
      } else {
        setFailedAttempts(nextFailures);
        setErrorMsg(formatAuthError(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled">
          <View style={styles.brandBanner}>
            <View style={styles.crest}>
              <Ionicons name="diamond" size={34} color={Palette.gold} />
            </View>
            <Text style={styles.shopName}>Jewellers Surya Kumar and Sons</Text>
            <View style={styles.goldPill}>
              <Text style={styles.goldPillText}>DIGITAL KHATA BAHI</Text>
            </View>
            <Text style={styles.tagline}>
              Udhaar Ledger • Gaon-Wise Analytics • Instant WhatsApp Slip
            </Text>
          </View>

          {!isFirebaseConfigured && (
            <View style={styles.warningCard}>
              <View style={styles.warningHeader}>
                <Ionicons name="information-circle" size={20} color={Palette.warning} />
                <Text style={styles.warningTitle}>Firebase Setup Pending (.env)</Text>
              </View>
              <Text style={styles.warningBody}>
                Cloud sync ke liye `.env` mein `EXPO_PUBLIC_FIREBASE_*` keys set karein, ya neeche
                Demo Preview mode se app test karein.
              </Text>
              <Pressable onPress={enterDemoMode} style={styles.demoBtn}>
                <Ionicons name="sparkles-outline" size={16} color={Palette.maroon} />
                <Text style={styles.demoBtnText}>Open Offline Demo Preview</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.card}>
            <View style={styles.singleShopHeader}>
              <View style={styles.singleShopBadge}>
                <Ionicons name="storefront-outline" size={16} color={Palette.maroon} />
                <Text style={styles.singleShopTitle}>Official Shop Login</Text>
              </View>
              <Text style={styles.singleShopSub}>
                Sirf authorized Official Shop ID se multiple devices par ek saath live sync login
                chalaya ja sakta hai.
              </Text>
            </View>

            <Text style={styles.inputLabel}>Official Shop Email ID</Text>
            <View style={styles.inputBox}>
              <Ionicons name="mail-outline" size={18} color={Palette.textSecondary} />
              <TextInput
                value={email}
                onChangeText={(t) => {
                  setEmail(t);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Enter Official Shop ID"
                placeholderTextColor={Palette.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                textContentType="none"
                importantForAutofill="no"
                keyboardType="email-address"
                style={styles.input}
              />
              {email ? (
                <Pressable
                  onPress={() => {
                    setEmail('');
                    setErrorMsg('');
                  }}
                  hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={Palette.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <Text style={styles.inputLabel}>Password (minimum 6 characters)</Text>
            <View style={styles.inputBox}>
              <Ionicons name="lock-closed-outline" size={18} color={Palette.textSecondary} />
              <TextInput
                value={password}
                onChangeText={(t) => {
                  setPassword(t);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Min 6 characters"
                placeholderTextColor={Palette.textMuted}
                autoComplete="off"
                textContentType="none"
                importantForAutofill="no"
                secureTextEntry={!showPassword}
                returnKeyType="done"
                onSubmitEditing={() => void handleSubmit()}
                style={styles.input}
              />
              <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={19}
                  color={Palette.textSecondary}
                />
              </Pressable>
            </View>

            {lockSeconds > 0 ? (
              <View style={styles.errorBox}>
                <Ionicons name="lock-closed" size={18} color={Palette.baakiRed} />
                <Text style={styles.errorText}>
                  Security Cooldown: {lockSeconds}s baad dobara login koshish karein.
                </Text>
              </View>
            ) : errorMsg ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={18} color={Palette.baakiRed} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <Pressable
              onPress={() => void handleSubmit()}
              disabled={submitting || lockSeconds > 0}
              style={({ pressed }) => [
                styles.submitBtn,
                pressed && styles.submitBtnPressed,
                (submitting || lockSeconds > 0) && styles.submitBtnDisabled,
              ]}>
              {submitting ? (
                <ActivityIndicator color={Palette.white} />
              ) : (
                <>
                  <Ionicons name="shield-checkmark-outline" size={18} color={Palette.goldLight} />
                  <Text style={styles.submitText}>
                    {lockSeconds > 0 ? `Locked (${lockSeconds}s)` : 'Khata Kholen (Sign In)'}
                  </Text>
                </>
              )}
            </Pressable>

            <Pressable
              onPress={() => void handleClearPreviousCredentials()}
              disabled={clearing}
              style={styles.clearSessionBtn}>
              <Ionicons name="refresh-outline" size={15} color={Palette.textSecondary} />
              <Text style={styles.clearSessionText}>
                {clearing ? 'Clearing...' : 'Pichla Saved Session / Cache Hatayein'}
              </Text>
            </Pressable>

            {isFirebaseConfigured && (
              <Pressable onPress={enterDemoMode} style={styles.subtleDemoLink}>
                <Text style={styles.subtleDemoText}>Test locally in Offline Demo Mode</Text>
              </Pressable>
            )}
          </View>

          <Text style={styles.footerNote}>
            Firebase Free Tier (Spark Plan) • Offline Persistence Ready
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.ivoryBg,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  brandBanner: {
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  crest: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: Palette.maroon,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: Palette.gold,
    marginBottom: Spacing.md,
    ...Shadows.floating,
  },
  shopName: {
    fontSize: 23,
    fontWeight: '800',
    color: Palette.maroon,
    textAlign: 'center',
  },
  goldPill: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.gold,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    marginTop: Spacing.sm,
  },
  goldPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.goldDark,
    letterSpacing: 1.2,
  },
  tagline: {
    ...Typography.caption,
    marginTop: Spacing.sm,
    textAlign: 'center',
  },
  warningCard: {
    backgroundColor: Palette.warningTint,
    borderWidth: 1,
    borderColor: '#F3D29D',
    borderRadius: Radii.lg,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: 4,
  },
  warningTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.warning,
  },
  warningBody: {
    fontSize: 12,
    color: Palette.textPrimary,
    lineHeight: 18,
    marginBottom: Spacing.sm,
  },
  demoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.maroon,
    borderRadius: Radii.md,
    paddingVertical: 10,
  },
  demoBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.maroon,
  },
  card: {
    backgroundColor: Palette.white,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.xl,
    ...Shadows.card,
  },
  singleShopHeader: {
    backgroundColor: Palette.ivorySurface,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  singleShopBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  singleShopTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.maroon,
  },
  singleShopSub: {
    fontSize: 12,
    color: Palette.textSecondary,
    lineHeight: 17,
  },
  inputLabel: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginBottom: 6,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    marginBottom: Spacing.md,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: Palette.textPrimary,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.baakiRedTint,
    borderWidth: 1,
    borderColor: '#F3B6B6',
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    marginBottom: Spacing.sm,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.baakiRed,
    lineHeight: 18,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.maroon,
    borderRadius: Radii.md,
    paddingVertical: 15,
    marginTop: Spacing.xs,
  },
  submitBtnPressed: {
    backgroundColor: Palette.maroonDark,
  },
  submitBtnDisabled: {
    opacity: 0.7,
  },
  submitText: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
  clearSessionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: Spacing.md,
    paddingVertical: 9,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    backgroundColor: Palette.ivoryBg,
  },
  clearSessionText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  subtleDemoLink: {
    marginTop: Spacing.md,
    alignItems: 'center',
  },
  subtleDemoText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.maroon,
  },
  footerNote: {
    ...Typography.caption,
    textAlign: 'center',
    marginTop: Spacing.xl,
    color: Palette.textMuted,
  },
});
