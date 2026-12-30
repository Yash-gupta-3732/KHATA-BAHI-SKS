import { Platform } from 'react-native';

import {
  Customer,
  CustomerRelation,
  DEFAULT_SMS_TEMPLATE,
  MetalPurity,
  RelationType,
  ShopProfile,
} from '@/types/khata';

export function resolveRelationType(customer: {
  relationType?: RelationType;
  fatherName?: string;
}): RelationType {
  if (customer.relationType === 'W/O') return 'W/O';
  if (customer.relationType === 'D/O') return 'D/O';
  if (customer.relationType === 'Putra') return 'Putra';
  if (customer.relationType === 'S/O') return 'S/O';
  if (/^\s*w\/o\b/i.test(customer.fatherName || '')) return 'W/O';
  if (/^\s*d\/o\b/i.test(customer.fatherName || '')) return 'D/O';
  if (/^\s*putra\b/i.test(customer.fatherName || '')) return 'Putra';
  return 'S/O';
}

export function stripRelationPrefix(name: string): string {
  return name.replace(/^\s*(?:s\/o|w\/o|d\/o|putra)\s*[:.-]?\s*/i, '').trim();
}

export function formatSingleRelation(rel: CustomerRelation, emptyFallback = '-'): string {
  const cleanName = stripRelationPrefix(rel.name || '') || emptyFallback;
  return rel.type === 'Putra' ? `Putra: ${cleanName}` : `${rel.type} ${cleanName}`;
}

