import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Palette, Radii, Shadows, Spacing } from '@/constants/theme';
import { ConfirmActionOptions, registerConfirmHandler } from '@/utils/dialogs';

export function ConfirmDialogHost() {
  const [request, setRequest] = useState<ConfirmActionOptions | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return registerConfirmHandler((opts) => {
      setBusy(false);
      setRequest(opts);
    });
  }, []);

  const handleClose = () => {
    if (busy) return;
    setRequest(null);
  };

  const handleConfirm = async () => {
    if (!request || busy) return;
    setBusy(true);
    try {
      await request.onConfirm();
      setRequest(null);
    } finally {
      setBusy(false);
    }
  };

  if (!request) return null;

  const isDestructive = Boolean(request.destructive);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityRole="alert">
          <View style={[styles.iconWrap, isDestructive ? styles.iconWrapDanger : styles.iconWrapInfo]}>
            <Ionicons
              name={isDestructive ? 'warning-outline' : 'help-circle-outline'}
              size={30}
              color={isDestructive ? Palette.baakiRed : Palette.maroon}
            />
          </View>

          <Text style={styles.title}>{request.title}</Text>
          <Text style={styles.message}>{request.message}</Text>

          {isDestructive && (
            <View style={styles.dangerNotice}>
              <Ionicons name="shield-checkmark-outline" size={15} color={Palette.baakiRed} />
              <Text style={styles.dangerNoticeText}>
                Extra Safety: Ye action permanently apply hoga aur undo nahi ho sakega.
              </Text>
            </View>
          )}

          <View style={styles.actions}>
            <Pressable
              onPress={handleClose}
              disabled={busy}
              style={({ pressed }) => [
                styles.cancelBtn,
                pressed && styles.cancelBtnPressed,
                busy && styles.btnDisabled,
              ]}>
              <Text style={styles.cancelText}>{request.cancelText || 'Cancel'}</Text>
            </Pressable>

            <Pressable
              onPress={() => void handleConfirm()}
              disabled={busy}
              style={({ pressed }) => [
                styles.confirmBtn,
                isDestructive ? styles.confirmBtnDanger : styles.confirmBtnPrimary,
                pressed && (isDestructive ? styles.confirmBtnDangerPressed : styles.confirmBtnPrimaryPressed),
                busy && styles.btnDisabled,
              ]}>
              {busy ? (
                <ActivityIndicator size="small" color={Palette.white} />
              ) : (
                <>
                  {isDestructive ? (
                    <Ionicons name="trash-outline" size={16} color={Palette.white} />
                  ) : null}
                  <Text style={styles.confirmText}>{request.confirmText || 'Confirm'}</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 35, 40, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 410,
    backgroundColor: Palette.white,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.xl,
    alignItems: 'center',
    ...Shadows.floating,
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  iconWrapDanger: {
    backgroundColor: Palette.baakiRedTint,
    borderWidth: 1.5,
    borderColor: '#F3B6B6',
  },
  iconWrapInfo: {
    backgroundColor: Palette.maroonTint,
    borderWidth: 1.5,
    borderColor: Palette.gold,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: Palette.textPrimary,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: Palette.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.md,
  },
  dangerNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.baakiRedTint,
    borderWidth: 1,
    borderColor: '#F3B6B6',
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    marginBottom: Spacing.lg,
    width: '100%',
  },
  dangerNoticeText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.baakiRed,
    lineHeight: 16,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    width: '100%',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    backgroundColor: Palette.ivoryBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnPressed: {
    backgroundColor: Palette.ivorySurface,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  confirmBtn: {
    flex: 1.25,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 13,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnDanger: {
    backgroundColor: Palette.baakiRed,
  },
  confirmBtnDangerPressed: {
    backgroundColor: '#9E1E1E',
  },
  confirmBtnPrimary: {
    backgroundColor: Palette.maroon,
  },
  confirmBtnPrimaryPressed: {
    backgroundColor: Palette.maroonDark,
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.white,
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
