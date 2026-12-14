import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import { generateAndShareCustomerPdf } from '@/services/exportService';
import { Customer, JamaPayment, SaleTransaction } from '@/types/khata';
import { formatDateDDMMMYYYY, formatINR, isValidIndianPhone } from '@/utils/format';

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    customers,
    shopProfile,
    subscribeLedgerForCustomer,
    removeCustomer,
    removeSale,
    removePayment,
    sendWhatsAppReminder,
  } = useShopData();

  const cachedCustomer = customers.find((c) => c.id === id) || null;
  const [customer, setCustomer] = useState<Customer | null>(cachedCustomer);
  const [transactions, setTransactions] = useState<SaleTransaction[]>([]);
  const [payments, setPayments] = useState<JamaPayment[]>([]);
  const [activeTab, setActiveTab] = useState<'bills' | 'jama'>('bills');
  const [generatingPdf, setGeneratingPdf] = useState(false);

  useEffect(() => {
    if (!id) return;
    return subscribeLedgerForCustomer(id, {
      onCustomer: (c) => {
        if (c) setCustomer(c);
      },
      onTransactions: setTransactions,
      onPayments: setPayments,
    });
  }, [id, subscribeLedgerForCustomer]);

  const txMap = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);

  // Compute chronological running balance after each installment payment
  const paymentsWithRunningBalance = useMemo(() => {
    type TimelineEvent =
      | { kind: 'sale'; date: number; createdAt: number; sale: SaleTransaction }
      | { kind: 'pay'; date: number; createdAt: number; payment: JamaPayment };

    const events: TimelineEvent[] = [
      ...transactions.map((s) => ({
        kind: 'sale' as const,
        date: s.date,
        createdAt: s.createdAt,
        sale: s,
      })),
      ...payments.map((p) => ({
        kind: 'pay' as const,
        date: p.date,
        createdAt: p.createdAt,
        payment: p,
      })),
    ];

    events.sort((a, b) => a.date - b.date || a.createdAt - b.createdAt);

    let runningBaaki = 0;
    const balanceAfterPaymentId = new Map<string, number>();

    for (const ev of events) {
      if (ev.kind === 'sale') {
        runningBaaki += ev.sale.netPayable - ev.sale.initialPaid;
      } else {
        runningBaaki -= ev.payment.amount;
        balanceAfterPaymentId.set(ev.payment.id, Math.round(runningBaaki * 100) / 100);
      }
    }

    return payments.map((p) => ({
      payment: p,
      runningBaakiAfter: balanceAfterPaymentId.get(p.id) ?? 0,
    }));
  }, [transactions, payments]);

  const latestSaleLabel = useMemo(() => {
    if (transactions.length === 0) return undefined;
    const latest = transactions[0];
    return `${latest.itemName} (${formatDateDDMMMYYYY(latest.date)})`;
  }, [transactions]);

  if (!customer) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Palette.maroon} />
        <Text style={styles.loadingText}>Khata load ho raha hai...</Text>
      </View>
    );
  }

  const handleCall = () => {
    if (!isValidIndianPhone(customer.phone)) {
      Alert.alert('Phone Missing', 'Is grahak ka phone number add karein.');
      return;
    }
    void Linking.openURL(`tel:+91${customer.phone}`);
  };

  const handleWhatsApp = () => {
    void sendWhatsAppReminder(customer, {
      latestItemOverride: latestSaleLabel,
      onMissingPhone: () =>
        router.push({ pathname: '/customer/new', params: { editId: customer.id } }),
    });
  };

  const handlePdfSlip = async () => {
    setGeneratingPdf(true);
    try {
      await generateAndShareCustomerPdf(customer, transactions, payments, shopProfile);
    } catch (err) {
      Alert.alert('PDF Error', err instanceof Error ? err.message : 'Could not generate PDF');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleDeleteCustomer = () => {
    Alert.alert(
      'Delete Customer?',
      `Kya aap "${customer.name}" aur unka poora Saman + Jama hisab delete karna chahte hain?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeCustomer(customer.id);
              router.back();
            } catch (err) {
              Alert.alert('Delete Error', err instanceof Error ? err.message : 'Failed');
            }
          },
        },
      ]
    );
  };

  const handleDeleteSale = (tx: SaleTransaction) => {
    Alert.alert(
      'Delete Bill Entry?',
      `"${tx.itemName}" (${formatINR(tx.netPayable)}) hatane par customer totals automatic update ho jayenge.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeSale(customer.id, tx.id);
            } catch (err) {
              Alert.alert('Error', err instanceof Error ? err.message : 'Delete failed');
            }
          },
        },
      ]
    );
  };

  const handleDeletePayment = (pay: JamaPayment) => {
    Alert.alert(
      'Delete Jama Entry?',
      `${formatINR(pay.amount)} (${formatDateDDMMMYYYY(pay.date)}) delete karne par Baaki automatic recalculate hogi.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await removePayment(customer.id, pay.id);
            } catch (err) {
              Alert.alert('Error', err instanceof Error ? err.message : 'Delete failed');
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: customer.name,
          headerRight: () => (
            <View style={styles.headerActions}>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/customer/new', params: { editId: customer.id } })
                }
                hitSlop={8}>
                <Ionicons name="create-outline" size={22} color={Palette.goldLight} />
              </Pressable>
              <Pressable onPress={handleDeleteCustomer} hitSlop={8}>
                <Ionicons name="trash-outline" size={20} color="#FFB4B4" />
              </Pressable>
            </View>
          ),
        }}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Customer Header Card */}
        <View style={styles.headerCard}>
          <View style={styles.identityTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.customerName}>{customer.name}</Text>
              <Text style={styles.fatherText}>
                S/O {customer.fatherName || '-'}
              </Text>
              <View style={styles.badgeRow}>
                <View style={styles.villageBadge}>
                  <Ionicons name="location" size={12} color={Palette.maroon} />
                  <Text style={styles.villageText}>{customer.village || '-'}</Text>
                </View>
                {customer.phone ? (
                  <Text style={styles.phoneLabel}>+91 {customer.phone}</Text>
                ) : (
                  <Text style={styles.phoneMissing}>No phone saved</Text>
                )}
              </View>
            </View>

            <View style={styles.contactBtns}>
              <Pressable onPress={handleCall} style={styles.iconCircleBtn}>
                <Ionicons name="call" size={18} color={Palette.maroon} />
              </Pressable>
              <Pressable onPress={handleWhatsApp} style={styles.waPillBtn}>
                <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
                <Text style={styles.waPillText}>Slip</Text>
              </Pressable>
            </View>
          </View>

          {/* 3-Metric Strip */}
          <View style={styles.metricStrip}>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Total Bill</Text>
              <Text style={styles.metricVal}>{formatINR(customer.totalBilled)}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Total Jama</Text>
              <Text style={[styles.metricVal, styles.greenText]}>
                {formatINR(customer.totalPaid)}
              </Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Net Baaki</Text>
              <Text
                style={[
                  styles.metricVal,
                  customer.balanceDue > 0 ? styles.redText : styles.greenText,
                ]}>
                {formatINR(customer.balanceDue)}
              </Text>
            </View>
          </View>
        </View>

        {/* Primary Action Buttons */}
        <View style={styles.actionBar}>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/transaction/add',
                params: { customerId: customer.id },
              })
            }
            style={[styles.actionBtn, styles.samanBtn]}>
            <Ionicons name="add-circle-outline" size={18} color={Palette.white} />
            <Text style={styles.actionBtnText}>+ Saman Jodein</Text>
          </Pressable>

          <Pressable
            onPress={() =>
              router.push({
                pathname: '/payment/add',
                params: { customerId: customer.id },
              })
            }
            style={[styles.actionBtn, styles.jamaBtn]}>
            <Ionicons name="cash-outline" size={18} color={Palette.white} />
            <Text style={styles.actionBtnText}>+ Paisa Jama</Text>
          </Pressable>

          <Pressable
            onPress={() => void handlePdfSlip()}
            disabled={generatingPdf}
            style={[styles.actionBtn, styles.pdfBtn]}>
            {generatingPdf ? (
              <ActivityIndicator size="small" color={Palette.maroon} />
            ) : (
              <>
                <Ionicons name="document-outline" size={18} color={Palette.maroon} />
                <Text style={styles.pdfBtnText}>PDF Slip</Text>
              </>
            )}
          </Pressable>
        </View>

        {/* Segmented Control */}
        <View style={styles.segmentContainer}>
          <Pressable
            onPress={() => setActiveTab('bills')}
            style={[styles.segmentTab, activeTab === 'bills' && styles.segmentTabActive]}>
            <Text
              style={[
                styles.segmentTabText,
                activeTab === 'bills' && styles.segmentTabTextActive,
              ]}>
              Saman / Bills ({transactions.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab('jama')}
            style={[styles.segmentTab, activeTab === 'jama' && styles.segmentTabActive]}>
            <Text
              style={[
                styles.segmentTabText,
                activeTab === 'jama' && styles.segmentTabTextActive,
              ]}>
              Jama History ({payments.length})
            </Text>
          </Pressable>
        </View>

        {/* Ledger List */}
        {activeTab === 'bills' ? (
          transactions.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="sparkles-outline" size={34} color={Palette.gold} />
              <Text style={styles.emptyTitle}>Koi Saman Bill Nahi Hai</Text>
              <Text style={styles.emptySub}>
                `+ Saman Jodein` dabakar grahak ki kharidari darj karein.
              </Text>
            </View>
          ) : (
            transactions.map((tx) => (
              <View key={tx.id} style={styles.ledgerCard}>
                <View style={styles.ledgerTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ledgerDate}>{formatDateDDMMMYYYY(tx.date)}</Text>
                    <Text style={styles.itemTitle}>{tx.itemName}</Text>
                  </View>
                  <View style={styles.cardIcons}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/transaction/add',
                          params: { customerId: customer.id, txId: tx.id },
                        })
                      }
                      hitSlop={8}>
                      <Ionicons name="create-outline" size={18} color={Palette.maroon} />
                    </Pressable>
                    <Pressable onPress={() => handleDeleteSale(tx)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={18} color={Palette.baakiRed} />
                    </Pressable>
                  </View>
                </View>

                {(tx.metalPurity || tx.weightGrams || tx.oldExchangeAmount > 0) && (
                  <View style={styles.badgesWrap}>
                    {tx.metalPurity && (
                      <View style={styles.goldTag}>
                        <Text style={styles.goldTagText}>{tx.metalPurity}</Text>
                      </View>
                    )}
                    {tx.weightGrams !== null && (
                      <View style={styles.neutralTag}>
                        <Text style={styles.neutralTagText}>{tx.weightGrams} g</Text>
                      </View>
                    )}
                    {tx.oldExchangeAmount > 0 && (
                      <View style={styles.exchangeTag}>
                        <Text style={styles.exchangeTagText}>
                          Old Exch: -{formatINR(tx.oldExchangeAmount)}
                        </Text>
                      </View>
                    )}
                  </View>
                )}

                {tx.oldExchangeDetails ? (
                  <Text style={styles.noteLine}>Exchange: {tx.oldExchangeDetails}</Text>
                ) : null}
                {tx.notes ? <Text style={styles.noteLine}>Note: {tx.notes}</Text> : null}

                <View style={styles.txNumbersRow}>
                  <View>
                    <Text style={styles.txNumLabel}>Net Bill</Text>
                    <Text style={styles.txNumVal}>{formatINR(tx.netPayable)}</Text>
                  </View>
                  <View>
                    <Text style={styles.txNumLabel}>Initial Jama</Text>
                    <Text style={[styles.txNumVal, styles.greenText]}>
                      {formatINR(tx.initialPaid)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.txNumLabel}>Baaki at Purchase</Text>
                    <Text
                      style={[
                        styles.txNumVal,
                        tx.balanceAtPurchase > 0 ? styles.redText : styles.greenText,
                      ]}>
                      {formatINR(tx.balanceAtPurchase)}
                    </Text>
                  </View>
                </View>
              </View>
            ))
          )
        ) : paymentsWithRunningBalance.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="cash-outline" size={34} color={Palette.jamaGreen} />
            <Text style={styles.emptyTitle}>Koi Alag Jama Entry Nahi</Text>
            <Text style={styles.emptySub}>
              Installments darj karne ke liye `+ Paisa Jama` par tap karein.
            </Text>
          </View>
        ) : (
          paymentsWithRunningBalance.map(({ payment, runningBaakiAfter }) => {
            const linkedSale = payment.linkedTxId ? txMap.get(payment.linkedTxId) : undefined;
            return (
              <View key={payment.id} style={styles.ledgerCard}>
                <View style={styles.ledgerTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ledgerDate}>{formatDateDDMMMYYYY(payment.date)}</Text>
                    <View style={styles.jamaTitleRow}>
                      <Text style={styles.jamaAmount}>{formatINR(payment.amount)}</Text>
                      <View style={styles.modeTag}>
                        <Text style={styles.modeTagText}>{payment.mode}</Text>
                      </View>
                    </View>
                  </View>
                  <View style={styles.cardIcons}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/payment/add',
                          params: { customerId: customer.id, paymentId: payment.id },
                        })
                      }
                      hitSlop={8}>
                      <Ionicons name="create-outline" size={18} color={Palette.maroon} />
                    </Pressable>
                    <Pressable onPress={() => handleDeletePayment(payment)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={18} color={Palette.baakiRed} />
                    </Pressable>
                  </View>
                </View>

                {linkedSale && (
                  <Text style={styles.linkedBillText}>
                    Against Bill: {linkedSale.itemName} ({formatDateDDMMMYYYY(linkedSale.date)})
                  </Text>
                )}
                {payment.notes ? <Text style={styles.noteLine}>{payment.notes}</Text> : null}

                <View style={styles.runningRow}>
                  <Text style={styles.runningLabel}>Running Baaki after this Jama:</Text>
                  <Text
                    style={[
                      styles.runningVal,
                      runningBaakiAfter > 0 ? styles.redText : styles.greenText,
                    ]}>
                    {formatINR(runningBaakiAfter)}
                  </Text>
                </View>
              </View>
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
    backgroundColor: Palette.ivoryBg,
    gap: Spacing.sm,
  },
  loadingText: {
    ...Typography.caption,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: 48,
  },
  headerCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.lg,
    ...Shadows.card,
  },
  identityTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  customerName: {
    ...Typography.title,
    color: Palette.maroon,
  },
  fatherText: {
    fontSize: 13,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  villageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.maroonTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  villageText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.maroon,
  },
  phoneLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  phoneMissing: {
    fontSize: 11,
    color: Palette.textMuted,
    fontStyle: 'italic',
  },
  contactBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.ivorySurface,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#128C7E',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  waPillText: {
    color: Palette.white,
    fontSize: 12,
    fontWeight: '700',
  },
  metricStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.ivoryBg,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    marginTop: Spacing.lg,
  },
  metricBox: {
    flex: 1,
    alignItems: 'center',
  },
  metricDivider: {
    width: 1,
    height: 30,
    backgroundColor: Palette.ivoryBorder,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  metricVal: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.textPrimary,
    marginTop: 3,
  },
  redText: {
    color: Palette.baakiRed,
  },
  greenText: {
    color: Palette.jamaGreen,
  },
  actionBar: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 12,
    borderRadius: Radii.md,
    ...Shadows.card,
  },
  samanBtn: {
    backgroundColor: Palette.maroon,
  },
  jamaBtn: {
    backgroundColor: Palette.jamaGreen,
  },
  pdfBtn: {
    flex: 0.75,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.maroon,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.white,
  },
  pdfBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.maroon,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: Palette.ivorySurface,
    borderRadius: Radii.md,
    padding: 4,
    marginTop: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  segmentTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radii.sm,
    alignItems: 'center',
  },
  segmentTabActive: {
    backgroundColor: Palette.white,
    ...Shadows.card,
  },
  segmentTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  segmentTabTextActive: {
    color: Palette.maroon,
  },
  ledgerCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    ...Shadows.card,
  },
  ledgerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  ledgerDate: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textMuted,
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.textPrimary,
    marginTop: 2,
  },
  cardIcons: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  badgesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: Spacing.sm,
  },
  goldTag: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  goldTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  neutralTag: {
    backgroundColor: Palette.ivorySurface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  neutralTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  exchangeTag: {
    backgroundColor: Palette.maroonTint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  exchangeTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.maroon,
  },
  noteLine: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: Spacing.xs,
  },
  txNumbersRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
  },
  txNumLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.textMuted,
    textTransform: 'uppercase',
  },
  txNumVal: {
    fontSize: 14,
    fontWeight: '800',
    color: Palette.textPrimary,
    marginTop: 2,
  },
  jamaTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: 3,
  },
  jamaAmount: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.jamaGreen,
  },
  modeTag: {
    backgroundColor: Palette.jamaGreenTint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  modeTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.jamaGreen,
  },
  linkedBillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.maroon,
    marginTop: Spacing.xs,
  },
  runningRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
  },
  runningLabel: {
    fontSize: 12,
    color: Palette.textSecondary,
  },
  runningVal: {
    fontSize: 13,
    fontWeight: '800',
  },
  emptyCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  emptyTitle: {
    ...Typography.subtitle,
    marginTop: 4,
  },
  emptySub: {
    ...Typography.caption,
    textAlign: 'center',
  },
});
