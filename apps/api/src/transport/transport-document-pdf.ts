import PDFDocument from "pdfkit";
import { readableText } from "../assets/pdf-text";
import { drawLogo } from "../assets/logo";
import { renderFitted } from "../assets/pdf-fit";
import { renderDeliveryDocumentPdf } from "./delivery-document-pdf";
import { renderHouseBlPdf } from "./house-bl-pdf";
import {
  transportDocumentFields,
  transportDocumentTitles,
} from "@bjh/contracts";
import { parseTableRows, sumTableColumn } from "@bjh/contracts";
import type { BusinessSettings } from "@bjh/contracts";
import type {
  JobRecord,
  TransportDocumentRecord,
} from "../database/database.port";

// Same palette as the other PDFs.
const PRIMARY = "#0b3fae";
const SECONDARY = "#5c9fd6";
const INK = "#17324d";
const MUTED = "#526b7d";
const BORDER = "#d7e3ed";
const MARK_RED = "#b3261e";

const PAGE_MARGIN = 40;
const LOGO_HEIGHT = 32;

// Print type scale (pt): body text 9, small labels 7.5. The client asked for
// small type on every printout so documents fit on fewer pages.
const BODY = 9;
const LABEL = 7.5;
// Manifests are lists of many shipments: the client asked for smaller type on
// a landscape sheet so more lines fit on one page.
const MANIFEST_BODY = 8.5;
const MANIFEST_LABEL = 7;
// Space kept above the bottom margin for the page footer.
const FOOTER_SPACE = 24;
// Space the signature block needs below the last row of fields.
const SIGNATURE_SPACE = 56;
// The air manifest's certification text sits above the signature block.
const CERTIFICATION =
  "We certify that this manifest accurately reflects the shipment particulars stated on the referenced Master and House Air Waybills. Cargo is declared as non-dangerous unless otherwise supported by the accompanying shipping documents.";
const CERTIFICATION_SPACE = 52;

/** Fields that get the full width of the page rather than half of it. */
const fullWidth = new Set(["goods", "shipmentLines", "handlingInformation"]);

export interface TransportDocumentPdfInput {
  document: TransportDocumentRecord;
  job: JobRecord;
  /** null until the business settings are configured (D03). */
  settings: BusinessSettings | null;
}

/** Why the PDF carries a DRAFT mark, or null for an issued copy. */
export function transportDocumentDraftReason(
  input: TransportDocumentPdfInput,
): string | null {
  if (input.document.status === "draft") return "Draft - not yet issued";
  return null;
}

/**
 * A house B/L, house air waybill or air manifest, laid out from its field list:
 * issuer header and number, then the fields in their groups (two to a row,
 * wide ones across the page), and a signature line.
 */
export function renderTransportDocumentPdf(
  input: TransportDocumentPdfInput,
  options: { compress?: boolean } = {},
): Promise<Buffer> {
  // These have their own layouts, drawn like BJH's samples.
  if (input.document.kind === "house_bl")
    return renderHouseBlPdf(input, options);
  if (
    input.document.kind === "delivery_order" ||
    input.document.kind === "proof_of_delivery"
  ) {
    return renderDeliveryDocumentPdf(input, options);
  }
  // One that would run onto another page is laid out tighter first.
  return renderFitted((compact) =>
    drawTransportDocumentPdf(input, options, compact),
  );
}

