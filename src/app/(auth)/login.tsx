import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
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
import { showAlert } from '@/utils/dialogs';

function formatAuthError(err: unknown, mode: 'login' | 'register'): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Email address sahi format mein daalein (e.g., name@gmail.com).';
    case 'auth/weak-password':
      return 'Password kam se kam 6 characters ka hona chahiye.';
    case 'auth/email-already-in-use':
      return 'Ye email pehle se registered hai — upar "Shop Login" tab se sign in karein.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return mode === 'login'
        ? 'Email ya password galat hai — ya agar naya account banana hai toh upar "Create Account" tab chunein.'
        : 'Account create nahi ho saka — email aur password check karein.';
    case 'auth/too-many-requests':
      return 'Bahut zyada koshish ki gayi — kuch der baad dobara try karein.';
    case 'auth/network-request-failed':
      return 'Internet connection check karein aur dobara try karein.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed';
  }
}

export default function LoginScreen() {
  const { signIn, signUp, enterDemoMode } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async () => {
    setErrorMsg('');
    if (!email.trim() || !password) {
      const msg = 'Kripya email aur password dono daalein.';
      setErrorMsg(msg);
      showAlert('Zaroori Jankari', msg);
      return;
    }
    if (password.length < 6) {
      const msg = 'Password kam se kam 6 characters ka hona chahiye (jaise: 123456).';
      setErrorMsg(msg);
      showAlert('Kamzor Password', msg);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        await signUp(email, password);
      }
    } catch (err) {
      const msg = formatAuthError(err, mode);
      setErrorMsg(msg);
      showAlert('Authentication Error', msg);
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
            <View style={styles.segmentRow}>
              <Pressable
                onPress={() => {
                  setMode('login');
                  setErrorMsg('');
                }}
                style={[styles.segmentBtn, mode === 'login' && styles.segmentBtnActive]}>
                <Text style={[styles.segmentText, mode === 'login' && styles.segmentTextActive]}>
                  Shop Login
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setMode('register');
                  setErrorMsg('');
                }}
                style={[styles.segmentBtn, mode === 'register' && styles.segmentBtnActive]}>
                <Text
                  style={[styles.segmentText, mode === 'register' && styles.segmentTextActive]}>
                  Create Account
                </Text>
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Email Address</Text>
            <View style={styles.inputBox}>
              <Ionicons name="mail-outline" size={18} color={Palette.textSecondary} />
              <TextInput
                value={email}
                onChangeText={(t) => {
                  setEmail(t);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="shop@suryajewellers.com"
                placeholderTextColor={Palette.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={styles.input}
              />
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

            {errorMsg ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={18} color={Palette.baakiRed} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <Pressable
              onPress={() => void handleSubmit()}
              disabled={submitting}
              style={({ pressed }) => [
                styles.submitBtn,
                pressed && styles.submitBtnPressed,
                submitting && styles.submitBtnDisabled,
              ]}>
              {submitting ? (
                <ActivityIndicator color={Palette.white} />
              ) : (
                <>
                  <Ionicons name="shield-checkmark-outline" size={18} color={Palette.goldLight} />
                  <Text style={styles.submitText}>
                    {mode === 'login' ? 'Khata Kholen (Sign In)' : 'Naya Khata Banayein'}
                  </Text>
                </>
              )}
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
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: Palette.ivorySurface,
    borderRadius: Radii.md,
    padding: 4,
    marginBottom: Spacing.lg,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radii.sm,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: Palette.maroon,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  segmentTextActive: {
    color: Palette.white,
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
