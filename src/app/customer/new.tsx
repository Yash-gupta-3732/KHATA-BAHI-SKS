import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { KeyboardScrollView } from '@/components/KeyboardScrollView';

import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import { RELATION_TYPE_OPTIONS, RelationType } from '@/types/khata';
import { confirmAction, showAlert } from '@/utils/dialogs';
import {
  isValidIndianPhone,
  normalizeVillage,
  resolveRelationType,
  sanitizeIndianPhone,
  stripRelationPrefix,
} from '@/utils/format';

const RELATION_FIELD_META: Record<
  RelationType,
  { pillTitle: string; pillSub: string; inputLabel: string; placeholder: string }
> = {
  'S/O': {
    pillTitle: 'S/O',
    pillSub: 'Pitaji',
    inputLabel: 'Pitaji ka Naam (S/O)',
    placeholder: 'e.g., Shri Ramashankar Verma',
  },
  'W/O': {
    pillTitle: 'W/O',
    pillSub: 'Pati',
    inputLabel: 'Pati ka Naam (W/O)',
    placeholder: 'e.g., Shri Rajeshwar Prasad',
  },
  Putra: {
    pillTitle: 'Putra',
    pillSub: 'Beta',
    inputLabel: 'Putra / Bete ka Naam',
    placeholder: 'e.g., Suresh Verma',
  },
};

