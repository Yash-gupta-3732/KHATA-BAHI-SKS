import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Linking } from 'react-native';

import { useAuth } from '@/context/AuthContext';
import { showAlert } from '@/utils/dialogs';
import {
  CustomerInput,
  PaymentInput,
  SaleInput,
  addJamaPayment,
  addSaleTransaction,
  createCustomer,
  deleteCustomerCascade,
  deleteJamaPayment,
  deleteSaleTransaction,
  fetchAllLedgerDataForBackup,
  fetchPendingHardCopyEntries,
  markCustomerDefaulted,
  resetCustomerDefaulterHistory,
  saveShopProfile,
  setCustomerManualCategory,
  setPaymentHardCopyAdded,
  setSaleHardCopyAdded,
  subscribeCustomerDetail,
  subscribeCustomerPayments,
  subscribeCustomerTransactions,
  subscribeCustomers,
  subscribeShopProfile,
  syncCustomerDerivedMetadata,
  updateCustomerInfo,
  updateJamaPayment,
  updateSaleTransaction,
} from '@/services/khataService';
import {
  GirviInput,
  GirviReleaseInput,
  createGirviEntry,
  deleteGirviEntry,
  reopenGirviEntry,
  releaseGirviEntry,
  setGirviHardCopyAdded,
  subscribeGirviEntries,
  updateGirviEntry,
} from '@/services/girviService';
import {
  readCachedCustomers,
  readCachedGirvi,
  readCachedShopProfile,
} from '@/services/offlineCache';
import {
  CUSTOMER_CATEGORY_OPTIONS,
  Customer,
  CustomerCategory,
  DEFAULT_SHOP_PROFILE,
  GirviEntry,
  JamaPayment,
  KhataFilterState,
  PendingHardCopyEntry,
  SaleTransaction,
  ShopProfile,
  VillageSummary,
} from '@/types/khata';
import {
  CommitmentStatus,
  buildSmsReminderText,
  buildSmsUrl,
  buildWhatsAppReminderText,
  buildWhatsAppUrl,
  endOfDayMs,
  formatBillRef,
  getAllCustomerRelations,
  getAllPhones,
  getCommitmentStatus,
  isValidIndianPhone,
  normalizeVillage,
  resolveRelationType,
  sanitizeAadhaar,
  sanitizeAlternatePhones,
  sanitizeIndianPhone,
  sanitizeRelations,
  startOfDayMs,
  startOfMonthMs,
  stripRelationPrefix,
} from '@/utils/format';
import {
  computeOldestUnpaidBillDate,
  resolveCustomerCategory,
} from '@/utils/category';
import {
  buildGirviSmsText,
  buildGirviWhatsAppText,
  calculateGirviInterest,
} from '@/utils/girvi';
import {
  computeCustomerTotalsFromLedger,
  computePerBillLiveStatus,
  summarizeSaleMetals,
} from '@/utils/ledger';

export const DEFAULT_KHATA_FILTER: KhataFilterState = {
  search: '',
  village: 'ALL',
  status: 'ALL',
  category: 'ALL',
  metal: 'ALL',
  year: 'ALL',
  dateRange: 'ALL_TIME',
  customStartDate: null,
  customEndDate: null,
  sortBy: 'HIGHEST_BAAKI',
};

// Initial sample records used ONLY when the user explicitly enters local Demo Preview mode
function buildInitialDemoData(): {
  customers: Customer[];
  transactions: Record<string, SaleTransaction[]>;
  payments: Record<string, JamaPayment[]>;
} {
  const now = Date.now();
  const day = 86_400_000;
  return {
    customers: [
      {
        id: 'demo-c1',
        name: 'Ramesh Verma',
        relationType: 'S/O',
        fatherName: 'Shri Ramashankar Verma',
        village: 'Ramnagar',
        paraMohalla: 'Bazaar Para',
        landmark: 'Shiv Mandir ke paas',
        phone: '9876543210',
        totalBilled: 78500,
        totalPaid: 45000,
        balanceDue: 33500,
        metalsPurchased: ['Gold'],
        hasOldExchange: true,
        lastTransactionDate: now - 2 * day,
        createdAt: now - 30 * day,
        latestItemSummary: 'Mangalsutra (12 Dec 2026)',
        oldestUnpaidBillDate: now - 15 * day,
        hasEverDefaulted: false,
        billRefs: ['Book 1 • Bill #101'],
        nextCommitmentDate: now - 2 * day,
        commitmentNote: 'Fasal ke baad dene ka vaada',
        pendingHardCopyCount: 2,
      },
      {
        id: 'demo-c2',
        name: 'Sunita Devi',
        relationType: 'W/O',
        fatherName: 'Rajeshwar Prasad',
        village: 'Bishunpur',
        paraMohalla: 'Naya Mohalla',
        landmark: 'Primary School ke saamne',
        phone: '9839011223',
        totalBilled: 24000,
        totalPaid: 9000,
        balanceDue: 15000,
        metalsPurchased: ['Silver'],
        hasOldExchange: false,
        lastTransactionDate: now - 5 * day,
        createdAt: now - 20 * day,
        latestItemSummary: 'Payal (09 Dec 2026)',
        billRefs: ['Book 1 • Bill #102'],
        nextCommitmentDate: now + 3 * day,
        commitmentNote: 'Salary aane ke baad jama',
        pendingHardCopyCount: 1,
        oldestUnpaidBillDate: now - 10 * day,
        hasEverDefaulted: false,
      },
      {
        id: 'demo-c3',
        name: 'Mahesh Yadav',
        relationType: 'S/O',
        fatherName: 'Shri Sukhdev Yadav',
        village: 'Ramnagar',
        paraMohalla: 'Station Para',
        landmark: 'Sharma ji ke ghar ke bagal mein',
        phone: '9415098765',
        totalBilled: 18500,
        totalPaid: 18500,
        balanceDue: 0,
        metalsPurchased: ['Gold'],
        hasOldExchange: false,
        lastTransactionDate: now - 10 * day,
        createdAt: now - 45 * day,
        latestItemSummary: 'Ring (04 Dec 2026)',
        billRefs: ['Book 1 • Bill #103'],
        nextCommitmentDate: null,
        commitmentNote: '',
        pendingHardCopyCount: 0,
        oldestUnpaidBillDate: null,
        hasEverDefaulted: false,
      },
      {
        id: 'demo-c4',
        name: 'Harishankar Patel',
        relationType: 'S/O',
        fatherName: 'Shri Deendayal Patel',
        village: 'Bishunpur',
        paraMohalla: 'Purana Para',
        landmark: 'Aam ke ped ke paas',
        phone: '9755012345',
        totalBilled: 12000,
        totalPaid: 2000,
        balanceDue: 10000,
        metalsPurchased: ['Silver'],
        hasOldExchange: false,
        lastTransactionDate: now - 410 * day,
        createdAt: now - 410 * day,
        latestItemSummary: 'Silver Chain (10 Nov 2025)',
        billRefs: ['Book 1 • Bill #042'],
        nextCommitmentDate: null,
        commitmentNote: '',
        pendingHardCopyCount: 0,
        oldestUnpaidBillDate: now - 410 * day,
        hasEverDefaulted: true,
      },
    ],
    transactions: {
      'demo-c1': [
        {
          id: 'demo-t1',
          customerId: 'demo-c1',
          type: 'SALE',
          date: now - 15 * day,
          billBookNo: '1',
          billNo: '101',
          itemName: 'Mangalsutra',
          totalAmount: 78500,
          oldExchangeAmount: 10000,
          oldExchangeDetails: 'Old broken gold chain 1.8g',
          netPayable: 68500,
          initialPaid: 20000,
          balanceAtPurchase: 48500,
          weightGrams: 11.4,
          metalPurity: '22K Gold',
          notes: 'Shaadi order',
          commitmentDate: now - 2 * day,
          commitmentNote: 'Fasal ke baad dene ka vaada',
          hardCopyAdded: false,
          createdAt: now - 15 * day,
        },
      ],
      'demo-c2': [
        {
          id: 'demo-t2',
          customerId: 'demo-c2',
          type: 'SALE',
          date: now - 10 * day,
          billBookNo: '1',
          billNo: '102',
          itemName: 'Payal',
          totalAmount: 24000,
          oldExchangeAmount: 0,
          oldExchangeDetails: '',
          netPayable: 24000,
          initialPaid: 5000,
          balanceAtPurchase: 19000,
          weightGrams: 220,
          metalPurity: 'Silver',
          notes: 'Heavy bridal payal',
          commitmentDate: now + 3 * day,
          commitmentNote: 'Salary aane ke baad jama',
          hardCopyAdded: false,
          createdAt: now - 10 * day,
        },
      ],
      'demo-c3': [
        {
          id: 'demo-t3',
          customerId: 'demo-c3',
          type: 'SALE',
          date: now - 18 * day,
          billBookNo: '1',
          billNo: '103',
          itemName: 'Ring',
          totalAmount: 18500,
          oldExchangeAmount: 0,
          oldExchangeDetails: '',
          netPayable: 18500,
          initialPaid: 18500,
          balanceAtPurchase: 0,
          weightGrams: 2.6,
          metalPurity: '22K Gold',
          notes: 'Cash settled',
          commitmentDate: null,
          commitmentNote: '',
          hardCopyAdded: true,
          createdAt: now - 18 * day,
        },
      ],
      'demo-c4': [
        {
          id: 'demo-t4',
          customerId: 'demo-c4',
          type: 'SALE',
          date: now - 410 * day,
          billBookNo: '1',
          billNo: '042',
          itemName: 'Silver Chain',
          totalAmount: 12000,
          oldExchangeAmount: 0,
          oldExchangeDetails: '',
          netPayable: 12000,
          initialPaid: 2000,
          balanceAtPurchase: 10000,
          weightGrams: 110,
          metalPurity: 'Silver',
          notes: 'Purana udhaar',
          commitmentDate: null,
          commitmentNote: '',
          hardCopyAdded: true,
          createdAt: now - 410 * day,
        },
      ],
    },
    payments: {
      'demo-c1': [
        {
          id: 'demo-p1',
          customerId: 'demo-c1',
          date: now - 2 * day,
          amount: 15000,
          mode: 'UPI',
          linkedTxId: 'demo-t1',
          notes: 'First kist via PhonePe',
          hardCopyAdded: false,
          createdAt: now - 2 * day,
        },
      ],
      'demo-c2': [
        {
          id: 'demo-p2',
          customerId: 'demo-c2',
          date: now - 5 * day,
          amount: 4000,
          mode: 'Cash',
          linkedTxId: 'demo-t2',
          notes: 'Cash jama at shop',
          hardCopyAdded: true,
          createdAt: now - 5 * day,
        },
      ],
      'demo-c3': [],
      'demo-c4': [],
    },
  };
}

