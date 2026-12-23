import { GirviEntry, ShopProfile } from '@/types/khata';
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
  durationLabel: string;
  monthlyInterest: number;
  interestAmount: number;
  totalPayable: number;
}

/**
 * Computes Simple Interest (Sadharan Byaj) using the standard Indian sarafa
 * monthly rate formula: principal * (monthlyRate% / 100) * (daysElapsed / 30).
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

  let durationLabel = 'Aaj';
  if (daysElapsed > 0) {
    const parts: string[] = [];
    if (months > 0) parts.push(`${months} mahina`);
    if (remainingDays > 0) parts.push(`${remainingDays} din`);
    durationLabel = parts.join(' ');
  }

  const monthlyInterest = Math.round(safePrincipal * (safeRate / 100));
  const interestAmount = Math.round(safePrincipal * (safeRate / 100) * (daysElapsed / 30));
  const totalPayable = Math.round(safePrincipal + interestAmount);

  return {
    daysElapsed,
    months,
    remainingDays,
    durationLabel,
    monthlyInterest,
    interestAmount,
    totalPayable,
  };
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
  const relation = formatCustomerRelation(entry);
  const itemMeta = [
    entry.metal,
    entry.purity || '',
    entry.weightGrams ? `${entry.weightGrams}g` : '',
  ]
    .filter(Boolean)
    .join(' • ');

  if (entry.status === 'RELEASED') {
    return `Namaste ${entry.customerName} ji (${relation}, ${entry.village || '-'}),

*${shopProfile.shopName}*
Aapka *Girvi Hisab Chhuda Diya Gaya Hai (RELEASED)*:
• Saman: ${entry.itemName}${itemMeta ? ` (${itemMeta})` : ''}
• Girvi Date: ${formatDateDDMMMYYYY(entry.girviDate)}
• Release Date: ${entry.releaseDate ? formatDateDDMMMYYYY(entry.releaseDate) : '-'}
• Mool (Principal): ${formatINR(entry.principalAmount)}
• Byaj Paid: ${formatINR(entry.releaseInterestAmount ?? calc.interestAmount)}
• *Kul Jama (Full Settlement): ${formatINR(entry.releaseTotalPaid ?? calc.totalPayable)}*

Dhanyawad!`;
  }

  return `Namaste ${entry.customerName} ji (${relation}, ${entry.village || '-'}),

*${shopProfile.shopName}*
Aapka *Girvi Khata Vivaran*:
${entry.packetNo ? `• Packet No: ${entry.packetNo}\n` : ''}• Saman: ${entry.itemName}${itemMeta ? ` (${itemMeta})` : ''}
• Girvi Date: ${formatDateDDMMMYYYY(entry.girviDate)} (${calc.durationLabel})
• Mool (Principal): ${formatINR(entry.principalAmount)}
• Byaj Dar: ${entry.interestRateMonthly}% prati mahina (Simple Interest)
• Ab tak ka Byaj: ${formatINR(calc.interestAmount)}
• *Kul Chhudwane ki Rashi: ${formatINR(calc.totalPayable)}*${
    entry.commitmentDate ? `\n• Vaada Date: ${formatDateDDMMMYYYY(entry.commitmentDate)}` : ''
  }

Kripya suvidha anusar sampark karein. Dhanyawad!`;
}
