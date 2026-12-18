import type { EvaluatedTransaction } from '../shared/contract.js';

export const CSV_COLUMNS = [
  'id',
  'localDate',
  'merchant',
  'category',
  'country',
  'employeeId',
  'employeeName',
  'team',
  'currency',
  'amountMinor',
  'fxMonth',
  'fxRateMicros',
  'usdCents',
  'usdFormatted',
  'hasReceipt',
  'currentStatus',
  'currentReasons',
  'proposedStatus',
  'proposedReasons',
  'changed',
] as const;

function formatUsdDecimalFromCents(cents: number): string {
  const whole = Math.floor(cents / 100);
  const remainder = String(cents % 100).padStart(2, '0');
  return `${whole}.${remainder}`;
}

function escapeCsvCell(value: string | number | boolean): string {
  const text = String(value);
  if (text.includes(',') || text.includes('"') || text.includes('\n') || text.includes('\r')) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function formatTransactionsCsv(rows: readonly EvaluatedTransaction[]): string {
  const lines: string[] = [CSV_COLUMNS.join(',')];
  for (const row of rows) {
    const cells = [
      row.id,
      row.localDate,
      row.merchant,
      row.category,
      row.country,
      row.employeeId,
      row.employeeName,
      row.team,
      row.currency,
      row.amountMinor,
      row.fxMonth,
      row.fxRateMicros,
      row.usdCents,
      formatUsdDecimalFromCents(row.usdCents),
      row.hasReceipt,
      row.current.status,
      row.current.reasons.join(';'),
      row.proposed.status,
      row.proposed.reasons.join(';'),
      row.changed,
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}
