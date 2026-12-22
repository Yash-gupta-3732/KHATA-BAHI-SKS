import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Palette, Radii, Spacing } from '@/constants/theme';
import { formatDateDDMMMYYYY } from '@/utils/format';

interface DateFieldProps {
  label: string;
  valueMs: number;
  onChangeMs: (ms: number) => void;
  maxDateYears?: number;
}

export function DateField({ label, valueMs, onChangeMs, maxDateYears = 1 }: DateFieldProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [maxDate] = useState(() => new Date(Date.now() + maxDateYears * 365 * 86_400_000));

  const handleNativeChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setShowPicker(false);
    }
    if (event.type === 'set' && selectedDate) {
      onChangeMs(selectedDate.getTime());
    }
  };

  if (Platform.OS === 'web') {
    const iso = new Date(valueMs).toISOString().slice(0, 10);
    return (
      <View style={styles.container}>
        <Text style={styles.label}>{label}</Text>
        <View style={styles.webRow}>
          <Ionicons name="calendar-outline" size={18} color={Palette.maroon} />
          <TextInput
            value={iso}
            onChangeText={(txt) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(txt)) {
                const parsed = new Date(`${txt}T12:00:00`);
                if (!Number.isNaN(parsed.getTime())) {
                  onChangeMs(parsed.getTime());
                }
              }
            }}
            placeholder="YYYY-MM-DD"
            style={styles.webInput}
          />
          <Text style={styles.webFormatted}>{formatDateDDMMMYYYY(valueMs)}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <Pressable onPress={() => setShowPicker((v) => !v)} style={styles.fieldBtn}>
        <View style={styles.fieldLeft}>
          <Ionicons name="calendar-outline" size={18} color={Palette.maroon} />
          <Text style={styles.fieldValue}>{formatDateDDMMMYYYY(valueMs)}</Text>
        </View>
        <Text style={styles.changeText}>Badlein</Text>
      </Pressable>

      {showPicker && (
        <DateTimePicker
          value={new Date(valueMs)}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          maximumDate={maxDate}
          onChange={handleNativeChange}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: Spacing.md,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginBottom: 6,
  },
  fieldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  fieldLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  fieldValue: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  changeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.maroon,
  },
  webRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  webInput: {
    flex: 1,
    fontSize: 14,
    color: Palette.textPrimary,
  },
  webFormatted: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.maroon,
  },
});
