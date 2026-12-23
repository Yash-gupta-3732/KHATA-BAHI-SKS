import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Palette, Radii, Spacing } from '@/constants/theme';
import { CustomerRelation, RELATION_TYPE_OPTIONS, RelationType } from '@/types/khata';

const RELATION_META: Record<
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
  'D/O': {
    pillTitle: 'D/O',
    pillSub: 'Putri',
    inputLabel: 'Pitaji ka Naam (D/O)',
    placeholder: 'e.g., Shri Mohan Lal Verma',
  },
  Putra: {
    pillTitle: 'Putra',
    pillSub: 'Beta',
    inputLabel: 'Putra / Bete ka Naam',
    placeholder: 'e.g., Suresh Verma',
  },
};

interface MultiRelationInputProps {
  relations: CustomerRelation[];
  onChange: (next: CustomerRelation[]) => void;
  maxRelations?: number;
}

export function MultiRelationInput({
  relations,
  onChange,
  maxRelations = 5,
}: MultiRelationInputProps) {
  const rows: CustomerRelation[] =
    relations.length > 0 ? relations : [{ type: 'S/O', name: '' }];

  const updateRow = (idx: number, patch: Partial<CustomerRelation>) => {
    onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    if (rows.length >= maxRelations) return;
    // Smart default: if first row is S/O or W/O or D/O, suggest Putra next
    const usedFirst = rows[0]?.type;
    const nextType: RelationType = usedFirst === 'Putra' ? 'S/O' : 'Putra';
    onChange([...rows, { type: nextType, name: '' }]);
  };

  const removeRow = (idx: number) => {
    if (rows.length <= 1) {
      onChange([{ type: rows[0].type, name: '' }]);
      return;
    }
    onChange(rows.filter((_, i) => i !== idx));
  };

  return (
    <View style={styles.container}>
      {rows.map((row, idx) => {
        const meta = RELATION_META[row.type] || RELATION_META['S/O'];
        return (
          <View key={`rel-row-${idx}`} style={[styles.rowCard, idx > 0 && styles.extraCard]}>
            <View style={styles.rowHeader}>
              <Text style={styles.rowLabel}>
                {idx === 0 ? 'Relation (S/O, W/O, D/O, Putra)' : `Extra Relation #${idx + 1}`}
              </Text>
              {rows.length > 1 && (
                <Pressable onPress={() => removeRow(idx)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={16} color={Palette.baakiRed} />
                </Pressable>
              )}
            </View>

            <View style={styles.pillGrid}>
              {RELATION_TYPE_OPTIONS.map((opt) => {
                const active = row.type === opt;
                const optMeta = RELATION_META[opt];
                return (
                  <Pressable
                    key={opt}
                    onPress={() => updateRow(idx, { type: opt })}
                    style={[styles.pill, active && styles.pillActive]}>
                    <Text style={[styles.pillTitle, active && styles.pillTextActive]}>
                      {optMeta.pillTitle}
                    </Text>
                    <Text style={[styles.pillSub, active && styles.pillTextActive]}>
                      {optMeta.pillSub}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.inputLabel}>{meta.inputLabel}</Text>
            <TextInput
              value={row.name}
              onChangeText={(t) => updateRow(idx, { name: t })}
              placeholder={meta.placeholder}
              placeholderTextColor={Palette.textMuted}
              autoCapitalize="words"
              style={styles.input}
            />
          </View>
        );
      })}

      {rows.length < maxRelations && (
        <Pressable
          onPress={addRow}
          style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.8 }]}>
          <Ionicons name="add-circle-outline" size={16} color={Palette.maroon} />
          <Text style={styles.addBtnText}>+ Aur Relation Jodein</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: Spacing.sm,
  },
  rowCard: {
    gap: 6,
  },
  extraCard: {
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  pillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  pill: {
    flex: 1,
    minWidth: '21%',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: Radii.md,
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  pillActive: {
    backgroundColor: Palette.maroonTint,
    borderColor: Palette.maroon,
  },
  pillTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  pillSub: {
    fontSize: 10.5,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  pillTextActive: {
    color: Palette.maroon,
  },
  inputLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginTop: 2,
  },
  input: {
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    fontSize: 14.5,
    color: Palette.textPrimary,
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