export interface CategorySummary {
  category: CustomerCategory;
  count: number;
  totalBaaki: number;
}

function buildInitialDemoGirvi(): GirviEntry[] {
  const now = Date.now();
  const day = 86_400_000;
  return [
    {
      id: 'demo-g1',
      customerName: 'Mohan Lal Sahu',
      relationType: 'S/O',
      fatherName: 'Shri Bholaram Sahu',
      village: 'Ramnagar',
      paraMohalla: 'Bazaar Para',
      landmark: 'Talab ke paas',
      phone: '9826012345',
      packetNo: 'G-101',
      itemName: 'Gold Chain',
      metal: 'Gold',
      purity: '22K',
      weightGrams: 12.5,
      principalAmount: 45000,
      interestRateMonthly: 2,
      girviDate: now - 75 * day,
      commitmentDate: now + 5 * day,
      commitmentNote: 'Agle hafte chhudayenge',
      notes: 'Packet locker 1',
      hardCopyAdded: false,
      status: 'ACTIVE',
      releaseDate: null,
      releaseInterestAmount: null,
      releaseTotalPaid: null,
      releaseMode: null,
      releaseNotes: '',
      createdAt: now - 75 * day,
      updatedAt: now - 75 * day,
    },
    {
      id: 'demo-g2',
      customerName: 'Kavita Bai',
      relationType: 'W/O',
      fatherName: 'Dinesh Verma',
      village: 'Bishunpur',
      paraMohalla: 'School Para',
      landmark: '',
      phone: '9425511223',
      packetNo: 'G-102',
      itemName: 'Silver Payal (1 Jodi)',
      metal: 'Silver',
      purity: 'Silver',
      weightGrams: 250,
      principalAmount: 10000,
      interestRateMonthly: 3,
      girviDate: now - 40 * day,
      commitmentDate: null,
      commitmentNote: '',
      notes: '',
      hardCopyAdded: true,
      status: 'ACTIVE',
      releaseDate: null,
      releaseInterestAmount: null,
      releaseTotalPaid: null,
      releaseMode: null,
      releaseNotes: '',
      createdAt: now - 40 * day,
      updatedAt: now - 40 * day,
    },
    {
      id: 'demo-g3',
      customerName: 'Suresh Tiwari',
      relationType: 'S/O',
      fatherName: 'Shri Ramnaresh Tiwari',
      village: 'Ramnagar',
      paraMohalla: '',
      landmark: '',
      phone: '9981122334',
      packetNo: 'G-095',
      itemName: 'Gold Ring',
      metal: 'Gold',
      purity: '22K',
      weightGrams: 4.2,
      principalAmount: 15000,
      interestRateMonthly: 2,
      girviDate: now - 90 * day,
      commitmentDate: null,
      commitmentNote: '',
      notes: '',
      hardCopyAdded: true,
      status: 'RELEASED',
      releaseDate: now - 5 * day,
      releaseInterestAmount: 850,
      releaseTotalPaid: 15850,
      releaseMode: 'Cash',
      releaseNotes: 'Full cash settled',
      createdAt: now - 90 * day,
      updatedAt: now - 5 * day,
    },
  ];
}

export interface GirviSummary {
  activeCount: number;
  releasedCount: number;
  totalActivePrincipal: number;
  totalActiveInterest: number;
  totalActivePayable: number;
  pendingHardCopyCount: number;
}

