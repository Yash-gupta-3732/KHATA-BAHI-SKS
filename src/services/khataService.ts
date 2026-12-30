import {
  Timestamp,
  Unsubscribe,
  arrayUnion,
  collection,
  doc,
  getDocs,
  increment,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

import { getFirebaseDb } from '@/config/firebase';
import {
  writeCachedCustomers,
  writeCachedLedger,
  writeCachedShopProfile,
} from '@/services/offlineCache';
import { showAlert } from '@/utils/dialogs';
import {
  Customer,
  CustomerCategory,
  CustomerRelation,
  DEFAULT_SHOP_PROFILE,
  JamaPayment,
  MetalPurity,
  PaymentMode,
  PendingHardCopyEntry,
  RelationType,
  SaleLineItem,
  SaleTransaction,
  ShopProfile,
} from '@/types/khata';
import {
  formatBillRef,
  formatDateDDMMMYYYY,
  normalizeVillage,
  resolveRelationType,
  sanitizeAadhaar,
  sanitizeAlternatePhones,
  sanitizeIndianPhone,
  sanitizeRelations,
  startOfDayMs,
  stripRelationPrefix,
  toEpochMs,
} from '@/utils/format';
import {
  computeOldestUnpaidBillDate,
  isValidManualCategory,
} from '@/utils/category';
import {
  computeCustomerTotalsFromLedger,
  computePerBillLiveStatus,
  roundMoney,
  summarizeSaleMetals,
} from '@/utils/ledger';

export interface CustomerInput {
  name: string;
  relationType?: RelationType;
  fatherName: string;
  relations?: CustomerRelation[];
  village: string;
  paraMohalla?: string;
  landmark?: string;
  phone: string;
  alternatePhones?: string[];
  aadhaarNo?: string;
  manualCategory?: CustomerCategory | null;
}

export interface SaleInput {
  date: number;
  billBookNo: string;
  billNo: string;
  itemName: string;
  items?: SaleLineItem[];
  subtotalAmount?: number;
  discountAmount?: number;
  totalAmount: number;
  oldExchangeAmount: number;
  oldExchangeDetails: string;
  initialPaid: number;
  weightGrams: number | null;
  metalPurity: MetalPurity | null;
  notes: string;
  commitmentDate?: number | null;
  commitmentNote?: string;
  hardCopyAdded?: boolean;
  interestEnabled?: boolean;
  interestRateMonthly?: number;
}

export interface PaymentInput {
  date: number;
  amount: number;
  mode: PaymentMode;
  linkedTxId: string | null;
  notes: string;
  hardCopyAdded?: boolean;
}

function isOfflineTransactionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = String((error as { code?: string }).code || '');
  const message = String((error as { message?: string }).message || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'aborted' ||
    message.includes('offline') ||
    message.includes('network') ||
    message.includes('failed to get document because the client is offline')
  );
}

/**
 * Awaits a Firestore write up to `timeoutMs` so fast connections report errors
 * inline immediately, while slow rural mobile connections navigate right away
 * and finish syncing in the background (surfacing any late failure cleanly).
 */
export async function commitFast(
  writePromise: Promise<unknown>,
  errorTitle: string,
  timeoutMs = 1200
): Promise<void> {
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const raceResult = await Promise.race([
    writePromise.then(
      () => {
        settled = true;
        return 'ok' as const;
      },
      (err: unknown) => {
        settled = true;
        throw err;
      }
    ),
    new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
    }),
  ]);

  if (timer) clearTimeout(timer);

  if (raceResult === 'timeout' && !settled) {
    void writePromise.catch((err) => {
      if (isOfflineTransactionError(err)) return;
      showAlert(
        errorTitle,
        err instanceof Error ? err.message : 'Background sync failed. Kripya internet check karein.'
      );
    });
  }
}

function assertSafeSegment(segment: string, label: string): string {
  const cleaned = segment.trim();
  if (!cleaned || cleaned.includes('/') || cleaned.includes('..') || cleaned.length > 128) {
    throw new Error(`Invalid ${label} identifier.`);
  }
  return cleaned;
}

function shopProfileRef(uid: string) {
  return doc(getFirebaseDb(), 'users', assertSafeSegment(uid, 'user'), 'settings', 'shopProfile');
}

function customersCollectionRef(uid: string) {
  return collection(getFirebaseDb(), 'users', assertSafeSegment(uid, 'user'), 'customers');
}

function customerDocRef(uid: string, customerId: string) {
  return doc(
    getFirebaseDb(),
    'users',
    assertSafeSegment(uid, 'user'),
    'customers',
    assertSafeSegment(customerId, 'customer')
  );
}

function transactionsCollectionRef(uid: string, customerId: string) {
  return collection(
    getFirebaseDb(),
    'users',
    assertSafeSegment(uid, 'user'),
    'customers',
    assertSafeSegment(customerId, 'customer'),
    'transactions'
  );
}

function transactionDocRef(uid: string, customerId: string, txId: string) {
  return doc(
    getFirebaseDb(),
    'users',
    assertSafeSegment(uid, 'user'),
    'customers',
    assertSafeSegment(customerId, 'customer'),
    'transactions',
    assertSafeSegment(txId, 'transaction')
  );
}

function paymentsCollectionRef(uid: string, customerId: string) {
  return collection(
    getFirebaseDb(),
    'users',
    assertSafeSegment(uid, 'user'),
    'customers',
    assertSafeSegment(customerId, 'customer'),
    'payments'
  );
}

function paymentDocRef(uid: string, customerId: string, paymentId: string) {
  return doc(
    getFirebaseDb(),
    'users',
    assertSafeSegment(uid, 'user'),
    'customers',
    assertSafeSegment(customerId, 'customer'),
    'payments',
    assertSafeSegment(paymentId, 'payment')
  );
}

