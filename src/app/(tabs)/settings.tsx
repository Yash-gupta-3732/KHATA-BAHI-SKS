import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { KeyboardScrollView } from '@/components/KeyboardScrollView';

import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useShopData } from '@/context/ShopDataContext';
import {
  exportCustomersCsvBackup,
  exportFullLedgerCsvBackup,
  exportGirviCsvBackup,
  generateAndShareMarketPdf,
} from '@/services/exportService';
import { checkAndPromptForOtaUpdate, getInstalledUpdateSummary } from '@/services/otaUpdateService';
import { confirmAction, showAlert } from '@/utils/dialogs';
import {
  DEFAULT_GIRVI_SMS_TEMPLATE,
  DEFAULT_GIRVI_WHATSAPP_TEMPLATE,
  DEFAULT_SMS_TEMPLATE,
  DEFAULT_WHATSAPP_TEMPLATE,
} from '@/types/khata';

const TEMPLATE_TOKENS = [
  '{customerName}',
  '{relation}',
  '{fatherName}',
  '{village}',
  '{totalBilled}',
  '{totalPaid}',
  '{balanceDue}',
  '{recentSaman}',
];

const GIRVI_TEMPLATE_TOKENS = [
  '{customerName}',
  '{relation}',
  '{village}',
  '{packetNo}',
  '{items}',
  '{girviDate}',
  '{duration}',
  '{billingMonths}',
  '{principal}',
  '{rate}',
  '{interest}',
  '{totalPayable}',
];

