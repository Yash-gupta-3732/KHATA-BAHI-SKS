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
  SaleLineItem,
} from '@/types/khata';
import { showAlert } from '@/utils/dialogs';
import {
  addDaysMs,
  addMonthsMs,
  formatDateDDMMMYYYY,
  formatINR,
  parsePositiveNumber,
} from '@/utils/format';
import { calculateGirviInterest } from '@/utils/girvi';
import { getSaleLineItems, roundMoney } from '@/utils/ledger';

interface LineItemDraft {
  key: string;
  name: string;
  priceText: string;
  weightText: string;
  metalPurity: MetalPurity | null;
  showDetails: boolean;
}

let draftSeq = 1;
function makeEmptyRow(): LineItemDraft {
  draftSeq += 1;
  return {
    key: `row-${draftSeq}`,
    name: '',
    priceText: '',
    weightText: '',
    metalPurity: null,
    showDetails: false,
  };
}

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
  const [rows, setRows] = useState<LineItemDraft[]>(() => [makeEmptyRow()]);
  const [discountText, setDiscountText] = useState('');
  const [initialPaidText, setInitialPaidText] = useState('');

  // Collapsible Old Exchange & Notes (Optional)
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [oldExchangeAmountText, setOldExchangeAmountText] = useState('');
  const [oldExchangeDetails, setOldExchangeDetails] = useState('');
  const [notes, setNotes] = useState('');

  // Commitment Date (Vaada Date) & Hard Copy Check
  const [commitmentDateMs, setCommitmentDateMs] = useState<number | null>(null);
  const [commitmentNote, setCommitmentNote] = useState('');
  const [hardCopyAdded, setHardCopyAdded] = useState(false);

  // Optional Per-Bill Byaj (Interest)
  const [interestEnabled, setInterestEnabled] = useState(false);
  const [interestRateMode, setInterestRateMode] = useState<'1' | '2' | '3' | 'CUSTOM'>('2');
  const [customInterestRateText, setCustomInterestRateText] = useState('');
  const [anchorNowMs] = useState(() => Date.now());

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

          const loadedItems = getSaleLineItems(found);
          setRows(
            loadedItems.map((it, idx) => ({
              key: `edit-${idx}-${found.id}`,
              name: it.name,
              priceText: it.price > 0 ? String(it.price) : '',
              weightText:
                it.weightGrams !== null && it.weightGrams !== undefined
                  ? String(it.weightGrams)
                  : '',
              metalPurity: it.metalPurity ?? null,
              showDetails: Boolean(it.weightGrams || it.metalPurity),
            }))
          );

          setDiscountText(
            found.discountAmount && found.discountAmount > 0 ? String(found.discountAmount) : ''
          );
          setInitialPaidText(found.initialPaid > 0 ? String(found.initialPaid) : '');
          setOldExchangeAmountText(
            found.oldExchangeAmount > 0 ? String(found.oldExchangeAmount) : ''
          );
          setOldExchangeDetails(found.oldExchangeDetails);
          setNotes(found.notes);
          setCommitmentDateMs(found.commitmentDate ?? null);
          setCommitmentNote(found.commitmentNote ?? '');
          setHardCopyAdded(Boolean(found.hardCopyAdded));
          const savedRate = Number(found.interestRateMonthly ?? 0);
          if (found.interestEnabled && savedRate > 0) {
            setInterestEnabled(true);
            if (savedRate === 1 || savedRate === 2 || savedRate === 3) {
              setInterestRateMode(String(savedRate) as '1' | '2' | '3');
              setCustomInterestRateText('');
            } else {
              setInterestRateMode('CUSTOM');
              setCustomInterestRateText(String(savedRate));
            }
          } else {
            setInterestEnabled(false);
          }
          if (
            found.oldExchangeAmount > 0 ||
            found.oldExchangeDetails ||
            found.notes
          ) {
            setDetailsExpanded(true);
          }
          setLoadedExisting(true);
        }
      },
    });
    return unsub;
  }, [customerId, txId, loadedExisting, subscribeLedgerForCustomer]);

  const updateRow = (key: string, patch: Partial<LineItemDraft>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    setRows((prev) => [...prev, makeEmptyRow()]);
  };

  const removeRow = (key: string) => {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.key !== key)));
  };

  const itemsSubtotal = roundMoney(
    rows.reduce((sum, r) => sum + parsePositiveNumber(r.priceText), 0)
  );
  const discountAmount = roundMoney(parsePositiveNumber(discountText));
  const grossAmount = roundMoney(Math.max(0, itemsSubtotal - discountAmount));
  const oldExchangeAmount = parsePositiveNumber(oldExchangeAmountText);
  const netPayable = Math.max(0, grossAmount - oldExchangeAmount);
  const initialPaid = parsePositiveNumber(initialPaidText);
  const remainingBaaki = roundMoney(netPayable - initialPaid);
  const activeInterestRate =
    interestRateMode === '1'
      ? 1
      : interestRateMode === '2'
      ? 2
      : interestRateMode === '3'
      ? 3
      : parsePositiveNumber(customInterestRateText);
  const interestPreview =
    interestEnabled && remainingBaaki > 0 && activeInterestRate > 0
      ? calculateGirviInterest(remainingBaaki, activeInterestRate, dateMs, anchorNowMs)
      : null;

  const handleSave = async () => {
    if (!customerId) {
      showAlert('Error', 'Customer ID missing.');
      return;
    }

    const cleanedItems: SaleLineItem[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const itemTitle = r.name.trim();
      const priceVal = roundMoney(parsePositiveNumber(r.priceText));
      if (!itemTitle) {
        showAlert('Zaroori', `Saman #${i + 1} ka naam daalein.`);
        return;
      }
      if (priceVal <= 0) {
        showAlert('Zaroori', `Saman #${i + 1} ("${itemTitle}") ki price ₹0 se zyada daalein.`);
        return;
      }
      const wVal = r.weightText.trim() ? parsePositiveNumber(r.weightText) : null;
      cleanedItems.push({
        name: itemTitle,
        price: priceVal,
        weightGrams: wVal && wVal > 0 ? wVal : null,
        metalPurity: r.metalPurity,
      });
    }

    if (itemsSubtotal <= 0) {
      showAlert('Zaroori', 'Kam se kam ek saman aur uski price daalein.');
      return;
    }
    if (discountAmount > itemsSubtotal) {
      showAlert(
        'Check Discount',
        'Discount amount saman ke total price se zyada nahi ho sakta.'
      );
      return;
    }
    if (oldExchangeAmount > grossAmount) {
      showAlert(
        'Check Exchange',
        'Old Gold/Silver exchange amount Discount ke baad wale Total Bill se zyada nahi ho sakta.'
      );
      return;
    }
    if (interestEnabled && (activeInterestRate <= 0 || activeInterestRate > 100)) {
      showAlert('Check Byaj Dar', 'Byaj percentage (%) 0 se 100 ke beech daalein ya Byaj OFF karein.');
      return;
    }

    const weightSum = cleanedItems.reduce((sum, it) => sum + (it.weightGrams ?? 0), 0);
    const derivedItemName = cleanedItems.map((it) => it.name).join(', ').slice(0, 180);
    const primaryPurity = cleanedItems.find((it) => it.metalPurity)?.metalPurity ?? null;

    setSaving(true);
    try {
      const payload = {
        date: dateMs,
        billBookNo: billBookNo.trim(),
        billNo: billNo.trim(),
        itemName: derivedItemName,
        items: cleanedItems,
        subtotalAmount: itemsSubtotal,
        discountAmount,
        totalAmount: grossAmount,
        oldExchangeAmount,
        oldExchangeDetails: oldExchangeDetails.trim(),
        initialPaid,
        weightGrams: weightSum > 0 ? roundMoney(weightSum) : null,
        metalPurity: primaryPurity,
        notes: notes.trim(),
        commitmentDate: commitmentDateMs,
        commitmentNote: commitmentDateMs ? commitmentNote.trim() : '',
        hardCopyAdded,
        interestEnabled,
        interestRateMonthly: interestEnabled ? activeInterestRate : 0,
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
              {customer.paraMohalla ? ` (${customer.paraMohalla})` : ''}
            </Text>
          </View>
        )}

        {/* Bill Header Info */}
        <View style={styles.card}>
          <DateField label="Purchase Date" valueMs={dateMs} onChangeMs={setDateMs} />

          <View style={styles.amountGrid}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Bill Book No. (Optional)</Text>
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
              <Text style={styles.label}>Bill No. (Optional)</Text>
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
        </View>

        {/* Multi-Item Builder */}
        <View style={styles.card}>
          <View style={styles.itemsHeader}>
            <View style={styles.itemsTitleWrap}>
              <Ionicons name="sparkles-outline" size={18} color={Palette.maroon} />
              <Text style={styles.sectionTitle}>Saman List ({rows.length})</Text>
            </View>
            <Text style={styles.autoTotalBadge}>Auto Total: {formatINR(grossAmount)}</Text>
          </View>

          {rows.map((row, idx) => (
            <View key={row.key} style={styles.itemRowCard}>
              <View style={styles.itemRowTop}>
                <Text style={styles.itemRowNum}>Saman #{idx + 1}</Text>
                <View style={styles.itemRowActions}>
                  <Pressable
                    onPress={() => updateRow(row.key, { showDetails: !row.showDetails })}
                    style={styles.toggleMetaBtn}>
                    <Ionicons
                      name={row.showDetails ? 'chevron-up' : 'options-outline'}
                      size={13}
                      color={Palette.maroon}
                    />
                    <Text style={styles.toggleMetaText}>
                      {row.showDetails ? 'Hide Wt/Purity' : 'Wt / Purity'}
                    </Text>
                  </Pressable>
                  {rows.length > 1 && (
                    <Pressable onPress={() => removeRow(row.key)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={18} color={Palette.baakiRed} />
                    </Pressable>
                  )}
                </View>
              </View>

              <View style={styles.itemInputRow}>
                <View style={{ flex: 1.5 }}>
                  <Text style={styles.label}>Item Name *</Text>
                  <TextInput
                    value={row.name}
                    onChangeText={(t) => updateRow(row.key, { name: t })}
                    placeholder="e.g., Mangalsutra"
                    placeholderTextColor={Palette.textMuted}
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Price (₹) *</Text>
                  <TextInput
                    value={row.priceText}
                    onChangeText={(t) => updateRow(row.key, { priceText: t })}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={Palette.textMuted}
                    style={styles.rowAmountInput}
                  />
                </View>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsScroll}>
                {JEWELLERY_ITEM_SUGGESTIONS.map((item) => {
                  const active = row.name.trim().toLowerCase() === item.toLowerCase();
                  return (
                    <Pressable
                      key={item}
                      onPress={() => updateRow(row.key, { name: item })}
                      style={[styles.chip, active && styles.chipActive]}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {item}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {row.showDetails && (
                <View style={styles.rowMetaBox}>
                  <Text style={styles.label}>Weight (grams)</Text>
                  <TextInput
                    value={row.weightText}
                    onChangeText={(t) => updateRow(row.key, { weightText: t })}
                    keyboardType="decimal-pad"
                    placeholder="e.g., 10.5"
                    placeholderTextColor={Palette.textMuted}
                    style={styles.input}
                  />

                  <Text style={styles.label}>Metal / Purity</Text>
                  <View style={styles.purityWrap}>
                    {METAL_PURITY_OPTIONS.map((opt) => {
                      const active = row.metalPurity === opt;
                      return (
                        <Pressable
                          key={opt}
                          onPress={() =>
                            updateRow(row.key, { metalPurity: active ? null : opt })
                          }
                          style={[styles.chip, active && styles.chipActive]}>
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {opt}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          ))}

          <Pressable
            onPress={addRow}
            style={({ pressed }) => [styles.addItemBtn, pressed && { opacity: 0.85 }]}>
            <Ionicons name="add-circle-outline" size={19} color={Palette.maroon} />
            <Text style={styles.addItemBtnText}>+ Aur Saman Jodein (Add Item)</Text>
          </Pressable>
        </View>

        {/* Payment & Auto Total Summary */}
        <View style={styles.card}>
          <View style={styles.amountGrid}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Discount (₹ Optional)</Text>
              <TextInput
                value={discountText}
                onChangeText={setDiscountText}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={Palette.textMuted}
                style={styles.amountInput}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Jama at Purchase (₹)</Text>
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

          <View style={styles.previewBox}>
            <View style={styles.previewRow}>
              <Text style={styles.previewLabel}>
                Saman Total ({rows.length} {rows.length === 1 ? 'Item' : 'Items'})
              </Text>
              <Text style={styles.previewNet}>{formatINR(itemsSubtotal)}</Text>
            </View>
            {discountAmount > 0 && (
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Discount (Chhoot)</Text>
                <Text style={[styles.previewNet, styles.greenText]}>
                  -{formatINR(discountAmount)}
                </Text>
              </View>
            )}
            {discountAmount > 0 && (
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Total Bill (After Discount)</Text>
                <Text style={styles.previewNet}>{formatINR(grossAmount)}</Text>
              </View>
            )}
            {oldExchangeAmount > 0 && (
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>
                  Total Jama (Cash {formatINR(initialPaid)} + Exch {formatINR(oldExchangeAmount)})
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

        {/* Optional Per-Bill Byaj (Interest) */}
        <View style={styles.card}>
          <View style={styles.itemsHeader}>
            <View style={styles.itemsTitleWrap}>
              <Ionicons name="trending-up-outline" size={18} color={Palette.goldDark} />
              <Text style={styles.sectionTitle}>Byaj / Interest (Optional)</Text>
            </View>
            <Pressable
              onPress={() => setInterestEnabled((v) => !v)}
              style={[
                styles.byajTogglePill,
                interestEnabled ? styles.byajToggleOn : styles.byajToggleOff,
              ]}>
              <Text
                style={[
                  styles.byajToggleText,
                  { color: interestEnabled ? Palette.white : Palette.textSecondary },
                ]}>
                {interestEnabled ? 'ON ✓' : 'OFF'}
              </Text>
            </Pressable>
          </View>

          <Text style={styles.helperSub}>
            Sirf is bill ke bache hue baaki par lagega. (Default OFF — bina byaj ke)
          </Text>

          {interestEnabled && (
            <>
              <Text style={styles.label}>Byaj Dar (% Prati Mahina)</Text>
              <View style={styles.purityWrap}>
                {(['1', '2', '3'] as const).map((preset) => {
                  const active = interestRateMode === preset;
                  return (
                    <Pressable
                      key={preset}
                      onPress={() => setInterestRateMode(preset)}
                      style={[styles.chip, active && styles.chipActive]}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {preset}% / mahina
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => setInterestRateMode('CUSTOM')}
                  style={[styles.chip, interestRateMode === 'CUSTOM' && styles.chipActive]}>
                  <Text
                    style={[
                      styles.chipText,
                      interestRateMode === 'CUSTOM' && styles.chipTextActive,
                    ]}>
                    Custom %
                  </Text>
                </Pressable>
              </View>

              {interestRateMode === 'CUSTOM' && (
                <View style={{ marginTop: Spacing.sm }}>
                  <Text style={styles.label}>Custom Byaj Percentage (% per month)</Text>
                  <TextInput
                    value={customInterestRateText}
                    onChangeText={setCustomInterestRateText}
                    keyboardType="decimal-pad"
                    placeholder="e.g., 1.5 or 2.5"
                    placeholderTextColor={Palette.textMuted}
                    style={styles.input}
                  />
                </View>
              )}

              {interestPreview ? (
                <View style={styles.byajPreviewBox}>
                  <Text style={styles.byajPreviewTitle}>
                    Baaki {formatINR(remainingBaaki)} @ {activeInterestRate}% / mo ({interestPreview.durationLabel} → {interestPreview.billingLabel})
                  </Text>
                  <Text style={styles.byajPreviewVal}>
                    Byaj: +{formatINR(interestPreview.interestAmount)} • Total: {formatINR(remainingBaaki + interestPreview.interestAmount)}
                  </Text>
                </View>
              ) : (
                <Text style={styles.byajHint}>
                  Rule: Calendar full-month (min 1 mahina, +1 din = agla pura mahina) aur 12 mahine baad Annual Compound.
                </Text>
              )}
            </>
          )}
        </View>

        {/* Commitment Date (Vaada) & Hard Copy Check */}
        <View style={styles.card}>
          <View style={styles.itemsHeader}>
            <View style={styles.itemsTitleWrap}>
              <Ionicons name="calendar-outline" size={18} color={Palette.maroon} />
              <Text style={styles.sectionTitle}>Payment Commitment (Optional)</Text>
            </View>
            {commitmentDateMs !== null && (
              <Pressable
                onPress={() => {
                  setCommitmentDateMs(null);
                  setCommitmentNote('');
                }}
                hitSlop={8}>
                <Text style={styles.clearLink}>Clear</Text>
              </Pressable>
            )}
          </View>

          <Text style={styles.helperSub}>
            Grahak ne paisa dene ka vaada kab kiya? (7 din pehle Dashboard par reminder dikhega)
          </Text>

          <View style={styles.purityWrap}>
            {[
              { label: '+7 Din', calc: () => addDaysMs(dateMs, 7) },
              { label: '+15 Din', calc: () => addDaysMs(dateMs, 15) },
              { label: '+1 Mahina', calc: () => addMonthsMs(dateMs, 1) },
              { label: '+3 Mahina', calc: () => addMonthsMs(dateMs, 3) },
            ].map((preset) => {
              const targetMs = preset.calc();
              const active =
                commitmentDateMs !== null &&
                formatDateDDMMMYYYY(commitmentDateMs) === formatDateDDMMMYYYY(targetMs);
              return (
                <Pressable
                  key={preset.label}
                  onPress={() => setCommitmentDateMs(targetMs)}
                  style={[styles.chip, active && styles.chipActive]}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={{ marginTop: Spacing.sm }}>
            <DateField
              label={
                commitmentDateMs
                  ? `Vaada Date: ${formatDateDDMMMYYYY(commitmentDateMs)}`
                  : 'Custom Vaada Date Chunein'
              }
              valueMs={commitmentDateMs ?? addMonthsMs(dateMs, 1)}
              onChangeMs={(ms) => setCommitmentDateMs(ms)}
              maxDateYears={3}
            />
          </View>

          {commitmentDateMs !== null && (
            <>
              <Text style={styles.label}>Commitment Note (Optional)</Text>
              <TextInput
                value={commitmentNote}
                onChangeText={setCommitmentNote}
                placeholder="e.g., Fasal ke baad denge, salary ke baad"
                placeholderTextColor={Palette.textMuted}
                style={styles.input}
              />
            </>
          )}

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
        </View>

        {/* Collapsible Old Exchange & Notes (Optional) */}
        <View style={styles.card}>
          <Pressable
            onPress={() => setDetailsExpanded((v) => !v)}
            style={styles.collapseHeader}>
            <View style={styles.collapseLeft}>
              <Ionicons name="repeat-outline" size={18} color={Palette.goldDark} />
              <Text style={styles.collapseTitle}>Old Exchange & Notes (Optional)</Text>
            </View>
            <Ionicons
              name={detailsExpanded ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={Palette.maroon}
            />
          </Pressable>

          {detailsExpanded && (
            <View style={styles.collapseBody}>
              <View style={styles.exchangeBox}>
                <Text style={styles.exchangeHeading}>Purana Sona / Chandi Exchange</Text>
                <Text style={styles.label}>Old Exchange Amount (₹ — Total Jama mein judega)</Text>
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
  itemsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  itemsTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.maroon,
  },
  autoTotalBadge: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.maroon,
    backgroundColor: Palette.maroonTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  itemRowCard: {
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  itemRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  itemRowNum: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.maroon,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  itemRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  toggleMetaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  toggleMetaText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.maroon,
  },
  itemInputRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  rowAmountInput: {
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  rowMetaBox: {
    marginTop: Spacing.xs,
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
  },
  addItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Palette.maroon,
    backgroundColor: Palette.maroonTint,
    borderRadius: Radii.md,
    paddingVertical: 12,
    marginTop: Spacing.xs,
  },
  addItemBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: Palette.maroon,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginBottom: 6,
    marginTop: Spacing.sm,
  },
  input: {
    backgroundColor: Palette.white,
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
    paddingTop: Spacing.sm,
    paddingBottom: 2,
  },
  purityWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  chipActive: {
    backgroundColor: Palette.maroon,
    borderColor: Palette.maroon,
  },
  chipText: {
    fontSize: 11.5,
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
    color: Palette.maroon,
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
    gap: 8,
  },
  collapseTitle: {
    ...Typography.subtitle,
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
    marginBottom: Spacing.sm,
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
    marginTop: Spacing.xs,
    ...Shadows.floating,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
  clearLink: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.baakiRed,
  },
  helperSub: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginBottom: Spacing.sm,
  },
  hardCopyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginTop: Spacing.xs,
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
  byajTogglePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  byajToggleOn: {
    backgroundColor: Palette.maroon,
    borderColor: Palette.maroon,
  },
  byajToggleOff: {
    backgroundColor: Palette.ivoryBg,
    borderColor: Palette.ivoryBorder,
  },
  byajToggleText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  byajPreviewBox: {
    marginTop: Spacing.sm,
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: 2,
  },
  byajPreviewTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  byajPreviewVal: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.maroon,
  },
  byajHint: {
    marginTop: Spacing.xs,
    fontSize: 11.5,
    color: Palette.textSecondary,
    lineHeight: 16,
  },
});