export function sanitizeRelations(
  list: CustomerRelation[] | undefined | null,
  fallbackType?: RelationType,
  fallbackName?: string
): CustomerRelation[] {
  const seen = new Set<string>();
  const out: CustomerRelation[] = [];

  if (Array.isArray(list)) {
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const type = resolveRelationType({ relationType: item.type, fatherName: item.name });
      const name = stripRelationPrefix(String(item.name || '')).slice(0, 140);
      if (!name) continue;
      const key = `${type}:${name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ type, name });
      if (out.length >= 5) break;
    }
  }

  if (out.length === 0 && fallbackName) {
    const cleanFallback = stripRelationPrefix(fallbackName).slice(0, 140);
    if (cleanFallback) {
      const type = resolveRelationType({
        relationType: fallbackType,
        fatherName: fallbackName,
      });
      out.push({ type, name: cleanFallback });
    }
  }

  return out;
}

export function getAllCustomerRelations(customer: {
  relationType?: RelationType;
  fatherName?: string;
  relations?: CustomerRelation[];
}): CustomerRelation[] {
  return sanitizeRelations(customer.relations, customer.relationType, customer.fatherName);
}

export function formatCustomerRelation(
  customer: {
    relationType?: RelationType;
    fatherName?: string;
    relations?: CustomerRelation[];
  },
  emptyFallback = '-'
): string {
  const list = getAllCustomerRelations(customer);
  if (list.length === 0) {
    const rel = resolveRelationType(customer);
    return rel === 'Putra' ? `Putra: ${emptyFallback}` : `${rel} ${emptyFallback}`;
  }
  return list.map((r) => formatSingleRelation(r, emptyFallback)).join(' • ');
}

export function formatBillRef(billBookNo?: string | null, billNo?: string | null): string {
  const book = (billBookNo || '').trim();
  const bill = (billNo || '').trim();
  if (book && bill) return `Book ${book} • Bill #${bill}`;
  if (book) return `Book ${book}`;
  if (bill) return `Bill #${bill}`;
  return '';
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/**
 * Formats numbers using Indian numbering system (e.g., 125000 -> ₹1,25,000)
 * without relying on device-specific ICU locale support.
 */
export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNegative = safe < 0;
  const absValue = Math.abs(safe);

  const fixed = showDecimals ? absValue.toFixed(2) : Math.round(absValue).toString();
  const [intPart, decPart] = fixed.split('.');

  let formattedInt = intPart;
  if (intPart.length > 3) {
    const lastThree = intPart.slice(-3);
    const remaining = intPart.slice(0, -3);
    const groupedRemaining = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = `${groupedRemaining},${lastThree}`;
  }

  const decSuffix = showDecimals && decPart && decPart !== '00' ? `.${decPart}` : '';
  return `${isNegative ? '-' : ''}₹${formattedInt}${decSuffix}`;
}

/**
 * Converts Firestore Timestamp-like, Date, number, or string into epoch milliseconds.
 */
export function toEpochMs(value: unknown, fallback = Date.now()): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (value && typeof value === 'object') {
    const maybeTs = value as { toMillis?: () => number; seconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      return maybeTs.toMillis();
    }
    if (typeof maybeTs.seconds === 'number') {
      return maybeTs.seconds * 1000;
    }
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

/**
 * Formats any date input strictly as "DD MMM YYYY" (e.g. "14 Dec 2026").
 */
export function formatDateDDMMMYYYY(input: number | Date | string | unknown): string {
  const ms = toEpochMs(input);
  const d = new Date(ms);
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTHS_SHORT[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Trims and normalizes village/gaon names to Title Case so "ramnagar", "Ramnagar ",
 * and "RAMNAGAR" all group accurately under "Ramnagar".
 */
export function normalizeVillage(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Extracts clean 10-digit Indian mobile number if valid, otherwise strips non-digits.
 */
export function sanitizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function isValidIndianPhone(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(sanitizeIndianPhone(phone));
}

export function sanitizeAlternatePhones(
  list: string[] | undefined | null,
  primaryPhone?: string
): string[] {
  if (!Array.isArray(list)) return [];
  const primaryClean = sanitizeIndianPhone(primaryPhone || '');
  const seen = new Set<string>(primaryClean ? [primaryClean] : []);
  const out: string[] = [];
  for (const raw of list) {
    const clean = sanitizeIndianPhone(String(raw || ''));
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 5) break;
  }
  return out;
}

export function getAllPhones(record: {
  phone?: string;
  alternatePhones?: string[];
}): string[] {
  const primary = sanitizeIndianPhone(record.phone || '');
  const alts = sanitizeAlternatePhones(record.alternatePhones, primary);
  return primary ? [primary, ...alts] : alts;
}

export function sanitizeAadhaar(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 12);
}

export function isValidAadhaarOptional(raw: string): boolean {
  const digits = sanitizeAadhaar(raw);
  return digits.length === 0 || digits.length === 12;
}

export function formatAadhaarGrouped(raw: string | undefined | null): string {
  const digits = sanitizeAadhaar(raw || '');
  if (!digits) return '';
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function maskAadhaar(raw: string | undefined | null): string {
  const digits = sanitizeAadhaar(raw || '');
  if (digits.length !== 12) return '';
  return `XXXX XXXX ${digits.slice(8)}`;
}

export function mapPurityToMetalCategory(purity: MetalPurity | null | undefined): string | null {
  if (!purity) return null;
  if (purity === '22K Gold' || purity === '18K Gold' || purity === '24K Gold') {
    return 'Gold';
  }
  if (purity === 'Silver') {
    return 'Silver';
  }
  return 'Other';
}

export function parsePositiveNumber(raw: string): number {
  const cleaned = raw.replace(/[^\d.]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function buildWhatsAppReminderText(
  customer: Customer,
  shopProfile: ShopProfile,
  latestItemOverride?: string,
  extraInterest?: number
): string {
  const template = shopProfile.whatsappTemplate?.trim() || '';
  const recentSaman =
    latestItemOverride || customer.latestItemSummary || 'Purana Khata / Ledger Balance';
  const relType = resolveRelationType(customer);
  const cleanGuardian = stripRelationPrefix(customer.fatherName || '') || '-';
  const relationLine = formatCustomerRelation(customer);
  const interestVal =
    extraInterest && Number.isFinite(extraInterest) && extraInterest > 0
      ? Math.round(extraInterest)
      : 0;
  const interestLine =
    interestVal > 0
      ? `\n\n• Live Byaj (1 Saal baad Compound): +${formatINR(interestVal)}\n• *Total Payable (Baaki + Byaj): ${formatINR(customer.balanceDue + interestVal)}*`
      : '';

  const replacements: Record<string, string> = {
    '{customerName}': customer.name,
    '{Customer Name}': customer.name,
    '{relation}': relType,
    '{fatherName}': cleanGuardian,
    '{Father Name}': cleanGuardian,
    '{village}': customer.village || '-',
    '{Village}': customer.village || '-',
    '{shopName}': shopProfile.shopName || 'Jewellers Surya Kumar and Sons',
    '{totalBilled}': formatINR(customer.totalBilled),
    '{totalPaid}': formatINR(customer.totalPaid),
    '{balanceDue}': formatINR(customer.balanceDue),
    '{recentSaman}': recentSaman,
    '{Latest Item & Date}': recentSaman,
  };

  if (!template) {
    return `Namaste ${customer.name} ji (${relationLine}, ${customer.village}),\n\n*${shopProfile.shopName}*\nAapka Khata Vivaran:\n• Kul Kharidari: ${formatINR(customer.totalBilled)}\n• Kul Jama: ${formatINR(customer.totalPaid)}\n• *Shesh Baaki: ${formatINR(customer.balanceDue)}*${interestLine}\n\nRecent Saman: ${recentSaman}\nKripya suvidha anusar shesh rashi jama karwayein. Dhanyawad!`;
  }

  // Upgrade legacy "S/O {fatherName}" / "W/O {fatherName}" / "D/O {fatherName}" templates automatically
  let message = template.replace(/\b(?:S\/O|W\/O|D\/O|Putra:?)\s*\{fatherName\}/gi, relationLine);
  for (const [token, value] of Object.entries(replacements)) {
    message = message.split(token).join(value);
  }
  return `${message}${interestLine}`;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const cleanPhone = sanitizeIndianPhone(phone);
  return `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(message)}`;
}

export function buildSmsReminderText(
  customer: Customer,
  shopProfile: ShopProfile,
  latestItemOverride?: string,
  extraInterest?: number
): string {
  const template = shopProfile.smsTemplate?.trim() || DEFAULT_SMS_TEMPLATE;
  const recentSaman =
    latestItemOverride || customer.latestItemSummary || 'Purana Khata';
  const relType = resolveRelationType(customer);
  const cleanGuardian = stripRelationPrefix(customer.fatherName || '') || '-';
  const relationLine = formatCustomerRelation(customer);
  const interestVal =
    extraInterest && Number.isFinite(extraInterest) && extraInterest > 0
      ? Math.round(extraInterest)
      : 0;
  const interestSuffix =
    interestVal > 0
      ? ` | Byaj: +${formatINR(interestVal)} | Total w/ Byaj: ${formatINR(customer.balanceDue + interestVal)}`
      : '';

  const replacements: Record<string, string> = {
    '{customerName}': customer.name,
    '{Customer Name}': customer.name,
    '{relation}': relType,
    '{fatherName}': cleanGuardian,
    '{Father Name}': cleanGuardian,
    '{village}': customer.village || '-',
    '{Village}': customer.village || '-',
    '{shopName}': shopProfile.shopName || 'Jewellers Surya Kumar and Sons',
    '{totalBilled}': formatINR(customer.totalBilled),
    '{totalPaid}': formatINR(customer.totalPaid),
    '{balanceDue}': formatINR(customer.balanceDue),
    '{recentSaman}': recentSaman,
    '{Latest Item & Date}': recentSaman,
  };

  let message = template.replace(/\b(?:S\/O|W\/O|D\/O|Putra:?)\s*\{fatherName\}/gi, relationLine);
  for (const [token, value] of Object.entries(replacements)) {
    message = message.split(token).join(value);
  }
  return `${message.replace(/\*/g, '')}${interestSuffix}`;
}

export function buildSmsUrl(phone: string, message: string): string {
  const cleanPhone = sanitizeIndianPhone(phone);
  const sep = Platform.OS === 'ios' ? '&' : '?';
  return `sms:+91${cleanPhone}${sep}body=${encodeURIComponent(message)}`;
}

export function startOfDayMs(epochMs: number): number {
  const d = new Date(epochMs);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDayMs(epochMs: number): number {
  const d = new Date(epochMs);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export function startOfMonthMs(epochMs = Date.now()): number {
  const d = new Date(epochMs);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function addDaysMs(baseMs: number, days: number): number {
  const d = new Date(baseMs);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function addMonthsMs(baseMs: number, months: number): number {
  const d = new Date(baseMs);
  const targetDay = d.getDate();
  d.setHours(12, 0, 0, 0);
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(targetDay, maxDay));
  return d.getTime();
}

export interface CommitmentStatus {
  kind: 'OVERDUE' | 'TODAY' | 'SOON';
  daysDiff: number;
  label: string;
}

/**
 * Returns commitment alert status when customer still has Net Baaki > 0
 * and the promised date is overdue, today, or within `windowDays` (default 7).
 */
export function getCommitmentStatus(
  commitmentDateMs: number | null | undefined,
  balanceDue: number,
  nowMs = Date.now(),
  windowDays = 7
): CommitmentStatus | null {
  if (!commitmentDateMs || !Number.isFinite(commitmentDateMs) || balanceDue <= 0) {
    return null;
  }
  const daysDiff = Math.round(
    (startOfDayMs(commitmentDateMs) - startOfDayMs(nowMs)) / 86_400_000
  );
  if (daysDiff < 0) {
    const overdueDays = Math.abs(daysDiff);
    return {
      kind: 'OVERDUE',
      daysDiff,
      label: `Overdue ${overdueDays} din`,
    };
  }
  if (daysDiff === 0) {
    return {
      kind: 'TODAY',
      daysDiff: 0,
      label: 'Aaj Due',
    };
  }
  if (daysDiff <= windowDays) {
    return {
      kind: 'SOON',
      daysDiff,
      label: `${daysDiff} din baaki`,
    };
  }
  return null;
}
