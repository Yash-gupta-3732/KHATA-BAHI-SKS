import { Palette } from '@/constants/theme';
import { Customer, CustomerCategory } from '@/types/khata';
import { getCommitmentStatus, startOfDayMs } from '@/utils/format';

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
    description: 'Settled (₹0) ya ≤ 60 din se active & regular',
    color: Palette.jamaGreen,
    bgColor: Palette.jamaGreenTint,
    borderColor: '#B8E0C9',
  },
  B: {
    code: 'B',
    shortLabel: 'Regular',
    fullLabel: 'B • Regular',
    description: '61–180 din (2–6 mahine) se pending',
    color: Palette.maroon,
    bgColor: Palette.maroonTint,
    borderColor: '#BDD1D8',
  },
  C: {
    code: 'C',
    shortLabel: 'Slow',
    fullLabel: 'C • Slow / Watch',
    description: '181–365 din pending ya overdue vaada',
    color: Palette.warning,
    bgColor: Palette.warningTint,
    borderColor: '#F3D29D',
  },
  D: {
    code: 'D',
    shortLabel: 'Defaulter',
    fullLabel: 'D • Defaulter',
    description: '1 saal se zyada (> 365 din) se pending',
    color: Palette.baakiRed,
    bgColor: Palette.baakiRedTint,
    borderColor: '#F5C2C2',
  },
};

export interface ResolvedCustomerCategory {
  category: CustomerCategory;
  autoCategory: CustomerCategory;
  isManual: boolean;
  daysSinceActivity: number;
  reason: string;
}

/**
 * Auto-categorizes normal Udhaar customers from their last transaction/payment date:
 * - A (Trusted): Settled (<= 0) OR active balance with activity within 60 days (no overdue vaada)
 * - B (Regular): Balance due with last activity 61–180 days ago
 * - C (Slow/Watch): Balance due with last activity 181–365 days ago OR overdue commitment
 * - D (Defaulter): Balance due with last activity > 365 days (1+ year) ago
 */
export function computeAutoCustomerCategory(
  customer: Pick<Customer, 'balanceDue' | 'lastTransactionDate' | 'nextCommitmentDate'>,
  nowMs = Date.now()
): { category: CustomerCategory; daysSinceActivity: number; reason: string } {
  const daysSinceActivity = Math.max(
    0,
    Math.floor((startOfDayMs(nowMs) - startOfDayMs(customer.lastTransactionDate)) / 86_400_000)
  );

  if (customer.balanceDue <= 0) {
    return {
      category: 'A',
      daysSinceActivity,
      reason: 'Hisab Settled (₹0)',
    };
  }

  if (daysSinceActivity > 365) {
    return {
      category: 'D',
      daysSinceActivity,
      reason: `${daysSinceActivity} din (1+ saal) se pending`,
    };
  }

  const commitment = getCommitmentStatus(customer.nextCommitmentDate, customer.balanceDue, nowMs);
  if (daysSinceActivity > 180) {
    return {
      category: 'C',
      daysSinceActivity,
      reason: `${daysSinceActivity} din se pending`,
    };
  }

  if (commitment?.kind === 'OVERDUE') {
    return {
      category: 'C',
      daysSinceActivity,
      reason: `Vaada ${commitment.label}`,
    };
  }

  if (daysSinceActivity > 60) {
    return {
      category: 'B',
      daysSinceActivity,
      reason: `${daysSinceActivity} din se pending`,
    };
  }

  return {
    category: 'A',
    daysSinceActivity,
    reason: daysSinceActivity === 0 ? 'Aaj lenden hua' : `Active (${daysSinceActivity} din pehle)`,
  };
}

export function resolveCustomerCategory(
  customer: Pick<
    Customer,
    'balanceDue' | 'lastTransactionDate' | 'nextCommitmentDate' | 'manualCategory'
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
      daysSinceActivity: auto.daysSinceActivity,
      reason: `Manual Override (Auto: ${auto.category} • ${auto.reason})`,
    };
  }

  return {
    category: auto.category,
    autoCategory: auto.category,
    isManual: false,
    daysSinceActivity: auto.daysSinceActivity,
    reason: auto.reason,
  };
}

export function isValidManualCategory(val: unknown): val is CustomerCategory {
  return val === 'A' || val === 'B' || val === 'C' || val === 'D';
}