interface ShopDataContextValue {
  customers: Customer[];
  girviEntries: GirviEntry[];
  girviSummary: GirviSummary;
  shopProfile: ShopProfile;
  isLoadingData: boolean;
  syncError: string | null;
  totalMarketBaaki: number;
  totalJamaCollected: number;
  activeUdhaarCount: number;
  categorySummaries: CategorySummary[];
  commitmentReminders: { customer: Customer; status: CommitmentStatus }[];
  totalPendingHardCopyCount: number;
  hasUnsyncedHardCopyDocs: boolean;
  villageSummaries: VillageSummary[];
  availableVillages: string[];
  availableParaMohallas: string[];
  availableYears: string[];
  khataFilter: KhataFilterState;
  setKhataFilter: React.Dispatch<React.SetStateAction<KhataFilterState>>;
  resetKhataFilter: () => void;
  filteredCustomers: Customer[];
  // Operations
  saveShopSettings: (profile: ShopProfile) => Promise<void>;
  addCustomer: (input: CustomerInput) => Promise<string>;
  editCustomer: (customerId: string, input: CustomerInput) => Promise<void>;
  removeCustomer: (customerId: string) => Promise<void>;
  updateCustomerCategory: (
    customerId: string,
    manualCategory: CustomerCategory | null
  ) => Promise<void>;
  clearCustomerDefaulterFlag: (customerId: string) => Promise<void>;
  addSale: (customerId: string, input: SaleInput) => Promise<string>;
  editSale: (customerId: string, txId: string, input: SaleInput) => Promise<void>;
  removeSale: (customerId: string, txId: string) => Promise<void>;
  addPayment: (customerId: string, input: PaymentInput) => Promise<string>;
  editPayment: (customerId: string, paymentId: string, input: PaymentInput) => Promise<void>;
  removePayment: (customerId: string, paymentId: string) => Promise<void>;
  toggleSaleHardCopy: (customerId: string, txId: string, added: boolean) => Promise<void>;
  togglePaymentHardCopy: (customerId: string, paymentId: string, added: boolean) => Promise<void>;
  getPendingHardCopyList: () => Promise<PendingHardCopyEntry[]>;
  reconcileCustomer: (customerId: string) => Promise<void>;
  subscribeLedgerForCustomer: (
    customerId: string,
    handlers: {
      onCustomer: (c: Customer | null) => void;
      onTransactions: (txs: SaleTransaction[]) => void;
      onPayments: (pays: JamaPayment[]) => void;
    }
  ) => () => void;
  getAllBackupData: () => Promise<{
    customers: Customer[];
    transactions: SaleTransaction[];
    payments: JamaPayment[];
  }>;
  sendWhatsAppReminder: (
    customer: Customer,
    options?: {
      latestItemOverride?: string;
      interestAmount?: number;
      onMissingPhone?: () => void;
    }
  ) => Promise<void>;
  sendSmsReminder: (
    customer: Customer,
    options?: {
      latestItemOverride?: string;
      interestAmount?: number;
      onMissingPhone?: () => void;
    }
  ) => Promise<void>;
  // Girvi Operations
  addGirvi: (input: GirviInput) => Promise<string>;
  editGirvi: (girviId: string, input: GirviInput) => Promise<void>;
  releaseGirvi: (girviId: string, input: GirviReleaseInput) => Promise<void>;
  reopenGirvi: (girviId: string) => Promise<void>;
  toggleGirviHardCopy: (girviId: string, added: boolean) => Promise<void>;
  removeGirvi: (girviId: string) => Promise<void>;
  sendGirviWhatsAppReminder: (
    entry: GirviEntry,
    options?: { onMissingPhone?: () => void }
  ) => Promise<void>;
  sendGirviSmsReminder: (
    entry: GirviEntry,
    options?: { onMissingPhone?: () => void }
  ) => Promise<void>;
}

const ShopDataContext = createContext<ShopDataContextValue | null>(null);

