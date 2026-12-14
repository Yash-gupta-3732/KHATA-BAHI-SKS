import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import {
  ActivityIndicator,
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
import { formatINR } from '@/utils/format';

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
    villageSummaries,
    setKhataFilter,
  } = useShopData();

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
});
