import {
  DEFAULT_GIRVI_SMS_TEMPLATE,
  DEFAULT_GIRVI_WHATSAPP_TEMPLATE,
  CustomerRelation,
  GirviEntry,
  GirviLineItem,
  GirviMetal,
  RelationType,
  ShopProfile,
} from '@/types/khata';
import {
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  getAllCustomerRelations,
  getAllPhones,
  startOfDayMs,
} from '@/utils/format';

export interface GirviYearBreakdown {
  year: number;
  startPrincipal: number;
  monthsCharged: number;
  interestAmount: number;
  endAmount: number;
  isCompounded: boolean;
}

export interface GirviInterestBreakdown {
  daysElapsed: number;
  fullCalendarMonths: number;
  years: number;
  months: number;
  remainingDays: number;
  chargedMonths: number; // Calendar full-month ceiling: min 1 month; +1 calendar day => next full month
  durationLabel: string;
  billingLabel: string;
  interestTypeLabel: 'Simple' | 'Annual Compound';
  isCompounded: boolean;
  currentPrincipalBasis: number; // Principal on which the latest year's interest runs
  monthlyInterest: number; // Original Year 1 monthly interest
  currentMonthlyInterest: number; // Monthly interest on current compounded principal
  interestAmount: number;
  totalPayable: number;
  yearlyBreakdown: GirviYearBreakdown[];
}

export interface GirviCustomerPortfolio {
  groupKey: string;
  customerName: string;
  relationType?: RelationType;
  fatherName: string;
  relations: CustomerRelation[];
  village: string;
  paraMohalla: string;
  landmark: string;
  phone: string;
  alternatePhones: string[];
  aadhaarNo: string;
  entries: GirviEntry[];
  activeEntries: GirviEntry[];
  releasedEntries: GirviEntry[];
  totalActivePrincipal: number;
  totalActiveInterest: number;
  totalActivePayable: number;
  totalReleasedPaid: number;
  pendingHardCopyCount: number;
  hasCompoundedActive: boolean;
  latestGirviDate: number;
  earliestCommitmentDate: number | null;
}

/**
 * Returns normalized list of pledged items on a Girvi entry (backward compatible
 * with older single-item records).
 */
export function getGirviLineItems(entry: GirviEntry): GirviLineItem[] {
  if (Array.isArray(entry.items) && entry.items.length > 0) {
    return entry.items.map((it) => ({
      name: String(it.name || '').trim() || 'Item',
      metal: (it.metal === 'Silver' || it.metal === 'Other' ? it.metal : 'Gold') as GirviMetal,
      purity: it.purity ? String(it.purity).trim() : '',
      weightGrams:
        it.weightGrams !== null && it.weightGrams !== undefined && Number(it.weightGrams) > 0
          ? Number(it.weightGrams)
          : null,
    }));
  }
  return [
    {
      name: entry.itemName || 'Item',
      metal: entry.metal || 'Gold',
      purity: entry.purity || '',
      weightGrams: entry.weightGrams ?? null,
    },
  ];
}

function normalizeKeyPart(val?: string): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Stable customer grouping key so multiple Girvi entries for the same person
 * group into a single Girvi Portfolio (backward compatible with legacy records).
 */
export function getGirviGroupKey(
  entry: Pick<GirviEntry, 'customerGroupKey' | 'customerName' | 'village' | 'fatherName'>
): string {
  const explicit = entry.customerGroupKey?.trim();
  if (explicit) return explicit;
  return `${normalizeKeyPart(entry.customerName)}|${normalizeKeyPart(entry.village)}|${normalizeKeyPart(entry.fatherName)}`;
}

/**
 * Groups all Girvi entries into per-customer portfolios (similar to Khata).
 */
