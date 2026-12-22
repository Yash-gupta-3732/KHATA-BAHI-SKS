import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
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
import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import {
  JEWELLERY_ITEM_SUGGESTIONS,
  METAL_PURITY_OPTIONS,
  MetalPurity,
} from '@/types/khata';
import { showAlert } from '@/utils/dialogs';
import { formatINR, parsePositiveNumber } from '@/utils/format';

export default function AddOrEditSaleScreen() {
  const router = useRouter();
  const { customerId, txId } = useLocalSearchParams<{
    customerId: string;
    txId?: string;
  }>();
  const { customers, addSale, editSale, subscribeLedgerForCustomer } = useShopData();

  const customer = customers.find((c) => c.id === customerId);
  const isEditing = Boolean(txId);

  const [dateMs, setDateMs] = useState(() => Date.now());
  const [billBookNo, setBillBookNo] = useState('');
  const [billNo, setBillNo] = useState('');
  const [itemName, setItemName] = useState('');
  const [totalAmountText, setTotalAmountText] = useState('');
  const [initialPaidText, setInitialPaidText] = useState('');

  // Collapsible Jewellery Details (Optional)
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [weightText, setWeightText] = useState('');
  const [metalPurity, setMetalPurity] = useState<MetalPurity | null>(null);
  const [oldExchangeAmountText, setOldExchangeAmountText] = useState('');
  const [oldExchangeDetails, setOldExchangeDetails] = useState('');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [loadedExisting, setLoadedExisting] = useState(false);

  useEffect(() => {
    if (!customerId || !txId || loadedExisting) return;
    const unsub = subscribeLedgerForCustomer(customerId, {
      onCustomer: () => {},
      onPayments: () => {},
      onTransactions: (txs) => {
        const found = txs.find((t) => t.id === txId);
        if (found && !loadedExisting) {
          setDateMs(found.date);
          setBillBookNo(found.billBookNo || '');
          setBillNo(found.billNo || '');
          setItemName(found.itemName);
          setTotalAmountText(String(found.totalAmount));
          setInitialPaidText(found.initialPaid > 0 ? String(found.initialPaid) : '');
          setWeightText(found.weightGrams !== null ? String(found.weightGrams) : '');
          setMetalPurity(found.metalPurity);
          setOldExchangeAmountText(
            found.oldExchangeAmount > 0 ? String(found.oldExchangeAmount) : ''
          );
          setOldExchangeDetails(found.oldExchangeDetails);
          setNotes(found.notes);
          if (
            found.weightGrams !== null ||
            found.metalPurity !== null ||
            found.oldExchangeAmount > 0 ||
            found.oldExchangeDetails
          ) {
            setDetailsExpanded(true);
          }
          setLoadedExisting(true);
        }
      },
    });
    return unsub;
  }, [customerId, txId, loadedExisting, subscribeLedgerForCustomer]);

  const grossAmount = parsePositiveNumber(totalAmountText);
  const oldExchangeAmount = parsePositiveNumber(oldExchangeAmountText);
  const netPayable = Math.max(0, grossAmount - oldExchangeAmount);
  const initialPaid = parsePositiveNumber(initialPaidText);
  const remainingBaaki = netPayable - initialPaid;

  const handleSave = async () => {
    if (!customerId) {
      showAlert('Error', 'Customer ID missing.');
      return;
    }
    if (!billBookNo.trim()) {
      showAlert('Zaroori', 'Bill Book No. daalna zaroori hai (hard copy register reference).');
      return;
    }
    if (!billNo.trim()) {
      showAlert('Zaroori', 'Bill No. daalna zaroori hai (hard copy register reference).');
      return;
    }
    if (!itemName.trim()) {
      showAlert('Zaroori', 'Kya Saman Liya (Item Name) daalein.');
      return;
    }
    if (grossAmount <= 0) {
      showAlert('Zaroori', 'Total Amount ₹0 se zyada daalein.');
      return;
    }
    if (oldExchangeAmount > grossAmount) {
      showAlert(
        'Check Exchange',
        'Old Gold/Silver exchange amount Total Amount se zyada nahi ho sakta.'
      );
      return;
    }

    const weightVal = weightText.trim() ? parsePositiveNumber(weightText) : null;

    setSaving(true);
    try {
      const payload = {
        date: dateMs,
        billBookNo: billBookNo.trim(),
        billNo: billNo.trim(),
        itemName: itemName.trim(),
        totalAmount: grossAmount,
        oldExchangeAmount,
        oldExchangeDetails: oldExchangeDetails.trim(),
        initialPaid,
        weightGrams: weightVal && weightVal > 0 ? weightVal : null,
        metalPurity,
        notes: notes.trim(),
      };
      if (isEditing && txId) {
        await editSale(customerId, txId, payload);
      } else {
        await addSale(customerId, payload);
      }
      router.back();
    } catch (err) {
      showAlert('Save Error', err instanceof Error ? err.message : 'Transaction failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: isEditing ? 'Edit Saman Bill' : 'Saman Jodein (Add Sale)',
        }}
      />
      <KeyboardScrollView
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {customer && (
          <View style={styles.customerBanner}>
            <Ionicons name="person-circle-outline" size={20} color={Palette.maroon} />
            <Text style={styles.customerBannerText}>
              {customer.name} • {customer.village}
            </Text>
          </View>
        )}

        <View style={styles.card}>
          <DateField label="Purchase Date" valueMs={dateMs} onChangeMs={setDateMs} />

          <View style={styles.amountGrid}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Bill Book No. *</Text>
              <TextInput
                value={billBookNo}
                onChangeText={setBillBookNo}
                placeholder="e.g., 1 / BB-01"
                placeholderTextColor={Palette.textMuted}
                autoCapitalize="characters"
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Bill No. *</Text>
              <TextInput
                value={billNo}
                onChangeText={setBillNo}
                placeholder="e.g., 104"
                placeholderTextColor={Palette.textMuted}
                autoCapitalize="characters"
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.label}>Kya Saman Liya (Item Name) *</Text>
          <TextInput
            value={itemName}
            onChangeText={setItemName}
            placeholder="e.g., Mangalsutra, Payal, Chain..."
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsScroll}>
            {JEWELLERY_ITEM_SUGGESTIONS.map((item) => {
              const active = itemName.trim().toLowerCase() === item.toLowerCase();
              return (
                <Pressable
                  key={item}
                  onPress={() => setItemName(item)}
                  style={[styles.chip, active && styles.chipActive]}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{item}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.amountGrid}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Total Amount (₹) *</Text>
              <TextInput
                value={totalAmountText}
                onChangeText={setTotalAmountText}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={Palette.textMuted}
                style={styles.amountInput}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Kitna Jama Hua (₹)</Text>
              <TextInput
                value={initialPaidText}
                onChangeText={setInitialPaidText}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={Palette.textMuted}
                style={styles.amountInput}
              />
            </View>
          </View>

          {/* Live Auto-Calculated Preview */}
          <View style={styles.previewBox}>
            <View style={styles.previewRow}>
              <Text style={styles.previewLabel}>Total Bill (Saman)</Text>
              <Text style={styles.previewNet}>{formatINR(grossAmount)}</Text>
            </View>
            {oldExchangeAmount > 0 && (
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>
                  Total Jama at Purchase (Cash {formatINR(initialPaid)} + Exch {formatINR(oldExchangeAmount)})
                </Text>
                <Text style={[styles.previewNet, styles.greenText]}>
                  {formatINR(initialPaid + oldExchangeAmount)}
                </Text>
              </View>
            )}
            <View style={styles.previewRow}>
              <Text style={styles.previewBaakiLabel}>Kitna Baaki Bacha (Due)</Text>
              <Text
                style={[
                  styles.previewBaakiVal,
                  remainingBaaki > 0 ? styles.redText : styles.greenText,
                ]}>
                {formatINR(remainingBaaki)}
              </Text>
            </View>
          </View>
        </View>

        {/* Collapsible Jewellery Details (Optional) */}
        <View style={styles.card}>
          <Pressable
            onPress={() => setDetailsExpanded((v) => !v)}
            style={styles.collapseHeader}>
            <View style={styles.collapseLeft}>
              <Ionicons name="sparkles-outline" size={18} color={Palette.goldDark} />
              <Text style={styles.collapseTitle}>Jewellery Details (Optional)</Text>
            </View>
            <Ionicons
              name={detailsExpanded ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={Palette.maroon}
            />
          </Pressable>

          {detailsExpanded && (
            <View style={styles.collapseBody}>
              <Text style={styles.label}>Weight (grams)</Text>
              <TextInput
                value={weightText}
                onChangeText={setWeightText}
                keyboardType="decimal-pad"
                placeholder="e.g., 10.5"
                placeholderTextColor={Palette.textMuted}
                style={styles.input}
              />

              <Text style={styles.label}>Metal / Purity</Text>
              <View style={styles.purityWrap}>
                {METAL_PURITY_OPTIONS.map((opt) => {
                  const active = metalPurity === opt;
                  return (
                    <Pressable
                      key={opt}
                      onPress={() => setMetalPurity(active ? null : opt)}
                      style={[styles.chip, active && styles.chipActive]}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {opt}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.exchangeBox}>
                <Text style={styles.exchangeHeading}>Purana Sona / Chandi Exchange</Text>
                <Text style={styles.label}>Old Exchange Deduction Amount (₹)</Text>
                <TextInput
                  value={oldExchangeAmountText}
                  onChangeText={setOldExchangeAmountText}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={Palette.textMuted}
                  style={styles.input}
                />

                <Text style={styles.label}>Exchange Details</Text>
                <TextInput
                  value={oldExchangeDetails}
                  onChangeText={setOldExchangeDetails}
                  placeholder="e.g., Old broken chain 4.2g"
                  placeholderTextColor={Palette.textMuted}
                  style={styles.input}
                />
              </View>

              <Text style={styles.label}>Notes (Optional)</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Shaadi order, making detail, etc."
                placeholderTextColor={Palette.textMuted}
                style={styles.input}
              />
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
              <Ionicons name="checkmark-circle-outline" size={20} color={Palette.goldLight} />
              <Text style={styles.saveBtnText}>
                {isEditing ? 'Update Saman Bill' : 'Saman Bill Save Karein'}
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
  customerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  customerBannerText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.maroon,
  },
  card: {
    backgroundColor: Palette.white,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.lg,
    ...Shadows.card,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginBottom: 6,
    marginTop: Spacing.sm,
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
  chipsScroll: {
    gap: 7,
    paddingVertical: Spacing.sm,
  },
  purityWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.ivorySurface,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  chipActive: {
    backgroundColor: Palette.maroon,
    borderColor: Palette.maroon,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  chipTextActive: {
    color: Palette.white,
  },
  amountGrid: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.xs,
  },
  amountInput: {
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    fontSize: 17,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  previewBox: {
    backgroundColor: Palette.ivorySurface,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.md,
    marginTop: Spacing.md,
    gap: 6,
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewLabel: {
    fontSize: 12,
    color: Palette.textSecondary,
    flex: 1,
  },
  previewNet: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  previewBaakiLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  previewBaakiVal: {
    fontSize: 18,
    fontWeight: '800',
  },
  redText: {
    color: Palette.baakiRed,
  },
  greenText: {
    color: Palette.jamaGreen,
  },
  collapseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  collapseLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  collapseTitle: {
    ...Typography.cardTitle,
    color: Palette.maroon,
  },
  collapseBody: {
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
  },
  exchangeBox: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginTop: Spacing.md,
  },
  exchangeHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.goldDark,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.maroon,
    borderRadius: Radii.md,
    paddingVertical: 15,
    ...Shadows.floating,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
