import { formatPkrFromPaisa, type FeePaymentDto } from '@edumanage/shared';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildFeeReceiptHtml(params: {
  schoolName: string;
  payment: FeePaymentDto;
}): string {
  const { schoolName, payment } = params;

  const rows = payment.allocations
    .map(
      (a) => `
      <tr>
        <td>${escapeHtml(a.invoiceNumber)}</td>
        <td>${escapeHtml(a.studentName)}</td>
        <td class="num">${escapeHtml(formatPkrFromPaisa(a.amountPaisa))}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Fee Receipt — ${escapeHtml(payment.receiptNumber ?? payment.id)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111827; font-size: 12px; margin: 0; }
    .header { text-align: center; border-bottom: 2px solid #0f766e; padding-bottom: 12px; margin-bottom: 16px; }
    .header h1 { margin: 0; font-size: 22px; color: #0f766e; }
    .header p { margin: 4px 0 0; color: #4b5563; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
    th { background: #f0fdfa; color: #0f766e; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .total { font-size: 16px; font-weight: 700; text-align: right; color: #0f766e; }
    .stamp { display: inline-block; margin-top: 12px; padding: 4px 10px; border: 2px solid #15803d; color: #15803d; font-weight: 700; border-radius: 4px; }
    .rev { border-color: #b91c1c; color: #b91c1c; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(schoolName)}</h1>
    <p>Official Fee Payment Receipt</p>
  </div>

  <div class="meta">
    <div><strong>Receipt No:</strong> ${escapeHtml(payment.receiptNumber ?? 'PENDING')}</div>
    <div><strong>Date Paid:</strong> ${payment.paidAt ? escapeHtml(payment.paidAt.slice(0, 10)) : '—'}</div>
    <div><strong>Method:</strong> ${escapeHtml(payment.method)} (${escapeHtml(payment.gatewayProvider)})</div>
    <div><strong>Reference:</strong> ${escapeHtml(payment.referenceNo ?? payment.gatewaySessionId ?? '—')}</div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Invoice No</th>
        <th>Student</th>
        <th class="num">Amount Paid</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>

  <div class="total">Total Received: ${escapeHtml(formatPkrFromPaisa(payment.amountPaisa))}</div>
  <div class="stamp ${payment.status === 'REVERSED' ? 'rev' : ''}">
    ${payment.status === 'REVERSED' ? 'REVERSED' : 'PAID IN FULL'}
  </div>
</body>
</html>`;
}
