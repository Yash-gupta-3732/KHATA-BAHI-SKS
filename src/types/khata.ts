export type MetalPurity = '22K Gold' | '18K Gold' | '24K Gold' | 'Silver' | 'Other';

export type RelationType = 'S/O' | 'W/O' | 'D/O' | 'Putra';

export type CustomerCategory = 'A' | 'B' | 'C' | 'D';
export type CustomerCategoryFilter = 'ALL' | CustomerCategory;

export const CUSTOMER_CATEGORY_OPTIONS: CustomerCategory[] = ['A', 'B', 'C', 'D'];

export interface CustomerRelation {
  type: RelationType;
  name: string;
}

export type PaymentMode = 'Cash' | 'UPI' | 'Bank Transfer' | 'Old Gold Adjustment';

export const RELATION_TYPE_OPTIONS: RelationType[] = ['S/O', 'W/O', 'D/O', 'Putra'];

export const METAL_PURITY_OPTIONS: MetalPurity[] = [
  '22K Gold',
  '18K Gold',
  '24K Gold',
  'Silver',
  'Other',
];

export const PAYMENT_MODE_OPTIONS: PaymentMode[] = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Old Gold Adjustment',
];

export const JEWELLERY_ITEM_SUGGESTIONS = [
  'Mangalsutra',
  'Payal',
  'Chain',
  'Ring',
  'Earrings',
  'Bangles',
  'Bichhiya',
  'Nose Pin',
  'Kamarbandh',
  'Haar / Necklace',
];

export const DEFAULT_WHATSAPP_TEMPLATE = `Namaste {customerName} ji ({relation} {fatherName}, {village}),

*{shopName}*
Aapka Khata Vivaran (Account Summary):
• Kul Kharidari (Total): {totalBilled}
• Kul Jama (Paid): {totalPaid}
• *Shesh Baaki (Balance Due): {balanceDue}*

Recent Saman: {recentSaman}
Kripya suvidha anusar shesh rashi jama karwayein. Dhanyawad!`;

export const DEFAULT_SMS_TEMPLATE = `Namaste {customerName} ji, {shopName}: Aapka Kul Bill {totalBilled}, Jama {totalPaid}, Shesh Baaki {balanceDue}. Recent: {recentSaman}. Kripya jama karwayein. Dhanyawad!`;

export const DEFAULT_GIRVI_WHATSAPP_TEMPLATE = `Namaste {customerName} ji ({relation}, {village}),

*{shopName}*
Aapka *Girvi Khata Vivaran*:
• Saman: {items}
• Girvi Date: {girviDate} ({duration} → {billingMonths})
• Mool (Principal): {principal}
• Byaj Dar: {rate}% prati mahina (1 Saal baad Compound)
• Ab tak ka Byaj: {interest}
• *Kul Chhudwane ki Rashi: {totalPayable}*

Kripya suvidha anusar sampark karein. Dhanyawad!`;

export const DEFAULT_GIRVI_SMS_TEMPLATE = `Namaste {customerName} ji, {shopName} Girvi: {items}, Mool {principal}, Rate {rate}%/mo ({duration} -> {billingMonths}), Byaj {interest}, Kul Rashi {totalPayable}. Dhanyawad!`;

export interface ShopProfile {
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  whatsappTemplate: string;
  smsTemplate?: string;
  girviWhatsappTemplate?: string;
  girviSmsTemplate?: string;
}

export const DEFAULT_SHOP_PROFILE: ShopProfile = {
  shopName: 'Jewellers Surya Kumar and Sons',
  shopPhone: '',
  shopAddress: '',
  whatsappTemplate: DEFAULT_WHATSAPP_TEMPLATE,
  smsTemplate: DEFAULT_SMS_TEMPLATE,
  girviWhatsappTemplate: DEFAULT_GIRVI_WHATSAPP_TEMPLATE,
  girviSmsTemplate: DEFAULT_GIRVI_SMS_TEMPLATE,
};

export interface Customer {
  id: string;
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
  totalBilled: number;
  totalPaid: number;
  balanceDue: number;
  metalsPurchased: string[]; // e.g., ["Gold", "Silver", "Other"]
  hasOldExchange: boolean;
  lastTransactionDate: number; // epoch ms for cross-platform/offline serialization
  createdAt: number; // epoch ms
  latestItemSummary?: string; // e.g., "Mangalsutra (14 Dec 2026)"
  billRefs?: string[]; // e.g., ["Book 1 / #102"] for fast search by bill register
  nextCommitmentDate?: number | null; // Earliest unpaid bill commitment date (null when settled)
  commitmentNote?: string;
  pendingHardCopyCount?: number; // Undefined for legacy docs until first sync
  oldestUnpaidBillDate?: number | null; // Earliest unpaid bill date; undefined on legacy docs, null when no unpaid bills
  hasEverDefaulted?: boolean; // Sticky flag: once D (1+ yr unpaid bill), stays D even after full clearance
  manualCategory?: CustomerCategory | null; // Optional manual override; default Auto
}

