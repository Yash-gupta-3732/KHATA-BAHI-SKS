import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { DateField } from '@/components/DateField';
import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { useShopData } from '@/context/ShopDataContext';
import { generateAndShareGirviPdf } from '@/services/exportService';
import { PaymentMode } from '@/types/khata';
import { confirmAction, showAlert } from '@/utils/dialogs';
import {
  formatAadhaarGrouped,
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  getAllPhones,
  getCommitmentStatus,
  isValidIndianPhone,
  maskAadhaar,
  parsePositiveNumber,
} from '@/utils/format';
import {
  calculateGirviInterest,
  getGirviGroupKey,
  getGirviLineItems,
} from '@/utils/girvi';

const RELEASE_MODES: PaymentMode[] = ['Cash', 'UPI', 'Bank Transfer'];

export default function GirviDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    girviEntries,
    shopProfile,
    releaseGirvi,
    reopenGirvi,
    toggleGirviHardCopy,
    removeGirvi,
    sendGirviWhatsAppReminder,
    sendGirviSmsReminder,
  } = useShopData();

  const entry = useMemo(
    () => girviEntries.find((g) => g.id === id) ?? null,
    [girviEntries, id]
  );

  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [showAadhaar, setShowAadhaar] = useState(false);
  const [anchorNowMs] = useState(() => Date.now());
  const [releaseModalVisible, setReleaseModalVisible] = useState(false);
  const [releaseDateMs, setReleaseDateMs] = useState(() => Date.now());
  const [finalPaidText, setFinalPaidText] = useState('');
  const [releaseMode, setReleaseMode] = useState<PaymentMode>('Cash');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [releaseHardCopy, setReleaseHardCopy] = useState(false);
  const [releasing, setReleasing] = useState(false);

  const releaseCalc = useMemo(() => {
    if (!entry) return null;
    return calculateGirviInterest(
      entry.principalAmount,
      entry.interestRateMonthly,
      entry.girviDate,
      releaseDateMs
    );
  }, [entry, releaseDateMs]);

  if (!entry) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Girvi Detail' }} />
        <Ionicons name="shield-outline" size={40} color={Palette.textMuted} />
        <Text style={styles.emptyTitle}>Girvi entry nahi mili</Text>
        <Text style={styles.emptySub}>Ye entry delete ho chuki ho sakti hai.</Text>
      </View>
    );
  }

  const isReleased = entry.status === 'RELEASED';
  const asOfMs = isReleased && entry.releaseDate ? entry.releaseDate : anchorNowMs;
  const calc = calculateGirviInterest(
    entry.principalAmount,
    entry.interestRateMonthly,
    entry.girviDate,
    asOfMs
  );
  const interestDisplay = isReleased
    ? entry.releaseInterestAmount ?? calc.interestAmount
    : calc.interestAmount;
  const totalDisplay = isReleased
    ? entry.releaseTotalPaid ?? calc.totalPayable
    : calc.totalPayable;
  const commitment = isReleased
    ? null
    : getCommitmentStatus(entry.commitmentDate, entry.principalAmount);

  const openReleaseModal = () => {
    const nowMs = Date.now();
    const live = calculateGirviInterest(
      entry.principalAmount,
      entry.interestRateMonthly,
      entry.girviDate,
      nowMs
    );
    setReleaseDateMs(nowMs);
    setFinalPaidText(String(live.totalPayable));
    setReleaseMode('Cash');
    setReleaseNotes('');
    setReleaseHardCopy(Boolean(entry.hardCopyAdded));
    setReleaseModalVisible(true);
  };

  const handleReleaseDateChange = (nextMs: number) => {
    setReleaseDateMs(nextMs);
    const updated = calculateGirviInterest(
      entry.principalAmount,
      entry.interestRateMonthly,
      entry.girviDate,
      nextMs
    );
    setFinalPaidText(String(updated.totalPayable));
  };

  const handleConfirmRelease = async () => {
    const finalAmt = parsePositiveNumber(finalPaidText);
    if (finalAmt <= 0) {
      showAlert('Zaroori', 'Final jama rashi ₹0 se zyada daalein.');
      return;
    }
    setReleasing(true);
    try {
      const interestAtRelease =
        releaseCalc?.interestAmount ?? Math.max(0, finalAmt - entry.principalAmount);
      await releaseGirvi(entry.id, {
        releaseDate: releaseDateMs,
        releaseInterestAmount: interestAtRelease,
        releaseTotalPaid: finalAmt,
        releaseMode,
        releaseNotes: releaseNotes.trim(),
        hardCopyAdded: releaseHardCopy,
      });
      setReleaseModalVisible(false);
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Release failed');
    } finally {
      setReleasing(false);
    }
  };

  const handleReopen = () => {
    confirmAction({
      title: 'Girvi Wapas Active Karein?',
      message: `"${entry.customerName}" ka Girvi record wapas ACTIVE mark ho jayega aur release details clear ho jayengi.`,
      confirmText: 'Wapas Active Karein',
      destructive: false,
      onConfirm: async () => {
        try {
          await reopenGirvi(entry.id);
        } catch (err) {
          showAlert('Error', err instanceof Error ? err.message : 'Failed');
        }
      },
    });
  };

  const handleDelete = () => {
    confirmAction({
      title: 'Are you sure?',
      message: `Girvi entry "${entry.customerName} — ${entry.itemName}" (${formatINR(entry.principalAmount)}) permanently delete ho jayegi.`,
      confirmText: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        try {
          await removeGirvi(entry.id);
          router.back();
        } catch (err) {
          showAlert('Error', err instanceof Error ? err.message : 'Delete failed');
        }
      },
    });
  };

  const handlePdf = async () => {
    setGeneratingPdf(true);
    try {
      await generateAndShareGirviPdf(entry, shopProfile);
    } catch (err) {
      showAlert('PDF Error', err instanceof Error ? err.message : 'Could not generate PDF');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleCall = (specificPhone?: string) => {
    const target =
      specificPhone || getAllPhones(entry).find((p) => isValidIndianPhone(p)) || '';
    if (!isValidIndianPhone(target)) {
      showAlert('Phone Missing', 'Is grahak ka phone number add karein.');
      return;
    }
    void Linking.openURL(`tel:+91${target}`);
  };

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: entry.packetNo ? `Girvi • ${entry.packetNo}` : 'Girvi Detail',
          headerRight: () => (
            <View style={styles.headerIcons}>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/girvi/new', params: { editId: entry.id } })
                }
                hitSlop={8}>
                <Ionicons name="create-outline" size={21} color={Palette.goldLight} />
              </Pressable>
              <Pressable onPress={handleDelete} hitSlop={8}>
                <Ionicons name="trash-outline" size={20} color="#FFB4B4" />
              </Pressable>
            </View>
          ),
        }}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Header Card */}
        <View style={styles.card}>
          <View style={styles.topRow}>
            <View style={{ flex: 1 }}>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusPill,
                    isReleased ? styles.releasedPill : styles.activePill,
                  ]}>
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: isReleased ? Palette.jamaGreen : Palette.warning },
                    ]}>
                    {isReleased ? 'RELEASED (CHHUDA LIYA)' : 'ACTIVE GIRVI'}
                  </Text>
                </View>
                {entry.packetNo ? (
                  <View style={styles.packetPill}>
                    <Text style={styles.packetPillText}>Packet: {entry.packetNo}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.customerName}>{entry.customerName}</Text>
              <Text style={styles.subText}>{formatCustomerRelation(entry)}</Text>
              <Text style={styles.subText}>
                {entry.village || '-'}
                {entry.paraMohalla ? ` • ${entry.paraMohalla}` : ''}
              </Text>
              {getAllPhones(entry).length > 0 && (
                <View style={styles.phonesWrap}>
                  {getAllPhones(entry).map((p, idx) => (
                    <Pressable
                      key={p}
                      onPress={() => handleCall(p)}
                      style={styles.phoneChip}
                      hitSlop={4}>
                      <Ionicons name="call-outline" size={11} color={Palette.maroon} />
                      <Text style={styles.phoneChipText}>
                        +91 {p}
                        {idx === 0 && getAllPhones(entry).length > 1 ? ' (Main)' : ''}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {entry.landmark ? (
                <Text style={styles.subText}>Ghar ke paas: {entry.landmark}</Text>
              ) : null}
              {entry.aadhaarNo ? (
                <Pressable
                  onPress={() => setShowAadhaar((v) => !v)}
                  style={styles.aadhaarRow}
                  hitSlop={6}>
                  <Ionicons name="card-outline" size={13} color={Palette.maroon} />
                  <Text style={styles.aadhaarText}>
                    Aadhaar: {showAadhaar ? formatAadhaarGrouped(entry.aadhaarNo) : maskAadhaar(entry.aadhaarNo)}
                  </Text>
                  <Ionicons
                    name={showAadhaar ? 'eye-off-outline' : 'eye-outline'}
                    size={13}
                    color={Palette.textSecondary}
                  />
                </Pressable>
              ) : null}
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/girvi/customer/[key]',
                    params: { key: encodeURIComponent(getGirviGroupKey(entry)) },
                  })
                }
                style={styles.portfolioLink}
                hitSlop={6}>
                <Ionicons name="folder-open-outline" size={13} color={Palette.maroon} />
                <Text style={styles.portfolioLinkText}>All Girvi Portfolio</Text>
              </Pressable>
            </View>
            <View style={styles.contactBtns}>
              <Pressable onPress={() => handleCall()} style={styles.iconCircle}>
                <Ionicons name="call" size={18} color={Palette.maroon} />
              </Pressable>
            </View>
          </View>

          {commitment && entry.commitmentDate ? (
            <View
              style={[
                styles.commitBanner,
                commitment.kind === 'OVERDUE'
                  ? styles.commitOverdue
                  : styles.commitSoon,
              ]}>
              <Ionicons
                name={commitment.kind === 'OVERDUE' ? 'alert-circle' : 'calendar'}
                size={15}
                color={
                  commitment.kind === 'OVERDUE' ? Palette.baakiRed : Palette.warning
                }
              />
              <Text
                style={[
                  styles.commitBannerText,
                  {
                    color:
                      commitment.kind === 'OVERDUE'
                        ? Palette.baakiRed
                        : Palette.warning,
                  },
                ]}>
                Vaada: {formatDateDDMMMYYYY(entry.commitmentDate)} • {commitment.label}
                {entry.commitmentNote ? ` (${entry.commitmentNote})` : ''}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Interest Calculation Card */}
        <View style={styles.card}>
          <View style={styles.sectionTitleRow}>
            <Text style={[styles.sectionTitle, styles.sectionTitleFlex]}>
              {isReleased ? 'Final Settlement (Paid Full)' : 'Live Byaj Hisab'}
            </Text>
            <View
              style={[
                styles.rulePill,
                calc.isCompounded ? styles.ruleCompound : styles.ruleSimple,
              ]}>
              <Text
                style={[
                  styles.rulePillText,
                  { color: calc.isCompounded ? Palette.goldDark : Palette.maroon },
                ]}>
                {calc.isCompounded ? 'Annual Compound' : 'Simple (≤ 12m)'}
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Original Mool (Principal)</Text>
            <Text style={styles.infoVal}>{formatINR(entry.principalAmount)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Byaj Dar (1 Saal baad Compound)</Text>
            <Text style={styles.infoVal}>{entry.interestRateMonthly}% prati mahina</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Girvi Date (Kis din paisa diya)</Text>
            <Text style={styles.infoVal}>{formatDateDDMMMYYYY(entry.girviDate)}</Text>
          </View>
          {isReleased && entry.releaseDate ? (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Release Date (Kab chhudaya)</Text>
              <Text style={styles.infoVal}>{formatDateDDMMMYYYY(entry.releaseDate)}</Text>
            </View>
          ) : null}
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Samay (Calendar Rule)</Text>
            <Text style={styles.infoVal}>
              {calc.durationLabel}
              {'\n'}→ {calc.billingLabel}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>
              {isReleased ? 'Byaj Paid' : 'Ab tak ka Byaj'}
            </Text>
            <Text style={[styles.infoVal, { color: Palette.goldDark }]}>
              +{formatINR(interestDisplay)}
            </Text>
          </View>
          {!isReleased && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>
                {calc.isCompounded ? 'Current Monthly Byaj' : 'Monthly Byaj'}
              </Text>
              <Text style={styles.infoVal}>
                {formatINR(calc.currentMonthlyInterest)} / mo
              </Text>
            </View>
          )}

          {calc.isCompounded && (
            <View style={styles.breakdownBox}>
              <Text style={styles.breakdownTitle}>
                Salana Compound Breakdown (Har 12 Mahine Baad)
              </Text>
              {calc.yearlyBreakdown.map((yr) => (
                <View key={yr.year} style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>
                    Year {yr.year} ({yr.monthsCharged}m{yr.isCompounded ? ' • Comp.' : ''})
                  </Text>
                  <Text style={styles.breakdownVal}>
                    {formatINR(yr.startPrincipal)} + {formatINR(yr.interestAmount)} ={' '}
                    <Text style={{ fontWeight: '800', color: Palette.maroon }}>
                      {formatINR(yr.endAmount)}
                    </Text>
                  </Text>
                </View>
              ))}
            </View>
          )}

          <View style={styles.totalBox}>
            <Text style={styles.totalLabel}>
              {isReleased ? 'Kul Jama (Ek Baar Mein)' : 'Kul Chhudwane ki Rashi'}
            </Text>
            <Text
              style={[
                styles.totalVal,
                isReleased ? styles.greenText : styles.redText,
              ]}>
              {formatINR(totalDisplay)}
            </Text>
          </View>

          {isReleased && (entry.releaseMode || entry.releaseNotes) ? (
            <Text style={styles.releaseMeta}>
              {entry.releaseMode ? `Mode: ${entry.releaseMode}` : ''}
              {entry.releaseMode && entry.releaseNotes ? ' • ' : ''}
              {entry.releaseNotes || ''}
            </Text>
          ) : null}
        </View>

        {/* Actions */}
        <View style={styles.actionRow}>
          {!isReleased ? (
            <Pressable
              onPress={openReleaseModal}
              style={[styles.actionBtn, styles.releaseBtn]}>
              <Ionicons name="checkmark-done-circle" size={18} color={Palette.white} />
              <Text style={styles.actionBtnText}>Chhudayein (Full Jama)</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={handleReopen}
              style={[styles.actionBtn, styles.reopenBtn]}>
              <Ionicons name="refresh-outline" size={17} color={Palette.maroon} />
              <Text style={styles.reopenBtnText}>Wapas Active</Text>
            </Pressable>
          )}

          <Pressable
            onPress={() =>
              void sendGirviWhatsAppReminder(entry, {
                onMissingPhone: () =>
                  router.push({ pathname: '/girvi/new', params: { editId: entry.id } }),
              })
            }
            accessibilityLabel="Send WhatsApp"
            style={[styles.iconActionBtn, styles.waBtn]}>
            <Ionicons name="logo-whatsapp" size={20} color={Palette.white} />
          </Pressable>

          <Pressable
            onPress={() =>
              void sendGirviSmsReminder(entry, {
                onMissingPhone: () =>
                  router.push({ pathname: '/girvi/new', params: { editId: entry.id } }),
              })
            }
            accessibilityLabel="Send SMS"
            style={[styles.iconActionBtn, styles.smsActionBtn]}>
            <Ionicons name="chatbubble-ellipses-outline" size={19} color={Palette.white} />
          </Pressable>

          <Pressable
            onPress={() => void handlePdf()}
            disabled={generatingPdf}
            style={[styles.actionBtn, styles.pdfBtn]}>
            {generatingPdf ? (
              <ActivityIndicator size="small" color={Palette.maroon} />
            ) : (
              <>
                <Ionicons name="document-text-outline" size={17} color={Palette.maroon} />
                <Text style={styles.reopenBtnText}>Slip</Text>
              </>
            )}
          </Pressable>
        </View>

        {/* Hard Copy Toggle */}
        <Pressable
          onPress={async () => {
            try {
              await toggleGirviHardCopy(entry.id, !entry.hardCopyAdded);
            } catch (err) {
              showAlert('Error', err instanceof Error ? err.message : 'Failed');
            }
          }}
          style={[
            styles.hardCopyCard,
            entry.hardCopyAdded ? styles.copyDone : styles.copyPending,
          ]}>
          <View style={styles.hardCopyLeft}>
            <Ionicons
              name={entry.hardCopyAdded ? 'checkmark-circle' : 'book-outline'}
              size={22}
              color={entry.hardCopyAdded ? Palette.jamaGreen : Palette.warning}
            />
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.hardCopyTitle,
                  { color: entry.hardCopyAdded ? Palette.jamaGreen : Palette.warning },
                ]}>
                {entry.hardCopyAdded
                  ? 'Hard Copy Register: ✓ Done'
                  : 'Hard Copy Register: Pending'}
              </Text>
              <Text style={styles.hardCopySub}>
                Tap karke status toggle karein
              </Text>
            </View>
          </View>
          <View
            style={[
              styles.copyBadge,
              { backgroundColor: entry.hardCopyAdded ? Palette.jamaGreen : Palette.warning },
            ]}>
            <Text style={styles.copyBadgeText}>
              {entry.hardCopyAdded ? 'Done ✓' : 'Mark Done'}
            </Text>
          </View>
        </Pressable>

        {/* Item Card */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            Girvi Saman Vivaran ({getGirviLineItems(entry).length})
          </Text>
          {getGirviLineItems(entry).map((it, idx) => {
            const showPurity =
              it.purity &&
              it.purity.trim().toLowerCase() !== it.metal.trim().toLowerCase();
            return (
              <View key={`${idx}-${it.name}`} style={styles.infoRow}>
                <Text style={styles.infoLabel}>
                  Saman #{idx + 1}: {it.name}
                </Text>
                <Text style={styles.infoVal}>
                  {it.metal}
                  {showPurity ? ` ${it.purity}` : ''}
                  {it.weightGrams ? ` • ${it.weightGrams} g` : ''}
                </Text>
              </View>
            );
          })}
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Kul Weight (Total Vajan)</Text>
            <Text style={styles.infoVal}>
              {entry.weightGrams ? `${entry.weightGrams} g` : '-'}
            </Text>
          </View>
          {entry.notes ? (
            <View style={{ marginTop: 6 }}>
              <Text style={styles.infoLabel}>Notes</Text>
              <Text style={styles.noteBody}>{entry.notes}</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Release / Full Settlement Modal */}
      <Modal
        visible={releaseModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setReleaseModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Girvi Chhudayein (Full Jama)</Text>
              <Pressable onPress={() => setReleaseModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={24} color={Palette.textPrimary} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <DateField
                label="Release / Jama Date"
                valueMs={releaseDateMs}
                onChangeMs={handleReleaseDateChange}
              />

              {releaseCalc && (
                <View style={styles.releasePreview}>
                  <Text style={styles.releasePreviewLine}>
                    Mool: {formatINR(entry.principalAmount)} + Byaj ({releaseCalc.durationLabel} →{' '}
                    {releaseCalc.billingLabel}): {formatINR(releaseCalc.interestAmount)}
                  </Text>
                  <Text style={styles.releasePreviewTotal}>
                    Auto Total: {formatINR(releaseCalc.totalPayable)}
                  </Text>
                </View>
              )}

              <Text style={styles.modalLabel}>Final Jama Rashi (₹)</Text>
              <TextInput
                value={finalPaidText}
                onChangeText={setFinalPaidText}
                keyboardType="decimal-pad"
                placeholder="0"
                style={styles.modalAmountInput}
              />

              <Text style={styles.modalLabel}>Payment Mode</Text>
              <View style={styles.modeRow}>
                {RELEASE_MODES.map((m) => {
                  const active = releaseMode === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setReleaseMode(m)}
                      style={[styles.modeChip, active && styles.modeChipActive]}>
                      <Text style={[styles.modeText, active && styles.modeTextActive]}>
                        {m}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.modalLabel}>Notes (Optional)</Text>
              <TextInput
                value={releaseNotes}
                onChangeText={setReleaseNotes}
                placeholder="e.g., Saman returned to customer"
                placeholderTextColor={Palette.textMuted}
                style={styles.modalInput}
              />

              <Pressable
                onPress={() => setReleaseHardCopy((v) => !v)}
                style={[
                  styles.hardCopyCard,
                  { marginTop: Spacing.md },
                  releaseHardCopy ? styles.copyDone : styles.copyPending,
                ]}>
                <Ionicons
                  name={releaseHardCopy ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={releaseHardCopy ? Palette.jamaGreen : Palette.warning}
                />
                <Text
                  style={[
                    styles.hardCopyTitle,
                    {
                      flex: 1,
                      color: releaseHardCopy ? Palette.jamaGreen : Palette.warning,
                    },
                  ]}>
                  Hard Copy Register Mein Release Likha?
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void handleConfirmRelease()}
                disabled={releasing}
                style={styles.confirmBtn}>
                {releasing ? (
                  <ActivityIndicator color={Palette.white} />
                ) : (
                  <Text style={styles.confirmBtnText}>
                    Confirm Release & Mark Paid Full
                  </Text>
                )}
              </Pressable>
            </ScrollView>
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
    padding: Spacing.xl,
    gap: 6,
    backgroundColor: Palette.ivoryBg,
  },
  emptyTitle: {
    ...Typography.subtitle,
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  activePill: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  releasedPill: {
    backgroundColor: Palette.jamaGreenTint,
    borderColor: '#B8E0C9',
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  packetPill: {
    backgroundColor: Palette.maroonTint,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  packetPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: Palette.maroon,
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
  contactBtns: {
    justifyContent: 'flex-start',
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
  commitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: Radii.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: Spacing.sm,
  },
  commitOverdue: {
    backgroundColor: Palette.baakiRedTint,
    borderColor: '#F5C2C2',
  },
  commitSoon: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  commitBannerText: {
    fontSize: 12,
    fontWeight: '800',
    flex: 1,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.maroon,
    marginBottom: Spacing.sm,
  },
  sectionTitleFlex: {
    flex: 1,
    flexShrink: 1,
    marginBottom: 0,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: Palette.divider,
  },
  infoLabel: {
    flex: 1,
    flexShrink: 1,
    fontSize: 13,
    color: Palette.textSecondary,
    fontWeight: '600',
  },
  infoVal: {
    flexShrink: 1,
    maxWidth: '58%',
    textAlign: 'right',
    fontSize: 13.5,
    color: Palette.textPrimary,
    fontWeight: '800',
  },
  totalBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.ivoryBg,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginTop: Spacing.md,
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: Palette.maroon,
    flex: 1,
  },
  totalVal: {
    fontSize: 21,
    fontWeight: '800',
  },
  releaseMeta: {
    fontSize: 12,
    color: Palette.jamaGreen,
    fontWeight: '600',
    marginTop: Spacing.sm,
  },
  noteBody: {
    fontSize: 13,
    color: Palette.textPrimary,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 13,
    borderRadius: Radii.md,
    ...Shadows.card,
  },
  releaseBtn: {
    flex: 1.6,
    backgroundColor: Palette.jamaGreen,
  },
  reopenBtn: {
    flex: 1.2,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.maroon,
  },
  iconActionBtn: {
    width: 46,
    height: 46,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.card,
  },
  waBtn: {
    backgroundColor: '#128C7E',
  },
  smsActionBtn: {
    backgroundColor: Palette.maroon,
  },
  pdfBtn: {
    flex: 0.7,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.maroon,
  },
  actionBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.white,
  },
  reopenBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.maroon,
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
  copyPending: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  copyDone: {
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
    fontSize: 13,
    fontWeight: '800',
  },
  hardCopySub: {
    fontSize: 11.5,
    color: Palette.textSecondary,
    marginTop: 1,
  },
  copyBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  copyBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: Palette.white,
  },
  redText: {
    color: Palette.baakiRed,
  },
  greenText: {
    color: Palette.jamaGreen,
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
    maxHeight: '88%',
    padding: Spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Palette.ivoryBorder,
    marginBottom: Spacing.sm,
  },
  modalTitle: {
    ...Typography.title,
    fontSize: 19,
    color: Palette.maroon,
  },
  releasePreview: {
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  releasePreviewLine: {
    fontSize: 12.5,
    color: Palette.textPrimary,
    fontWeight: '600',
  },
  releasePreviewTotal: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.maroon,
    marginTop: 3,
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textSecondary,
    marginBottom: 6,
    marginTop: Spacing.sm,
  },
  modalAmountInput: {
    backgroundColor: Palette.jamaGreenTint,
    borderWidth: 1,
    borderColor: '#B8E0C9',
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    fontSize: 21,
    fontWeight: '800',
    color: Palette.jamaGreen,
  },
  modalInput: {
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    fontSize: 14,
    color: Palette.textPrimary,
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  modeChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
  },
  modeChipActive: {
    backgroundColor: Palette.jamaGreen,
    borderColor: Palette.jamaGreen,
  },
  modeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  modeTextActive: {
    color: Palette.white,
  },
  confirmBtn: {
    backgroundColor: Palette.jamaGreen,
    borderRadius: Radii.md,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: Spacing.lg,
    marginBottom: Spacing.md,
    ...Shadows.floating,
  },
  confirmBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: Palette.white,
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
    marginTop: 4,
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
  portfolioLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    alignSelf: 'flex-start',
    backgroundColor: Palette.maroonTint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  portfolioLinkText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.maroon,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: Spacing.sm,
  },
  rulePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  ruleCompound: {
    backgroundColor: Palette.goldTint,
    borderColor: Palette.gold,
  },
  ruleSimple: {
    backgroundColor: Palette.maroonTint,
    borderColor: Palette.ivoryBorder,
  },
  rulePillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  breakdownBox: {
    marginTop: Spacing.sm,
    backgroundColor: Palette.goldTint,
    borderWidth: 1,
    borderColor: Palette.goldLight,
    borderRadius: Radii.md,
    padding: Spacing.sm,
    gap: 4,
  },
  breakdownTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Palette.maroon,
    marginBottom: 2,
  },
  breakdownRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  breakdownLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.textSecondary,
  },
  breakdownVal: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: 11.5,
    color: Palette.textPrimary,
    fontWeight: '600',
  },
});