/** The boxed layout of the air waybill and the manifests. */
function drawTransportDocumentPdf(
  input: TransportDocumentPdfInput,
  options: { compress?: boolean },
  compact: boolean,
): Promise<Buffer> {
  const { document, job, settings } = input;
  const issuerName = settings?.issuer.name ?? "Issuer details not configured";
  const title = transportDocumentTitles[document.kind];
  const draftReason = transportDocumentDraftReason(input);
  const manifest =
    document.kind === "air_manifest" || document.kind === "sea_manifest";
  const bodySize = manifest ? MANIFEST_BODY : BODY;
  const labelSize = manifest ? MANIFEST_LABEL : LABEL;
  // Inner padding of a field box.
  const pad = manifest ? 6 : 8;
  // Narrower margins on a manifest leave room for more lines.
  const margin = manifest ? 28 : PAGE_MARGIN;

  const doc = new PDFDocument({
    size: "A4",
    // Manifests are landscape sheets; the others are portrait.
    layout: manifest ? "landscape" : "portrait",
    margin: margin,
    bufferPages: true,
    compress: options.compress ?? true,
    info: {
      Title: `${title} ${document.documentNumber ?? "(draft)"}`,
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
  const bottom = () =>
    doc.page.height - margin - (manifest ? 16 : FOOTER_SPACE);

  // Issuer block, document type and number on the right.
  // A manifest's header is smaller so the page holds more shipment lines.
  const logoHeight = drawLogo(doc, left, margin, manifest ? 24 : LOGO_HEIGHT);
  // With the logo above it, the name is set smaller so the one-page house
  // documents still fit on one page.
  doc
    .font("Helvetica-Bold")
    .fontSize(manifest ? 12 : logoHeight ? 11.5 : 16)
    .fillColor(PRIMARY);
  doc.text(issuerName, left, margin + (logoHeight ? logoHeight + 4 : 0), {
    width: width * 0.45,
  });
  doc
    .font("Helvetica")
    .fontSize(manifest ? 7.5 : 8.5)
    .fillColor(MUTED);
  const phoneAndEmail = [settings?.issuer.phone, settings?.issuer.email]
    .filter(Boolean)
    .join("  |  ");
  // On a manifest the address, phone and email share one line.
  const contact = (
    manifest
      ? [
          [settings?.issuer.address, phoneAndEmail]
            .filter(Boolean)
            .join("  |  "),
        ]
      : [settings?.issuer.address, phoneAndEmail]
  ).filter(Boolean);
  for (const row of contact) {
    doc.text(String(row), left, doc.y + 2, {
      width: width * (manifest ? 0.6 : 0.45),
    });
  }
  const brandBottom = doc.y;
  // The document's name is the largest text; its number and job file sit
  // smaller beneath it (client request).
  doc
    .font("Helvetica-Bold")
    .fontSize(manifest ? 14 : 16)
    .fillColor(PRIMARY);
  doc.text(title.toUpperCase(), left + width * 0.45, margin, {
    width: width * 0.55,
    align: "right",
    characterSpacing: 0.6,
  });
  doc
    .font("Helvetica-Bold")
    .fontSize(manifest ? 9 : 10)
    .fillColor(INK);
  doc.text(
    document.documentNumber ?? "Not yet numbered",
    left + width * 0.45,
    margin + (manifest ? 19 : 22),
    { width: width * 0.55, align: "right" },
  );
  doc
    .font("Helvetica")
    .fontSize(manifest ? 7.5 : 8.5)
    .fillColor(MUTED);
  doc.text(
    `Job file ${job.fileNumber}`,
    left + width * 0.45,
    margin + (manifest ? 31 : 36),
    {
      width: width * 0.55,
      align: "right",
    },
  );
  doc.y =
    Math.max(brandBottom, margin + (manifest ? 41 : 48)) +
    (logoHeight ? 6 : 10);
  doc
    .moveTo(left, doc.y)
    .lineTo(left + width, doc.y)
    .lineWidth(2.5)
    .strokeColor(PRIMARY)
    .stroke();
  doc.y += compact || manifest ? 10 : 16;

  const definitions = transportDocumentFields[document.kind];
  // On the sea manifest the parties and the shipment facts share one row of
  // boxes under one heading, leaving the page to the shipment lines.
  const groupOf = (field: (typeof definitions)[number]) =>
    document.kind === "sea_manifest" && field.group === "Parties"
      ? "Shipment"
      : field.group;
  const groups = [...new Set(definitions.map(groupOf))];
  const gap = 8;
  const half = (width - gap) / 2;

  // A label can wrap in a narrow box; the value starts below it.
  const labelHeight = (label: string, boxWidth: number) => {
    doc.font("Helvetica").fontSize(labelSize);
    return doc.heightOfString(label.toUpperCase(), {
      width: boxWidth - pad * 2,
      characterSpacing: 0.4,
    });
  };
  const boxHeight = (label: string, value: string, boxWidth: number) => {
    const head = labelHeight(label, boxWidth);
    doc.font("Helvetica").fontSize(bodySize);
    return Math.max(
      compact || manifest ? 26 : 38,
      head +
        doc.heightOfString(value || " ", { width: boxWidth - pad * 2 }) +
        (compact || manifest ? 8 : 14),
    );
  };
  const drawBox = (
    label: string,
    value: string,
    x: number,
    y: number,
    boxWidth: number,
    height: number,
  ) => {
    doc
      .lineWidth(0.8)
      .strokeColor(BORDER)
      .rect(x, y, boxWidth, height)
      .stroke();
    doc.font("Helvetica").fontSize(labelSize).fillColor(MUTED);
    const labelTop = y + (compact || manifest ? 5 : 8);
    doc.text(label.toUpperCase(), x + pad, labelTop, {
      width: boxWidth - pad * 2,
      characterSpacing: 0.4,
    });
    const valueTop =
      labelTop + labelHeight(label, boxWidth) + (compact || manifest ? 2 : 5);
    doc.font("Helvetica").fontSize(bodySize).fillColor(INK);
    doc.text(value, x + pad, valueTop, { width: boxWidth - pad * 2 });
  };

  const certification = document.kind === "air_manifest";
  // A manifest's signature block is shorter (see below).
  const lastReserve =
    (manifest ? 40 : SIGNATURE_SPACE) +
    (certification ? CERTIFICATION_SPACE : 0);
  type Definition = (typeof definitions)[number];
  const drawRow = (row: Definition[]) => {
    const columns = row.length;
    const columnWidth = (width - gap * (columns - 1)) / columns;
    const values = row.map((field) => document.fields[field.key] ?? "");
    const height = Math.max(
      ...values.map((value, index) =>
        boxHeight(row[index].label, value, columnWidth),
      ),
    );
    // The last row keeps the signature block with it: if both do not fit,
    // the row moves to the next page so a signature never stands alone.
    const reserve = row.includes(definitions[definitions.length - 1])
      ? lastReserve
      : 0;
    if (doc.y + height + reserve > bottom()) doc.addPage();
    const y = doc.y;
    row.forEach((field, index) => {
      drawBox(
        field.label,
        values[index],
        left + index * (columnWidth + gap),
        y,
        columnWidth,
        height,
      );
    });
    doc.y = y + height;
  };

  // A manifest's shipment lines: numbered rows under a header, then a total row.
  const drawColumnsTable = (field: Definition, reserveAfter: number) => {
    const rows = parseTableRows(
      document.fields[field.key],
      field.columns ?? [],
    );
    const columns = (field.columns ?? []).filter(
      (column) =>
        !column.optional || rows.some((row) => row[column.key]?.trim()),
    );
    if (rows.length === 0) {
      drawRow([{ ...field, columns: undefined }]);
      return;
    }
    const numbered = document.kind === "air_manifest";
    const numberWidth = numbered ? 30 : 0;
    const share =
      (width - numberWidth) / columns.reduce((t, c) => t + c.width, 0);
    const cells = [
      ...(numbered
        ? [{ title: "No.", w: numberWidth, align: "left" as const }]
        : []),
      ...columns.map((column) => ({
        title: column.label,
        w: column.width * share,
        align: column.sum ? ("right" as const) : ("left" as const),
      })),
    ];
    const cellPad = manifest ? 4 : 6;
    // 12000.5 prints as 12,000.5; text that is not a number prints as typed.
    const shown = (value: string) => {
      const number = Number(value.replace(/,/g, ""));
      return value.trim() !== "" && Number.isFinite(number)
        ? number.toLocaleString("en-US", { maximumFractionDigits: 3 })
        : value;
    };
    // Headers are measured as drawn: upper case and spaced out.
    const measure = (
      texts: string[],
      font: string,
      size: number,
      header = false,
    ) => {
      doc.font(font).fontSize(size);
      return Math.max(
        ...texts.map((text, index) =>
          doc.heightOfString((header ? text.toUpperCase() : text) || " ", {
            width: cells[index].w - cellPad * 2,
            characterSpacing: header ? 0.4 : 0,
          }),
        ),
      );
    };
    const drawLine = (
      texts: string[],
      kind: "header" | "body" | "total",
      reserve: number,
    ) => {
      const font = kind === "body" ? "Helvetica" : "Helvetica-Bold";
      const size = kind === "header" ? labelSize : bodySize;
      const height =
        measure(texts, font, size, kind === "header") +
        (compact || manifest ? 6 : 10);
      if (doc.y + height + reserve > bottom()) {
        doc.addPage();
        if (kind !== "header") drawLine(headerTexts, "header", 0);
      }
      const y = doc.y;
      doc
        .lineWidth(0.8)
        .rect(left, y, width, height)
        .fillAndStroke(kind === "body" ? "#ffffff" : "#eef4fb", BORDER);
      doc
        .font(font)
        .fontSize(size)
        .fillColor(kind === "header" ? MUTED : INK);
      let x = left;
      texts.forEach((text, index) => {
        doc.text(
          kind === "header" ? text.toUpperCase() : text,
          x + cellPad,
          y + (compact || manifest ? 3 : 5),
          {
            width: cells[index].w - cellPad * 2,
            align: cells[index].align,
            characterSpacing: kind === "header" ? 0.4 : 0,
          },
        );
        x += cells[index].w;
      });
      doc.y = y + height;
    };
    const headerTexts = cells.map((cell) => cell.title);
    const totals = columns.map((column) =>
      column.sum ? sumTableColumn(rows, column.key) : null,
    );
    const hasTotal = totals.some((value) => value !== null);
    const firstHeight =
      measure(headerTexts, "Helvetica-Bold", labelSize, true) + 10;
    if (doc.y + firstHeight + 40 > bottom()) doc.addPage();
    drawLine(headerTexts, "header", 0);
    rows.forEach((row, index) => {
      drawLine(
        [
          ...(numbered ? [String(index + 1)] : []),
          ...columns.map((column) =>
            column.sum ? shown(row[column.key] ?? "") : (row[column.key] ?? ""),
          ),
        ],
        "body",
        // The last line keeps the total row (and what must follow) with it.
        index === rows.length - 1
          ? (hasTotal ? (manifest ? 20 : 40) : 0) + reserveAfter
          : 0,
      );
    });
    if (hasTotal) {
      const label = numbered ? "Manifest total" : "Total";
      const noun =
        document.kind === "air_manifest"
          ? `${rows.length} house air waybill${rows.length === 1 ? "" : "s"}`
          : "";
      const texts = [
        ...(numbered ? [""] : []),
        ...columns.map((column, index) => {
          if (index === 0) return numbered ? "" : label;
          const value = totals[index];
          if (value !== null) return shown(value);
          return index === columns.length - 1 ? noun : "";
        }),
      ];
      // With a number column the label goes in the first real column.
      if (numbered) texts[1] = label;
      drawLine(texts, "total", reserveAfter);
    }
  };

  for (const group of groups) {
    const inGroup = definitions.filter((field) => groupOf(field) === group);
    if (doc.y + 70 > bottom()) doc.addPage();
    doc.font("Helvetica-Bold").fontSize(bodySize).fillColor(PRIMARY);
    doc.text(group.toUpperCase(), left, doc.y, { characterSpacing: 0.8 });
    doc.y += 4;
    if (document.kind === "sea_manifest" && group === "Shipment") {
      // One row of boxes, then the containers table under it.
      drawRow(inGroup.filter((field) => !field.columns));
      for (const field of inGroup.filter((item) => item.columns)) {
        doc.y += gap;
        drawColumnsTable(field, 0);
      }
      doc.y += 6;
      continue;
    }

    // Short fields sit three to a row, party and text blocks two to a row,
    // and the wide fields take the full width.
    let buffer: Definition[] = [];
    const flush = () => {
      if (buffer.length > 0) drawRow(buffer);
      buffer = [];
    };
    for (const field of inGroup) {
      if (field.columns) {
        // A table under a row of boxes keeps a gap from them.
        if (buffer.length > 0) {
          flush();
          doc.y += gap;
        }
        drawColumnsTable(
          field,
          field === definitions[definitions.length - 1] ? lastReserve : 0,
        );
        continue;
      }
      // On the landscape sheet the handling information is a third column.
      const sideBySide =
        field.key === "handlingInformation" && doc.page.width > doc.page.height;
      if (fullWidth.has(field.key) && !sideBySide) {
        flush();
        drawRow([field]);
        continue;
      }
      // A landscape sheet takes more boxes to a row.
      const wide = doc.page.width > doc.page.height;
      const capacity = field.multiline ? (wide ? 3 : 2) : wide ? 5 : 3;
      if (
        buffer.length > 0 &&
        (Boolean(buffer[0].multiline) !== Boolean(field.multiline) ||
          buffer.length >= capacity)
      ) {
        flush();
      }
      buffer.push(field);
    }
    flush();
    doc.y += compact ? 3 : 6;
  }

  if (certification) {
    if (doc.y + CERTIFICATION_SPACE + 50 > bottom()) doc.addPage();
    doc.font("Helvetica-Bold").fontSize(bodySize).fillColor(PRIMARY);
    doc.text("CERTIFICATION", left, doc.y + 4, { characterSpacing: 0.8 });
    doc.font("Helvetica").fontSize(labelSize).fillColor(MUTED);
    doc.text(CERTIFICATION, left, doc.y + 4, { width });
    doc.y += 6;
  }

  // Signature line for the issuer.
  // It sits at the foot of the last page.
  const signatureHeight = manifest ? 34 : 50;
  const lineGap = manifest ? 22 : 36;
  if (doc.y + signatureHeight > bottom()) doc.addPage();
  const signatureTop = Math.max(doc.y + 4, bottom() - signatureHeight);
  doc.font("Helvetica-Bold").fontSize(bodySize).fillColor(PRIMARY);
  doc.text(`For ${issuerName}`, left, signatureTop, { width: half });
  for (const [index, label] of ["Name and signature", "Date"].entries()) {
    const x = left + index * (half + gap);
    doc
      .moveTo(x, signatureTop + lineGap)
      .lineTo(x + half, signatureTop + lineGap)
      .lineWidth(0.8)
      .strokeColor(SECONDARY)
      .stroke();
    doc.font("Helvetica").fontSize(labelSize).fillColor(MUTED);
    doc.text(label, x, signatureTop + lineGap + 4, { width: half });
  }

  // Footer, DRAFT and VOID marks on every page.
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const { height, width: pageWidth } = doc.page;
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(labelSize).fillColor(MUTED);
    doc.text(
      `${issuerName}  |  ${document.documentNumber ?? "Draft"}  |  Page ${index + 1} of ${range.count}`,
      left,
      height - margin + 6,
      { width, align: "center", lineBreak: false },
    );
    const mark =
      document.status === "void" ? "VOID" : draftReason ? "DRAFT" : null;
    if (mark) {
      doc.save();
      doc.fillColor(MARK_RED).opacity(0.1);
      doc.rotate(-35, { origin: [pageWidth / 2, height / 2] });
      doc.font("Helvetica-Bold").fontSize(110);
      doc.text(mark, 0, height / 2 - 60, {
        width: pageWidth,
        align: "center",
        lineBreak: false,
      });
      doc.restore();
      doc.opacity(1).font("Helvetica-Bold").fontSize(8).fillColor(MARK_RED);
      doc.text(
        (document.status === "void"
          ? `Void - ${document.voidReason ?? ""}`
          : (draftReason ?? "")
        ).toUpperCase(),
        left,
        24,
        { width, align: "right", lineBreak: false },
      );
    }
  }

  doc.end();
  return done;
}
