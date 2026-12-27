import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { CustomerCard } from '@/components/CustomerCard';
import { FilterModal } from '@/components/FilterModal';
import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import { formatINR } from '@/utils/format';

export default function KhataScreen() {
  const router = useRouter();
  const {
    filteredCustomers,
    availableVillages,
    availableYears,
    khataFilter,
    setKhataFilter,
    resetKhataFilter,
    sendWhatsAppReminder,
    sendSmsReminder,
  } = useShopData();

  const [filterModalVisible, setFilterModalVisible] = useState(false);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (khataFilter.village !== 'ALL') count += 1;
    if (khataFilter.status !== 'ALL') count += 1;
    if (khataFilter.category !== 'ALL') count += 1;
    if (khataFilter.metal !== 'ALL') count += 1;
    if (khataFilter.year !== 'ALL') count += 1;
    if (khataFilter.dateRange !== 'ALL_TIME') count += 1;
    if (khataFilter.sortBy !== 'HIGHEST_BAAKI') count += 1;
    return count;
  }, [khataFilter]);

  const filteredBaakiTotal = useMemo(
    () => filteredCustomers.reduce((sum, c) => sum + Math.max(0, c.balanceDue), 0),
    [filteredCustomers]
  );

  return (
    <View style={styles.root}>
      {/* Search + Filter Trigger */}
      <View style={styles.searchSection}>
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color={Palette.textSecondary} />
            <TextInput
              value={khataFilter.search}
              onChangeText={(txt) => setKhataFilter((p) => ({ ...p, search: txt }))}
              placeholder="Search name, S/O, gaon, para, bill no..."
              placeholderTextColor={Palette.textMuted}
              style={styles.searchInput}
              returnKeyType="search"
            />
            {khataFilter.search ? (
              <Pressable
                onPress={() => setKhataFilter((p) => ({ ...p, search: '' }))}
                hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={Palette.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={() => setFilterModalVisible(true)}
            style={[
              styles.filterBtn,
              activeFilterCount > 0 && styles.filterBtnActive,
            ]}>
            <Ionicons
              name="options-outline"
              size={20}
              color={activeFilterCount > 0 ? Palette.white : Palette.maroon}
            />
            {activeFilterCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{activeFilterCount}</Text>
              </View>
            )}
          </Pressable>
        </View>

        {/* Quick Village Chip Bar */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}>
          <Pressable
            onPress={() => setKhataFilter((p) => ({ ...p, village: 'ALL' }))}
            style={[styles.chip, khataFilter.village === 'ALL' && styles.chipActive]}>
            <Text
              style={[
                styles.chipText,
                khataFilter.village === 'ALL' && styles.chipTextActive,
              ]}>
              All Villages
            </Text>
          </Pressable>
          {availableVillages.map((village) => {
            const active = khataFilter.village === village;
            return (
              <Pressable
                key={village}
                onPress={() =>
                  setKhataFilter((p) => ({
                    ...p,
                    village: active ? 'ALL' : village,
                  }))
                }
                style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {village}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Quick Year Filter Bar */}
        {availableYears.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.yearChipsScroll}>
            <Pressable
              onPress={() => setKhataFilter((p) => ({ ...p, year: 'ALL' }))}
              style={[styles.yearChip, khataFilter.year === 'ALL' && styles.yearChipActive]}>
              <Text
                style={[
                  styles.yearChipText,
                  khataFilter.year === 'ALL' && styles.yearChipTextActive,
                ]}>
                All Years
              </Text>
            </Pressable>
            {availableYears.map((yr) => {
              const active = khataFilter.year === yr;
              return (
                <Pressable
                  key={yr}
                  onPress={() =>
                    setKhataFilter((p) => ({
                      ...p,
                      year: active ? 'ALL' : yr,
                    }))
                  }
                  style={[styles.yearChip, active && styles.yearChipActive]}>
                  <Text
                    style={[
                      styles.yearChipText,
                      active && styles.yearChipTextActive,
                    ]}>
                    {yr}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {/* Filtered Summary Strip */}
        <View style={styles.summaryStrip}>
          <Text style={styles.summaryText}>
            {filteredCustomers.length} grahak • Baaki:{' '}
            <Text style={styles.summaryAmount}>{formatINR(filteredBaakiTotal)}</Text>
          </Text>
          {(activeFilterCount > 0 || khataFilter.search.trim().length > 0) && (
            <Pressable onPress={resetKhataFilter}>
              <Text style={styles.clearLink}>Clear Filters</Text>
            </Pressable>
          )}
        </View>
      </View>

      <FlatList
        data={filteredCustomers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <CustomerCard
            customer={item}
            onPress={() => router.push({ pathname: '/customer/[id]', params: { id: item.id } })}
            onWhatsAppPress={() =>
              void sendWhatsAppReminder(item, {
                onMissingPhone: () =>
                  router.push({
                    pathname: '/customer/new',
                    params: { editId: item.id },
                  }),
              })
            }
            onSmsPress={() =>
              void sendSmsReminder(item, {
                onMissingPhone: () =>
                  router.push({
                    pathname: '/customer/new',
                    params: { editId: item.id },
                  }),
              })
            }
          />
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="book-outline" size={42} color={Palette.gold} />
            <Text style={styles.emptyTitle}>Koi Grahak Nahi Mila</Text>
            <Text style={styles.emptySub}>
              Search ya filter badlein, ya `+ New Customer` button se naya khata jodein.
            </Text>
          </View>
        }
      />

      {/* Floating Add Customer Button */}
      <Pressable
        onPress={() => router.push('/customer/new')}
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.9 }]}>
        <Ionicons name="person-add" size={20} color={Palette.goldLight} />
        <Text style={styles.fabText}>+ New Customer</Text>
      </Pressable>

      <FilterModal
        key={filterModalVisible ? 'filter-open' : 'filter-closed'}
        visible={filterModalVisible}
        filter={khataFilter}
        villages={availableVillages}
        years={availableYears}
        onClose={() => setFilterModalVisible(false)}
        onApply={setKhataFilter}
        onReset={resetKhataFilter}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.ivoryBg,
  },
  searchSection: {
    backgroundColor: Palette.white,
    paddingTop: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.ivoryBorder,
  },
  searchRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'center',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Palette.textPrimary,
  },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: Palette.maroonTint,
    borderWidth: 1,
    borderColor: '#E3C3C9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtnActive: {
    backgroundColor: Palette.maroon,
    borderColor: Palette.maroon,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Palette.gold,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.maroonDark,
  },
  chipsScroll: {
    gap: 8,
    paddingVertical: Spacing.sm,
  },
  chip: {
    paddingHorizontal: 12,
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
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  chipTextActive: {
    color: Palette.white,
  },
  yearChipsScroll: {
    gap: 6,
    paddingBottom: Spacing.xs,
  },
  yearChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
  },
  yearChipActive: {
    backgroundColor: Palette.gold,
    borderColor: Palette.goldDark,
  },
  yearChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  yearChipTextActive: {
    color: Palette.maroonDark,
  },
  summaryStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 2,
  },
  summaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  summaryAmount: {
    color: Palette.baakiRed,
    fontWeight: '800',
  },
  clearLink: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.maroon,
  },
  listContent: {
    padding: Spacing.lg,
    paddingBottom: 92,
  },
  emptyBox: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.lg,
  },
  emptyTitle: {
    ...Typography.subtitle,
  },
  emptySub: {
    ...Typography.caption,
    textAlign: 'center',
  },
  fab: {
    position: 'absolute',
    right: Spacing.lg,
    bottom: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.maroon,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 14,
    ...Shadows.floating,
  },
  fabText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.white,
  },
});
