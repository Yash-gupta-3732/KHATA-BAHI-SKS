import { JamaPayment, SaleLineItem, SaleTransaction } from '@/types/khata';
import { mapPurityToMetalCategory } from '@/utils/format';
import { calculateGirviInterest, GirviInterestBreakdown } from '@/utils/girvi';

export function roundMoney(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function getSaleLineItems(tx: SaleTransaction): SaleLineItem[] {
  if (Array.isArray(tx.items) && tx.items.length > 0) {
    return tx.items.map((item) => ({
      name: String(item.name || '').trim() || 'Item',
      price: roundMoney(Number(item.price || 0)),
      weightGrams:
        item.weightGrams !== null && item.weightGrams !== undefined && Number(item.weightGrams) > 0
          ? Number(item.weightGrams)
          : null,
      metalPurity: item.metalPurity ?? null,
    }));
  }
  return [
    {
      name: tx.itemName || 'Item',
      price: roundMoney(tx.totalAmount),
      weightGrams: tx.weightGrams,
      metalPurity: tx.metalPurity,
    },
  ];
}

export function summarizeSaleMetals(tx: Pick<SaleTransaction, 'items' | 'metalPurity'>): string[] {
  const set = new Set<string>();
  if (Array.isArray(tx.items) && tx.items.length > 0) {
    for (const item of tx.items) {
      const cat = mapPurityToMetalCategory(item.metalPurity);
      if (cat) set.add(cat);
    }
  }
  const topCat = mapPurityToMetalCategory(tx.metalPurity);
  if (topCat) set.add(topCat);
  return Array.from(set);
}

export interface CustomerLedgerTotals {
  totalBilled: number; // Sum of original bill prices (totalAmount)
  totalPaid: number; // Sum of initialPaid + oldExchangeAmount + all installment payments
  balanceDue: number; // totalBilled - totalPaid
}

export interface KhataInterestSummary {
  totalInterest: number;
  byTxId: Map<string, GirviInterestBreakdown>;
  hasAnyInterestEnabled: boolean;
}

/**
 * Computes optional per-bill interest on the remaining balance (liveBaaki)
 * using the exact Girvi calendar full-month ceiling + 12-month annual compound rule.
 */
export function computeBillInterest(
  tx: SaleTransaction,
  liveBaaki: number,
  asOfDateMs = Date.now()
): GirviInterestBreakdown | null {
  const rate = Number(tx.interestRateMonthly ?? 0);
  if (!tx.interestEnabled || !Number.isFinite(rate) || rate <= 0 || liveBaaki <= 0) {
    return null;
  }
  return calculateGirviInterest(liveBaaki, rate, tx.date, asOfDateMs);
}

export function computeTotalKhataInterest(
  transactions: SaleTransaction[],
  payments: JamaPayment[],
  asOfDateMs = Date.now()
): KhataInterestSummary {
  const statusMap = computePerBillLiveStatus(transactions, payments);
  const byTxId = new Map<string, GirviInterestBreakdown>();
  let totalInterest = 0;
  let hasAnyInterestEnabled = false;

  for (const tx of transactions) {
    if (tx.interestEnabled && (tx.interestRateMonthly ?? 0) > 0) {
      hasAnyInterestEnabled = true;
    }
    const liveBaaki =
      statusMap.get(tx.id)?.liveBaaki ??
      tx.totalAmount - (tx.initialPaid + tx.oldExchangeAmount);
    const calc = computeBillInterest(tx, liveBaaki, asOfDateMs);
    if (calc) {
      byTxId.set(tx.id, calc);
      totalInterest += calc.interestAmount;
    }
  }

  return {
    totalInterest: roundMoney(totalInterest),
    byTxId,
    hasAnyInterestEnabled,
  };
}

export function computeCustomerTotalsFromLedger(
  transactions: SaleTransaction[],
  payments: JamaPayment[]
): CustomerLedgerTotals {
  const totalBilled = roundMoney(transactions.reduce((sum, s) => sum + s.totalAmount, 0));
  const purchaseJama = transactions.reduce(
    (sum, s) => sum + s.initialPaid + s.oldExchangeAmount,
    0
  );
  const installmentJama = payments.reduce((sum, p) => sum + p.amount, 0);
  const totalPaid = roundMoney(purchaseJama + installmentJama);
  const balanceDue = roundMoney(totalBilled - totalPaid);
  return { totalBilled, totalPaid, balanceDue };
}

export interface BillLiveStatus {
  purchaseJama: number; // initialPaid + oldExchangeAmount
  installmentsApplied: number; // linked + FIFO general payments applied to this bill
  totalJamaOnBill: number;
  liveBaaki: number;
}

/**
 * Allocates installment payments across bills in real time:
 * 1) Payments with linkedTxId reduce that specific bill.
 * 2) Unlinked (general) payments are applied FIFO (oldest bill first).
 * The sum of liveBaaki across all bills stays aligned with Net Baaki.
 */
export function computePerBillLiveStatus(
  transactions: SaleTransaction[],
  payments: JamaPayment[]
): Map<string, BillLiveStatus> {
  const sortedAsc = [...transactions].sort(
    (a, b) => a.date - b.date || a.createdAt - b.createdAt
  );
  const statusMap = new Map<string, BillLiveStatus>();

  for (const tx of sortedAsc) {
    const purchaseJama = roundMoney(tx.initialPaid + tx.oldExchangeAmount);
    const remaining = roundMoney(tx.totalAmount - purchaseJama);
    statusMap.set(tx.id, {
      purchaseJama,
      installmentsApplied: 0,
      totalJamaOnBill: purchaseJama,
      liveBaaki: remaining,
    });
  }

  let unlinkedPool = 0;

  for (const p of payments) {
    if (p.linkedTxId && statusMap.has(p.linkedTxId)) {
      const st = statusMap.get(p.linkedTxId)!;
      const applicable = Math.min(Math.max(0, st.liveBaaki), p.amount);
      st.installmentsApplied = roundMoney(st.installmentsApplied + applicable);
      st.totalJamaOnBill = roundMoney(st.totalJamaOnBill + applicable);
      st.liveBaaki = roundMoney(st.liveBaaki - applicable);
      const leftover = roundMoney(p.amount - applicable);
      if (leftover > 0) {
        unlinkedPool = roundMoney(unlinkedPool + leftover);
      }
    } else {
      unlinkedPool = roundMoney(unlinkedPool + p.amount);
    }
  }

  // Distribute unlinked payments FIFO across remaining unpaid bills
  for (const tx of sortedAsc) {
    if (unlinkedPool <= 0) break;
    const st = statusMap.get(tx.id)!;
    if (st.liveBaaki <= 0) continue;
    const apply = Math.min(st.liveBaaki, unlinkedPool);
    st.installmentsApplied = roundMoney(st.installmentsApplied + apply);
    st.totalJamaOnBill = roundMoney(st.totalJamaOnBill + apply);
    st.liveBaaki = roundMoney(st.liveBaaki - apply);
    unlinkedPool = roundMoney(unlinkedPool - apply);
  }

  // If customer overpaid (advance credit), reflect excess on the latest bill
  if (unlinkedPool > 0 && sortedAsc.length > 0) {
    const latest = sortedAsc[sortedAsc.length - 1];
    const st = statusMap.get(latest.id)!;
    st.installmentsApplied = roundMoney(st.installmentsApplied + unlinkedPool);
    st.totalJamaOnBill = roundMoney(st.totalJamaOnBill + unlinkedPool);
    st.liveBaaki = roundMoney(st.liveBaaki - unlinkedPool);
  }

  return statusMap;
}

export interface UnifiedJamaItem {
  id: string;
  kind: 'INSTALLMENT' | 'INITIAL_CASH' | 'OLD_EXCHANGE';
  date: number;
  createdAt: number;
  amount: number;
  modeLabel: string;
  detail: string;
  runningBaakiAfter: number;
  payment?: JamaPayment;
  sale?: SaleTransaction;
}

/**
 * Builds a complete chronological Jama timeline including:
 * - Every installment payment (Cash, UPI, etc.)
 * - Every initial payment made at purchase
 * - Every Old Gold / Silver Exchange credit
 * Each row carries the exact running Net Baaki after that event.
 */
export function buildUnifiedJamaTimeline(
  transactions: SaleTransaction[],
  payments: JamaPayment[]
): UnifiedJamaItem[] {
  const txMap = new Map(transactions.map((t) => [t.id, t]));

  type EventItem =
    | {
        sortOrder: 0;
        date: number;
        createdAt: number;
        kind: 'SALE_DEBIT';
        amount: number;
      }
    | {
        sortOrder: 1;
        date: number;
        createdAt: number;
        kind: 'OLD_EXCHANGE';
        sale: SaleTransaction;
        amount: number;
      }
    | {
        sortOrder: 2;
        date: number;
        createdAt: number;
        kind: 'INITIAL_CASH';
        sale: SaleTransaction;
        amount: number;
      }
    | {
        sortOrder: 3;
        date: number;
        createdAt: number;
        kind: 'INSTALLMENT';
        payment: JamaPayment;
        amount: number;
      };

  const events: EventItem[] = [];

  for (const s of transactions) {
    events.push({
      sortOrder: 0,
      date: s.date,
      createdAt: s.createdAt,
      kind: 'SALE_DEBIT',
      amount: s.totalAmount,
    });
    if (s.oldExchangeAmount > 0) {
      events.push({
        sortOrder: 1,
        date: s.date,
        createdAt: s.createdAt,
        kind: 'OLD_EXCHANGE',
        sale: s,
        amount: s.oldExchangeAmount,
      });
    }
    if (s.initialPaid > 0) {
      events.push({
        sortOrder: 2,
        date: s.date,
        createdAt: s.createdAt,
        kind: 'INITIAL_CASH',
        sale: s,
        amount: s.initialPaid,
      });
    }
  }

  for (const p of payments) {
    events.push({
      sortOrder: 3,
      date: p.date,
      createdAt: p.createdAt,
      kind: 'INSTALLMENT',
      payment: p,
      amount: p.amount,
    });
  }

  events.sort(
    (a, b) => a.date - b.date || a.createdAt - b.createdAt || a.sortOrder - b.sortOrder
  );

  let runningBaaki = 0;
  const jamaList: UnifiedJamaItem[] = [];

  for (const ev of events) {
    if (ev.kind === 'SALE_DEBIT') {
      runningBaaki = roundMoney(runningBaaki + ev.amount);
      continue;
    }

    runningBaaki = roundMoney(runningBaaki - ev.amount);

    if (ev.kind === 'OLD_EXCHANGE') {
      jamaList.push({
        id: `exch-${ev.sale.id}`,
        kind: 'OLD_EXCHANGE',
        date: ev.date,
        createdAt: ev.createdAt,
        amount: ev.amount,
        modeLabel: 'Old Gold/Silver Exchange',
        detail: ev.sale.oldExchangeDetails
          ? `${ev.sale.itemName} • ${ev.sale.oldExchangeDetails}`
          : `Exchange on ${ev.sale.itemName}`,
        runningBaakiAfter: runningBaaki,
        sale: ev.sale,
      });
    } else if (ev.kind === 'INITIAL_CASH') {
      jamaList.push({
        id: `init-${ev.sale.id}`,
        kind: 'INITIAL_CASH',
        date: ev.date,
        createdAt: ev.createdAt,
        amount: ev.amount,
        modeLabel: 'Initial Jama',
        detail: `At purchase of ${ev.sale.itemName}`,
        runningBaakiAfter: runningBaaki,
        sale: ev.sale,
      });
    } else {
      const linked = ev.payment.linkedTxId ? txMap.get(ev.payment.linkedTxId) : undefined;
      const detailParts: string[] = [];
      if (linked) detailParts.push(`Bill: ${linked.itemName}`);
      if (ev.payment.notes) detailParts.push(ev.payment.notes);
      jamaList.push({
        id: ev.payment.id,
        kind: 'INSTALLMENT',
        date: ev.date,
        createdAt: ev.createdAt,
        amount: ev.amount,
        modeLabel: ev.payment.mode,
        detail: detailParts.join(' • ') || 'Installment Jama',
        runningBaakiAfter: runningBaaki,
        payment: ev.payment,
      });
    }
  }

  return jamaList.reverse();
}