export function groupGirviIntoPortfolios(
  entries: GirviEntry[],
  asOfDateMs = Date.now()
): GirviCustomerPortfolio[] {
  const map = new Map<string, GirviEntry[]>();
  for (const e of entries) {
    const key = getGirviGroupKey(e);
    const list = map.get(key);
    if (list) list.push(e);
    else map.set(key, [e]);
  }

  const portfolios: GirviCustomerPortfolio[] = [];
  for (const [groupKey, rawList] of map.entries()) {
    const sorted = [...rawList].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
      return b.girviDate - a.girviDate || b.createdAt - a.createdAt;
    });
    // Pick most recently updated record as profile header source, falling back to non-empty fields
    const byRecency = [...rawList].sort(
      (a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)
    );
    const primary = byRecency[0];
    const findFirstNonEmpty = (getter: (g: GirviEntry) => string | undefined): string => {
      for (const g of byRecency) {
        const v = (getter(g) || '').trim();
        if (v) return v;
      }
      return '';
    };

    const phoneSet = new Set<string>();
    for (const g of byRecency) {
      for (const p of getAllPhones(g)) {
        if (p) phoneSet.add(p);
      }
    }
    const allPhones = Array.from(phoneSet);
    const mainPhone = allPhones[0] ?? '';
    const altPhones = allPhones.slice(1);

    const activeEntries = sorted.filter((g) => g.status === 'ACTIVE');
    const releasedEntries = sorted.filter((g) => g.status === 'RELEASED');

    let totalActivePrincipal = 0;
    let totalActiveInterest = 0;
    let totalActivePayable = 0;
    let hasCompoundedActive = false;
    let earliestCommitmentDate: number | null = null;

    for (const g of activeEntries) {
      const calc = calculateGirviInterest(
        g.principalAmount,
        g.interestRateMonthly,
        g.girviDate,
        asOfDateMs
      );
      totalActivePrincipal += g.principalAmount;
      totalActiveInterest += calc.interestAmount;
      totalActivePayable += calc.totalPayable;
      if (calc.isCompounded) hasCompoundedActive = true;
      if (
        g.commitmentDate &&
        (earliestCommitmentDate === null || g.commitmentDate < earliestCommitmentDate)
      ) {
        earliestCommitmentDate = g.commitmentDate;
      }
    }

    let totalReleasedPaid = 0;
    for (const g of releasedEntries) {
      const calc = calculateGirviInterest(
        g.principalAmount,
        g.interestRateMonthly,
        g.girviDate,
        g.releaseDate || asOfDateMs
      );
      totalReleasedPaid += g.releaseTotalPaid ?? calc.totalPayable;
    }

    const pendingHardCopyCount = sorted.filter((g) => !g.hardCopyAdded).length;
    const latestGirviDate = Math.max(...sorted.map((g) => g.girviDate || g.createdAt));

    const relationsSource =
      byRecency.find((g) => getAllCustomerRelations(g).length > 0) ?? primary;

    portfolios.push({
      groupKey,
      customerName: primary.customerName,
      relationType: primary.relationType,
      fatherName: findFirstNonEmpty((g) => g.fatherName),
      relations: getAllCustomerRelations(relationsSource),
      village: findFirstNonEmpty((g) => g.village),
      paraMohalla: findFirstNonEmpty((g) => g.paraMohalla),
      landmark: findFirstNonEmpty((g) => g.landmark),
      phone: mainPhone,
      alternatePhones: altPhones,
      aadhaarNo: findFirstNonEmpty((g) => g.aadhaarNo),
      entries: sorted,
      activeEntries,
      releasedEntries,
      totalActivePrincipal: Math.round(totalActivePrincipal),
      totalActiveInterest: Math.round(totalActiveInterest),
      totalActivePayable: Math.round(totalActivePayable),
      totalReleasedPaid: Math.round(totalReleasedPaid),
      pendingHardCopyCount,
      hasCompoundedActive,
      latestGirviDate,
      earliestCommitmentDate,
    });
  }

  portfolios.sort((a, b) => {
    const aActive = a.activeEntries.length > 0;
    const bActive = b.activeEntries.length > 0;
    if (aActive !== bActive) return aActive ? -1 : 1;
    return b.latestGirviDate - a.latestGirviDate;
  });

  return portfolios;
}