function mapCustomerDoc(id: string, data: Record<string, unknown>): Customer {
  const totalBilled = roundMoney(Number(data.totalBilled ?? 0));
  const totalPaid = roundMoney(Number(data.totalPaid ?? 0));
  const balanceDue = roundMoney(
    data.balanceDue !== undefined ? Number(data.balanceDue) : totalBilled - totalPaid
  );
  const rawFather = String(data.fatherName ?? '');
  const rawRel =
    data.relationType === 'W/O' ||
    data.relationType === 'D/O' ||
    data.relationType === 'Putra' ||
    data.relationType === 'S/O'
      ? data.relationType
      : undefined;
  const relationType = resolveRelationType({ relationType: rawRel, fatherName: rawFather });
  const rawRelations = Array.isArray(data.relations)
    ? (data.relations as CustomerRelation[])
    : undefined;
  const relations = sanitizeRelations(rawRelations, relationType, rawFather);
  const cleanPhone = sanitizeIndianPhone(String(data.phone ?? ''));
  return {
    id,
    name: String(data.name ?? ''),
    relationType: relations[0]?.type ?? relationType,
    fatherName: relations[0]?.name ?? stripRelationPrefix(rawFather),
    relations,
    village: normalizeVillage(String(data.village ?? '')),
    paraMohalla: data.paraMohalla ? String(data.paraMohalla).trim() : '',
    landmark: data.landmark ? String(data.landmark).trim() : '',
    phone: cleanPhone,
    alternatePhones: sanitizeAlternatePhones(
      Array.isArray(data.alternatePhones) ? data.alternatePhones.map(String) : [],
      cleanPhone
    ),
    aadhaarNo: sanitizeAadhaar(String(data.aadhaarNo ?? '')),
    totalBilled,
    totalPaid,
    balanceDue,
    metalsPurchased: Array.isArray(data.metalsPurchased)
      ? data.metalsPurchased.map(String)
      : [],
    hasOldExchange: Boolean(data.hasOldExchange ?? false),
    lastTransactionDate: toEpochMs(data.lastTransactionDate, toEpochMs(data.createdAt)),
    createdAt: toEpochMs(data.createdAt),
    latestItemSummary: data.latestItemSummary ? String(data.latestItemSummary) : undefined,
    billRefs: Array.isArray(data.billRefs) ? data.billRefs.map(String) : [],
    nextCommitmentDate:
      data.nextCommitmentDate !== null && data.nextCommitmentDate !== undefined
        ? toEpochMs(data.nextCommitmentDate)
        : null,
    commitmentNote: data.commitmentNote ? String(data.commitmentNote).trim() : '',
    pendingHardCopyCount:
      data.pendingHardCopyCount !== undefined &&
      data.pendingHardCopyCount !== null &&
      Number.isFinite(Number(data.pendingHardCopyCount))
        ? Math.max(0, Math.round(Number(data.pendingHardCopyCount)))
        : undefined,
    oldestUnpaidBillDate:
      data.oldestUnpaidBillDate === undefined
        ? undefined
        : data.oldestUnpaidBillDate === null
        ? null
        : toEpochMs(data.oldestUnpaidBillDate),
    hasEverDefaulted: Boolean(data.hasEverDefaulted ?? false),
    manualCategory: isValidManualCategory(data.manualCategory) ? data.manualCategory : null,
  };
}

function mapSaleDoc(
  id: string,
  customerId: string,
  data: Record<string, unknown>
): SaleTransaction {
  const totalAmount = roundMoney(Number(data.totalAmount ?? 0));
  const discountAmount = roundMoney(Math.max(0, Number(data.discountAmount ?? 0)));
  const subtotalAmount = roundMoney(
    data.subtotalAmount !== undefined
      ? Number(data.subtotalAmount)
      : totalAmount + discountAmount
  );
  const oldExchangeAmount = roundMoney(Number(data.oldExchangeAmount ?? 0));
  const netPayable = roundMoney(
    data.netPayable !== undefined ? Number(data.netPayable) : Math.max(0, totalAmount - oldExchangeAmount)
  );
  const initialPaid = roundMoney(Number(data.initialPaid ?? 0));
  const rawItems = Array.isArray(data.items) ? data.items : null;
  const items: SaleLineItem[] | undefined = rawItems
    ? rawItems
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((it) => ({
          name: String(it.name ?? '').trim() || 'Item',
          price: roundMoney(Number(it.price ?? 0)),
          weightGrams:
            it.weightGrams !== null && it.weightGrams !== undefined
              ? Number(it.weightGrams)
              : null,
          metalPurity: (it.metalPurity as MetalPurity | null) ?? null,
        }))
    : undefined;
  return {
    id,
    customerId,
    type: 'SALE',
    date: toEpochMs(data.date),
    billBookNo: String(data.billBookNo ?? ''),
    billNo: String(data.billNo ?? ''),
    itemName: String(data.itemName ?? ''),
    items,
    subtotalAmount,
    discountAmount,
    totalAmount,
    oldExchangeAmount,
    oldExchangeDetails: String(data.oldExchangeDetails ?? ''),
    netPayable,
    initialPaid,
    balanceAtPurchase: roundMoney(
      data.balanceAtPurchase !== undefined
        ? Number(data.balanceAtPurchase)
        : netPayable - initialPaid
    ),
    weightGrams:
      data.weightGrams !== null && data.weightGrams !== undefined
        ? Number(data.weightGrams)
        : null,
    metalPurity: (data.metalPurity as MetalPurity | null) ?? null,
    notes: String(data.notes ?? ''),
    commitmentDate:
      data.commitmentDate !== null && data.commitmentDate !== undefined
        ? toEpochMs(data.commitmentDate)
        : null,
    commitmentNote: data.commitmentNote ? String(data.commitmentNote).trim() : '',
    hardCopyAdded: Boolean(data.hardCopyAdded ?? false),
    interestEnabled: Boolean(data.interestEnabled ?? false),
    interestRateMonthly:
      data.interestRateMonthly !== null && data.interestRateMonthly !== undefined
        ? Number(data.interestRateMonthly)
        : 0,
    createdAt: toEpochMs(data.createdAt),
  };
}

