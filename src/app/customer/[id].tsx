import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import { generateAndShareCustomerPdf } from '@/services/exportService';
import {
  CUSTOMER_CATEGORY_OPTIONS,
  Customer,
  CustomerCategory,
  JamaPayment,
  SaleTransaction,
} from '@/types/khata';
import { CUSTOMER_CATEGORY_META, resolveCustomerCategory } from '@/utils/category';
import { confirmAction, showAlert } from '@/utils/dialogs';
import {
  formatAadhaarGrouped,
  formatBillRef,
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  getAllPhones,
  getCommitmentStatus,
  isValidIndianPhone,
  maskAadhaar,
} from '@/utils/format';
import {
  buildUnifiedJamaTimeline,
  computeCustomerTotalsFromLedger,
  computePerBillLiveStatus,
  computeTotalKhataInterest,
  getSaleLineItems,
} from '@/utils/ledger';

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    customers,
    shopProfile,
    subscribeLedgerForCustomer,
    reconcileCustomer,
    removeCustomer,
    updateCustomerCategory,
    clearCustomerDefaulterFlag,
    removeSale,
    removePayment,
    toggleSaleHardCopy,
    togglePaymentHardCopy,
    sendWhatsAppReminder,
    sendSmsReminder,
  } = useShopData();

  const cachedCustomer = customers.find((c) => c.id === id) || null;
  const [customer, setCustomer] = useState<Customer | null>(cachedCustomer);
  const [transactions, setTransactions] = useState<SaleTransaction[]>([]);
  const [payments, setPayments] = useState<JamaPayment[]>([]);
  const [ledgerLoaded, setLedgerLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<'bills' | 'jama'>('bills');
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [showAadhaar, setShowAadhaar] = useState(false);
  const [categoryModalVisible, setCategoryModalVisible] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const [anchorNowMs] = useState(() => Date.now());
  const reconciledKeyRef = useRef<string>('');

  useEffect(() => {
    if (!id) return;
    return subscribeLedgerForCustomer(id, {
      onCustomer: (c) => {
        if (c) setCustomer(c);
      },
      onTransactions: (txs) => {
        setTransactions(txs);
        setLedgerLoaded(true);
      },
      onPayments: (pays) => {
        setPayments(pays);
        setLedgerLoaded(true);
      },
    });
  }, [id, subscribeLedgerForCustomer]);

  const liveTotals = useMemo(
    () => computeCustomerTotalsFromLedger(transactions, payments),
    [transactions, payments]
  );

  // Use real-time computed totals once ledger streams in, falling back to customer doc
  const displayBilled = ledgerLoaded ? liveTotals.totalBilled : customer?.totalBilled ?? 0;
  const displayPaid = ledgerLoaded ? liveTotals.totalPaid : customer?.totalPaid ?? 0;
  const displayBaaki = ledgerLoaded ? liveTotals.balanceDue : customer?.balanceDue ?? 0;

  // Auto-sync older Firestore customer summaries to the Original Bill + Exchange-as-Jama formula
  useEffect(() => {
    if (!customer || !ledgerLoaded) return;
    if (
      Math.abs(customer.totalBilled - liveTotals.totalBilled) > 0.01 ||
      Math.abs(customer.totalPaid - liveTotals.totalPaid) > 0.01 ||
      Math.abs(customer.balanceDue - liveTotals.balanceDue) > 0.01
    ) {
      const key = `${customer.id}:${liveTotals.totalBilled}:${liveTotals.totalPaid}`;
      if (reconciledKeyRef.current !== key) {
        reconciledKeyRef.current = key;
        void reconcileCustomer(customer.id);
      }
    }
  }, [customer, ledgerLoaded, liveTotals, reconcileCustomer]);

  const perBillStatus = useMemo(
    () => computePerBillLiveStatus(transactions, payments),
    [transactions, payments]
  );

  const khataInterest = useMemo(
    () => computeTotalKhataInterest(transactions, payments, anchorNowMs),
    [transactions, payments, anchorNowMs]
  );

  const jamaTimeline = useMemo(
    () => buildUnifiedJamaTimeline(transactions, payments),
    [transactions, payments]
  );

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

  const handleCall = (specificPhone?: string) => {
    const target =
      specificPhone || getAllPhones(customer).find((p) => isValidIndianPhone(p)) || '';
    if (!isValidIndianPhone(target)) {
      showAlert('Phone Missing', 'Is grahak ka phone number add karein.');
      return;
    }
    void Linking.openURL(`tel:+91${target}`);
  };

  const handleWhatsApp = () => {
    void sendWhatsAppReminder(
      {
        ...customer,
        totalBilled: displayBilled,
        totalPaid: displayPaid,
        balanceDue: displayBaaki,
      },
      {
        latestItemOverride: latestSaleLabel,
        interestAmount: khataInterest.totalInterest,
        onMissingPhone: () =>
          router.push({ pathname: '/customer/new', params: { editId: customer.id } }),
      }
    );
  };

  const handleSms = () => {
    void sendSmsReminder(
      {
        ...customer,
        totalBilled: displayBilled,
        totalPaid: displayPaid,
        balanceDue: displayBaaki,
      },
      {
        latestItemOverride: latestSaleLabel,
        interestAmount: khataInterest.totalInterest,
        onMissingPhone: () =>
          router.push({ pathname: '/customer/new', params: { editId: customer.id } }),
      }
    );
  };

  const handlePdfSlip = async () => {
    setGeneratingPdf(true);
    try {
      await generateAndShareCustomerPdf(customer, transactions, payments, shopProfile);
    } catch (err) {
      showAlert('PDF Error', err instanceof Error ? err.message : 'Could not generate PDF');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleDeleteCustomer = () => {
    confirmAction({
      title: 'Are you sure?',
      message: `Customer "${customer.name}" aur unka poora Saman + Jama hisab permanently delete ho jayega aur wapas recover nahi hoga.`,
      confirmText: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        try {
          await removeCustomer(customer.id);
          router.replace('/(tabs)/khata');
        } catch (err) {
          showAlert('Delete Error', err instanceof Error ? err.message : 'Failed');
        }
      },
    });
  };

  const handleDeleteSale = (tx: SaleTransaction) => {
    confirmAction({
      title: 'Are you sure?',
      message: `Item "${tx.itemName}" (${formatINR(tx.totalAmount)}) permanently delete ho jayega. Baaki hisab automatic recalculate hoga.`,
      confirmText: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        try {
          await removeSale(customer.id, tx.id);
        } catch (err) {
          showAlert('Error', err instanceof Error ? err.message : 'Delete failed');
        }
      },
    });
  };

  const handleDeletePayment = (pay: JamaPayment) => {
    confirmAction({
      title: 'Are you sure?',
      message: `Jama entry ${formatINR(pay.amount)} (${formatDateDDMMMYYYY(pay.date)}) permanently delete ho jayegi. Baaki balance automatic update hoga.`,
      confirmText: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        try {
          await removePayment(customer.id, pay.id);
        } catch (err) {
          showAlert('Error', err instanceof Error ? err.message : 'Delete failed');
        }
      },
    });
  };

  const handleToggleSaleHardCopy = async (tx: SaleTransaction) => {
    try {
      await toggleSaleHardCopy(customer.id, tx.id, !tx.hardCopyAdded);
    } catch (err) {
      showAlert('Update Error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleTogglePaymentHardCopy = async (pay: JamaPayment) => {
    try {
      await togglePaymentHardCopy(customer.id, pay.id, !pay.hardCopyAdded);
    } catch (err) {
      showAlert('Update Error', err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleSetCategory = async (manualCategory: CustomerCategory | null) => {
    setSavingCategory(true);
    try {
      await updateCustomerCategory(customer.id, manualCategory);
      setCustomer((prev) => (prev ? { ...prev, manualCategory } : prev));
      setCategoryModalVisible(false);
    } catch (err) {
      showAlert('Update Error', err instanceof Error ? err.message : 'Failed');
    } finally {
      setSavingCategory(false);
    }
  };

  const headerCommitment = getCommitmentStatus(
    customer.nextCommitmentDate,
    displayBaaki,
    anchorNowMs
  );
  const handleResetDefaulterFlag = () => {
    confirmAction({
      title: 'Defaulter History Hatayein?',
      message: `Kya "${customer.name}" ka Sticky D (Defaulter) flag reset karna hai? Ye sirf tab karein jab galti se purani date darj ho gayi ho.`,
      confirmText: 'Reset Flag',
      destructive: true,
      onConfirm: async () => {
        try {
          await clearCustomerDefaulterFlag(customer.id);
          setCustomer((prev) => (prev ? { ...prev, hasEverDefaulted: false } : prev));
          setCategoryModalVisible(false);
        } catch (err) {
          showAlert('Error', err instanceof Error ? err.message : 'Failed');
        }
      },
    });
  };

  const resolvedCategory = resolveCustomerCategory(
    {
      balanceDue: displayBaaki,
      lastTransactionDate: customer.lastTransactionDate,
      oldestUnpaidBillDate: customer.oldestUnpaidBillDate,
      hasEverDefaulted: customer.hasEverDefaulted,
      nextCommitmentDate: customer.nextCommitmentDate,
      manualCategory: customer.manualCategory,
    },
    anchorNowMs
  );
  const catMeta = CUSTOMER_CATEGORY_META[resolvedCategory.category];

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
              <Pressable
                onPress={() => setCategoryModalVisible(true)}
                style={[
                  styles.categoryPill,
                  { backgroundColor: catMeta.bgColor, borderColor: catMeta.borderColor },
                ]}>
                <Text style={[styles.categoryPillText, { color: catMeta.color }]}>
                  {catMeta.fullLabel} • {resolvedCategory.isManual ? 'Manual' : 'Auto'}
                </Text>
                <Ionicons name="chevron-down" size={12} color={catMeta.color} />
              </Pressable>
              <Text style={styles.categoryReason}>{resolvedCategory.reason}</Text>
              <Text style={styles.fatherText}>
                {formatCustomerRelation(customer)}
              </Text>
              <View style={styles.badgeRow}>
                <View style={styles.villageBadge}>
                  <Ionicons name="location" size={12} color={Palette.maroon} />
                  <Text style={styles.villageText}>
                    {customer.village || '-'}
                    {customer.paraMohalla ? ` • ${customer.paraMohalla}` : ''}
                  </Text>
                </View>
                {getAllPhones(customer).length > 0 ? (
                  <View style={styles.phonesWrap}>
                    {getAllPhones(customer).map((p, idx) => (
                      <Pressable
                        key={p}
                        onPress={() => handleCall(p)}
                        style={styles.phoneChip}
                        hitSlop={4}>
                        <Ionicons name="call-outline" size={11} color={Palette.maroon} />
                        <Text style={styles.phoneChipText}>
                          +91 {p}
                          {idx === 0 && getAllPhones(customer).length > 1 ? ' (Main)' : ''}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.phoneMissing}>No phone saved</Text>
                )}
              </View>
              {customer.landmark ? (
                <Text style={styles.fatherText}>
                  Ghar ke paas: {customer.landmark}
                </Text>
              ) : null}
              {customer.aadhaarNo ? (
                <Pressable
                  onPress={() => setShowAadhaar((v) => !v)}
                  style={styles.aadhaarRow}
                  hitSlop={6}>
                  <Ionicons name="card-outline" size={13} color={Palette.maroon} />
                  <Text style={styles.aadhaarText}>
                    Aadhaar: {showAadhaar ? formatAadhaarGrouped(customer.aadhaarNo) : maskAadhaar(customer.aadhaarNo)}
                  </Text>
                  <Ionicons
                    name={showAadhaar ? 'eye-off-outline' : 'eye-outline'}
                    size={13}
                    color={Palette.textSecondary}
                  />
                </Pressable>
              ) : null}
              {headerCommitment && customer.nextCommitmentDate ? (
                <View
                  style={[
                    styles.headerCommitBadge,
                    headerCommitment.kind === 'OVERDUE'
                      ? styles.commitBadgeOverdue
                      : styles.commitBadgeSoon,
                  ]}>
                  <Ionicons
                    name={headerCommitment.kind === 'OVERDUE' ? 'alert-circle' : 'calendar'}
                    size={13}
                    color={
                      headerCommitment.kind === 'OVERDUE'
                        ? Palette.baakiRed
                        : Palette.warning
                    }
                  />
                  <Text
                    style={[
                      styles.headerCommitText,
                      {
                        color:
                          headerCommitment.kind === 'OVERDUE'
                            ? Palette.baakiRed
                            : Palette.warning,
                      },
                    ]}>
                    Vaada: {formatDateDDMMMYYYY(customer.nextCommitmentDate)} •{' '}
                    {headerCommitment.label}
                    {customer.commitmentNote ? ` (${customer.commitmentNote})` : ''}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.contactBtns}>
              <Pressable onPress={() => handleCall()} style={styles.iconCircleBtn}>
                <Ionicons name="call" size={18} color={Palette.maroon} />
              </Pressable>
              <Pressable onPress={handleSms} style={styles.iconCircleBtn}>
                <Ionicons name="chatbubble-ellipses-outline" size={17} color={Palette.maroon} />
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
              <Text style={styles.metricVal}>{formatINR(displayBilled)}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Total Jama</Text>
              <Text style={[styles.metricVal, styles.greenText]}>
                {formatINR(displayPaid)}
              </Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Net Baaki</Text>
              <Text
                style={[
                  styles.metricVal,
                  displayBaaki > 0 ? styles.redText : styles.greenText,
                ]}>
                {formatINR(displayBaaki)}
              </Text>
            </View>
          </View>

          {khataInterest.totalInterest > 0 && (
            <View style={styles.interestBanner}>
              <Ionicons name="trending-up-outline" size={14} color={Palette.goldDark} />
              <Text style={styles.interestBannerText}>
                Live Byaj: +{formatINR(khataInterest.totalInterest)} • Total w/ Byaj:{' '}
                <Text style={{ color: Palette.baakiRed, fontWeight: '800' }}>
                  {formatINR(displayBaaki + khataInterest.totalInterest)}
                </Text>
              </Text>
            </View>
          )}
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
              Jama History ({jamaTimeline.length})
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
            transactions.map((tx) => {
              const billStatus = perBillStatus.get(tx.id);
              const billItems = getSaleLineItems(tx);
              const totalJamaOnBill =
                billStatus?.totalJamaOnBill ?? tx.initialPaid + tx.oldExchangeAmount;
              const liveBaaki =
                billStatus?.liveBaaki ??
                tx.totalAmount - (tx.initialPaid + tx.oldExchangeAmount);

              return (
                <Pressable
                  key={tx.id}
                  onPress={() =>
                    router.push({
                      pathname: '/transaction/[txId]',
                      params: { txId: tx.id, customerId: customer.id },
                    })
                  }
                  style={({ pressed }) => [
                    styles.ledgerCard,
                    pressed && { opacity: 0.92 },
                  ]}>
                  <View style={styles.ledgerTop}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.dateRefRow}>
                        <Text style={styles.ledgerDate}>{formatDateDDMMMYYYY(tx.date)}</Text>
                        {formatBillRef(tx.billBookNo, tx.billNo) ? (
                          <View style={styles.billRefBadge}>
                            <Ionicons name="book-outline" size={11} color={Palette.maroon} />
                            <Text style={styles.billRefBadgeText}>
                              {formatBillRef(tx.billBookNo, tx.billNo)}
                            </Text>
                          </View>
                        ) : null}
                        {billItems.length > 1 ? (
                          <View style={styles.itemCountBadge}>
                            <Text style={styles.itemCountBadgeText}>
                              {billItems.length} Saman
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.itemTitle}>{tx.itemName}</Text>
                    </View>
                    <View style={styles.cardIcons}>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          router.push({
                            pathname: '/transaction/add',
                            params: { customerId: customer.id, txId: tx.id },
                          });
                        }}
                        hitSlop={8}>
                        <Ionicons name="create-outline" size={18} color={Palette.maroon} />
                      </Pressable>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          handleDeleteSale(tx);
                        }}
                        hitSlop={8}>
                        <Ionicons name="trash-outline" size={18} color={Palette.baakiRed} />
                      </Pressable>
                    </View>
                  </View>

                  {billItems.length > 1 && (
                    <View style={styles.multiItemsPreview}>
                      {billItems.slice(0, 3).map((it, i) => (
                        <View key={`${i}-${it.name}`} style={styles.multiItemLine}>
                          <Text style={styles.multiItemName} numberOfLines={1}>
                            • {it.name}
                          </Text>
                          <Text style={styles.multiItemPrice}>{formatINR(it.price)}</Text>
                        </View>
                      ))}
                      {billItems.length > 3 ? (
                        <Text style={styles.moreItemsHint}>
                          +{billItems.length - 3} more items — tap for full detail
                        </Text>
                      ) : null}
                    </View>
                  )}

                  {(tx.metalPurity ||
                    tx.weightGrams ||
                    (tx.discountAmount ?? 0) > 0 ||
                    tx.oldExchangeAmount > 0 ||
                    (tx.interestEnabled && (tx.interestRateMonthly ?? 0) > 0)) && (
                    <View style={styles.badgesWrap}>
                      {tx.metalPurity && billItems.length === 1 && (
                        <View style={styles.goldTag}>
                          <Text style={styles.goldTagText}>{tx.metalPurity}</Text>
                        </View>
                      )}
                      {tx.weightGrams !== null && (
                        <View style={styles.neutralTag}>
                          <Text style={styles.neutralTagText}>{tx.weightGrams} g</Text>
                        </View>
                      )}
                      {(tx.discountAmount ?? 0) > 0 && (
                        <View style={styles.discountTag}>
                          <Text style={styles.discountTagText}>
                            Disc: -{formatINR(tx.discountAmount ?? 0)}
                          </Text>
                        </View>
                      )}
                      {tx.oldExchangeAmount > 0 && (
                        <View style={styles.exchangeTag}>
                          <Text style={styles.exchangeTagText}>
                            Old Exch (Jama): +{formatINR(tx.oldExchangeAmount)}
                          </Text>
                        </View>
                      )}
                      {tx.interestEnabled && (tx.interestRateMonthly ?? 0) > 0 && (() => {
                        const bi = khataInterest.byTxId.get(tx.id);
                        return (
                          <View style={styles.goldTag}>
                            <Text style={styles.goldTagText}>
                              Byaj: {tx.interestRateMonthly}%/mo
                              {bi && bi.interestAmount > 0
                                ? ` (+${formatINR(bi.interestAmount)})`
                                : ''}
                            </Text>
                          </View>
                        );
                      })()}
                    </View>
                  )}

                  {tx.oldExchangeDetails ? (
                    <Text style={styles.noteLine}>Exchange: {tx.oldExchangeDetails}</Text>
                  ) : null}
                  {tx.notes ? <Text style={styles.noteLine}>Note: {tx.notes}</Text> : null}

                  <View style={styles.statusActionRow}>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        void handleToggleSaleHardCopy(tx);
                      }}
                      style={[
                        styles.hardCopyPill,
                        tx.hardCopyAdded
                          ? styles.hardCopyPillDone
                          : styles.hardCopyPillPending,
                      ]}>
                      <Ionicons
                        name={tx.hardCopyAdded ? 'checkmark-circle' : 'book-outline'}
                        size={12}
                        color={tx.hardCopyAdded ? Palette.jamaGreen : Palette.warning}
                      />
                      <Text
                        style={[
                          styles.hardCopyPillText,
                          {
                            color: tx.hardCopyAdded
                              ? Palette.jamaGreen
                              : Palette.warning,
                          },
                        ]}>
                        {tx.hardCopyAdded ? 'Hard Copy ✓ Done' : 'Hard Copy Pending'}
                      </Text>
                    </Pressable>

                    {tx.commitmentDate && liveBaaki > 0 ? (() => {
                      const cs = getCommitmentStatus(tx.commitmentDate, liveBaaki);
                      const isOverdue = cs?.kind === 'OVERDUE';
                      return (
                        <View
                          style={[
                            styles.billCommitPill,
                            isOverdue
                              ? styles.commitBadgeOverdue
                              : styles.commitBadgeSoon,
                          ]}>
                          <Ionicons
                            name={isOverdue ? 'alert-circle' : 'time-outline'}
                            size={11}
                            color={isOverdue ? Palette.baakiRed : Palette.warning}
                          />
                          <Text
                            style={[
                              styles.billCommitText,
                              {
                                color: isOverdue
                                  ? Palette.baakiRed
                                  : Palette.warning,
                              },
                            ]}>
                            Vaada: {formatDateDDMMMYYYY(tx.commitmentDate)}
                            {cs ? ` (${cs.label})` : ''}
                          </Text>
                        </View>
                      );
                    })() : null}
                  </View>

                  <View style={styles.txNumbersRow}>
                    <View>
                      <Text style={styles.txNumLabel}>Total Bill</Text>
                      <Text style={styles.txNumVal}>{formatINR(tx.totalAmount)}</Text>
                    </View>
                    <View>
                      <Text style={styles.txNumLabel}>Total Jama</Text>
                      <Text style={[styles.txNumVal, styles.greenText]}>
                        {formatINR(totalJamaOnBill)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.txNumLabel}>Updated Baaki</Text>
                      <Text
                        style={[
                          styles.txNumVal,
                          liveBaaki > 0 ? styles.redText : styles.greenText,
                        ]}>
                        {formatINR(liveBaaki)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.viewDetailRow}>
                    <Text style={styles.viewDetailText}>Poora Detail Dekhein</Text>
                    <Ionicons name="chevron-forward" size={14} color={Palette.maroon} />
                  </View>
                </Pressable>
              );
            })
          )
        ) : jamaTimeline.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="cash-outline" size={34} color={Palette.jamaGreen} />
            <Text style={styles.emptyTitle}>Koi Jama Entry Nahi</Text>
            <Text style={styles.emptySub}>
              Installments darj karne ke liye `+ Paisa Jama` par tap karein.
            </Text>
          </View>
        ) : (
          jamaTimeline.map((entry) => (
            <View key={entry.id} style={styles.ledgerCard}>
              <View style={styles.ledgerTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.ledgerDate}>{formatDateDDMMMYYYY(entry.date)}</Text>
                  <View style={styles.jamaTitleRow}>
                    <Text style={styles.jamaAmount}>{formatINR(entry.amount)}</Text>
                    <View style={styles.modeTag}>
                      <Text style={styles.modeTagText}>{entry.modeLabel}</Text>
                    </View>
                  </View>
                </View>
                {entry.payment ? (
                  <View style={styles.cardIcons}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/payment/add',
                          params: { customerId: customer.id, paymentId: entry.payment!.id },
                        })
                      }
                      hitSlop={8}>
                      <Ionicons name="create-outline" size={18} color={Palette.maroon} />
                    </Pressable>
                    <Pressable onPress={() => handleDeletePayment(entry.payment!)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={18} color={Palette.baakiRed} />
                    </Pressable>
                  </View>
                ) : null}
              </View>

              <Text style={styles.linkedBillText}>{entry.detail}</Text>

              {entry.payment ? (
                <View style={styles.statusActionRow}>
                  <Pressable
                    onPress={() => void handleTogglePaymentHardCopy(entry.payment!)}
                    style={[
                      styles.hardCopyPill,
                      entry.payment.hardCopyAdded
                        ? styles.hardCopyPillDone
                        : styles.hardCopyPillPending,
                    ]}>
                    <Ionicons
                      name={
                        entry.payment.hardCopyAdded ? 'checkmark-circle' : 'book-outline'
                      }
                      size={12}
                      color={
                        entry.payment.hardCopyAdded
                          ? Palette.jamaGreen
                          : Palette.warning
                      }
                    />
                    <Text
                      style={[
                        styles.hardCopyPillText,
                        {
                          color: entry.payment.hardCopyAdded
                            ? Palette.jamaGreen
                            : Palette.warning,
                        },
                      ]}>
                      {entry.payment.hardCopyAdded
                        ? 'Hard Copy ✓ Done'
                        : 'Hard Copy Pending'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.runningRow}>
                <Text style={styles.runningLabel}>Updated Baaki after this Jama:</Text>
                <Text
                  style={[
                    styles.runningVal,
                    entry.runningBaakiAfter > 0 ? styles.redText : styles.greenText,
                  ]}>
                  {formatINR(entry.runningBaakiAfter)}
                </Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Manual / Auto Category Selector Modal */}
      <Modal
        visible={categoryModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCategoryModalVisible(false)}>
        <View style={styles.catModalBackdrop}>
          <View style={styles.catModalSheet}>
            <View style={styles.catModalHeader}>
              <View>
                <Text style={styles.catModalTitle}>Customer Category (A / B / C / D)</Text>
                <Text style={styles.catModalSub}>
                  Default Auto rehta hai — zaroorat ho toh manually override karein
                </Text>
              </View>
              <Pressable onPress={() => setCategoryModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={24} color={Palette.textPrimary} />
              </Pressable>
            </View>

            <Pressable
              disabled={savingCategory}
              onPress={() => void handleSetCategory(null)}
              style={[
                styles.catOptionCard,
                !resolvedCategory.isManual && styles.catOptionActive,
              ]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.catOptionTitle}>
                  Auto (Recommended) → {resolvedCategory.autoCategory} •{' '}
                  {CUSTOMER_CATEGORY_META[resolvedCategory.autoCategory].shortLabel}
                </Text>
                <Text style={styles.catOptionSub}>
                  Sabse purane unpaid bill ke hisab se (ek baar D banne par clear hone par bhi D rahega)
                </Text>
              </View>
              {!resolvedCategory.isManual && (
                <Ionicons name="checkmark-circle" size={20} color={Palette.maroon} />
              )}
            </Pressable>

            {customer.hasEverDefaulted && (
              <View style={styles.stickyWarnBox}>
                <Ionicons name="warning-outline" size={16} color={Palette.baakiRed} />
                <Text style={styles.stickyWarnText}>
                  Sticky Defaulter Record Active: Hisab clear hone par bhi Auto category D hi rahegi taaki future mein yaad rahe.
                </Text>
              </View>
            )}

            {CUSTOMER_CATEGORY_OPTIONS.map((code) => {
              const meta = CUSTOMER_CATEGORY_META[code];
              const active = resolvedCategory.isManual && resolvedCategory.category === code;
              return (
                <Pressable
                  key={code}
                  disabled={savingCategory}
                  onPress={() => void handleSetCategory(code)}
                  style={[
                    styles.catOptionCard,
                    { backgroundColor: meta.bgColor, borderColor: active ? meta.color : meta.borderColor },
                    active && { borderWidth: 2 },
                  ]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.catOptionTitle, { color: meta.color }]}>
                      {meta.fullLabel} (Manual)
                    </Text>
                    <Text style={styles.catOptionSub}>{meta.description}</Text>
                  </View>
                  {active && <Ionicons name="checkmark-circle" size={20} color={meta.color} />}
                </Pressable>
              );
            })}

            {customer.hasEverDefaulted && (
              <Pressable
                onPress={handleResetDefaulterFlag}
                style={styles.resetFlagBtn}>
                <Ionicons name="refresh-outline" size={16} color={Palette.baakiRed} />
                <Text style={styles.resetFlagText}>
                  Reset Defaulter History (Sirf galti se D hua ho toh)
                </Text>
              </Pressable>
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
  dateRefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  billRefBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Palette.maroonTint,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  billRefBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.maroon,
  },
  itemCountBadge: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  itemCountBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  multiItemsPreview: {
    marginTop: Spacing.xs,
    backgroundColor: Palette.ivoryBg,
    borderRadius: Radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 3,
  },
  multiItemLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  multiItemName: {
    flex: 1,
    fontSize: 12,
    color: Palette.textSecondary,
  },
  multiItemPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  moreItemsHint: {
    fontSize: 11,
    color: Palette.maroon,
    fontWeight: '600',
    marginTop: 2,
  },
  viewDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
    marginTop: Spacing.sm,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: Palette.divider,
  },
  viewDetailText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.maroon,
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
  discountTag: {
    backgroundColor: Palette.jamaGreenTint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  discountTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.jamaGreen,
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
  headerCommitBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: Radii.md,
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginTop: Spacing.xs,
    alignSelf: 'flex-start',
  },
  commitBadgeOverdue: {
    backgroundColor: Palette.baakiRedTint,
    borderColor: '#F5C2C2',
  },
  commitBadgeSoon: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  headerCommitText: {
    fontSize: 11.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  statusActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.sm,
  },
  hardCopyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  hardCopyPillPending: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  hardCopyPillDone: {
    backgroundColor: Palette.jamaGreenTint,
    borderColor: '#B8E0C9',
  },
  hardCopyPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  billCommitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  billCommitText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  aadhaarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  aadhaarText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  phonesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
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
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: Radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginTop: 4,
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  categoryReason: {
    fontSize: 11,
    color: Palette.textMuted,
    marginTop: 2,
    marginBottom: 2,
  },
  catModalBackdrop: {
    flex: 1,
    backgroundColor: Palette.overlay,
    justifyContent: 'flex-end',
  },
  catModalSheet: {
    backgroundColor: Palette.ivoryBg,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.sm,
  },
  catModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.ivoryBorder,
  },
  catModalTitle: {
    ...Typography.subtitle,
    color: Palette.maroon,
  },
  catModalSub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  catOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    padding: Spacing.md,
  },
  catOptionActive: {
    borderColor: Palette.maroon,
    borderWidth: 2,
  },
  catOptionTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: Palette.textPrimary,
  },
  catOptionSub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  stickyWarnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: Palette.baakiRedTint,
    borderWidth: 1,
    borderColor: '#F5C2C2',
    borderRadius: Radii.md,
    padding: Spacing.sm,
  },
  stickyWarnText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.baakiRed,
    lineHeight: 16,
  },
  resetFlagBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 4,
    paddingVertical: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: '#F5C2C2',
    backgroundColor: Palette.white,
  },
  resetFlagText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.baakiRed,
  },
  interestBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: Spacing.sm,
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 7,
  },
  interestBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.maroon,
    textAlign: 'center',
    flexShrink: 1,
  },
});