export default function AddOrEditCustomerScreen() {
  const router = useRouter();
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const { customers, availableVillages, addCustomer, editCustomer, removeCustomer } = useShopData();

  const existing = editId ? customers.find((c) => c.id === editId) : undefined;

  const [draft, setDraft] = useState<{
    name?: string;
    relationType?: RelationType;
    fatherName?: string;
    village?: string;
    phone?: string;
  }>({});
  const [saving, setSaving] = useState(false);

  const name = draft.name ?? existing?.name ?? '';
  const relationType: RelationType =
    draft.relationType ?? (existing ? resolveRelationType(existing) : 'S/O');
  const fatherName =
    draft.fatherName ?? (existing ? stripRelationPrefix(existing.fatherName) : '');
  const village = draft.village ?? existing?.village ?? '';
  const phone = draft.phone ?? existing?.phone ?? '';

  const handleDelete = () => {
    if (!existing) return;
    confirmAction({
      title: 'Are you sure?',
      message: `Customer "${existing.name}" aur unka poora Saman + Jama hisab permanently delete ho jayega aur wapas recover nahi hoga.`,
      confirmText: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        setSaving(true);
        try {
          await removeCustomer(existing.id);
          router.replace('/(tabs)/khata');
        } catch (err) {
          showAlert('Delete Error', err instanceof Error ? err.message : 'Delete failed');
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showAlert('Zaroori', 'Customer ka naam daalein.');
      return;
    }
    if (!village.trim()) {
      showAlert('Zaroori', 'Customer ka Gaon / Village daalein.');
      return;
    }
    const cleanPhone = sanitizeIndianPhone(phone);
    if (phone.trim() && !isValidIndianPhone(cleanPhone)) {
      showAlert('Galat Phone', 'Kripya sahi 10-digit Indian mobile number daalein ya khaali chhodein.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        relationType,
        fatherName: stripRelationPrefix(fatherName),
        village: normalizeVillage(village),
        phone: cleanPhone,
      };
      if (existing) {
        await editCustomer(existing.id, payload);
        router.back();
      } else {
        const newId = await addCustomer(payload);
        router.replace({ pathname: '/customer/[id]', params: { id: newId } });
      }
    } catch (err) {
      showAlert('Save Error', err instanceof Error ? err.message : 'Customer save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: existing ? 'Edit Customer' : 'Naya Grahak (New Customer)',
        }}
      />
      <KeyboardScrollView
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.label}>Grahak ka Naam (Customer Name) *</Text>
          <TextInput
            value={name}
            onChangeText={(t) => setDraft((d) => ({ ...d, name: t }))}
            placeholder="e.g., Ramesh Verma"
            placeholderTextColor={Palette.textMuted}
            autoCapitalize="words"
            style={styles.input}
          />

          <Text style={styles.label}>Relation Type (In teeno mein se ek chunein)</Text>
          <View style={styles.relationRow}>
            {RELATION_TYPE_OPTIONS.map((opt) => {
              const active = relationType === opt;
              const meta = RELATION_FIELD_META[opt];
              return (
                <Pressable
                  key={opt}
                  onPress={() => setDraft((d) => ({ ...d, relationType: opt }))}
                  style={[styles.relationPill, active && styles.relationPillActive]}>
                  <View style={[styles.radioDot, active && styles.radioDotActive]}>
                    {active ? <View style={styles.radioInner} /> : null}
                  </View>
                  <View style={styles.relationLabelCol}>
                    <Text style={[styles.relationText, active && styles.relationTextActive]}>
                      {meta.pillTitle}
                    </Text>
                    <Text style={[styles.relationSub, active && styles.relationTextActive]}>
                      {meta.pillSub}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>{RELATION_FIELD_META[relationType].inputLabel}</Text>
          <TextInput
            value={fatherName}
            onChangeText={(t) => setDraft((d) => ({ ...d, fatherName: t }))}
            placeholder={RELATION_FIELD_META[relationType].placeholder}
            placeholderTextColor={Palette.textMuted}
            autoCapitalize="words"
            style={styles.input}
          />

          <Text style={styles.label}>Gaon / Village *</Text>
          <TextInput
            value={village}
            onChangeText={(t) => setDraft((d) => ({ ...d, village: t }))}
            placeholder="e.g., Ramnagar"
            placeholderTextColor={Palette.textMuted}
            autoCapitalize="words"
            style={styles.input}
          />

          {availableVillages.length > 0 && (
            <View style={styles.suggestionsBox}>
              <Text style={styles.suggestionTitle}>Existing Villages (Tap to select):</Text>
              <View style={styles.chipsWrap}>
                {availableVillages.map((v) => {
                  const selected = normalizeVillage(village) === v;
                  return (
                    <Pressable
                      key={v}
                      onPress={() => setDraft((d) => ({ ...d, village: v }))}
                      style={[styles.chip, selected && styles.chipActive]}>
                      <Text style={[styles.chipText, selected && styles.chipTextActive]}>{v}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          <Text style={styles.label}>Mobile Number (10-digit, WhatsApp ke liye)</Text>
          <View style={styles.phoneRow}>
            <Text style={styles.prefix}>+91</Text>
            <TextInput
              value={phone}
              onChangeText={(t) =>
                setDraft((d) => ({ ...d, phone: t.replace(/\D/g, '').slice(0, 10) }))
              }
              placeholder="98XXXXXXXX"
              placeholderTextColor={Palette.textMuted}
              keyboardType="phone-pad"
              maxLength={10}
              style={styles.phoneInput}
            />
          </View>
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
                {existing ? 'Update Customer' : 'Customer Save Karein'}
              </Text>
            </>
          )}
        </Pressable>

        {existing && (
          <Pressable
            onPress={handleDelete}
            disabled={saving}
            style={({ pressed }) => [
              styles.deleteBtn,
              pressed && { opacity: 0.85 },
            ]}>
            <Ionicons name="trash-outline" size={18} color={Palette.baakiRed} />
            <Text style={styles.deleteBtnText}>Grahak Delete Karein</Text>
          </Pressable>
        )}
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
    paddingBottom: 40,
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
  relationRow: {
    flexDirection: 'row',
    gap: 8,
  },
  relationPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: Radii.md,
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  relationLabelCol: {
    flex: 1,
  },
  relationPillActive: {
    backgroundColor: Palette.maroonTint,
    borderColor: Palette.maroon,
  },
  radioDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: Palette.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDotActive: {
    borderColor: Palette.maroon,
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: Palette.maroon,
  },
  relationText: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  relationSub: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  relationTextActive: {
    color: Palette.maroon,
  },
  input: {
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    fontSize: 15,
    color: Palette.textPrimary,
  },
  suggestionsBox: {
    marginTop: Spacing.sm,
  },
  suggestionTitle: {
    ...Typography.caption,
    fontSize: 11,
    marginBottom: 6,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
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
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    overflow: 'hidden',
  },
  prefix: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.maroon,
    backgroundColor: Palette.ivorySurface,
    borderRightWidth: 1,
    borderRightColor: Palette.ivoryBorder,
  },
  phoneInput: {
    flex: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    fontSize: 15,
    color: Palette.textPrimary,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.maroon,
    borderRadius: Radii.md,
    paddingVertical: 15,
    marginTop: Spacing.xl,
    ...Shadows.floating,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.baakiRedTint,
    borderWidth: 1,
    borderColor: '#F3B6B6',
    borderRadius: Radii.md,
    paddingVertical: 14,
    marginTop: Spacing.md,
  },
  deleteBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.baakiRed,
  },
});