export function ShopDataProvider({ children }: { children: React.ReactNode }) {
  const { uid, isDemoMode } = useAuth();
  const [customersState, setCustomersState] = useState<Customer[]>([]);
  const [girviState, setGirviState] = useState<GirviEntry[]>([]);
  const [shopProfileState, setShopProfileState] = useState<ShopProfile>(DEFAULT_SHOP_PROFILE);
  const [isLoadingState, setIsLoadingState] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [khataFilter, setKhataFilter] = useState<KhataFilterState>(DEFAULT_KHATA_FILTER);
  const [anchorNowMs] = useState(() => Date.now());

  // Local state store used only in Demo Preview mode
  const [demoStore, setDemoStore] = useState(buildInitialDemoData);
  const [demoGirvi, setDemoGirvi] = useState<GirviEntry[]>(buildInitialDemoGirvi);

  const customers = useMemo(() => {
    if (!uid) return [];
    return isDemoMode ? demoStore.customers : customersState;
  }, [uid, isDemoMode, demoStore.customers, customersState]);

  const girviEntries = useMemo(() => {
    if (!uid) return [];
    return isDemoMode ? demoGirvi : girviState;
  }, [uid, isDemoMode, demoGirvi, girviState]);

  const shopProfile = uid ? shopProfileState : DEFAULT_SHOP_PROFILE;
  const isLoadingData = uid && !isDemoMode ? isLoadingState : false;

  useEffect(() => {
    if (!uid || isDemoMode) {
      return;
    }

    let isMounted = true;

    void Promise.all([
      readCachedCustomers(uid),
      readCachedGirvi(uid),
      readCachedShopProfile(uid),
    ]).then(([cachedCust, cachedGirvi, cachedProfile]) => {
      if (!isMounted) return;
      if (cachedCust) setCustomersState(cachedCust);
      if (cachedGirvi) setGirviState(cachedGirvi);
      setShopProfileState(cachedProfile);
    });

    const unsubCust = subscribeCustomers(
      uid,
      (list) => {
        if (!isMounted) return;
        setCustomersState(list);
        setIsLoadingState(false);
        setSyncError(null);
      },
      (err) => {
        if (!isMounted) return;
        setSyncError(err.message);
        setIsLoadingState(false);
      }
    );

    const unsubGirvi = subscribeGirviEntries(
      uid,
      (list) => {
        if (!isMounted) return;
        setGirviState(list);
      },
      () => {
        // Non-fatal; offline cache remains visible
      }
    );

    const unsubProfile = subscribeShopProfile(
      uid,
      (profile) => {
        if (!isMounted) return;
        setShopProfileState(profile);
      },
      () => {
        // Non-fatal; fallback profile remains active
      }
    );

    return () => {
      isMounted = false;
      unsubCust();
      unsubGirvi();
      unsubProfile();
    };
  }, [uid, isDemoMode]);

  const totalMarketBaaki = useMemo(
    () => customers.reduce((sum, c) => sum + Math.max(0, c.balanceDue), 0),
    [customers]
  );

  const totalJamaCollected = useMemo(
    () => customers.reduce((sum, c) => sum + Math.max(0, c.totalPaid), 0),
    [customers]
  );

  const activeUdhaarCount = useMemo(
    () => customers.filter((c) => c.balanceDue > 0).length,
    [customers]
  );

  const categorySummaries = useMemo<CategorySummary[]>(() => {
    const map: Record<CustomerCategory, CategorySummary> = {
      A: { category: 'A', count: 0, totalBaaki: 0 },
      B: { category: 'B', count: 0, totalBaaki: 0 },
      C: { category: 'C', count: 0, totalBaaki: 0 },
      D: { category: 'D', count: 0, totalBaaki: 0 },
    };
    for (const c of customers) {
      const resolved = resolveCustomerCategory(c, anchorNowMs);
      map[resolved.category].count += 1;
      if (c.balanceDue > 0) {
        map[resolved.category].totalBaaki += c.balanceDue;
      }
    }
    return CUSTOMER_CATEGORY_OPTIONS.map((code) => map[code]);
  }, [customers, anchorNowMs]);

  const commitmentReminders = useMemo(() => {
    const items: { customer: Customer; status: CommitmentStatus }[] = [];
    for (const customer of customers) {
      const status = getCommitmentStatus(
        customer.nextCommitmentDate,
        customer.balanceDue,
        anchorNowMs
      );
      if (status) {
        items.push({ customer, status });
      }
    }
    items.sort((a, b) => a.status.daysDiff - b.status.daysDiff || b.customer.balanceDue - a.customer.balanceDue);
    return items;
  }, [customers, anchorNowMs]);

  const totalPendingHardCopyCount = useMemo(
    () => customers.reduce((sum, c) => sum + (c.pendingHardCopyCount ?? 0), 0),
    [customers]
  );

  const hasUnsyncedHardCopyDocs = useMemo(
    () => customers.some((c) => c.pendingHardCopyCount === undefined),
    [customers]
  );

  const girviSummary = useMemo<GirviSummary>(() => {
    let activeCount = 0;
    let releasedCount = 0;
    let totalActivePrincipal = 0;
    let totalActiveInterest = 0;
    let pendingHardCopyCount = 0;

    for (const g of girviEntries) {
      if (!g.hardCopyAdded) pendingHardCopyCount += 1;
      if (g.status === 'ACTIVE') {
        activeCount += 1;
        totalActivePrincipal += g.principalAmount;
        const calc = calculateGirviInterest(
          g.principalAmount,
          g.interestRateMonthly,
          g.girviDate,
          anchorNowMs
        );
        totalActiveInterest += calc.interestAmount;
      } else {
        releasedCount += 1;
      }
    }

    return {
      activeCount,
      releasedCount,
      totalActivePrincipal: Math.round(totalActivePrincipal),
      totalActiveInterest: Math.round(totalActiveInterest),
      totalActivePayable: Math.round(totalActivePrincipal + totalActiveInterest),
      pendingHardCopyCount,
    };
  }, [girviEntries, anchorNowMs]);

  const villageSummaries = useMemo<VillageSummary[]>(() => {
    const map = new Map<string, VillageSummary>();
    for (const c of customers) {
      const villageName = c.village || 'Unspecified';
      const existing = map.get(villageName) || {
        village: villageName,
        totalCustomers: 0,
        pendingCustomers: 0,
        totalBaaki: 0,
        totalBilled: 0,
        totalPaid: 0,
      };
      existing.totalCustomers += 1;
      if (c.balanceDue > 0) {
        existing.pendingCustomers += 1;
        existing.totalBaaki += c.balanceDue;
      }
      existing.totalBilled += c.totalBilled;
      existing.totalPaid += c.totalPaid;
      map.set(villageName, existing);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.totalBaaki - a.totalBaaki || a.village.localeCompare(b.village)
    );
  }, [customers]);

  const availableVillages = useMemo(() => {
    const set = new Set<string>();
    for (const c of customers) {
      if (c.village) set.add(c.village);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customers]);

  const availableParaMohallas = useMemo(() => {
    const set = new Set<string>();
    for (const c of customers) {
      const p = c.paraMohalla?.trim();
      if (p) set.add(p);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customers]);

  const availableYears = useMemo(() => {
    const set = new Set<number>([new Date(anchorNowMs).getFullYear()]);
    for (const c of customers) {
      if (c.lastTransactionDate) set.add(new Date(c.lastTransactionDate).getFullYear());
      if (c.createdAt) set.add(new Date(c.createdAt).getFullYear());
      if (c.oldestUnpaidBillDate) set.add(new Date(c.oldestUnpaidBillDate).getFullYear());
    }
    return Array.from(set)
      .filter((y) => Number.isFinite(y) && y >= 2000 && y <= 2100)
      .sort((a, b) => b - a)
      .map(String);
  }, [customers, anchorNowMs]);

  const filteredCustomers = useMemo(() => {
    const q = khataFilter.search.trim().toLowerCase();
    const now = anchorNowMs;
    const todayStart = startOfDayMs(now);
    const monthStart = startOfMonthMs(now);
    const threeMonthsAgo = now - 90 * 86_400_000;

    const result = customers.filter((c) => {
      if (q) {
        const relNames = getAllCustomerRelations(c).map((r) => r.name).join(' ');
        const hay = `${c.name} ${c.fatherName} ${relNames} ${c.village} ${c.paraMohalla || ''} ${c.landmark || ''} ${getAllPhones(c).join(' ')} ${c.aadhaarNo || ''} ${(c.billRefs || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (khataFilter.village !== 'ALL') {
        const v = c.village || 'Unspecified';
        if (v !== khataFilter.village) return false;
      }

      if (khataFilter.status === 'BAAKI_PENDING' && c.balanceDue <= 0) return false;
      if (khataFilter.status === 'SETTLED' && c.balanceDue > 0) return false;
      if (
        khataFilter.status === 'COMMITMENT_DUE' &&
        !getCommitmentStatus(c.nextCommitmentDate, c.balanceDue, anchorNowMs)
      ) {
        return false;
      }
      if (khataFilter.status === 'HARD_COPY_PENDING' && (c.pendingHardCopyCount ?? 0) <= 0) {
        return false;
      }

      if (khataFilter.category !== 'ALL') {
        const resolved = resolveCustomerCategory(c, anchorNowMs);
        if (resolved.category !== khataFilter.category) return false;
      }

      if (khataFilter.metal === 'Gold' && !c.metalsPurchased.includes('Gold')) return false;
      if (khataFilter.metal === 'Silver' && !c.metalsPurchased.includes('Silver')) return false;
      if (khataFilter.metal === 'Old Exchange' && !c.hasOldExchange) return false;

      if (khataFilter.year !== 'ALL') {
        const targetYear = Number(khataFilter.year);
        const matchLast =
          c.lastTransactionDate && new Date(c.lastTransactionDate).getFullYear() === targetYear;
        const matchCreated =
          c.createdAt && new Date(c.createdAt).getFullYear() === targetYear;
        const matchOldestUnpaid =
          c.oldestUnpaidBillDate &&
          new Date(c.oldestUnpaidBillDate).getFullYear() === targetYear;
        if (!matchLast && !matchCreated && !matchOldestUnpaid) return false;
      }

      const d = c.lastTransactionDate;
      if (khataFilter.dateRange === 'TODAY' && d < todayStart) return false;
      if (khataFilter.dateRange === 'THIS_MONTH' && d < monthStart) return false;
      if (khataFilter.dateRange === 'LAST_3_MONTHS' && d < threeMonthsAgo) return false;
      if (khataFilter.dateRange === 'CUSTOM') {
        if (khataFilter.customStartDate && d < startOfDayMs(khataFilter.customStartDate)) {
          return false;
        }
        if (khataFilter.customEndDate && d > endOfDayMs(khataFilter.customEndDate)) {
          return false;
        }
      }

      return true;
    });

    result.sort((a, b) => {
      switch (khataFilter.sortBy) {
        case 'HIGHEST_BAAKI':
          return b.balanceDue - a.balanceDue || b.lastTransactionDate - a.lastTransactionDate;
        case 'RECENT_ACTIVITY':
          return b.lastTransactionDate - a.lastTransactionDate;
        case 'NAME_AZ':
          return a.name.localeCompare(b.name);
        case 'VILLAGE':
          return a.village.localeCompare(b.village) || b.balanceDue - a.balanceDue;
      }
    });

    return result;
  }, [customers, khataFilter, anchorNowMs]);

  const resetKhataFilter = useCallback(() => {
    setKhataFilter(DEFAULT_KHATA_FILTER);
  }, []);

  const recomputeDemoCustomer = useCallback(
    (
      customer: Customer,
      txs: SaleTransaction[],
      pays: JamaPayment[]
    ): Customer => {
      const { totalBilled, totalPaid, balanceDue } = computeCustomerTotalsFromLedger(txs, pays);
      const perBillStatus = computePerBillLiveStatus(txs, pays);
      const oldestUnpaidBillDate =
        balanceDue > 0 ? computeOldestUnpaidBillDate(txs, pays) : null;
      const isNowDefaulter =
        balanceDue > 0 &&
        oldestUnpaidBillDate !== null &&
        Math.floor((startOfDayMs(Date.now()) - startOfDayMs(oldestUnpaidBillDate)) / 86_400_000) >
          365;
      const hasEverDefaulted = Boolean(customer.hasEverDefaulted) || isNowDefaulter;
      const metals = Array.from(
        new Set(txs.flatMap((t) => summarizeSaleMetals(t)))
      );
      const hasOldExchange = txs.some((t) => t.oldExchangeAmount > 0);
      const maxDate = Math.max(
        customer.createdAt,
        ...txs.map((t) => t.date),
        ...pays.map((p) => p.date)
      );
      const billRefs = Array.from(
        new Set(
          txs
            .map((t) => formatBillRef(t.billBookNo, t.billNo))
            .filter(Boolean)
        )
      );
      const latestTx = [...txs].sort((a, b) => b.date - a.date)[0];
      let earliestCommitmentTx: SaleTransaction | null = null;
      if (balanceDue > 0) {
        for (const t of txs) {
          if (!t.commitmentDate) continue;
          const liveBaaki = perBillStatus.get(t.id)?.liveBaaki ?? 0;
          if (
            liveBaaki > 0 &&
            (!earliestCommitmentTx ||
              !earliestCommitmentTx.commitmentDate ||
              t.commitmentDate < earliestCommitmentTx.commitmentDate)
          ) {
            earliestCommitmentTx = t;
          }
        }
        if (!earliestCommitmentTx) {
          for (const t of txs) {
            if (
              t.commitmentDate &&
              (!earliestCommitmentTx ||
                !earliestCommitmentTx.commitmentDate ||
                t.commitmentDate < earliestCommitmentTx.commitmentDate)
            ) {
              earliestCommitmentTx = t;
            }
          }
        }
      }
      const pendingHardCopyCount =
        txs.filter((t) => !t.hardCopyAdded).length +
        pays.filter((p) => !p.hardCopyAdded).length;
      return {
        ...customer,
        totalBilled,
        totalPaid,
        balanceDue,
        metalsPurchased: metals,
        billRefs,
        hasOldExchange,
        nextCommitmentDate: earliestCommitmentTx?.commitmentDate ?? null,
        commitmentNote: earliestCommitmentTx?.commitmentNote ?? '',
        pendingHardCopyCount,
        oldestUnpaidBillDate,
        hasEverDefaulted,
        lastTransactionDate: maxDate,
        latestItemSummary: latestTx ? `${latestTx.itemName}` : undefined,
      };
    },
    []
  );

  const saveShopSettings = useCallback(
    async (profile: ShopProfile) => {
      if (!uid) return;
      if (isDemoMode) {
        setShopProfileState(profile);
        return;
      }
      await saveShopProfile(uid, profile);
    },
    [uid, isDemoMode]
  );

  const addCustomer = useCallback(
    async (input: CustomerInput) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        const id = `demo-c-${Date.now()}`;
        const now = Date.now();
        const relations = sanitizeRelations(
          input.relations,
          input.relationType,
          input.fatherName
        );
        const newCustomer: Customer = {
          id,
          name: input.name.trim(),
          relationType:
            relations[0]?.type ??
            resolveRelationType({
              relationType: input.relationType,
              fatherName: input.fatherName,
            }),
          fatherName: relations[0]?.name ?? stripRelationPrefix(input.fatherName),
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
          billRefs: [],
          hasOldExchange: false,
          nextCommitmentDate: null,
          commitmentNote: '',
          pendingHardCopyCount: 0,
          lastTransactionDate: now,
          createdAt: now,
        };
        setDemoStore((prev) => ({
          customers: [newCustomer, ...prev.customers],
          transactions: { ...prev.transactions, [id]: [] },
          payments: { ...prev.payments, [id]: [] },
        }));
        return id;
      }
      return createCustomer(uid, input);
    },
    [uid, isDemoMode]
  );

  const editCustomer = useCallback(
    async (customerId: string, input: CustomerInput) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoStore((prev) => ({
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === customerId
              ? (() => {
                  const relations = sanitizeRelations(
                    input.relations,
                    input.relationType,
                    input.fatherName
                  );
                  return {
                    ...c,
                    name: input.name.trim(),
                    relationType:
                      relations[0]?.type ??
                      resolveRelationType({
                        relationType: input.relationType,
                        fatherName: input.fatherName,
                      }),
                    fatherName: relations[0]?.name ?? stripRelationPrefix(input.fatherName),
                    relations,
                    village: normalizeVillage(input.village),
                    paraMohalla: (input.paraMohalla || '').trim(),
                    landmark: (input.landmark || '').trim(),
                    phone: sanitizeIndianPhone(input.phone),
                    alternatePhones: sanitizeAlternatePhones(input.alternatePhones, input.phone),
                    aadhaarNo: sanitizeAadhaar(input.aadhaarNo || ''),
                  };
                })()
              : c
          ),
        }));
        return;
      }
      await updateCustomerInfo(uid, customerId, input);
    },
    [uid, isDemoMode]
  );

  const removeCustomer = useCallback(
    async (customerId: string) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoStore((prev) => {
          const nextTx = { ...prev.transactions };
          const nextPay = { ...prev.payments };
          delete nextTx[customerId];
          delete nextPay[customerId];
          return {
            customers: prev.customers.filter((c) => c.id !== customerId),
            transactions: nextTx,
            payments: nextPay,
          };
        });
        return;
      }
      await deleteCustomerCascade(uid, customerId);
    },
    [uid, isDemoMode]
  );

  const updateCustomerCategory = useCallback(
    async (customerId: string, manualCategory: CustomerCategory | null) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoStore((prev) => ({
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === customerId ? { ...c, manualCategory } : c
          ),
        }));
        return;
      }
      await setCustomerManualCategory(uid, customerId, manualCategory);
    },
    [uid, isDemoMode]
  );

  const clearCustomerDefaulterFlag = useCallback(
    async (customerId: string) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoStore((prev) => ({
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === customerId ? { ...c, hasEverDefaulted: false } : c
          ),
        }));
        return;
      }
      await resetCustomerDefaulterHistory(uid, customerId);
    },
    [uid, isDemoMode]
  );

  // Permanently persist sticky hasEverDefaulted=true as soon as any customer hits D
  // Guarded with useRef so each customer is checked at most once per session (zero retry flood).
  const attemptedDefaultedIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    attemptedDefaultedIdsRef.current.clear();
  }, [uid]);
  useEffect(() => {
    if (!uid || isDemoMode || customers.length === 0) return;
    for (const c of customers) {
      if (c.hasEverDefaulted || attemptedDefaultedIdsRef.current.has(c.id)) continue;
      const resolved = resolveCustomerCategory(c, anchorNowMs);
      if (resolved.isStickyDefaulted) {
        attemptedDefaultedIdsRef.current.add(c.id);
        void markCustomerDefaulted(uid, c.id).catch(() => {});
      }
    }
  }, [uid, isDemoMode, customers, anchorNowMs]);

  const addSale = useCallback(
    async (customerId: string, input: SaleInput) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        const txId = `demo-t-${Date.now()}`;
        const netPayable = Math.max(0, input.totalAmount - input.oldExchangeAmount);
        const newTx: SaleTransaction = {
          id: txId,
          customerId,
          type: 'SALE',
          date: input.date,
          billBookNo: input.billBookNo.trim(),
          billNo: input.billNo.trim(),
          itemName: input.itemName.trim(),
          items: input.items,
          subtotalAmount:
            input.subtotalAmount ?? input.totalAmount + (input.discountAmount ?? 0),
          discountAmount: input.discountAmount ?? 0,
          totalAmount: input.totalAmount,
          oldExchangeAmount: input.oldExchangeAmount,
          oldExchangeDetails: input.oldExchangeDetails.trim(),
          netPayable,
          initialPaid: input.initialPaid,
          balanceAtPurchase: netPayable - input.initialPaid,
          weightGrams: input.weightGrams,
          metalPurity: input.metalPurity,
          notes: input.notes.trim(),
          commitmentDate: input.commitmentDate ?? null,
          commitmentNote: input.commitmentDate ? (input.commitmentNote || '').trim() : '',
          hardCopyAdded: Boolean(input.hardCopyAdded ?? false),
          interestEnabled: Boolean(input.interestEnabled ?? false),
          interestRateMonthly: input.interestEnabled ? Number(input.interestRateMonthly ?? 0) : 0,
          createdAt: Date.now(),
        };
        setDemoStore((prev) => {
          const nextTxs = [newTx, ...(prev.transactions[customerId] || [])];
          const pays = prev.payments[customerId] || [];
          return {
            ...prev,
            transactions: { ...prev.transactions, [customerId]: nextTxs },
            customers: prev.customers.map((c) =>
              c.id === customerId ? recomputeDemoCustomer(c, nextTxs, pays) : c
            ),
          };
        });
        return txId;
      }
      const hint = customers.find((c) => c.id === customerId);
      return addSaleTransaction(uid, customerId, input, hint);
    },
    [uid, isDemoMode, customers, recomputeDemoCustomer]
  );

  const editSale = useCallback(
    async (customerId: string, txId: string, input: SaleInput) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        const netPayable = Math.max(0, input.totalAmount - input.oldExchangeAmount);
        setDemoStore((prev) => {
          const nextTxs = (prev.transactions[customerId] || []).map((t) =>
            t.id === txId
              ? {
                  ...t,
                  date: input.date,
                  billBookNo: input.billBookNo.trim(),
                  billNo: input.billNo.trim(),
                  itemName: input.itemName.trim(),
                  items: input.items,
                  subtotalAmount:
                    input.subtotalAmount ?? input.totalAmount + (input.discountAmount ?? 0),
                  discountAmount: input.discountAmount ?? 0,
                  totalAmount: input.totalAmount,
                  oldExchangeAmount: input.oldExchangeAmount,
                  oldExchangeDetails: input.oldExchangeDetails.trim(),
                  netPayable,
                  initialPaid: input.initialPaid,
                  balanceAtPurchase: netPayable - input.initialPaid,
                  weightGrams: input.weightGrams,
                  metalPurity: input.metalPurity,
                  notes: input.notes.trim(),
                  commitmentDate: input.commitmentDate ?? null,
                  commitmentNote: input.commitmentDate ? (input.commitmentNote || '').trim() : '',
                  hardCopyAdded:
                    input.hardCopyAdded !== undefined ? Boolean(input.hardCopyAdded) : t.hardCopyAdded,
                  interestEnabled: Boolean(input.interestEnabled ?? false),
                  interestRateMonthly: input.interestEnabled
                    ? Number(input.interestRateMonthly ?? 0)
                    : 0,
                }
              : t
          );
          const pays = prev.payments[customerId] || [];
          return {
            ...prev,
            transactions: { ...prev.transactions, [customerId]: nextTxs },
            customers: prev.customers.map((c) =>
              c.id === customerId ? recomputeDemoCustomer(c, nextTxs, pays) : c
            ),
          };
        });
        return;
      }
      await updateSaleTransaction(uid, customerId, txId, input);
    },
    [uid, isDemoMode, recomputeDemoCustomer]
  );

  const removeSale = useCallback(
    async (customerId: string, txId: string) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoStore((prev) => {
          const nextTxs = (prev.transactions[customerId] || []).filter((t) => t.id !== txId);
          const pays = prev.payments[customerId] || [];
          return {
            ...prev,
            transactions: { ...prev.transactions, [customerId]: nextTxs },
            customers: prev.customers.map((c) =>
              c.id === customerId ? recomputeDemoCustomer(c, nextTxs, pays) : c
            ),
          };
        });
        return;
      }
      await deleteSaleTransaction(uid, customerId, txId);
    },
    [uid, isDemoMode, recomputeDemoCustomer]
  );

  const addPayment = useCallback(
    async (customerId: string, input: PaymentInput) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        const payId = `demo-p-${Date.now()}`;
        const newPay: JamaPayment = {
          id: payId,
          customerId,
          date: input.date,
          amount: input.amount,
          mode: input.mode,
          linkedTxId: input.linkedTxId,
          notes: input.notes.trim(),
          hardCopyAdded: Boolean(input.hardCopyAdded ?? false),
          createdAt: Date.now(),
        };
        setDemoStore((prev) => {
          const txs = prev.transactions[customerId] || [];
          const nextPays = [newPay, ...(prev.payments[customerId] || [])];
          return {
            ...prev,
            payments: { ...prev.payments, [customerId]: nextPays },
            customers: prev.customers.map((c) =>
              c.id === customerId ? recomputeDemoCustomer(c, txs, nextPays) : c
            ),
          };
        });
        return payId;
      }
      const hint = customers.find((c) => c.id === customerId);
      return addJamaPayment(uid, customerId, input, hint);
    },
    [uid, isDemoMode, customers, recomputeDemoCustomer]
  );

  const editPayment = useCallback(
    async (customerId: string, paymentId: string, input: PaymentInput) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoStore((prev) => {
          const txs = prev.transactions[customerId] || [];
          const nextPays = (prev.payments[customerId] || []).map((p) =>
            p.id === paymentId
              ? {
                  ...p,
                  date: input.date,
                  amount: input.amount,
                  mode: input.mode,
                  linkedTxId: input.linkedTxId,
                  notes: input.notes.trim(),
                  hardCopyAdded:
                    input.hardCopyAdded !== undefined ? Boolean(input.hardCopyAdded) : p.hardCopyAdded,
                }
              : p
          );
          return {
            ...prev,
            payments: { ...prev.payments, [customerId]: nextPays },
            customers: prev.customers.map((c) =>
              c.id === customerId ? recomputeDemoCustomer(c, txs, nextPays) : c
            ),
          };
        });
        return;
      }
      await updateJamaPayment(uid, customerId, paymentId, input);
    },
    [uid, isDemoMode, recomputeDemoCustomer]
  );

  const removePayment = useCallback(
    async (customerId: string, paymentId: string) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoStore((prev) => {
          const txs = prev.transactions[customerId] || [];
          const nextPays = (prev.payments[customerId] || []).filter((p) => p.id !== paymentId);
          return {
            ...prev,
            payments: { ...prev.payments, [customerId]: nextPays },
            customers: prev.customers.map((c) =>
              c.id === customerId ? recomputeDemoCustomer(c, txs, nextPays) : c
            ),
          };
        });
        return;
      }
      await deleteJamaPayment(uid, customerId, paymentId);
    },
    [uid, isDemoMode, recomputeDemoCustomer]
  );

  const toggleSaleHardCopy = useCallback(
    async (customerId: string, txId: string, added: boolean) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoStore((prev) => {
          const nextTxs = (prev.transactions[customerId] || []).map((t) =>
            t.id === txId ? { ...t, hardCopyAdded: added } : t
          );
          const pays = prev.payments[customerId] || [];
          return {
            ...prev,
            transactions: { ...prev.transactions, [customerId]: nextTxs },
            customers: prev.customers.map((c) =>
              c.id === customerId ? recomputeDemoCustomer(c, nextTxs, pays) : c
            ),
          };
        });
        return;
      }
      await setSaleHardCopyAdded(uid, customerId, txId, added);
    },
    [uid, isDemoMode, recomputeDemoCustomer]
  );

  const togglePaymentHardCopy = useCallback(
    async (customerId: string, paymentId: string, added: boolean) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoStore((prev) => {
          const txs = prev.transactions[customerId] || [];
          const nextPays = (prev.payments[customerId] || []).map((p) =>
            p.id === paymentId ? { ...p, hardCopyAdded: added } : p
          );
          return {
            ...prev,
            payments: { ...prev.payments, [customerId]: nextPays },
            customers: prev.customers.map((c) =>
              c.id === customerId ? recomputeDemoCustomer(c, txs, nextPays) : c
            ),
          };
        });
        return;
      }
      await setPaymentHardCopyAdded(uid, customerId, paymentId, added);
    },
    [uid, isDemoMode, recomputeDemoCustomer]
  );

  const getPendingHardCopyList = useCallback(async (): Promise<PendingHardCopyEntry[]> => {
    if (!uid) return [];
    if (isDemoMode) {
      const entries: PendingHardCopyEntry[] = [];
      for (const customer of demoStore.customers) {
        const txs = demoStore.transactions[customer.id] || [];
        const pays = demoStore.payments[customer.id] || [];
        for (const s of txs) {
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
      }
      entries.sort((a, b) => b.date - a.date);
      return entries;
    }
    return fetchPendingHardCopyEntries(uid, customers);
  }, [uid, isDemoMode, demoStore, customers]);

  const reconcileCustomer = useCallback(
    async (customerId: string) => {
      if (!uid || isDemoMode) return;
      await syncCustomerDerivedMetadata(uid, customerId);
    },
    [uid, isDemoMode]
  );

  const subscribeLedgerForCustomer = useCallback(
    (
      customerId: string,
      handlers: {
        onCustomer: (c: Customer | null) => void;
        onTransactions: (txs: SaleTransaction[]) => void;
        onPayments: (pays: JamaPayment[]) => void;
      }
    ) => {
      if (!uid) return () => {};
      if (isDemoMode) {
        handlers.onCustomer(demoStore.customers.find((c) => c.id === customerId) || null);
        handlers.onTransactions(
          [...(demoStore.transactions[customerId] || [])].sort((a, b) => b.date - a.date)
        );
        handlers.onPayments(
          [...(demoStore.payments[customerId] || [])].sort((a, b) => b.date - a.date)
        );
        return () => {};
      }

      const u1 = subscribeCustomerDetail(uid, customerId, handlers.onCustomer);
      const u2 = subscribeCustomerTransactions(uid, customerId, handlers.onTransactions);
      const u3 = subscribeCustomerPayments(uid, customerId, handlers.onPayments);
      return () => {
        u1();
        u2();
        u3();
      };
    },
    [uid, isDemoMode, demoStore]
  );

  const getAllBackupData = useCallback(async () => {
    if (!uid) throw new Error('Not signed in');
    if (isDemoMode) {
      return {
        customers: demoStore.customers,
        transactions: Object.values(demoStore.transactions).flat(),
        payments: Object.values(demoStore.payments).flat(),
      };
    }
    return fetchAllLedgerDataForBackup(uid);
  }, [uid, isDemoMode, demoStore]);

  const sendWhatsAppReminder = useCallback(
    async (
      customer: Customer,
      options?: {
        latestItemOverride?: string;
        interestAmount?: number;
        onMissingPhone?: () => void;
      }
    ) => {
      if (!isValidIndianPhone(customer.phone)) {
        const fallbackPhone = getAllPhones(customer).find((p) => isValidIndianPhone(p));
        if (!fallbackPhone) {
          if (options?.onMissingPhone) {
            options.onMissingPhone();
          } else {
            showAlert(
              'Phone Number Missing',
              `${customer.name} ji ka 10-digit mobile number save karein WhatsApp reminder bhejne ke liye.`
            );
          }
          return;
        }
        const message = buildWhatsAppReminderText(
          customer,
          shopProfile,
          options?.latestItemOverride,
          options?.interestAmount
        );
        await Linking.openURL(buildWhatsAppUrl(fallbackPhone, message));
        return;
      }

      const message = buildWhatsAppReminderText(
        customer,
        shopProfile,
        options?.latestItemOverride,
        options?.interestAmount
      );
      const url = buildWhatsAppUrl(customer.phone, message);
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        await Linking.openURL(url);
        return;
      }
      await Linking.openURL(url);
    },
    [shopProfile]
  );

  const addGirvi = useCallback(
    async (input: GirviInput) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        const id = `demo-g-${Date.now()}`;
        const now = Date.now();
        const relations = sanitizeRelations(
          input.relations,
          input.relationType,
          input.fatherName
        );
        const isReleased = input.status === 'RELEASED' && Boolean(input.releaseDate);
        const entry: GirviEntry = {
          id,
          customerGroupKey: input.customerGroupKey?.trim() || undefined,
          customerName: input.customerName.trim(),
          relationType:
            relations[0]?.type ??
            resolveRelationType({
              relationType: input.relationType,
              fatherName: input.fatherName,
            }),
          fatherName: relations[0]?.name ?? stripRelationPrefix(input.fatherName),
          relations,
          village: normalizeVillage(input.village),
          paraMohalla: (input.paraMohalla || '').trim(),
          landmark: (input.landmark || '').trim(),
          phone: sanitizeIndianPhone(input.phone),
          alternatePhones: sanitizeAlternatePhones(input.alternatePhones, input.phone),
          aadhaarNo: sanitizeAadhaar(input.aadhaarNo || ''),
          packetNo: (input.packetNo || '').trim(),
          itemName: input.itemName.trim(),
          items: input.items,
          metal: input.metal,
          purity: (input.purity || '').trim(),
          weightGrams: input.weightGrams,
          principalAmount: input.principalAmount,
          interestRateMonthly: input.interestRateMonthly,
          girviDate: input.girviDate,
          commitmentDate: input.commitmentDate ?? null,
          commitmentNote: input.commitmentDate ? (input.commitmentNote || '').trim() : '',
          notes: input.notes.trim(),
          hardCopyAdded: Boolean(input.hardCopyAdded ?? false),
          status: isReleased ? 'RELEASED' : 'ACTIVE',
          releaseDate: isReleased ? input.releaseDate ?? null : null,
          releaseInterestAmount: isReleased ? input.releaseInterestAmount ?? null : null,
          releaseTotalPaid: isReleased ? input.releaseTotalPaid ?? null : null,
          releaseMode: isReleased ? input.releaseMode ?? 'Cash' : null,
          releaseNotes: isReleased ? (input.releaseNotes || '').trim() : '',
          createdAt: now,
          updatedAt: now,
        };
        setDemoGirvi((prev) => [entry, ...prev]);
        return id;
      }
      return createGirviEntry(uid, input);
    },
    [uid, isDemoMode]
  );

  const editGirvi = useCallback(
    async (girviId: string, input: GirviInput) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoGirvi((prev) =>
          prev.map((g) =>
            g.id === girviId
              ? (() => {
                  const relations = sanitizeRelations(
                    input.relations,
                    input.relationType,
                    input.fatherName
                  );
                  return {
                    ...g,
                    ...(input.customerGroupKey?.trim()
                      ? { customerGroupKey: input.customerGroupKey.trim() }
                      : {}),
                    customerName: input.customerName.trim(),
                    relationType:
                      relations[0]?.type ??
                      resolveRelationType({
                        relationType: input.relationType,
                        fatherName: input.fatherName,
                      }),
                    fatherName: relations[0]?.name ?? stripRelationPrefix(input.fatherName),
                    relations,
                    village: normalizeVillage(input.village),
                    paraMohalla: (input.paraMohalla || '').trim(),
                    landmark: (input.landmark || '').trim(),
                    phone: sanitizeIndianPhone(input.phone),
                    alternatePhones: sanitizeAlternatePhones(input.alternatePhones, input.phone),
                    aadhaarNo: sanitizeAadhaar(input.aadhaarNo || ''),
                    packetNo: (input.packetNo || '').trim(),
                    itemName: input.itemName.trim(),
                    items: input.items,
                    metal: input.metal,
                    purity: (input.purity || '').trim(),
                    weightGrams: input.weightGrams,
                    principalAmount: input.principalAmount,
                    interestRateMonthly: input.interestRateMonthly,
                    girviDate: input.girviDate,
                    commitmentDate: input.commitmentDate ?? null,
                    commitmentNote: input.commitmentDate ? (input.commitmentNote || '').trim() : '',
                    notes: input.notes.trim(),
                    hardCopyAdded: Boolean(input.hardCopyAdded ?? false),
                    ...(input.status === 'RELEASED' && input.releaseDate
                      ? {
                          status: 'RELEASED' as const,
                          releaseDate: input.releaseDate,
                          releaseInterestAmount: input.releaseInterestAmount ?? null,
                          releaseTotalPaid: input.releaseTotalPaid ?? null,
                          releaseMode: input.releaseMode ?? 'Cash',
                          releaseNotes: (input.releaseNotes || '').trim(),
                        }
                      : input.status === 'ACTIVE'
                      ? {
                          status: 'ACTIVE' as const,
                          releaseDate: null,
                          releaseInterestAmount: null,
                          releaseTotalPaid: null,
                          releaseMode: null,
                          releaseNotes: '',
                        }
                      : {}),
                    updatedAt: Date.now(),
                  };
                })()
              : g
          )
        );
        return;
      }
      await updateGirviEntry(uid, girviId, input);
    },
    [uid, isDemoMode]
  );

  const releaseGirvi = useCallback(
    async (girviId: string, input: GirviReleaseInput) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoGirvi((prev) =>
          prev.map((g) =>
            g.id === girviId
              ? {
                  ...g,
                  status: 'RELEASED',
                  releaseDate: input.releaseDate,
                  releaseInterestAmount: input.releaseInterestAmount,
                  releaseTotalPaid: input.releaseTotalPaid,
                  releaseMode: input.releaseMode,
                  releaseNotes: (input.releaseNotes || '').trim(),
                  hardCopyAdded:
                    input.hardCopyAdded !== undefined
                      ? Boolean(input.hardCopyAdded)
                      : g.hardCopyAdded,
                  updatedAt: Date.now(),
                }
              : g
          )
        );
        return;
      }
      await releaseGirviEntry(uid, girviId, input);
    },
    [uid, isDemoMode]
  );

  const reopenGirvi = useCallback(
    async (girviId: string) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoGirvi((prev) =>
          prev.map((g) =>
            g.id === girviId
              ? {
                  ...g,
                  status: 'ACTIVE',
                  releaseDate: null,
                  releaseInterestAmount: null,
                  releaseTotalPaid: null,
                  releaseMode: null,
                  releaseNotes: '',
                  updatedAt: Date.now(),
                }
              : g
          )
        );
        return;
      }
      await reopenGirviEntry(uid, girviId);
    },
    [uid, isDemoMode]
  );

  const toggleGirviHardCopy = useCallback(
    async (girviId: string, added: boolean) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoGirvi((prev) =>
          prev.map((g) =>
            g.id === girviId ? { ...g, hardCopyAdded: added, updatedAt: Date.now() } : g
          )
        );
        return;
      }
      await setGirviHardCopyAdded(uid, girviId, added);
    },
    [uid, isDemoMode]
  );

  const removeGirvi = useCallback(
    async (girviId: string) => {
      if (!uid) throw new Error('Not signed in');
      if (isDemoMode) {
        setDemoGirvi((prev) => prev.filter((g) => g.id !== girviId));
        return;
      }
      await deleteGirviEntry(uid, girviId);
    },
    [uid, isDemoMode]
  );

  const sendSmsReminder = useCallback(
    async (
      customer: Customer,
      options?: {
        latestItemOverride?: string;
        interestAmount?: number;
        onMissingPhone?: () => void;
      }
    ) => {
      const targetPhone = isValidIndianPhone(customer.phone)
        ? customer.phone
        : getAllPhones(customer).find((p) => isValidIndianPhone(p));
      if (!targetPhone) {
        if (options?.onMissingPhone) {
          options.onMissingPhone();
        } else {
          showAlert(
            'Phone Number Missing',
            `${customer.name} ji ka 10-digit mobile number save karein SMS bhejne ke liye.`
          );
        }
        return;
      }
      const message = buildSmsReminderText(
        customer,
        shopProfile,
        options?.latestItemOverride,
        options?.interestAmount
      );
      await Linking.openURL(buildSmsUrl(targetPhone, message));
    },
    [shopProfile]
  );

  const sendGirviWhatsAppReminder = useCallback(
    async (entry: GirviEntry, options?: { onMissingPhone?: () => void }) => {
      const targetPhone = isValidIndianPhone(entry.phone)
        ? entry.phone
        : getAllPhones(entry).find((p) => isValidIndianPhone(p));
      if (!targetPhone) {
        if (options?.onMissingPhone) {
          options.onMissingPhone();
        } else {
          showAlert(
            'Phone Number Missing',
            `${entry.customerName} ji ka 10-digit mobile number save karein WhatsApp slip bhejne ke liye.`
          );
        }
        return;
      }
      const message = buildGirviWhatsAppText(entry, shopProfile);
      const url = buildWhatsAppUrl(targetPhone, message);
      await Linking.openURL(url);
    },
    [shopProfile]
  );

  const sendGirviSmsReminder = useCallback(
    async (entry: GirviEntry, options?: { onMissingPhone?: () => void }) => {
      const targetPhone = isValidIndianPhone(entry.phone)
        ? entry.phone
        : getAllPhones(entry).find((p) => isValidIndianPhone(p));
      if (!targetPhone) {
        if (options?.onMissingPhone) {
          options.onMissingPhone();
        } else {
          showAlert(
            'Phone Number Missing',
            `${entry.customerName} ji ka 10-digit mobile number save karein SMS bhejne ke liye.`
          );
        }
        return;
      }
      const message = buildGirviSmsText(entry, shopProfile);
      await Linking.openURL(buildSmsUrl(targetPhone, message));
    },
    [shopProfile]
  );

  return (
    <ShopDataContext.Provider
      value={{
        customers,
        girviEntries,
        girviSummary,
        shopProfile,
        isLoadingData,
        syncError,
        totalMarketBaaki,
        totalJamaCollected,
        activeUdhaarCount,
        categorySummaries,
        commitmentReminders,
        totalPendingHardCopyCount,
        hasUnsyncedHardCopyDocs,
        villageSummaries,
        availableVillages,
        availableParaMohallas,
        availableYears,
        khataFilter,
        setKhataFilter,
        resetKhataFilter,
        filteredCustomers,
        saveShopSettings,
        addCustomer,
        editCustomer,
        removeCustomer,
        updateCustomerCategory,
        clearCustomerDefaulterFlag,
        addSale,
        editSale,
        removeSale,
        addPayment,
        editPayment,
        removePayment,
        toggleSaleHardCopy,
        togglePaymentHardCopy,
        getPendingHardCopyList,
        reconcileCustomer,
        subscribeLedgerForCustomer,
        getAllBackupData,
        sendWhatsAppReminder,
        sendSmsReminder,
        addGirvi,
        editGirvi,
        releaseGirvi,
        reopenGirvi,
        toggleGirviHardCopy,
        removeGirvi,
        sendGirviWhatsAppReminder,
        sendGirviSmsReminder,
      }}>
      {children}
    </ShopDataContext.Provider>
  );
}

export function useShopData(): ShopDataContextValue {
  const ctx = useContext(ShopDataContext);
  if (!ctx) {
    throw new Error('useShopData must be used inside ShopDataProvider');
  }
  return ctx;
}
