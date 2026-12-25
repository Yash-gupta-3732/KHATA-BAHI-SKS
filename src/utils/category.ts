import { Palette } from '@/constants/theme';
import { Customer, CustomerCategory, JamaPayment, SaleTransaction } from '@/types/khata';
import { getCommitmentStatus, startOfDayMs } from '@/utils/format';
import { computePerBillLiveStatus } from '@/utils/ledger';

export interface CustomerCategoryMeta {
  code: CustomerCategory;
  shortLabel: string;
  fullLabel: string;
  description: string;
  color: string;
  bgColor: string;
  borderColor: string;
}

export const CUSTOMER_CATEGORY_META: Record<CustomerCategory, CustomerCategoryMeta> = {
  A: {
    code: 'A',
    shortLabel: 'Trusted',
    fullLabel: 'A • Trusted',
    description: 'Settled (₹0) ya sabse purana unpaid bill ≤ 60 din (kabhi D nahi rahe)',
    color: Palette.jamaGreen,
    bgColor: Palette.jamaGreenTint,
    borderColor: '#B8E0C9',
  },
  B: {
    code: 'B',
    shortLabel: 'Regular',
    fullLabel: 'B • Regular',
    description: 'Sabse purana unpaid bill 61–180 din (2–6 mahine) purana',
    color: Palette.maroon,
    bgColor: Palette.maroonTint,
    borderColor: '#BDD1D8',
  },
  C: {
    code: 'C',
    shortLabel: 'Slow',
    fullLabel: 'C • Slow / Watch',
    description: 'Sabse purana unpaid bill 181–365 din purana ya overdue vaada',
    color: Palette.warning,
    bgColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  D: {
    code: 'D',
    shortLabel: 'Defaulter',
    fullLabel: 'D • Defaulter',
    description: 'Koi bill 1 saal (> 365 din) unpaid raha — clear hone par bhi D rahega',
    color: Palette.baakiRed,
    bgColor: Palette.baakiRedTint,
    borderColor: '#F5C2C2',
  },
};

export interface ResolvedCustomerCategory {
  category: CustomerCategory;
  autoCategory: CustomerCategory;
  isManual: boolean;
  isStickyDefaulted: boolean;
  daysSinceActivity: number;
  reason: string;
}

/**
 * Returns the epoch ms of the oldest bill that still has liveBaaki > 0
 * after linked & FIFO payment allocation, or null if no bill is unpaid.
 */
export function computeOldestUnpaidBillDate(
  sales: SaleTransaction[],
  payments: JamaPayment[]
): number | null {
  if (sales.length === 0) return null;
  const statusMap = computePerBillLiveStatus(sales, payments);
  let oldest: number | null = null;
  for (const s of sales) {
    const liveBaaki = statusMap.get(s.id)?.liveBaaki ?? 0;
    if (liveBaaki > 0) {
      if (oldest === null || s.date < oldest) {
        oldest = s.date;
      }
    }
  }
  return oldest;
}

/**
 * Computes age in days from the customer's oldest unpaid bill date
 * (falling back to lastTransactionDate only for unsynced legacy docs).
 */
export function getAgingReferenceDateMs(
  customer: Pick<Customer, 'oldestUnpaidBillDate' | 'lastTransactionDate'>
): number | null {
  if (customer.oldestUnpaidBillDate !== undefined) {
    return customer.oldestUnpaidBillDate;
  }
  return customer.lastTransactionDate || null;
}

/**
 * Auto-categorizes normal Udhaar customers from their oldest unpaid bill date:
 * - Sticky D: Once a customer ever defaults (hasEverDefaulted = true), they stay D
 *   permanently EVEN AFTER clearing their entire khata (unless manually overridden/reset).
 * - D (Defaulter): Unpaid bill > 365 days (1+ year) old (partial payments do NOT reset it)
 * - C (Slow/Watch): Unpaid bill 181–365 days old OR overdue commitment
 * - B (Regular): Unpaid bill 61–180 days old
 * - A (Trusted): Settled (<= 0) OR oldest unpaid bill <= 60 days old (never defaulted)
 */
export function computeAutoCustomerCategory(
  customer: Pick<
    Customer,
    | 'balanceDue'
    | 'lastTransactionDate'
    | 'oldestUnpaidBillDate'
    | 'hasEverDefaulted'
    | 'nextCommitmentDate'
  >,
  nowMs = Date.now()
): {
  category: CustomerCategory;
  daysSinceActivity: number;
  isStickyDefaulted: boolean;
  reason: string;
} {
  const refDateMs = getAgingReferenceDateMs(customer);
  const daysSinceActivity = refDateMs
    ? Math.max(0, Math.floor((startOfDayMs(nowMs) - startOfDayMs(refDateMs)) / 86_400_000))
    : 0;

  const everDefaulted = Boolean(customer.hasEverDefaulted);

  if (everDefaulted) {
    return {
      category: 'D',
      daysSinceActivity,
      isStickyDefaulted: true,
      reason:
        customer.balanceDue <= 0
          ? 'Pehle Defaulter reh chuke (Hisab ab clear hai)'
          : daysSinceActivity > 365
          ? `Purana unpaid bill: ${daysSinceActivity} din (1+ saal)`
          : 'Pehle Defaulter reh chuke (Sticky D)',
    };
  }

  if (customer.balanceDue <= 0) {
    return {
      category: 'A',
      daysSinceActivity,
      isStickyDefaulted: false,
      reason: 'Hisab Settled (₹0)',
    };
  }

  if (daysSinceActivity > 365) {
    return {
      category: 'D',
      daysSinceActivity,
      isStickyDefaulted: true,
      reason: `Purana unpaid bill: ${daysSinceActivity} din (1+ saal)`,
    };
  }

  const commitment = getCommitmentStatus(customer.nextCommitmentDate, customer.balanceDue, nowMs);
  if (daysSinceActivity > 180) {
    return {
      category: 'C',
      daysSinceActivity,
      isStickyDefaulted: false,
      reason: `Purana unpaid bill: ${daysSinceActivity} din`,
    };
  }

  if (commitment?.kind === 'OVERDUE') {
    return {
      category: 'C',
      daysSinceActivity,
      isStickyDefaulted: false,
      reason: `Vaada ${commitment.label}`,
    };
  }

  if (daysSinceActivity > 60) {
    return {
      category: 'B',
      daysSinceActivity,
      isStickyDefaulted: false,
      reason: `Purana unpaid bill: ${daysSinceActivity} din`,
    };
  }

  return {
    category: 'A',
    daysSinceActivity,
    isStickyDefaulted: false,
    reason:
      daysSinceActivity === 0
        ? 'Aaj ka bill'
        : `Bill ${daysSinceActivity} din purana`,
  };
}

export function resolveCustomerCategory(
  customer: Pick<
    Customer,
    | 'balanceDue'
    | 'lastTransactionDate'
    | 'oldestUnpaidBillDate'
    | 'hasEverDefaulted'
    | 'nextCommitmentDate'
    | 'manualCategory'
  >,
  nowMs = Date.now()
): ResolvedCustomerCategory {
  const auto = computeAutoCustomerCategory(customer, nowMs);
  const manual =
    customer.manualCategory === 'A' ||
    customer.manualCategory === 'B' ||
    customer.manualCategory === 'C' ||
    customer.manualCategory === 'D'
      ? customer.manualCategory
      : null;

  if (manual) {
    return {
      category: manual,
      autoCategory: auto.category,
      isManual: true,
      isStickyDefaulted: auto.isStickyDefaulted,
      daysSinceActivity: auto.daysSinceActivity,
      reason: `Manual Override (Auto: ${auto.category} • ${auto.reason})`,
    };
  }

  return {
    category: auto.category,
    autoCategory: auto.category,
    isManual: false,
    isStickyDefaulted: auto.isStickyDefaulted,
    daysSinceActivity: auto.daysSinceActivity,
    reason: auto.reason,
  };
}

export function isValidManualCategory(val: unknown): val is CustomerCategory {
  return val === 'A' || val === 'B' || val === 'C' || val === 'D';
}
