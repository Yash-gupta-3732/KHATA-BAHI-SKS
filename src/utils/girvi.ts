import {
  DEFAULT_GIRVI_SMS_TEMPLATE,
  DEFAULT_GIRVI_WHATSAPP_TEMPLATE,
  GirviEntry,
  GirviLineItem,
  GirviMetal,
  ShopProfile,
} from '@/types/khata';
import {
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  startOfDayMs,
} from '@/utils/format';

export interface GirviInterestBreakdown {
  daysElapsed: number;
  months: number;
  remainingDays: number;
  chargedMonths: number; // Full-month ceiling: 1 month 1 day => 2 full months charged
  durationLabel: string;
  billingLabel: string;
  monthlyInterest: number;
  interestAmount: number;
  totalPayable: number;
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

/**
 * Computes Simple Interest (Sadharan Byaj) using the full-month ceiling rule
 * with a minimum 1 full month charge:
 * Even same-day (0 days) or 1 day charges 1 full month; 31 days (1m 1d) => 2 months!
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

  const daysElapsed = Math.max(
    0,
    Math.round((startOfDayMs(asOfDateMs) - startOfDayMs(girviDateMs)) / 86_400_000)
  );
  const months = Math.floor(daysElapsed / 30);
  const remainingDays = daysElapsed % 30;
  const chargedMonths = Math.max(1, Math.ceil(daysElapsed / 30));

  let durationLabel = 'Aaj';
  if (daysElapsed > 0) {
    const parts: string[] = [];
    if (months > 0) parts.push(`${months} mahina`);
    if (remainingDays > 0) parts.push(`${remainingDays} din`);
    durationLabel = parts.join(' ');
  }

  const billingLabel =
    chargedMonths === 0
      ? '0 mahina'
      : `${chargedMonths} mahine ka byaj`;

  const monthlyInterest = Math.round(safePrincipal * (safeRate / 100));
  const interestAmount = Math.round(safePrincipal * (safeRate / 100) * chargedMonths);
  const totalPayable = Math.round(safePrincipal + interestAmount);

  return {
    daysElapsed,
    months,
    remainingDays,
    chargedMonths,
    durationLabel,
    billingLabel,
    monthlyInterest,
    interestAmount,
    totalPayable,
  };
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

  if (entry.status === 'RELEASED') {
    return `Namaste ${entry.customerName} ji (${replacements['{relation}']}, ${replacements['{village}']}),

*${replacements['{shopName}']}*
Aapka *Girvi Hisab Chhuda Diya Gaya Hai (RELEASED)*:
• Saman: ${replacements['{items}']}
• Girvi Date: ${replacements['{girviDate}']}
• Release Date: ${entry.releaseDate ? formatDateDDMMMYYYY(entry.releaseDate) : '-'}
• Samay: ${calc.durationLabel} (${calc.billingLabel})
• Mool (Principal): ${formatINR(entry.principalAmount)}
• Byaj Paid: ${formatINR(entry.releaseInterestAmount ?? calc.interestAmount)}
• *Kul Jama (Full Settlement): ${formatINR(entry.releaseTotalPaid ?? calc.totalPayable)}*

Dhanyawad!`;
  }

  const template = shopProfile.girviWhatsappTemplate?.trim() || DEFAULT_GIRVI_WHATSAPP_TEMPLATE;
  return applyTemplateTokens(template, replacements);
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

  if (entry.status === 'RELEASED') {
    return `Namaste ${entry.customerName} ji, ${replacements['{shopName}']} Girvi RELEASED: ${replacements['{items}']}, Mool ${formatINR(entry.principalAmount)}, Byaj ${formatINR(entry.releaseInterestAmount ?? calc.interestAmount)}, Kul Jama ${formatINR(entry.releaseTotalPaid ?? calc.totalPayable)}. Dhanyawad!`;
  }

  const template = shopProfile.girviSmsTemplate?.trim() || DEFAULT_GIRVI_SMS_TEMPLATE;
  return applyTemplateTokens(template, replacements).replace(/\*/g, '');
}