function mapPaymentDoc(
  id: string,
  customerId: string,
  data: Record<string, unknown>
): JamaPayment {
  return {
    id,
    customerId,
    date: toEpochMs(data.date),
    amount: roundMoney(Number(data.amount ?? 0)),
    mode: (data.mode as PaymentMode) || 'Cash',
    linkedTxId: data.linkedTxId ? String(data.linkedTxId) : null,
    notes: String(data.notes ?? ''),
    hardCopyAdded: Boolean(data.hardCopyAdded ?? false),
    createdAt: toEpochMs(data.createdAt),
  };
}

export function subscribeShopProfile(
  uid: string,
  onData: (profile: ShopProfile) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    shopProfileRef(uid),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_SHOP_PROFILE);
        return;
      }
      const d = snap.data();
      const profile: ShopProfile = {
        shopName: String(d.shopName || DEFAULT_SHOP_PROFILE.shopName),
        shopPhone: String(d.shopPhone || ''),
        shopAddress: String(d.shopAddress || ''),
        whatsappTemplate: String(d.whatsappTemplate || DEFAULT_SHOP_PROFILE.whatsappTemplate),
        smsTemplate: String(d.smsTemplate || DEFAULT_SHOP_PROFILE.smsTemplate),
        girviWhatsappTemplate: String(
          d.girviWhatsappTemplate || DEFAULT_SHOP_PROFILE.girviWhatsappTemplate
        ),
        girviSmsTemplate: String(d.girviSmsTemplate || DEFAULT_SHOP_PROFILE.girviSmsTemplate),
      };
      void writeCachedShopProfile(uid, profile);
      onData(profile);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function saveShopProfile(uid: string, profile: ShopProfile): Promise<void> {
  const sanitized: ShopProfile = {
    shopName: profile.shopName.trim() || DEFAULT_SHOP_PROFILE.shopName,
    shopPhone: sanitizeIndianPhone(profile.shopPhone),
    shopAddress: profile.shopAddress.trim(),
    whatsappTemplate: profile.whatsappTemplate.trim() || DEFAULT_SHOP_PROFILE.whatsappTemplate,
    smsTemplate: profile.smsTemplate?.trim() || DEFAULT_SHOP_PROFILE.smsTemplate,
    girviWhatsappTemplate:
      profile.girviWhatsappTemplate?.trim() || DEFAULT_SHOP_PROFILE.girviWhatsappTemplate,
    girviSmsTemplate:
      profile.girviSmsTemplate?.trim() || DEFAULT_SHOP_PROFILE.girviSmsTemplate,
  };
  await writeCachedShopProfile(uid, sanitized);
  await setDoc(shopProfileRef(uid), sanitized, { merge: true });
}

