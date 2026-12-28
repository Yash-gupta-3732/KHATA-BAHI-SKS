import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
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
import { MultiPhoneInput } from '@/components/MultiPhoneInput';
import { MultiRelationInput } from '@/components/MultiRelationInput';
import { Palette, Radii, Shadows, Spacing } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import {
  Customer,
  CustomerRelation,
  GIRVI_METAL_OPTIONS,
  GIRVI_RATE_PRESETS,
  GirviLineItem,
  GirviMetal,
  JEWELLERY_ITEM_SUGGESTIONS,
  PaymentMode,
} from '@/types/khata';
import { showAlert } from '@/utils/dialogs';
import {
  addMonthsMs,
  formatAadhaarGrouped,
  formatDateDDMMMYYYY,
  formatINR,
  getAllCustomerRelations,
  isValidAadhaarOptional,
  isValidIndianPhone,
  parsePositiveNumber,
  sanitizeAadhaar,
  sanitizeAlternatePhones,
  sanitizeIndianPhone,
  sanitizeRelations,
} from '@/utils/format';
import {
  calculateGirviInterest,
  getGirviLineItems,
  GirviCustomerPortfolio,
  groupGirviIntoPortfolios,
} from '@/utils/girvi';
import { roundMoney } from '@/utils/ledger';

interface GirviItemDraft {
  key: string;
  name: string;
  metal: GirviMetal;
  purity: string;
  weightText: string;
}

const RELEASE_MODES: PaymentMode[] = ['Cash', 'UPI', 'Bank Transfer'];

let rowCounter = 1;
function makeEmptyGirviRow(): GirviItemDraft {
  rowCounter += 1;
  return {
    key: `g-row-${rowCounter}`,
    name: '',
    metal: 'Gold',
    purity: '22K',
    weightText: '',
  };
}

