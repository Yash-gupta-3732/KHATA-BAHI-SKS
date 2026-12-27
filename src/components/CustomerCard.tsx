import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Palette, Radii, Shadows, Spacing, Typography } from '@/constants/theme';
import { Customer } from '@/types/khata';
import { CUSTOMER_CATEGORY_META, resolveCustomerCategory } from '@/utils/category';
import {
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  getAllPhones,
  getCommitmentStatus,
} from '@/utils/format';

interface CustomerCardProps {
  customer: Customer;
  onPress: () => void;
  onWhatsAppPress: () => void;
  onSmsPress?: () => void;
}

export const CustomerCard = React.memo(function CustomerCard({
  customer,
  onPress,
  onWhatsAppPress,
  onSmsPress,
}: CustomerCardProps) {
  const [anchorNowMs] = useState(() => Date.now());
  const isBaaki = customer.balanceDue > 0;
  const allPhones = getAllPhones(customer);
  const hasPhone = allPhones.some((p) => p.length === 10);
  const commitment = getCommitmentStatus(
    customer.nextCommitmentDate,
    customer.balanceDue,
    anchorNowMs
  );
  const resolvedCategory = resolveCustomerCategory(customer, anchorNowMs);
  const catMeta = CUSTOMER_CATEGORY_META[resolvedCategory.category];
  const pendingHardCopy = customer.pendingHardCopyCount ?? 0;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
      <View style={styles.topRow}>
        <View style={styles.identityCol}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {customer.name}
            </Text>
            <View
              style={[
                styles.catBadge,
                { backgroundColor: catMeta.bgColor, borderColor: catMeta.borderColor },
              ]}>
              <Text style={[styles.catBadgeText, { color: catMeta.color }]}>
                {catMeta.code}
                {resolvedCategory.isManual ? '*' : ''}
              </Text>
            </View>
          </View>
          {customer.fatherName ? (
            <Text style={styles.fatherName} numberOfLines={1}>
              {formatCustomerRelation(customer)}
            </Text>
          ) : null}

          <View style={styles.badgesRow}>
            {customer.village ? (
              <View style={styles.villageBadge}>
                <Ionicons name="location-outline" size={11} color={Palette.maroon} />
                <Text style={styles.villageText}>
                  {customer.village}
                  {customer.paraMohalla ? ` • ${customer.paraMohalla}` : ''}
                </Text>
              </View>
            ) : null}
            {customer.metalsPurchased.map((metal) => (
              <View key={metal} style={styles.metalBadge}>
                <Text style={styles.metalText}>{metal}</Text>
              </View>
            ))}
            {commitment && (
              <View
                style={[
                  styles.commitmentBadge,
                  commitment.kind === 'OVERDUE'
                    ? styles.commitmentOverdue
                    : styles.commitmentSoon,
                ]}>
                <Ionicons
                  name={commitment.kind === 'OVERDUE' ? 'alert-circle' : 'time'}
                  size={11}
                  color={commitment.kind === 'OVERDUE' ? Palette.baakiRed : Palette.warning}
                />
                <Text
                  style={[
                    styles.commitmentText,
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
            {pendingHardCopy > 0 && (
              <View style={styles.hardCopyBadge}>
                <Ionicons name="book-outline" size={11} color={Palette.warning} />
                <Text style={styles.hardCopyText}>
                  Copy: {pendingHardCopy}
                </Text>
              </View>
            )}
          </View>
          {customer.landmark ? (
            <Text style={styles.fatherName} numberOfLines={1}>
              Paas: {customer.landmark}
            </Text>
          ) : null}
        </View>

        <View style={styles.amountCol}>
          <Text style={[styles.baakiLabel, isBaaki ? styles.redText : styles.greenText]}>
            {isBaaki ? 'BAAKI' : 'SETTLED'}
          </Text>
          <Text style={[styles.amountValue, isBaaki ? styles.redText : styles.greenText]}>
            {formatINR(customer.balanceDue)}
          </Text>
        </View>
      </View>

      <View style={styles.divider} />

      <View style={styles.bottomRow}>
        <View style={styles.metaRow}>
          <Ionicons name="time-outline" size={13} color={Palette.textMuted} />
          <Text style={styles.dateText}>
            {formatDateDDMMMYYYY(customer.lastTransactionDate)}
          </Text>
          {customer.latestItemSummary ? (
            <Text style={styles.itemHint} numberOfLines={1}>
              • {customer.latestItemSummary}
            </Text>
          ) : null}
        </View>

        <View style={styles.msgBtnsRow}>
          {onSmsPress && (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onSmsPress();
              }}
              hitSlop={8}
              style={({ pressed }) => [
                styles.smsBtn,
                !hasPhone && styles.whatsappBtnMuted,
                pressed && styles.whatsappBtnPressed,
              ]}>
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={13}
                color={hasPhone ? Palette.maroon : Palette.textMuted}
              />
              <Text style={[styles.smsText, !hasPhone && styles.whatsappTextMuted]}>
                SMS
              </Text>
            </Pressable>
          )}
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onWhatsAppPress();
            }}
            hitSlop={8}
            style={({ pressed }) => [
              styles.whatsappBtn,
              !hasPhone && styles.whatsappBtnMuted,
              pressed && styles.whatsappBtnPressed,
            ]}>
            <Ionicons
              name="logo-whatsapp"
              size={15}
              color={hasPhone ? '#128C7E' : Palette.textMuted}
            />
            <Text style={[styles.whatsappText, !hasPhone && styles.whatsappTextMuted]}>
              {hasPhone ? 'Reminder' : 'Add Ph'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.cardBg,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    ...Shadows.card,
  },
  cardPressed: {
    backgroundColor: '#FFFDF8',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  identityCol: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.textPrimary,
    flexShrink: 1,
  },
  catBadge: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  catBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  fatherName: {
    ...Typography.caption,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: Spacing.sm,
  },
  villageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Palette.maroonTint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  villageText: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.maroon,
  },
  metalBadge: {
    backgroundColor: Palette.goldTint,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: '#EAD79B',
  },
  metalText: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.goldDark,
  },
  amountCol: {
    alignItems: 'flex-end',
  },
  baakiLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  amountValue: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  redText: {
    color: Palette.baakiRed,
  },
  greenText: {
    color: Palette.jamaGreen,
  },
  divider: {
    height: 1,
    backgroundColor: Palette.divider,
    marginVertical: Spacing.sm,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  metaRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateText: {
    fontSize: 12,
    color: Palette.textSecondary,
    fontWeight: '500',
  },
  itemHint: {
    flex: 1,
    fontSize: 11,
    color: Palette.textMuted,
  },
  whatsappBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E8F7F0',
    borderWidth: 1,
    borderColor: '#BDE5CE',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  msgBtnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.maroonTint,
    borderWidth: 1,
    borderColor: Palette.ivoryBorder,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  smsText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.maroon,
  },
  whatsappBtnMuted: {
    backgroundColor: Palette.ivorySurface,
    borderColor: Palette.ivoryBorder,
  },
  whatsappBtnPressed: {
    opacity: 0.75,
  },
  whatsappText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#128C7E',
  },
  whatsappTextMuted: {
    color: Palette.textSecondary,
  },
  commitmentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  commitmentOverdue: {
    backgroundColor: Palette.baakiRedTint,
    borderColor: '#F5C2C2',
  },
  commitmentSoon: {
    backgroundColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  commitmentText: {
    fontSize: 10,
    fontWeight: '800',
  },
  hardCopyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Palette.warningTint,
    borderWidth: 1,
    borderColor: '#F3D29D',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  hardCopyText: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.warning,
  },
});
