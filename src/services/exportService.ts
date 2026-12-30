import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import {
  Customer,
  GirviEntry,
  JamaPayment,
  SaleTransaction,
  ShopProfile,
  VillageSummary,
} from '@/types/khata';
import {
  formatBillRef,
  formatCustomerRelation,
  formatDateDDMMMYYYY,
  formatINR,
  getAllPhones,
  maskAadhaar,
} from '@/utils/format';
import { resolveCustomerCategory } from '@/utils/category';
import {
  calculateGirviInterest,
  getGirviLineItems,
  GirviCustomerPortfolio,
} from '@/utils/girvi';
import {
  buildUnifiedJamaTimeline,
  computeBillInterest,
  computeCustomerTotalsFromLedger,
  computePerBillLiveStatus,
  computeTotalKhataInterest,
  getSaleLineItems,
} from '@/utils/ledger';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Prevent CSV Formula Injection (OWASP) when opened in Excel / Google Sheets
  const str = /^[\s\u0000]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvString(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

async function shareTextFile(filename: string, content: string, mimeType: string): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  await file.write(content);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('File sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: filename,
  });
}

async function printHtmlOnWeb(html: string, filename: string): Promise<void> {
  const prevTitle = document.title;
  const cleanTitle = filename.replace(/\.pdf$/i, '');
  document.title = cleanTitle;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const cleanup = () => {
    document.title = prevTitle;
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  await new Promise<void>((resolve) => {
    let printed = false;
    const triggerPrint = () => {
      if (printed) return;
      printed = true;
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        resolve();
        return;
      }
      const onAfterPrint = () => {
        win.removeEventListener('afterprint', onAfterPrint);
        cleanup();
        resolve();
      };
      win.addEventListener('afterprint', onAfterPrint);
      win.focus();
      win.print();
      // Safety fallback in case browser does not fire afterprint
      setTimeout(() => {
        cleanup();
        resolve();
      }, 2500);
    };

    iframe.onload = triggerPrint;
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(triggerPrint, 120);
    } else {
      iframe.srcdoc = html;
      setTimeout(triggerPrint, 200);
    }
  });
}

async function exportHtmlAsPdf(html: string, filename: string): Promise<void> {
  if (Platform.OS === 'web') {
    await printHtmlOnWeb(html, filename);
    return;
  }

  const { uri } = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('PDF sharing is not available on this device.');
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: filename,
  });
}

export async function exportCustomersCsvBackup(customers: Customer[]): Promise<void> {
  const headers = [
    'Customer ID',
    'Name',
    'Father / Husband / Putra (S/O, W/O, Putra)',
    'Village (Gaon)',
    'Para / Mohalla',
    'Ghar ke Paas (Landmark)',
    'Phone',
    'Aadhaar (Masked)',
    'Category (A/B/C/D)',
    'Category Mode',
    'Defaulter History',
    'Total Billed (INR)',
    'Total Paid (INR)',
    'Balance Due (INR)',
    'Metals Purchased',
    'Has Old Exchange',
    'Last Activity Date',
  ];

  const rows = customers.map((c) => {
    const cat = resolveCustomerCategory(c);
    return [
      c.id,
      c.name,
      formatCustomerRelation(c, ''),
      c.village,
      c.paraMohalla || '',
      c.landmark || '',
      getAllPhones(c).join(' / '),
      maskAadhaar(c.aadhaarNo),
      cat.category,
      cat.isManual ? `Manual (Auto: ${cat.autoCategory})` : 'Auto',
      c.hasEverDefaulted ? 'Yes (Sticky D)' : 'No',
      c.totalBilled,
      c.totalPaid,
      c.balanceDue,
      c.metalsPurchased.join(' | '),
      c.hasOldExchange ? 'Yes' : 'No',
      formatDateDDMMMYYYY(c.lastTransactionDate),
    ];
  });

  const dateTag = formatDateDDMMMYYYY(Date.now()).replace(/\s+/g, '-');
  await shareTextFile(
    `Surya_Jewellers_Customers_${dateTag}.csv`,
    toCsvString(headers, rows),
    'text/csv'
  );
}

export async function exportFullLedgerCsvBackup(
  customers: Customer[],
  transactions: SaleTransaction[],
  payments: JamaPayment[]
): Promise<void> {
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  const headers = [
    'Record Type',
    'Date',
    'Customer Name',
    'Father Name',
    'Village',
    'Para / Mohalla',
    'Ghar ke Paas (Landmark)',
    'Phone',
    'Bill Book No.',
    'Bill No.',
    'Item / Payment Mode',
    'Weight (g)',
    'Purity',
    'Gross Amount (INR)',
    'Discount (INR)',
    'Old Exchange (INR)',
    'Net Bill (INR)',
    'Paid / Jama (INR)',
    'Commitment Date',
    'Hard Copy Added',
    'Notes / Exchange Details',
  ];

  interface LedgerCsvRow {
    dateMs: number;
    row: (string | number | null)[];
  }

  const combined: LedgerCsvRow[] = [];

  for (const tx of transactions) {
    const c = customerMap.get(tx.customerId);
    const items = getSaleLineItems(tx);
    const itemizedText =
      items.length > 1
        ? items.map((it) => `${it.name} (₹${it.price})`).join(' | ')
        : tx.itemName;
    combined.push({
      dateMs: tx.date,
      row: [
        'SALE (Saman)',
        formatDateDDMMMYYYY(tx.date),
        c?.name || '',
        c?.fatherName || '',
        c?.village || '',
        c?.paraMohalla || '',
        c?.landmark || '',
        c?.phone || '',
        tx.billBookNo || '',
        tx.billNo || '',
        itemizedText,
        tx.weightGrams,
        tx.metalPurity || '',
        tx.subtotalAmount ?? tx.totalAmount,
        tx.discountAmount ?? 0,
        tx.oldExchangeAmount,
        tx.netPayable,
        tx.initialPaid,
        tx.commitmentDate ? formatDateDDMMMYYYY(tx.commitmentDate) : '',
        tx.hardCopyAdded ? 'Yes' : 'Pending',
        [tx.oldExchangeDetails, tx.commitmentNote, tx.notes].filter(Boolean).join(' | '),
      ],
    });
  }

  for (const pay of payments) {
    const c = customerMap.get(pay.customerId);
    combined.push({
      dateMs: pay.date,
      row: [
        'JAMA (Payment)',
        formatDateDDMMMYYYY(pay.date),
        c?.name || '',
        c?.fatherName || '',
        c?.village || '',
        c?.paraMohalla || '',
        c?.landmark || '',
        c?.phone || '',
        '',
        '',
        pay.mode,
        '',
        '',
        '',
        '',
        '',
        '',
        pay.amount,
        '',
        pay.hardCopyAdded ? 'Yes' : 'Pending',
        pay.notes,
      ],
    });
  }

  combined.sort((a, b) => b.dateMs - a.dateMs);

  const dateTag = formatDateDDMMMYYYY(Date.now()).replace(/\s+/g, '-');
  await shareTextFile(
    `Surya_Jewellers_Full_Ledger_${dateTag}.csv`,
    toCsvString(
      headers,
      combined.map((item) => item.row)
    ),
    'text/csv'
  );
}

