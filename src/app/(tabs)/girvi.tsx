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

import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import { GirviEntry, GirviMetal } from '@/types/khata';
import { showAlert } from '@/utils/dialogs';
import {
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  getAllCustomerRelations,
  getAllPhones,
  getCommitmentStatus,
} from '@/utils/format';
import { calculateGirviInterest, getGirviLineItems } from '@/utils/girvi';

type StatusTab = 'ACTIVE' | 'RELEASED' | 'ALL' | 'COPY_PENDING';

export default function GirviScreen() {
  const router = useRouter();
  const {
    girviEntries,
    girviSummary,
    toggleGirviHardCopy,
    sendGirviWhatsAppReminder,
    sendGirviSmsReminder,
  } = useShopData();

  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<StatusTab>('ACTIVE');
  const [metalFilter, setMetalFilter] = useState<'ALL' | GirviMetal>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [anchorNowMs] = useState(() => Date.now());

  const availableYears = useMemo(() => {
    const set = new Set<number>([new Date(anchorNowMs).getFullYear()]);
    for (const g of girviEntries) {
      if (g.girviDate) set.add(new Date(g.girviDate).getFullYear());
      if (g.releaseDate) set.add(new Date(g.releaseDate).getFullYear());
    }
    return Array.from(set)
      .filter((y) => Number.isFinite(y) && y >= 2000 && y <= 2100)
      .sort((a, b) => b - a)
      .map(String);
  }, [girviEntries, anchorNowMs]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return girviEntries.filter((g) => {
      if (statusTab === 'ACTIVE' && g.status !== 'ACTIVE') return false;
      if (statusTab === 'RELEASED' && g.status !== 'RELEASED') return false;
      if (statusTab === 'COPY_PENDING' && g.hardCopyAdded) return false;
      if (metalFilter !== 'ALL' && g.metal !== metalFilter) return false;
      if (yearFilter !== 'ALL') {
        const targetYear = Number(yearFilter);
        const matchGirvi =
          g.girviDate && new Date(g.girviDate).getFullYear() === targetYear;
        const matchRelease =
          g.releaseDate && new Date(g.releaseDate).getFullYear() === targetYear;
        if (!matchGirvi && !matchRelease) return false;
      }
      if (q) {
        const hay = `${g.customerName} ${g.fatherName} ${getAllCustomerRelations(g).map((r) => r.name).join(' ')} ${g.village} ${g.paraMohalla || ''} ${g.landmark || ''} ${getAllPhones(g).join(' ')} ${g.aadhaarNo || ''} ${g.packetNo || ''} ${g.itemName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [girviEntries, search, statusTab, metalFilter, yearFilter]);

  const handleToggleCopy = async (entry: GirviEntry) => {
    try {
      await toggleGirviHardCopy(entry.id, !entry.hardCopyAdded);
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Update failed');
    }
  };

  const renderCard = ({ item }: { item: GirviEntry }) => {
    const isReleased = item.status === 'RELEASED';
    const calc = calculateGirviInterest(
      item.principalAmount,
      item.interestRateMonthly,
      item.girviDate,
      isReleased && item.releaseDate ? item.releaseDate : anchorNowMs
    );
    const interestDisplay = isReleased
      ? item.releaseInterestAmount ?? calc.interestAmount
      : calc.interestAmount;
    const totalDisplay = isReleased
      ? item.releaseTotalPaid ?? calc.totalPayable
      : calc.totalPayable;
    const commitment = isReleased
      ? null
      : getCommitmentStatus(item.commitmentDate, item.principalAmount);
    const hasPhone = getAllPhones(item).some((p) => p.length === 10);

    return (
      <Pressable
        onPress={() => router.push({ pathname: '/girvi/[id]', params: { id: item.id } })}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.93 }]}>
        <View style={styles.cardTop}>
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {item.customerName}
              </Text>
              {item.packetNo ? (
                <View style={styles.packetBadge}>
                  <Text style={styles.packetText}>{item.packetNo}</Text>
                </View>
              ) : null}
            </View>
            {item.fatherName ? (
              <Text style={styles.subText} numberOfLines={1}>
                {formatCustomerRelation(item)}
              </Text>
            ) : null}

            <View style={styles.badgeWrap}>
              {item.village ? (
                <View style={styles.villageBadge}>
                  <Ionicons name="location-outline" size={11} color={Palette.maroon} />
                  <Text style={styles.villageText}>
                    {item.village}
                    {item.paraMohalla ? ` • ${item.paraMohalla}` : ''}
                  </Text>
                </View>
              ) : null}
              <View style={styles.metalBadge}>
                <Text style={styles.metalText}>
                  {item.metal}
                  {item.purity ? ` ${item.purity}` : ''}
                  {item.weightGrams ? ` • ${item.weightGrams}g` : ''}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  isReleased ? styles.releasedBadge : styles.activeBadge,
                ]}>
                <Text
                  style={[
                    styles.statusText,
                    { color: isReleased ? Palette.jamaGreen : Palette.warning },
                  ]}>
                  {isReleased ? 'RELEASED' : `${item.interestRateMonthly}% / mo`}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.amountCol}>
            <Text style={styles.payableLabel}>
              {isReleased ? 'PAID FULL' : 'CHHUDWANA'}
            </Text>
            <Text
              style={[
                styles.payableVal,
                isReleased ? styles.greenText : styles.redText,
              ]}>
              {formatINR(totalDisplay)}
            </Text>
          </View>
        </View>

        <View style={styles.itemStrip}>
          <Ionicons name="sparkles-outline" size={14} color={Palette.maroon} />
          <Text style={styles.itemTitle} numberOfLines={1}>
            {getGirviLineItems(item).length > 1
              ? `${getGirviLineItems(item).length} Items: ${item.itemName}`
              : item.itemName}
          </Text>
          <Text style={styles.durationText}>
            {calc.durationLabel}
            {calc.chargedMonths > 0 ? ` (${calc.chargedMonths}m)` : ''}
          </Text>
        </View>

        <View style={styles.moneyGrid}>
          <View style={styles.moneyBox}>
            <Text style={styles.moneyLabel}>Mool (Principal)</Text>
            <Text style={styles.moneyVal}>{formatINR(item.principalAmount)}</Text>
          </View>
          <View style={styles.moneyBox}>
            <Text style={styles.moneyLabel}>
              {isReleased ? 'Byaj Paid' : 'Live Byaj'}
            </Text>
            <Text style={[styles.moneyVal, { color: Palette.goldDark }]}>
              +{formatINR(interestDisplay)}
            </Text>
          </View>
          <View style={[styles.moneyBox, { alignItems: 'flex-end' }]}>
            <Text style={styles.moneyLabel}>
              {isReleased ? 'Release Date' : 'Girvi Date'}
            </Text>
            <Text style={styles.moneyDate}>
              {formatDateDDMMMYYYY(
                isReleased && item.releaseDate ? item.releaseDate : item.girviDate
              )}
            </Text>
          </View>
        </View>

        <View style={styles.footerRow}>
          <View style={styles.footerLeft}>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                void handleToggleCopy(item);
              }}
              style={[
                styles.copyPill,
                item.hardCopyAdded ? styles.copyDone : styles.copyPending,
              ]}>
              <Ionicons
                name={item.hardCopyAdded ? 'checkmark-circle' : 'book-outline'}
                size={12}
                color={item.hardCopyAdded ? Palette.jamaGreen : Palette.warning}
              />
              <Text
                style={[
                  styles.copyText,
                  { color: item.hardCopyAdded ? Palette.jamaGreen : Palette.warning },
                ]}>
                {item.hardCopyAdded ? 'Copy ✓' : 'Copy Pending'}
              </Text>
            </Pressable>

            {commitment && (
              <View
                style={[
                  styles.copyPill,
                  commitment.kind === 'OVERDUE'
                    ? styles.commitOverdue
                    : styles.copyPending,
                ]}>
                <Text
                  style={[
                    styles.copyText,
                    {
                      color:
                        commitment.kind === 'OVERDUE'
                          ? Palette.baakiRed
                          : Palette.warning,
                    },
                  ]}>
                  {commitment.label}
                </Text>
              </View>
            )}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                void sendGirviSmsReminder(item, {
                  onMissingPhone: () =>
                    router.push({ pathname: '/girvi/new', params: { editId: item.id } }),
                });
              }}
              style={[styles.smsBtn, !hasPhone && styles.waBtnMuted]}>
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={13}
                color={hasPhone ? Palette.maroon : Palette.textMuted}
              />
              <Text style={[styles.smsText, !hasPhone && { color: Palette.textSecondary }]}>
                SMS
              </Text>
            </Pressable>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                void sendGirviWhatsAppReminder(item, {
                  onMissingPhone: () =>
                    router.push({ pathname: '/girvi/new', params: { editId: item.id } }),
                });
              }}
              style={[styles.waBtn, !hasPhone && styles.waBtnMuted]}>
              <Ionicons
                name="logo-whatsapp"
                size={14}
                color={hasPhone ? '#128C7E' : Palette.textMuted}
              />
              <Text style={[styles.waText, !hasPhone && { color: Palette.textSecondary }]}>
                {hasPhone ? 'Slip' : 'Add Ph'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.root}>
      {/* Top Separate Girvi KPI Strip */}
      <View style={styles.topPanel}>
        <View style={styles.kpiRow}>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>Active Mool ({girviSummary.activeCount})</Text>
            <Text style={styles.kpiVal}>{formatINR(girviSummary.totalActivePrincipal)}</Text>
          </View>
          <View style={styles.kpiDivider} />
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>Live Byaj (Simple)</Text>
            <Text style={[styles.kpiVal, { color: Palette.goldDark }]}>
              +{formatINR(girviSummary.totalActiveInterest)}
            </Text>
          </View>
          <View style={styles.kpiDivider} />
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>Total Value</Text>
            <Text style={[styles.kpiVal, styles.redText]}>
              {formatINR(girviSummary.totalActivePayable)}
            </Text>
          </View>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={Palette.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, packet no, saman, gaon..."
            placeholderTextColor={Palette.textMuted}
            style={styles.searchInput}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={Palette.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}>
          {(
            [
              { key: 'ACTIVE', label: `Active (${girviSummary.activeCount})` },
              { key: 'RELEASED', label: `Released (${girviSummary.releasedCount})` },
              {
                key: 'COPY_PENDING',
                label: `Copy Pending (${girviSummary.pendingHardCopyCount})`,
              },
              { key: 'ALL', label: 'All' },
            ] as { key: StatusTab; label: string }[]
          ).map((tab) => {
            const active = statusTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setStatusTab(tab.key)}
                style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}

          {(['ALL', 'Gold', 'Silver'] as const).map((m) => {
            const active = metalFilter === m && m !== 'ALL';
            return m === 'ALL' ? null : (
              <Pressable
                key={m}
                onPress={() => setMetalFilter((prev) => (prev === m ? 'ALL' : m))}
                style={[styles.chip, active && styles.goldChipActive]}>
                <Text style={[styles.chipText, active && styles.goldChipTextActive]}>
                  {m}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {availableYears.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsScroll}>
            <Pressable
              onPress={() => setYearFilter('ALL')}
              style={[styles.yearChip, yearFilter === 'ALL' && styles.yearChipActive]}>
              <Text
                style={[
                  styles.yearChipText,
                  yearFilter === 'ALL' && styles.yearChipTextActive,
                ]}>
                All Years
              </Text>
            </Pressable>
            {availableYears.map((yr) => {
              const active = yearFilter === yr;
              return (
                <Pressable
                  key={yr}
                  onPress={() => setYearFilter((prev) => (prev === yr ? 'ALL' : yr))}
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
      </View>

      <FlatList
        data={filteredEntries}
        keyExtractor={(item) => item.id}
        renderItem={renderCard}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="shield-checkmark-outline" size={42} color={Palette.gold} />
            <Text style={styles.emptyTitle}>Koi Girvi Entry Nahi</Text>
            <Text style={styles.emptySub}>
              Neeche `+ Naya Girvi` dabakar Gold/Silver girvi entry darj karein.
            </Text>
          </View>
        }
      />

      <Pressable
        onPress={() => router.push('/girvi/new')}
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.9 }]}>
        <Ionicons name="add-circle" size={20} color={Palette.goldLight} />
        <Text style={styles.fabText}>+ Naya Girvi</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.ivoryBg,
  },
  topPanel: {
    backgroundColor: Palette.white,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.ivoryBorder,
    gap: Spacing.sm,
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.ivoryBg,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
  },
  kpiBox: {
    flex: 1,
    alignItems: 'center',
  },
  kpiDivider: {
    width: 1,
    height: 28,
    backgroundColor: Palette.ivoryBorder,
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  kpiVal: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.maroon,
    marginTop: 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.ivoryBg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 9,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Palette.textPrimary,
  },
  chipsScroll: {
    gap: 8,
    paddingVertical: 2,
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
  chipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  chipTextActive: {
    color: Palette.white,
  },
  goldChipActive: {
    backgroundColor: Palette.gold,
    borderColor: Palette.goldDark,
  },
  goldChipTextActive: {
    color: Palette.maroonDark,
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
  listContent: {
    padding: Spacing.lg,
    paddingBottom: 92,
  },
  card: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    ...Shadows.card,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    fontSize: 15.5,
    fontWeight: '800',
    color: Palette.textPrimary,
    flexShrink: 1,
  },
  packetBadge: {
    backgroundColor: Palette.maroonTint,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  packetText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.maroon,
  },
  subText: {
    ...Typography.caption,
    marginTop: 2,
  },
  badgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 6,
  },
  villageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: Palette.maroonTint,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  villageText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.maroon,
  },
  metalBadge: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  metalText: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  statusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  activeBadge: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  releasedBadge: {
    backgroundColor: Palette.jamaGreenTint,
    borderColor: '#B8E0C9',
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  amountCol: {
    alignItems: 'flex-end',
  },
  payableLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: Palette.textMuted,
    letterSpacing: 0.4,
  },
  payableVal: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  itemStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.ivoryBg,
    borderRadius: Radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: Spacing.sm,
  },
  itemTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  durationText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.maroon,
  },
  moneyGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
  },
  moneyBox: {
    flex: 1,
  },
  moneyLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: Palette.textMuted,
  },
  moneyVal: {
    fontSize: 13.5,
    fontWeight: '800',
    color: Palette.textPrimary,
    marginTop: 1,
  },
  moneyDate: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginTop: 2,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
    gap: Spacing.sm,
  },
  footerLeft: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  copyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderRadius: Radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  copyPending: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  copyDone: {
    backgroundColor: Palette.jamaGreenTint,
    borderColor: '#B8E0C9',
  },
  commitOverdue: {
    backgroundColor: Palette.baakiRedTint,
    borderColor: '#F5C2C2',
  },
  copyText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  waBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E8F7F0',
    borderWidth: 1,
    borderColor: '#BDE5CE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  waBtnMuted: {
    backgroundColor: Palette.ivorySurface,
    borderColor: Palette.ivoryBorder,
  },
  waText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#128C7E',
  },
  smsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.maroonTint,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  smsText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.maroon,
  },
  redText: {
    color: Palette.baakiRed,
  },
  greenText: {
    color: Palette.jamaGreen,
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
