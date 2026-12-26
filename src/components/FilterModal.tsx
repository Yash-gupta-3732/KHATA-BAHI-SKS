import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { DateField } from '@/components/DateField';
import { Palette, Radii, Spacing, Typography } from '@/constants/theme';
import {
  CustomerCategoryFilter,
  KhataDateRangeFilter,
  KhataFilterState,
  KhataMetalFilter,
  KhataSortOption,
  KhataStatusFilter,
} from '@/types/khata';

interface FilterModalProps {
  visible: boolean;
  filter: KhataFilterState;
  villages: string[];
  years: string[];
  onClose: () => void;
  onApply: (next: KhataFilterState) => void;
  onReset: () => void;
}

const STATUS_OPTIONS: { value: KhataStatusFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'BAAKI_PENDING', label: 'Baaki Pending (> ₹0)' },
  { value: 'SETTLED', label: 'Settled (₹0)' },
  { value: 'COMMITMENT_DUE', label: 'Commitment Due (≤7 Din / Overdue)' },
  { value: 'HARD_COPY_PENDING', label: 'Hard Copy Pending' },
];

const CATEGORY_OPTIONS: { value: CustomerCategoryFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'A', label: 'A • Trusted' },
  { value: 'B', label: 'B • Regular' },
  { value: 'C', label: 'C • Slow' },
  { value: 'D', label: 'D • Defaulter' },
];

const METAL_OPTIONS: { value: KhataMetalFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'Gold', label: 'Gold' },
  { value: 'Silver', label: 'Silver' },
  { value: 'Old Exchange', label: 'Old Exchange' },
];

const DATE_RANGE_OPTIONS: { value: KhataDateRangeFilter; label: string }[] = [
  { value: 'ALL_TIME', label: 'All Time' },
  { value: 'TODAY', label: 'Today' },
  { value: 'THIS_MONTH', label: 'This Month' },
  { value: 'LAST_3_MONTHS', label: 'Last 3 Months' },
  { value: 'CUSTOM', label: 'Custom Range' },
];

const SORT_OPTIONS: { value: KhataSortOption; label: string }[] = [
  { value: 'HIGHEST_BAAKI', label: 'Highest Baaki' },
  { value: 'RECENT_ACTIVITY', label: 'Recent Activity' },
  { value: 'NAME_AZ', label: 'Name (A–Z)' },
  { value: 'VILLAGE', label: 'Village' },
];

