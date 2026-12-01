import PDFDocument from "pdfkit";
import { renderFitted } from "../assets/pdf-fit";
import { readableText } from "../assets/pdf-text";
import {
  pickBankAccounts,
  quoteBasisLabels,
  quoteLineTotalMinor,
} from "@bjh/contracts";
import type { BusinessSettings } from "@bjh/contracts";
import type {
  QuoteLineRecord,
  QuoteRecord,
  QuoteVersionRecord,
} from "../database/database.port";
import { drawLogo } from "../assets/logo";
import {
  drawPaymentDetails,
  paymentBankCount,
  paymentDetailsHeight,
} from "../settings/bank-details-pdf";

// Colours match the document layout preview (apps/web/app/styles.css).
const PRIMARY = "#0b3fae";
const SECONDARY = "#5c9fd6";
const INK = "#17324d";
const MUTED = "#526b7d";
const BORDER = "#d7e3ed";
const CANVAS = "#f4f8fc";
const DRAFT_RED = "#b3261e";

const PAGE_MARGIN = 50;
const LOGO_HEIGHT = 40;

export interface QuotePdfInput {
  quote: QuoteRecord;
  version: QuoteVersionRecord;
  /** null until the business settings are configured (D03). */
  settings: BusinessSettings | null;
}

/**
 * Why the PDF carries a DRAFT mark, or null. A draft version prints clean:
 * staff print it before it is shared, so only missing settings are marked.
 */
export function quoteDraftReason(input: QuotePdfInput): string | null {
  if (!input.settings) return "Draft - business settings not configured";
  return null;
}

/** 25000 + USD -> "$250"; 150050 + GHS -> "GHS 1,500.50". */
export function formatQuoteAmount(minor: number, currency: string): string {
  const whole = minor % 100 === 0;
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: currency === "USD" ? "narrowSymbol" : "code",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })
    .format(minor / 100)
    .replace(/\p{Zs}/gu, " ");
}

/** A table cell: the bare number (150050 -> "1,500.50"); the currency is in the column title and "At cost" in the basis. */
function amountText(minor: number | null): string {
  if (minor === null) return "-";
  const whole = minor % 100 === 0;
  return new Intl.NumberFormat("en", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(minor / 100);
}

function basisText(line: QuoteLineRecord): string {
  const label = quoteBasisLabels[line.basis];
  return line.basisNote ? `${label} - ${line.basisNote}` : label;
}

/**
 * One printed row per charge: Charge, Qty, Unit price, Total amount. A size
 * label joins the charge name, and an older quote priced per size column
 * prints one row per size.
 */
export function tableRows(lines: QuoteLineRecord[], sizeLabels: string[] = []) {
  return lines.flatMap((line) => {
    const basis =
      line.basis === "fixed" && !line.basisNote ? "" : basisText(line);
    const row = (
      size: string | null,
      unitMinor: number | null,
      quantity: number,
    ) => ({
      charge: size ? `${line.description} (${size})` : line.description,
      details: line.details ?? "",
      basis,
      quantity,
      unitMinor,
    });
    if (line.sizeAmountsMinor)
      return line.sizeAmountsMinor.map((minor, at) =>
        row(sizeLabels[at] ?? null, minor, 1),
      );
    return [row(line.containerSize, line.amountMinor, line.quantity)];
  });
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}

/** Drops a number or bullet pasted with a list item (from Word); the PDF adds its own. */
export function withoutListMarker(item: string): string {
  return item.replace(
    /^\s*(?:\d{1,2}[.)]\s+|[\u2022\u00b7\u25aa\u25e6\uf0b7]\s*|[-\u2013*]\s+)/,
    "",
  );
}

/** Groups consecutive lines that share a heading, as printed in the samples. */
export function groupLines(
  lines: QuoteLineRecord[],
): Array<{ heading: string; lines: QuoteLineRecord[] }> {
  const sections: Array<{ heading: string; lines: QuoteLineRecord[] }> = [];
  for (const line of lines) {
    const heading = line.section ?? "Charges";
    const last = sections[sections.length - 1];
    if (last && last.heading === heading) last.lines.push(line);
    else sections.push({ heading, lines: [line] });
  }
  return sections;
}

/**
 * The quote as a PDF. A quote that would run onto another page is laid out
 * tighter first (see `renderFitted`).
 */
