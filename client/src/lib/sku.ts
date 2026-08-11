const NOISE = new Set(['the', 'and', 'for', 'with', 'of', 'a', 'an', 'in', 'pack', 'set']);

/**
 * Derive a readable SKU from what the user already typed, so adding a product
 * stays a one-field job. "Peak Milk Powder 400g" -> "PEA-MIL-POW-4193".
 * The trailing digits keep it unique; the server rejects a genuine collision.
 */
export function generateSku(name: string, category?: string): string {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !NOISE.has(w.toLowerCase()));

  let stem: string;
  if (words.length === 0) {
    stem = category ? category.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) : 'ITM';
  } else if (words.length === 1) {
    stem = words[0].slice(0, 5);
  } else {
    stem = words
      .slice(0, 3)
      .map((w) => w.slice(0, 3))
      .join('-');
  }

  if (!stem) stem = 'ITM';
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `${stem}-${suffix}`;
}
