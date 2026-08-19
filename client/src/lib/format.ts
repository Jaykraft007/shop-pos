const nairaFull = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const nairaCompact = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function toNumber(value: string | number | null | undefined): number {
  const n = typeof value === 'string' ? Number(value) : (value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Money with kobo — use wherever an exact amount is owed or recorded. */
export function money(value: string | number | null | undefined): string {
  return nairaFull.format(toNumber(value));
}

/** Money without kobo — for headline figures where precision is noise. */
export function moneyShort(value: string | number | null | undefined): string {
  return nairaCompact.format(toNumber(value));
}

/* Quantities are whole numbers for anything counted in pieces, and fractions
   for anything cut off a roll. Shopkeepers read and say "one and a half", not
   "1.5", so that is what gets printed. */
const FRACTION_GLYPHS: [number, string][] = [
  [0.25, '¼'],
  [0.5, '½'],
  [0.75, '¾'],
];

/** 28 -> "28", 1.5 -> "1½", 0.25 -> "¼". Anything finer falls back to digits. */
export function qty(value: string | number | null | undefined): string {
  const n = toNumber(value);
  const sign = n < 0 ? '-' : '';
  const size = Math.abs(n);
  const whole = Math.floor(size);
  const fraction = size - whole;

  if (fraction < 1e-9) return `${sign}${whole}`;

  const glyph = FRACTION_GLYPHS.find(([f]) => Math.abs(fraction - f) < 1e-9)?.[1];
  if (!glyph) return `${sign}${Number(size.toFixed(3))}`;

  return whole === 0 ? `${sign}${glyph}` : `${sign}${whole}${glyph}`;
}

/** "1½ yards". The unit is whatever the shop typed — pcs, yard, trouser. */
export function qtyUnit(value: string | number | null | undefined, unit?: string | null): string {
  return unit ? `${qty(value)} ${unit}` : qty(value);
}

/**
 * How a sold line is labelled on a receipt or a past sale: "3×" for anything
 * counted in pieces, "1½ yards ·" for anything cut.
 *
 * Whole numbers deliberately keep the plain "3×" they have always had, so no
 * past sale in an ordinary shop reads any differently than it did before.
 */
export function lineQuantityLabel(value: number, unit?: string | null): string {
  if (Number.isInteger(value)) return `${value}×`;
  return `${qtyUnit(value, unit)} ·`;
}

export function dateTime(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  return d.toLocaleString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function timeOnly(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  return d.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' });
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