export default function SettingsScreen() {
  const { isDemoMode, isPinEnabled, enablePin, disablePin, lockAppNow, signOut } = useAuth();
  const {
    customers,
    girviEntries,
    villageSummaries,
    shopProfile,
    saveShopSettings,
    getAllBackupData,
  } = useShopData();

  const [draft, setDraft] = useState<{
    shopName?: string;
    shopPhone?: string;
    shopAddress?: string;
    whatsappTemplate?: string;
    smsTemplate?: string;
    girviWhatsappTemplate?: string;
    girviSmsTemplate?: string;
  }>({});

  const shopName = draft.shopName ?? shopProfile.shopName;
  const shopPhone = draft.shopPhone ?? shopProfile.shopPhone;
  const shopAddress = draft.shopAddress ?? shopProfile.shopAddress;
  const whatsappTemplate = draft.whatsappTemplate ?? shopProfile.whatsappTemplate;
  const smsTemplate = draft.smsTemplate ?? shopProfile.smsTemplate ?? DEFAULT_SMS_TEMPLATE;
  const girviWhatsappTemplate =
    draft.girviWhatsappTemplate ??
    shopProfile.girviWhatsappTemplate ??
    DEFAULT_GIRVI_WHATSAPP_TEMPLATE;
  const girviSmsTemplate =
    draft.girviSmsTemplate ?? shopProfile.girviSmsTemplate ?? DEFAULT_GIRVI_SMS_TEMPLATE;

  const [savingProfile, setSavingProfile] = useState(false);
  const [exportingType, setExportingType] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await saveShopSettings({
        shopName,
        shopPhone,
        shopAddress,
        whatsappTemplate,
        smsTemplate,
        girviWhatsappTemplate,
        girviSmsTemplate,
      });
      setDraft({});
      showAlert('Saved', 'Shop profile & WhatsApp template save ho gaya!');
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleExportCustomersCsv = async () => {
    setExportingType('cust_csv');
    try {
      await exportCustomersCsvBackup(customers);
    } catch (err) {
      showAlert('Export Error', err instanceof Error ? err.message : 'CSV export failed');
    } finally {
      setExportingType(null);
    }
  };

  const handleExportFullLedgerCsv = async () => {
    setExportingType('full_csv');
    try {
      const data = await getAllBackupData();
      await exportFullLedgerCsvBackup(data.customers, data.transactions, data.payments);
    } catch (err) {
      showAlert('Export Error', err instanceof Error ? err.message : 'Full backup failed');
    } finally {
      setExportingType(null);
    }
  };

  const handleExportMarketPdf = async () => {
    setExportingType('market_pdf');
    try {
      await generateAndShareMarketPdf(customers, villageSummaries, shopProfile);
    } catch (err) {
      showAlert('PDF Error', err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setExportingType(null);
    }
  };

  const handleExportGirviCsv = async () => {
    setExportingType('girvi_csv');
    try {
      await exportGirviCsvBackup(girviEntries);
    } catch (err) {
      showAlert('Export Error', err instanceof Error ? err.message : 'Girvi CSV export failed');
    } finally {
      setExportingType(null);
    }
  };

  const handleSavePin = async () => {
    if (!/^\d{4}$/.test(newPin)) {
      showAlert('Invalid PIN', '4 digits (0-9) ka PIN daalein.');
      return;
    }
    if (newPin !== confirmPin) {
      showAlert('Mismatch', 'Dono PIN match nahi kar rahe.');
      return;
    }
    await enablePin(newPin);
    setPinModalVisible(false);
    setNewPin('');
    setConfirmPin('');
    showAlert('PIN Enabled', '4-digit Quick App PIN lock chalu ho gaya hai.');
  };

  const handleDisablePin = () => {
    confirmAction({
      title: 'Disable PIN Lock?',
      message: 'Kya aap 4-digit Quick App PIN hatana chahte hain?',
      confirmText: 'Disable',
      destructive: true,
      onConfirm: () => disablePin(),
    });
  };

  const handleSignOut = () => {
    confirmAction({
      title: 'Sign Out?',
      message: 'Account se sign out karein?',
      confirmText: 'Sign Out',
      destructive: true,
      onConfirm: () => signOut(),
    });
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    try {
      await checkAndPromptForOtaUpdate(true);
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <KeyboardScrollView
      style={styles.root}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}>
      {/* 1-Click Backup & Exports */}
      <Text style={styles.sectionHeader}>1-Click Backups & Reports</Text>
      <View style={styles.card}>
        <Text style={styles.helperText}>
          Apne poore Khata Bahi ka CSV backup (Excel/Sheets) ya PDF Udhaar Report ek click mein
          save/share karein.
        </Text>

        <Pressable
          onPress={() => void handleExportCustomersCsv()}
          disabled={Boolean(exportingType)}
          style={styles.actionRow}>
          <View style={[styles.iconBox, { backgroundColor: Palette.jamaGreenTint }]}>
            <Ionicons name="document-text-outline" size={20} color={Palette.jamaGreen} />
          </View>
          <View style={styles.actionMid}>
            <Text style={styles.actionTitle}>Customers Summary CSV</Text>
            <Text style={styles.actionSub}>
              {customers.length} customers with Kul Bill, Jama & Baaki
            </Text>
          </View>
          {exportingType === 'cust_csv' ? (
            <ActivityIndicator color={Palette.maroon} />
          ) : (
            <Ionicons name="share-outline" size={20} color={Palette.maroon} />
          )}
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          onPress={() => void handleExportFullLedgerCsv()}
          disabled={Boolean(exportingType)}
          style={styles.actionRow}>
          <View style={[styles.iconBox, { backgroundColor: Palette.goldTint }]}>
            <Ionicons name="cloud-download-outline" size={20} color={Palette.goldDark} />
          </View>
          <View style={styles.actionMid}>
            <Text style={styles.actionTitle}>Complete Ledger CSV Backup</Text>
            <Text style={styles.actionSub}>All Saman bills + all date-wise Jama entries</Text>
          </View>
          {exportingType === 'full_csv' ? (
            <ActivityIndicator color={Palette.maroon} />
          ) : (
            <Ionicons name="share-outline" size={20} color={Palette.maroon} />
          )}
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          onPress={() => void handleExportMarketPdf()}
          disabled={Boolean(exportingType)}
          style={styles.actionRow}>
          <View style={[styles.iconBox, { backgroundColor: Palette.maroonTint }]}>
            <Ionicons name="print-outline" size={20} color={Palette.maroon} />
          </View>
          <View style={styles.actionMid}>
            <Text style={styles.actionTitle}>Market Udhaar PDF Report</Text>
            <Text style={styles.actionSub}>Gaon-wise summary + full customer register</Text>
          </View>
          {exportingType === 'market_pdf' ? (
            <ActivityIndicator color={Palette.maroon} />
          ) : (
            <Ionicons name="share-outline" size={20} color={Palette.maroon} />
          )}
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          onPress={() => void handleExportGirviCsv()}
          disabled={Boolean(exportingType)}
          style={styles.actionRow}>
          <View style={[styles.iconBox, { backgroundColor: Palette.warningTint }]}>
            <Ionicons name="shield-checkmark-outline" size={20} color={Palette.warning} />
          </View>
          <View style={styles.actionMid}>
            <Text style={styles.actionTitle}>Girvi Khata CSV Backup</Text>
            <Text style={styles.actionSub}>
              {girviEntries.length} girvi entries with simple interest & release status
            </Text>
          </View>
          {exportingType === 'girvi_csv' ? (
            <ActivityIndicator color={Palette.maroon} />
          ) : (
            <Ionicons name="share-outline" size={20} color={Palette.maroon} />
          )}
        </Pressable>
      </View>

      {/* Shop Profile & WhatsApp Template */}
      <Text style={styles.sectionHeader}>Shop Profile & WhatsApp Message</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Shop Name</Text>
        <TextInput
          value={shopName}
          onChangeText={(t) => setDraft((d) => ({ ...d, shopName: t }))}
          placeholder="Jewellers Surya Kumar and Sons"
          style={styles.input}
        />

        <Text style={styles.label}>Shop Phone (10-digit)</Text>
        <TextInput
          value={shopPhone}
          onChangeText={(t) => setDraft((d) => ({ ...d, shopPhone: t }))}
          placeholder="98XXXXXXXX"
          keyboardType="phone-pad"
          maxLength={10}
          style={styles.input}
        />

        <Text style={styles.label}>Shop Address (shown on PDF slips)</Text>
        <TextInput
          value={shopAddress}
          onChangeText={(t) => setDraft((d) => ({ ...d, shopAddress: t }))}
          placeholder="Main Bazaar, Near..."
          style={styles.input}
        />

        <View style={styles.templateLabelRow}>
          <Text style={styles.label}>WhatsApp Reminder Template (Hinglish)</Text>
          <Pressable
            onPress={() =>
              setDraft((d) => ({ ...d, whatsappTemplate: DEFAULT_WHATSAPP_TEMPLATE }))
            }>
            <Text style={styles.resetLink}>Reset Default</Text>
          </Pressable>
        </View>
        <TextInput
          value={whatsappTemplate}
          onChangeText={(t) => setDraft((d) => ({ ...d, whatsappTemplate: t }))}
          multiline
          numberOfLines={6}
          textAlignVertical="top"
          style={[styles.input, styles.textArea]}
        />

        <View style={styles.tokenWrap}>
          {TEMPLATE_TOKENS.map((tok) => (
            <Pressable
              key={tok}
              onPress={() =>
                setDraft((d) => ({
                  ...d,
                  whatsappTemplate: `${d.whatsappTemplate ?? shopProfile.whatsappTemplate} ${tok}`,
                }))
              }
              style={styles.tokenChip}>
              <Text style={styles.tokenText}>{tok}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.templateLabelRow}>
          <Text style={styles.label}>Khata SMS Template (Normal Udhaar)</Text>
          <Pressable
            onPress={() => setDraft((d) => ({ ...d, smsTemplate: DEFAULT_SMS_TEMPLATE }))}>
            <Text style={styles.resetLink}>Reset Default</Text>
          </Pressable>
        </View>
        <TextInput
          value={smsTemplate}
          onChangeText={(t) => setDraft((d) => ({ ...d, smsTemplate: t }))}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          style={[styles.input, styles.textArea]}
        />
        <View style={styles.tokenWrap}>
          {TEMPLATE_TOKENS.map((tok) => (
            <Pressable
              key={`sms-${tok}`}
              onPress={() =>
                setDraft((d) => ({
                  ...d,
                  smsTemplate: `${d.smsTemplate ?? shopProfile.smsTemplate ?? DEFAULT_SMS_TEMPLATE} ${tok}`,
                }))
              }
              style={styles.tokenChip}>
              <Text style={styles.tokenText}>{tok}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.templateLabelRow}>
          <Text style={styles.label}>Girvi WhatsApp Template</Text>
          <Pressable
            onPress={() =>
              setDraft((d) => ({
                ...d,
                girviWhatsappTemplate: DEFAULT_GIRVI_WHATSAPP_TEMPLATE,
              }))
            }>
            <Text style={styles.resetLink}>Reset Default</Text>
          </Pressable>
        </View>
        <TextInput
          value={girviWhatsappTemplate}
          onChangeText={(t) => setDraft((d) => ({ ...d, girviWhatsappTemplate: t }))}
          multiline
          numberOfLines={6}
          textAlignVertical="top"
          style={[styles.input, styles.textArea]}
        />
        <View style={styles.tokenWrap}>
          {GIRVI_TEMPLATE_TOKENS.map((tok) => (
            <Pressable
              key={`gwa-${tok}`}
              onPress={() =>
                setDraft((d) => ({
                  ...d,
                  girviWhatsappTemplate: `${d.girviWhatsappTemplate ?? shopProfile.girviWhatsappTemplate ?? DEFAULT_GIRVI_WHATSAPP_TEMPLATE} ${tok}`,
                }))
              }
              style={styles.tokenChip}>
              <Text style={styles.tokenText}>{tok}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.templateLabelRow}>
          <Text style={styles.label}>Girvi SMS Template (Plain Text)</Text>
          <Pressable
            onPress={() =>
              setDraft((d) => ({
                ...d,
                girviSmsTemplate: DEFAULT_GIRVI_SMS_TEMPLATE,
              }))
            }>
            <Text style={styles.resetLink}>Reset Default</Text>
          </Pressable>
        </View>
        <TextInput
          value={girviSmsTemplate}
          onChangeText={(t) => setDraft((d) => ({ ...d, girviSmsTemplate: t }))}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          style={[styles.input, styles.textArea]}
        />
        <View style={styles.tokenWrap}>
          {GIRVI_TEMPLATE_TOKENS.map((tok) => (
            <Pressable
              key={`gsms-${tok}`}
              onPress={() =>
                setDraft((d) => ({
                  ...d,
                  girviSmsTemplate: `${d.girviSmsTemplate ?? shopProfile.girviSmsTemplate ?? DEFAULT_GIRVI_SMS_TEMPLATE} ${tok}`,
                }))
              }
              style={styles.tokenChip}>
              <Text style={styles.tokenText}>{tok}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={() => void handleSaveProfile()}
          disabled={savingProfile}
          style={styles.primaryBtn}>
          {savingProfile ? (
            <ActivityIndicator color={Palette.white} />
          ) : (
            <Text style={styles.primaryBtnText}>Save Shop Settings</Text>
          )}
        </Pressable>
      </View>

      {/* Quick PIN Lock */}
      <Text style={styles.sectionHeader}>App Security (Quick PIN Lock)</Text>
      <View style={styles.card}>
        <View style={styles.pinRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.actionTitle}>
              4-Digit Quick App PIN: {isPinEnabled ? 'ON' : 'OFF'}
            </Text>
            <Text style={styles.actionSub}>
              SecureStore mein encrypted lock, fast shop reopening ke liye.
            </Text>
          </View>
        </View>

        <View style={styles.pinBtns}>
          <Pressable
            onPress={() => setPinModalVisible(true)}
            style={styles.secondaryOutlineBtn}>
            <Text style={styles.secondaryOutlineText}>
              {isPinEnabled ? 'Change PIN' : 'Set 4-Digit PIN'}
            </Text>
          </Pressable>

          {isPinEnabled && (
            <>
              <Pressable onPress={lockAppNow} style={styles.secondaryOutlineBtn}>
                <Text style={styles.secondaryOutlineText}>Lock Now</Text>
              </Pressable>
              <Pressable onPress={handleDisablePin} style={styles.dangerOutlineBtn}>
                <Text style={styles.dangerOutlineText}>Disable</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>

      {/* Account Info */}
      <Text style={styles.sectionHeader}>Shop Account & Multi-Device Sync</Text>
      <View style={styles.card}>
        <Text style={styles.actionTitle}>
          {isDemoMode ? 'Offline Demo Preview Mode' : 'Official Shop ID Connected (Hidden)'}
        </Text>
        <Text style={styles.actionSub}>
          {isDemoMode
            ? 'Local preview data (Firebase keys .env mein add karne par cloud sync chalu hoga).'
            : 'Auto-Login Saved (Stay Signed In) • Shop ID aur Password privacy ke liye hidden hain.'}
        </Text>
        <View style={styles.divider} />
        <Pressable
          onPress={() => void handleCheckUpdates()}
          disabled={checkingUpdate}
          style={styles.actionRow}>
          <View style={[styles.iconBox, { backgroundColor: Palette.goldTint }]}>
            <Ionicons name="cloud-done-outline" size={20} color={Palette.goldDark} />
          </View>
          <View style={styles.actionMid}>
            <Text style={styles.actionTitle}>Check for App Updates</Text>
            <Text style={styles.actionSub}>{getInstalledUpdateSummary()}</Text>
          </View>
          {checkingUpdate ? (
            <ActivityIndicator color={Palette.maroon} />
          ) : (
            <Ionicons name="refresh-outline" size={20} color={Palette.maroon} />
          )}
        </Pressable>
        <Pressable onPress={handleSignOut} style={styles.signOutBtn}>
          <Ionicons name="log-out-outline" size={18} color={Palette.baakiRed} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </Pressable>
      </View>

      {/* Set PIN Modal */}
      <Modal
        visible={pinModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPinModalVisible(false)}>
        <KeyboardAvoidingView behavior="padding" style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Set 4-Digit Shop PIN</Text>
            <Text style={styles.label}>New PIN (4 digits)</Text>
            <TextInput
              value={newPin}
              onChangeText={(t) => setNewPin(t.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              placeholder="••••"
              style={styles.input}
            />
            <Text style={styles.label}>Confirm PIN</Text>
            <TextInput
              value={confirmPin}
              onChangeText={(t) => setConfirmPin(t.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={4}
              placeholder="••••"
              style={styles.input}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setPinModalVisible(false)}
                style={styles.modalCancelBtn}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={() => void handleSavePin()} style={styles.modalSaveBtn}>
                <Text style={styles.modalSaveText}>Save PIN</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.ivoryBg,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: 48,
  },
  sectionHeader: {
    ...Typography.label,
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
    color: Palette.maroon,
  },
  card: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.lg,
    ...Shadows.card,
  },
  helperText: {
    fontSize: 12,
    color: Palette.textSecondary,
    lineHeight: 17,
    marginBottom: Spacing.md,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 6,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionMid: {
    flex: 1,
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  actionSub: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: Palette.divider,
    marginVertical: Spacing.sm,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginBottom: 5,
    marginTop: Spacing.sm,
  },
  templateLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resetLink: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.maroon,
  },
  input: {
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: 14,
    color: Palette.textPrimary,
  },
  textArea: {
    minHeight: 125,
  },
  tokenWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: Spacing.sm,
    marginBottom: Spacing.md,
  },
  tokenChip: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  tokenText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  primaryBtn: {
    backgroundColor: Palette.maroon,
    borderRadius: Radii.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.white,
  },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  pinBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  secondaryOutlineBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.maroon,
    backgroundColor: Palette.maroonTint,
  },
  secondaryOutlineText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.maroon,
  },
  dangerOutlineBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: '#F3B6B6',
    backgroundColor: Palette.baakiRedTint,
  },
  dangerOutlineText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.baakiRed,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: Spacing.md,
    paddingVertical: 12,
    borderRadius: Radii.md,
    backgroundColor: Palette.baakiRedTint,
    borderWidth: 1,
    borderColor: '#F3B6B6',
  },
  signOutText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.baakiRed,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Palette.overlay,
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  modalCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
  },
  modalTitle: {
    ...Typography.subtitle,
    color: Palette.maroon,
    marginBottom: Spacing.md,
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.lg,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    alignItems: 'center',
  },
  modalCancelText: {
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  modalSaveBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: Radii.md,
    backgroundColor: Palette.maroon,
    alignItems: 'center',
  },
  modalSaveText: {
    fontWeight: '700',
    color: Palette.white,
  },
});
