import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Palette, Radii, Spacing } from '@/constants/theme';

interface MultiPhoneInputProps {
  primaryPhone: string;
  alternatePhones: string[];
  onChangePrimary: (digits: string) => void;
  onChangeAlternates: (next: string[]) => void;
  primaryLabel?: string;
  maxAlternates?: number;
}

export function MultiPhoneInput({
  primaryPhone,
  alternatePhones,
  onChangePrimary,
  onChangeAlternates,
  primaryLabel = 'Mobile Number (Primary, WhatsApp ke liye)',
  maxAlternates = 5,
}: MultiPhoneInputProps) {
  const handleAddAlt = () => {
    if (alternatePhones.length >= maxAlternates) return;
    onChangeAlternates([...alternatePhones, '']);
  };

  const handleUpdateAlt = (idx: number, raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 10);
    onChangeAlternates(alternatePhones.map((v, i) => (i === idx ? digits : v)));
  };

  const handleRemoveAlt = (idx: number) => {
    onChangeAlternates(alternatePhones.filter((_, i) => i !== idx));
  };

  return (
    <View>
      <Text style={styles.label}>{primaryLabel}</Text>
      <View style={styles.phoneRow}>
        <Text style={styles.prefix}>+91</Text>
        <TextInput
          value={primaryPhone}
          onChangeText={(t) => onChangePrimary(t.replace(/\D/g, '').slice(0, 10))}
          placeholder="98XXXXXXXX"
          placeholderTextColor={Palette.textMuted}
          keyboardType="phone-pad"
          maxLength={10}
          style={styles.phoneInput}
        />
      </View>

      {alternatePhones.map((num, idx) => (
        <View key={`alt-phone-${idx}`} style={styles.altWrap}>
          <Text style={styles.altLabel}>Extra Mobile #{idx + 2} (Optional)</Text>
          <View style={styles.altRow}>
            <View style={[styles.phoneRow, { flex: 1 }]}>
              <Text style={styles.prefix}>+91</Text>
              <TextInput
                value={num}
                onChangeText={(t) => handleUpdateAlt(idx, t)}
                placeholder="98XXXXXXXX"
                placeholderTextColor={Palette.textMuted}
                keyboardType="phone-pad"
                maxLength={10}
                style={styles.phoneInput}
              />
            </View>
            <Pressable
              onPress={() => handleRemoveAlt(idx)}
              style={styles.removeBtn}
              hitSlop={8}>
              <Ionicons name="trash-outline" size={18} color={Palette.baakiRed} />
            </Pressable>
          </View>
        </View>
      ))}

      {alternatePhones.length < maxAlternates && (
        <Pressable
          onPress={handleAddAlt}
          style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.8 }]}>
          <Ionicons name="add-circle-outline" size={16} color={Palette.maroon} />
          <Text style={styles.addBtnText}>+ Dusra Number Jodein</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginBottom: 6,
    marginTop: Spacing.sm,
  },
  altWrap: {
    marginTop: Spacing.xs,
  },
  altLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.textMuted,
    marginBottom: 4,
    marginTop: 4,
  },
  altRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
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
  removeBtn: {
    width: 40,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: Palette.baakiRedTint,
    borderWidth: 1,
    borderColor: '#F5C2C2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    marginTop: Spacing.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.maroonTint,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  addBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.maroon,
  },
});
