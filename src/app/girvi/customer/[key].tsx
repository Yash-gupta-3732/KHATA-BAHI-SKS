import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import { generateAndShareGirviPortfolioPdf } from '@/services/exportService';
import { GirviEntry } from '@/types/khata';
import { showAlert } from '@/utils/dialogs';
import {
  formatAadhaarGrouped,
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  getAllPhones,
  getCommitmentStatus,
  isValidIndianPhone,
  maskAadhaar,
} from '@/utils/format';
import {
  calculateGirviInterest,
  getGirviLineItems,
  groupGirviIntoPortfolios,
} from '@/utils/girvi';

type PortfolioTab = 'ACTIVE' | 'RELEASED' | 'ALL';

export default function GirviCustomerPortfolioScreen() {
  const router = useRouter();
  const { key } = useLocalSearchParams<{ key: string }>();
  const decodedKey = key ? decodeURIComponent(key) : '';

  const {
    girviEntries,
    shopProfile,
    toggleGirviHardCopy,
    sendGirviWhatsAppReminder,
    sendGirviSmsReminder,
  } = useShopData();

  const [anchorNowMs] = useState(() => Date.now());
  const [tab, setTab] = useState<PortfolioTab>('ACTIVE');
  const [showAadhaar, setShowAadhaar] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  const portfolio = useMemo(() => {
    const all = groupGirviIntoPortfolios(girviEntries, anchorNowMs);
    return all.find((p) => p.groupKey === decodedKey) ?? null;
  }, [girviEntries, decodedKey, anchorNowMs]);

  if (!portfolio) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Girvi Portfolio' }} />
        <Ionicons name="shield-outline" size={40} color={Palette.textMuted} />
        <Text style={styles.emptyTitle}>Portfolio nahi mila</Text>
        <Text style={styles.emptySub}>Is grahak ki sabhi girvi entries delete ho chuki hain.</Text>
      </View>
    );
  }

  const visibleEntries: GirviEntry[] =
    tab === 'ACTIVE'
      ? portfolio.activeEntries
      : tab === 'RELEASED'
      ? portfolio.releasedEntries
      : portfolio.entries;

  const allPhones = getAllPhones({
    phone: portfolio.phone,
    alternatePhones: portfolio.alternatePhones,
  });

  const handleCall = (specificPhone?: string) => {
    const target = specificPhone || allPhones.find((p) => isValidIndianPhone(p)) || '';
    if (!isValidIndianPhone(target)) {
      showAlert('Phone Missing', 'Is grahak ka phone number add karein.');
      return;
    }
    void Linking.openURL(`tel:+91${target}`);
  };

  const handleAddGirviForCustomer = () => {
    router.push({
      pathname: '/girvi/new',
      params: { groupKey: portfolio.groupKey },
    });
  };

  const handleCombinedPdf = async () => {
    setGeneratingPdf(true);
    try {
      await generateAndShareGirviPortfolioPdf(portfolio, shopProfile, anchorNowMs);
    } catch (err) {
      showAlert('PDF Error', err instanceof Error ? err.message : 'Combined slip failed');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleToggleCopy = async (entry: GirviEntry) => {
    try {
      await toggleGirviHardCopy(entry.id, !entry.hardCopyAdded);
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Update failed');
    }
  };

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: portfolio.customerName }} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Customer Header Card */}
        <View style={styles.card}>
          <View style={styles.topRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.customerName}>{portfolio.customerName}</Text>
              {portfolio.fatherName ? (
                <Text style={styles.subText}>{formatCustomerRelation(portfolio)}</Text>
              ) : null}
              <Text style={styles.subText}>
                {portfolio.village || '-'}
                {portfolio.paraMohalla ? ` • ${portfolio.paraMohalla}` : ''}
              </Text>
              {portfolio.landmark ? (
                <Text style={styles.subText}>Ghar ke paas: {portfolio.landmark}</Text>
              ) : null}

              {allPhones.length > 0 && (
                <View style={styles.phonesWrap}>
                  {allPhones.map((p, idx) => (
                    <Pressable
                      key={p}
                      onPress={() => handleCall(p)}
                      style={styles.phoneChip}
                      hitSlop={4}>
                      <Ionicons name="call-outline" size={11} color={Palette.maroon} />
                      <Text style={styles.phoneChipText}>
                        +91 {p}
                        {idx === 0 && allPhones.length > 1 ? ' (Main)' : ''}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}

              {portfolio.aadhaarNo ? (
                <Pressable
                  onPress={() => setShowAadhaar((v) => !v)}
                  style={styles.aadhaarRow}
                  hitSlop={6}>
                  <Ionicons name="card-outline" size={13} color={Palette.maroon} />
                  <Text style={styles.aadhaarText}>
                    Aadhaar:{' '}
                    {showAadhaar
                      ? formatAadhaarGrouped(portfolio.aadhaarNo)
                      : maskAadhaar(portfolio.aadhaarNo)}
                  </Text>
                  <Ionicons
                    name={showAadhaar ? 'eye-off-outline' : 'eye-outline'}
                    size={13}
                    color={Palette.textSecondary}
                  />
                </Pressable>
              ) : null}
            </View>

            <Pressable onPress={() => handleCall()} style={styles.iconCircle}>
              <Ionicons name="call" size={18} color={Palette.maroon} />
            </Pressable>
          </View>

          <View style={styles.kpiRow}>
            <View style={styles.kpiBox}>
              <Text style={styles.kpiLabel}>Active Mool ({portfolio.activeEntries.length})</Text>
              <Text style={styles.kpiVal}>{formatINR(portfolio.totalActivePrincipal)}</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiBox}>
              <Text style={styles.kpiLabel}>Live Byaj</Text>
              <Text style={[styles.kpiVal, { color: Palette.goldDark }]}>
                +{formatINR(portfolio.totalActiveInterest)}
              </Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiBox}>
              <Text style={styles.kpiLabel}>Total Chhudwana</Text>
              <Text
                style={[
                  styles.kpiVal,
                  portfolio.totalActivePayable > 0 ? styles.redText : styles.greenText,
                ]}>
                {formatINR(portfolio.totalActivePayable)}
              </Text>
            </View>
          </View>
        </View>

        {/* Actions: + Naya Girvi & Combined Slip PDF */}
        <View style={styles.actionRow}>
          <Pressable
            onPress={handleAddGirviForCustomer}
            style={[styles.actionBtn, styles.addBtn]}>
            <Ionicons name="add-circle-outline" size={18} color={Palette.goldLight} />
            <Text style={styles.addBtnText}>+ Naya Girvi</Text>
          </Pressable>

          <Pressable
            onPress={() => void handleCombinedPdf()}
            disabled={generatingPdf}
            style={[styles.actionBtn, styles.pdfBtn]}>
            {generatingPdf ? (
              <ActivityIndicator size="small" color={Palette.maroon} />
            ) : (
              <>
                <Ionicons name="document-text-outline" size={17} color={Palette.maroon} />
                <Text style={styles.pdfBtnText}>Combined Slip</Text>
              </>
            )}
          </Pressable>
        </View>

        {/* Status Tabs */}
        <View style={styles.tabRow}>
          {(
            [
              { key: 'ACTIVE', label: `Active (${portfolio.activeEntries.length})` },
              { key: 'RELEASED', label: `Released (${portfolio.releasedEntries.length})` },
              { key: 'ALL', label: `All (${portfolio.entries.length})` },
            ] as { key: PortfolioTab; label: string }[]
          ).map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                style={[styles.tabChip, active && styles.tabChipActive]}>
                <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Entry List */}
        {visibleEntries.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="sparkles-outline" size={28} color={Palette.gold} />
            <Text style={styles.emptyTitle}>
              {tab === 'ACTIVE'
                ? 'Koi Active Girvi nahi hai'
                : tab === 'RELEASED'
                ? 'Koi Released Girvi nahi hai'
                : 'Koi Girvi entry nahi hai'}
            </Text>
          </View>
        ) : (
          visibleEntries.map((item) => {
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
            const items = getGirviLineItems(item);

            return (
              <Pressable
                key={item.id}
                onPress={() => router.push({ pathname: '/girvi/[id]', params: { id: item.id } })}
                style={({ pressed }) => [styles.entryCard, pressed && { opacity: 0.93 }]}>
                <View style={styles.entryTop}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.badgeWrap}>
                      {item.packetNo ? (
                        <View style={styles.packetBadge}>
                          <Text style={styles.packetText}>{item.packetNo}</Text>
                        </View>
                      ) : null}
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
                      {calc.isCompounded && (
                        <View style={styles.compoundBadge}>
                          <Text style={styles.compoundBadgeText}>Compound</Text>
                        </View>
                      )}
                    </View>

                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {items.length > 1
                        ? `${items.length} Items: ${item.itemName}`
                        : item.itemName}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {item.metal}
                      {item.purity &&
                      item.purity.trim().toLowerCase() !== item.metal.trim().toLowerCase()
                        ? ` ${item.purity}`
                        : ''}
                      {item.weightGrams ? ` • ${item.weightGrams}g` : ''} •{' '}
                      {formatDateDDMMMYYYY(item.girviDate)}
                    </Text>
                  </View>

                  <View style={{ alignItems: 'flex-end' }}>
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

                <View style={styles.moneyGrid}>
                  <View style={styles.moneyBox}>
                    <Text style={styles.moneyLabel}>Mool</Text>
                    <Text style={styles.moneyVal}>{formatINR(item.principalAmount)}</Text>
                  </View>
                  <View style={styles.moneyBox}>
                    <Text style={styles.moneyLabel}>
                      {isReleased ? 'Byaj Paid' : `Byaj (${calc.chargedMonths}m)`}
                    </Text>
                    <Text style={[styles.moneyVal, { color: Palette.goldDark }]}>
                      +{formatINR(interestDisplay)}
                    </Text>
                  </View>
                  <View style={[styles.moneyBox, { alignItems: 'flex-end' }]}>
                    <Text style={styles.moneyLabel}>Samay</Text>
                    <Text style={styles.moneyDate}>{calc.durationLabel}</Text>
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

                  <View style={styles.footerActions}>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        void sendGirviSmsReminder(item, {
                          onMissingPhone: () =>
                            router.push({ pathname: '/girvi/new', params: { editId: item.id } }),
                        });
                      }}
                      hitSlop={6}
                      accessibilityLabel="Send SMS"
                      style={[
                        styles.iconActionBtn,
                        styles.smsIconBtn,
                        !hasPhone && styles.waBtnMuted,
                      ]}>
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={15}
                        color={hasPhone ? Palette.maroon : Palette.textMuted}
                      />
                    </Pressable>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        void sendGirviWhatsAppReminder(item, {
                          onMissingPhone: () =>
                            router.push({ pathname: '/girvi/new', params: { editId: item.id } }),
                        });
                      }}
                      hitSlop={6}
                      accessibilityLabel="Send WhatsApp"
                      style={[
                        styles.iconActionBtn,
                        styles.waIconBtn,
                        !hasPhone && styles.waBtnMuted,
                      ]}>
                      <Ionicons
                        name="logo-whatsapp"
                        size={16}
                        color={hasPhone ? '#128C7E' : Palette.textMuted}
                      />
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.ivoryBg,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: 6,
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  customerName: {
    fontSize: 20,
    fontWeight: '800',
    color: Palette.maroon,
  },
  subText: {
    fontSize: 12.5,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  phonesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 6,
  },
  phoneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Palette.ivorySurface,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  phoneChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  aadhaarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  aadhaarText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.ivorySurface,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    alignItems: 'center',
    justifyContent: 'center',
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
    marginTop: Spacing.md,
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
    textAlign: 'center',
  },
  kpiVal: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.maroon,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: Radii.md,
    ...Shadows.card,
  },
  addBtn: {
    backgroundColor: Palette.maroon,
  },
  addBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: Palette.white,
  },
  pdfBtn: {
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.maroon,
  },
  pdfBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: Palette.maroon,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  tabChipActive: {
    backgroundColor: Palette.maroon,
    borderColor: Palette.maroon,
  },
  tabChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  tabChipTextActive: {
    color: Palette.white,
  },
  entryCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.md,
    ...Shadows.card,
  },
  entryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  badgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginBottom: 4,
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
  compoundBadge: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.gold,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  compoundBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.goldDark,
  },
  itemTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  itemMeta: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  payableLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: Palette.textMuted,
    letterSpacing: 0.4,
  },
  payableVal: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 2,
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
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  waIconBtn: {
    backgroundColor: '#E8F7F0',
    borderColor: '#BDE5CE',
  },
  smsIconBtn: {
    backgroundColor: Palette.maroonTint,
    borderColor: Palette.ivoryBorder,
  },
  waBtnMuted: {
    backgroundColor: Palette.ivorySurface,
    borderColor: Palette.ivoryBorder,
  },
  emptyCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    ...Typography.subtitle,
  },
  emptySub: {
    ...Typography.caption,
    textAlign: 'center',
  },
  redText: {
    color: Palette.baakiRed,
  },
  greenText: {
    color: Palette.jamaGreen,
  },
});
