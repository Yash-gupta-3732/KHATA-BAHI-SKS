import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { DateField } from '@/components/DateField';
import { KeyboardScrollView } from '@/components/KeyboardScrollView';
import { Palette, Radii, Shadows, Spacing } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import { PAYMENT_MODE_OPTIONS, PaymentMode, SaleTransaction } from '@/types/khata';
import { showAlert } from '@/utils/dialogs';
import {
  formatBillRef,
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  getAllCustomerRelations,
  getAllPhones,
  parsePositiveNumber,
} from '@/utils/format';

export default function AddOrEditPaymentScreen() {
  const router = useRouter();
  const {
    customerId: initialCustomerId,
    paymentId,
    linkedTxId: initialLinkedTxId,
  } = useLocalSearchParams<{
    customerId?: string;
    paymentId?: string;
    linkedTxId?: string;
  }>();
  const { customers, addPayment, editPayment, subscribeLedgerForCustomer } = useShopData();

  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId || '');
  const [customerQuery, setCustomerQuery] = useState('');
  const [dateMs, setDateMs] = useState(() => Date.now());
  const [amountText, setAmountText] = useState('');
  const [mode, setMode] = useState<PaymentMode>('Cash');
  const [linkedTxId, setLinkedTxId] = useState<string | null>(initialLinkedTxId || null);
  const [notes, setNotes] = useState('');
  const [hardCopyAdded, setHardCopyAdded] = useState(false);
  const [sales, setSales] = useState<SaleTransaction[]>([]);
  const [saving, setSaving] = useState(false);
  const [loadedExisting, setLoadedExisting] = useState(false);

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);
  const isEditing = Boolean(paymentId);

  const pickerCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (!q) return c.balanceDue > 0 || customers.length <= 15;
        return `${c.name} ${c.fatherName} ${getAllCustomerRelations(c).map((r) => r.name).join(' ')} ${c.village} ${c.paraMohalla || ''} ${c.landmark || ''} ${getAllPhones(c).join(' ')} ${(c.billRefs || []).join(' ')}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.balanceDue - a.balanceDue);
  }, [customers, customerQuery]);

  useEffect(() => {
    if (!selectedCustomerId) {
      return;
    }
    return subscribeLedgerForCustomer(selectedCustomerId, {
      onCustomer: () => {},
      onTransactions: setSales,
      onPayments: (pays) => {
        if (paymentId && !loadedExisting) {
          const found = pays.find((p) => p.id === paymentId);
          if (found) {
            setDateMs(found.date);
            setAmountText(String(found.amount));
            setMode(found.mode);
            setLinkedTxId(found.linkedTxId);
            setNotes(found.notes);
            setHardCopyAdded(Boolean(found.hardCopyAdded));
            setLoadedExisting(true);
          }
        }
      },
    });
  }, [selectedCustomerId, paymentId, loadedExisting, subscribeLedgerForCustomer]);

  const amount = parsePositiveNumber(amountText);
  const currentBaaki = selectedCustomer?.balanceDue ?? 0;
  const projectedBaaki = currentBaaki - amount;

  const handleSave = async () => {
    if (!selectedCustomerId) {
      showAlert('Grahak Chunein', 'Pehle customer select karein.');
      return;
    }
    if (amount <= 0) {
      showAlert('Zaroori', 'Jama rashi ₹0 se zyada daalein.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        date: dateMs,
        amount,
        mode,
        linkedTxId,
        notes: notes.trim(),
        hardCopyAdded,
      };
      if (isEditing && paymentId) {
        await editPayment(selectedCustomerId, paymentId, payload);
      } else {
        await addPayment(selectedCustomerId, payload);
      }
      router.back();
    } catch (err) {
      showAlert('Save Error', err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: isEditing ? 'Edit Jama Entry' : 'Paisa Jama (Installment)',
        }}
      />
      <KeyboardScrollView
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Customer Picker when opened from Quick Jama */}
        {!initialCustomerId && !isEditing && (
          <View style={styles.card}>
            <Text style={styles.label}>Grahak Chunein (Select Customer) *</Text>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={16} color={Palette.textSecondary} />
              <TextInput
                value={customerQuery}
                onChangeText={setCustomerQuery}
                placeholder="Search customer name or village..."
                placeholderTextColor={Palette.textMuted}
                style={styles.searchInput}
              />
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.customerChipsRow}>
              {pickerCustomers.map((c) => {
                const active = c.id === selectedCustomerId;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => {
                      setSelectedCustomerId(c.id);
                      setLinkedTxId(null);
                    }}
                    style={[styles.customerChip, active && styles.customerChipActive]}>
                    <Text
                      style={[
                        styles.customerChipName,
                        active && styles.customerChipTextActive,
                      ]}>
                      {c.name}
                    </Text>
                    <Text
                      style={[
                        styles.customerChipMeta,
                        active && styles.customerChipTextActive,
                      ]}>
                      {c.village} • {formatINR(c.balanceDue)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {selectedCustomer && (
          <View style={styles.baakiBanner}>
            <View>
              <Text style={styles.bannerName}>{selectedCustomer.name}</Text>
              <Text style={styles.bannerSub}>
                {formatCustomerRelation(selectedCustomer)} • {selectedCustomer.village}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.bannerBaakiLabel}>Current Baaki</Text>
              <Text
                style={[
                  styles.bannerBaakiVal,
                  currentBaaki > 0 ? styles.redText : styles.greenText,
                ]}>
                {formatINR(currentBaaki)}
              </Text>
            </View>
          </View>
        )}

        <View style={styles.card}>
          <DateField label="Payment Date" valueMs={dateMs} onChangeMs={setDateMs} />

          <Text style={styles.label}>Jama Rashi (Amount Received ₹) *</Text>
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={Palette.textMuted}
            style={styles.bigAmountInput}
          />

          {/* Quick Amount Chips */}
          <View style={styles.chipsWrap}>
            {currentBaaki > 0 && (
              <Pressable
                onPress={() => setAmountText(String(Math.round(currentBaaki)))}
                style={styles.quickAmtChip}>
                <Text style={styles.quickAmtText}>Full Baaki ({formatINR(currentBaaki)})</Text>
              </Pressable>
            )}
            {[1000, 2000, 5000, 10000].map((val) => (
              <Pressable
                key={val}
                onPress={() => setAmountText(String(val))}
                style={styles.quickAmtChip}>
                <Text style={styles.quickAmtText}>{formatINR(val)}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Payment Mode</Text>
          <View style={styles.chipsWrap}>
            {PAYMENT_MODE_OPTIONS.map((opt) => {
              const active = mode === opt;
              return (
                <Pressable
                  key={opt}
                  onPress={() => setMode(opt)}
                  style={[styles.modeChip, active && styles.modeChipActive]}>
                  <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>
                    {opt}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {sales.length > 0 && (
            <>
              <Text style={styles.label}>Link to Specific Saman Bill (Optional)</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.linkedScroll}>
                <Pressable
                  onPress={() => setLinkedTxId(null)}
                  style={[styles.modeChip, linkedTxId === null && styles.modeChipActive]}>
                  <Text
                    style={[
                      styles.modeChipText,
                      linkedTxId === null && styles.modeChipTextActive,
                    ]}>
                    General Account Jama
                  </Text>
                </Pressable>
                {sales.map((s) => {
                  const active = linkedTxId === s.id;
                  const ref = formatBillRef(s.billBookNo, s.billNo);
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => setLinkedTxId(s.id)}
                      style={[styles.modeChip, active && styles.modeChipActive]}>
                      <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>
                        {s.itemName}
                        {ref ? ` [${ref}]` : ''} ({formatDateDDMMMYYYY(s.date)})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </>
          )}

          <Text style={styles.label}>Notes (Optional)</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g., GPay by son, cash kist, etc."
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />

          <Pressable
            onPress={() => setHardCopyAdded((v) => !v)}
            style={[
              styles.hardCopyRow,
              hardCopyAdded ? styles.hardCopyRowDone : styles.hardCopyRowPending,
            ]}>
            <View style={styles.hardCopyLeft}>
              <Ionicons
                name={hardCopyAdded ? 'checkbox' : 'square-outline'}
                size={22}
                color={hardCopyAdded ? Palette.jamaGreen : Palette.warning}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.hardCopyTitle,
                    { color: hardCopyAdded ? Palette.jamaGreen : Palette.warning },
                  ]}>
                  Hard Copy Register Mein Add Kiya?
                </Text>
                <Text style={styles.hardCopySub}>
                  {hardCopyAdded
                    ? 'Haan, register mein likh diya gaya hai'
                    : 'Abhi Pending — baad mein Dashboard par yaad dilayega'}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.hardCopyBadge,
                {
                  backgroundColor: hardCopyAdded
                    ? Palette.jamaGreen
                    : Palette.warning,
                },
              ]}>
              <Text style={styles.hardCopyBadgeText}>
                {hardCopyAdded ? 'Done ✓' : 'Pending'}
              </Text>
            </View>
          </Pressable>

          {selectedCustomer && !isEditing && (
            <View style={styles.projectedBox}>
              <Text style={styles.projectedLabel}>Is Jama ke baad Shesh Baaki:</Text>
              <Text
                style={[
                  styles.projectedVal,
                  projectedBaaki > 0 ? styles.redText : styles.greenText,
                ]}>
                {formatINR(projectedBaaki)}
              </Text>
            </View>
          )}
        </View>

        <Pressable
          onPress={() => void handleSave()}
          disabled={saving}
          style={({ pressed }) => [
            styles.saveBtn,
            pressed && { opacity: 0.9 },
            saving && { opacity: 0.7 },
          ]}>
          {saving ? (
            <ActivityIndicator color={Palette.white} />
          ) : (
            <>
              <Ionicons name="checkmark-circle-outline" size={20} color={Palette.white} />
              <Text style={styles.saveBtnText}>
                {isEditing ? 'Update Jama Entry' : 'Paisa Jama Karein'}
              </Text>
            </>
          )}
        </Pressable>
      </KeyboardScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.ivoryBg,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: 44,
    gap: Spacing.md,
  },
  card: {
    backgroundColor: Palette.white,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.lg,
    ...Shadows.card,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 9,
    marginBottom: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Palette.textPrimary,
  },
  customerChipsRow: {
    gap: 8,
    paddingVertical: 4,
  },
  customerChip: {
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  customerChipActive: {
    backgroundColor: Palette.maroon,
    borderColor: Palette.maroon,
  },
  customerChipName: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  customerChipMeta: {
    fontSize: 11,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  customerChipTextActive: {
    color: Palette.white,
  },
  baakiBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    padding: Spacing.md,
    ...Shadows.card,
  },
  bannerName: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.maroon,
  },
  bannerSub: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  bannerBaakiLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.textMuted,
    textTransform: 'uppercase',
  },
  bannerBaakiVal: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginBottom: 6,
    marginTop: Spacing.sm,
  },
  bigAmountInput: {
    backgroundColor: Palette.jamaGreenTint,
    borderWidth: 1,
    borderColor: '#B8E0C9',
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 13,
    fontSize: 22,
    fontWeight: '800',
    color: Palette.jamaGreen,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: Spacing.sm,
  },
  quickAmtChip: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  quickAmtText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  modeChip: {
    backgroundColor: Palette.ivorySurface,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  modeChipActive: {
    backgroundColor: Palette.jamaGreen,
    borderColor: Palette.jamaGreen,
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  modeChipTextActive: {
    color: Palette.white,
  },
  linkedScroll: {
    gap: 7,
    paddingVertical: 4,
  },
  input: {
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    fontSize: 14,
    color: Palette.textPrimary,
  },
  projectedBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.ivorySurface,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginTop: Spacing.md,
  },
  projectedLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  projectedVal: {
    fontSize: 17,
    fontWeight: '800',
  },
  redText: {
    color: Palette.baakiRed,
  },
  greenText: {
    color: Palette.jamaGreen,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.jamaGreen,
    borderRadius: Radii.md,
    paddingVertical: 15,
    ...Shadows.floating,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
  hardCopyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginTop: Spacing.md,
  },
  hardCopyRowPending: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  hardCopyRowDone: {
    backgroundColor: Palette.jamaGreenTint,
    borderColor: '#B8E0C9',
  },
  hardCopyLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  hardCopyTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  hardCopySub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  hardCopyBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  hardCopyBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.white,
  },
});