export function FilterModal({
  visible,
  filter,
  villages,
  years,
  onClose,
  onApply,
  onReset,
}: FilterModalProps) {
  const [draft, setDraft] = useState<KhataFilterState>(filter);
  const [defaultEndMs] = useState(() => Date.now());
  const defaultStartMs = defaultEndMs - 30 * 86_400_000;

  const handleDateRangeSelect = (range: KhataDateRangeFilter) => {
    setDraft((prev) => ({
      ...prev,
      dateRange: range,
      customStartDate:
        range === 'CUSTOM' ? prev.customStartDate ?? Date.now() - 30 * 86_400_000 : prev.customStartDate,
      customEndDate: range === 'CUSTOM' ? prev.customEndDate ?? Date.now() : prev.customEndDate,
    }));
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Filter & Sort Khata</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={Palette.textPrimary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            {/* Sort By */}
            <Text style={styles.sectionLabel}>Sort By</Text>
            <View style={styles.chipGrid}>
              {SORT_OPTIONS.map((opt) => {
                const active = draft.sortBy === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setDraft((p) => ({ ...p, sortBy: opt.value }))}
                    style={[styles.chip, active && styles.chipActive]}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Status */}
            <Text style={styles.sectionLabel}>Udhaar Status</Text>
            <View style={styles.chipGrid}>
              {STATUS_OPTIONS.map((opt) => {
                const active = draft.status === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setDraft((p) => ({ ...p, status: opt.value }))}
                    style={[styles.chip, active && styles.chipActive]}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Customer Category */}
            <Text style={styles.sectionLabel}>Customer Category (A / B / C / D)</Text>
            <View style={styles.chipGrid}>
              {CATEGORY_OPTIONS.map((opt) => {
                const active = draft.category === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setDraft((p) => ({ ...p, category: opt.value }))}
                    style={[styles.chip, active && styles.chipActive]}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Village Filter */}
            <Text style={styles.sectionLabel}>Gaon / Village</Text>
            <View style={styles.chipGrid}>
              <Pressable
                onPress={() => setDraft((p) => ({ ...p, village: 'ALL' }))}
                style={[styles.chip, draft.village === 'ALL' && styles.chipActive]}>
                <Text
                  style={[styles.chipText, draft.village === 'ALL' && styles.chipTextActive]}>
                  All Villages
                </Text>
              </Pressable>
              {villages.map((v) => {
                const active = draft.village === v;
                return (
                  <Pressable
                    key={v}
                    onPress={() => setDraft((p) => ({ ...p, village: v }))}
                    style={[styles.chip, active && styles.chipActive]}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{v}</Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Metal / Category */}
            <Text style={styles.sectionLabel}>Metal / Category</Text>
            <View style={styles.chipGrid}>
              {METAL_OPTIONS.map((opt) => {
                const active = draft.metal === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setDraft((p) => ({ ...p, metal: opt.value }))}
                    style={[styles.chip, active && styles.chipActive]}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Year Filter */}
            <Text style={styles.sectionLabel}>Year (Saal)</Text>
            <View style={styles.chipGrid}>
              <Pressable
                onPress={() => setDraft((p) => ({ ...p, year: 'ALL' }))}
                style={[styles.chip, draft.year === 'ALL' && styles.chipActive]}>
                <Text
                  style={[styles.chipText, draft.year === 'ALL' && styles.chipTextActive]}>
                  All Years
                </Text>
              </Pressable>
              {years.map((yr) => {
                const active = draft.year === yr;
                return (
                  <Pressable
                    key={yr}
                    onPress={() => setDraft((p) => ({ ...p, year: yr }))}
                    style={[styles.chip, active && styles.chipActive]}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {yr}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Date Range */}
            <Text style={styles.sectionLabel}>Last Activity Date</Text>
            <View style={styles.chipGrid}>
              {DATE_RANGE_OPTIONS.map((opt) => {
                const active = draft.dateRange === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => handleDateRangeSelect(opt.value)}
                    style={[styles.chip, active && styles.chipActive]}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {draft.dateRange === 'CUSTOM' && (
              <View style={styles.customDateBox}>
                <DateField
                  label="Start Date"
                  valueMs={draft.customStartDate ?? defaultStartMs}
                  onChangeMs={(ms) => setDraft((p) => ({ ...p, customStartDate: ms }))}
                />
                <DateField
                  label="End Date"
                  valueMs={draft.customEndDate ?? defaultEndMs}
                  onChangeMs={(ms) => setDraft((p) => ({ ...p, customEndDate: ms }))}
                />
              </View>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              onPress={() => {
                onReset();
                onClose();
              }}
              style={styles.resetBtn}>
              <Text style={styles.resetText}>Reset All</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                onApply(draft);
                onClose();
              }}
              style={styles.applyBtn}>
              <Text style={styles.applyText}>Apply Filters</Text>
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
    backgroundColor: Palette.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Palette.ivoryBg,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    maxHeight: '85%',
    paddingTop: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.ivoryBorder,
  },
  title: {
    ...Typography.title,
    color: Palette.maroon,
  },
  scroll: {
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
  },
  sectionLabel: {
    ...Typography.label,
    marginTop: Spacing.sm,
    marginBottom: 4,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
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
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textPrimary,
  },
  chipTextActive: {
    color: Palette.white,
  },
  customDateBox: {
    marginTop: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  footer: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.ivoryBorder,
  },
  resetBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.maroon,
    alignItems: 'center',
    backgroundColor: Palette.white,
  },
  resetText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.maroon,
  },
  applyBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: Radii.md,
    backgroundColor: Palette.maroon,
    alignItems: 'center',
  },
  applyText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.white,
  },
});