/**
 * Adds exact calendar months to a local date anchor, clamping the day-of-month
 * to the target month's last valid calendar day (handles 28/29/30/31 & leap years).
 */
function addCalendarMonthsAnchored(
  startYear: number,
  startMonth: number,
  startDay: number,
  monthsToAdd: number
): { year: number; month: number; day: number } {
  const totalMonths = startYear * 12 + startMonth + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  return {
    year: targetYear,
    month: targetMonth,
    day: Math.min(startDay, lastDay),
  };
}

function diffUtcDays(
  a: { year: number; month: number; day: number },
  b: { year: number; month: number; day: number }
): number {
  const msA = Date.UTC(a.year, a.month, a.day);
  const msB = Date.UTC(b.year, b.month, b.day);
  return Math.round((msB - msA) / 86_400_000);
}

function compareDateParts(
  a: { year: number; month: number; day: number },
  b: { year: number; month: number; day: number }
): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

/**
 * Computes Girvi interest using:
 * 1) Real calendar months/days (handles 28/29/30/31-day months & leap years)
 * 2) Minimum 1 full month & full-month ceiling (+1 calendar day => next full month)
 * 3) Automatic Annual Compounding: after every 12 months, Principal = Principal + 12m Interest
 */
export function calculateGirviInterest(
  principalAmount: number,
  monthlyRatePercent: number,
  girviDateMs: number,
  asOfDateMs = Date.now()
): GirviInterestBreakdown {
  const safePrincipal = Number.isFinite(principalAmount) && principalAmount > 0 ? principalAmount : 0;
  const safeRate =
    Number.isFinite(monthlyRatePercent) && monthlyRatePercent >= 0 ? monthlyRatePercent : 0;

  const startLocal = new Date(startOfDayMs(girviDateMs));
  const endLocal = new Date(startOfDayMs(asOfDateMs));
  const startParts = {
    year: startLocal.getFullYear(),
    month: startLocal.getMonth(),
    day: startLocal.getDate(),
  };
  const endParts = {
    year: endLocal.getFullYear(),
    month: endLocal.getMonth(),
    day: endLocal.getDate(),
  };

  const daysElapsed = Math.max(0, diffUtcDays(startParts, endParts));

  let fullCalendarMonths = 0;
  let remainingDays = 0;

  if (daysElapsed > 0) {
    let m = Math.max(
      0,
      (endParts.year - startParts.year) * 12 + (endParts.month - startParts.month)
    );
    while (
      m > 0 &&
      compareDateParts(
        addCalendarMonthsAnchored(startParts.year, startParts.month, startParts.day, m),
        endParts
      ) > 0
    ) {
      m -= 1;
    }
    while (
      compareDateParts(
        addCalendarMonthsAnchored(startParts.year, startParts.month, startParts.day, m + 1),
        endParts
      ) <= 0
    ) {
      m += 1;
    }
    fullCalendarMonths = m;
    const anchorParts = addCalendarMonthsAnchored(
      startParts.year,
      startParts.month,
      startParts.day,
      fullCalendarMonths
    );
    remainingDays = Math.max(0, diffUtcDays(anchorParts, endParts));
  }

  const years = Math.floor(fullCalendarMonths / 12);
  const months = fullCalendarMonths % 12;

  // Min 1 full month; +1 extra calendar day charges the next full month
  const chargedMonths =
    fullCalendarMonths === 0 ? 1 : remainingDays > 0 ? fullCalendarMonths + 1 : fullCalendarMonths;

  let durationLabel = 'Aaj';
  if (daysElapsed > 0) {
    const parts: string[] = [];
    if (years > 0) parts.push(`${years} saal`);
    if (months > 0) parts.push(`${months} mahina`);
    if (remainingDays > 0) parts.push(`${remainingDays} din`);
    durationLabel = parts.join(' ') || 'Aaj';
  }

  const billingLabel = `${chargedMonths} mahine ka byaj`;

  // Annual compounding every 12 charged months
  const yearlyBreakdown: GirviYearBreakdown[] = [];
  let runningPrincipal = Math.round(safePrincipal);
  let remainingMonthsToCharge = chargedMonths;
  let yearNumber = 1;
  let totalInterest = 0;
  let currentPrincipalBasis = runningPrincipal;

  while (remainingMonthsToCharge > 0) {
    const monthsInYear = Math.min(12, remainingMonthsToCharge);
    const interestForYear = Math.round(runningPrincipal * (safeRate / 100) * monthsInYear);
    const endAmount = runningPrincipal + interestForYear;
    currentPrincipalBasis = runningPrincipal;
    yearlyBreakdown.push({
      year: yearNumber,
      startPrincipal: runningPrincipal,
      monthsCharged: monthsInYear,
      interestAmount: interestForYear,
      endAmount,
      isCompounded: yearNumber > 1,
    });
    totalInterest += interestForYear;
    runningPrincipal = endAmount;
    remainingMonthsToCharge -= monthsInYear;
    yearNumber += 1;
  }

  const isCompounded = chargedMonths > 12;
  const monthlyInterest = Math.round(safePrincipal * (safeRate / 100));
  const currentMonthlyInterest = Math.round(currentPrincipalBasis * (safeRate / 100));
  const totalPayable = Math.round(safePrincipal + totalInterest);

  return {
    daysElapsed,
    fullCalendarMonths,
    years,
    months,
    remainingDays,
    chargedMonths,
    durationLabel,
    billingLabel,
    interestTypeLabel: isCompounded ? 'Annual Compound' : 'Simple',
    isCompounded,
    currentPrincipalBasis,
    monthlyInterest,
    currentMonthlyInterest,
    interestAmount: totalInterest,
    totalPayable,
    yearlyBreakdown,
  };
}

