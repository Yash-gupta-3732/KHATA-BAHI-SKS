import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { DEFAULT_KHATA_FILTER, useShopData } from '@/context/ShopDataContext';
import { PendingHardCopyEntry } from '@/types/khata';
import { CUSTOMER_CATEGORY_META } from '@/utils/category';
import { showAlert } from '@/utils/dialogs';
import { formatDateDDMMMYYYY, formatINR } from '@/utils/format';

export default function DashboardScreen() {
  const router = useRouter();
  const { isDemoMode, isPinEnabled, lockAppNow } = useAuth();
  const {
    customers,
    shopProfile,
    isLoadingData,
    syncError,
    totalMarketBaaki,
    totalJamaCollected,
    activeUdhaarCount,
    categorySummaries,
    girviSummary,
    commitmentReminders,
    totalPendingHardCopyCount,
    hasUnsyncedHardCopyDocs,
    villageSummaries,
    setKhataFilter,
    getPendingHardCopyList,
    toggleSaleHardCopy,
    togglePaymentHardCopy,
    sendWhatsAppReminder,
    sendSmsReminder,
  } = useShopData();

  const [hardCopyModalVisible, setHardCopyModalVisible] = useState(false);
  const [loadingHardCopy, setLoadingHardCopy] = useState(false);
  const [pendingEntries, setPendingEntries] = useState<PendingHardCopyEntry[]>([]);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const handleOpenHardCopyModal = async () => {
    setHardCopyModalVisible(true);
    setLoadingHardCopy(true);
    try {
      const list = await getPendingHardCopyList();
      setPendingEntries(list);
    } catch (err) {
      showAlert('Load Error', err instanceof Error ? err.message : 'Failed to load list');
    } finally {
      setLoadingHardCopy(false);
    }
  };

  const handleMarkHardCopyDone = async (entry: PendingHardCopyEntry) => {
    setMarkingId(`${entry.kind}-${entry.id}`);
    try {
      if (entry.kind === 'BILL') {
        await toggleSaleHardCopy(entry.customerId, entry.id, true);
      } else {
        await togglePaymentHardCopy(entry.customerId, entry.id, true);
      }
      setPendingEntries((prev) =>
        prev.filter((item) => !(item.kind === entry.kind && item.id === entry.id))
      );
    } catch (err) {
      showAlert('Update Error', err instanceof Error ? err.message : 'Failed');
    } finally {
      setMarkingId(null);
    }
  };

  const handleVillagePress = (village: string) => {
    setKhataFilter({
      ...DEFAULT_KHATA_FILTER,
      village,
    });
    router.push('/(tabs)/khata');
  };

  return (
    <View style={styles.root}>
      {/* Royal Maroon Header */}
      <SafeAreaView edges={['top']} style={styles.headerSafe}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.brandRow}>
              <Ionicons name="diamond" size={18} color={Palette.gold} />
              <Text style={styles.brandLabel}>KHATA BAHI</Text>
              {isDemoMode && (
                <View style={styles.demoBadge}>
                  <Text style={styles.demoBadgeText}>DEMO</Text>
                </View>
              )}
            </View>
            <Text style={styles.shopTitle} numberOfLines={1}>
              {shopProfile.shopName}
            </Text>
          </View>

          {isPinEnabled && (
            <Pressable onPress={lockAppNow} style={styles.lockBtn} hitSlop={8}>
              <Ionicons name="lock-closed-outline" size={18} color={Palette.goldLight} />
            </Pressable>
          )}
        </View>
      </SafeAreaView>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {syncError ? (
          <View style={styles.errorBanner}>
            <Ionicons name="cloud-offline-outline" size={16} color={Palette.warning} />
            <Text style={styles.errorText} numberOfLines={2}>
              Offline / Sync note: {syncError}
            </Text>
          </View>
        ) : null}

        {/* Top KPI Summary Banner */}
        <View style={styles.kpiCard}>
          <View style={styles.kpiTopRow}>
            <View>
              <Text style={styles.kpiEyebrow}>TOTAL MARKET BAAKI (UDHAAR)</Text>
              <Text style={styles.heroBaaki}>{formatINR(totalMarketBaaki)}</Text>
            </View>
            <View style={styles.goldBadgeCircle}>
              <Ionicons name="wallet-outline" size={24} color={Palette.maroon} />
            </View>
          </View>

          <View style={styles.kpiDivider} />

          <View style={styles.kpiSubRow}>
            <Pressable
              onPress={() => {
                setKhataFilter({ ...DEFAULT_KHATA_FILTER });
                router.push('/(tabs)/khata');
              }}
              style={styles.kpiSubBox}>
              <Text style={styles.kpiSubLabel}>Total Jama Collected</Text>
              <Text style={[styles.kpiSubVal, styles.greenText]}>
                {formatINR(totalJamaCollected)}
              </Text>
            </Pressable>

            <View style={styles.kpiVertDivider} />

            <Pressable
              onPress={() => {
                setKhataFilter({ ...DEFAULT_KHATA_FILTER, status: 'BAAKI_PENDING' });
                router.push('/(tabs)/khata');
              }}
              style={styles.kpiSubBox}>
              <Text style={styles.kpiSubLabel}>Active Udhaar Customers</Text>
              <Text style={styles.kpiSubVal}>
                {activeUdhaarCount}{' '}
                <Text style={styles.kpiSubCountMuted}>/ {customers.length}</Text>
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Customer Category Summary (A / B / C / D) */}
        <View style={styles.catSection}>
          <Text style={styles.catSectionTitle}>Customer Categories (Normal Udhaar)</Text>
          <View style={styles.catGrid}>
            {categorySummaries.map((item) => {
              const meta = CUSTOMER_CATEGORY_META[item.category];
              return (
                <Pressable
                  key={item.category}
                  onPress={() => {
                    setKhataFilter({
                      ...DEFAULT_KHATA_FILTER,
                      category: item.category,
                    });
                    router.push('/(tabs)/khata');
                  }}
                  style={[
                    styles.catTile,
                    { backgroundColor: meta.bgColor, borderColor: meta.borderColor },
                  ]}>
                  <Text style={[styles.catTileCode, { color: meta.color }]}>
                    {meta.code}
                  </Text>
                  <Text style={styles.catTileLabel} numberOfLines={1}>
                    {meta.shortLabel}
                  </Text>
                  <Text style={[styles.catTileCount, { color: meta.color }]}>
                    {item.count}
                  </Text>
                  <Text style={styles.catTileBaaki} numberOfLines={1}>
                    {formatINR(item.totalBaaki)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Separate Girvi Khata Summary Card */}
        <Pressable
          onPress={() => router.push('/(tabs)/girvi')}
          style={({ pressed }) => [styles.girviCard, pressed && { opacity: 0.92 }]}>
          <View style={styles.girviLeft}>
            <View style={styles.girviIconWrap}>
              <Ionicons name="shield-checkmark" size={20} color={Palette.maroon} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.girviTitle}>
                Girvi Khata ({girviSummary.activeCount} Active)
              </Text>
              <Text style={styles.girviSub}>
                Mool: {formatINR(girviSummary.totalActivePrincipal)} • Live Byaj:{' '}
                +{formatINR(girviSummary.totalActiveInterest)}
              </Text>
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.girviTotal}>
              {formatINR(girviSummary.totalActivePayable)}
            </Text>
            <Text style={styles.girviLink}>Open ›</Text>
          </View>
        </Pressable>

        {/* Hard Copy Register Pending Card */}
        <Pressable
          onPress={() => void handleOpenHardCopyModal()}
          style={({ pressed }) => [
            styles.hardCopyCard,
            totalPendingHardCopyCount > 0
              ? styles.hardCopyCardPending
              : styles.hardCopyCardClear,
            pressed && { opacity: 0.92 },
          ]}>
          <View style={styles.hardCopyIconWrap}>
            <Ionicons
              name={totalPendingHardCopyCount > 0 ? 'book-outline' : 'checkmark-done-circle'}
              size={22}
              color={totalPendingHardCopyCount > 0 ? Palette.warning : Palette.jamaGreen}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.hardCopyTitle}>
              {totalPendingHardCopyCount > 0
                ? `Hard Copy Pending (${totalPendingHardCopyCount} Entries)`
                : hasUnsyncedHardCopyDocs
                ? 'Hard Copy Register Check'
                : 'Hard Copy Register Up-to-Date ✓'}
            </Text>
            <Text style={styles.hardCopySub}>
              {totalPendingHardCopyCount > 0
                ? 'Tap karke Saman / Jama entries ko 1-tap mein Done karein'
                : hasUnsyncedHardCopyDocs
                ? 'Purani entries scan karne ke liye tap karein'
                : 'Sabhi bills aur jama register mein likhe ja chuke hain'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Palette.textSecondary} />
        </Pressable>

        {/* Commitment Reminders (Vaade) */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              Commitment Reminders ({commitmentReminders.length})
            </Text>
            <Text style={styles.sectionSub}>
              Overdue, aaj aur agle 7 din mein paisa dene wale grahak
            </Text>
          </View>
          {commitmentReminders.length > 0 && (
            <Pressable
              onPress={() => {
                setKhataFilter({ ...DEFAULT_KHATA_FILTER, status: 'COMMITMENT_DUE' });
                router.push('/(tabs)/khata');
              }}>
              <Text style={styles.viewAllLink}>View All</Text>
            </Pressable>
          )}
        </View>

        {commitmentReminders.length === 0 ? (
          <View style={styles.commitEmptyCard}>
            <Ionicons name="calendar-outline" size={20} color={Palette.jamaGreen} />
            <Text style={styles.commitEmptyText}>
              Agle 7 din mein koi pending vaada nahi hai.
            </Text>
          </View>
        ) : (
          commitmentReminders.map(({ customer, status }) => {
            const isOverdue = status.kind === 'OVERDUE';
            return (
              <Pressable
                key={customer.id}
                onPress={() =>
                  router.push({ pathname: '/customer/[id]', params: { id: customer.id } })
                }
                style={({ pressed }) => [
                  styles.commitCard,
                  isOverdue ? styles.commitCardOverdue : styles.commitCardSoon,
                  pressed && { opacity: 0.92 },
                ]}>
                <View style={styles.commitTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.commitName} numberOfLines={1}>
                      {customer.name}
                    </Text>
                    <Text style={styles.commitMeta}>
                      {customer.village || '-'}
                      {customer.nextCommitmentDate
                        ? ` • Vaada: ${formatDateDDMMMYYYY(customer.nextCommitmentDate)}`
                        : ''}
                    </Text>
                    {customer.commitmentNote ? (
                      <Text style={styles.commitNote} numberOfLines={1}>
                        “{customer.commitmentNote}”
                      </Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <View
                      style={[
                        styles.commitStatusPill,
                        {
                          backgroundColor: isOverdue
                            ? Palette.baakiRed
                            : Palette.warning,
                        },
                      ]}>
                      <Text style={styles.commitStatusText}>{status.label}</Text>
                    </View>
                    <Text style={styles.commitAmount}>
                      {formatINR(customer.balanceDue)}
                    </Text>
                  </View>
                </View>

                <View style={styles.commitActions}>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      void sendWhatsAppReminder(customer);
                    }}
                    style={styles.commitMiniBtn}>
                    <Ionicons name="logo-whatsapp" size={14} color="#128C7E" />
                    <Text style={[styles.commitMiniText, { color: '#128C7E' }]}>
                      WhatsApp
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      void sendSmsReminder(customer);
                    }}
                    style={styles.commitMiniBtn}>
                    <Ionicons name="chatbubble-ellipses-outline" size={13} color={Palette.maroon} />
                    <Text style={[styles.commitMiniText, { color: Palette.maroon }]}>
                      SMS
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      router.push({
                        pathname: '/payment/add',
                        params: { customerId: customer.id },
                      });
                    }}
                    style={styles.commitMiniBtn}>
                    <Ionicons name="cash-outline" size={14} color={Palette.jamaGreen} />
                    <Text style={[styles.commitMiniText, { color: Palette.jamaGreen }]}>
                      + Paisa Jama
                    </Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          })
        )}

        {/* Gaon-Wise Udhaar Breakdown */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Gaon-Wise Udhaar Breakdown</Text>
            <Text style={styles.sectionSub}>
              Tap any village to open its filtered customer register
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setKhataFilter({ ...DEFAULT_KHATA_FILTER });
              router.push('/(tabs)/khata');
            }}>
            <Text style={styles.viewAllLink}>View All</Text>
          </Pressable>
        </View>

        {isLoadingData && customers.length === 0 ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator size="large" color={Palette.maroon} />
            <Text style={styles.emptySub}>Khata load ho raha hai...</Text>
          </View>
        ) : villageSummaries.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="people-outline" size={40} color={Palette.gold} />
            <Text style={styles.emptyTitle}>Abhi koi grahak nahi hai</Text>
            <Text style={styles.emptySub}>
              Neeche `+ New Customer` button dabakar apna pehla Khata shuru karein.
            </Text>
          </View>
        ) : (
          villageSummaries.map((v) => {
            const sharePct =
              totalMarketBaaki > 0
                ? Math.min(100, Math.round((v.totalBaaki / totalMarketBaaki) * 100))
                : 0;
            return (
              <Pressable
                key={v.village}
                onPress={() => handleVillagePress(v.village)}
                style={({ pressed }) => [
                  styles.villageCard,
                  pressed && styles.villageCardPressed,
                ]}>
                <View style={styles.villageRow}>
                  <View style={styles.villageIconBox}>
                    <Ionicons name="location" size={18} color={Palette.maroon} />
                  </View>
                  <View style={styles.villageMid}>
                    <Text style={styles.villageName}>{v.village}</Text>
                    <Text style={styles.villageMeta}>
                      {v.pendingCustomers} pending • {v.totalCustomers} total grahak
                    </Text>
                  </View>
                  <View style={styles.villageRight}>
                    <Text
                      style={[
                        styles.villageBaaki,
                        v.totalBaaki > 0 ? styles.redText : styles.greenText,
                      ]}>
                      {formatINR(v.totalBaaki)}
                    </Text>
                    <Text style={styles.villageShare}>
                      {sharePct}% of Baaki ›
                    </Text>
                  </View>
                </View>

                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${sharePct}%` }]} />
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* Quick Action Floating Buttons */}
      <View style={styles.fabContainer}>
        <Pressable
          onPress={() => router.push('/payment/add')}
          style={({ pressed }) => [styles.fabSecondary, pressed && styles.fabPressed]}>
          <Ionicons name="cash-outline" size={18} color={Palette.white} />
          <Text style={styles.fabText}>+ Quick Jama</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/customer/new')}
          style={({ pressed }) => [styles.fabPrimary, pressed && styles.fabPressed]}>
          <Ionicons name="person-add-outline" size={18} color={Palette.goldLight} />
          <Text style={styles.fabText}>+ New Customer</Text>
        </Pressable>
      </View>

      {/* Hard Copy Pending Modal */}
      <Modal
        visible={hardCopyModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setHardCopyModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Hard Copy Pending List</Text>
                <Text style={styles.modalSub}>
                  {pendingEntries.length} entries register mein add karni baaki hain
                </Text>
              </View>
              <Pressable onPress={() => setHardCopyModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={24} color={Palette.textPrimary} />
              </Pressable>
            </View>

            {loadingHardCopy ? (
              <View style={styles.modalCenter}>
                <ActivityIndicator size="large" color={Palette.maroon} />
                <Text style={styles.emptySub}>Entries check ho rahi hain...</Text>
              </View>
            ) : pendingEntries.length === 0 ? (
              <View style={styles.modalCenter}>
                <Ionicons name="checkmark-done-circle" size={44} color={Palette.jamaGreen} />
                <Text style={styles.emptyTitle}>Sab Clear Hai!</Text>
                <Text style={styles.emptySub}>
                  Sabhi Saman Bills aur Jama entries hard copy register mein added hain.
                </Text>
              </View>
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.modalList}>
                {pendingEntries.map((entry) => {
                  const key = `${entry.kind}-${entry.id}`;
                  const isBusy = markingId === key;
                  return (
                    <View key={key} style={styles.pendingItemCard}>
                      <View style={{ flex: 1 }}>
                        <View style={styles.pendingTopRow}>
                          <View
                            style={[
                              styles.kindPill,
                              entry.kind === 'BILL'
                                ? styles.kindPillBill
                                : styles.kindPillJama,
                            ]}>
                            <Text
                              style={[
                                styles.kindPillText,
                                {
                                  color:
                                    entry.kind === 'BILL'
                                      ? Palette.maroon
                                      : Palette.jamaGreen,
                                },
                              ]}>
                              {entry.kind === 'BILL' ? 'SAMAN BILL' : 'JAMA'}
                            </Text>
                          </View>
                          <Text style={styles.pendingDate}>
                            {formatDateDDMMMYYYY(entry.date)}
                          </Text>
                        </View>

                        <Pressable
                          onPress={() => {
                            setHardCopyModalVisible(false);
                            if (entry.kind === 'BILL') {
                              router.push({
                                pathname: '/transaction/[txId]',
                                params: {
                                  txId: entry.id,
                                  customerId: entry.customerId,
                                },
                              });
                            } else {
                              router.push({
                                pathname: '/customer/[id]',
                                params: { id: entry.customerId },
                              });
                            }
                          }}>
                          <Text style={styles.pendingCustomer} numberOfLines={1}>
                            {entry.customerName}{' '}
                            <Text style={styles.pendingVillage}>
                              ({entry.village || '-'})
                            </Text>
                          </Text>
                          <Text style={styles.pendingTitle} numberOfLines={1}>
                            {entry.title} • {formatINR(entry.amount)}
                          </Text>
                          {entry.subtitle ? (
                            <Text style={styles.pendingSub} numberOfLines={1}>
                              {entry.subtitle}
                            </Text>
                          ) : null}
                        </Pressable>
                      </View>

                      <Pressable
                        onPress={() => void handleMarkHardCopyDone(entry)}
                        disabled={isBusy}
                        style={styles.doneBtn}>
                        {isBusy ? (
                          <ActivityIndicator size="small" color={Palette.white} />
                        ) : (
                          <>
                            <Ionicons name="checkmark" size={16} color={Palette.white} />
                            <Text style={styles.doneBtnText}>Done</Text>
                          </>
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.ivoryBg,
  },
  headerSafe: {
    backgroundColor: Palette.maroon,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  headerLeft: {
    flex: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: Palette.goldLight,
  },
  demoBadge: {
    backgroundColor: Palette.gold,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 4,
  },
  demoBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: Palette.maroonDark,
  },
  shopTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: Palette.white,
    marginTop: 2,
  },
  lockBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.maroonDark,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(227, 197, 101, 0.35)',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: 100,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Palette.warningTint,
    borderWidth: 1,
    borderColor: '#F3D29D',
    borderRadius: Radii.md,
    padding: Spacing.sm,
    marginBottom: Spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: Palette.warning,
    fontWeight: '600',
  },
  kpiCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.lg,
    ...Shadows.card,
  },
  kpiTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kpiEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: Palette.textSecondary,
  },
  heroBaaki: {
    ...Typography.heroAmount,
    color: Palette.baakiRed,
    marginTop: 4,
  },
  goldBadgeCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiDivider: {
    height: 1,
    backgroundColor: Palette.divider,
    marginVertical: Spacing.md,
  },
  kpiSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  kpiSubBox: {
    flex: 1,
  },
  kpiVertDivider: {
    width: 1,
    height: 36,
    backgroundColor: Palette.divider,
    marginHorizontal: Spacing.md,
  },
  kpiSubLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  kpiSubVal: {
    fontSize: 17,
    fontWeight: '800',
    color: Palette.textPrimary,
    marginTop: 3,
  },
  kpiSubCountMuted: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textMuted,
  },
  greenText: {
    color: Palette.jamaGreen,
  },
  redText: {
    color: Palette.baakiRed,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    ...Typography.subtitle,
    color: Palette.maroon,
  },
  sectionSub: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  viewAllLink: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.maroon,
  },
  villageCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    ...Shadows.card,
  },
  villageCardPressed: {
    backgroundColor: '#FFFDF7',
  },
  villageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  villageIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.maroonTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  villageMid: {
    flex: 1,
  },
  villageName: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  villageMeta: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  villageRight: {
    alignItems: 'flex-end',
  },
  villageBaaki: {
    fontSize: 16,
    fontWeight: '800',
  },
  villageShare: {
    fontSize: 11,
    color: Palette.textMuted,
    marginTop: 2,
    fontWeight: '600',
  },
  progressTrack: {
    height: 4,
    backgroundColor: Palette.ivorySurface,
    borderRadius: 2,
    marginTop: Spacing.sm,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Palette.gold,
    borderRadius: 2,
  },
  emptyBox: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  emptyTitle: {
    ...Typography.subtitle,
  },
  emptySub: {
    ...Typography.caption,
    textAlign: 'center',
    lineHeight: 18,
  },
  fabContainer: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    bottom: Spacing.lg,
    flexDirection: 'row',
    gap: Spacing.md,
  },
  fabPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.maroon,
    borderRadius: Radii.pill,
    paddingVertical: 14,
    ...Shadows.floating,
  },
  fabSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.jamaGreen,
    borderRadius: Radii.pill,
    paddingVertical: 14,
    ...Shadows.floating,
  },
  fabPressed: {
    opacity: 0.9,
  },
  fabText: {
    fontSize: 14,
    fontWeight: '700',
    color: Palette.white,
  },
  girviCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    backgroundColor: Palette.goldTint,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    padding: Spacing.md,
    marginTop: Spacing.md,
    ...Shadows.card,
  },
  girviLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  girviIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  girviTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.maroon,
  },
  girviSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.textSecondary,
    marginTop: 2,
  },
  girviTotal: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.maroon,
  },
  girviLink: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  catSection: {
    marginTop: Spacing.md,
  },
  catSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Palette.maroon,
    marginBottom: 6,
  },
  catGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  catTile: {
    flex: 1,
    alignItems: 'center',
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 4,
  },
  catTileCode: {
    fontSize: 16,
    fontWeight: '900',
  },
  catTileLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginTop: 1,
  },
  catTileCount: {
    fontSize: 13.5,
    fontWeight: '800',
    marginTop: 2,
  },
  catTileBaaki: {
    fontSize: 9.5,
    fontWeight: '600',
    color: Palette.textSecondary,
    marginTop: 1,
  },
  hardCopyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: Spacing.md,
    marginTop: Spacing.md,
    ...Shadows.card,
  },
  hardCopyCardPending: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  hardCopyCardClear: {
    backgroundColor: Palette.jamaGreenTint,
    borderColor: '#B8E0C9',
  },
  hardCopyIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hardCopyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  hardCopySub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  commitEmptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.jamaGreenTint,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: '#B8E0C9',
    padding: Spacing.md,
  },
  commitEmptyText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.jamaGreen,
  },
  commitCard: {
    borderRadius: Radii.lg,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    ...Shadows.card,
  },
  commitCardOverdue: {
    backgroundColor: Palette.baakiRedTint,
    borderColor: '#F5C2C2',
  },
  commitCardSoon: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  commitTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  commitName: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  commitMeta: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.textSecondary,
    marginTop: 2,
  },
  commitNote: {
    fontSize: 11.5,
    fontStyle: 'italic',
    color: Palette.textSecondary,
    marginTop: 2,
  },
  commitStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  commitStatusText: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.white,
  },
  commitAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: Palette.baakiRed,
    marginTop: 4,
  },
  commitActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(24, 35, 40, 0.08)',
  },
  commitMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.white,
    borderRadius: Radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  commitMiniText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Palette.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Palette.ivoryBg,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    maxHeight: '85%',
    minHeight: 320,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.ivoryBorder,
  },
  modalTitle: {
    ...Typography.title,
    color: Palette.maroon,
  },
  modalSub: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  modalCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xxxl,
    gap: Spacing.xs,
  },
  modalList: {
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
  },
  pendingItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.md,
    ...Shadows.card,
  },
  pendingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: 4,
  },
  kindPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  kindPillBill: {
    backgroundColor: Palette.maroonTint,
  },
  kindPillJama: {
    backgroundColor: Palette.jamaGreenTint,
  },
  kindPillText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  pendingDate: {
    fontSize: 11,
    color: Palette.textMuted,
    fontWeight: '600',
  },
  pendingCustomer: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  pendingVillage: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  pendingTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.maroon,
    marginTop: 1,
  },
  pendingSub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  doneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.jamaGreen,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  doneBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: Palette.white,
  },
});