export default function AddOrEditGirviScreen() {
  const router = useRouter();
  const { editId, groupKey } = useLocalSearchParams<{
    editId?: string;
    groupKey?: string;
  }>();
  const {
    customers,
    girviEntries,
    availableVillages,
    availableParaMohallas,
    addGirvi,
    editGirvi,
  } = useShopData();

  const existing = useMemo(
    () => (editId ? girviEntries.find((g) => g.id === editId) ?? null : null),
    [editId, girviEntries]
  );
  const isEditing = Boolean(editId && existing);

  const girviPortfolios = useMemo(
    () => groupGirviIntoPortfolios(girviEntries),
    [girviEntries]
  );
  const prefillPortfolio = useMemo(() => {
    if (isEditing || !groupKey) return null;
    const decoded = decodeURIComponent(groupKey);
    return girviPortfolios.find((p) => p.groupKey === decoded) ?? null;
  }, [isEditing, groupKey, girviPortfolios]);

  const [customerGroupKey, setCustomerGroupKey] = useState<string | undefined>(
    existing?.customerGroupKey ?? prefillPortfolio?.groupKey
  );
  const [customerName, setCustomerName] = useState(
    existing?.customerName ?? prefillPortfolio?.customerName ?? ''
  );
  const [relations, setRelations] = useState<CustomerRelation[]>(() => {
    const source = existing ?? prefillPortfolio;
    if (!source) return [{ type: 'S/O', name: '' }];
    const list = getAllCustomerRelations(source);
    return list.length > 0 ? list : [{ type: 'S/O', name: '' }];
  });
  const [village, setVillage] = useState(
    existing?.village ?? prefillPortfolio?.village ?? ''
  );
  const [paraMohalla, setParaMohalla] = useState(
    existing?.paraMohalla ?? prefillPortfolio?.paraMohalla ?? ''
  );
  const [landmark, setLandmark] = useState(
    existing?.landmark ?? prefillPortfolio?.landmark ?? ''
  );
  const [phone, setPhone] = useState(existing?.phone ?? prefillPortfolio?.phone ?? '');
  const [alternatePhones, setAlternatePhones] = useState<string[]>(
    existing?.alternatePhones ?? prefillPortfolio?.alternatePhones ?? []
  );
  const [aadhaarNo, setAadhaarNo] = useState(
    existing?.aadhaarNo ?? prefillPortfolio?.aadhaarNo ?? ''
  );

  const [packetNo, setPacketNo] = useState(existing?.packetNo ?? '');
  const [itemRows, setItemRows] = useState<GirviItemDraft[]>(() => {
    if (!existing) return [makeEmptyGirviRow()];
    return getGirviLineItems(existing).map((it, idx) => ({
      key: `edit-g-${existing.id}-${idx}`,
      name: it.name,
      metal: it.metal,
      purity: it.purity || '',
      weightText: it.weightGrams ? String(it.weightGrams) : '',
    }));
  });

  const [girviDateMs, setGirviDateMs] = useState(() => existing?.girviDate ?? Date.now());
  const [principalText, setPrincipalText] = useState(
    existing?.principalAmount ? String(existing.principalAmount) : ''
  );
  const [rateMode, setRateMode] = useState<'2' | '3' | 'CUSTOM'>(() => {
    if (!existing) return '2';
    if (existing.interestRateMonthly === 2) return '2';
    if (existing.interestRateMonthly === 3) return '3';
    return 'CUSTOM';
  });
  const [customRateText, setCustomRateText] = useState(
    existing && existing.interestRateMonthly !== 2 && existing.interestRateMonthly !== 3
      ? String(existing.interestRateMonthly)
      : ''
  );

  // Optional "Grahak Girvi Kab Chhodwaya" (Release Date)
  const [releaseDateMs, setReleaseDateMs] = useState<number | null>(
    existing?.status === 'RELEASED' && existing.releaseDate ? existing.releaseDate : null
  );
  const [releasePaidText, setReleasePaidText] = useState(
    existing?.status === 'RELEASED' && existing.releaseTotalPaid
      ? String(existing.releaseTotalPaid)
      : ''
  );
  const [releaseMode, setReleaseMode] = useState<PaymentMode>(
    existing?.releaseMode ?? 'Cash'
  );
  const [releaseNotes, setReleaseNotes] = useState(existing?.releaseNotes ?? '');

  const [commitmentDateMs, setCommitmentDateMs] = useState<number | null>(
    existing?.commitmentDate ?? null
  );
  const [commitmentNote, setCommitmentNote] = useState(existing?.commitmentNote ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [hardCopyAdded, setHardCopyAdded] = useState(Boolean(existing?.hardCopyAdded));
  const [saving, setSaving] = useState(false);
  const [defaultNowMs] = useState(() => Date.now());

  const rateValue =
    rateMode === '2'
      ? 2
      : rateMode === '3'
      ? 3
      : parsePositiveNumber(customRateText);
  const principalVal = parsePositiveNumber(principalText);
  const monthlyInterestPreview = Math.round(principalVal * (rateValue / 100));

  const releaseCalc = useMemo(() => {
    if (!releaseDateMs || principalVal <= 0 || rateValue <= 0) return null;
    return calculateGirviInterest(principalVal, rateValue, girviDateMs, releaseDateMs);
  }, [releaseDateMs, principalVal, rateValue, girviDateMs]);

  const totalWeightPreview = roundMoney(
    itemRows.reduce((sum, r) => sum + parsePositiveNumber(r.weightText), 0)
  );

  const matchingGirviSuggestions = useMemo(() => {
    if (isEditing || prefillPortfolio) return [];
    const q = customerName.trim().toLowerCase();
    if (q.length < 2) return [];
    return girviPortfolios
      .filter((p) => p.customerName.toLowerCase().includes(q))
      .slice(0, 3);
  }, [girviPortfolios, customerName, isEditing, prefillPortfolio]);

  const matchingSuggestions = useMemo(() => {
    if (isEditing || prefillPortfolio) return [];
    const q = customerName.trim().toLowerCase();
    if (q.length < 2) return [];
    return customers.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 3);
  }, [customers, customerName, isEditing, prefillPortfolio]);

  const applyExistingPortfolio = (p: GirviCustomerPortfolio) => {
    setCustomerGroupKey(p.groupKey);
    setCustomerName(p.customerName);
    setRelations(p.relations.length > 0 ? p.relations : [{ type: 'S/O', name: '' }]);
    setVillage(p.village);
    setParaMohalla(p.paraMohalla || '');
    setLandmark(p.landmark || '');
    setPhone(p.phone);
    setAlternatePhones(p.alternatePhones ?? []);
    setAadhaarNo(p.aadhaarNo || '');
  };

  const applyExistingCustomer = (c: Customer) => {
    setCustomerGroupKey(undefined);
    setCustomerName(c.name);
    const rels = getAllCustomerRelations(c);
    setRelations(rels.length > 0 ? rels : [{ type: 'S/O', name: '' }]);
    setVillage(c.village);
    setParaMohalla(c.paraMohalla || '');
    setLandmark(c.landmark || '');
    setPhone(c.phone);
    setAlternatePhones(c.alternatePhones ?? []);
    setAadhaarNo(c.aadhaarNo || '');
  };

  const updateItemRow = (key: string, patch: Partial<GirviItemDraft>) => {
    setItemRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const addItemRow = () => {
    setItemRows((prev) => [...prev, makeEmptyGirviRow()]);
  };

  const removeItemRow = (key: string) => {
    setItemRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.key !== key)));
  };

  const handleReleaseDatePick = (nextMs: number) => {
    setReleaseDateMs(nextMs);
    if (principalVal > 0 && rateValue > 0) {
      const calc = calculateGirviInterest(principalVal, rateValue, girviDateMs, nextMs);
      setReleasePaidText(String(calc.totalPayable));
    }
  };

  const handleSave = async () => {
    if (!customerName.trim()) {
      showAlert('Zaroori', 'Grahak ka naam daalein.');
      return;
    }
    const cleanedItems: GirviLineItem[] = [];
    for (let i = 0; i < itemRows.length; i += 1) {
      const r = itemRows[i];
      const title = r.name.trim();
      if (!title) {
        showAlert('Zaroori', `Saman #${i + 1} ka naam daalein.`);
        return;
      }
      const wVal = r.weightText.trim() ? parsePositiveNumber(r.weightText) : null;
      cleanedItems.push({
        name: title,
        metal: r.metal,
        purity: r.purity.trim(),
        weightGrams: wVal && wVal > 0 ? wVal : null,
      });
    }
    if (principalVal <= 0) {
      showAlert('Zaroori', 'Total Mool (Principal ₹) ₹0 se zyada daalein.');
      return;
    }
    if (rateValue <= 0 || rateValue > 100) {
      showAlert('Check Rate', 'Byaj dar (%) 0 se 100 ke beech daalein.');
      return;
    }
    if (phone.trim() && !isValidIndianPhone(phone)) {
      showAlert('Galat Phone', 'Primary mobile number sahi 10-digit hona chahiye ya khaali chhodein.');
      return;
    }
    for (let i = 0; i < alternatePhones.length; i += 1) {
      const alt = alternatePhones[i].trim();
      if (alt && !isValidIndianPhone(alt)) {
        showAlert(
          'Galat Extra Phone',
          `Extra Mobile #${i + 2} sahi 10-digit Indian mobile number hona chahiye.`
        );
        return;
      }
    }
    if (!isValidAadhaarOptional(aadhaarNo)) {
      showAlert('Galat Aadhaar', 'Aadhaar number 12 digits ka hona chahiye ya khaali chhodein.');
      return;
    }

    const totalWeight = cleanedItems.reduce((sum, it) => sum + (it.weightGrams ?? 0), 0);
    const derivedItemName = cleanedItems.map((it) => it.name).join(', ').slice(0, 200);
    const cleanedRelations = sanitizeRelations(relations);
    const primaryRel = cleanedRelations[0];
    const isReleased = releaseDateMs !== null;
    const computedInterestAtRelease = isReleased
      ? calculateGirviInterest(principalVal, rateValue, girviDateMs, releaseDateMs).interestAmount
      : null;
    const customFinalPaid = parsePositiveNumber(releasePaidText);
    const releaseTotalPaid = isReleased
      ? customFinalPaid > 0
        ? customFinalPaid
        : Math.round(principalVal + (computedInterestAtRelease ?? 0))
      : null;

    setSaving(true);
    try {
      const payload = {
        customerGroupKey,
        customerName: customerName.trim(),
        relationType: primaryRel?.type ?? relations[0]?.type ?? 'S/O',
        fatherName: primaryRel?.name ?? '',
        relations: cleanedRelations,
        village: village.trim(),
        paraMohalla: paraMohalla.trim(),
        landmark: landmark.trim(),
        phone: sanitizeIndianPhone(phone),
        alternatePhones: sanitizeAlternatePhones(alternatePhones, phone),
        aadhaarNo: sanitizeAadhaar(aadhaarNo),
        packetNo: packetNo.trim(),
        itemName: derivedItemName,
        items: cleanedItems,
        metal: cleanedItems[0]?.metal ?? 'Gold',
        purity: cleanedItems[0]?.purity ?? '',
        weightGrams: totalWeight > 0 ? roundMoney(totalWeight) : null,
        principalAmount: principalVal,
        interestRateMonthly: rateValue,
        girviDate: girviDateMs,
        commitmentDate: isReleased ? null : commitmentDateMs,
        commitmentNote: !isReleased && commitmentDateMs ? commitmentNote.trim() : '',
        notes: notes.trim(),
        hardCopyAdded,
        status: isReleased ? ('RELEASED' as const) : ('ACTIVE' as const),
        releaseDate: releaseDateMs,
        releaseInterestAmount: computedInterestAtRelease,
        releaseTotalPaid,
        releaseMode: isReleased ? releaseMode : null,
        releaseNotes: isReleased ? releaseNotes.trim() : '',
      };
      if (isEditing && editId) {
        await editGirvi(editId, payload);
      } else {
        await addGirvi(payload);
      }
      router.back();
    } catch (err) {
      showAlert('Save Error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: isEditing ? 'Edit Girvi Entry' : 'Naya Girvi Entry',
        }}
      />
      <KeyboardScrollView
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Customer Section */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>1. Grahak Vivaran</Text>

          <Text style={styles.label}>Grahak ka Naam *</Text>
          <TextInput
            value={customerName}
            onChangeText={setCustomerName}
            placeholder="e.g., Mohan Lal Sahu"
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />

          {(matchingGirviSuggestions.length > 0 || matchingSuggestions.length > 0) && (
            <View style={styles.suggestBox}>
              {matchingGirviSuggestions.length > 0 && (
                <>
                  <Text style={styles.suggestTitle}>Purane Girvi grahak se auto-fill karein:</Text>
                  {matchingGirviSuggestions.map((p) => (
                    <Pressable
                      key={p.groupKey}
                      onPress={() => applyExistingPortfolio(p)}
                      style={styles.suggestRow}>
                      <Text style={styles.suggestName}>
                        {p.customerName} • {p.village || '-'} ({p.entries.length} Girvi)
                      </Text>
                      <Text style={styles.suggestAction}>Use</Text>
                    </Pressable>
                  ))}
                </>
              )}
              {matchingSuggestions.length > 0 && (
                <>
                  <Text style={styles.suggestTitle}>Existing Khata se auto-fill karein:</Text>
                  {matchingSuggestions.map((c) => (
                    <Pressable
                      key={c.id}
                      onPress={() => applyExistingCustomer(c)}
                      style={styles.suggestRow}>
                      <Text style={styles.suggestName}>
                        {c.name} • {c.village || '-'}
                      </Text>
                      <Text style={styles.suggestAction}>Use</Text>
                    </Pressable>
                  ))}
                </>
              )}
            </View>
          )}

          <MultiRelationInput relations={relations} onChange={setRelations} />

          <Text style={styles.label}>Gaon / Village</Text>
          <TextInput
            value={village}
            onChangeText={setVillage}
            placeholder="e.g., Kurud, Ramnagar"
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />
          {availableVillages.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsScroll}>
              {availableVillages.slice(0, 10).map((v) => (
                <Pressable
                  key={v}
                  onPress={() => setVillage(v)}
                  style={[styles.chip, village === v && styles.chipActive]}>
                  <Text style={[styles.chipText, village === v && styles.chipTextActive]}>
                    {v}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}

          <Text style={styles.label}>Para / Mohalla (Optional)</Text>
          <TextInput
            value={paraMohalla}
            onChangeText={setParaMohalla}
            placeholder="e.g., Bazaar Para"
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />
          {availableParaMohallas.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsScroll}>
              {availableParaMohallas.slice(0, 8).map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setParaMohalla(p)}
                  style={[styles.chip, paraMohalla === p && styles.chipActive]}>
                  <Text style={[styles.chipText, paraMohalla === p && styles.chipTextActive]}>
                    {p}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}

          <Text style={styles.label}>Ghar ke Paas / Landmark (Optional)</Text>
          <TextInput
            value={landmark}
            onChangeText={setLandmark}
            placeholder="e.g., Shiv Mandir ke paas"
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />

          <MultiPhoneInput
            primaryPhone={phone}
            alternatePhones={alternatePhones}
            onChangePrimary={setPhone}
            onChangeAlternates={setAlternatePhones}
            primaryLabel="Mobile Number (Primary, Optional)"
          />

          <Text style={styles.label}>Aadhaar Number (Optional — 12 digits)</Text>
          <TextInput
            value={formatAadhaarGrouped(aadhaarNo)}
            onChangeText={(t) => setAadhaarNo(sanitizeAadhaar(t))}
            keyboardType="number-pad"
            maxLength={14}
            placeholder="XXXX XXXX XXXX"
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />
        </View>

        {/* Multiple Pledged Items (Shared Single Principal) */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>2. Girvi Saman ({itemRows.length})</Text>
            {totalWeightPreview > 0 && (
              <Text style={styles.totalWeightBadge}>
                Kul Vajan: {totalWeightPreview} g
              </Text>
            )}
          </View>
          <Text style={styles.helperSub}>
            Multiple saman add karein — neeche sabhi saman ka ek hi Total Mool (Principal ₹) daalein.
          </Text>

          <Text style={styles.label}>Packet / Potli No. (Optional)</Text>
          <TextInput
            value={packetNo}
            onChangeText={setPacketNo}
            placeholder="e.g., G-101"
            placeholderTextColor={Palette.textMuted}
            autoCapitalize="characters"
            style={styles.input}
          />

          {itemRows.map((row, idx) => (
            <View key={row.key} style={styles.itemRowCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemRowNum}>Saman #{idx + 1}</Text>
                {itemRows.length > 1 && (
                  <Pressable onPress={() => removeItemRow(row.key)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={17} color={Palette.baakiRed} />
                  </Pressable>
                )}
              </View>

              <Text style={styles.label}>Saman ka Naam *</Text>
              <TextInput
                value={row.name}
                onChangeText={(t) => updateItemRow(row.key, { name: t })}
                placeholder="e.g., Gold Chain, Silver Payal"
                placeholderTextColor={Palette.textMuted}
                style={styles.itemInput}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsScroll}>
                {JEWELLERY_ITEM_SUGGESTIONS.map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => updateItemRow(row.key, { name: s })}
                    style={[styles.chip, row.name === s && styles.chipActive]}>
                    <Text style={[styles.chipText, row.name === s && styles.chipTextActive]}>
                      {s}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.label}>Metal</Text>
              <View style={styles.chipRow}>
                {GIRVI_METAL_OPTIONS.map((m) => {
                  const active = row.metal === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => {
                        let nextPurity = row.purity;
                        if (m === 'Silver' && (!nextPurity || nextPurity === '22K' || nextPurity === '18K')) {
                          nextPurity = 'Silver';
                        } else if (m === 'Gold' && (!nextPurity || nextPurity === 'Silver')) {
                          nextPurity = '22K';
                        }
                        updateItemRow(row.key, { metal: m, purity: nextPurity });
                      }}
                      style={[styles.chip, active && styles.chipActive]}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {m}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.gridRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Weight (gram)</Text>
                  <TextInput
                    value={row.weightText}
                    onChangeText={(t) => updateItemRow(row.key, { weightText: t })}
                    keyboardType="decimal-pad"
                    placeholder="e.g., 12.5"
                    placeholderTextColor={Palette.textMuted}
                    style={styles.itemInput}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Purity (Optional)</Text>
                  <TextInput
                    value={row.purity}
                    onChangeText={(t) => updateItemRow(row.key, { purity: t })}
                    placeholder="e.g., 22K / 18K"
                    placeholderTextColor={Palette.textMuted}
                    style={styles.itemInput}
                  />
                </View>
              </View>
            </View>
          ))}

          <Pressable
            onPress={addItemRow}
            style={({ pressed }) => [styles.addItemBtn, pressed && { opacity: 0.85 }]}>
            <Ionicons name="add-circle-outline" size={18} color={Palette.maroon} />
            <Text style={styles.addItemBtnText}>+ Aur Saman Jodein (Add Item)</Text>
          </Pressable>
        </View>

        {/* Principal & Compound Interest Rate */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>3. Paisa aur Byaj Dar (1 Saal baad Compound)</Text>

          <DateField
            label="Girvi Date (Kis din paisa diya)"
            valueMs={girviDateMs}
            onChangeMs={setGirviDateMs}
          />

          <Text style={styles.label}>Total Diya Gaya Paisa — Mool (₹) *</Text>
          <TextInput
            value={principalText}
            onChangeText={setPrincipalText}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={Palette.textMuted}
            style={styles.bigInput}
          />

          <Text style={styles.label}>Byaj Dar (% Prati Mahina) *</Text>
          <View style={styles.chipRow}>
            {GIRVI_RATE_PRESETS.map((preset) => {
              const key = String(preset) as '2' | '3';
              const active = rateMode === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setRateMode(key)}
                  style={[styles.rateChip, active && styles.rateChipActive]}>
                  <Text style={[styles.rateChipText, active && styles.rateChipTextActive]}>
                    {preset}% / mahina
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => setRateMode('CUSTOM')}
              style={[styles.rateChip, rateMode === 'CUSTOM' && styles.rateChipActive]}>
              <Text
                style={[
                  styles.rateChipText,
                  rateMode === 'CUSTOM' && styles.rateChipTextActive,
                ]}>
                Custom %
              </Text>
            </Pressable>
          </View>

          {rateMode === 'CUSTOM' && (
            <View style={{ marginTop: Spacing.sm }}>
              <Text style={styles.label}>Custom Rate (% per month)</Text>
              <TextInput
                value={customRateText}
                onChangeText={setCustomRateText}
                keyboardType="decimal-pad"
                placeholder="e.g., 1.5 or 2.5"
                placeholderTextColor={Palette.textMuted}
                style={styles.input}
              />
            </View>
          )}

          {principalVal > 0 && rateValue > 0 && (
            <View style={styles.previewBox}>
              <Text style={styles.previewLabel}>
                Har mahine ka Simple Byaj ({rateValue}%):
              </Text>
              <Text style={styles.previewVal}>
                {formatINR(monthlyInterestPreview)} / mahina
              </Text>
            </View>
          )}

          <Text style={styles.infoNote}>
            Byaj Rule (Calendar): Minimum 1 poore mahine ka byaj lagega; 1 din late hone par agle poore mahine ka byaj judega (e.g., 1 mahina 1 din = 2 mahine). Har 12 calendar mahine baad Mool + Byaj naya Mool ban jayega (Annual Compound).
          </Text>
        </View>

        {/* Optional Release Date: Grahak Girvi Kab Chhodwaya */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>4. Grahak Girvi Kab Chhodwaya? (Optional)</Text>
            {releaseDateMs !== null && (
              <Pressable
                onPress={() => {
                  setReleaseDateMs(null);
                  setReleasePaidText('');
                  setReleaseNotes('');
                }}
                hitSlop={8}>
                <Text style={styles.clearLink}>Active Rakhein (Clear)</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.helperSub}>
            Agar grahak girvi chhuda chuka hai toh date chunein — warna khaali chhodein (Active rahega).
          </Text>

          <DateField
            label={
              releaseDateMs
                ? `Chhudane ki Date: ${formatDateDDMMMYYYY(releaseDateMs)} (RELEASED)`
                : 'Release Date Chunein (Optional)'
            }
            valueMs={releaseDateMs ?? defaultNowMs}
            onChangeMs={handleReleaseDatePick}
          />

          {releaseDateMs !== null && (
            <View style={styles.releaseBox}>
              {releaseCalc && (
                <Text style={styles.releaseHint}>
                  Samay: {releaseCalc.durationLabel} ({releaseCalc.daysElapsed} din →{' '}
                  <Text style={{ fontWeight: '800' }}>{releaseCalc.billingLabel}</Text>) • Byaj:{' '}
                  {formatINR(releaseCalc.interestAmount)} • Auto Total:{' '}
                  {formatINR(releaseCalc.totalPayable)}
                </Text>
              )}

              <Text style={styles.label}>Final Jama Rashi (₹)</Text>
              <TextInput
                value={releasePaidText}
                onChangeText={setReleasePaidText}
                keyboardType="decimal-pad"
                placeholder={releaseCalc ? String(releaseCalc.totalPayable) : '0'}
                placeholderTextColor={Palette.textMuted}
                style={styles.input}
              />

              <Text style={styles.label}>Payment Mode</Text>
              <View style={styles.chipRow}>
                {RELEASE_MODES.map((m) => {
                  const active = releaseMode === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setReleaseMode(m)}
                      style={[styles.chip, active && styles.releaseModeActive]}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {m}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Release Note (Optional)</Text>
              <TextInput
                value={releaseNotes}
                onChangeText={setReleaseNotes}
                placeholder="e.g., Poora hisab dekar saman le gaye"
                placeholderTextColor={Palette.textMuted}
                style={styles.input}
              />
            </View>
          )}
        </View>

        {/* Optional Vaada Date & Hard Copy Check */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>5. Vaada & Hard Copy</Text>
            {commitmentDateMs !== null && (
              <Pressable
                onPress={() => {
                  setCommitmentDateMs(null);
                  setCommitmentNote('');
                }}>
                <Text style={styles.clearLink}>Clear Vaada</Text>
              </Pressable>
            )}
          </View>

          {releaseDateMs === null && (
            <>
              <View style={[styles.chipRow, { marginTop: Spacing.sm }]}>
                {[
                  { label: '+1 Mahina', m: 1 },
                  { label: '+3 Mahina', m: 3 },
                  { label: '+6 Mahina', m: 6 },
                ].map((p) => {
                  const targetMs = addMonthsMs(girviDateMs, p.m);
                  const active =
                    commitmentDateMs !== null &&
                    formatDateDDMMMYYYY(commitmentDateMs) === formatDateDDMMMYYYY(targetMs);
                  return (
                    <Pressable
                      key={p.label}
                      onPress={() => setCommitmentDateMs(targetMs)}
                      style={[styles.chip, active && styles.chipActive]}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {p.label}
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
                      : 'Custom Vaada Date (Optional)'
                  }
                  valueMs={commitmentDateMs ?? addMonthsMs(girviDateMs, 3)}
                  onChangeMs={setCommitmentDateMs}
                  maxDateYears={3}
                />
              </View>

              {commitmentDateMs !== null && (
                <>
                  <Text style={styles.label}>Vaada Note (Optional)</Text>
                  <TextInput
                    value={commitmentNote}
                    onChangeText={setCommitmentNote}
                    placeholder="e.g., Fasal ke baad chhudayenge"
                    placeholderTextColor={Palette.textMuted}
                    style={styles.input}
                  />
                </>
              )}
            </>
          )}

          <Text style={styles.label}>Notes (Optional)</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Locker location, hallmark detail, etc."
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />

          <Pressable
            onPress={() => setHardCopyAdded((v) => !v)}
            style={[
              styles.hardCopyRow,
              hardCopyAdded ? styles.hardCopyDone : styles.hardCopyPending,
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
                    ? 'Haan, girvi register mein likh diya'
                    : 'Abhi Pending hai'}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.hardCopyBadge,
                { backgroundColor: hardCopyAdded ? Palette.jamaGreen : Palette.warning },
              ]}>
              <Text style={styles.hardCopyBadgeText}>
                {hardCopyAdded ? 'Done ✓' : 'Pending'}
              </Text>
            </View>
          </Pressable>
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
                {isEditing ? 'Update Girvi Entry' : 'Girvi Entry Save Karein'}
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.maroon,
    marginBottom: 4,
    flexShrink: 1,
  },
  helperSub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginBottom: Spacing.xs,
    lineHeight: 16,
  },
  totalWeightBadge: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.maroon,
    backgroundColor: Palette.maroonTint,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  itemRowCard: {
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    marginTop: Spacing.sm,
  },
  itemRowNum: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.maroon,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  itemInput: {
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: 14,
    color: Palette.textPrimary,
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
    paddingVertical: 11,
    marginTop: Spacing.sm,
  },
  addItemBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.maroon,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  clearLink: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.baakiRed,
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
  bigInput: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 13,
    fontSize: 21,
    fontWeight: '800',
    color: Palette.maroon,
  },
  gridRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  suggestBox: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.md,
    padding: Spacing.sm,
    marginTop: Spacing.xs,
    gap: 5,
  },
  suggestTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  suggestRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.white,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radii.sm,
  },
  suggestName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  suggestAction: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.maroon,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipsScroll: {
    gap: 7,
    paddingTop: Spacing.xs,
    paddingBottom: 2,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  chipActive: {
    backgroundColor: Palette.maroon,
    borderColor: Palette.maroon,
  },
  releaseModeActive: {
    backgroundColor: Palette.jamaGreen,
    borderColor: Palette.jamaGreen,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  chipTextActive: {
    color: Palette.white,
  },
  rateChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  rateChipActive: {
    backgroundColor: Palette.gold,
    borderColor: Palette.goldDark,
  },
  rateChipText: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  rateChipTextActive: {
    color: Palette.maroonDark,
  },
  previewBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.maroonTint,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginTop: Spacing.md,
  },
  previewLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.maroon,
    flex: 1,
  },
  previewVal: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.maroon,
  },
  infoNote: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    fontStyle: 'italic',
    marginTop: Spacing.sm,
    lineHeight: 16,
  },
  releaseBox: {
    backgroundColor: Palette.jamaGreenTint,
    borderWidth: 1,
    borderColor: '#B8E0C9',
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginTop: Spacing.xs,
  },
  releaseHint: {
    fontSize: 12,
    color: Palette.jamaGreen,
    fontWeight: '600',
    lineHeight: 17,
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
  hardCopyPending: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  hardCopyDone: {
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