function buildYearBreakdownLine(calc: GirviInterestBreakdown): string {
  if (!calc.isCompounded) return '';
  return calc.yearlyBreakdown
    .map(
      (y) =>
        `Yr ${y.year} (${y.monthsCharged}m): ${formatINR(y.startPrincipal)} + ${formatINR(y.interestAmount)} = ${formatINR(y.endAmount)}`
    )
    .join(' | ');
}

function buildGirviTemplateReplacements(
  entry: GirviEntry,
  shopProfile: ShopProfile,
  calc: GirviInterestBreakdown
): Record<string, string> {
  const items = getGirviLineItems(entry);
  const itemsSummary =
    items.length > 1
      ? items
          .map((it) => {
            const tags = [it.metal, it.purity || '', it.weightGrams ? `${it.weightGrams}g` : '']
              .filter(Boolean)
              .join(' ');
            return `${it.name}${tags ? ` (${tags})` : ''}`;
          })
          .join(', ')
      : (() => {
          const it = items[0];
          const tags = [it.metal, it.purity || '', it.weightGrams ? `${it.weightGrams}g` : '']
            .filter(Boolean)
            .join(' • ');
          return `${it.name}${tags ? ` (${tags})` : ''}`;
        })();

  return {
    '{customerName}': entry.customerName,
    '{relation}': formatCustomerRelation(entry),
    '{village}': entry.village || '-',
    '{shopName}': shopProfile.shopName || 'Jewellers Surya Kumar and Sons',
    '{packetNo}': '',
    '{items}': itemsSummary,
    '{girviDate}': formatDateDDMMMYYYY(entry.girviDate),
    '{duration}': calc.durationLabel,
    '{billingMonths}': calc.billingLabel,
    '{principal}': formatINR(entry.principalAmount),
    '{rate}': String(entry.interestRateMonthly),
    '{interest}': formatINR(calc.interestAmount),
    '{totalPayable}': formatINR(calc.totalPayable),
    '{commitmentDate}': entry.commitmentDate ? formatDateDDMMMYYYY(entry.commitmentDate) : '-',
  };
}

