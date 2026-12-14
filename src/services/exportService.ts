import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import {
  Customer,
  JamaPayment,
  SaleTransaction,
  ShopProfile,
  VillageSummary,
} from '@/types/khata';
import { formatDateDDMMMYYYY, formatINR } from '@/utils/format';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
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
    'Father Name (S/O)',
    'Village (Gaon)',
    'Phone',
    'Total Billed (INR)',
    'Total Paid (INR)',
    'Balance Due (INR)',
    'Metals Purchased',
    'Has Old Exchange',
    'Last Activity Date',
  ];

  const rows = customers.map((c) => [
    c.id,
    c.name,
    c.fatherName,
    c.village,
    c.phone,
    c.totalBilled,
    c.totalPaid,
    c.balanceDue,
    c.metalsPurchased.join(' | '),
    c.hasOldExchange ? 'Yes' : 'No',
    formatDateDDMMMYYYY(c.lastTransactionDate),
  ]);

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
    'Phone',
    'Item / Payment Mode',
    'Weight (g)',
    'Purity',
    'Gross Amount (INR)',
    'Old Exchange (INR)',
    'Net Bill (INR)',
    'Paid / Jama (INR)',
    'Notes / Exchange Details',
  ];

  interface LedgerCsvRow {
    dateMs: number;
    row: (string | number | null)[];
  }

  const combined: LedgerCsvRow[] = [];

  for (const tx of transactions) {
    const c = customerMap.get(tx.customerId);
    combined.push({
      dateMs: tx.date,
      row: [
        'SALE (Saman)',
        formatDateDDMMMYYYY(tx.date),
        c?.name || '',
        c?.fatherName || '',
        c?.village || '',
        c?.phone || '',
        tx.itemName,
        tx.weightGrams,
        tx.metalPurity || '',
        tx.totalAmount,
        tx.oldExchangeAmount,
        tx.netPayable,
        tx.initialPaid,
        [tx.oldExchangeDetails, tx.notes].filter(Boolean).join(' | '),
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
        c?.phone || '',
        pay.mode,
        '',
        '',
        '',
        '',
        '',
        pay.amount,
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
  const txMap = new Map(transactions.map((t) => [t.id, t]));

  // Build complete Jama history: all installments + initial payments made at purchase
  interface PdfJamaEntry {
    date: number;
    createdAt: number;
    typeLabel: string;
    detail: string;
    amount: number;
  }

  const allJamaEntries: PdfJamaEntry[] = [
    ...payments.map((p) => {
      const linkedSale = p.linkedTxId ? txMap.get(p.linkedTxId) : undefined;
      const detailParts: string[] = [];
      if (linkedSale) detailParts.push(`Bill: ${linkedSale.itemName}`);
      if (p.notes) detailParts.push(p.notes);
      return {
        date: p.date,
        createdAt: p.createdAt,
        typeLabel: p.mode,
        detail: detailParts.join(' • ') || 'Installment Jama',
        amount: p.amount,
      };
    }),
    ...transactions
      .filter((s) => s.initialPaid > 0)
      .map((s) => ({
        date: s.date,
        createdAt: s.createdAt,
        typeLabel: 'Initial Jama',
        detail: `At purchase of ${s.itemName}`,
        amount: s.initialPaid,
      })),
  ].sort((a, b) => b.date - a.date || b.createdAt - a.createdAt);

  const salesRowsHtml = sortedSales.length
    ? sortedSales
        .map((s) => {
          const metaParts: string[] = [];
          if (s.metalPurity) metaParts.push(escapeHtml(s.metalPurity));
          if (s.weightGrams) metaParts.push(`${s.weightGrams}g`);
          if (s.oldExchangeAmount > 0) {
            metaParts.push(
              `Old Exch: -${formatINR(s.oldExchangeAmount)}${
                s.oldExchangeDetails ? ` (${escapeHtml(s.oldExchangeDetails)})` : ''
              }`
            );
          }
          return `
            <tr>
              <td>${escapeHtml(formatDateDDMMMYYYY(s.date))}</td>
              <td>
                <strong>${escapeHtml(s.itemName)}</strong>
                ${metaParts.length ? `<div class="sub">${metaParts.join(' • ')}</div>` : ''}
                ${s.notes ? `<div class="sub">${escapeHtml(s.notes)}</div>` : ''}
              </td>
              <td class="num">${formatINR(s.netPayable)}</td>
              <td class="num green">${formatINR(s.initialPaid)}</td>
              <td class="num red">${formatINR(s.balanceAtPurchase)}</td>
            </tr>
          `;
        })
        .join('')
    : `<tr><td colspan="5" class="empty">Koi saman entry nahi hai.</td></tr>`;

  const paymentRowsHtml = allJamaEntries.length
    ? allJamaEntries
        .map(
          (entry) => `
            <tr>
              <td>${escapeHtml(formatDateDDMMMYYYY(entry.date))}</td>
              <td><span class="badge">${escapeHtml(entry.typeLabel)}</span></td>
              <td>${escapeHtml(entry.detail)}</td>
              <td class="num green"><strong>${formatINR(entry.amount)}</strong></td>
            </tr>
          `
        )
        .join('')
    : `<tr><td colspan="4" class="empty">Koi jama entry nahi hai.</td></tr>`;

  const safeName = customer.name.replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `${safeName}_Khata_Slip.pdf`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(filename.replace(/\.pdf$/i, ''))}</title>
        <style>
          @page { size: A4; margin: 14mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: Helvetica, Arial, sans-serif; color: #1E1815; padding: 12px; background: #FFFFFF; margin: 0; }
          .header { border-bottom: 3px solid #6B1D2A; padding-bottom: 14px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; }
          .brand { color: #6B1D2A; font-size: 22px; font-weight: 800; margin: 0; }
          .tagline { color: #9D7814; font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; margin-top: 4px; }
          .shop-meta { font-size: 11px; color: #665A52; text-align: right; }
          .customer-box { background: #FAF8F5; border: 1px solid #E7DEC8; border-radius: 8px; padding: 14px; margin-bottom: 16px; }
          .customer-name { font-size: 18px; font-weight: 700; color: #1E1815; margin: 0 0 4px 0; }
          .customer-sub { font-size: 12px; color: #665A52; margin: 0; }
          .kpi-grid { display: flex; gap: 12px; margin-bottom: 20px; }
          .kpi { flex: 1; border: 1px solid #E7DEC8; border-radius: 8px; padding: 10px 12px; background: #FFFFFF; }
          .kpi-label { font-size: 10px; text-transform: uppercase; color: #665A52; font-weight: 700; }
          .kpi-val { font-size: 17px; font-weight: 800; margin-top: 4px; }
          .red { color: #C62828; }
          .green { color: #1B7F4C; }
          h3 { color: #6B1D2A; font-size: 14px; margin: 18px 0 8px 0; border-left: 4px solid #C59B27; padding-left: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th { background: #6B1D2A; color: #FFFFFF; text-align: left; padding: 8px; font-size: 11px; }
          td { border-bottom: 1px solid #EFE9DC; padding: 8px; vertical-align: top; }
          tfoot td { background: #FAF8F5; font-weight: 800; border-top: 2px solid #E7DEC8; }
          .badge { display: inline-block; background: #EAF6EF; color: #1B7F4C; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; }
          .num { text-align: right; white-space: nowrap; }
          .sub { font-size: 10px; color: #665A52; margin-top: 2px; }
          .empty { text-align: center; color: #988C83; padding: 14px; }
          .footer { margin-top: 24px; border-top: 1px dashed #C59B27; padding-top: 10px; font-size: 11px; color: #665A52; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="brand">${escapeHtml(shopProfile.shopName)}</h1>
            <div class="tagline">Khata Bahi • Customer Udhaar Statement</div>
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
            S/O ${escapeHtml(customer.fatherName || '-')} • Gaon: <strong>${escapeHtml(customer.village || '-')}</strong>
            ${customer.phone ? ` • Mob: +91 ${escapeHtml(customer.phone)}` : ''}
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi">
            <div class="kpi-label">Kul Bill (Total)</div>
            <div class="kpi-val">${formatINR(customer.totalBilled)}</div>
          </div>
          <div class="kpi">
            <div class="kpi-label">Kul Jama (Paid)</div>
            <div class="kpi-val green">${formatINR(customer.totalPaid)}</div>
          </div>
          <div class="kpi" style="background:#FDECEC; border-color:#F5C2C2;">
            <div class="kpi-label">Shesh Baaki (Due)</div>
            <div class="kpi-val red">${formatINR(customer.balanceDue)}</div>
          </div>
        </div>

        <h3>Saman / Kharidari Vivaran (Bills)</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Item Details</th>
              <th class="num">Net Bill</th>
              <th class="num">Initial Paid</th>
              <th class="num">Purchase Baaki</th>
            </tr>
          </thead>
          <tbody>${salesRowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="2">Total (${sortedSales.length} Bills)</td>
              <td class="num">${formatINR(customer.totalBilled)}</td>
              <td class="num green">${formatINR(sortedSales.reduce((s, t) => s + t.initialPaid, 0))}</td>
              <td class="num"></td>
            </tr>
          </tfoot>
        </table>

        <h3>Jama History (All Payments Received)</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Mode</th>
              <th>Details / Notes</th>
              <th class="num">Amount Jama</th>
            </tr>
          </thead>
          <tbody>${paymentRowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="3">Kul Jama (Total Paid)</td>
              <td class="num green">${formatINR(customer.totalPaid)}</td>
            </tr>
          </tfoot>
        </table>

        <div class="footer">
          ${escapeHtml(shopProfile.shopName)} • Generated via Khata Bahi App • Dhanyawad!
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
          <strong>${escapeHtml(c.name)}</strong>
          <div class="sub">S/O ${escapeHtml(c.fatherName || '-')}</div>
        </td>
        <td>${escapeHtml(c.village || '-')}</td>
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
          body { font-family: Helvetica, Arial, sans-serif; color: #1E1815; padding: 12px; margin: 0; background: #FFFFFF; }
          .header { border-bottom: 3px solid #6B1D2A; padding-bottom: 12px; margin-bottom: 16px; }
          .brand { color: #6B1D2A; font-size: 22px; font-weight: 800; margin: 0; }
          .subhead { color: #665A52; font-size: 12px; margin-top: 4px; }
          .kpi-grid { display: flex; gap: 12px; margin-bottom: 18px; }
          .kpi { flex: 1; background: #FAF8F5; border: 1px solid #E7DEC8; border-radius: 8px; padding: 10px 12px; }
          .kpi-label { font-size: 10px; text-transform: uppercase; color: #665A52; font-weight: 700; }
          .kpi-val { font-size: 18px; font-weight: 800; margin-top: 4px; }
          .red { color: #C62828; }
          .green { color: #1B7F4C; }
          h3 { color: #6B1D2A; font-size: 14px; margin: 18px 0 8px 0; border-left: 4px solid #C59B27; padding-left: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th { background: #6B1D2A; color: #FFFFFF; text-align: left; padding: 7px 8px; }
          td { border-bottom: 1px solid #EFE9DC; padding: 7px 8px; vertical-align: top; }
          .num { text-align: right; white-space: nowrap; }
          .sub { font-size: 10px; color: #665A52; }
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
