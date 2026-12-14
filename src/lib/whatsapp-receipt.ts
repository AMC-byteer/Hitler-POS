import type { Line, Sale, Settings } from '../data';

export type ReceiptSummary = {
  mrp: number;
  discount: number;
  afterDiscount: number;
  tax: number;
  payable: number;
};

function formatInr(n: number): string {
  const val = Math.round(Number(n) || 0);
  return `${val < 0 ? '-' : ''}₹${Math.abs(val).toLocaleString('en-IN')}`;
}

function lineAfterDiscount(l: Line): number {
  const mrp = Math.max(l.product.mrp || l.product.price, l.product.price) * l.qty;
  const base = Math.min(l.product.price, Math.max(l.product.mrp || l.product.price, l.product.price)) * l.qty;
  const maxDisc = Math.max(0, base);
  const disc = Math.min(maxDisc, Math.max(0, (l.discount || 0) * l.qty));
  return Math.max(0, mrp - (mrp - base + disc));
}

/**
 * Formats a customer mobile number into international WhatsApp digits (defaults 10-digit Indian numbers to +91).
 */
export function formatWhatsAppPhone(rawPhone: string): string {
  const digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

/**
 * Resolves the customer's mobile number from a sale or matching customer record.
 */
export function resolveSalePhone(
  sale: { customer: string; customerPhone?: string },
  customers: { name: string; phone?: string }[],
): string {
  const direct = String(sale.customerPhone ?? '').trim();
  if (formatWhatsAppPhone(direct)) return direct;

  const custDigits = String(sale.customer ?? '').replace(/\D/g, '');
  const matched = customers.find(
    (c) =>
      c.name === sale.customer ||
      (custDigits.length >= 10 &&
        String(c.phone ?? '').replace(/\D/g, '') === custDigits),
  );
  if (matched?.phone && formatWhatsAppPhone(matched.phone)) {
    return matched.phone.trim();
  }
  if (custDigits.length >= 10) {
    return String(sale.customer).trim();
  }
  return '';
}

/**
 * Builds a clear itemized receipt summary ready for WhatsApp sharing.
 */
export function buildWhatsAppReceiptText(
  sale: Sale,
  settings: Settings,
  summary?: ReceiptSummary,
): string {
  const mrp = summary?.mrp ?? (sale.mrpTotal ?? sale.subtotal);
  const discount = summary?.discount ?? sale.discount;
  const afterDiscount = summary?.afterDiscount ?? (sale.afterDiscount ?? sale.subtotal);
  const tax = summary?.tax ?? sale.tax;
  const payable = summary?.payable ?? sale.total;

  const when = new Date(sale.date).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const itemLines = sale.items.map((l) => {
    const meta = [l.product.size, l.product.color].filter(Boolean).join(' · ');
    return `• ${l.product.name}${meta ? ` (${meta})` : ''} × ${l.qty} = ${formatInr(lineAfterDiscount(l))}`;
  });

  const lines = [
    `*${settings.name}*`,
    settings.phone ? `Phone: ${settings.phone}` : '',
    `Invoice: *${sale.id}*`,
    `Date: ${when}`,
    `Customer: ${sale.customer}`,
    '--------------------',
    ...itemLines,
    '--------------------',
    `1. Total MRP: ${formatInr(mrp)}`,
    `2. Total Discount: -${formatInr(discount)}`,
    `3. After Discount: ${formatInr(afterDiscount)}`,
    tax > 0 ? `CGST + SGST: ₹${tax.toFixed(2)}` : '',
    `*Grand Total: ${formatInr(payable)}*`,
    `Payment: ${sale.payment}`,
    settings.policy ? `\n${settings.policy}` : '',
    'Thank you for shopping with us!',
  ];
  return lines.filter(Boolean).join('\n');
}

/**
 * Builds the direct https://wa.me/<digits>?text=... URL for sending a bill to the given mobile number.
 */
export function buildWhatsAppSendUrl(phone: string, text: string): string | null {
  const waDigits = formatWhatsAppPhone(phone);
  if (!waDigits) return null;
  return `https://wa.me/${waDigits}?text=${encodeURIComponent(text)}`;
}