export function subscribeCustomers(
  uid: string,
  onData: (customers: Customer[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    customersCollectionRef(uid),
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapCustomerDoc(d.id, d.data()));
      list.sort((a, b) => b.lastTransactionDate - a.lastTransactionDate);
      void writeCachedCustomers(uid, list);
      onData(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function subscribeCustomerDetail(
  uid: string,
  customerId: string,
  onData: (customer: Customer | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    customerDocRef(uid, customerId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapCustomerDoc(snap.id, snap.data()));
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function subscribeCustomerTransactions(
  uid: string,
  customerId: string,
  onData: (transactions: SaleTransaction[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    transactionsCollectionRef(uid, customerId),
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapSaleDoc(d.id, customerId, d.data()));
      list.sort((a, b) => b.date - a.date || b.createdAt - a.createdAt);
      onData(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function subscribeCustomerPayments(
  uid: string,
  customerId: string,
  onData: (payments: JamaPayment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    paymentsCollectionRef(uid, customerId),
    (snapshot) => {
      const list = snapshot.docs.map((d) => mapPaymentDoc(d.id, customerId, d.data()));
      list.sort((a, b) => b.date - a.date || b.createdAt - a.createdAt);
      onData(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function createCustomer(uid: string, input: CustomerInput): Promise<string> {
  const newRef = doc(customersCollectionRef(uid));
  const now = Timestamp.now();
  const relations = sanitizeRelations(
    input.relations,
    input.relationType,
    input.fatherName
  );
  const primaryRel = relations[0];
  const cleanFather = primaryRel ? primaryRel.name : stripRelationPrefix(input.fatherName);
  const relationType = primaryRel
    ? primaryRel.type
    : resolveRelationType({
        relationType: input.relationType,
        fatherName: input.fatherName,
      });
  await commitFast(
    setDoc(newRef, {
      name: input.name.trim(),
      relationType,
      fatherName: cleanFather,
      relations,
      village: normalizeVillage(input.village),
      paraMohalla: (input.paraMohalla || '').trim(),
      landmark: (input.landmark || '').trim(),
      phone: sanitizeIndianPhone(input.phone),
      alternatePhones: sanitizeAlternatePhones(input.alternatePhones, input.phone),
      aadhaarNo: sanitizeAadhaar(input.aadhaarNo || ''),
      totalBilled: 0,
      totalPaid: 0,
      balanceDue: 0,
      metalsPurchased: [],
      hasOldExchange: false,
      billRefs: [],
      nextCommitmentDate: null,
      commitmentNote: '',
      pendingHardCopyCount: 0,
      oldestUnpaidBillDate: null,
      hasEverDefaulted: false,
      manualCategory: isValidManualCategory(input.manualCategory) ? input.manualCategory : null,
      lastTransactionDate: now,
      createdAt: now,
    }),
    'Customer Sync Error'
  );
  return newRef.id;
}

export async function updateCustomerInfo(
  uid: string,
  customerId: string,
  input: CustomerInput
): Promise<void> {
  const relations = sanitizeRelations(
    input.relations,
    input.relationType,
    input.fatherName
  );
  const primaryRel = relations[0];
  const cleanFather = primaryRel ? primaryRel.name : stripRelationPrefix(input.fatherName);
  const relationType = primaryRel
    ? primaryRel.type
    : resolveRelationType({
        relationType: input.relationType,
        fatherName: input.fatherName,
      });
  await updateDoc(customerDocRef(uid, customerId), {
    name: input.name.trim(),
    relationType,
    fatherName: cleanFather,
    relations,
    village: normalizeVillage(input.village),
    paraMohalla: (input.paraMohalla || '').trim(),
    landmark: (input.landmark || '').trim(),
    phone: sanitizeIndianPhone(input.phone),
    alternatePhones: sanitizeAlternatePhones(input.alternatePhones, input.phone),
    aadhaarNo: sanitizeAadhaar(input.aadhaarNo || ''),
  });
}

export async function setCustomerManualCategory(
  uid: string,
  customerId: string,
  manualCategory: CustomerCategory | null
): Promise<void> {
  await updateDoc(customerDocRef(uid, customerId), {
    manualCategory: manualCategory && isValidManualCategory(manualCategory) ? manualCategory : null,
  });
}

export async function markCustomerDefaulted(uid: string, customerId: string): Promise<void> {
  await updateDoc(customerDocRef(uid, customerId), {
    hasEverDefaulted: true,
  });
}

export async function resetCustomerDefaulterHistory(
  uid: string,
  customerId: string
): Promise<void> {
  await updateDoc(customerDocRef(uid, customerId), {
    hasEverDefaulted: false,
  });
}

export async function deleteCustomerCascade(uid: string, customerId: string): Promise<void> {
  const db = getFirebaseDb();
  const [txSnap, paySnap] = await Promise.all([
    getDocs(transactionsCollectionRef(uid, customerId)),
    getDocs(paymentsCollectionRef(uid, customerId)),
  ]);

  const refs = [
    ...txSnap.docs.map((d) => d.ref),
    ...paySnap.docs.map((d) => d.ref),
    customerDocRef(uid, customerId),
  ];

  // Firestore batch limit is 500 writes
  for (let i = 0; i < refs.length; i += 450) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + 450)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

/**
 * Recomputes derived metadata (metalsPurchased, hasOldExchange, lastTransactionDate,
 * latestItemSummary) and verifies aggregate totals from subcollections after an edit/delete.
 */
export async function syncCustomerDerivedMetadata(uid: string, customerId: string): Promise<void> {
  const db = getFirebaseDb();
  const [txSnap, paySnap] = await Promise.all([
    getDocs(transactionsCollectionRef(uid, customerId)),
    getDocs(paymentsCollectionRef(uid, customerId)),
  ]);

  const sales = txSnap.docs.map((d) => mapSaleDoc(d.id, customerId, d.data()));
  const payments = paySnap.docs.map((d) => mapPaymentDoc(d.id, customerId, d.data()));

  const { totalBilled, totalPaid, balanceDue } = computeCustomerTotalsFromLedger(
    sales,
    payments
  );
  const perBillStatus = computePerBillLiveStatus(sales, payments);
  const oldestUnpaidBillDate =
    balanceDue > 0 ? computeOldestUnpaidBillDate(sales, payments) : null;
  const isNowDefaulter =
    balanceDue > 0 &&
    oldestUnpaidBillDate !== null &&
    Math.floor((startOfDayMs(Date.now()) - startOfDayMs(oldestUnpaidBillDate)) / 86_400_000) >
      365;

  const metalSet = new Set<string>();
  const billRefSet = new Set<string>();
  let hasOldExchange = false;
  let maxDate = 0;
  let latestSale: SaleTransaction | null = null;
  let earliestCommitmentSale: SaleTransaction | null = null;
  let pendingHardCopyCount = 0;

  for (const s of sales) {
    for (const cat of summarizeSaleMetals(s)) {
      metalSet.add(cat);
    }
    const refLabel = formatBillRef(s.billBookNo, s.billNo);
    if (refLabel) billRefSet.add(refLabel);
    if (s.oldExchangeAmount > 0) hasOldExchange = true;
    if (!s.hardCopyAdded) pendingHardCopyCount += 1;
    if (s.date > maxDate) maxDate = s.date;
    if (!latestSale || s.date > latestSale.date || (s.date === latestSale.date && s.createdAt > latestSale.createdAt)) {
      latestSale = s;
    }
    if (balanceDue > 0 && s.commitmentDate) {
      const liveBaaki = perBillStatus.get(s.id)?.liveBaaki ?? 0;
      if (
        liveBaaki > 0 &&
        (!earliestCommitmentSale ||
          !earliestCommitmentSale.commitmentDate ||
          s.commitmentDate < earliestCommitmentSale.commitmentDate)
      ) {
        earliestCommitmentSale = s;
      }
    }
  }
  if (balanceDue > 0 && !earliestCommitmentSale) {
    for (const s of sales) {
      if (
        s.commitmentDate &&
        (!earliestCommitmentSale ||
          !earliestCommitmentSale.commitmentDate ||
          s.commitmentDate < earliestCommitmentSale.commitmentDate)
      ) {
        earliestCommitmentSale = s;
      }
    }
  }
  for (const p of payments) {
    if (!p.hardCopyAdded) pendingHardCopyCount += 1;
    if (p.date > maxDate) maxDate = p.date;
  }

  await runTransaction(db, async (tx) => {
    const cRef = customerDocRef(uid, customerId);
    const cSnap = await tx.get(cRef);
    if (!cSnap.exists()) return;
    const fallbackCreated = toEpochMs(cSnap.data().createdAt);
    const prevEverDefaulted = Boolean(cSnap.data().hasEverDefaulted ?? false);
    tx.update(cRef, {
      totalBilled,
      totalPaid,
      balanceDue,
      metalsPurchased: Array.from(metalSet),
      billRefs: Array.from(billRefSet),
      hasOldExchange,
      nextCommitmentDate:
        balanceDue > 0 && earliestCommitmentSale?.commitmentDate
          ? Timestamp.fromMillis(earliestCommitmentSale.commitmentDate)
          : null,
      commitmentNote:
        balanceDue > 0 && earliestCommitmentSale?.commitmentDate
          ? earliestCommitmentSale.commitmentNote || ''
          : '',
      pendingHardCopyCount,
      oldestUnpaidBillDate: oldestUnpaidBillDate
        ? Timestamp.fromMillis(oldestUnpaidBillDate)
        : null,
      hasEverDefaulted: prevEverDefaulted || isNowDefaulter,
      lastTransactionDate: Timestamp.fromMillis(maxDate || fallbackCreated),
      latestItemSummary: latestSale
        ? `${latestSale.itemName} (${formatDateDDMMMYYYY(latestSale.date)})`
        : null,
    });
  });
}

export async function addSaleTransaction(
  uid: string,
  customerId: string,
  input: SaleInput,
  customerHint?: Pick<
    Customer,
    | 'balanceDue'
    | 'lastTransactionDate'
    | 'oldestUnpaidBillDate'
    | 'nextCommitmentDate'
    | 'hasEverDefaulted'
    | 'latestItemSummary'
    | 'pendingHardCopyCount'
  >
): Promise<string> {
  const db = getFirebaseDb();
  const txRef = doc(transactionsCollectionRef(uid, customerId));
  const cRef = customerDocRef(uid, customerId);

  const discountAmount = roundMoney(Math.max(0, input.discountAmount ?? 0));
  const totalAmount = roundMoney(input.totalAmount);
  const subtotalAmount = roundMoney(
    input.subtotalAmount !== undefined ? input.subtotalAmount : totalAmount + discountAmount
  );
  const oldExchangeAmount = roundMoney(input.oldExchangeAmount);
  const netPayable = roundMoney(Math.max(0, totalAmount - oldExchangeAmount));
  const initialPaid = roundMoney(input.initialPaid);
  const balanceAtPurchase = roundMoney(netPayable - initialPaid);
  const nowMs = Date.now();
  const normalizedItems: SaleLineItem[] = (
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            name: input.itemName.trim(),
            price: totalAmount,
            weightGrams: input.weightGrams,
            metalPurity: input.metalPurity,
          },
        ]
  ).map((it) => ({
    name: it.name.trim(),
    price: roundMoney(it.price),
    weightGrams:
      it.weightGrams !== null && it.weightGrams !== undefined && it.weightGrams > 0
        ? it.weightGrams
        : null,
    metalPurity: it.metalPurity ?? null,
  }));
  const derivedItemName = (
    input.itemName.trim() || normalizedItems.map((i) => i.name).join(', ')
  ).slice(0, 180);
  const saleMetals = summarizeSaleMetals({
    items: normalizedItems,
    metalPurity: input.metalPurity,
  });
  const itemSummary = `${derivedItemName} (${formatDateDDMMMYYYY(input.date)})`;

  const billBookNo = input.billBookNo.trim();
  const billNo = input.billNo.trim();
  const billRefLabel = formatBillRef(billBookNo, billNo);

  const commitmentDateMs =
    input.commitmentDate && Number.isFinite(input.commitmentDate)
      ? input.commitmentDate
      : null;
  const commitmentNote = commitmentDateMs ? (input.commitmentNote || '').trim().slice(0, 300) : '';
  const hardCopyAdded = Boolean(input.hardCopyAdded ?? false);
  const interestEnabled = Boolean(input.interestEnabled ?? false);
  const interestRateMonthly =
    interestEnabled && Number.isFinite(input.interestRateMonthly) && (input.interestRateMonthly ?? 0) > 0
      ? Number(input.interestRateMonthly)
      : 0;

  const txPayload = {
    type: 'SALE' as const,
    date: Timestamp.fromMillis(input.date),
    billBookNo,
    billNo,
    itemName: derivedItemName,
    items: normalizedItems,
    subtotalAmount,
    discountAmount,
    totalAmount,
    oldExchangeAmount,
    oldExchangeDetails: input.oldExchangeDetails.trim(),
    netPayable,
    initialPaid,
    balanceAtPurchase,
    weightGrams: input.weightGrams,
    metalPurity: input.metalPurity,
    notes: input.notes.trim(),
    commitmentDate: commitmentDateMs ? Timestamp.fromMillis(commitmentDateMs) : null,
    commitmentNote,
    hardCopyAdded,
    interestEnabled,
    interestRateMonthly,
    createdAt: Timestamp.fromMillis(nowMs),
  };

  // Single atomic writeBatch with increment() avoids multi-round-trip runTransaction lag
  const batch = writeBatch(db);
  batch.set(txRef, txPayload);

  const deltaBalance = roundMoney(totalAmount - (initialPaid + oldExchangeAmount));
  const updatePayload: Record<string, unknown> = {
    totalBilled: increment(totalAmount),
    totalPaid: increment(initialPaid + oldExchangeAmount),
    balanceDue: increment(deltaBalance),
  };

  if (saleMetals.length > 0) {
    updatePayload.metalsPurchased = arrayUnion(...saleMetals);
  }
  if (billRefLabel) {
    updatePayload.billRefs = arrayUnion(billRefLabel);
  }
  if (oldExchangeAmount > 0) {
    updatePayload.hasOldExchange = true;
  }
  if (!hardCopyAdded) {
    updatePayload.pendingHardCopyCount = increment(1);
  }

  if (customerHint) {
    const prevLastDate = customerHint.lastTransactionDate || 0;
    const prevNextCommit = customerHint.nextCommitmentDate || 0;
    const prevOldestUnpaid = customerHint.oldestUnpaidBillDate || 0;
    const projectedBalance = roundMoney(customerHint.balanceDue + deltaBalance);

    updatePayload.lastTransactionDate = Timestamp.fromMillis(Math.max(prevLastDate, input.date));
    if (input.date >= prevLastDate || !customerHint.latestItemSummary) {
      updatePayload.latestItemSummary = itemSummary;
    }

    if (projectedBalance <= 0) {
      updatePayload.nextCommitmentDate = null;
      updatePayload.commitmentNote = '';
      updatePayload.oldestUnpaidBillDate = null;
    } else {
      if (balanceAtPurchase > 0) {
        const candidateOldest =
          prevOldestUnpaid > 0 ? Math.min(prevOldestUnpaid, input.date) : input.date;
        updatePayload.oldestUnpaidBillDate = Timestamp.fromMillis(candidateOldest);
        const daysOld = Math.floor(
          (startOfDayMs(Date.now()) - startOfDayMs(candidateOldest)) / 86_400_000
        );
        if (customerHint.hasEverDefaulted || daysOld > 365) {
          updatePayload.hasEverDefaulted = true;
        }
      }
      if (commitmentDateMs && (!prevNextCommit || commitmentDateMs < prevNextCommit)) {
        updatePayload.nextCommitmentDate = Timestamp.fromMillis(commitmentDateMs);
        updatePayload.commitmentNote = commitmentNote;
      }
    }
  } else {
    updatePayload.lastTransactionDate = Timestamp.fromMillis(input.date);
    updatePayload.latestItemSummary = itemSummary;
    if (commitmentDateMs && balanceAtPurchase > 0) {
      updatePayload.nextCommitmentDate = Timestamp.fromMillis(commitmentDateMs);
      updatePayload.commitmentNote = commitmentNote;
    }
  }

  batch.update(cRef, updatePayload);
  await commitFast(batch.commit(), 'Bill Sync Error');

  return txRef.id;
}

export async function updateSaleTransaction(
  uid: string,
  customerId: string,
  txId: string,
  input: SaleInput
): Promise<void> {
  const db = getFirebaseDb();
  const txRef = transactionDocRef(uid, customerId, txId);
  const cRef = customerDocRef(uid, customerId);

  const discountAmount = roundMoney(Math.max(0, input.discountAmount ?? 0));
  const totalAmount = roundMoney(input.totalAmount);
  const subtotalAmount = roundMoney(
    input.subtotalAmount !== undefined ? input.subtotalAmount : totalAmount + discountAmount
  );
  const oldExchangeAmount = roundMoney(input.oldExchangeAmount);
  const netPayable = roundMoney(Math.max(0, totalAmount - oldExchangeAmount));
  const initialPaid = roundMoney(input.initialPaid);
  const balanceAtPurchase = roundMoney(netPayable - initialPaid);

  const billBookNo = input.billBookNo.trim();
  const billNo = input.billNo.trim();
  const normalizedItems: SaleLineItem[] = (
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            name: input.itemName.trim(),
            price: totalAmount,
            weightGrams: input.weightGrams,
            metalPurity: input.metalPurity,
          },
        ]
  ).map((it) => ({
    name: it.name.trim(),
    price: roundMoney(it.price),
    weightGrams:
      it.weightGrams !== null && it.weightGrams !== undefined && it.weightGrams > 0
        ? it.weightGrams
        : null,
    metalPurity: it.metalPurity ?? null,
  }));
  const derivedItemName = (
    input.itemName.trim() || normalizedItems.map((i) => i.name).join(', ')
  ).slice(0, 180);

  await runTransaction(db, async (tx) => {
    const [cSnap, oldTxSnap] = await Promise.all([tx.get(cRef), tx.get(txRef)]);
    if (!cSnap.exists() || !oldTxSnap.exists()) {
      throw new Error('Transaction or customer record no longer exists.');
    }

    const oldData = oldTxSnap.data();
    const oldTotalAmount = roundMoney(Number(oldData.totalAmount ?? 0));
    const oldExchangePrev = roundMoney(Number(oldData.oldExchangeAmount ?? 0));
    const oldInitialPaid = roundMoney(Number(oldData.initialPaid ?? 0));

    const prevBilled = roundMoney(Number(cSnap.data().totalBilled ?? 0));
    const prevPaid = roundMoney(Number(cSnap.data().totalPaid ?? 0));

    const nextBilled = roundMoney(prevBilled + (totalAmount - oldTotalAmount));
    const nextPaid = roundMoney(
      prevPaid + (initialPaid + oldExchangeAmount - (oldInitialPaid + oldExchangePrev))
    );
    const nextBalance = roundMoney(nextBilled - nextPaid);

    const commitmentDateMs =
      input.commitmentDate && Number.isFinite(input.commitmentDate)
        ? input.commitmentDate
        : null;
    const commitmentNote = commitmentDateMs ? (input.commitmentNote || '').trim().slice(0, 300) : '';
    const interestEnabled = Boolean(input.interestEnabled ?? false);
    const interestRateMonthly =
      interestEnabled && Number.isFinite(input.interestRateMonthly) && (input.interestRateMonthly ?? 0) > 0
        ? Number(input.interestRateMonthly)
        : 0;
    const txUpdatePayload: Record<string, unknown> = {
      date: Timestamp.fromMillis(input.date),
      billBookNo,
      billNo,
      itemName: derivedItemName,
      items: normalizedItems,
      subtotalAmount,
      discountAmount,
      totalAmount,
      oldExchangeAmount,
      oldExchangeDetails: input.oldExchangeDetails.trim(),
      netPayable,
      initialPaid,
      balanceAtPurchase,
      weightGrams: input.weightGrams,
      metalPurity: input.metalPurity,
      notes: input.notes.trim(),
      commitmentDate: commitmentDateMs ? Timestamp.fromMillis(commitmentDateMs) : null,
      commitmentNote,
      interestEnabled,
      interestRateMonthly,
    };
    if (input.hardCopyAdded !== undefined) {
      txUpdatePayload.hardCopyAdded = Boolean(input.hardCopyAdded);
    }
    tx.update(txRef, txUpdatePayload);

    tx.update(cRef, {
      totalBilled: nextBilled,
      totalPaid: nextPaid,
      balanceDue: nextBalance,
    });
  });

  await syncCustomerDerivedMetadata(uid, customerId);
}

export async function deleteSaleTransaction(
  uid: string,
  customerId: string,
  txId: string
): Promise<void> {
  const db = getFirebaseDb();
  const txRef = transactionDocRef(uid, customerId, txId);
  const cRef = customerDocRef(uid, customerId);

  await runTransaction(db, async (tx) => {
    const [cSnap, oldTxSnap] = await Promise.all([tx.get(cRef), tx.get(txRef)]);
    if (!cSnap.exists() || !oldTxSnap.exists()) {
      throw new Error('Transaction or customer record no longer exists.');
    }

    const oldData = oldTxSnap.data();
    const oldTotalAmount = roundMoney(Number(oldData.totalAmount ?? 0));
    const oldExchangePrev = roundMoney(Number(oldData.oldExchangeAmount ?? 0));
    const oldInitialPaid = roundMoney(Number(oldData.initialPaid ?? 0));

    const prevBilled = roundMoney(Number(cSnap.data().totalBilled ?? 0));
    const prevPaid = roundMoney(Number(cSnap.data().totalPaid ?? 0));

    const nextBilled = roundMoney(Math.max(0, prevBilled - oldTotalAmount));
    const nextPaid = roundMoney(
      Math.max(0, prevPaid - (oldInitialPaid + oldExchangePrev))
    );
    const nextBalance = roundMoney(nextBilled - nextPaid);

    tx.delete(txRef);
    tx.update(cRef, {
      totalBilled: nextBilled,
      totalPaid: nextPaid,
      balanceDue: nextBalance,
    });
  });

  await syncCustomerDerivedMetadata(uid, customerId);
}

export async function addJamaPayment(
  uid: string,
  customerId: string,
  input: PaymentInput,
  customerHint?: Pick<Customer, 'balanceDue' | 'lastTransactionDate'>
): Promise<string> {
  const db = getFirebaseDb();
  const payRef = doc(paymentsCollectionRef(uid, customerId));
  const cRef = customerDocRef(uid, customerId);
  const amount = roundMoney(input.amount);
  const nowMs = Date.now();

  const hardCopyAdded = Boolean(input.hardCopyAdded ?? false);

  const payPayload = {
    date: Timestamp.fromMillis(input.date),
    amount,
    mode: input.mode,
    linkedTxId: input.linkedTxId,
    notes: input.notes.trim(),
    hardCopyAdded,
    createdAt: Timestamp.fromMillis(nowMs),
  };

  // Single atomic writeBatch with increment() avoids multi-round-trip runTransaction lag
  const batch = writeBatch(db);
  batch.set(payRef, payPayload);

  const updatePayload: Record<string, unknown> = {
    totalPaid: increment(amount),
    balanceDue: increment(-amount),
    lastTransactionDate: Timestamp.fromMillis(
      customerHint
        ? Math.max(customerHint.lastTransactionDate || 0, input.date)
        : input.date
    ),
  };
  if (!hardCopyAdded) {
    updatePayload.pendingHardCopyCount = increment(1);
  }
  if (customerHint && roundMoney(customerHint.balanceDue - amount) <= 0) {
    updatePayload.nextCommitmentDate = null;
    updatePayload.commitmentNote = '';
    updatePayload.oldestUnpaidBillDate = null;
    // Note: NEVER clear hasEverDefaulted when settling! Sticky D must remain.
  }

  batch.update(cRef, updatePayload);
  await commitFast(batch.commit(), 'Jama Sync Error');

  return payRef.id;
}

export async function updateJamaPayment(
  uid: string,
  customerId: string,
  paymentId: string,
  input: PaymentInput
): Promise<void> {
  const db = getFirebaseDb();
  const payRef = paymentDocRef(uid, customerId, paymentId);
  const cRef = customerDocRef(uid, customerId);
  const amount = roundMoney(input.amount);

  await runTransaction(db, async (tx) => {
    const [cSnap, oldPaySnap] = await Promise.all([tx.get(cRef), tx.get(payRef)]);
    if (!cSnap.exists() || !oldPaySnap.exists()) {
      throw new Error('Payment or customer record no longer exists.');
    }
    const oldAmount = roundMoney(Number(oldPaySnap.data().amount ?? 0));
    const prevBilled = roundMoney(Number(cSnap.data().totalBilled ?? 0));
    const prevPaid = roundMoney(Number(cSnap.data().totalPaid ?? 0));

    const nextPaid = roundMoney(prevPaid + (amount - oldAmount));
    const nextBalance = roundMoney(prevBilled - nextPaid);

    const payUpdate: Record<string, unknown> = {
      date: Timestamp.fromMillis(input.date),
      amount,
      mode: input.mode,
      linkedTxId: input.linkedTxId,
      notes: input.notes.trim(),
    };
    if (input.hardCopyAdded !== undefined) {
      payUpdate.hardCopyAdded = Boolean(input.hardCopyAdded);
    }
    tx.update(payRef, payUpdate);
    tx.update(cRef, {
      totalPaid: nextPaid,
      balanceDue: nextBalance,
    });
  });

  await syncCustomerDerivedMetadata(uid, customerId);
}

export async function deleteJamaPayment(
  uid: string,
  customerId: string,
  paymentId: string
): Promise<void> {
  const db = getFirebaseDb();
  const payRef = paymentDocRef(uid, customerId, paymentId);
  const cRef = customerDocRef(uid, customerId);

  await runTransaction(db, async (tx) => {
    const [cSnap, oldPaySnap] = await Promise.all([tx.get(cRef), tx.get(payRef)]);
    if (!cSnap.exists() || !oldPaySnap.exists()) {
      throw new Error('Payment or customer record no longer exists.');
    }
    const oldAmount = roundMoney(Number(oldPaySnap.data().amount ?? 0));
    const prevBilled = roundMoney(Number(cSnap.data().totalBilled ?? 0));
    const prevPaid = roundMoney(Number(cSnap.data().totalPaid ?? 0));

    const nextPaid = roundMoney(Math.max(0, prevPaid - oldAmount));
    const nextBalance = roundMoney(prevBilled - nextPaid);

    tx.delete(payRef);
    tx.update(cRef, {
      totalPaid: nextPaid,
      balanceDue: nextBalance,
    });
  });

  await syncCustomerDerivedMetadata(uid, customerId);
}

export async function setSaleHardCopyAdded(
  uid: string,
  customerId: string,
  txId: string,
  added: boolean
): Promise<void> {
  await updateDoc(transactionDocRef(uid, customerId, txId), {
    hardCopyAdded: added,
  });
  await syncCustomerDerivedMetadata(uid, customerId);
}

export async function setPaymentHardCopyAdded(
  uid: string,
  customerId: string,
  paymentId: string,
  added: boolean
): Promise<void> {
  await updateDoc(paymentDocRef(uid, customerId, paymentId), {
    hardCopyAdded: added,
  });
  await syncCustomerDerivedMetadata(uid, customerId);
}

export async function fetchPendingHardCopyEntries(
  uid: string,
  customers: Customer[]
): Promise<PendingHardCopyEntry[]> {
  const candidates = customers.filter(
    (c) => c.pendingHardCopyCount === undefined || c.pendingHardCopyCount > 0
  );
  const entries: PendingHardCopyEntry[] = [];

  await Promise.all(
    candidates.map(async (customer) => {
      const [txSnap, paySnap] = await Promise.all([
        getDocs(transactionsCollectionRef(uid, customer.id)),
        getDocs(paymentsCollectionRef(uid, customer.id)),
      ]);
      const sales = txSnap.docs.map((d) => mapSaleDoc(d.id, customer.id, d.data()));
      const pays = paySnap.docs.map((d) => mapPaymentDoc(d.id, customer.id, d.data()));

      for (const s of sales) {
        if (!s.hardCopyAdded) {
          const refLabel = formatBillRef(s.billBookNo, s.billNo);
          entries.push({
            id: s.id,
            kind: 'BILL',
            customerId: customer.id,
            customerName: customer.name,
            village: customer.village,
            date: s.date,
            amount: s.totalAmount,
            title: s.itemName,
            subtitle: [refLabel, 'Saman Bill'].filter(Boolean).join(' • '),
          });
        }
      }
      for (const p of pays) {
        if (!p.hardCopyAdded) {
          entries.push({
            id: p.id,
            kind: 'JAMA',
            customerId: customer.id,
            customerName: customer.name,
            village: customer.village,
            date: p.date,
            amount: p.amount,
            title: `${p.mode} Jama`,
            subtitle: p.notes || 'Installment Jama',
          });
        }
      }

      // Opportunistically persist derived count for legacy docs missing the field
      const computedPending =
        sales.filter((s) => !s.hardCopyAdded).length +
        pays.filter((p) => !p.hardCopyAdded).length;
      if (customer.pendingHardCopyCount === undefined || customer.pendingHardCopyCount !== computedPending) {
        void updateDoc(customerDocRef(uid, customer.id), {
          pendingHardCopyCount: computedPending,
        }).catch(() => {});
      }
    })
  );

  entries.sort((a, b) => b.date - a.date);
  return entries;
}

export async function fetchAllLedgerDataForBackup(uid: string): Promise<{
  customers: Customer[];
  transactions: SaleTransaction[];
  payments: JamaPayment[];
}> {
  const custSnap = await getDocs(customersCollectionRef(uid));
  const customers = custSnap.docs.map((d) => mapCustomerDoc(d.id, d.data()));

  const allTransactions: SaleTransaction[] = [];
  const allPayments: JamaPayment[] = [];

  await Promise.all(
    customers.map(async (customer) => {
      const [txSnap, paySnap] = await Promise.all([
        getDocs(transactionsCollectionRef(uid, customer.id)),
        getDocs(paymentsCollectionRef(uid, customer.id)),
      ]);
      const customerTxs = txSnap.docs.map((d) => mapSaleDoc(d.id, customer.id, d.data()));
      const customerPays = paySnap.docs.map((d) => mapPaymentDoc(d.id, customer.id, d.data()));
      allTransactions.push(...customerTxs);
      allPayments.push(...customerPays);

      await writeCachedLedger(uid, customer.id, {
        transactions: customerTxs,
        payments: customerPays,
      });
    })
  );

  customers.sort((a, b) => b.balanceDue - a.balanceDue);
  allTransactions.sort((a, b) => b.date - a.date);
  allPayments.sort((a, b) => b.date - a.date);

  return {
    customers,
    transactions: allTransactions,
    payments: allPayments,
  };
}