export function renderQuotePdf(
  input: QuotePdfInput,
  options: { compress?: boolean } = {},
): Promise<Buffer> {
  return renderFitted((compact) => drawQuotePdf(input, options, compact));
}

function drawQuotePdf(
  input: QuotePdfInput,
  options: { compress?: boolean },
  compact: boolean,
): Promise<Buffer> {
  // Tighter margins and gaps when the quote must fit on fewer pages.
  const margin = compact ? 36 : PAGE_MARGIN;
  const gap = compact ? 0.45 : 1;
  const signatureGap = compact ? 26 : 34;
  const { quote, version, settings } = input;
  const draftReason = quoteDraftReason(input);
  const issuerName = settings?.issuer.name ?? "Issuer details not configured";

  const doc = new PDFDocument({
    size: "A4",
    margin: margin,
    bufferPages: true,
    compress: options.compress ?? true,
    info: {
      Title: `${version.title}${quote.quoteNumber ? ` (${quote.quoteNumber})` : ""}`,
      Author: issuerName,
    },
  });
  readableText(doc);
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = margin;
  const width = doc.page.width - margin * 2;
  // The footer sits 34pt from the foot; a tight layout runs to just above it.
  const bottom = () =>
    compact ? doc.page.height - 46 : doc.page.height - margin - 20;
  const ensure = (height: number) => {
    if (doc.y + height > bottom()) doc.addPage();
  };
  const heading = (text: string) => {
    ensure(40);
    doc.moveDown(0.8 * gap);
    doc.font("Helvetica-Bold").fontSize(11).fillColor(PRIMARY).text(text, left);
    doc.moveDown(0.3 * gap);
  };
  const paragraph = (text: string) => {
    doc
      .font("Helvetica")
      .fontSize(9.5)
      .fillColor(INK)
      .text(text, left, doc.y, {
        width,
        lineGap: compact ? 0.5 : 2,
      });
  };

  // Brand block: logo and issuer identity over a blue rule.
  const logoHeight = drawLogo(doc, left, margin, LOGO_HEIGHT);
  doc.font("Helvetica-Bold").fontSize(16).fillColor(PRIMARY);
  doc.text(issuerName, left, margin + (logoHeight ? logoHeight + 6 : 0), {
    width,
  });
  const contact = [
    settings?.issuer.address,
    [settings?.issuer.phone, settings?.issuer.email, settings?.issuer.website]
      .filter(Boolean)
      .join("  |  "),
  ].filter(Boolean);
  doc.font("Helvetica").fontSize(8.5).fillColor(MUTED);
  for (const row of contact) doc.text(String(row), left, doc.y, { width });
  doc.moveDown(0.4 * gap);
  doc
    .moveTo(left, doc.y)
    .lineTo(left + width, doc.y)
    .lineWidth(2)
    .strokeColor(PRIMARY)
    .stroke();
  doc.moveDown(0.8 * gap);

  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor(PRIMARY)
    .text("QUOTATION", left, doc.y, { characterSpacing: 1 });
  doc.moveDown(0.2 * gap);
  doc.font("Helvetica-Bold").fontSize(18).fillColor(INK);
  doc.text(version.title, left, doc.y, { width });
  if (version.subtitle) {
    doc.font("Helvetica").fontSize(10.5).fillColor(MUTED);
    doc.text(version.subtitle, left, doc.y, { width });
  }
  doc.moveDown(0.8 * gap);

  // Metadata grid: reference, date, prepared for, shipment.
  const cells: Array<[string, string]> = [
    [
      "Quote reference",
      `${quote.quoteNumber ?? "Not yet numbered"} (version ${version.versionNumber})`,
    ],
    [
      "Date",
      // A draft shows the day it was made, so a printed copy carries a date.
      formatDate(version.issuedAt ?? version.createdAt),
    ],
    ["Prepared for", quote.customerCompanyName],
    ["Shipment", version.shipmentScope ?? "-"],
  ];
  const cellWidth = width / 2;
  const cellHeight = compact ? 34 : 38;
  const gridTop = doc.y;
  cells.forEach(([label, value], index) => {
    const x = left + (index % 2) * cellWidth;
    const y = gridTop + Math.floor(index / 2) * cellHeight;
    doc
      .lineWidth(0.7)
      .strokeColor(BORDER)
      .rect(x, y, cellWidth, cellHeight)
      .stroke();
    doc.font("Helvetica").fontSize(7.5).fillColor(MUTED);
    doc.text(label.toUpperCase(), x + 8, y + 7, {
      width: cellWidth - 16,
      characterSpacing: 0.5,
    });
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor(INK);
    doc.text(value, x + 8, y + 19, {
      width: cellWidth - 16,
      height: 16,
      ellipsis: true,
    });
  });
  doc.x = left;
  doc.y = gridTop + cellHeight * 2 + 14 * gap;

  if (version.intro) paragraph(version.intro);

  // Charge tables, one per heading: Charge, Qty, Unit price, Total amount.
  const columns = [
    { title: "Charge", width: width * 0.46 },
    { title: "Qty", width: width * 0.1 },
    { title: `Unit price (${version.currency})`, width: width * 0.2 },
    { title: `Total amount (${version.currency})`, width: width * 0.24 },
  ];
  const drawHeader = () => {
    const y = doc.y;
    doc.rect(left, y, width, 20).fillAndStroke(CANVAS, BORDER);
    let x = left;
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor(PRIMARY);
    columns.forEach((column, index) => {
      doc.text(column.title, x + 6, y + 6, {
        width: column.width - 12,
        align: index === 0 ? "left" : "right",
      });
      x += column.width;
    });
    doc.y = y + 20;
  };
  for (const section of groupLines(version.lines)) {
    heading(section.heading);
    ensure(60);
    drawHeader();
    for (const row of tableRows(section.lines, version.sizeLabels)) {
      const cellsText = [
        row.charge,
        String(row.quantity),
        amountText(row.unitMinor),
        amountText(
          row.unitMinor === null ? null : row.unitMinor * row.quantity,
        ),
      ];
      // The description and any basis other than Fixed sit under the name in smaller type.
      const notes = [row.basis, row.details].filter(Boolean).join("\n");
      doc.font("Helvetica").fontSize(8);
      const notesHeight = notes
        ? doc.heightOfString(notes, { width: columns[0].width - 12 }) + 2
        : 0;
      doc.fontSize(9);
      const rowHeight =
        Math.max(
          ...cellsText.map(
            (text, index) =>
              doc.heightOfString(text, { width: columns[index].width - 12 }) +
              (index === 0 ? notesHeight : 0),
          ),
        ) + 12;
      if (doc.y + rowHeight > bottom()) {
        doc.addPage();
        drawHeader();
      }
      const y = doc.y;
      let x = left;
      cellsText.forEach((text, index) => {
        doc.fillColor(INK).text(text, x + 6, y + 6, {
          width: columns[index].width - 12,
          align: index === 0 ? "left" : "right",
        });
        if (index === 0 && notes) {
          doc
            .fontSize(8)
            .fillColor(MUTED)
            .text(notes, x + 6, doc.y + 2, { width: columns[index].width - 12 })
            .fontSize(9);
        }
        x += columns[index].width;
      });
      doc
        .moveTo(left, y + rowHeight)
        .lineTo(left + width, y + rowHeight)
        .lineWidth(0.7)
        .strokeColor(BORDER)
        .stroke();
      doc.y = y + rowHeight;
    }
  }

  // A quote of unit prices adds up; one priced per size column does not.
  if (version.lines.every((line) => line.sizeAmountsMinor === null)) {
    const total = version.lines.reduce(
      (sum, line) => sum + (quoteLineTotalMinor(line) ?? 0),
      0,
    );
    doc.moveDown(0.4 * gap);
    doc.font("Helvetica-Bold").fontSize(10).fillColor(INK);
    doc.text(
      `Total: ${formatQuoteAmount(total, version.currency)}${
        version.lines.some((line) => line.amountMinor === null)
          ? " (at-cost items are billed as incurred)"
          : ""
      }`,
      left,
      doc.y,
      { width, align: "right" },
    );
  }

  doc.moveDown(0.6 * gap);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(INK);
  doc.text("Currency ", left, doc.y, { continued: true });
  doc
    .font("Helvetica")
    .text(`All amounts are in ${version.currency} unless otherwise stated.`);
  if (version.atCostNote) {
    doc.moveDown(0.3 * gap);
    paragraph(version.atCostNote);
  }

  if (version.procedureSteps.length > 0) {
    heading("Clearance procedure");
    version.procedureSteps.forEach((step, index) => {
      ensure(30);
      paragraph(`${index + 1}. ${withoutListMarker(step)}`);
      doc.moveDown(0.2 * gap);
    });
  }
  if (version.requiredDocuments.length > 0) {
    heading("Documents required");
    for (const item of version.requiredDocuments) {
      ensure(20);
      paragraph(`- ${withoutListMarker(item)}`);
    }
    if (version.documentsNote) {
      doc.moveDown(0.3 * gap);
      paragraph(version.documentsNote);
    }
  }
  if (version.timeline) {
    heading("Timeline");
    paragraph(version.timeline);
  }
  if (version.terms.length > 0) {
    heading("Important terms");
    for (const item of version.terms) {
      ensure(24);
      paragraph(`- ${withoutListMarker(item)}`);
      doc.moveDown(0.2 * gap);
    }
  }

  // Acceptance: a title, then a signature line and a shorter date line side
  // by side; returns where the block ends.
  const half = width / 2 - 12;
  const signerHeight = signatureGap + 18;
  const drawSigner = (title: string, x: number, top: number) => {
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor(PRIMARY);
    doc.text(title, x, top, { width: half });
    const y = top + signatureGap + 6;
    const signWidth = half * 0.62;
    [
      ["Name and signature", x, signWidth],
      ["Date", x + signWidth + 10, half - signWidth - 10],
    ].forEach(([label, lineX, lineWidth]) => {
      doc
        .moveTo(Number(lineX), y)
        .lineTo(Number(lineX) + Number(lineWidth), y)
        .lineWidth(0.7)
        .strokeColor(SECONDARY)
        .stroke();
      doc.font("Helvetica").fontSize(7.5).fillColor(MUTED);
      doc.text(String(label), Number(lineX), y + 3, {
        width: Number(lineWidth),
      });
    });
    return top + signerHeight;
  };
  const signers = [`For ${issuerName}`, "Accepted by client"];

  // Where to pay: the accounts kept on the quote; an older version with none
  // kept prints today's defaults from Settings.
  const bank =
    version.bankAccounts ??
    pickBankAccounts(settings?.bankAccounts ?? [], version.currency);
  // One bank box fills the left half: the signatures sit beside it, one
  // above the other, rather than below it.
  const besideBank = bank.length > 0 && paymentBankCount(bank) === 1;
  if (bank.length > 0) {
    // The heading never sits alone at the foot of a page.
    const stacked = besideBank ? signerHeight * 2 + 10 : 0;
    ensure((compact ? 30 : 60) + Math.max(paymentDetailsHeight(bank), stacked));
    heading("PAYMENT DETAILS");
    doc.y += 4;
    const boxTop = doc.y;
    let end = boxTop + drawPaymentDetails(doc, bank, left, boxTop, width);
    if (besideBank) {
      const x = left + width / 2 + 12;
      end = Math.max(end, drawSigner(signers[0], x, boxTop));
      end = Math.max(
        end,
        drawSigner(signers[1], x, boxTop + signerHeight + 10),
      );
    }
    doc.x = left;
    doc.y = end;
  }

  // Otherwise BJH on the left, the client on the right, below everything.
  if (!besideBank) {
    ensure(signerHeight + 20);
    doc.moveDown(1.6 * gap);
    const signatureTop = doc.y;
    drawSigner(signers[0], left, signatureTop);
    drawSigner(signers[1], left + width / 2 + 12, signatureTop);
  }

  // Footer and DRAFT marks on every page.
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const { height, width: pageWidth } = doc.page;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(7.5).fillColor(MUTED);
    doc.text(
      `${issuerName}  |  Page ${index + 1} of ${range.count}`,
      left,
      height - 34,
      { width, align: "center", lineBreak: false },
    );
    if (draftReason) {
      doc.save();
      doc.fillColor(DRAFT_RED).opacity(0.1);
      doc.rotate(-35, { origin: [pageWidth / 2, height / 2] });
      doc.font("Helvetica-Bold").fontSize(110);
      doc.text("DRAFT", 0, height / 2 - 60, {
        width: pageWidth,
        align: "center",
        lineBreak: false,
      });
      doc.restore();
      doc.opacity(1).font("Helvetica-Bold").fontSize(8).fillColor(DRAFT_RED);
      doc.text(draftReason.toUpperCase(), left, 24, {
        width,
        align: "right",
        lineBreak: false,
      });
    }
  }

  doc.end();
  return done;
}