export interface SaleLineItem {
  name: string;
  price: number;
  weightGrams?: number | null;
  metalPurity?: MetalPurity | null;
}

export interface SaleTransaction {
  id: string;
  customerId: string;
  type: 'SALE';
  date: number; // epoch ms
  billBookNo: string;
  billNo: string;
  itemName: string;
  items?: SaleLineItem[];
  subtotalAmount?: number; // Sum of item prices before discount
  discountAmount?: number; // Optional discount deducted from bill total
  totalAmount: number; // Final bill amount after discount (before exchange/jama)
  oldExchangeAmount: number;
  oldExchangeDetails: string;
  netPayable: number;
  initialPaid: number;
  balanceAtPurchase: number;
  weightGrams: number | null;
  metalPurity: MetalPurity | null;
  notes: string;
  commitmentDate?: number | null;
  commitmentNote?: string;
  hardCopyAdded?: boolean;
  interestEnabled?: boolean; // Optional per-bill interest (default false)
  interestRateMonthly?: number; // % per month (Calendar full-month + 12m annual compound)
  createdAt: number; // epoch ms
}

export interface JamaPayment {
  id: string;
  customerId: string;
  date: number; // epoch ms
  amount: number;
  mode: PaymentMode;
  linkedTxId: string | null;
  notes: string;
  hardCopyAdded?: boolean;
  createdAt: number; // epoch ms
}

export interface PendingHardCopyEntry {
  id: string;
  kind: 'BILL' | 'JAMA';
  customerId: string;
  customerName: string;
  village: string;
  date: number;
  amount: number;
  title: string;
  subtitle: string;
}

export type KhataStatusFilter =
  | 'ALL'
  | 'BAAKI_PENDING'
  | 'SETTLED'
  | 'COMMITMENT_DUE'
  | 'HARD_COPY_PENDING';
export type KhataMetalFilter = 'ALL' | 'Gold' | 'Silver' | 'Old Exchange';
export type KhataDateRangeFilter = 'ALL_TIME' | 'TODAY' | 'THIS_MONTH' | 'LAST_3_MONTHS' | 'CUSTOM';
export type KhataSortOption = 'HIGHEST_BAAKI' | 'RECENT_ACTIVITY' | 'NAME_AZ' | 'VILLAGE';

export interface KhataFilterState {
  search: string;
  village: string; // 'ALL' or normalized village name
  status: KhataStatusFilter;
  category: CustomerCategoryFilter;
  metal: KhataMetalFilter;
  year: string; // 'ALL' or 4-digit year string e.g. '2026'
  dateRange: KhataDateRangeFilter;
  customStartDate: number | null;
  customEndDate: number | null;
  sortBy: KhataSortOption;
}

export interface VillageSummary {
  village: string;
  totalCustomers: number;
  pendingCustomers: number;
  totalBaaki: number;
  totalBilled: number;
  totalPaid: number;
}

export type GirviStatus = 'ACTIVE' | 'RELEASED';
export type GirviMetal = 'Gold' | 'Silver' | 'Other';

export const GIRVI_METAL_OPTIONS: GirviMetal[] = ['Gold', 'Silver', 'Other'];
export const GIRVI_RATE_PRESETS = [2, 3] as const;

export interface GirviLineItem {
  name: string;
  metal: GirviMetal;
  purity?: string;
  weightGrams?: number | null;
}

export interface GirviEntry {
  id: string;
  customerGroupKey?: string; // Links multiple Girvi entries belonging to the same person
  customerName: string;
  relationType?: RelationType;
  fatherName: string;
  relations?: CustomerRelation[];
  village: string;
  paraMohalla?: string;
  landmark?: string;
  phone: string;
  alternatePhones?: string[];
  aadhaarNo?: string;
  packetNo?: string;
  itemName: string; // Summary label (comma-separated item names for search & backward compatibility)
  items?: GirviLineItem[]; // Multiple pledged items sharing one total principalAmount
  metal: GirviMetal; // Primary metal (first item)
  purity?: string;
  weightGrams: number | null; // Total combined weight across items (g)
  principalAmount: number;
  interestRateMonthly: number; // % per month (Simple in Year 1; annual compound every 12 calendar months)
  girviDate: number; // epoch ms
  commitmentDate?: number | null;
  commitmentNote?: string;
  notes: string;
  hardCopyAdded?: boolean;
  status: GirviStatus;
  releaseDate?: number | null;
  releaseInterestAmount?: number | null;
  releaseTotalPaid?: number | null;
  releaseMode?: PaymentMode | null;
  releaseNotes?: string;
  createdAt: number;
  updatedAt: number;
}
