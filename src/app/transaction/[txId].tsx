import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import { generateAndShareSingleBillPdf } from '@/services/exportService';
import { Customer, JamaPayment, SaleTransaction } from '@/types/khata';
import { confirmAction, showAlert } from '@/utils/dialogs';
import {
  formatBillRef,
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  getCommitmentStatus,
} from '@/utils/format';
import {
  computeBillInterest,
  computePerBillLiveStatus,
  getSaleLineItems,
} from '@/utils/ledger';

export default function BillDetailScreen() {
  const router = useRouter();
  const { txId, customerId } = useLocalSearchParams<{
    txId: string;
    customerId: string;
  }>();
  const {
    customers,
    shopProfile,
    subscribeLedgerForCustomer,
    removeSale,
    removePayment,
    toggleSaleHardCopy,
    togglePaymentHardCopy,
  } = useShopData();

  const cachedCustomer = customers.find((c) => c.id === customerId) ?? null;
  const [liveCustomer, setLiveCustomer] = useState<Customer | null>(null);
  const [transactions, setTransactions] = useState<SaleTransaction[]>([]);
  const [payments, setPayments] = useState<JamaPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [anchorNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!customerId) return;
    const unsub = subscribeLedgerForCustomer(customerId, {
      onCustomer: (c) => {
        setLiveCustomer(c);
        setLoading(false);
      },
      onTransactions: (txs) => {
        setTransactions(txs);
        setLoading(false);
      },
      onPayments: setPayments,
    });
    return unsub;
  }, [customerId, subscribeLedgerForCustomer]);

  const customer = liveCustomer ?? cachedCustomer;
  const sale = useMemo(
    () => transactions.find((t) => t.id === txId) ?? null,
    [transactions, txId]
  );

  const billStatus = useMemo(() => {
    if (!sale) return null;
    return computePerBillLiveStatus(transactions, payments).get(sale.id) ?? null;
  }, [sale, transactions, payments]);

  const lineItems = useMemo(() => (sale ? getSaleLineItems(sale) : []), [sale]);

  const linkedPayments = useMemo(
    () =>
      payments
        .filter((p) => p.linkedTxId === txId)
        .sort((a, b) => b.date - a.date || b.createdAt - a.createdAt),
    [payments, txId]
  );

  const handleDeleteSale = () => {
    if (!sale || !customerId) return;
    confirmAction({
      title: 'Are you sure?',
      message: `Bill "${sale.itemName}" (${formatINR(sale.totalAmount)}) permanently delete ho jayega. Baaki hisab automatic recalculate hoga.`,
      confirmText: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        try {
          await removeSale(customerId, sale.id);
          router.back();
        } catch (err) {
          showAlert('Error', err instanceof Error ? err.message : 'Delete failed');
        }
      },
    });
  };

  const handleDeletePayment = (pay: JamaPayment) => {
    if (!customerId) return;
    confirmAction({
      title: 'Are you sure?',
      message: `Jama entry ${formatINR(pay.amount)} (${formatDateDDMMMYYYY(pay.date)}) permanently delete ho jayegi.`,
      confirmText: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        try {
          await removePayment(customerId, pay.id);
        } catch (err) {
          showAlert('Error', err instanceof Error ? err.message : 'Delete failed');
        }
      },
    });
  };

  if (loading && !sale) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Palette.maroon} />
      </View>
    );
  }

  if (!sale) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Bill Detail' }} />
        <Ionicons name="receipt-outline" size={38} color={Palette.textMuted} />
        <Text style={styles.emptyTitle}>Bill nahi mila</Text>
        <Text style={styles.emptySub}>Ye bill delete ho chuka ho sakta hai.</Text>
      </View>
    );
  }

  const billRefText = formatBillRef(sale.billBookNo, sale.billNo);
  const purchaseJama = sale.initialPaid + sale.oldExchangeAmount;
  const totalJamaOnBill = billStatus?.totalJamaOnBill ?? purchaseJama;
  const liveBaaki = billStatus?.liveBaaki ?? sale.totalAmount - purchaseJama;
  const linkedSum = linkedPayments.reduce((s, p) => s + p.amount, 0);
  const generalApplied = Math.max(
    0,
    (billStatus?.installmentsApplied ?? 0) - linkedSum
  );

  const handleToggleSaleHardCopy = async () => {
    if (!sale || !customerId) return;
    try {
      await toggleSaleHardCopy(customerId, sale.id, !sale.hardCopyAdded);
    } catch (err) {
      showAlert('Update Error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleTogglePaymentHardCopy = async (pay: JamaPayment) => {
    if (!customerId) return;
    try {
      await togglePaymentHardCopy(customerId, pay.id, !pay.hardCopyAdded);
    } catch (err) {
      showAlert('Update Error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleShareBillPdf = async () => {
    if (!customer || !sale) return;
    setGeneratingPdf(true);
    try {
      await generateAndShareSingleBillPdf(
        customer,
        sale,
        transactions,
        payments,
        shopProfile
      );
    } catch (err) {
      showAlert('PDF Error', err instanceof Error ? err.message : 'Bill PDF failed');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const commitmentStatus = getCommitmentStatus(sale.commitmentDate, liveBaaki);
  const billInterest = computeBillInterest(sale, liveBaaki, anchorNowMs);

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: billRefText || 'Bill Detail',
          headerRight: () => (
            <View style={styles.headerIcons}>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/transaction/add',
                    params: { customerId, txId: sale.id },
                  })
                }
                hitSlop={8}>
                <Ionicons name="create-outline" size={21} color={Palette.goldLight} />
              </Pressable>
              <Pressable onPress={handleDeleteSale} hitSlop={8}>
                <Ionicons name="trash-outline" size={20} color="#FFB4B4" />
              </Pressable>
            </View>
          ),
        }}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Top Bill Summary Header */}
        <View style={styles.card}>
          <View style={styles.metaTopRow}>
            <Text style={styles.dateText}>{formatDateDDMMMYYYY(sale.date)}</Text>
            <View style={styles.topBadges}>
              {billRefText ? (
                <View style={styles.billRefBadge}>
                  <Ionicons name="book-outline" size={12} color={Palette.maroon} />
                  <Text style={styles.billRefText}>{billRefText}</Text>
                </View>
              ) : null}
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>
                  {lineItems.length} {lineItems.length === 1 ? 'Item' : 'Items'}
                </Text>
              </View>
            </View>
          </View>

          {customer && (
            <View style={styles.customerStrip}>
              <Text style={styles.customerName}>{customer.name}</Text>
              <Text style={styles.customerSub}>
                {formatCustomerRelation(customer)} • {customer.village}
                {customer.paraMohalla ? ` (${customer.paraMohalla})` : ''}
              </Text>
              {customer.landmark ? (
                <Text style={styles.customerSub}>Ghar ke paas: {customer.landmark}</Text>
              ) : null}
            </View>
          )}

          <View style={styles.metricStrip}>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Total Bill</Text>
              <Text style={styles.metricVal}>{formatINR(sale.totalAmount)}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Total Jama</Text>
              <Text style={[styles.metricVal, styles.greenText]}>
                {formatINR(totalJamaOnBill)}
              </Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Updated Baaki</Text>
              <Text
                style={[
                  styles.metricVal,
                  liveBaaki > 0 ? styles.redText : styles.greenText,
                ]}>
                {formatINR(liveBaaki)}
              </Text>
            </View>
          </View>
        </View>

        {/* Quick Actions */}
        <View style={styles.actionRow}>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/payment/add',
                params: { customerId, linkedTxId: sale.id },
              })
            }
            style={[styles.actionBtn, styles.jamaBtn]}>
            <Ionicons name="cash-outline" size={18} color={Palette.white} />
            <Text style={styles.actionBtnText}>+ Paisa Jama (Is Bill Par)</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/transaction/add',
                params: { customerId, txId: sale.id },
              })
            }
            style={[styles.actionBtn, styles.editBtn]}>
            <Ionicons name="create-outline" size={17} color={Palette.maroon} />
            <Text style={styles.editBtnText}>Edit</Text>
          </Pressable>
          <Pressable
            onPress={() => void handleShareBillPdf()}
            disabled={generatingPdf}
            style={[styles.actionBtn, styles.pdfBtn]}>
            {generatingPdf ? (
              <ActivityIndicator size="small" color={Palette.maroon} />
            ) : (
              <>
                <Ionicons name="document-text-outline" size={17} color={Palette.maroon} />
                <Text style={styles.editBtnText}>Bill PDF</Text>
              </>
            )}
          </Pressable>
        </View>

        {/* Hard Copy Register Status + Commitment Banner */}
        <Pressable
          onPress={() => void handleToggleSaleHardCopy()}
          style={[
            styles.hardCopyCard,
            sale.hardCopyAdded ? styles.hardCopyCardDone : styles.hardCopyCardPending,
          ]}>
          <View style={styles.hardCopyLeft}>
            <Ionicons
              name={sale.hardCopyAdded ? 'checkmark-circle' : 'book-outline'}
              size={22}
              color={sale.hardCopyAdded ? Palette.jamaGreen : Palette.warning}
            />
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.hardCopyTitle,
                  { color: sale.hardCopyAdded ? Palette.jamaGreen : Palette.warning },
                ]}>
                {sale.hardCopyAdded
                  ? 'Hard Copy Register: ✓ Done'
                  : 'Hard Copy Register: Pending'}
              </Text>
              <Text style={styles.hardCopySub}>
                {sale.hardCopyAdded
                  ? 'Tap karke wapas Pending kar sakte hain'
                  : 'Register mein likhne ke baad yahan tap karke Done karein'}
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.hardCopyTogglePill,
              {
                backgroundColor: sale.hardCopyAdded
                  ? Palette.jamaGreen
                  : Palette.warning,
              },
            ]}>
            <Text style={styles.hardCopyToggleText}>
              {sale.hardCopyAdded ? 'Done ✓' : 'Mark Done'}
            </Text>
          </View>
        </Pressable>

        {sale.commitmentDate ? (
          <View
            style={[
              styles.commitBanner,
              commitmentStatus?.kind === 'OVERDUE'
                ? styles.commitBannerOverdue
                : liveBaaki <= 0
                ? styles.hardCopyCardDone
                : styles.commitBannerSoon,
            ]}>
            <Ionicons
              name={
                liveBaaki <= 0
                  ? 'checkmark-circle-outline'
                  : commitmentStatus?.kind === 'OVERDUE'
                  ? 'alert-circle-outline'
                  : 'calendar-outline'
              }
              size={20}
              color={
                liveBaaki <= 0
                  ? Palette.jamaGreen
                  : commitmentStatus?.kind === 'OVERDUE'
                  ? Palette.baakiRed
                  : Palette.warning
              }
            />
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.hardCopyTitle,
                  {
                    color:
                      liveBaaki <= 0
                        ? Palette.jamaGreen
                        : commitmentStatus?.kind === 'OVERDUE'
                        ? Palette.baakiRed
                        : Palette.warning,
                  },
                ]}>
                Vaada Date: {formatDateDDMMMYYYY(sale.commitmentDate)}
                {liveBaaki <= 0
                  ? ' • Settled'
                  : commitmentStatus
                  ? ` • ${commitmentStatus.label}`
                  : ''}
              </Text>
              {sale.commitmentNote ? (
                <Text style={styles.hardCopySub}>{sale.commitmentNote}</Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Optional Live Byaj Card */}
        {sale.interestEnabled && (sale.interestRateMonthly ?? 0) > 0 && (
          <View style={styles.card}>
            <View style={styles.byajTitleRow}>
              <Text style={styles.sectionTitle}>Live Byaj Hisab</Text>
              <View
                style={[
                  styles.byajRulePill,
                  billInterest?.isCompounded
                    ? styles.byajRuleCompound
                    : styles.byajRuleSimple,
                ]}>
                <Text
                  style={[
                    styles.byajRuleText,
                    {
                      color: billInterest?.isCompounded
                        ? Palette.goldDark
                        : Palette.maroon,
                    },
                  ]}>
                  {!billInterest
                    ? 'Settled (₹0)'
                    : billInterest.isCompounded
                    ? 'Annual Compound'
                    : 'Simple (≤ 12m)'}
                </Text>
              </View>
            </View>

            <View style={styles.byajRow}>
              <Text style={styles.byajLabel}>Baaki Basis</Text>
              <Text style={styles.byajVal}>{formatINR(Math.max(0, liveBaaki))}</Text>
            </View>
            <View style={styles.byajRow}>
              <Text style={styles.byajLabel}>Byaj Dar (1 Saal baad Compound)</Text>
              <Text style={styles.byajVal}>{sale.interestRateMonthly}% prati mahina</Text>
            </View>
            {billInterest && (
              <>
                <View style={styles.byajRow}>
                  <Text style={styles.byajLabel}>Samay (Calendar Rule)</Text>
                  <Text style={styles.byajVal}>
                    {billInterest.durationLabel}
                    {'\n'}→ {billInterest.billingLabel}
                  </Text>
                </View>
                <View style={styles.byajRow}>
                  <Text style={styles.byajLabel}>Ab tak ka Byaj</Text>
                  <Text style={[styles.byajVal, { color: Palette.goldDark }]}>
                    +{formatINR(billInterest.interestAmount)}
                  </Text>
                </View>
                <View style={styles.byajRow}>
                  <Text style={styles.byajLabel}>
                    {billInterest.isCompounded
                      ? 'Current Monthly Byaj'
                      : 'Monthly Byaj'}
                  </Text>
                  <Text style={styles.byajVal}>
                    {formatINR(billInterest.currentMonthlyInterest)} / mo
                  </Text>
                </View>
                {billInterest.isCompounded && (
                  <View style={styles.byajBreakdownBox}>
                    <Text style={styles.byajBreakdownTitle}>
                      Salana Compound Breakdown (Har 12 Mahine Baad)
                    </Text>
                    {billInterest.yearlyBreakdown.map((yr) => (
                      <View key={yr.year} style={styles.byajBreakdownRow}>
                        <Text style={styles.byajBreakdownLabel}>
                          Year {yr.year} ({yr.monthsCharged}m{yr.isCompounded ? ' • Comp.' : ''})
                        </Text>
                        <Text style={styles.byajBreakdownVal}>
                          {formatINR(yr.startPrincipal)} + {formatINR(yr.interestAmount)} ={' '}
                          <Text style={{ fontWeight: '800', color: Palette.maroon }}>
                            {formatINR(yr.endAmount)}
                          </Text>
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
                <View style={styles.byajTotalBox}>
                  <Text style={styles.byajTotalLabel}>Kul Deya (Baaki + Byaj)</Text>
                  <Text style={[styles.byajTotalVal, styles.redText]}>
                    {formatINR(liveBaaki + billInterest.interestAmount)}
                  </Text>
                </View>
              </>
            )}
          </View>
        )}

        {/* Full Itemized Saman List */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Ionicons name="sparkles-outline" size={18} color={Palette.maroon} />
            <Text style={styles.sectionTitle}>Saman Vivaran ({lineItems.length})</Text>
          </View>

          {lineItems.map((item, idx) => (
            <View key={`${idx}-${item.name}`} style={styles.itemLine}>
              <View style={styles.itemIndex}>
                <Text style={styles.itemIndexText}>{idx + 1}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemLineName}>{item.name}</Text>
                {(item.metalPurity || item.weightGrams) && (
                  <View style={styles.tagRow}>
                    {item.metalPurity ? (
                      <View style={styles.goldTag}>
                        <Text style={styles.goldTagText}>{item.metalPurity}</Text>
                      </View>
                    ) : null}
                    {item.weightGrams ? (
                      <View style={styles.neutralTag}>
                        <Text style={styles.neutralTagText}>{item.weightGrams} g</Text>
                      </View>
                    ) : null}
                  </View>
                )}
              </View>
              <Text style={styles.itemPrice}>{formatINR(item.price)}</Text>
            </View>
          ))}

          {(sale.discountAmount ?? 0) > 0 && (
            <>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Saman Subtotal</Text>
                <Text style={styles.infoVal}>
                  {formatINR(sale.subtotalAmount ?? sale.totalAmount + (sale.discountAmount ?? 0))}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Discount (Chhoot)</Text>
                <Text style={[styles.infoVal, styles.greenText]}>
                  -{formatINR(sale.discountAmount ?? 0)}
                </Text>
              </View>
            </>
          )}

          <View style={styles.totalFooter}>
            <Text style={styles.totalFooterLabel}>
              {(sale.discountAmount ?? 0) > 0 ? 'Final Bill Total' : 'Kul Saman Total'}
            </Text>
            <Text style={styles.totalFooterVal}>{formatINR(sale.totalAmount)}</Text>
          </View>
        </View>

        {/* Exchange & Notes */}
        {(sale.oldExchangeAmount > 0 || sale.oldExchangeDetails || sale.notes) && (
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Ionicons name="document-text-outline" size={18} color={Palette.maroon} />
              <Text style={styles.sectionTitle}>Exchange & Notes</Text>
            </View>
            {sale.oldExchangeAmount > 0 && (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Old Gold/Silver Exchange (Jama)</Text>
                <Text style={[styles.infoVal, styles.greenText]}>
                  +{formatINR(sale.oldExchangeAmount)}
                </Text>
              </View>
            )}
            {sale.oldExchangeDetails ? (
              <Text style={styles.noteBody}>Exchange Detail: {sale.oldExchangeDetails}</Text>
            ) : null}
            {sale.notes ? <Text style={styles.noteBody}>Note: {sale.notes}</Text> : null}
          </View>
        )}

        {/* Jama History for This Bill */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Ionicons name="wallet-outline" size={18} color={Palette.jamaGreen} />
            <Text style={styles.sectionTitle}>Jama History (Is Bill Par)</Text>
          </View>

          {sale.oldExchangeAmount > 0 && (
            <View style={styles.jamaRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.jamaMode}>Old Gold/Silver Exchange</Text>
                <Text style={styles.jamaSub}>
                  {formatDateDDMMMYYYY(sale.date)}
                  {sale.oldExchangeDetails ? ` • ${sale.oldExchangeDetails}` : ''}
                </Text>
              </View>
              <Text style={styles.jamaAmount}>+{formatINR(sale.oldExchangeAmount)}</Text>
            </View>
          )}

          {sale.initialPaid > 0 && (
            <View style={styles.jamaRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.jamaMode}>Initial Jama (At Purchase)</Text>
                <Text style={styles.jamaSub}>{formatDateDDMMMYYYY(sale.date)}</Text>
              </View>
              <Text style={styles.jamaAmount}>+{formatINR(sale.initialPaid)}</Text>
            </View>
          )}

          {linkedPayments.map((pay) => (
            <View key={pay.id} style={styles.jamaRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.jamaMode}>{pay.mode}</Text>
                <Text style={styles.jamaSub}>
                  {formatDateDDMMMYYYY(pay.date)}
                  {pay.notes ? ` • ${pay.notes}` : ''}
                </Text>
                <Pressable
                  onPress={() => void handleTogglePaymentHardCopy(pay)}
                  style={[
                    styles.miniCopyPill,
                    pay.hardCopyAdded
                      ? styles.hardCopyCardDone
                      : styles.hardCopyCardPending,
                  ]}>
                  <Ionicons
                    name={pay.hardCopyAdded ? 'checkmark-circle' : 'book-outline'}
                    size={11}
                    color={pay.hardCopyAdded ? Palette.jamaGreen : Palette.warning}
                  />
                  <Text
                    style={[
                      styles.miniCopyText,
                      {
                        color: pay.hardCopyAdded
                          ? Palette.jamaGreen
                          : Palette.warning,
                      },
                    ]}>
                    {pay.hardCopyAdded ? 'Copy ✓' : 'Copy Pending'}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.jamaRight}>
                <Text style={styles.jamaAmount}>+{formatINR(pay.amount)}</Text>
                <Pressable onPress={() => handleDeletePayment(pay)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={16} color={Palette.baakiRed} />
                </Pressable>
              </View>
            </View>
          ))}

          {generalApplied > 0 && (
            <View style={styles.jamaRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.jamaMode}>General Account Jama (Auto Applied)</Text>
                <Text style={styles.jamaSub}>FIFO adjustment from unlinked payments</Text>
              </View>
              <Text style={styles.jamaAmount}>+{formatINR(generalApplied)}</Text>
            </View>
          )}

          {sale.oldExchangeAmount === 0 &&
            sale.initialPaid === 0 &&
            linkedPayments.length === 0 &&
            generalApplied === 0 && (
              <Text style={styles.emptyJama}>Is bill par abhi tak koi jama nahi hua hai.</Text>
            )}

          <View style={styles.totalFooter}>
            <Text style={styles.totalFooterLabel}>Updated Baaki</Text>
            <Text
              style={[
                styles.totalFooterVal,
                liveBaaki > 0 ? styles.redText : styles.greenText,
              ]}>
              {formatINR(liveBaaki)}
            </Text>
          </View>
        </View>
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
    backgroundColor: Palette.ivoryBg,
    gap: 6,
  },
  emptyTitle: {
    ...Typography.subtitle,
    color: Palette.textPrimary,
  },
  emptySub: {
    ...Typography.caption,
  },
  headerIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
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
  metaTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  dateText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  topBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  billRefBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.maroonTint,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  billRefText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.maroon,
  },
  countBadge: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.goldDark,
  },
  customerStrip: {
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
  },
  customerName: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.maroon,
  },
  customerSub: {
    fontSize: 12.5,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  metricStrip: {
    flexDirection: 'row',
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
  },
  metricBox: {
    flex: 1,
    alignItems: 'center',
  },
  metricDivider: {
    width: 1,
    backgroundColor: Palette.divider,
  },
  metricLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.textMuted,
    textTransform: 'uppercase',
  },
  metricVal: {
    fontSize: 15.5,
    fontWeight: '800',
    color: Palette.textPrimary,
    marginTop: 3,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: Radii.md,
    ...Shadows.card,
  },
  jamaBtn: {
    flex: 1.45,
    backgroundColor: Palette.jamaGreen,
  },
  editBtn: {
    flex: 0.72,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.maroon,
  },
  pdfBtn: {
    flex: 0.95,
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.gold,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.white,
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Palette.maroon,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: Palette.maroon,
  },
  itemLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Palette.divider,
  },
  itemIndex: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Palette.maroonTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemIndexText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.maroon,
  },
  itemLineName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 4,
  },
  goldTag: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  goldTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  neutralTag: {
    backgroundColor: Palette.ivorySurface,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  neutralTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  itemPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  totalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Spacing.md,
    marginTop: 4,
  },
  totalFooterLabel: {
    fontSize: 13.5,
    fontWeight: '800',
    color: Palette.maroon,
  },
  totalFooterVal: {
    fontSize: 18,
    fontWeight: '800',
    color: Palette.maroon,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  infoLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  infoVal: {
    fontSize: 14,
    fontWeight: '800',
  },
  noteBody: {
    fontSize: 12.5,
    color: Palette.textSecondary,
    marginTop: 4,
  },
  jamaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: Palette.divider,
  },
  jamaMode: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  jamaSub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  jamaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  jamaAmount: {
    fontSize: 14.5,
    fontWeight: '800',
    color: Palette.jamaGreen,
  },
  emptyJama: {
    fontSize: 12.5,
    color: Palette.textMuted,
    paddingVertical: Spacing.sm,
  },
  redText: {
    color: Palette.baakiRed,
  },
  greenText: {
    color: Palette.jamaGreen,
  },
  hardCopyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radii.lg,
    padding: Spacing.md,
  },
  hardCopyCardPending: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  hardCopyCardDone: {
    backgroundColor: Palette.jamaGreenTint,
    borderColor: '#B8E0C9',
  },
  hardCopyLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  hardCopyTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  hardCopySub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  hardCopyTogglePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  hardCopyToggleText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.white,
  },
  commitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radii.lg,
    padding: Spacing.md,
  },
  commitBannerOverdue: {
    backgroundColor: Palette.baakiRedTint,
    borderColor: '#F5C2C2',
  },
  commitBannerSoon: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  miniCopyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: Radii.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: 4,
  },
  miniCopyText: {
    fontSize: 10,
    fontWeight: '800',
  },
  byajTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: Spacing.sm,
  },
  byajRulePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  byajRuleCompound: {
    backgroundColor: Palette.goldTint,
    borderColor: Palette.gold,
  },
  byajRuleSimple: {
    backgroundColor: Palette.maroonTint,
    borderColor: Palette.ivoryBorder,
  },
  byajRuleText: {
    fontSize: 10,
    fontWeight: '800',
  },
  byajRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: Palette.divider,
  },
  byajLabel: {
    flex: 1,
    flexShrink: 1,
    fontSize: 13,
    color: Palette.textSecondary,
    fontWeight: '600',
  },
  byajVal: {
    flexShrink: 1,
    maxWidth: '58%',
    textAlign: 'right',
    fontSize: 13.5,
    color: Palette.textPrimary,
    fontWeight: '800',
  },
  byajBreakdownBox: {
    marginTop: Spacing.sm,
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.md,
    padding: Spacing.sm,
    gap: 4,
  },
  byajBreakdownTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.maroon,
    marginBottom: 2,
  },
  byajBreakdownRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  byajBreakdownLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  byajBreakdownVal: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: 11.5,
    color: Palette.textPrimary,
    fontWeight: '600',
  },
  byajTotalBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.ivoryBg,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginTop: Spacing.md,
  },
  byajTotalLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '800',
    color: Palette.maroon,
  },
  byajTotalVal: {
    fontSize: 19,
    fontWeight: '800',
  },
});