function applyTemplateTokens(template: string, replacements: Record<string, string>): string {
  // Always strip any Packet / Potli No. lines from outgoing WhatsApp/SMS messages
  let msg = template
    .replace(/^.*(?:packet|potli)\s*no\.?\s*[:\-]?\s*\{packetNo\}.*\r?\n?/gim, '')
    .replace(/\b(?:packet|potli)\s*no\.?\s*[:\-]?\s*\{packetNo\}[,•|\s]*/gi, '');
  for (const [token, value] of Object.entries(replacements)) {
    msg = msg.split(token).join(value);
  }
  return msg;
}

export function buildGirviWhatsAppText(
  entry: GirviEntry,
  shopProfile: ShopProfile,
  asOfDateMs = Date.now()
): string {
  const calc = calculateGirviInterest(
    entry.principalAmount,
    entry.interestRateMonthly,
    entry.girviDate,
    entry.status === 'RELEASED' && entry.releaseDate ? entry.releaseDate : asOfDateMs
  );
  const replacements = buildGirviTemplateReplacements(entry, shopProfile, calc);
  const yrLine = buildYearBreakdownLine(calc);

  if (entry.status === 'RELEASED') {
    return `Namaste ${entry.customerName} ji (${replacements['{relation}']}, ${replacements['{village}']}),

*${replacements['{shopName}']}*
Aapka *Girvi Hisab Chhuda Diya Gaya Hai (RELEASED)*:
• Saman: ${replacements['{items}']}
• Girvi Date: ${replacements['{girviDate}']}
• Release Date: ${entry.releaseDate ? formatDateDDMMMYYYY(entry.releaseDate) : '-'}
• Samay: ${calc.durationLabel} (${calc.billingLabel})
• Mool (Principal): ${formatINR(entry.principalAmount)}
• Byaj Paid (${calc.interestTypeLabel}): ${formatINR(entry.releaseInterestAmount ?? calc.interestAmount)}${
      yrLine ? `\n• Compound Breakdown: ${yrLine}` : ''
    }
• *Kul Jama (Full Settlement): ${formatINR(entry.releaseTotalPaid ?? calc.totalPayable)}*

Dhanyawad!`;
  }

  const template = shopProfile.girviWhatsappTemplate?.trim() || DEFAULT_GIRVI_WHATSAPP_TEMPLATE;
  let msg = applyTemplateTokens(template, replacements);
  if (yrLine) {
    msg += `\n\n_Annual Compound Breakdown:_ ${yrLine}`;
  }
  return msg;
}

export function buildGirviSmsText(
  entry: GirviEntry,
  shopProfile: ShopProfile,
  asOfDateMs = Date.now()
): string {
  const calc = calculateGirviInterest(
    entry.principalAmount,
    entry.interestRateMonthly,
    entry.girviDate,
    entry.status === 'RELEASED' && entry.releaseDate ? entry.releaseDate : asOfDateMs
  );
  const replacements = buildGirviTemplateReplacements(entry, shopProfile, calc);
  const yrLine = buildYearBreakdownLine(calc);

  if (entry.status === 'RELEASED') {
    return `Namaste ${entry.customerName} ji, ${replacements['{shopName}']} Girvi RELEASED: ${replacements['{items}']}, Mool ${formatINR(entry.principalAmount)}, Byaj ${formatINR(entry.releaseInterestAmount ?? calc.interestAmount)}, Kul Jama ${formatINR(entry.releaseTotalPaid ?? calc.totalPayable)}. Dhanyawad!`;
  }

  const template = shopProfile.girviSmsTemplate?.trim() || DEFAULT_GIRVI_SMS_TEMPLATE;
  let msg = applyTemplateTokens(template, replacements).replace(/\*/g, '');
  if (yrLine) {
    msg += ` [Compound: ${yrLine}]`;
  }
  return msg;
}