export async function generateAndShareCustomerPdf(
  customer: Customer,
  transactions: SaleTransaction[],
  payments: JamaPayment[],
  shopProfile: ShopProfile
): Promise<void> {
  const sortedSales = [...transactions].sort((a, b) => b.date - a.date);
  const {
    totalBilled: liveTotalBilled,
    totalPaid: liveTotalPaid,
    balanceDue: liveBalanceDue,
  } = computeCustomerTotalsFromLedger(transactions, payments);
  const perBillStatus = computePerBillLiveStatus(transactions, payments);
  const jamaTimeline = buildUnifiedJamaTimeline(transactions, payments);
  const khataInterest = computeTotalKhataInterest(transactions, payments);

  const totalOldExchange = sortedSales.reduce((sum, s) => sum + s.oldExchangeAmount, 0);
  const totalInitialPaid = sortedSales.reduce((sum, s) => sum + s.initialPaid, 0);
  const totalInstallments = payments.reduce((sum, p) => sum + p.amount, 0);

  const salesRowsHtml = sortedSales.length
    ? sortedSales
        .map((s) => {
          const lineItems = getSaleLineItems(s);
          const metaParts: string[] = [];
          const billRefText = formatBillRef(s.billBookNo, s.billNo);
          if (billRefText) metaParts.push(escapeHtml(billRefText));
          if (lineItems.length === 1) {
            if (s.metalPurity) metaParts.push(escapeHtml(s.metalPurity));
            if (s.weightGrams) metaParts.push(`${s.weightGrams}g`);
          }
          if (s.discountAmount && s.discountAmount > 0) {
            metaParts.push(`Discount: -${formatINR(s.discountAmount)}`);
          }
          if (s.oldExchangeDetails) {
            metaParts.push(`Exch: ${escapeHtml(s.oldExchangeDetails)}`);
          }
          const billInt = khataInterest.byTxId.get(s.id);
          if (s.interestEnabled && (s.interestRateMonthly ?? 0) > 0) {
            metaParts.push(
              `Byaj: ${s.interestRateMonthly}%/mo${
                billInt && billInt.interestAmount > 0
                  ? ` (+${formatINR(billInt.interestAmount)})`
                  : ''
              }`
            );
          }
          const multiItemsHtml =
            lineItems.length > 1
              ? lineItems
                  .map((it) => {
                    const tags: string[] = [];
                    if (it.metalPurity) tags.push(escapeHtml(it.metalPurity));
                    if (it.weightGrams) tags.push(`${it.weightGrams}g`);
                    return `<div class="sub">• ${escapeHtml(it.name)}${
                      tags.length ? ` (${tags.join(', ')})` : ''
                    } — <strong>${formatINR(it.price)}</strong></div>`;
                  })
                  .join('')
              : '';
          const st = perBillStatus.get(s.id);
          const liveBaaki =
            st?.liveBaaki ?? s.totalAmount - (s.initialPaid + s.oldExchangeAmount);
          const billInstallments = st?.installmentsApplied ?? 0;

          return `
            <tr>
              <td>${escapeHtml(formatDateDDMMMYYYY(s.date))}</td>
              <td>
                <strong>${escapeHtml(
                  lineItems.length > 1
                    ? `${lineItems.length} Items (${s.itemName})`
                    : s.itemName
                )}</strong>
                ${multiItemsHtml}
                ${metaParts.length ? `<div class="sub">${metaParts.join(' • ')}</div>` : ''}
                ${s.notes ? `<div class="sub">${escapeHtml(s.notes)}</div>` : ''}
              </td>
              <td class="num"><strong>${formatINR(s.totalAmount)}</strong></td>
              <td class="num ${s.oldExchangeAmount > 0 ? 'green' : 'muted'}">${
                s.oldExchangeAmount > 0 ? `+${formatINR(s.oldExchangeAmount)}` : '₹0'
              }</td>
              <td class="num green">${formatINR(s.initialPaid)}</td>
              <td class="num green">${formatINR(billInstallments)}</td>
              <td class="num ${liveBaaki > 0 ? 'red' : 'green'}"><strong>${formatINR(liveBaaki)}</strong></td>
            </tr>
          `;
        })
        .join('')
    : `<tr><td colspan="7" class="empty">Koi saman entry nahi hai.</td></tr>`;

  const paymentRowsHtml = jamaTimeline.length
    ? jamaTimeline
        .map(
          (entry) => `
            <tr>
              <td>${escapeHtml(formatDateDDMMMYYYY(entry.date))}</td>
              <td><span class="badge">${escapeHtml(entry.modeLabel)}</span></td>
              <td>${escapeHtml(entry.detail)}</td>
              <td class="num green"><strong>${formatINR(entry.amount)}</strong></td>
              <td class="num ${entry.runningBaakiAfter > 0 ? 'red' : 'green'}">${formatINR(entry.runningBaakiAfter)}</td>
            </tr>
          `
        )
        .join('')
    : `<tr><td colspan="5" class="empty">Koi jama entry nahi hai.</td></tr>`;

  const safeName = customer.name.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `${safeName}_Bill_Slip.pdf`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(filename.replace(/\.pdf$/i, ''))}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: Helvetica, Arial, sans-serif; color: #182328; padding: 12px; background: #FFFFFF; margin: 0; }
          .header { border-bottom: 3px solid #477785; padding-bottom: 14px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; }
          .brand { color: #477785; font-size: 22px; font-weight: 800; margin: 0; }
          .tagline { color: #A6771A; font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; margin-top: 4px; }
          .shop-meta { font-size: 11px; color: #4D6169; text-align: right; }
          .customer-box { background: #F4F7F8; border: 1px solid #D4DFE3; border-radius: 8px; padding: 14px; margin-bottom: 16px; }
          .customer-name { font-size: 18px; font-weight: 700; color: #182328; margin: 0 0 4px 0; }
          .customer-sub { font-size: 12px; color: #4D6169; margin: 0; }
          .kpi-grid { display: flex; gap: 12px; margin-bottom: 20px; }
          .kpi { flex: 1; border: 1px solid #D4DFE3; border-radius: 8px; padding: 10px 12px; background: #FFFFFF; }
          .kpi-label { font-size: 10px; text-transform: uppercase; color: #4D6169; font-weight: 700; }
          .kpi-val { font-size: 17px; font-weight: 800; margin-top: 4px; }
          .red { color: #C62828; }
          .green { color: #1B7F4C; }
          .maroon { color: #477785; }
          .muted { color: #7B8D94; }
          h3 { color: #477785; font-size: 14px; margin: 18px 0 8px 0; border-left: 4px solid #D9A438; padding-left: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
          th { background: #477785; color: #FFFFFF; text-align: left; padding: 8px 6px; font-size: 10.5px; }
          td { border-bottom: 1px solid #E4ECEF; padding: 8px 6px; vertical-align: top; }
          tfoot td { background: #F4F7F8; font-weight: 800; border-top: 2px solid #D4DFE3; }
          .badge { display: inline-block; background: #EAF6EF; color: #1B7F4C; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; }
          .num { text-align: right; white-space: nowrap; }
          .sub { font-size: 10px; color: #4D6169; margin-top: 2px; }
          .empty { text-align: center; color: #7B8D94; padding: 14px; }
          .final-box { margin-top: 20px; border: 1.5px solid #D9A438; border-radius: 10px; background: #F4F7F8; padding: 14px 16px; page-break-inside: avoid; }
          .final-title { font-size: 12px; font-weight: 800; color: #477785; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 8px; }
          .final-row { display: flex; justify-content: space-between; font-size: 12px; padding: 4px 0; color: #182328; }
          .final-divider { border-top: 1.5px dashed #D9A438; margin: 8px 0; }
          .final-net-row { display: flex; justify-content: space-between; align-items: center; padding-top: 2px; }
          .final-net-label { font-size: 15px; font-weight: 800; color: #477785; }
          .final-net-val { font-size: 20px; font-weight: 800; }
          .status-pill { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; margin-left: 8px; vertical-align: middle; }
          .status-paid { background: #EAF6EF; color: #1B7F4C; border: 1px solid #B8E0C9; }
          .status-due { background: #FDECEC; color: #C62828; border: 1px solid #F5C2C2; }
          .footer { margin-top: 22px; border-top: 1px dashed #D9A438; padding-top: 10px; font-size: 11px; color: #4D6169; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="brand">${escapeHtml(shopProfile.shopName)}</h1>
            <div class="tagline">Bill &amp; Payment Receipt</div>
          </div>
          <div class="shop-meta">
            <div>Date: ${escapeHtml(formatDateDDMMMYYYY(Date.now()))}</div>
            ${shopProfile.shopPhone ? `<div>Ph: +91 ${escapeHtml(shopProfile.shopPhone)}</div>` : ''}
            ${shopProfile.shopAddress ? `<div>${escapeHtml(shopProfile.shopAddress)}</div>` : ''}
          </div>
        </div>

        <div class="customer-box">
          <div class="customer-name">${escapeHtml(customer.name)}</div>
          <div class="customer-sub">
            ${escapeHtml(formatCustomerRelation(customer))} • Gaon: <strong>${escapeHtml(customer.village || '-')}</strong>${
              customer.paraMohalla ? ` • Para/Mohalla: <strong>${escapeHtml(customer.paraMohalla)}</strong>` : ''
            }
            ${getAllPhones(customer).length > 0 ? ` • Mob: ${getAllPhones(customer).map((p) => `+91 ${escapeHtml(p)}`).join(', ')}` : ''}
          </div>
          ${
            customer.landmark
              ? `<div class="customer-sub" style="margin-top: 3px;">Ghar ke paas: <strong>${escapeHtml(customer.landmark)}</strong></div>`
              : ''
          }
        </div>

        <div class="kpi-grid">
          <div class="kpi">
            <div class="kpi-label">Kul Bill (Total)</div>
            <div class="kpi-val">${formatINR(liveTotalBilled)}</div>
          </div>
          <div class="kpi">
            <div class="kpi-label">Kul Jama (Cash + Exch.)</div>
            <div class="kpi-val green">${formatINR(liveTotalPaid)}</div>
          </div>
          <div class="kpi" style="background:${liveBalanceDue > 0 ? '#FDECEC' : '#EAF6EF'}; border-color:${liveBalanceDue > 0 ? '#F5C2C2' : '#B8E0C9'};">
            <div class="kpi-label">Updated Net Baaki</div>
            <div class="kpi-val ${liveBalanceDue > 0 ? 'red' : 'green'}">${formatINR(liveBalanceDue)}</div>
          </div>
        </div>

        <h3>Saman / Kharidari Vivaran (Bills)</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Item Details</th>
              <th class="num">Total Bill</th>
              <th class="num">Old Exch. (Jama)</th>
              <th class="num">Initial Jama</th>
              <th class="num">Installments</th>
              <th class="num">Updated Baaki</th>
            </tr>
          </thead>
          <tbody>${salesRowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="2">Total (${sortedSales.length} Bills)</td>
              <td class="num">${formatINR(liveTotalBilled)}</td>
              <td class="num green">${totalOldExchange > 0 ? `+${formatINR(totalOldExchange)}` : '₹0'}</td>
              <td class="num green">${formatINR(totalInitialPaid)}</td>
              <td class="num green">${formatINR(totalInstallments)}</td>
              <td class="num ${liveBalanceDue > 0 ? 'red' : 'green'}">${formatINR(liveBalanceDue)}</td>
            </tr>
          </tfoot>
        </table>

        <h3>Jama History (All Payments & Exchange Credits)</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Mode</th>
              <th>Details / Notes</th>
              <th class="num">Amount Jama</th>
              <th class="num">Updated Baaki</th>
            </tr>
          </thead>
          <tbody>${paymentRowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="3">Kul Jama (Total Paid)</td>
              <td class="num green">${formatINR(liveTotalPaid)}</td>
              <td class="num ${liveBalanceDue > 0 ? 'red' : 'green'}">${formatINR(liveBalanceDue)}</td>
            </tr>
          </tfoot>
        </table>

        <div class="final-box">
          <div class="final-title">Final Account Summary (Hisab)</div>
          <div class="final-row">
            <span>Total Bill (Kul Kharidari)</span>
            <strong>${formatINR(liveTotalBilled)}</strong>
          </div>
          <div class="final-row">
            <span>Less: Cash / UPI Initial + Installment Jama</span>
            <strong class="green">-${formatINR(totalInitialPaid + totalInstallments)}</strong>
          </div>
          ${
            totalOldExchange > 0
              ? `<div class="final-row">
                  <span>Less: Old Gold / Silver Exchange (Added to Jama)</span>
                  <strong class="green">-${formatINR(totalOldExchange)}</strong>
                </div>`
              : ''
          }
          <div class="final-row">
            <span>Kul Jama (Total Paid + Exchange)</span>
            <strong class="green">-${formatINR(liveTotalPaid)}</strong>
          </div>
          <div class="final-divider"></div>
          <div class="final-net-row">
            <div>
              <span class="final-net-label">Updated Net Baaki (Shesh Rashi)</span>
              <span class="status-pill ${liveBalanceDue > 0 ? 'status-due' : 'status-paid'}">
                ${liveBalanceDue > 0 ? 'SHESH BAAKI' : 'PAID IN FULL'}
              </span>
            </div>
            <span class="final-net-val ${liveBalanceDue > 0 ? 'red' : 'green'}">
              ${formatINR(liveBalanceDue)}
            </span>
          </div>
          ${
            khataInterest.totalInterest > 0
              ? `<div class="final-row" style="margin-top:8px; border-top:1px solid #D4DFE3; padding-top:8px;">
                   <span>Add: Live Byaj (Calendar • 1 Saal baad Compound)</span>
                   <strong style="color:#A6771A;">+${formatINR(khataInterest.totalInterest)}</strong>
                 </div>
                 <div class="final-row">
                   <strong style="color:#477785;">Total Payable (Baaki + Byaj)</strong>
                   <strong class="red" style="font-size:15px;">${formatINR(liveBalanceDue + khataInterest.totalInterest)}</strong>
                 </div>`
              : ''
          }
        </div>

        <div class="footer">
          ${escapeHtml(shopProfile.shopName)} • Generated via Khata Bahi App • Dhanyawad!
        </div>
      </body>
    </html>
  `;

  await exportHtmlAsPdf(html, filename);
}

export async function generateAndShareSingleBillPdf(
  customer: Customer,
  sale: SaleTransaction,
  allTransactions: SaleTransaction[],
  allPayments: JamaPayment[],
  shopProfile: ShopProfile
): Promise<void> {
  const perBillStatus = computePerBillLiveStatus(allTransactions, allPayments);
  const billStatus = perBillStatus.get(sale.id);
  const accountTotals = computeCustomerTotalsFromLedger(allTransactions, allPayments);
  const lineItems = getSaleLineItems(sale);
  const billRefText = formatBillRef(sale.billBookNo, sale.billNo);
  const purchaseJama = sale.initialPaid + sale.oldExchangeAmount;
  const totalJamaOnBill = billStatus?.totalJamaOnBill ?? purchaseJama;
  const liveBillBaaki = billStatus?.liveBaaki ?? sale.totalAmount - purchaseJama;
  const billInterest = computeBillInterest(sale, liveBillBaaki);
  const accountInterest = computeTotalKhataInterest(allTransactions, allPayments);

  const linkedPayments = allPayments
    .filter((p) => p.linkedTxId === sale.id)
    .sort((a, b) => a.date - b.date || a.createdAt - b.createdAt);
  const linkedSum = linkedPayments.reduce((sum, p) => sum + p.amount, 0);
  const generalApplied = Math.max(0, (billStatus?.installmentsApplied ?? 0) - linkedSum);

  const itemRowsHtml = lineItems
    .map((it, idx) => {
      const meta = [it.metalPurity || '', it.weightGrams ? `${it.weightGrams} g` : '']
        .filter(Boolean)
        .join(' • ');
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <strong>${escapeHtml(it.name)}</strong>
            ${meta ? `<div class="sub">${escapeHtml(meta)}</div>` : ''}
          </td>
          <td class="num">${it.weightGrams ? `${it.weightGrams} g` : '-'}</td>
          <td class="num"><strong>${formatINR(it.price)}</strong></td>
        </tr>
      `;
    })
    .join('');

  const jamaRows: string[] = [];
  if (sale.oldExchangeAmount > 0) {
    jamaRows.push(`
      <tr>
        <td>${escapeHtml(formatDateDDMMMYYYY(sale.date))}</td>
        <td><span class="badge">Old Gold/Silver Exchange</span></td>
        <td>${escapeHtml(sale.oldExchangeDetails || 'Exchange credit')}</td>
        <td class="num green"><strong>+${formatINR(sale.oldExchangeAmount)}</strong></td>
      </tr>
    `);
  }
  if (sale.initialPaid > 0) {
    jamaRows.push(`
      <tr>
        <td>${escapeHtml(formatDateDDMMMYYYY(sale.date))}</td>
        <td><span class="badge">Initial Jama</span></td>
        <td>Paid at purchase</td>
        <td class="num green"><strong>+${formatINR(sale.initialPaid)}</strong></td>
      </tr>
    `);
  }
  for (const p of linkedPayments) {
    jamaRows.push(`
      <tr>
        <td>${escapeHtml(formatDateDDMMMYYYY(p.date))}</td>
        <td><span class="badge">${escapeHtml(p.mode)}</span></td>
        <td>${escapeHtml(p.notes || 'Installment Jama')}</td>
        <td class="num green"><strong>+${formatINR(p.amount)}</strong></td>
      </tr>
    `);
  }
  if (generalApplied > 0) {
    jamaRows.push(`
      <tr>
        <td>-</td>
        <td><span class="badge">Account Jama</span></td>
        <td>Adjusted against this bill</td>
        <td class="num green"><strong>+${formatINR(generalApplied)}</strong></td>
      </tr>
    `);
  }

  const jamaSectionHtml = jamaRows.length
    ? jamaRows.join('')
    : `<tr><td colspan="4" class="empty">Is bill par abhi tak koi jama darj nahi hua hai.</td></tr>`;

  const safeName = customer.name.replace(/[^a-zA-Z0-9]/g, '_');
  const billTag = sale.billNo ? `Bill_${sale.billNo.replace(/[^a-zA-Z0-9]/g, '_')}` : 'Bill';
  const filename = `${safeName}_${billTag}.pdf`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(filename.replace(/\.pdf$/i, ''))}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: Helvetica, Arial, sans-serif; color: #182328; padding: 14px; background: #FFFFFF; margin: 0; }
          .header { border-bottom: 3px solid #477785; padding-bottom: 14px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; }
          .brand { color: #477785; font-size: 23px; font-weight: 800; margin: 0; }
          .tagline { color: #A6771A; font-size: 11px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; margin-top: 4px; }
          .shop-meta { font-size: 11px; color: #4D6169; text-align: right; line-height: 1.5; }
          .customer-box { background: #F4F7F8; border: 1px solid #D4DFE3; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; display: flex; justify-content: space-between; gap: 12px; }
          .customer-name { font-size: 17px; font-weight: 800; color: #182328; margin: 0 0 3px 0; }
          .customer-sub { font-size: 11.5px; color: #4D6169; margin: 2px 0; }
          .bill-meta { text-align: right; font-size: 11.5px; color: #182328; white-space: nowrap; }
          h3 { color: #477785; font-size: 13.5px; margin: 16px 0 8px 0; border-left: 4px solid #D9A438; padding-left: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th { background: #477785; color: #FFFFFF; text-align: left; padding: 8px 7px; font-size: 10.5px; }
          td { border-bottom: 1px solid #E4ECEF; padding: 8px 7px; vertical-align: top; }
          .num { text-align: right; white-space: nowrap; }
          .sub { font-size: 10px; color: #4D6169; margin-top: 2px; }
          .badge { display: inline-block; background: #EAF6EF; color: #1B7F4C; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; }
          .empty { text-align: center; color: #7B8D94; padding: 12px; }
          .red { color: #C62828; }
          .green { color: #1B7F4C; }
          .final-box { margin-top: 18px; border: 1.5px solid #D9A438; border-radius: 10px; background: #F4F7F8; padding: 14px 16px; page-break-inside: avoid; }
          .final-row { display: flex; justify-content: space-between; font-size: 12.5px; padding: 4px 0; color: #182328; }
          .final-divider { border-top: 1.5px dashed #D9A438; margin: 8px 0; }
          .final-net-row { display: flex; justify-content: space-between; align-items: center; padding-top: 2px; }
          .final-net-label { font-size: 15px; font-weight: 800; color: #477785; }
          .final-net-val { font-size: 21px; font-weight: 800; }
          .status-pill { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; margin-left: 8px; vertical-align: middle; }
          .status-paid { background: #EAF6EF; color: #1B7F4C; border: 1px solid #B8E0C9; }
          .status-due { background: #FDECEC; color: #C62828; border: 1px solid #F5C2C2; }
          .acct-note { margin-top: 10px; font-size: 11px; color: #4D6169; border-top: 1px solid #D4DFE3; padding-top: 8px; display: flex; justify-content: space-between; }
          .footer { margin-top: 22px; border-top: 1px dashed #D9A438; padding-top: 10px; font-size: 11px; color: #4D6169; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="brand">${escapeHtml(shopProfile.shopName)}</h1>
            <div class="tagline">Bill / Cash-Credit Receipt</div>
          </div>
          <div class="shop-meta">
            ${shopProfile.shopPhone ? `<div>Ph: +91 ${escapeHtml(shopProfile.shopPhone)}</div>` : ''}
            ${shopProfile.shopAddress ? `<div>${escapeHtml(shopProfile.shopAddress)}</div>` : ''}
            <div>Printed: ${escapeHtml(formatDateDDMMMYYYY(Date.now()))}</div>
          </div>
        </div>

        <div class="customer-box">
          <div>
            <div class="customer-name">${escapeHtml(customer.name)}</div>
            <div class="customer-sub">
              ${escapeHtml(formatCustomerRelation(customer))} • Gaon: <strong>${escapeHtml(customer.village || '-')}</strong>${
                customer.paraMohalla ? ` • ${escapeHtml(customer.paraMohalla)}` : ''
              }
            </div>
            ${
              getAllPhones(customer).length > 0
                ? `<div class="customer-sub">Mob: ${getAllPhones(customer).map((p) => `+91 ${escapeHtml(p)}`).join(', ')}</div>`
                : ''
            }
          </div>
          <div class="bill-meta">
            <div><strong>Bill Date:</strong> ${escapeHtml(formatDateDDMMMYYYY(sale.date))}</div>
            ${billRefText ? `<div><strong>${escapeHtml(billRefText)}</strong></div>` : ''}
            ${sale.commitmentDate && liveBillBaaki > 0 ? `<div><strong>Due Date:</strong> ${escapeHtml(formatDateDDMMMYYYY(sale.commitmentDate))}</div>` : ''}
          </div>
        </div>

        <h3>Saman Vivaran (${lineItems.length} ${lineItems.length === 1 ? 'Item' : 'Items'})</h3>
        <table>
          <thead>
            <tr>
              <th style="width:32px;">#</th>
              <th>Item Details</th>
              <th class="num">Weight</th>
              <th class="num">Amount</th>
            </tr>
          </thead>
          <tbody>${itemRowsHtml}</tbody>
        </table>

        <h3>Jama / Payment Details (Is Bill Par)</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Mode</th>
              <th>Details</th>
              <th class="num">Amount</th>
            </tr>
          </thead>
          <tbody>${jamaSectionHtml}</tbody>
        </table>

        ${
          billInterest && billInterest.interestAmount > 0
            ? `<h3>Byaj / Interest Vivaran (${billInterest.isCompounded ? 'Annual Compound after 12 Months' : 'Calendar Full Month • Simple'})</h3>
               <table>
                 <thead>
                   <tr>
                     <th>Baaki Basis</th>
                     <th>Duration</th>
                     <th class="num">Rate</th>
                     <th class="num">Byaj</th>
                   </tr>
                 </thead>
                 <tbody>
                   <tr>
                     <td><strong>${formatINR(Math.max(0, liveBillBaaki))}</strong></td>
                     <td>
                       <strong>${escapeHtml(billInterest.durationLabel)}</strong>
                       <div class="sub">${billInterest.daysElapsed} din → ${escapeHtml(billInterest.billingLabel)}</div>
                     </td>
                     <td class="num">${sale.interestRateMonthly}% / mo</td>
                     <td class="num" style="color:#A6771A;"><strong>+${formatINR(billInterest.interestAmount)}</strong></td>
                   </tr>
                 </tbody>
               </table>
               ${
                 billInterest.isCompounded
                   ? `<h3>Salana Compound Breakdown (Har 12 Mahine Baad)</h3>
                      <table>
                        <thead>
                          <tr>
                            <th>Saal (Year)</th>
                            <th class="num">Months</th>
                            <th class="num">Baaki Basis</th>
                            <th class="num">Byaj</th>
                            <th class="num">Closing Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${billInterest.yearlyBreakdown
                            .map(
                              (y) => `
                                <tr>
                                  <td><strong>Year ${y.year}</strong>${y.isCompounded ? ' (Compound)' : ''}</td>
                                  <td class="num">${y.monthsCharged}m</td>
                                  <td class="num">${formatINR(y.startPrincipal)}</td>
                                  <td class="num" style="color:#A6771A;">+${formatINR(y.interestAmount)}</td>
                                  <td class="num"><strong>${formatINR(y.endAmount)}</strong></td>
                                </tr>
                              `
                            )
                            .join('')}
                        </tbody>
                      </table>`
                   : ''
               }`
            : ''
        }

        <div class="final-box">
          ${
            (sale.discountAmount ?? 0) > 0
              ? `<div class="final-row"><span>Saman Subtotal</span><strong>${formatINR(sale.subtotalAmount ?? sale.totalAmount + (sale.discountAmount ?? 0))}</strong></div>
                 <div class="final-row"><span>Discount (Chhoot)</span><strong class="green">-${formatINR(sale.discountAmount ?? 0)}</strong></div>`
              : ''
          }
          <div class="final-row"><span>Total Bill</span><strong>${formatINR(sale.totalAmount)}</strong></div>
          <div class="final-row"><span>Total Jama (Cash / UPI / Exchange)</span><strong class="green">-${formatINR(totalJamaOnBill)}</strong></div>
          <div class="final-divider"></div>
          <div class="final-net-row">
            <div>
              <span class="final-net-label">Shesh Baaki (Is Bill Par)</span>
              <span class="status-pill ${liveBillBaaki > 0 ? 'status-due' : 'status-paid'}">
                ${liveBillBaaki > 0 ? 'SHESH BAAKI' : 'PAID IN FULL'}
              </span>
            </div>
            <span class="final-net-val ${liveBillBaaki > 0 ? 'red' : 'green'}">${formatINR(liveBillBaaki)}</span>
          </div>
          ${
            billInterest && billInterest.interestAmount > 0
              ? `<div class="final-row" style="margin-top:8px; border-top:1px solid #D4DFE3; padding-top:8px;">
                   <span>Add: Live Byaj (${escapeHtml(billInterest.billingLabel)} • ${escapeHtml(billInterest.interestTypeLabel)})</span>
                   <strong style="color:#A6771A;">+${formatINR(billInterest.interestAmount)}</strong>
                 </div>
                 <div class="final-row">
                   <strong style="color:#477785;">Kul Deya (Baaki + Byaj)</strong>
                   <strong class="red" style="font-size:15px;">${formatINR(liveBillBaaki + billInterest.interestAmount)}</strong>
                 </div>`
              : ''
          }
          ${
            Math.abs(accountTotals.balanceDue - liveBillBaaki) > 0.5
              ? `<div class="acct-note">
                   <span>Kul Khata Baaki${accountInterest.totalInterest > 0 ? ' (+ Byaj)' : ''} (Sabhi Bills Milakar):</span>
                   <strong class="${accountTotals.balanceDue > 0 ? 'red' : 'green'}">${formatINR(accountTotals.balanceDue)}${accountInterest.totalInterest > 0 ? ` (+${formatINR(accountInterest.totalInterest)})` : ''}</strong>
                 </div>`
              : ''
          }
        </div>

        ${sale.notes ? `<div style="margin-top:12px;font-size:11.5px;color:#4D6169;"><strong>Note:</strong> ${escapeHtml(sale.notes)}</div>` : ''}

        <div class="footer">
          ${escapeHtml(shopProfile.shopName)} • Dhanyawad! Phir Padharein.
        </div>
      </body>
    </html>
  `;

  await exportHtmlAsPdf(html, filename);
}

export async function generateAndShareMarketPdf(
  customers: Customer[],
  villages: VillageSummary[],
  shopProfile: ShopProfile
): Promise<void> {
  const totalMarketBaaki = customers.reduce((sum, c) => sum + Math.max(0, c.balanceDue), 0);
  const totalCollected = customers.reduce((sum, c) => sum + c.totalPaid, 0);
  const activeCount = customers.filter((c) => c.balanceDue > 0).length;

  const sortedCustomers = [...customers].sort((a, b) => b.balanceDue - a.balanceDue);

  const villageRows = villages
    .map(
      (v) => `
      <tr>
        <td><strong>${escapeHtml(v.village)}</strong></td>
        <td class="num">${v.pendingCustomers} / ${v.totalCustomers}</td>
        <td class="num green">${formatINR(v.totalPaid)}</td>
        <td class="num red"><strong>${formatINR(v.totalBaaki)}</strong></td>
      </tr>
    `
    )
    .join('');

  const customerRows = sortedCustomers
    .map(
      (c) => `
      <tr>
        <td>
          <strong>${escapeHtml(c.name)}</strong> [${escapeHtml(resolveCustomerCategory(c).category)}]
          <div class="sub">${escapeHtml(formatCustomerRelation(c))}</div>
        </td>
        <td>
          ${escapeHtml(c.village || '-')}
          ${c.paraMohalla ? `<div class="sub">${escapeHtml(c.paraMohalla)}</div>` : ''}
          ${c.landmark ? `<div class="sub">Paas: ${escapeHtml(c.landmark)}</div>` : ''}
        </td>
        <td>${c.phone ? `+91 ${escapeHtml(c.phone)}` : '-'}</td>
        <td class="num">${formatINR(c.totalBilled)}</td>
        <td class="num green">${formatINR(c.totalPaid)}</td>
        <td class="num ${c.balanceDue > 0 ? 'red' : 'green'}"><strong>${formatINR(c.balanceDue)}</strong></td>
      </tr>
    `
    )
    .join('');

  const dateTag = formatDateDDMMMYYYY(Date.now()).replace(/\s+/g, '-');
  const reportFilename = `Surya_Jewellers_Market_Report_${dateTag}.pdf`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(reportFilename.replace(/\.pdf$/i, ''))}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: Helvetica, Arial, sans-serif; color: #182328; padding: 12px; margin: 0; background: #FFFFFF; }
          .header { border-bottom: 3px solid #477785; padding-bottom: 12px; margin-bottom: 16px; }
          .brand { color: #477785; font-size: 22px; font-weight: 800; margin: 0; }
          .subhead { color: #4D6169; font-size: 12px; margin-top: 4px; }
          .kpi-grid { display: flex; gap: 12px; margin-bottom: 18px; }
          .kpi { flex: 1; background: #F4F7F8; border: 1px solid #D4DFE3; border-radius: 8px; padding: 10px 12px; }
          .kpi-label { font-size: 10px; text-transform: uppercase; color: #4D6169; font-weight: 700; }
          .kpi-val { font-size: 18px; font-weight: 800; margin-top: 4px; }
          .red { color: #C62828; }
          .green { color: #1B7F4C; }
          h3 { color: #477785; font-size: 14px; margin: 18px 0 8px 0; border-left: 4px solid #D9A438; padding-left: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th { background: #477785; color: #FFFFFF; text-align: left; padding: 7px 8px; }
          td { border-bottom: 1px solid #E4ECEF; padding: 7px 8px; vertical-align: top; }
          .num { text-align: right; white-space: nowrap; }
          .sub { font-size: 10px; color: #4D6169; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1 class="brand">${escapeHtml(shopProfile.shopName)}</h1>
          <div class="subhead">Complete Market Udhaar Backup Report • ${escapeHtml(formatDateDDMMMYYYY(Date.now()))}</div>
        </div>

        <div class="kpi-grid">
          <div class="kpi" style="background:#FDECEC; border-color:#F5C2C2;">
            <div class="kpi-label">Total Market Baaki</div>
            <div class="kpi-val red">${formatINR(totalMarketBaaki)}</div>
          </div>
          <div class="kpi">
            <div class="kpi-label">Total Jama Collected</div>
            <div class="kpi-val green">${formatINR(totalCollected)}</div>
          </div>
          <div class="kpi">
            <div class="kpi-label">Active Udhaar Customers</div>
            <div class="kpi-val">${activeCount} / ${customers.length}</div>
          </div>
        </div>

        <h3>Gaon-Wise Udhaar Breakdown</h3>
        <table>
          <thead>
            <tr>
              <th>Gaon / Village</th>
              <th class="num">Pending / Total</th>
              <th class="num">Total Jama</th>
              <th class="num">Total Baaki</th>
            </tr>
          </thead>
          <tbody>${villageRows}</tbody>
        </table>

        <h3>All Customers Register (${customers.length})</h3>
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Gaon</th>
              <th>Phone</th>
              <th class="num">Kul Bill</th>
              <th class="num">Kul Jama</th>
              <th class="num">Shesh Baaki</th>
            </tr>
          </thead>
          <tbody>${customerRows}</tbody>
        </table>
      </body>
    </html>
  `;

  await exportHtmlAsPdf(html, reportFilename);
}

export async function exportGirviCsvBackup(entries: GirviEntry[]): Promise<void> {
  const headers = [
    'Girvi ID',
    'Packet No.',
    'Status',
    'Customer Name',
    'Relation',
    'Village',
    'Para / Mohalla',
    'Landmark',
    'Phone',
    'Aadhaar (Masked)',
    'Item Name',
    'Metal',
    'Purity',
    'Weight (g)',
    'Girvi Date',
    'Principal (INR)',
    'Rate (%/Month)',
    'Computed/Paid Interest (INR)',
    'Total Payable/Paid (INR)',
    'Vaada Date',
    'Release Date',
    'Release Mode',
    'Hard Copy Added',
    'Notes',
  ];

  const rows = entries.map((g) => {
    const calc = calculateGirviInterest(
      g.principalAmount,
      g.interestRateMonthly,
      g.girviDate,
      g.status === 'RELEASED' && g.releaseDate ? g.releaseDate : Date.now()
    );
    const items = getGirviLineItems(g);
    const itemsText =
      items.length > 1
        ? items
            .map((it) => {
              const tags = [it.metal, it.purity || '', it.weightGrams ? `${it.weightGrams}g` : '']
                .filter(Boolean)
                .join(' ');
              return `${it.name}${tags ? ` (${tags})` : ''}`;
            })
            .join(' | ')
        : g.itemName;
    return [
      g.id,
      g.packetNo || '',
      g.status,
      g.customerName,
      formatCustomerRelation(g, ''),
      g.village,
      g.paraMohalla || '',
      g.landmark || '',
      getAllPhones(g).join(' / '),
      maskAadhaar(g.aadhaarNo),
      itemsText,
      g.metal,
      g.purity || '',
      g.weightGrams,
      formatDateDDMMMYYYY(g.girviDate),
      g.principalAmount,
      g.interestRateMonthly,
      g.status === 'RELEASED' ? g.releaseInterestAmount ?? calc.interestAmount : calc.interestAmount,
      g.status === 'RELEASED' ? g.releaseTotalPaid ?? calc.totalPayable : calc.totalPayable,
      g.commitmentDate ? formatDateDDMMMYYYY(g.commitmentDate) : '',
      g.releaseDate ? formatDateDDMMMYYYY(g.releaseDate) : '',
      g.releaseMode || '',
      g.hardCopyAdded ? 'Yes' : 'Pending',
      [g.notes, g.releaseNotes].filter(Boolean).join(' | '),
    ];
  });

  const dateTag = formatDateDDMMMYYYY(Date.now()).replace(/\s+/g, '-');
  await shareTextFile(
    `Surya_Jewellers_Girvi_${dateTag}.csv`,
    toCsvString(headers, rows),
    'text/csv'
  );
}

export async function generateAndShareGirviPdf(
  entry: GirviEntry,
  shopProfile: ShopProfile
): Promise<void> {
  const isReleased = entry.status === 'RELEASED';
  const asOfMs = isReleased && entry.releaseDate ? entry.releaseDate : Date.now();
  const calc = calculateGirviInterest(
    entry.principalAmount,
    entry.interestRateMonthly,
    entry.girviDate,
    asOfMs
  );
  const girviItems = getGirviLineItems(entry);
  const interestVal = isReleased
    ? entry.releaseInterestAmount ?? calc.interestAmount
    : calc.interestAmount;
  const totalVal = isReleased
    ? entry.releaseTotalPaid ?? calc.totalPayable
    : calc.totalPayable;
  const settlementDiff = isReleased ? totalVal - (entry.principalAmount + interestVal) : 0;

  const itemRowsHtml = girviItems
    .map((it, idx) => {
      const purityLabel =
        it.purity && it.purity.trim().toLowerCase() !== it.metal.trim().toLowerCase()
          ? it.purity.trim()
          : '';
      const meta = [it.metal, purityLabel].filter(Boolean).join(' • ');
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <strong>${escapeHtml(it.name)}</strong>
            ${meta ? `<div class="sub">${escapeHtml(meta)}</div>` : ''}
          </td>
          <td class="num">${it.weightGrams ? `${it.weightGrams} g` : '-'}</td>
        </tr>
      `;
    })
    .join('');

  const phones = getAllPhones(entry);
  const safeName = entry.customerName.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `${safeName}_Girvi_Slip.pdf`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(filename.replace(/\.pdf$/i, ''))}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: Helvetica, Arial, sans-serif; color: #182328; padding: 14px; background: #FFFFFF; margin: 0; }
          .header { border-bottom: 3px solid #477785; padding-bottom: 14px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; }
          .brand { color: #477785; font-size: 23px; font-weight: 800; margin: 0; }
          .tagline { color: #A6771A; font-size: 11px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; margin-top: 4px; }
          .shop-meta { font-size: 11px; color: #4D6169; text-align: right; line-height: 1.5; }
          .customer-box { background: #F4F7F8; border: 1px solid #D4DFE3; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; display: flex; justify-content: space-between; gap: 12px; }
          .customer-name { font-size: 17px; font-weight: 800; color: #182328; margin: 0 0 3px 0; }
          .customer-sub { font-size: 11.5px; color: #4D6169; margin: 2px 0; }
          .bill-meta { text-align: right; font-size: 11.5px; color: #182328; white-space: nowrap; line-height: 1.55; }
          h3 { color: #477785; font-size: 13.5px; margin: 16px 0 8px 0; border-left: 4px solid #D9A438; padding-left: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th { background: #477785; color: #FFFFFF; text-align: left; padding: 8px 7px; font-size: 10.5px; }
          td { border-bottom: 1px solid #E4ECEF; padding: 8px 7px; vertical-align: top; }
          tfoot td { background: #F4F7F8; font-weight: 800; border-top: 2px solid #D4DFE3; }
          .num { text-align: right; white-space: nowrap; }
          .sub { font-size: 10px; color: #4D6169; margin-top: 2px; }
          .red { color: #C62828; }
          .green { color: #1B7F4C; }
          .gold { color: #A6771A; }
          .badge { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 800; }
          .badge-paid { background: #EAF6EF; color: #1B7F4C; border: 1px solid #B8E0C9; }
          .badge-active { background: #FEF4E6; color: #C87619; border: 1px solid #F3D29D; }
          .final-box { margin-top: 18px; border: 1.5px solid #D9A438; border-radius: 10px; background: #F4F7F8; padding: 14px 16px; page-break-inside: avoid; }
          .final-row { display: flex; justify-content: space-between; font-size: 12.5px; padding: 4px 0; color: #182328; }
          .final-divider { border-top: 1.5px dashed #D9A438; margin: 8px 0; }
          .final-net-row { display: flex; justify-content: space-between; align-items: center; padding-top: 2px; gap: 10px; }
          .final-net-label { font-size: 15px; font-weight: 800; color: #477785; }
          .final-net-val { font-size: 21px; font-weight: 800; white-space: nowrap; }
          .status-pill { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; margin-left: 8px; vertical-align: middle; }
          .status-paid { background: #EAF6EF; color: #1B7F4C; border: 1px solid #B8E0C9; }
          .status-due { background: #FDECEC; color: #C62828; border: 1px solid #F5C2C2; }
          .acct-note { margin-top: 10px; font-size: 11px; color: #4D6169; border-top: 1px solid #D4DFE3; padding-top: 8px; display: flex; justify-content: space-between; gap: 12px; }
          .footer { margin-top: 22px; border-top: 1px dashed #D9A438; padding-top: 10px; font-size: 11px; color: #4D6169; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="brand">${escapeHtml(shopProfile.shopName)}</h1>
            <div class="tagline">Girvi Receipt / Pledge Slip</div>
          </div>
          <div class="shop-meta">
            ${shopProfile.shopPhone ? `<div>Ph: +91 ${escapeHtml(shopProfile.shopPhone)}</div>` : ''}
            ${shopProfile.shopAddress ? `<div>${escapeHtml(shopProfile.shopAddress)}</div>` : ''}
            <div>Printed: ${escapeHtml(formatDateDDMMMYYYY(Date.now()))}</div>
          </div>
        </div>

        <div class="customer-box">
          <div>
            <div class="customer-name">${escapeHtml(entry.customerName)}</div>
            <div class="customer-sub">
              ${escapeHtml(formatCustomerRelation(entry))} • Gaon: <strong>${escapeHtml(entry.village || '-')}</strong>${
                entry.paraMohalla ? ` • ${escapeHtml(entry.paraMohalla)}` : ''
              }
            </div>
            ${
              entry.landmark
                ? `<div class="customer-sub">Ghar ke paas: <strong>${escapeHtml(entry.landmark)}</strong></div>`
                : ''
            }
            ${
              phones.length > 0
                ? `<div class="customer-sub">Mob: ${phones.map((p) => `+91 ${escapeHtml(p)}`).join(', ')}</div>`
                : ''
            }
          </div>
          <div class="bill-meta">
            <div><strong>Girvi Date:</strong> ${escapeHtml(formatDateDDMMMYYYY(entry.girviDate))}</div>
            ${
              isReleased && entry.releaseDate
                ? `<div><strong>Release Date:</strong> ${escapeHtml(formatDateDDMMMYYYY(entry.releaseDate))}</div>`
                : entry.commitmentDate
                  ? `<div><strong>Vaada Date:</strong> ${escapeHtml(formatDateDDMMMYYYY(entry.commitmentDate))}</div>`
                  : ''
            }
            <div>
              <span class="badge ${isReleased ? 'badge-paid' : 'badge-active'}">
                ${isReleased ? 'RELEASED' : 'ACTIVE GIRVI'}
              </span>
            </div>
          </div>
        </div>

        <h3>Girvi Saman Vivaran (${girviItems.length} ${girviItems.length === 1 ? 'Item' : 'Items'})</h3>
        <table>
          <thead>
            <tr>
              <th style="width:32px;">#</th>
              <th>Item Details</th>
              <th class="num">Weight</th>
            </tr>
          </thead>
          <tbody>${itemRowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="2">Total (${girviItems.length} ${girviItems.length === 1 ? 'Item' : 'Items'})</td>
              <td class="num">${entry.weightGrams ? `${entry.weightGrams} g` : '-'}</td>
            </tr>
          </tfoot>
        </table>

        <h3>Byaj / Interest Vivaran (${calc.isCompounded ? 'Annual Compound after 12 Months' : 'Calendar Full Month • Simple'})</h3>
        <table>
          <thead>
            <tr>
              <th>Period</th>
              <th>Duration</th>
              <th class="num">Rate</th>
              <th class="num">Byaj</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>${escapeHtml(formatDateDDMMMYYYY(entry.girviDate))} → ${escapeHtml(formatDateDDMMMYYYY(asOfMs))}</strong>
                <div class="sub">${isReleased ? 'Released (Chhudaya)' : 'As of today'}</div>
              </td>
              <td>
                <strong>${escapeHtml(calc.durationLabel)}</strong>
                <div class="sub">${calc.daysElapsed} din → ${escapeHtml(calc.billingLabel)}</div>
              </td>
              <td class="num">${entry.interestRateMonthly}% / mo</td>
              <td class="num gold"><strong>+${formatINR(interestVal)}</strong></td>
            </tr>
          </tbody>
        </table>

        ${
          calc.isCompounded
            ? `<h3>Salana Compound Breakdown (Har 12 Mahine Baad)</h3>
               <table>
                 <thead>
                   <tr>
                     <th>Saal (Year)</th>
                     <th class="num">Months</th>
                     <th class="num">Mool Basis</th>
                     <th class="num">Byaj</th>
                     <th class="num">Closing Total</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${calc.yearlyBreakdown
                     .map(
                       (y) => `
                         <tr>
                           <td><strong>Year ${y.year}</strong>${y.isCompounded ? ' <span class="badge badge-active">Compound</span>' : ''}</td>
                           <td class="num">${y.monthsCharged}m</td>
                           <td class="num">${formatINR(y.startPrincipal)}</td>
                           <td class="num gold">+${formatINR(y.interestAmount)}</td>
                           <td class="num"><strong>${formatINR(y.endAmount)}</strong></td>
                         </tr>
                       `
                     )
                     .join('')}
                 </tbody>
               </table>`
            : ''
        }

        <div class="final-box">
          <div class="final-row"><span>Mool Rashi (Original Principal)</span><strong>${formatINR(entry.principalAmount)}</strong></div>
          <div class="final-row"><span>Byaj Dar (1 Saal baad Compound)</span><strong>${entry.interestRateMonthly}% prati mahina</strong></div>
          <div class="final-row"><span>${isReleased ? 'Byaj Jama' : 'Ab tak ka Byaj'} (${escapeHtml(calc.billingLabel)} • ${escapeHtml(calc.interestTypeLabel)})</span><strong class="gold">+${formatINR(interestVal)}</strong></div>
          ${
            Math.abs(settlementDiff) > 0.5
              ? `<div class="final-row"><span>${settlementDiff < 0 ? 'Chhoot / Adjustment' : 'Extra / Adjustment'}</span><strong class="${settlementDiff < 0 ? 'green' : ''}">${settlementDiff < 0 ? '-' : '+'}${formatINR(Math.abs(settlementDiff))}</strong></div>`
              : ''
          }
          <div class="final-divider"></div>
          <div class="final-net-row">
            <div>
              <span class="final-net-label">${isReleased ? 'Kul Jama Paid' : 'Kul Chhudwane ki Rashi'}</span>
              <span class="status-pill ${isReleased ? 'status-paid' : 'status-due'}">
                ${isReleased ? 'PAID IN FULL' : 'SHESH BAAKI'}
              </span>
            </div>
            <span class="final-net-val ${isReleased ? 'green' : 'red'}">${formatINR(totalVal)}</span>
          </div>
          ${
            isReleased && (entry.releaseMode || entry.releaseNotes)
              ? `<div class="acct-note">
                   <span>${entry.releaseMode ? `<strong>Mode:</strong> ${escapeHtml(entry.releaseMode)}` : ''}</span>
                   <span>${entry.releaseNotes ? `<strong>Note:</strong> ${escapeHtml(entry.releaseNotes)}` : ''}</span>
                 </div>`
              : ''
          }
        </div>

        ${entry.notes ? `<div style="margin-top:12px;font-size:11.5px;color:#4D6169;"><strong>Note:</strong> ${escapeHtml(entry.notes)}</div>` : ''}

        <div class="footer">
          ${escapeHtml(shopProfile.shopName)} • Dhanyawad! Phir Padharein.
        </div>
      </body>
    </html>
  `;

  await exportHtmlAsPdf(html, filename);
}

export async function generateAndShareGirviPortfolioPdf(
  portfolio: GirviCustomerPortfolio,
  shopProfile: ShopProfile,
  asOfDateMs = Date.now()
): Promise<void> {
  const activeRows = portfolio.activeEntries.map((entry, idx) => {
    const calc = calculateGirviInterest(
      entry.principalAmount,
      entry.interestRateMonthly,
      entry.girviDate,
      asOfDateMs
    );
    const items = getGirviLineItems(entry);
    const itemsHtml = items
      .map((it) => {
        const purityLabel =
          it.purity && it.purity.trim().toLowerCase() !== it.metal.trim().toLowerCase()
            ? it.purity.trim()
            : '';
        const tags = [it.metal, purityLabel, it.weightGrams ? `${it.weightGrams}g` : '']
          .filter(Boolean)
          .join(' ');
        return `${escapeHtml(it.name)}${tags ? ` (${escapeHtml(tags)})` : ''}`;
      })
      .join(', ');
    const breakdownHtml = calc.isCompounded
      ? `<div class="sub" style="color:#A6771A;">${calc.yearlyBreakdown
          .map(
            (y) =>
              `Yr ${y.year} (${y.monthsCharged}m): ${formatINR(y.startPrincipal)} + ${formatINR(y.interestAmount)} = ${formatINR(y.endAmount)}`
          )
          .join(' • ')}</div>`
      : '';
    return {
      html: `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <strong>${itemsHtml}</strong>
            <div class="sub">Date: ${escapeHtml(formatDateDDMMMYYYY(entry.girviDate))} • Rate: ${entry.interestRateMonthly}%/mo</div>
            ${breakdownHtml}
          </td>
          <td>
            <strong>${escapeHtml(calc.durationLabel)}</strong>
            <div class="sub">${escapeHtml(calc.billingLabel)} • ${escapeHtml(calc.interestTypeLabel)}</div>
          </td>
          <td class="num">${formatINR(entry.principalAmount)}</td>
          <td class="num gold">+${formatINR(calc.interestAmount)}</td>
          <td class="num red"><strong>${formatINR(calc.totalPayable)}</strong></td>
        </tr>
      `,
      principal: entry.principalAmount,
      interest: calc.interestAmount,
      total: calc.totalPayable,
    };
  });

  const activePrincipal = activeRows.reduce((s, r) => s + r.principal, 0);
  const activeInterest = activeRows.reduce((s, r) => s + r.interest, 0);
  const activeTotal = activeRows.reduce((s, r) => s + r.total, 0);

  const releasedRowsHtml = portfolio.releasedEntries
    .map((entry, idx) => {
      const calc = calculateGirviInterest(
        entry.principalAmount,
        entry.interestRateMonthly,
        entry.girviDate,
        entry.releaseDate || asOfDateMs
      );
      const interestVal = entry.releaseInterestAmount ?? calc.interestAmount;
      const totalVal = entry.releaseTotalPaid ?? calc.totalPayable;
      const itemsText = getGirviLineItems(entry)
        .map((it) => escapeHtml(it.name))
        .join(', ');
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <strong>${itemsText}</strong>
            <div class="sub">${escapeHtml(formatDateDDMMMYYYY(entry.girviDate))} → ${
              entry.releaseDate ? escapeHtml(formatDateDDMMMYYYY(entry.releaseDate)) : '-'
            }${entry.releaseMode ? ` • ${escapeHtml(entry.releaseMode)}` : ''}</div>
          </td>
          <td class="num">${formatINR(entry.principalAmount)}</td>
          <td class="num gold">+${formatINR(interestVal)}</td>
          <td class="num green"><strong>${formatINR(totalVal)}</strong></td>
        </tr>
      `;
    })
    .join('');

  const phones = getAllPhones({
    phone: portfolio.phone,
    alternatePhones: portfolio.alternatePhones,
  });
  const safeName = portfolio.customerName.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `${safeName}_Combined_Girvi_Slip.pdf`;
  const hasActiveDue = activeTotal > 0;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(filename.replace(/\.pdf$/i, ''))}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: Helvetica, Arial, sans-serif; color: #182328; padding: 14px; background: #FFFFFF; margin: 0; }
          .header { border-bottom: 3px solid #477785; padding-bottom: 14px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; }
          .brand { color: #477785; font-size: 23px; font-weight: 800; margin: 0; }
          .tagline { color: #A6771A; font-size: 11px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; margin-top: 4px; }
          .shop-meta { font-size: 11px; color: #4D6169; text-align: right; line-height: 1.5; }
          .customer-box { background: #F4F7F8; border: 1px solid #D4DFE3; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; display: flex; justify-content: space-between; gap: 12px; }
          .customer-name { font-size: 17px; font-weight: 800; color: #182328; margin: 0 0 3px 0; }
          .customer-sub { font-size: 11.5px; color: #4D6169; margin: 2px 0; }
          .bill-meta { text-align: right; font-size: 11.5px; color: #182328; white-space: nowrap; line-height: 1.55; }
          .kpi-grid { display: flex; gap: 12px; margin-bottom: 16px; }
          .kpi { flex: 1; border: 1px solid #D4DFE3; border-radius: 8px; padding: 10px 12px; background: #FFFFFF; }
          .kpi-label { font-size: 10px; text-transform: uppercase; color: #4D6169; font-weight: 700; }
          .kpi-val { font-size: 17px; font-weight: 800; margin-top: 4px; }
          h3 { color: #477785; font-size: 13.5px; margin: 16px 0 8px 0; border-left: 4px solid #D9A438; padding-left: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
          th { background: #477785; color: #FFFFFF; text-align: left; padding: 8px 6px; font-size: 10.5px; }
          td { border-bottom: 1px solid #E4ECEF; padding: 8px 6px; vertical-align: top; }
          tfoot td { background: #F4F7F8; font-weight: 800; border-top: 2px solid #D4DFE3; }
          .num { text-align: right; white-space: nowrap; }
          .sub { font-size: 10px; color: #4D6169; margin-top: 2px; }
          .empty { text-align: center; color: #7B8D94; padding: 12px; }
          .red { color: #C62828; }
          .green { color: #1B7F4C; }
          .gold { color: #A6771A; }
          .final-box { margin-top: 18px; border: 1.5px solid #D9A438; border-radius: 10px; background: #F4F7F8; padding: 14px 16px; page-break-inside: avoid; }
          .final-row { display: flex; justify-content: space-between; font-size: 12.5px; padding: 4px 0; color: #182328; }
          .final-divider { border-top: 1.5px dashed #D9A438; margin: 8px 0; }
          .final-net-row { display: flex; justify-content: space-between; align-items: center; padding-top: 2px; gap: 10px; }
          .final-net-label { font-size: 15px; font-weight: 800; color: #477785; }
          .final-net-val { font-size: 21px; font-weight: 800; white-space: nowrap; }
          .status-pill { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; margin-left: 8px; vertical-align: middle; }
          .status-paid { background: #EAF6EF; color: #1B7F4C; border: 1px solid #B8E0C9; }
          .status-due { background: #FDECEC; color: #C62828; border: 1px solid #F5C2C2; }
          .footer { margin-top: 22px; border-top: 1px dashed #D9A438; padding-top: 10px; font-size: 11px; color: #4D6169; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="brand">${escapeHtml(shopProfile.shopName)}</h1>
            <div class="tagline">Combined Girvi Receipt • Portfolio Summary</div>
          </div>
          <div class="shop-meta">
            ${shopProfile.shopPhone ? `<div>Ph: +91 ${escapeHtml(shopProfile.shopPhone)}</div>` : ''}
            ${shopProfile.shopAddress ? `<div>${escapeHtml(shopProfile.shopAddress)}</div>` : ''}
            <div>Printed: ${escapeHtml(formatDateDDMMMYYYY(asOfDateMs))}</div>
          </div>
        </div>

        <div class="customer-box">
          <div>
            <div class="customer-name">${escapeHtml(portfolio.customerName)}</div>
            <div class="customer-sub">
              ${escapeHtml(formatCustomerRelation(portfolio))} • Gaon: <strong>${escapeHtml(portfolio.village || '-')}</strong>${
                portfolio.paraMohalla ? ` • ${escapeHtml(portfolio.paraMohalla)}` : ''
              }
            </div>
            ${
              portfolio.landmark
                ? `<div class="customer-sub">Ghar ke paas: <strong>${escapeHtml(portfolio.landmark)}</strong></div>`
                : ''
            }
            ${
              phones.length > 0
                ? `<div class="customer-sub">Mob: ${phones.map((p) => `+91 ${escapeHtml(p)}`).join(', ')}</div>`
                : ''
            }
          </div>
          <div class="bill-meta">
            <div><strong>Active Girvi:</strong> ${portfolio.activeEntries.length}</div>
            <div><strong>Released:</strong> ${portfolio.releasedEntries.length}</div>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi">
            <div class="kpi-label">Kul Active Mool</div>
            <div class="kpi-val">${formatINR(activePrincipal)}</div>
          </div>
          <div class="kpi">
            <div class="kpi-label">Kul Live Byaj</div>
            <div class="kpi-val gold">+${formatINR(activeInterest)}</div>
          </div>
          <div class="kpi" style="background:${hasActiveDue ? '#FDECEC' : '#EAF6EF'}; border-color:${hasActiveDue ? '#F5C2C2' : '#B8E0C9'};">
            <div class="kpi-label">Kul Chhudwana (Active)</div>
            <div class="kpi-val ${hasActiveDue ? 'red' : 'green'}">${formatINR(activeTotal)}</div>
          </div>
        </div>

        <h3>Active Girvi Entries (${activeRows.length})</h3>
        <table>
          <thead>
            <tr>
              <th style="width:28px;">#</th>
              <th>Saman &amp; Girvi Date</th>
              <th>Duration / Rule</th>
              <th class="num">Mool</th>
              <th class="num">Byaj</th>
              <th class="num">Total</th>
            </tr>
          </thead>
          <tbody>
            ${
              activeRows.length > 0
                ? activeRows.map((r) => r.html).join('')
                : `<tr><td colspan="6" class="empty">Koi active girvi nahi hai.</td></tr>`
            }
          </tbody>
          ${
            activeRows.length > 0
              ? `<tfoot>
                   <tr>
                     <td colspan="3">Total (${activeRows.length} Active)</td>
                     <td class="num">${formatINR(activePrincipal)}</td>
                     <td class="num gold">+${formatINR(activeInterest)}</td>
                     <td class="num red">${formatINR(activeTotal)}</td>
                   </tr>
                 </tfoot>`
              : ''
          }
        </table>

        ${
          portfolio.releasedEntries.length > 0
            ? `<h3>Released Girvi History (${portfolio.releasedEntries.length})</h3>
               <table>
                 <thead>
                   <tr>
                     <th style="width:28px;">#</th>
                     <th>Saman &amp; Dates</th>
                     <th class="num">Mool</th>
                     <th class="num">Byaj Paid</th>
                     <th class="num">Total Paid</th>
                   </tr>
                 </thead>
                 <tbody>${releasedRowsHtml}</tbody>
                 <tfoot>
                   <tr>
                     <td colspan="4">Total Released Paid (${portfolio.releasedEntries.length})</td>
                     <td class="num green">${formatINR(portfolio.totalReleasedPaid)}</td>
                   </tr>
                 </tfoot>
               </table>`
            : ''
        }

        <div class="final-box">
          <div class="final-row"><span>Total Active Mool (Principal)</span><strong>${formatINR(activePrincipal)}</strong></div>
          <div class="final-row"><span>Total Live Byaj (Calendar • 1 Saal baad Compound)</span><strong class="gold">+${formatINR(activeInterest)}</strong></div>
          <div class="final-divider"></div>
          <div class="final-net-row">
            <div>
              <span class="final-net-label">Kul Chhudwane ki Rashi</span>
              <span class="status-pill ${hasActiveDue ? 'status-due' : 'status-paid'}">
                ${hasActiveDue ? 'SHESH BAAKI' : 'ALL RELEASED'}
              </span>
            </div>
            <span class="final-net-val ${hasActiveDue ? 'red' : 'green'}">${formatINR(activeTotal)}</span>
          </div>
        </div>

        <div class="footer">
          ${escapeHtml(shopProfile.shopName)} • Dhanyawad! Phir Padharein.
        </div>
      </body>
    </html>
  `;

  await exportHtmlAsPdf(html, filename);
}
