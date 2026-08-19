const CSS_PIXELS_PER_MM = 96 / 25.4;
const RECEIPT_PAGE_WIDTH_MM = 58;
const RECEIPT_SIDE_MARGIN_MM = 5;
const MIN_RECEIPT_HEIGHT_MM = 40;
const ROUNDING_FEED_MM = 1;

/**
 * Give Chromium a finite roll-paper page just before it builds print preview.
 *
 * Some Windows thermal-printer drivers expose their roll as one very tall
 * page. With `size: auto`, that makes the printer feed the blank part of that
 * page before or after the receipt. During `beforeprint`, print media styles
 * are active, so the measured sheet has its real 48mm width and print font.
 */
export function installReceiptPageSizing(sheetSelector: string): () => void {
  let pageStyle: HTMLStyleElement | null = null;

  const removePageStyle = () => {
    pageStyle?.remove();
    pageStyle = null;
  };

  const sizePageToReceipt = () => {
    const sheet = document.querySelector<HTMLElement>(sheetSelector);
    if (!sheet) return;

    removePageStyle();
    const measuredHeightPx = Math.max(sheet.getBoundingClientRect().height, sheet.scrollHeight);
    const measuredHeightMm = measuredHeightPx / CSS_PIXELS_PER_MM;
    const pageHeightMm = Math.max(
      MIN_RECEIPT_HEIGHT_MM,
      Math.ceil((measuredHeightMm + ROUNDING_FEED_MM) * 10) / 10,
    );

    pageStyle = document.createElement('style');
    pageStyle.dataset.receiptPageSize = 'true';
    pageStyle.textContent = `@page { size: ${RECEIPT_PAGE_WIDTH_MM}mm ${pageHeightMm}mm; margin: 0mm ${RECEIPT_SIDE_MARGIN_MM}mm; }`;
    document.head.appendChild(pageStyle);
  };

  window.addEventListener('beforeprint', sizePageToReceipt);
  window.addEventListener('afterprint', removePageStyle);

  return () => {
    window.removeEventListener('beforeprint', sizePageToReceipt);
    window.removeEventListener('afterprint', removePageStyle);
    removePageStyle();
  };
}
