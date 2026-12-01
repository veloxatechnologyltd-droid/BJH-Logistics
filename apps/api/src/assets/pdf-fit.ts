/** The number of pages in a pdfkit file (page objects are never compressed). */
export function pdfPageCount(file: Buffer): number {
  return (file.toString("latin1").match(/\/Type \/Page\b(?!s)/g) ?? []).length;
}

/**
 * Renders a document as laid out and, when it runs onto more than one page,
 * once more with tighter spacing, keeping that copy if it needs fewer pages.
 * So a short tail (payment details, signatures) does not sit alone on a
 * page of its own. Text sizes never change: only gaps, padding and margins.
 */
export async function renderFitted(
  render: (compact: boolean) => Promise<Buffer>,
): Promise<Buffer> {
  const normal = await render(false);
  const pages = pdfPageCount(normal);
  if (pages <= 1) return normal;
  const compact = await render(true);
  return pdfPageCount(compact) < pages ? compact : normal;
}
