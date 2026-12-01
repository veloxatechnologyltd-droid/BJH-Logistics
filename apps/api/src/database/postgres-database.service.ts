import type {
  NewOutreachDraft,
  OutreachDraftFilter,
  OutreachDraftListStatus,
  OutreachDraftRecord,
  OutreachDraftStatus,
  PoolFilter,
  PoolProspect,
  ProspectDraftingInfo,
  ClaimedSalesEmailSend,
  NewSalesEmailSend,
  SalesEmailSendRequestResult,
  SalesEmailFilter,
  SalesEmailMessage,
  SalesEmailAttachment,
  SalesOverview,
  SyncedSalesEmail,
} from "../sales/sales";
import type { KnownBusinessRow } from "../leads/duplicate-check";
import {
  socialLinksAsText,
  socialLinksFromStored,
} from "../leads/social-links";
import type {
  LeadCampaignChange,
  LeadCampaignRecord,
  LeadRunRecord,
  NewLeadCampaign,
  ProspectFilter,
  ProspectRecord,
  PromoteResult,
  StartRunResult,
} from "../leads/campaigns";
import type {
  ClaimedLeadRun,
  FitScore,
  LeadRunStep,
  NewProspect,
  ProspectEnrichment,
  ProspectToEnrich,
  ProspectToScore,
} from "../leads/lead-run";
import { Inject, Injectable, OnModuleDestroy } from "@nestjs/common";
import type {
  JobReportQuery,
  BankAccount,
  BusinessSettings,
  InvoiceShipment,
  ChargeKind,
  DocumentType,
  QuoteDecision,
  QuoteBasis,
  QuoteVersionInput,
  TaskKind,
  ChecklistStatus,
  JobStatus,
  PartyRole,
  ReferenceKind,
  CustomerCompanyUpdate,
  CustomerContactUpdate,
  LeadSource,
  LeadStage,
  RequestDetails,
  RequestKind,
  PerformanceDepartment,
  TeamKey,
  VehicleInput,
} from "@bjh/contracts";
import { storedBankAccounts } from "../settings/bank-account";
import { parseContract, requestDetailsSchema } from "@bjh/contracts";
import { staffDisplayName } from "../auth/staff-admin.port";
import {
  ActiveCustomerMembershipRecord,
  ActivityEntry,
  ActivityFilter,
  ActivityRecord,
  DatabaseHealth,
  DatabasePort,
  CustomerCompanyRecord,
  CustomerContactRecord,
  CustomerMembershipRecord,
  JobRecord,
  DocumentRecord,
  DocumentVersionRecord,
  LibraryDocumentRecord,
  JobPartyRecord,
  StoredDocumentVersion,
  JobScope,
  ShipmentReferenceRecord,
  JobStatusChangeRecord,
  MilestoneEventRecord,
  EtaEventRecord,
  JobTaskRecord,
  BusinessSettingsRevisionRecord,
  ChargeActualRecord,
  CustomerCreditRecord,
  DeliveryRecord,
  InvoiceLineRecord,
  DocumentExtractionRecord,
  DueDelivery,
  CustomerInsightRecord,
  JobFinanceRecord,
  ReportInvoiceRecord,
  ReportPaymentRecord,
  BatchReceiptLine,
  ReportDeliveryRecord,
  ReportStockMovementRecord,
  LeadRecord,
  OutstandingInvoiceRecord,
  InvoiceRegisterRecord,
  ShippingDocumentRecord,
  StatementEntryRecord,
  TransportDocumentRecord,
  ExtractionApplyResult,
  ExtractionFieldRecord,
  EtaReminderCandidate,
  JobCorrespondenceRecord,
  NotificationDeliveryRecord,
  NotificationFeedRow,
  NotificationLogRow,
  NotificationRecord,
  StockBalanceRecord,
  StockMovementRecord,
  WarehouseLocationRecord,
  BusinessExpenseRecord,
  BusinessExpenseFilter,
  InvoiceAcceptanceRecord,
  InvoicePaymentRecord,
  JobAssignmentRecord,
  JobListFilter,
  JobListRecord,
  StaffNotificationRecord,
  ChatMessageRecord,
  LeadActivityRecord,
  SalesPeriodRecord,
  SalesServiceReportRecord,
  AssistantConversationRecord,
  SupportMessageRecord,
  SupportRequestRecord,
  AssistantLine,
  ChatThreadRecord,
  PaymentBatchLine,
  PaymentBatchResult,
  InvoiceRecord,
  InvoiceTotals,
  DriverRecord,
  JobChargeRecord,
  VehicleRecord,
  QuoteDecisionRecord,
  QuoteLineRecord,
  QuoteRecord,
  QuoteSummaryRecord,
  QuoteVersionContent,
  QuoteVersionRecord,
  ServiceLine,
  QuoteRequestRecord,
  SentReplyRecord,
  QuoteRequestSource,
  KnowledgeEntryRecord,
  RequestMailbox,
  EmailToRead,
  RequestAttachmentRecord,
  StaffRoleKey,
  PushSubscriptionRecord,
  StaffRoleAssignmentRecord,
  PerformanceJobUpdate,
  PerformanceReportRecord,
  ReportTaskCounts,
  ReportActivity,
  StaffActivityItem,
  StaffPerformanceBounds,
  StaffPerformanceCount,
  StaffPerformanceMoney,
  TeamConversationRecord,
  TeamConversationSummary,
  TeamMessageRecord,
  TeamTag,
  TeamTagTargets,
  WorkspaceBadgeCounts,
  JobChecklistItemRecord,
} from "./database.port";

/** Task rows joined to their job; `source` is the table or CTE holding the task. */
const jobTaskSelect = (source: string) => `
  SELECT task.task_id, task.job_id, job.file_number,
    company.company_name, task.kind, task.title, task.details,
    task.assigned_user_id, task.assigned_role,
    to_char(task.due_date, 'YYYY-MM-DD') AS due_date,
    task.status, task.created_at, task.created_by, task.completed_at,
    task.completed_by, task.completion_note
  FROM ${source} AS task
  LEFT JOIN app.job AS job ON job.job_id = task.job_id
  LEFT JOIN app.customer_company AS company
    ON company.company_id = job.customer_company_id`;

const performanceReportColumns = `report_id, author_user_id, team_key, period,
  to_char(period_start, 'YYYY-MM-DD') AS period_start, new_count,
  completed_count, overdue_count, blockers, notes, summary, plan, activity,
  department, job_updates, opening_active, closing_active, kpi_target,
  kpi_actual, kpi_action, created_at`;

/** Version columns in the order the INSERT/UPDATE statements above expect. */
const quoteVersionValues = (content: QuoteVersionContent) => [
  content.currency,
  content.title,
  content.subtitle,
  content.shipmentScope,
  content.intro,
  content.atCostNote,
  content.procedureSteps,
  content.requiredDocuments,
  content.documentsNote,
  content.timeline,
  content.terms,
  content.sizeLabels,
  content.bankAccounts ? JSON.stringify(content.bankAccounts) : null,
];

export const POSTGRES_POOL = Symbol("POSTGRES_POOL");

export interface PostgresQueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}

export interface PostgresClient {
  query(queryText: string, values?: unknown[]): Promise<PostgresQueryResult>;
  release(error?: Error): void;
}

export interface PostgresPool {
  query(queryText: string, values?: unknown[]): Promise<PostgresQueryResult>;
  connect(): Promise<PostgresClient>;
  end(): Promise<void>;
}

const quoteRequestSelect = `
  SELECT
    request.request_id,
    request.company_name,
    request.contact_name,
    request.email,
    request.message,
    request.created_at,
    request.source,
    request.customer_company_id,
    company.company_name AS customer_company_name,
    latest_quote.quote_id,
    latest_quote.quote_number,
    latest_quote.latest_status AS quote_status,
    request.details,
    request.inbound_email_id,
    request.reviewed_at,
    request.reviewed_by,
    email.subject AS email_subject,
    email.from_name AS email_from_name,
    email.from_email AS email_from_email,
    email.received_at AS email_received_at,
    email.extraction_status,
    email.extraction_error,
    email.skipped_attachments,
    request.kind,
    request.assistant_notes,
    request.reply_subject,
    request.reply_body,
    request.reply_model,
    request.reply_drafted_at,
    request.reply_sent_at,
    request.reply_sent_by,
    request.reply_sent_by_assistant,
    request.reply_sources,
    request.mailbox,
    request.escalated_at,
    request.escalation_reason,
    COALESCE((
      SELECT json_agg(json_build_object(
               'id', attachment.attachment_id,
               'filename', attachment.filename,
               'contentType', attachment.content_type,
               'sizeBytes', attachment.size_bytes)
             ORDER BY attachment.created_at, attachment.attachment_id)
      FROM app.inbound_email_attachment AS attachment
      WHERE attachment.email_id = request.inbound_email_id
    ), '[]'::json) AS attachments
  FROM app.quote_request AS request
  LEFT JOIN app.customer_company AS company
    ON company.company_id = request.customer_company_id
  LEFT JOIN app.inbound_email AS email
    ON email.email_id = request.inbound_email_id
  LEFT JOIN LATERAL (
    SELECT quote.quote_id, quote.quote_number,
           (SELECT version.status FROM app.quote_version AS version
            WHERE version.quote_id = quote.quote_id
            ORDER BY version.version_number DESC LIMIT 1) AS latest_status
    FROM app.quote AS quote
    WHERE quote.quote_request_id = request.request_id
    ORDER BY quote.created_at DESC, quote.quote_id DESC
    LIMIT 1
  ) AS latest_quote ON true`;

const jobSelect = `
  SELECT
    job.job_id,
    job.file_number,
    job.tracking_number,
    job.service_line,
    job.customer_company_id,
    company.company_name AS customer_company_name,
    job.quote_request_id,
    job.quote_id,
    job.status,
    job.opened_by,
    job.opened_at,
    job.closed_at,
    job.vessel,
    job.port_of_loading,
    job.port_of_discharge,
    job.goods_description,
    job.remarks,
    to_char(job.expected_completion_date, 'YYYY-MM-DD') AS expected_completion_date,
    job.etd_at
  FROM app.job AS job
  JOIN app.customer_company AS company
    ON company.company_id = job.customer_company_id`;

const customerSelect = `
  SELECT
    company.company_id,
    company.customer_number,
    company.company_name,
    company.trading_name,
    company.registration_number,
    company.tax_number,
    company.phone AS company_phone,
    company.company_email,
    company.website,
    company.business_address,
    company.billing_address,
    company.country,
    company.created_at AS company_created_at,
    contact.contact_id,
    contact.contact_name,
    contact.role AS contact_role,
    contact.is_primary AS contact_is_primary,
    contact.email AS contact_email,
    contact.phone AS contact_phone,
    contact.notify AS contact_notify,
    contact.created_at AS contact_created_at
  FROM app.customer_company AS company
  LEFT JOIN app.customer_contact AS contact ON contact.company_id = company.company_id`;

/**
 * SQL: the invoice (optionally under `alias`) belongs to owner `$1`, which is a
 * job, or a client for an invoice made without a job. An ID is never both.
 */
const ownedBy = (alias = "") =>
  `(${alias}job_id = $1::uuid OR (${alias}job_id IS NULL AND ${alias}customer_company_id = $1::uuid))`;

/** A payment with its reversal (if any) and the receipt date as plain text. */
const PAYMENT_COLUMNS = `p.payment_id, p.invoice_id, p.receipt_number, p.credit_id, p.batch_id, p.amount_minor,
  to_char(p.received_on, 'YYYY-MM-DD') AS received_on_text, p.method,
  p.reference, p.evidence_document_id, p.note, p.recorded_by, p.recorded_at,
  r.reason AS reversal_reason, r.reversed_by, r.reversed_at`;

/** The longest a jobs search may run (audit D2). */
const JOBS_LIST_TIMEOUT_MS = 20_000;

const UUID_PATTERN =
  "'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'";

/**
 * SQL to compare a uuid column with text parameter `$position` that may not be
 * a UUID. The column is compared as a uuid, so its index is used (`id::text =
 * $1` scanned the table), and a value that is not a UUID matches nothing
 * instead of failing the query.
 */
const uuidParam = (position: number) =>
  `CASE WHEN $${position}::text ~ ${UUID_PATTERN} THEN $${position}::uuid END`;

/** A YYYY-MM-DD date plus whole months, ending on the month's last day when shorter (as PostgreSQL does). */
export function addMonths(day: string, months: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(date, last));
  return target.toISOString().slice(0, 10);
}
@Injectable()
export class PostgresDatabaseService implements DatabasePort, OnModuleDestroy {
  constructor(@Inject(POSTGRES_POOL) private readonly pool: PostgresPool) {}

  async healthCheck(): Promise<DatabaseHealth> {
    try {
      await this.pool.query("SELECT 1");
      return { status: "ok", provider: "postgresql" };
    } catch {
      return { status: "error", provider: "postgresql" };
    }
  }

  async createQuoteRequest(
    request: Parameters<DatabasePort["createQuoteRequest"]>[0],
  ): Promise<QuoteRequestRecord> {
    await this.pool.query(
      `INSERT INTO app.quote_request
        (request_id, company_name, contact_name, email, message, created_at, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        request.id,
        request.companyName,
        request.contactName,
        request.email,
        request.message,
        request.createdAt,
        request.source,
      ],
    );
    const created = await this.findQuoteRequest(request.id);
    if (!created) {
      throw new Error("Created quote request could not be loaded");
    }
    return created;
  }

  async createEmailQuoteRequest(
    input: Parameters<DatabasePort["createEmailQuoteRequest"]>[0],
  ): Promise<{ request: QuoteRequestRecord; duplicate: boolean }> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const email = await client.query(
        `INSERT INTO app.inbound_email
          (message_id, from_email, from_name, to_address, subject, body_text,
           received_at, skipped_attachments)
         VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::jsonb)
         ON CONFLICT (message_id) DO NOTHING
         RETURNING email_id`,
        [
          input.email.messageId,
          input.email.fromEmail,
          input.email.fromName,
          input.email.toAddress,
          input.email.subject,
          input.email.bodyText,
          input.email.receivedAt,
          JSON.stringify(input.skipped),
        ],
      );
      if (email.rows.length === 0) {
        // The same email was delivered twice: the first one is the request.
        await client.query("ROLLBACK");
        const existing = await this.findQuoteRequestByMessageId(
          input.email.messageId,
        );
        if (!existing)
          throw new Error("The email's request could not be found");
        return { request: existing, duplicate: true };
      }
      const emailId = String(email.rows[0].email_id);
      await client.query(
        `INSERT INTO app.quote_request
          (request_id, company_name, contact_name, email, message, inbound_email_id, source, mailbox)
         VALUES ($1::uuid, $2, $3, $4, $5, $6::uuid, $7, $8)`,
        [
          input.request.id,
          input.request.companyName,
          input.request.contactName,
          input.email.fromEmail,
          input.request.message,
          emailId,
          input.request.source,
          input.request.mailbox,
        ],
      );
      for (const attachment of input.attachments) {
        await client.query(
          `INSERT INTO app.inbound_email_attachment
            (email_id, filename, content_type, size_bytes, sha256, object_key)
           VALUES ($1::uuid, $2, $3, $4, $5, $6)`,
          [
            emailId,
            attachment.filename,
            attachment.contentType,
            attachment.sizeBytes,
            attachment.sha256,
            attachment.objectKey,
          ],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    const created = await this.findQuoteRequest(input.request.id);
    if (!created) throw new Error("Created quote request could not be loaded");
    return { request: created, duplicate: false };
  }

  async findQuoteRequestByMessageId(
    messageId: string,
  ): Promise<QuoteRequestRecord | null> {
    const result = await this.pool.query(
      `${quoteRequestSelect}
       WHERE email.message_id = $1`,
      [messageId],
    );
    return result.rows[0] ? this.toQuoteRequest(result.rows[0]) : null;
  }

  async findRequestEmailMessageId(requestId: string): Promise<string | null> {
    const result = await this.pool.query(
      `SELECT email.message_id FROM app.quote_request AS request
       JOIN app.inbound_email AS email ON email.email_id = request.inbound_email_id
       WHERE request.request_id = $1::uuid`,
      [requestId],
    );
    const id = result.rows[0]?.message_id as string | undefined;
    // An ID made from the content (no Message-ID header) is not a real one.
    if (!id || id.startsWith("generated:")) return null;
    return id.startsWith("<") ? id : `<${id}>`;
  }

  async completeEmailReading(
    requestId: string,
    outcome: Parameters<DatabasePort["completeEmailReading"]>[1],
  ): Promise<QuoteRequestRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const email = await client.query(
        `UPDATE app.inbound_email AS email
         SET extraction_status = $2, extraction_error = $3, extraction_model = $4
         FROM app.quote_request AS request
         WHERE request.request_id = ${uuidParam(1)}
           AND request.inbound_email_id = email.email_id
         RETURNING request.reviewed_at`,
        [
          requestId,
          outcome.status,
          outcome.status === "failed" ? outcome.error : null,
          outcome.model,
        ],
      );
      if (email.rows.length === 0) {
        await client.query("ROLLBACK");
        return null;
      }
      // What a person has already checked is never overwritten by a late reading.
      if (outcome.status === "done" && email.rows[0].reviewed_at === null) {
        await client.query(
          `UPDATE app.quote_request
           SET details = $2::jsonb,
               company_name = COALESCE($3, company_name),
               contact_name = COALESCE($4, contact_name)
           WHERE request_id = ${uuidParam(1)}`,
          [
            requestId,
            JSON.stringify(outcome.details),
            outcome.companyName,
            outcome.contactName,
          ],
        );
      }
      if (outcome.status === "done") {
        await client.query(
          `UPDATE app.quote_request SET kind = $2 WHERE request_id = ${uuidParam(1)}`,
          [requestId, outcome.kind],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.findQuoteRequest(requestId);
  }

  async beginEmailReading(
    requestId: string,
  ): Promise<EmailToRead | "not_found" | "not_email" | "reviewed"> {
    const found = await this.pool.query(
      `SELECT request.request_id, request.reviewed_at, email.email_id,
              email.from_name, email.from_email, email.subject, email.body_text
       FROM app.quote_request AS request
       LEFT JOIN app.inbound_email AS email ON email.email_id = request.inbound_email_id
       WHERE request.request_id = ${uuidParam(1)}`,
      [requestId],
    );
    const row = found.rows[0];
    if (!row) return "not_found";
    if (row.email_id === null) return "not_email";
    if (row.reviewed_at !== null) return "reviewed";
    await this.pool.query(
      `UPDATE app.inbound_email
       SET extraction_status = 'pending', extraction_error = NULL, extraction_model = NULL
       WHERE email_id = $1::uuid`,
      [row.email_id],
    );
    return {
      requestId: String(row.request_id),
      fromName: row.from_name === null ? null : String(row.from_name),
      fromEmail: String(row.from_email),
      subject: String(row.subject),
      bodyText: String(row.body_text),
    };
  }

  async findInboundEmailBody(requestId: string): Promise<string | null> {
    const result = await this.pool.query(
      `SELECT email.body_text
       FROM app.quote_request AS request
       JOIN app.inbound_email AS email ON email.email_id = request.inbound_email_id
       WHERE request.request_id = ${uuidParam(1)}`,
      [requestId],
    );
    return result.rows[0] ? String(result.rows[0].body_text) : null;
  }

  async addAssistantNotes(requestId: string, notes: string[]): Promise<void> {
    if (notes.length === 0) return;
    await this.pool.query(
      `UPDATE app.quote_request
       SET assistant_notes = assistant_notes || $2::jsonb
       WHERE request_id = ${uuidParam(1)}`,
      [requestId, JSON.stringify(notes)],
    );
  }

  async setRequestEscalation(
    requestId: string,
    reason: string | null,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE app.quote_request
       SET escalated_at = CASE WHEN $2::text IS NULL THEN NULL ELSE clock_timestamp() END,
           escalation_reason = $2
       WHERE request_id = ${uuidParam(1)}`,
      [requestId, reason === null ? null : reason.slice(0, 1000)],
    );
  }

  async moveRequestMailbox(
    requestId: string,
    mailbox: RequestMailbox,
  ): Promise<QuoteRequestRecord | null> {
    const moved = await this.pool.query(
      `UPDATE app.quote_request
       SET mailbox = $2,
           kind = CASE WHEN $2 = 'quotes' THEN 'quote' ELSE 'inquiry' END
       WHERE request_id = ${uuidParam(1)}
       RETURNING request_id`,
      [requestId, mailbox],
    );
    return moved.rows.length ? this.findQuoteRequest(requestId) : null;
  }

  async listKnowledgeEntries(): Promise<KnowledgeEntryRecord[]> {
    const result = await this.pool.query(
      `SELECT entry_id, title, answer, updated_at, updated_by, needs_review
       FROM app.knowledge_entry
       ORDER BY lower(title), entry_id`,
    );
    return result.rows.map((row) => this.toKnowledgeEntry(row));
  }

  async createKnowledgeEntry(entry: {
    title: string;
    answer: string;
    updatedBy: string;
  }): Promise<KnowledgeEntryRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.knowledge_entry (title, answer, updated_by)
       VALUES ($1, $2, $3::uuid)
       RETURNING entry_id, title, answer, updated_at, updated_by, needs_review`,
      [entry.title, entry.answer, entry.updatedBy],
    );
    return this.toKnowledgeEntry(result.rows[0]);
  }

  async updateKnowledgeEntry(
    id: string,
    entry: { title: string; answer: string; updatedBy: string },
  ): Promise<KnowledgeEntryRecord | null> {
    const result = await this.pool.query(
      `UPDATE app.knowledge_entry
       SET title = $2, answer = $3, updated_by = $4::uuid, updated_at = clock_timestamp(),
           needs_review = false
       WHERE entry_id = ${uuidParam(1)}
       RETURNING entry_id, title, answer, updated_at, updated_by, needs_review`,
      [id, entry.title, entry.answer, entry.updatedBy],
    );
    return result.rows[0] ? this.toKnowledgeEntry(result.rows[0]) : null;
  }

  async deleteKnowledgeEntry(id: string): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM app.knowledge_entry WHERE entry_id = ${uuidParam(1)}`,
      [id],
    );
    return (result.rowCount ?? 0) > 0;
  }

  private toKnowledgeEntry(row: Record<string, unknown>): KnowledgeEntryRecord {
    return {
      id: String(row.entry_id),
      title: String(row.title),
      answer: String(row.answer),
      updatedAt: this.toIsoString(row.updated_at),
      updatedBy: row.updated_by === null ? null : String(row.updated_by),
      needsReview: row.needs_review === true,
    };
  }

  async markKnowledgeEntryReviewed(
    id: string,
    reviewedBy: string,
  ): Promise<KnowledgeEntryRecord | null> {
    const result = await this.pool.query(
      `UPDATE app.knowledge_entry
       SET needs_review = false, updated_by = $2::uuid, updated_at = clock_timestamp()
       WHERE entry_id = ${uuidParam(1)}
       RETURNING entry_id, title, answer, updated_at, updated_by, needs_review`,
      [id, reviewedBy],
    );
    return result.rows[0] ? this.toKnowledgeEntry(result.rows[0]) : null;
  }

  async saveRequestReply(
    requestId: string,
    reply: Parameters<DatabasePort["saveRequestReply"]>[1],
  ): Promise<QuoteRequestRecord | "not_found" | "sent"> {
    const updated = await this.pool.query(
      `UPDATE app.quote_request
       SET reply_subject = $2, reply_body = $3, reply_model = $4,
           reply_drafted_at = CASE WHEN $4::text IS NULL THEN reply_drafted_at ELSE clock_timestamp() END,
           reply_sources = COALESCE($5::jsonb, reply_sources)
       WHERE request_id = ${uuidParam(1)} AND reply_sent_at IS NULL
       RETURNING request_id`,
      [
        requestId,
        reply.subject,
        reply.body,
        reply.model,
        reply.sources ? JSON.stringify(reply.sources) : null,
      ],
    );
    if (updated.rows.length === 0) {
      const exists = await this.pool.query(
        `SELECT 1 FROM app.quote_request WHERE request_id = ${uuidParam(1)}`,
        [requestId],
      );
      return exists.rows.length > 0 ? "sent" : "not_found";
    }
    return (await this.findQuoteRequest(requestId))!;
  }

  async listRequestReplies(requestId: string): Promise<SentReplyRecord[]> {
    // The first reply's key is email-reply:<id>; later ones add :<uuid>.
    const result = await this.pool.query(
      `SELECT notification.notification_id, notification.subject,
              notification.body, notification.created_by,
              notification.created_at, author.email AS author_email,
              NULLIF(btrim(author.raw_user_meta_data->>'full_name'), '') AS author_name,
              delivery.status
       FROM app.notification
       LEFT JOIN auth.users AS author ON author.id = notification.created_by
       LEFT JOIN app.notification_delivery AS delivery
         ON delivery.notification_id = notification.notification_id
        AND delivery.channel = 'email'
       WHERE notification.dedupe_key = 'email-reply:' || $1
          OR notification.dedupe_key LIKE 'email-reply:' || $1 || ':%'
       ORDER BY notification.created_at, notification.notification_id`,
      [requestId],
    );
    return result.rows.map((row) => ({
      id: String(row.notification_id),
      subject: String(row.subject),
      body: String(row.body),
      sentBy: row.created_by ? String(row.created_by) : null,
      sentByName: row.author_email
        ? staffDisplayName({
            name: row.author_name ? String(row.author_name) : null,
            email: String(row.author_email),
          })
        : null,
      createdAt: this.toIsoString(row.created_at),
      status: (row.status ?? null) as SentReplyRecord["status"],
    }));
  }

  async markRequestReplySent(
    requestId: string,
    sent: {
      subject: string;
      body: string;
      sentBy: string | null;
      notificationId: string;
    },
  ): Promise<QuoteRequestRecord | "sent"> {
    const updated = await this.pool.query(
      `UPDATE app.quote_request
       SET reply_subject = $2, reply_body = $3, reply_sent_at = clock_timestamp(),
           reply_sent_by = $4::uuid, reply_notification_id = $5::uuid,
           reply_sent_by_assistant = $4::uuid IS NULL
       WHERE request_id = ${uuidParam(1)} AND reply_sent_at IS NULL
       RETURNING request_id`,
      [requestId, sent.subject, sent.body, sent.sentBy, sent.notificationId],
    );
    if (updated.rows.length === 0) return "sent";
    return (await this.findQuoteRequest(requestId))!;
  }

  async saveRequestDetails(
    requestId: string,
    details: RequestDetails,
    reviewedBy: string,
  ): Promise<QuoteRequestRecord | "not_found" | "not_email"> {
    const updated = await this.pool.query(
      `UPDATE app.quote_request
       SET details = $2::jsonb, reviewed_at = clock_timestamp(), reviewed_by = $3::uuid
       WHERE request_id = ${uuidParam(1)} AND inbound_email_id IS NOT NULL
       RETURNING request_id`,
      [requestId, JSON.stringify(details), reviewedBy],
    );
    if (updated.rows.length === 0) {
      const exists = await this.pool.query(
        `SELECT 1 FROM app.quote_request WHERE request_id = ${uuidParam(1)}`,
        [requestId],
      );
      return exists.rows.length > 0 ? "not_email" : "not_found";
    }
    return (await this.findQuoteRequest(requestId))!;
  }

  async findRequestAttachment(
    requestId: string,
    attachmentId: string,
  ): Promise<{ filename: string; objectKey: string } | null> {
    const result = await this.pool.query(
      `SELECT attachment.filename, attachment.object_key
       FROM app.inbound_email_attachment AS attachment
       JOIN app.quote_request AS request ON request.inbound_email_id = attachment.email_id
       WHERE request.request_id = ${uuidParam(1)} AND attachment.attachment_id = ${uuidParam(2)}`,
      [requestId, attachmentId],
    );
    const row = result.rows[0];
    return row
      ? { filename: String(row.filename), objectKey: String(row.object_key) }
      : null;
  }

  async findCustomerByContactEmail(
    email: string,
  ): Promise<{ id: string; companyName: string } | null> {
    const result = await this.pool.query(
      `SELECT company.company_id, company.company_name
       FROM app.customer_contact AS contact
       JOIN app.customer_company AS company ON company.company_id = contact.company_id
       WHERE lower(contact.email) = lower($1)
       ORDER BY company.created_at, company.company_id
       LIMIT 1`,
      [email],
    );
    const row = result.rows[0];
    return row
      ? { id: String(row.company_id), companyName: String(row.company_name) }
      : null;
  }

  async listQuoteRequests(
    customerCompanyId?: string,
    allowedCompanyIds?: string[],
    mailbox: RequestMailbox = "quotes",
  ): Promise<QuoteRequestRecord[]> {
    if (allowedCompanyIds?.length === 0) return [];
    const result = await this.pool.query(
      `${quoteRequestSelect}
       WHERE ($1::text IS NULL OR request.customer_company_id = ${uuidParam(1)})
         AND ($2::uuid[] IS NULL OR request.customer_company_id = ANY($2::uuid[]))
         AND request.mailbox = $3
       ORDER BY request.created_at DESC, request.request_id DESC`,
      [customerCompanyId ?? null, allowedCompanyIds ?? null, mailbox],
    );
    return result.rows.map((row) => this.toQuoteRequest(row));
  }

  async findQuoteRequest(
    id: string,
    allowedCompanyIds?: string[],
  ): Promise<QuoteRequestRecord | null> {
    if (allowedCompanyIds?.length === 0) return null;
    const result = await this.pool.query(
      `${quoteRequestSelect}
       WHERE request.request_id = ${uuidParam(1)}
         AND ($2::uuid[] IS NULL OR request.customer_company_id = ANY($2::uuid[]))`,
      [id, allowedCompanyIds ?? null],
    );
    return result.rows[0] ? this.toQuoteRequest(result.rows[0]) : null;
  }

  async linkQuoteRequestToCustomer(
    requestId: string,
    customerCompanyId: string,
  ): Promise<QuoteRequestRecord | null> {
    const result = await this.pool.query(
      `UPDATE app.quote_request
       SET customer_company_id = $2::uuid
       WHERE request_id = ${uuidParam(1)}`,
      [requestId, customerCompanyId],
    );
    if (result.rowCount === 0) {
      return null;
    }
    return this.findQuoteRequest(requestId);
  }

  async createCustomer(
    customer: CustomerCompanyRecord,
  ): Promise<CustomerCompanyRecord> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO app.customer_company
          (company_id, company_name, trading_name, registration_number,
           tax_number, phone, company_email, website, business_address,
           billing_address, country, created_at)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING customer_number`,
        [
          customer.id,
          customer.companyName,
          customer.tradingName,
          customer.registrationNumber,
          customer.taxNumber,
          customer.phone,
          customer.companyEmail,
          customer.website,
          customer.businessAddress,
          customer.billingAddress,
          customer.country,
          customer.createdAt,
        ],
      );
      customer.customerNumber = String(inserted.rows[0].customer_number);
      for (const contact of customer.contacts) {
        await client.query(
          `INSERT INTO app.customer_contact
            (contact_id, company_id, contact_name, role, email, phone, notify,
             is_primary, created_at)
           VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9)`,
          [
            contact.id,
            customer.id,
            contact.name,
            contact.role,
            contact.email,
            contact.phone ?? null,
            contact.notify ?? true,
            contact.isPrimary ?? false,
            contact.createdAt,
          ],
        );
      }
      await client.query("COMMIT");
      return customer;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async addCustomerContact(
    companyId: string,
    contact: CustomerContactRecord,
  ): Promise<CustomerContactRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const company = await client.query(
        `SELECT 1 FROM app.customer_company WHERE company_id = $1::uuid FOR UPDATE`,
        [companyId],
      );
      if (company.rows.length === 0) {
        await client.query("ROLLBACK");
        return null;
      }
      if (contact.isPrimary) {
        await client.query(
          `UPDATE app.customer_contact SET is_primary = false
           WHERE company_id = $1::uuid AND is_primary`,
          [companyId],
        );
      }
      const inserted = await client.query(
        `INSERT INTO app.customer_contact
          (contact_id, company_id, contact_name, role, email, phone, notify,
           is_primary, created_at)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          contact.id,
          companyId,
          contact.name,
          contact.role,
          contact.email,
          contact.phone ?? null,
          contact.notify ?? true,
          contact.isPrimary,
          contact.createdAt,
        ],
      );
      await client.query("COMMIT");
      return this.mapContact(inserted.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async updateCustomer(
    companyId: string,
    update: CustomerCompanyUpdate,
  ): Promise<CustomerCompanyRecord | null> {
    const result = await this.pool.query(
      `UPDATE app.customer_company
       SET company_name = $2, trading_name = $3, registration_number = $4,
           tax_number = $5, phone = $6, company_email = $7, website = $8,
           business_address = $9, billing_address = $10, country = $11
       WHERE company_id = $1::uuid`,
      [
        companyId,
        update.companyName,
        update.tradingName,
        update.registrationNumber,
        update.taxNumber,
        update.phone,
        update.companyEmail,
        update.website,
        update.businessAddress,
        update.billingAddress,
        update.country,
      ],
    );
    if (result.rowCount === 0) return null;
    return this.findCustomer(companyId);
  }

  async updateCustomerContact(
    companyId: string,
    contactId: string,
    update: CustomerContactUpdate,
  ): Promise<CustomerContactRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const company = await client.query(
        `SELECT 1 FROM app.customer_company WHERE company_id = $1::uuid FOR UPDATE`,
        [companyId],
      );
      if (company.rows.length === 0) {
        await client.query("ROLLBACK");
        return null;
      }
      if (update.isPrimary) {
        await client.query(
          `UPDATE app.customer_contact SET is_primary = false
           WHERE company_id = $1::uuid AND is_primary`,
          [companyId],
        );
      }
      const updated = await client.query(
        `UPDATE app.customer_contact
         SET contact_name = COALESCE($3, contact_name),
             role = CASE WHEN $4::boolean THEN $5 ELSE role END,
             email = COALESCE($6, email),
             phone = CASE WHEN $7::boolean THEN $8 ELSE phone END,
             notify = COALESCE($9::boolean, notify),
             is_primary = CASE WHEN $10::boolean THEN $11 ELSE is_primary END
         WHERE contact_id = $2::uuid AND company_id = $1::uuid
         RETURNING *`,
        [
          companyId,
          contactId,
          update.name,
          Object.hasOwn(update, "role"),
          update.role,
          update.email,
          Object.hasOwn(update, "phone"),
          update.phone,
          update.notify,
          Object.hasOwn(update, "isPrimary"),
          update.isPrimary,
        ],
      );
      if (!updated.rows[0]) {
        await client.query("ROLLBACK");
        return null;
      }
      await client.query("COMMIT");
      return this.mapContact(updated.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private mapContact(row: Record<string, unknown>): CustomerContactRecord {
    return {
      id: String(row.contact_id),
      name: String(row.contact_name),
      role: row.role ? String(row.role) : null,
      email: String(row.email),
      isPrimary: row.is_primary === true,
      phone: row.phone ? String(row.phone) : null,
      notify: row.notify !== false,
      createdAt: this.toIsoString(row.created_at),
    };
  }

  async listCustomers(
    search: string,
    companyIds?: string[],
  ): Promise<CustomerCompanyRecord[]> {
    if (companyIds?.length === 0) return [];
    const result = await this.pool.query(
      `${customerSelect}
       WHERE ($1 = ''
       OR strpos(lower(company.company_name), lower($1)) > 0
         OR strpos(lower(company.customer_number), lower($1)) > 0
         OR strpos(lower(COALESCE(company.trading_name, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(company.registration_number, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(company.tax_number, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(company.phone, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(company.company_email, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(company.website, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(company.business_address, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(company.billing_address, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(company.country, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(contact.role, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(contact.contact_name, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(contact.email, '')), lower($1)) > 0
         OR strpos(lower(COALESCE(contact.phone, '')), lower($1)) > 0)
         AND ($2::uuid[] IS NULL OR company.company_id = ANY($2::uuid[]))
       ORDER BY company.company_name, company.created_at, contact.contact_name`,
      [search, companyIds ?? null],
    );
    return this.groupCustomers(result.rows);
  }

  async findCustomer(
    id: string,
    companyIds?: string[],
  ): Promise<CustomerCompanyRecord | null> {
    if (companyIds?.length === 0) return null;
    const result = await this.pool.query(
      `${customerSelect}
       WHERE company.company_id = ${uuidParam(1)}
         AND ($2::uuid[] IS NULL OR company.company_id = ANY($2::uuid[]))
       ORDER BY contact.contact_name`,
      [id, companyIds ?? null],
    );
    return this.groupCustomers(result.rows)[0] ?? null;
  }

  async createJob(
    input: {
      customerCompanyId: string;
      serviceLine: ServiceLine;
      quoteRequestId: string | null;
    },
    openedBy: string,
    year: number,
  ): Promise<JobRecord> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const allocated = await client.query(
        "SELECT app.allocate_job_number($1, $2) AS file_number",
        [input.serviceLine, year],
      );
      const inserted = await client.query(
        `INSERT INTO app.job
          (file_number, service_line, customer_company_id, quote_request_id, opened_by)
         VALUES ($1, $2, $3::uuid, $4::uuid, $5::uuid)
         RETURNING job_id`,
        [
          String(allocated.rows[0].file_number),
          input.serviceLine,
          input.customerCompanyId,
          input.quoteRequestId,
          openedBy,
        ],
      );
      const created = await client.query(
        `${jobSelect} WHERE job.job_id = $1::uuid`,
        [String(inserted.rows[0].job_id)],
      );
      await client.query("COMMIT");
      return this.mapJob(created.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Runs one query that must finish within `milliseconds`, so a runaway search
   * cannot hold one of the few pooled connections. The limit is set inside a
   * transaction (`SET LOCAL`), which also works behind a transaction-mode pooler.
   */
  async queryWithTimeout(
    sql: string,
    params: unknown[],
    milliseconds: number,
  ): Promise<PostgresQueryResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `SET LOCAL statement_timeout = ${Math.trunc(milliseconds)}`,
      );
      const result = await client.query(sql, params);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listJobs(
    search: string,
    scope: JobScope,
    filter: JobListFilter = {},
  ): Promise<JobListRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    // Dates are Ghana days; Ghana keeps UTC all year.
    const result = await this.queryWithTimeout(
      `SELECT listed.*, eta.eta_at AS current_eta_at, lead.user_id AS lead_user_id
       FROM (
       ${jobSelect}
       WHERE ($1 = ''
         OR strpos(lower(job.file_number), lower($1)) > 0
         OR strpos(lower(company.company_name), lower($1)) > 0
         OR EXISTS (
           SELECT 1 FROM app.shipment_reference AS reference
           WHERE reference.job_id = job.job_id AND reference.removed_at IS NULL
             AND (strpos(lower(reference.reference_value), lower($1)) > 0
               OR strpos(lower(COALESCE(reference.seal_number, '')), lower($1)) > 0))
         OR strpos(to_char(job.opened_at, 'YYYY-MM-DD'), $1) > 0
         OR EXISTS (
           SELECT 1 FROM app.document AS document
           LEFT JOIN app.document_version AS version
             ON version.document_id = document.document_id
           WHERE document.job_id = job.job_id
             AND (strpos(lower(replace(document.document_type, '_', ' ')), lower($1)) > 0
               OR strpos(lower(COALESCE(version.original_filename, '')), lower($1)) > 0
               OR strpos(to_char(document.created_at, 'YYYY-MM-DD'), $1) > 0))
         OR EXISTS (
           SELECT 1 FROM app.job_party AS party
           WHERE party.job_id = job.job_id AND party.removed_at IS NULL
             AND strpos(lower(party.party_name), lower($1)) > 0)
         OR ($2::uuid[] IS NULL AND EXISTS (
           SELECT 1 FROM app.job_correspondence AS entry
           WHERE entry.job_id = job.job_id
             AND (strpos(lower(entry.body), lower($1)) > 0
               OR strpos(lower(COALESCE(entry.subject, '')), lower($1)) > 0
               OR strpos(lower(COALESCE(entry.counterparty, '')), lower($1)) > 0))))
         AND ($2::uuid[] IS NULL OR job.customer_company_id = ANY($2::uuid[]))
         AND ($3::text[] IS NULL OR job.service_line = ANY($3::text[]))
         AND ($4::text[] IS NULL OR job.status = ANY($4::text[]))
         AND ($5::text[] IS NULL OR job.service_line = ANY($5::text[]))
         AND ($6::uuid IS NULL OR job.customer_company_id = $6::uuid)
         AND ($7::date IS NULL OR (job.opened_at AT TIME ZONE 'UTC')::date >= $7::date)
         AND ($8::date IS NULL OR (job.opened_at AT TIME ZONE 'UTC')::date <= $8::date)
         AND ($9::date IS NULL
           OR job.status NOT IN ('closed', 'cancelled')
           OR (COALESCE(job.closed_at, job.opened_at) AT TIME ZONE 'UTC')::date >= $9::date)
         AND ($13::text IS NULL
           OR strpos(lower(COALESCE(job.vessel, '')), lower($13)) > 0)
         AND ($14::text IS NULL
           OR strpos(lower(COALESCE(job.port_of_loading, '')), lower($14)) > 0
           OR strpos(lower(COALESCE(job.port_of_discharge, '')), lower($14)) > 0)
       ) AS listed
       LEFT JOIN LATERAL (
         SELECT e.eta_at FROM app.eta_event e
         WHERE e.job_id = listed.job_id
         ORDER BY e.recorded_at DESC, e.eta_id DESC
         LIMIT 1
       ) AS eta ON true
       LEFT JOIN app.job_assignment AS lead
         ON lead.job_id = listed.job_id AND lead.kind = 'lead'
        AND lead.removed_at IS NULL
       WHERE ($10::date IS NULL OR (eta.eta_at AT TIME ZONE 'UTC')::date >= $10::date)
         AND ($11::date IS NULL OR (eta.eta_at AT TIME ZONE 'UTC')::date <= $11::date)
         AND ($12::uuid IS NULL OR EXISTS (
           SELECT 1 FROM app.job_assignment AS member
           WHERE member.job_id = listed.job_id AND member.user_id = $12::uuid
             AND member.removed_at IS NULL))
       ORDER BY listed.opened_at DESC, listed.file_number DESC`,
      [
        search,
        scope.companyIds ?? null,
        scope.serviceLines ?? null,
        filter.statuses ?? null,
        filter.serviceLines ?? null,
        filter.customerCompanyId ?? null,
        filter.openedFrom ?? null,
        filter.openedTo ?? null,
        filter.closedSince ?? null,
        filter.etaFrom ?? null,
        filter.etaTo ?? null,
        filter.assignedTo ?? null,
        filter.vessel ?? null,
        filter.port ?? null,
      ],
      JOBS_LIST_TIMEOUT_MS,
    );
    return result.rows.map((row) => ({
      ...this.mapJob(row),
      currentEtaAt: row.current_eta_at
        ? this.toIsoString(row.current_eta_at)
        : null,
      leadUserId: row.lead_user_id ? String(row.lead_user_id) : null,
    }));
  }

  async updateJobVoyage(
    jobId: string,
    voyage: {
      vessel: string | null;
      portOfLoading: string | null;
      portOfDischarge: string | null;
    },
  ): Promise<JobRecord | null> {
    await this.pool.query(
      `UPDATE app.job
       SET vessel = $2, port_of_loading = $3, port_of_discharge = $4
       WHERE job_id = $1::uuid`,
      [jobId, voyage.vessel, voyage.portOfLoading, voyage.portOfDischarge],
    );
    return this.findJob(jobId, {});
  }

  async updateJobReportDetails(
    jobId: string,
    details: {
      goodsDescription: string | null;
      remarks: string | null;
      expectedCompletionDate: string | null;
    },
  ): Promise<JobRecord | null> {
    await this.pool.query(
      `UPDATE app.job
       SET goods_description = $2, remarks = $3,
           expected_completion_date = $4::date
       WHERE job_id = $1::uuid`,
      [
        jobId,
        details.goodsDescription,
        details.remarks,
        details.expectedCompletionDate,
      ],
    );
    return this.findJob(jobId, {});
  }

  async updateJobEtd(
    jobId: string,
    etdAt: string | null,
  ): Promise<JobRecord | null> {
    await this.pool.query(
      `UPDATE app.job SET etd_at = $2::timestamptz WHERE job_id = $1::uuid`,
      [jobId, etdAt],
    );
    return this.findJob(jobId, {});
  }

  async findJob(id: string, scope: JobScope): Promise<JobRecord | null> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return null;
    }
    const result = await this.pool.query(
      `${jobSelect}
       WHERE job.job_id = $1::uuid
         AND ($2::uuid[] IS NULL OR job.customer_company_id = ANY($2::uuid[]))
         AND ($3::text[] IS NULL OR job.service_line = ANY($3::text[]))`,
      [id, scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    return result.rows[0] ? this.mapJob(result.rows[0]) : null;
  }

  async findJobByTrackingNumber(
    trackingNumber: string,
  ): Promise<JobRecord | null> {
    const result = await this.pool.query(
      `${jobSelect} WHERE job.tracking_number = $1`,
      [trackingNumber],
    );
    return result.rows[0] ? this.mapJob(result.rows[0]) : null;
  }

  private mapJob(row: Record<string, unknown>): JobRecord {
    return {
      id: String(row.job_id),
      fileNumber: String(row.file_number),
      trackingNumber: String(row.tracking_number),
      serviceLine: row.service_line as ServiceLine,
      customerCompanyId: String(row.customer_company_id),
      customerCompanyName: String(row.customer_company_name),
      quoteRequestId: row.quote_request_id
        ? String(row.quote_request_id)
        : null,
      quoteId: row.quote_id ? String(row.quote_id) : null,
      status: row.status as JobRecord["status"],
      openedBy: String(row.opened_by),
      openedAt: this.toIsoString(row.opened_at),
      closedAt: row.closed_at ? this.toIsoString(row.closed_at) : null,
      vessel: (row.vessel as string | null) ?? null,
      portOfLoading: (row.port_of_loading as string | null) ?? null,
      portOfDischarge: (row.port_of_discharge as string | null) ?? null,
      goodsDescription: (row.goods_description as string | null) ?? null,
      remarks: (row.remarks as string | null) ?? null,
      expectedCompletionDate:
        (row.expected_completion_date as string | null) ?? null,
      etdAt: row.etd_at ? this.toIsoString(row.etd_at) : null,
    };
  }

  async addJobParty(party: {
    jobId: string;
    role: PartyRole;
    name: string;
    details: string | null;
    createdBy: string;
  }): Promise<JobPartyRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.job_party (job_id, role, party_name, details, created_by)
       VALUES ($1::uuid, $2, $3, $4, $5::uuid) RETURNING *`,
      [party.jobId, party.role, party.name, party.details, party.createdBy],
    );
    return this.mapParty(result.rows[0]);
  }

  async listJobParties(jobId: string): Promise<JobPartyRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.job_party
       WHERE job_id = $1::uuid AND removed_at IS NULL
       ORDER BY created_at, party_id`,
      [jobId],
    );
    return result.rows.map((row) => this.mapParty(row));
  }

  async removeJobParty(
    jobId: string,
    partyId: string,
    removedBy: string,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE app.job_party SET removed_by = $3::uuid, removed_at = clock_timestamp()
       WHERE party_id = $2::uuid AND job_id = $1::uuid AND removed_at IS NULL
       RETURNING party_id`,
      [jobId, partyId, removedBy],
    );
    return result.rows.length > 0;
  }

  async listJobChecklist(jobIds: string[]): Promise<JobChecklistItemRecord[]> {
    if (jobIds.length === 0) return [];
    const result = await this.pool.query(
      `SELECT * FROM app.job_checklist_item WHERE job_id = ANY($1::uuid[])
       ORDER BY job_id, item_key`,
      [jobIds],
    );
    return result.rows.map((row) => this.mapChecklistItem(row));
  }

  async setJobChecklistItem(item: {
    jobId: string;
    itemKey: string;
    status: ChecklistStatus;
    updatedBy: string;
  }): Promise<JobChecklistItemRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.job_checklist_item (job_id, item_key, status, updated_by)
       VALUES ($1::uuid, $2, $3, $4::uuid)
       ON CONFLICT (job_id, item_key) DO UPDATE
       SET status = EXCLUDED.status, updated_by = EXCLUDED.updated_by,
           updated_at = clock_timestamp()
       RETURNING *`,
      [item.jobId, item.itemKey, item.status, item.updatedBy],
    );
    return this.mapChecklistItem(result.rows[0]);
  }

  private mapChecklistItem(
    row: Record<string, unknown>,
  ): JobChecklistItemRecord {
    return {
      jobId: row.job_id as string,
      itemKey: row.item_key as string,
      status: row.status as ChecklistStatus,
      updatedBy: row.updated_by as string,
      updatedAt: this.toIsoString(row.updated_at),
    };
  }

  async addShipmentReference(reference: {
    jobId: string;
    kind: ReferenceKind;
    value: string;
    sealNumber: string | null;
    parentReferenceId: string | null;
    createdBy: string;
  }): Promise<
    ShipmentReferenceRecord | "parent_invalid" | "duplicate_reference"
  > {
    try {
      const result = await this.pool.query(
        `INSERT INTO app.shipment_reference
          (job_id, kind, reference_value, seal_number, parent_reference_id, created_by)
         VALUES ($1::uuid, $2, $3, $4, $5::uuid, $6::uuid) RETURNING *`,
        [
          reference.jobId,
          reference.kind,
          reference.value,
          reference.sealNumber,
          reference.parentReferenceId,
          reference.createdBy,
        ],
      );
      return this.mapReference(result.rows[0]);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "23505") return "duplicate_reference";
      if ((error as Error).message?.includes("active master of the same job")) {
        return "parent_invalid";
      }
      throw error;
    }
  }

  async listShipmentReferences(
    jobId: string,
  ): Promise<ShipmentReferenceRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.shipment_reference
       WHERE job_id = $1::uuid AND removed_at IS NULL
       ORDER BY created_at, reference_id`,
      [jobId],
    );
    return result.rows.map((row) => this.mapReference(row));
  }

  async removeShipmentReference(
    jobId: string,
    referenceId: string,
    removedBy: string,
  ): Promise<boolean | "has_children"> {
    const children = await this.pool.query(
      `SELECT 1 FROM app.shipment_reference
       WHERE parent_reference_id = $1::uuid AND removed_at IS NULL`,
      [referenceId],
    );
    if (children.rows.length > 0) return "has_children";
    const result = await this.pool.query(
      `UPDATE app.shipment_reference
       SET removed_by = $3::uuid, removed_at = clock_timestamp()
       WHERE reference_id = $2::uuid AND job_id = $1::uuid AND removed_at IS NULL
       RETURNING reference_id`,
      [jobId, referenceId, removedBy],
    );
    return result.rows.length > 0;
  }

  private mapParty(row: Record<string, unknown>): JobPartyRecord {
    return {
      id: String(row.party_id),
      jobId: String(row.job_id),
      role: row.role as PartyRole,
      name: String(row.party_name),
      details: row.details ? String(row.details) : null,
      createdBy: String(row.created_by),
      createdAt: this.toIsoString(row.created_at),
    };
  }

  private mapReference(row: Record<string, unknown>): ShipmentReferenceRecord {
    return {
      id: String(row.reference_id),
      jobId: String(row.job_id),
      kind: row.kind as ReferenceKind,
      value: String(row.reference_value),
      sealNumber: row.seal_number ? String(row.seal_number) : null,
      parentReferenceId: row.parent_reference_id
        ? String(row.parent_reference_id)
        : null,
      createdBy: String(row.created_by),
      createdAt: this.toIsoString(row.created_at),
    };
  }

  async saveDocumentVersion(upload: {
    jobId: string;
    documentId: string | null;
    documentType: DocumentType;
    filename: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    objectKey: string;
    uploadedBy: string;
  }): Promise<DocumentRecord | "document_not_found"> {
    const documentId = await this.insertDocumentVersion(upload);
    if (documentId === "document_not_found") return documentId;
    const documents = await this.listDocuments(upload.jobId);
    return documents.find((document) => document.id === documentId)!;
  }

  private async insertDocumentVersion(upload: {
    jobId: string | null;
    companyId?: string | null;
    title?: string | null;
    documentId: string | null;
    documentType: DocumentType;
    filename: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    objectKey: string;
    uploadedBy: string;
  }): Promise<string> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      let documentId = upload.documentId;
      if (documentId) {
        const existing = await client.query(
          `SELECT document_id FROM app.document
           WHERE document_id = $1::uuid AND job_id = $2::uuid FOR UPDATE`,
          [documentId, upload.jobId],
        );
        if (existing.rows.length === 0) {
          await client.query("ROLLBACK");
          return "document_not_found";
        }
      } else {
        const created = await client.query(
          `INSERT INTO app.document (job_id, company_id, title, document_type, created_by)
           VALUES ($1::uuid, $2::uuid, $3, $4, $5::uuid) RETURNING document_id`,
          [
            upload.jobId,
            upload.companyId ?? null,
            upload.title ?? null,
            upload.documentType,
            upload.uploadedBy,
          ],
        );
        documentId = String(created.rows[0].document_id);
      }
      await client.query(
        `INSERT INTO app.document_version
          (document_id, version_number, original_filename, content_type,
           size_bytes, sha256, object_key, uploaded_by)
         VALUES ($1::uuid,
           (SELECT COALESCE(MAX(version_number), 0) + 1
            FROM app.document_version WHERE document_id = $1::uuid),
           $2, $3, $4, $5, $6, $7::uuid)`,
        [
          documentId,
          upload.filename,
          upload.contentType,
          upload.sizeBytes,
          upload.sha256,
          upload.objectKey,
          upload.uploadedBy,
        ],
      );
      await client.query("COMMIT");
      return documentId;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async saveLibraryDocument(upload: {
    jobId: string | null;
    companyId: string | null;
    title: string | null;
    documentType: DocumentType;
    filename: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    objectKey: string;
    uploadedBy: string;
  }): Promise<string> {
    return this.insertDocumentVersion({ ...upload, documentId: null });
  }

  async searchDocuments(
    query: {
      terms: string[];
      documentType: DocumentType | null;
      documentId: string | null;
    },
    scope: JobScope,
  ): Promise<LibraryDocumentRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT document.document_id, document.job_id, job.file_number,
              company.company_id, company.company_name, document.title,
              document.document_type, document.created_at,
              (SELECT count(*) FROM app.document_version AS counted
               WHERE counted.document_id = document.document_id) AS version_count,
              latest.*
       FROM app.document AS document
       LEFT JOIN app.job AS job ON job.job_id = document.job_id
       LEFT JOIN app.customer_company AS company
         ON company.company_id = COALESCE(job.customer_company_id, document.company_id)
       CROSS JOIN LATERAL (
         SELECT * FROM app.document_version AS newest
         WHERE newest.document_id = document.document_id
         ORDER BY newest.version_number DESC LIMIT 1
       ) AS latest
       CROSS JOIN LATERAL (
         SELECT lower(concat_ws(' ',
           document.title,
           replace(document.document_type, '_', ' '),
           job.file_number,
           company.company_name,
           to_char(latest.uploaded_at, 'YYYY-MM-DD'),
           (SELECT string_agg(named.original_filename, ' ')
            FROM app.document_version AS named
            WHERE named.document_id = document.document_id),
           (SELECT string_agg(reference.reference_value || ' ' || COALESCE(reference.seal_number, ''), ' ')
            FROM app.shipment_reference AS reference
            WHERE reference.job_id = document.job_id AND reference.removed_at IS NULL),
           (SELECT string_agg(party.party_name, ' ')
            FROM app.job_party AS party
            WHERE party.job_id = document.job_id AND party.removed_at IS NULL)
         )) AS text
       ) AS searchable
       WHERE NOT EXISTS (
           SELECT 1 FROM unnest($1::text[]) AS term
           WHERE strpos(searchable.text, term) = 0)
         AND ($2::text IS NULL OR document.document_type = $2)
         AND ($3::uuid IS NULL OR document.document_id = $3::uuid)
         AND NOT (document.document_type = ANY($6::text[]))
         AND (($4::uuid[] IS NULL AND $5::text[] IS NULL)
           OR ($4::uuid[] IS NOT NULL
               AND COALESCE(job.customer_company_id, document.company_id) = ANY($4::uuid[]))
           OR ($5::text[] IS NOT NULL
               AND (document.job_id IS NULL OR job.service_line = ANY($5::text[]))))
       ORDER BY latest.uploaded_at DESC, document.document_id
       LIMIT 200`,
      [
        query.terms,
        query.documentType,
        query.documentId,
        scope.companyIds ?? null,
        scope.serviceLines ?? null,
        scope.hiddenDocumentTypes ?? [],
      ],
    );
    return result.rows.map((row) => ({
      id: String(row.document_id),
      jobId: row.job_id ? String(row.job_id) : null,
      fileNumber: row.file_number ? String(row.file_number) : null,
      companyId: row.company_id ? String(row.company_id) : null,
      companyName: row.company_name ? String(row.company_name) : null,
      title: row.title ? String(row.title) : null,
      documentType: row.document_type as DocumentType,
      createdAt: this.toIsoString(row.created_at),
      versionCount: Number(row.version_count),
      latest: this.mapDocumentVersion(row),
    }));
  }

  async findDocumentVersionById(
    documentId: string,
    versionNumber?: number,
  ): Promise<StoredDocumentVersion | null> {
    const result = await this.pool.query(
      `SELECT * FROM app.document_version
       WHERE document_id = $1::uuid
         AND ($2::int IS NULL OR version_number = $2::int)
       ORDER BY version_number DESC LIMIT 1`,
      [documentId, versionNumber ?? null],
    );
    const row = result.rows[0];
    return row
      ? {
          ...this.mapDocumentVersion(row),
          objectKey: String(row.object_key),
          documentId: String(row.document_id),
        }
      : null;
  }

  async listDocuments(jobId: string): Promise<DocumentRecord[]> {
    const documents = await this.pool.query(
      `SELECT * FROM app.document WHERE job_id = $1::uuid ORDER BY created_at, document_id`,
      [jobId],
    );
    const versions = await this.pool.query(
      `SELECT version.* FROM app.document_version AS version
       JOIN app.document AS document ON document.document_id = version.document_id
       WHERE document.job_id = $1::uuid
       ORDER BY version.document_id, version.version_number`,
      [jobId],
    );
    return documents.rows.map((row) => ({
      id: String(row.document_id),
      jobId: String(row.job_id),
      documentType: row.document_type as DocumentType,
      createdBy: String(row.created_by),
      createdAt: this.toIsoString(row.created_at),
      versions: versions.rows
        .filter((version) => version.document_id === row.document_id)
        .map((version) => this.mapDocumentVersion(version)),
    }));
  }

  async findDocumentVersion(
    jobId: string,
    documentId: string,
    versionNumber?: number,
  ): Promise<StoredDocumentVersion | null> {
    const result = await this.pool.query(
      `SELECT version.* FROM app.document_version AS version
       JOIN app.document AS document ON document.document_id = version.document_id
       WHERE document.document_id = $1::uuid AND document.job_id = $2::uuid
         AND ($3::int IS NULL OR version.version_number = $3::int)
       ORDER BY version.version_number DESC LIMIT 1`,
      [documentId, jobId, versionNumber ?? null],
    );
    const row = result.rows[0];
    return row
      ? {
          ...this.mapDocumentVersion(row),
          objectKey: String(row.object_key),
          documentId: String(row.document_id),
        }
      : null;
  }

  private mapDocumentVersion(
    row: Record<string, unknown>,
  ): DocumentVersionRecord {
    return {
      id: String(row.version_id),
      versionNumber: Number(row.version_number),
      filename: String(row.original_filename),
      contentType: String(row.content_type),
      sizeBytes: Number(row.size_bytes),
      sha256: String(row.sha256),
      uploadedBy: String(row.uploaded_by),
      uploadedAt: this.toIsoString(row.uploaded_at),
    };
  }

  async changeJobStatus(change: {
    jobId: string;
    from: JobStatus;
    to: JobStatus;
    reason: string | null;
    changedBy: string;
  }): Promise<JobRecord | "status_changed"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query(
        `UPDATE app.job
         SET status = $3,
             closed_at = CASE WHEN $3 IN ('closed', 'cancelled') THEN now() ELSE NULL END
         WHERE job_id = $1::uuid AND status = $2
         RETURNING job_id`,
        [change.jobId, change.from, change.to],
      );
      if (updated.rows.length === 0) {
        await client.query("ROLLBACK");
        return "status_changed";
      }
      await client.query(
        `INSERT INTO app.job_status_history
          (job_id, from_status, to_status, reason, changed_by)
         VALUES ($1::uuid, $2, $3, $4, $5::uuid)`,
        [change.jobId, change.from, change.to, change.reason, change.changedBy],
      );
      const job = await client.query(
        `${jobSelect} WHERE job.job_id = $1::uuid`,
        [change.jobId],
      );
      await client.query("COMMIT");
      return this.mapJob(job.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listJobStatusHistory(jobId: string): Promise<JobStatusChangeRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.job_status_history
       WHERE job_id = $1::uuid ORDER BY changed_at, history_id`,
      [jobId],
    );
    return result.rows.map((row) => ({
      id: String(row.history_id),
      jobId: String(row.job_id),
      fromStatus: row.from_status as JobStatus,
      toStatus: row.to_status as JobStatus,
      reason: row.reason ? String(row.reason) : null,
      changedBy: String(row.changed_by),
      changedAt: this.toIsoString(row.changed_at),
    }));
  }

  async appendMilestoneEvent(event: {
    jobId: string;
    milestoneKey: string;
    occurredAt: string;
    recordedBy: string;
    note: string | null;
    correctionOf: string | null;
  }): Promise<MilestoneEventRecord | "correction_target_not_found"> {
    if (event.correctionOf) {
      const target = await this.pool.query(
        `SELECT 1 FROM app.milestone_event
         WHERE event_id = $1::uuid AND job_id = $2::uuid`,
        [event.correctionOf, event.jobId],
      );
      if (target.rows.length === 0) return "correction_target_not_found";
    }
    const result = await this.pool.query(
      `INSERT INTO app.milestone_event
        (job_id, milestone_key, occurred_at, recorded_by, note, correction_of)
       VALUES ($1::uuid, $2, $3::timestamptz, $4::uuid, $5, $6::uuid)
       RETURNING *`,
      [
        event.jobId,
        event.milestoneKey,
        event.occurredAt,
        event.recordedBy,
        event.note,
        event.correctionOf,
      ],
    );
    return this.mapMilestoneEvent(result.rows[0]);
  }

  async listMilestoneEvents(jobId: string): Promise<MilestoneEventRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.milestone_event
       WHERE job_id = $1::uuid ORDER BY occurred_at, recorded_at, event_id`,
      [jobId],
    );
    return result.rows.map((row) => this.mapMilestoneEvent(row));
  }

  private mapMilestoneEvent(
    row: Record<string, unknown>,
  ): MilestoneEventRecord {
    return {
      id: String(row.event_id),
      jobId: String(row.job_id),
      milestoneKey: String(row.milestone_key),
      occurredAt: this.toIsoString(row.occurred_at),
      recordedAt: this.toIsoString(row.recorded_at),
      recordedBy: String(row.recorded_by),
      source: row.source as MilestoneEventRecord["source"],
      note: row.note ? String(row.note) : null,
      correctionOf: row.correction_of ? String(row.correction_of) : null,
    };
  }

  async appendEtaEvent(event: {
    jobId: string;
    etaAt: string;
    source: string;
    note: string | null;
    recordedBy: string;
    correctionOf: string | null;
  }): Promise<EtaEventRecord | "correction_target_not_found"> {
    if (event.correctionOf) {
      const target = await this.pool.query(
        `SELECT 1 FROM app.eta_event
         WHERE eta_id = $1::uuid AND job_id = $2::uuid`,
        [event.correctionOf, event.jobId],
      );
      if (target.rows.length === 0) return "correction_target_not_found";
    }
    const result = await this.pool.query(
      `INSERT INTO app.eta_event
        (job_id, eta_at, source, note, recorded_by, correction_of)
       VALUES ($1::uuid, $2::timestamptz, $3, $4, $5::uuid, $6::uuid)
       RETURNING *`,
      [
        event.jobId,
        event.etaAt,
        event.source,
        event.note,
        event.recordedBy,
        event.correctionOf,
      ],
    );
    return this.mapEtaEvent(result.rows[0]);
  }

  async listEtaEvents(jobId: string): Promise<EtaEventRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.eta_event
       WHERE job_id = $1::uuid ORDER BY recorded_at, eta_id`,
      [jobId],
    );
    return result.rows.map((row) => this.mapEtaEvent(row));
  }

  private mapEtaEvent(row: Record<string, unknown>): EtaEventRecord {
    return {
      id: String(row.eta_id),
      jobId: String(row.job_id),
      etaAt: this.toIsoString(row.eta_at),
      source: String(row.source),
      note: row.note ? String(row.note) : null,
      recordedAt: this.toIsoString(row.recorded_at),
      recordedBy: String(row.recorded_by),
      correctionOf: row.correction_of ? String(row.correction_of) : null,
    };
  }

  async createJobTask(task: {
    jobId: string | null;
    kind: TaskKind;
    title: string;
    details: string | null;
    assignedUserId: string | null;
    assignedRole: StaffRoleKey | null;
    dueDate: string | null;
    createdBy: string;
  }): Promise<JobTaskRecord> {
    const result = await this.pool.query(
      `WITH inserted AS (
         INSERT INTO app.job_task
           (job_id, kind, title, details, assigned_user_id, assigned_role,
            due_date, created_by)
         VALUES ($1::uuid, $2, $3, $4, $5::uuid, $6, $7::date, $8::uuid)
         RETURNING *)
       ${jobTaskSelect("inserted")}`,
      [
        task.jobId,
        task.kind,
        task.title,
        task.details,
        task.assignedUserId,
        task.assignedRole,
        task.dueDate,
        task.createdBy,
      ],
    );
    return this.mapJobTask(result.rows[0]);
  }

  async listJobTasks(
    filter: {
      jobId?: string;
      taskId?: string;
      assignedRole?: StaffRoleKey;
      assignedUserId?: string;
      open?: boolean;
      viewer?: { userId: string; seeAll: boolean };
    },
    scope: JobScope,
  ): Promise<JobTaskRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    // A to-do with no job is visible to its person, its creator and the super
    // admin only; job scope cannot apply to it. Without a viewer, none show.
    const result = await this.pool.query(
      `${jobTaskSelect("app.job_task")}
       WHERE ($1::uuid IS NULL OR task.job_id = $1::uuid)
         AND ($2::text IS NULL OR task.assigned_role = $2)
         AND ($3::uuid IS NULL OR task.assigned_user_id = $3::uuid)
         AND (NOT $4::boolean OR task.status = 'open')
         AND (task.job_id IS NULL
              OR (($5::uuid[] IS NULL OR job.customer_company_id = ANY($5::uuid[]))
                  AND ($6::text[] IS NULL OR job.service_line = ANY($6::text[]))))
         AND (task.job_id IS NOT NULL
              OR $7::boolean
              OR task.assigned_user_id = $8::uuid
              OR task.created_by = $8::uuid)
         AND ($9::uuid IS NULL OR task.task_id = $9::uuid)
       ORDER BY (task.status = 'done'), task.due_date NULLS LAST,
         task.created_at, task.task_id`,
      [
        filter.jobId ?? null,
        filter.assignedRole ?? null,
        filter.assignedUserId ?? null,
        filter.open ?? false,
        scope.companyIds ?? null,
        scope.serviceLines ?? null,
        filter.viewer?.seeAll ?? false,
        filter.viewer?.userId ?? null,
        filter.taskId ?? null,
      ],
    );
    return result.rows.map((row) => this.mapJobTask(row));
  }

  async completeJobTask(
    jobId: string | null,
    taskId: string,
    completedBy: string,
    note: string | null,
  ): Promise<JobTaskRecord | "not_found" | "already_done"> {
    const updated = await this.pool.query(
      `WITH updated AS (
         UPDATE app.job_task
         SET status = 'done', completed_at = clock_timestamp(),
             completed_by = $3::uuid, completion_note = $4
         WHERE task_id = $2::uuid AND job_id IS NOT DISTINCT FROM $1::uuid
           AND status = 'open'
         RETURNING *)
       ${jobTaskSelect("updated")}`,
      [jobId, taskId, completedBy, note],
    );
    if (updated.rows.length > 0) return this.mapJobTask(updated.rows[0]);
    const existing = await this.pool.query(
      `SELECT 1 FROM app.job_task
       WHERE task_id = $2::uuid AND job_id IS NOT DISTINCT FROM $1::uuid`,
      [jobId, taskId],
    );
    return existing.rows.length > 0 ? "already_done" : "not_found";
  }

  async countTasksForReport(
    userId: string,
    from: string,
    to: string,
  ): Promise<ReportTaskCounts> {
    const result = await this.pool.query(
      `SELECT
         count(*) FILTER (
           WHERE (created_at AT TIME ZONE 'UTC')::date < $2::date
             AND (status = 'open'
                  OR (completed_at AT TIME ZONE 'UTC')::date >= $2::date)
         ) AS opening_active,
         count(*) FILTER (
           WHERE (created_at AT TIME ZONE 'UTC')::date
                 BETWEEN $2::date AND $3::date) AS new_count,
         count(*) FILTER (
           WHERE status = 'done'
             AND (completed_at AT TIME ZONE 'UTC')::date
                 BETWEEN $2::date AND $3::date) AS completed_count,
         count(*) FILTER (WHERE status = 'open') AS closing_active,
         count(*) FILTER (
           WHERE status = 'open' AND due_date < $3::date) AS overdue_count
       FROM app.job_task
       WHERE assigned_user_id = $1::uuid`,
      [userId, from, to],
    );
    const row = result.rows[0];
    return {
      openingActive: Number(row.opening_active),
      newCount: Number(row.new_count),
      completedCount: Number(row.completed_count),
      closingActive: Number(row.closing_active),
      overdueCount: Number(row.overdue_count),
    };
  }

  async createPerformanceReport(
    report: Omit<PerformanceReportRecord, "id" | "createdAt">,
  ): Promise<PerformanceReportRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.performance_report
         (author_user_id, team_key, period, period_start, new_count,
          completed_count, overdue_count, blockers, notes, summary, plan,
          activity, department, job_updates, opening_active, closing_active,
          kpi_target, kpi_actual, kpi_action)
       VALUES ($1::uuid, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11,
         $12::jsonb, $13, $14::jsonb, $15, $16, $17, $18, $19)
       RETURNING ${performanceReportColumns}`,
      [
        report.authorUserId,
        report.teamKey,
        report.period,
        report.periodStart,
        report.newCount,
        report.completedCount,
        report.overdueCount,
        report.blockers,
        report.notes,
        report.summary,
        report.plan,
        report.activity === null ? null : JSON.stringify(report.activity),
        report.department,
        report.jobUpdates === null ? null : JSON.stringify(report.jobUpdates),
        report.openingActive,
        report.closingActive,
        report.kpiTarget,
        report.kpiActual,
        report.kpiAction,
      ],
    );
    return this.mapPerformanceReport(result.rows[0]);
  }

  async findPerformanceReport(
    authorUserId: string,
    period: "daily" | "weekly",
    periodStart: string,
  ): Promise<PerformanceReportRecord | null> {
    const result = await this.pool.query(
      `SELECT ${performanceReportColumns} FROM app.performance_report
       WHERE author_user_id = $1::uuid AND period = $2
         AND period_start = $3::date
       ORDER BY created_at DESC
       LIMIT 1`,
      [authorUserId, period, periodStart],
    );
    return result.rows.length > 0
      ? this.mapPerformanceReport(result.rows[0])
      : null;
  }

  async listPerformanceReports(filter: {
    teams: TeamKey[] | null;
    teamKey?: TeamKey;
    period?: "daily" | "weekly";
    periodStart?: string;
    withBlockers?: boolean;
  }): Promise<PerformanceReportRecord[]> {
    if (filter.teams?.length === 0) return [];
    const result = await this.pool.query(
      `SELECT ${performanceReportColumns} FROM app.performance_report
       WHERE ($1::text[] IS NULL OR team_key = ANY($1::text[]))
         AND ($2::text IS NULL OR team_key = $2)
         AND ($3::text IS NULL OR period = $3)
         AND ($4::date IS NULL OR period_start = $4::date)
         AND (NOT $5::boolean OR blockers IS NOT NULL)
       ORDER BY period_start DESC, created_at DESC, report_id
       LIMIT 200`,
      [
        filter.teams,
        filter.teamKey ?? null,
        filter.period ?? null,
        filter.periodStart ?? null,
        filter.withBlockers ?? false,
      ],
    );
    return result.rows.map((row) => this.mapPerformanceReport(row));
  }

  async staffPerformance(
    userIds: string[],
    bounds: StaffPerformanceBounds,
  ): Promise<{
    counts: StaffPerformanceCount[];
    money: StaffPerformanceMoney[];
  }> {
    if (userIds.length === 0) return { counts: [], money: [] };
    const params = [bounds.start, bounds.end, bounds.previousStart, userIds];
    // Who a quote belongs to: whoever issued its latest issued version.
    // A quote's value: its lines, quantity x price, at-cost items excluded;
    // an older per-size line counts its first size's price (one size is chosen).
    const credit = `
      WITH version_total AS (
        SELECT version.version_id, version.quote_id, version.issued_by,
          version.issued_at, version.version_number, version.currency,
          coalesce(sum(CASE WHEN line.basis = 'at_cost' THEN 0
            ELSE coalesce(line.amount_minor * line.quantity,
              line.size_amounts_minor[1], 0)
            END), 0) AS total_minor
        FROM app.quote_version AS version
        LEFT JOIN app.quote_line AS line ON line.version_id = version.version_id
        WHERE version.issued_at IS NOT NULL
        GROUP BY version.version_id),
      quote_owner AS (
        SELECT DISTINCT ON (quote_id) quote_id, issued_by AS user_id
        FROM version_total ORDER BY quote_id, version_number DESC),
      customer_owner AS (
        SELECT DISTINCT ON (customer_company_id) customer_company_id,
          coalesce(owner_id, created_by) AS user_id
        FROM app.lead WHERE customer_company_id IS NOT NULL
        ORDER BY customer_company_id, created_at),
      live_invoice AS (
        SELECT * FROM app.invoice
        WHERE issued_at IS NOT NULL AND voided_at IS NULL),
      live_payment AS (
        SELECT payment.*, invoice.currency FROM app.invoice_payment AS payment
        JOIN app.invoice AS invoice ON invoice.invoice_id = payment.invoice_id
        WHERE NOT EXISTS (
          SELECT 1 FROM app.invoice_payment_reversal AS reversal
          WHERE reversal.payment_id = payment.payment_id))`;
    const window = `
      WHERE user_id = ANY($4::uuid[])
        AND at >= $3::timestamptz AND at < $2::timestamptz`;
    const [counts, money] = await Promise.all([
      this.pool.query(
        `${credit}
         SELECT user_id, metric,
           count(*) FILTER (WHERE at >= $1::timestamptz) AS current,
           count(*) FILTER (WHERE at < $1::timestamptz) AS previous
         FROM (
           SELECT coalesce(owner_id, created_by) AS user_id,
             'leads_added' AS metric, created_at AS at FROM app.lead
           UNION ALL SELECT coalesce(owner_id, created_by), 'customers_won',
             stage_changed_at FROM app.lead WHERE stage = 'won'
           UNION ALL SELECT issued_by, 'quotes_sent', issued_at
             FROM version_total
           UNION ALL SELECT version.issued_by,
               CASE decision.decision WHEN 'accepted' THEN 'quotes_accepted'
                 ELSE 'quotes_lost' END, decision.recorded_at
             FROM app.quote_decision AS decision
             JOIN version_total AS version
               ON version.version_id = decision.version_id
           UNION ALL SELECT user_id, 'jobs_taken', assigned_at
             FROM app.job_assignment WHERE removed_at IS NULL
           UNION ALL SELECT assignment.user_id, 'jobs_completed', job.closed_at
             FROM app.job AS job
             JOIN app.job_assignment AS assignment
               ON assignment.job_id = job.job_id
              AND assignment.kind = 'lead' AND assignment.removed_at IS NULL
             WHERE job.status = 'closed' AND job.closed_at IS NOT NULL
           UNION ALL SELECT recorded_by, 'milestones', recorded_at
             FROM app.milestone_event
           UNION ALL SELECT completed_by, 'tasks_done', completed_at
             FROM app.job_task WHERE completed_at IS NOT NULL
           UNION ALL SELECT issued_by, 'invoices_sent', issued_at
             FROM live_invoice
           UNION ALL SELECT recorded_by, 'payments_recorded', recorded_at
             FROM live_payment
         ) AS event
         ${window}
         GROUP BY user_id, metric`,
        params,
      ),
      this.pool.query(
        `${credit}
         SELECT user_id, metric, currency,
           coalesce(sum(amount) FILTER (WHERE at >= $1::timestamptz), 0)
             AS current,
           coalesce(sum(amount) FILTER (WHERE at < $1::timestamptz), 0)
             AS previous
         FROM (
           SELECT owner.user_id, 'revenue_customers' AS metric,
             invoice.currency, invoice.total_minor AS amount,
             invoice.issued_at AS at
             FROM live_invoice AS invoice
             JOIN customer_owner AS owner
               ON owner.customer_company_id = invoice.customer_company_id
           UNION ALL SELECT issued_by, 'value_quoted', currency, total_minor,
             issued_at FROM version_total
           UNION ALL SELECT version.issued_by, 'value_accepted',
               version.currency, version.total_minor, decision.recorded_at
             FROM app.quote_decision AS decision
             JOIN version_total AS version
               ON version.version_id = decision.version_id
             WHERE decision.decision = 'accepted'
           UNION ALL SELECT owner.user_id, 'revenue_quotes', invoice.currency,
               invoice.total_minor, invoice.issued_at
             FROM live_invoice AS invoice
             JOIN app.job AS job ON job.job_id = invoice.job_id
             JOIN quote_owner AS owner ON owner.quote_id = job.quote_id
           UNION ALL SELECT issued_by, 'invoiced', currency, total_minor,
             issued_at FROM live_invoice
           UNION ALL SELECT recorded_by, 'collected', currency, amount_minor,
             recorded_at FROM live_payment
         ) AS event
         ${window}
         GROUP BY user_id, metric, currency`,
        params,
      ),
    ]);
    return {
      counts: counts.rows.map((row) => ({
        userId: String(row.user_id),
        metric: String(row.metric),
        current: Number(row.current),
        previous: Number(row.previous),
      })),
      money: money.rows.map((row) => ({
        userId: String(row.user_id),
        metric: String(row.metric),
        currency: String(row.currency),
        current: Number(row.current),
        previous: Number(row.previous),
      })),
    };
  }

  async staffActivity(
    userId: string,
    bounds: { start: string; end: string },
  ): Promise<StaffActivityItem[]> {
    // The same records, and the same credit rules, as staffPerformance.
    const result = await this.pool.query(
      `WITH version_total AS (
         SELECT version.version_id, version.quote_id, version.issued_by,
           version.issued_at, version.currency,
           coalesce(sum(CASE WHEN line.basis = 'at_cost' THEN 0
             ELSE coalesce(line.amount_minor * line.quantity,
               line.size_amounts_minor[1], 0)
             END), 0) AS total_minor
         FROM app.quote_version AS version
         LEFT JOIN app.quote_line AS line ON line.version_id = version.version_id
         WHERE version.issued_at IS NOT NULL
         GROUP BY version.version_id),
       live_invoice AS (
         SELECT * FROM app.invoice
         WHERE issued_at IS NOT NULL AND voided_at IS NULL)
       SELECT * FROM (
         SELECT coalesce(owner_id, created_by) AS user_id, 'lead_added' AS kind,
           created_at AS at, NULL::text AS reference, company_name AS party,
           NULL::text AS detail, NULL::text AS currency,
           NULL::bigint AS amount_minor
           FROM app.lead
         UNION ALL SELECT coalesce(owner_id, created_by), 'customer_won',
           stage_changed_at, NULL, company_name, NULL, NULL, NULL
           FROM app.lead WHERE stage = 'won'
         UNION ALL SELECT version.issued_by, 'quote_sent', version.issued_at,
           quote.quote_number, company.company_name, NULL, version.currency,
           version.total_minor
           FROM version_total AS version
           JOIN app.quote AS quote ON quote.quote_id = version.quote_id
           LEFT JOIN app.customer_company AS company
             ON company.company_id = quote.customer_company_id
         UNION ALL SELECT version.issued_by,
           CASE decision.decision WHEN 'accepted' THEN 'quote_accepted'
             ELSE 'quote_lost' END,
           decision.recorded_at, quote.quote_number, company.company_name,
           NULL, version.currency, version.total_minor
           FROM app.quote_decision AS decision
           JOIN version_total AS version
             ON version.version_id = decision.version_id
           JOIN app.quote AS quote ON quote.quote_id = version.quote_id
           LEFT JOIN app.customer_company AS company
             ON company.company_id = quote.customer_company_id
         UNION ALL SELECT assignment.user_id, 'job_taken', assignment.assigned_at,
           job.file_number, company.company_name, NULL, NULL, NULL
           FROM app.job_assignment AS assignment
           JOIN app.job AS job ON job.job_id = assignment.job_id
           LEFT JOIN app.customer_company AS company
             ON company.company_id = job.customer_company_id
           WHERE assignment.removed_at IS NULL
         UNION ALL SELECT assignment.user_id, 'job_completed', job.closed_at,
           job.file_number, company.company_name, NULL, NULL, NULL
           FROM app.job AS job
           JOIN app.job_assignment AS assignment
             ON assignment.job_id = job.job_id
            AND assignment.kind = 'lead' AND assignment.removed_at IS NULL
           LEFT JOIN app.customer_company AS company
             ON company.company_id = job.customer_company_id
           WHERE job.status = 'closed' AND job.closed_at IS NOT NULL
         UNION ALL SELECT event.recorded_by, 'milestone', event.recorded_at,
           job.file_number, company.company_name, event.milestone_key,
           NULL, NULL
           FROM app.milestone_event AS event
           JOIN app.job AS job ON job.job_id = event.job_id
           LEFT JOIN app.customer_company AS company
             ON company.company_id = job.customer_company_id
         UNION ALL SELECT task.completed_by, 'task_done', task.completed_at,
           job.file_number, company.company_name, task.title, NULL, NULL
           FROM app.job_task AS task
           LEFT JOIN app.job AS job ON job.job_id = task.job_id
           LEFT JOIN app.customer_company AS company
             ON company.company_id = job.customer_company_id
           WHERE task.completed_at IS NOT NULL
         UNION ALL SELECT invoice.issued_by, 'invoice_sent', invoice.issued_at,
           invoice.invoice_number, company.company_name, NULL,
           invoice.currency, invoice.total_minor
           FROM live_invoice AS invoice
           LEFT JOIN app.customer_company AS company
             ON company.company_id = invoice.customer_company_id
         UNION ALL SELECT payment.recorded_by, 'payment_recorded',
           payment.recorded_at, invoice.invoice_number, company.company_name,
           NULL, invoice.currency, payment.amount_minor
           FROM app.invoice_payment AS payment
           JOIN app.invoice AS invoice ON invoice.invoice_id = payment.invoice_id
           LEFT JOIN app.customer_company AS company
             ON company.company_id = invoice.customer_company_id
           WHERE NOT EXISTS (
             SELECT 1 FROM app.invoice_payment_reversal AS reversal
             WHERE reversal.payment_id = payment.payment_id)
       ) AS event
       WHERE user_id = $1::uuid
         AND at >= $2::timestamptz AND at < $3::timestamptz
       ORDER BY at DESC
       LIMIT 300`,
      [userId, bounds.start, bounds.end],
    );
    return result.rows.map((row) => ({
      at: this.toIsoString(row.at),
      kind: row.kind as StaffActivityItem["kind"],
      reference: row.reference ? String(row.reference) : null,
      party: row.party ? String(row.party) : null,
      detail: row.detail ? String(row.detail) : null,
      currency: row.currency ? String(row.currency) : null,
      amountMinor: row.amount_minor === null ? null : Number(row.amount_minor),
    }));
  }

  private mapPerformanceReport(
    row: Record<string, unknown>,
  ): PerformanceReportRecord {
    return {
      id: String(row.report_id),
      authorUserId: String(row.author_user_id),
      teamKey: row.team_key as TeamKey,
      period: row.period as "daily" | "weekly",
      periodStart: String(row.period_start),
      newCount: Number(row.new_count),
      completedCount: Number(row.completed_count),
      overdueCount: Number(row.overdue_count),
      blockers: row.blockers ? String(row.blockers) : null,
      notes: row.notes ? String(row.notes) : null,
      summary: row.summary ? String(row.summary) : null,
      plan: row.plan ? String(row.plan) : null,
      activity: row.activity ? (row.activity as ReportActivity) : null,
      department: (row.department as PerformanceDepartment | null) ?? null,
      jobUpdates: row.job_updates
        ? (row.job_updates as PerformanceJobUpdate[])
        : null,
      openingActive:
        row.opening_active === null ? null : Number(row.opening_active),
      closingActive:
        row.closing_active === null ? null : Number(row.closing_active),
      kpiTarget: row.kpi_target ? String(row.kpi_target) : null,
      kpiActual: row.kpi_actual ? String(row.kpi_actual) : null,
      kpiAction: row.kpi_action ? String(row.kpi_action) : null,
      createdAt: this.toIsoString(row.created_at),
    };
  }

  private mapJobTask(row: Record<string, unknown>): JobTaskRecord {
    return {
      id: String(row.task_id),
      jobId: row.job_id ? String(row.job_id) : null,
      fileNumber: row.file_number ? String(row.file_number) : null,
      customerCompanyName: row.company_name ? String(row.company_name) : null,
      kind: row.kind as TaskKind,
      title: String(row.title),
      details: row.details ? String(row.details) : null,
      assignedUserId: row.assigned_user_id
        ? String(row.assigned_user_id)
        : null,
      assignedRole: row.assigned_role
        ? (row.assigned_role as StaffRoleKey)
        : null,
      dueDate: row.due_date ? String(row.due_date) : null,
      status: row.status as "open" | "done",
      createdAt: this.toIsoString(row.created_at),
      createdBy: String(row.created_by),
      completedAt: row.completed_at ? this.toIsoString(row.completed_at) : null,
      completedBy: row.completed_by ? String(row.completed_by) : null,
      completionNote: row.completion_note ? String(row.completion_note) : null,
    };
  }

  async createQuote(
    input: {
      customerCompanyId: string;
      serviceLine: ServiceLine;
      quoteRequestId: string | null;
      version: QuoteVersionContent;
    },
    createdBy: string,
  ): Promise<string> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const quote = await client.query(
        // The number is taken with the insert, so a printed draft already has
        // it and a failed insert leaves no gap.
        `INSERT INTO app.quote
          (service_line, customer_company_id, quote_request_id, created_by,
           created_by_assistant, quote_number)
         VALUES ($1, $2::uuid, $3::uuid, $4::uuid, $4::uuid IS NULL,
           app.allocate_quote_number($1::text, $5::integer, COALESCE(
             (SELECT settings #>> '{numbering,quotePrefix}'
              FROM app.business_settings_revision
              ORDER BY revision_number DESC LIMIT 1), 'BJH/Q')))
         RETURNING quote_id`,
        [
          input.serviceLine,
          input.customerCompanyId,
          input.quoteRequestId,
          createdBy,
          new Date().getUTCFullYear(),
        ],
      );
      const quoteId = String(quote.rows[0].quote_id);
      const version = await client.query(
        `INSERT INTO app.quote_version
          (quote_id, version_number, currency, title, subtitle, shipment_scope,
           intro, at_cost_note, procedure_steps, required_documents,
           documents_note, timeline, terms, size_labels, bank_account,
           created_by, created_by_assistant)
         VALUES ($1::uuid, 1, $2, $3, $4, $5, $6, $7, $8::text[], $9::text[],
           $10, $11, $12::text[], $13::text[], $14::jsonb, $15::uuid,
           $15::uuid IS NULL)
         RETURNING version_id`,
        [quoteId, ...quoteVersionValues(input.version), createdBy],
      );
      await this.insertQuoteLines(
        client,
        String(version.rows[0].version_id),
        input.version,
      );
      await client.query("COMMIT");
      return quoteId;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listQuotes(scope: JobScope): Promise<QuoteSummaryRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT quote.*, company.company_name,
         version.version_number, version.status, version.title, version.currency
       FROM app.quote AS quote
       JOIN app.customer_company AS company
         ON company.company_id = quote.customer_company_id
       JOIN LATERAL (
         SELECT * FROM app.quote_version AS candidate
         WHERE candidate.quote_id = quote.quote_id
           AND (NOT $1::boolean OR candidate.status = 'issued')
         ORDER BY candidate.version_number DESC LIMIT 1
       ) AS version ON true
       WHERE ($2::uuid[] IS NULL OR quote.customer_company_id = ANY($2::uuid[]))
         AND ($3::text[] IS NULL OR quote.service_line = ANY($3::text[]))
       ORDER BY quote.created_at DESC, quote.quote_id`,
      [
        scope.companyIds !== undefined,
        scope.companyIds ?? null,
        scope.serviceLines ?? null,
      ],
    );
    return result.rows.map((row) => ({
      ...this.mapQuoteHead(row),
      latestVersionNumber: Number(row.version_number),
      latestStatus: row.status as "draft" | "issued",
      title: String(row.title),
      currency: String(row.currency),
    }));
  }

  async findQuote(id: string, scope: JobScope): Promise<QuoteRecord | null> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return null;
    }
    const head = await this.pool.query(
      `SELECT quote.*, company.company_name
       FROM app.quote AS quote
       JOIN app.customer_company AS company
         ON company.company_id = quote.customer_company_id
       WHERE quote.quote_id = $1::uuid
         AND ($2::uuid[] IS NULL OR quote.customer_company_id = ANY($2::uuid[]))
         AND ($3::text[] IS NULL OR quote.service_line = ANY($3::text[]))`,
      [id, scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    if (head.rows.length === 0) return null;
    const versions = await this.pool.query(
      `SELECT * FROM app.quote_version
       WHERE quote_id = $1::uuid AND (NOT $2::boolean OR status = 'issued')
       ORDER BY version_number`,
      [id, scope.companyIds !== undefined],
    );
    if (versions.rows.length === 0 && scope.companyIds !== undefined) {
      return null;
    }
    const lines = await this.pool.query(
      `SELECT line.* FROM app.quote_line AS line
       JOIN app.quote_version AS version ON version.version_id = line.version_id
       WHERE version.quote_id = $1::uuid
       ORDER BY line.version_id, line.position`,
      [id],
    );
    const decisions = await this.pool.query(
      `SELECT decision.*, version.version_number
       FROM app.quote_decision AS decision
       JOIN app.quote_version AS version
         ON version.version_id = decision.version_id
       WHERE decision.quote_id = $1::uuid
       ORDER BY decision.recorded_at, decision.decision_id`,
      [id],
    );
    const job = await this.pool.query(
      "SELECT job_id FROM app.job WHERE quote_id = $1::uuid",
      [id],
    );
    return {
      ...this.mapQuoteHead(head.rows[0]),
      versions: versions.rows.map((row) =>
        this.mapQuoteVersion(
          row,
          lines.rows.filter((line) => line.version_id === row.version_id),
        ),
      ),
      decisions: decisions.rows.map((row) => this.mapQuoteDecision(row)),
      jobId: job.rows.length > 0 ? String(job.rows[0].job_id) : null,
    };
  }

  async decideQuote(input: {
    quoteId: string;
    versionNumber: number;
    decision: QuoteDecision;
    clientSignatory: string;
    decidedAt: string;
    note: string | null;
    recordedBy: string;
    year: number;
  }): Promise<
    | { decision: QuoteDecisionRecord; job: JobRecord | null }
    | "version_not_found"
    | "not_issued"
    | "not_latest"
    | "already_decided"
  > {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Serialises concurrent decisions on the same quote.
      const quote = await client.query(
        `SELECT service_line, customer_company_id, quote_request_id
         FROM app.quote WHERE quote_id = $1::uuid FOR UPDATE`,
        [input.quoteId],
      );
      const version = await client.query(
        `SELECT version_id, status FROM app.quote_version
         WHERE quote_id = $1::uuid AND version_number = $2::integer`,
        [input.quoteId, input.versionNumber],
      );
      if (version.rows.length === 0) {
        await client.query("ROLLBACK");
        return "version_not_found";
      }
      if (version.rows[0].status !== "issued") {
        await client.query("ROLLBACK");
        return "not_issued";
      }
      const versionId = String(version.rows[0].version_id);

      const existing = await client.query(
        `SELECT decision.*, $2::integer AS version_number
         FROM app.quote_decision AS decision
         WHERE decision.version_id = $1::uuid`,
        [versionId, input.versionNumber],
      );
      if (existing.rows.length > 0) {
        const replay =
          existing.rows[0].decision === input.decision
            ? {
                decision: this.mapQuoteDecision(existing.rows[0]),
                job: await this.findJobForQuote(client, input.quoteId),
              }
            : ("already_decided" as const);
        await client.query("ROLLBACK");
        return replay;
      }

      const latest = await client.query(
        `SELECT max(version_number) AS latest FROM app.quote_version
         WHERE quote_id = $1::uuid AND status = 'issued'`,
        [input.quoteId],
      );
      if (Number(latest.rows[0].latest) !== input.versionNumber) {
        await client.query("ROLLBACK");
        return "not_latest";
      }

      const inserted = await client.query(
        `INSERT INTO app.quote_decision
          (quote_id, version_id, decision, client_signatory, decided_at, note, recorded_by)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5::timestamptz, $6, $7::uuid)
         RETURNING *, $8::integer AS version_number`,
        [
          input.quoteId,
          versionId,
          input.decision,
          input.clientSignatory,
          input.decidedAt,
          input.note,
          input.recordedBy,
          input.versionNumber,
        ],
      );

      let job: JobRecord | null = null;
      if (input.decision === "accepted") {
        const allocated = await client.query(
          "SELECT app.allocate_job_number($1, $2) AS file_number",
          [String(quote.rows[0].service_line), input.year],
        );
        const created = await client.query(
          `INSERT INTO app.job
            (file_number, service_line, customer_company_id, quote_request_id, quote_id, opened_by)
           VALUES ($1, $2, $3::uuid, $4::uuid, $5::uuid, $6::uuid)
           RETURNING job_id`,
          [
            String(allocated.rows[0].file_number),
            String(quote.rows[0].service_line),
            String(quote.rows[0].customer_company_id),
            quote.rows[0].quote_request_id
              ? String(quote.rows[0].quote_request_id)
              : null,
            input.quoteId,
            input.recordedBy,
          ],
        );
        const row = await client.query(
          `${jobSelect} WHERE job.job_id = $1::uuid`,
          [String(created.rows[0].job_id)],
        );
        job = this.mapJob(row.rows[0]);
      }
      await client.query("COMMIT");
      return { decision: this.mapQuoteDecision(inserted.rows[0]), job };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async findJobForQuote(
    client: PostgresClient,
    quoteId: string,
  ): Promise<JobRecord | null> {
    const result = await client.query(
      `${jobSelect} WHERE job.quote_id = $1::uuid`,
      [quoteId],
    );
    return result.rows.length > 0 ? this.mapJob(result.rows[0]) : null;
  }

  private mapQuoteDecision(row: Record<string, unknown>): QuoteDecisionRecord {
    return {
      id: String(row.decision_id),
      versionNumber: Number(row.version_number),
      decision: row.decision as QuoteDecision,
      clientSignatory: String(row.client_signatory),
      decidedAt: this.toIsoString(row.decided_at),
      note: row.note ? String(row.note) : null,
      recordedAt: this.toIsoString(row.recorded_at),
      recordedBy: String(row.recorded_by),
    };
  }

  async saveQuoteVersionDraft(
    quoteId: string,
    content: QuoteVersionContent,
  ): Promise<"saved" | "no_draft"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const draft = await client.query(
        `SELECT version_id FROM app.quote_version
         WHERE quote_id = $1::uuid AND status = 'draft' FOR UPDATE`,
        [quoteId],
      );
      if (draft.rows.length === 0) {
        await client.query("ROLLBACK");
        return "no_draft";
      }
      const versionId = String(draft.rows[0].version_id);
      await client.query(
        "DELETE FROM app.quote_line WHERE version_id = $1::uuid",
        [versionId],
      );
      await client.query(
        `UPDATE app.quote_version
         SET currency = $2, title = $3, subtitle = $4, shipment_scope = $5,
             intro = $6, at_cost_note = $7, procedure_steps = $8::text[],
             required_documents = $9::text[], documents_note = $10,
             timeline = $11, terms = $12::text[], size_labels = $13::text[],
             bank_account = $14::jsonb, updated_at = clock_timestamp()
         WHERE version_id = $1::uuid`,
        [versionId, ...quoteVersionValues(content)],
      );
      await this.insertQuoteLines(client, versionId, content);
      await client.query("COMMIT");
      return "saved";
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async startQuoteVersion(
    quoteId: string,
    createdBy: string,
  ): Promise<"started" | "draft_exists"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT 1 FROM app.quote WHERE quote_id = $1::uuid FOR UPDATE",
        [quoteId],
      );
      const draft = await client.query(
        "SELECT 1 FROM app.quote_version WHERE quote_id = $1::uuid AND status = 'draft'",
        [quoteId],
      );
      if (draft.rows.length > 0) {
        await client.query("ROLLBACK");
        return "draft_exists";
      }
      const copied = await client.query(
        `INSERT INTO app.quote_version
          (quote_id, version_number, currency, title, subtitle, shipment_scope,
           intro, at_cost_note, procedure_steps, required_documents,
           documents_note, timeline, terms, size_labels, bank_account, created_by)
         SELECT quote_id, version_number + 1, currency, title, subtitle,
           shipment_scope, intro, at_cost_note, procedure_steps,
           required_documents, documents_note, timeline, terms, size_labels,
           bank_account, $2::uuid
         FROM app.quote_version WHERE quote_id = $1::uuid
         ORDER BY version_number DESC LIMIT 1
         RETURNING version_id, version_number`,
        [quoteId, createdBy],
      );
      await client.query(
        `INSERT INTO app.quote_line
          (version_id, position, section, description, details, basis,
           basis_note, amount_minor, size_amounts_minor)
         SELECT $2::uuid, position, section, description, details, basis,
           basis_note, amount_minor, size_amounts_minor
         FROM app.quote_line
         WHERE version_id = (
           SELECT version_id FROM app.quote_version
           WHERE quote_id = $1::uuid AND version_number = $3::integer - 1)`,
        [
          quoteId,
          String(copied.rows[0].version_id),
          Number(copied.rows[0].version_number),
        ],
      );
      await client.query("COMMIT");
      return "started";
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async issueQuoteVersion(
    quoteId: string,
    issuedBy: string,
    year: number,
  ): Promise<"issued" | "no_draft" | "no_lines"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const quote = await client.query(
        `SELECT quote_number, service_line FROM app.quote
         WHERE quote_id = $1::uuid FOR UPDATE`,
        [quoteId],
      );
      const draft = await client.query(
        `SELECT version_id,
           EXISTS (SELECT 1 FROM app.quote_line
                   WHERE version_id = quote_version.version_id) AS has_lines
         FROM app.quote_version
         WHERE quote_id = $1::uuid AND status = 'draft'`,
        [quoteId],
      );
      if (draft.rows.length === 0) {
        await client.query("ROLLBACK");
        return "no_draft";
      }
      if (!draft.rows[0].has_lines) {
        await client.query("ROLLBACK");
        return "no_lines";
      }
      if (!quote.rows[0].quote_number) {
        const allocated = await client.query(
          `SELECT app.allocate_quote_number($1, $2, COALESCE(
             (SELECT settings #>> '{numbering,quotePrefix}'
              FROM app.business_settings_revision
              ORDER BY revision_number DESC LIMIT 1), 'BJH/Q')) AS quote_number`,
          [String(quote.rows[0].service_line), year],
        );
        await client.query(
          "UPDATE app.quote SET quote_number = $2 WHERE quote_id = $1::uuid",
          [quoteId, String(allocated.rows[0].quote_number)],
        );
      }
      await client.query(
        `UPDATE app.quote_version
         SET status = 'issued', issued_by = $2::uuid,
             issued_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE version_id = $1::uuid`,
        [String(draft.rows[0].version_id), issuedBy],
      );
      await client.query("COMMIT");
      return "issued";
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async insertQuoteLines(
    client: PostgresClient,
    versionId: string,
    content: QuoteVersionInput,
  ): Promise<void> {
    for (const [position, line] of content.lines.entries()) {
      await client.query(
        `INSERT INTO app.quote_line
          (version_id, position, section, description, details, basis,
           basis_note, amount_minor, size_amounts_minor, quantity, container_size)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::bigint[], $10, $11)`,
        [
          versionId,
          position,
          line.section,
          line.description,
          line.details,
          line.basis,
          line.basisNote,
          line.amountMinor,
          line.sizeAmountsMinor,
          line.quantity,
          line.containerSize,
        ],
      );
    }
  }

  private mapQuoteHead(
    row: Record<string, unknown>,
  ): Omit<QuoteRecord, "versions" | "decisions" | "jobId"> {
    return {
      id: String(row.quote_id),
      quoteNumber: row.quote_number ? String(row.quote_number) : null,
      serviceLine: row.service_line as ServiceLine,
      customerCompanyId: String(row.customer_company_id),
      customerCompanyName: String(row.company_name),
      quoteRequestId: row.quote_request_id
        ? String(row.quote_request_id)
        : null,
      createdBy: row.created_by ? String(row.created_by) : null,
      createdByAssistant: row.created_by_assistant === true,
      createdAt: this.toIsoString(row.created_at),
    };
  }

  private mapQuoteVersion(
    row: Record<string, unknown>,
    lines: Array<Record<string, unknown>>,
  ): QuoteVersionRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    return {
      id: String(row.version_id),
      versionNumber: Number(row.version_number),
      status: row.status as "draft" | "issued",
      currency: String(row.currency),
      title: String(row.title),
      subtitle: optional(row.subtitle),
      shipmentScope: optional(row.shipment_scope),
      intro: optional(row.intro),
      atCostNote: optional(row.at_cost_note),
      procedureSteps: row.procedure_steps as string[],
      requiredDocuments: row.required_documents as string[],
      documentsNote: optional(row.documents_note),
      timeline: optional(row.timeline),
      terms: row.terms as string[],
      sizeLabels: row.size_labels as string[],
      bankAccounts: storedBankAccounts(row.bank_account),
      createdBy: optional(row.created_by),
      createdByAssistant: row.created_by_assistant === true,
      createdAt: this.toIsoString(row.created_at),
      updatedAt: this.toIsoString(row.updated_at),
      issuedBy: optional(row.issued_by),
      issuedAt: row.issued_at ? this.toIsoString(row.issued_at) : null,
      lines: lines.map((line) => this.mapQuoteLine(line)),
    };
  }

  private mapQuoteLine(line: Record<string, unknown>): QuoteLineRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    const minor = (value: unknown) =>
      value === null || value === undefined ? null : Number(value);
    return {
      id: String(line.line_id),
      position: Number(line.position),
      section: optional(line.section),
      description: String(line.description),
      details: optional(line.details),
      basis: line.basis as QuoteBasis,
      basisNote: optional(line.basis_note),
      amountMinor: minor(line.amount_minor),
      quantity: line.quantity === undefined ? 1 : Number(line.quantity),
      containerSize: optional(line.container_size),
      sizeAmountsMinor: line.size_amounts_minor
        ? (line.size_amounts_minor as unknown[]).map(Number)
        : null,
    };
  }

  async getBusinessSettings(): Promise<BusinessSettingsRevisionRecord | null> {
    const result = await this.pool.query(
      `SELECT * FROM app.business_settings_revision
       ORDER BY revision_number DESC LIMIT 1`,
    );
    return result.rows.length > 0
      ? this.mapSettingsRevision(result.rows[0])
      : null;
  }

  async listBusinessSettingsRevisions(): Promise<
    BusinessSettingsRevisionRecord[]
  > {
    const result = await this.pool.query(
      `SELECT * FROM app.business_settings_revision
       ORDER BY revision_number DESC`,
    );
    return result.rows.map((row) => this.mapSettingsRevision(row));
  }

  async saveBusinessSettings(
    settings: BusinessSettings,
    changedBy: string,
  ): Promise<BusinessSettingsRevisionRecord> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Serialises writers so revision numbers never collide.
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('app.business_settings_revision'))",
      );
      const result = await client.query(
        `INSERT INTO app.business_settings_revision
          (revision_number, settings, changed_by)
         SELECT COALESCE(max(revision_number), 0) + 1, $1::jsonb, $2::uuid
         FROM app.business_settings_revision
         RETURNING *`,
        [JSON.stringify(settings), changedBy],
      );
      await client.query("COMMIT");
      return this.mapSettingsRevision(result.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private mapSettingsRevision(
    row: Record<string, unknown>,
  ): BusinessSettingsRevisionRecord {
    return {
      revisionNumber: Number(row.revision_number),
      settings: row.settings as BusinessSettings,
      changedBy: String(row.changed_by),
      changedAt: this.toIsoString(row.changed_at),
    };
  }

  async createJobCharge(charge: {
    jobId: string;
    kind: ChargeKind;
    description: string;
    currency: string;
    quantity: number;
    unitQuotedMinor: number | null;
    quoteLineId: string | null;
    quoteContainerSize: string | null;
    createdBy: string;
  }): Promise<JobChargeRecord | null> {
    const result = await this.pool.query(
      `INSERT INTO app.job_charge
        (job_id, kind, description, currency, quantity, unit_quoted_minor,
         quote_line_id, quote_container_size, created_by)
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::uuid, $8, $9::uuid)
       ON CONFLICT DO NOTHING
       RETURNING *`,
      [
        charge.jobId,
        charge.kind,
        charge.description,
        charge.currency,
        charge.quantity,
        charge.unitQuotedMinor,
        charge.quoteLineId,
        charge.quoteContainerSize,
        charge.createdBy,
      ],
    );
    return result.rows.length > 0
      ? this.mapJobCharge(result.rows[0], [])
      : null;
  }

  async listJobCharges(jobId: string): Promise<JobChargeRecord[]> {
    const charges = await this.pool.query(
      `SELECT * FROM app.job_charge
       WHERE job_id = $1::uuid AND removed_at IS NULL
       ORDER BY created_at, charge_id`,
      [jobId],
    );
    const actuals = await this.pool.query(
      `SELECT actual.* FROM app.job_charge_actual AS actual
       JOIN app.job_charge AS charge ON charge.charge_id = actual.charge_id
       WHERE charge.job_id = $1::uuid AND charge.removed_at IS NULL
       ORDER BY actual.recorded_at, actual.actual_id`,
      [jobId],
    );
    return charges.rows.map((row) =>
      this.mapJobCharge(
        row,
        actuals.rows.filter((actual) => actual.charge_id === row.charge_id),
      ),
    );
  }

  async removeJobCharge(
    jobId: string,
    chargeId: string,
    removedBy: string,
  ): Promise<"removed" | "not_found" | "has_actuals"> {
    const existing = await this.pool.query(
      `SELECT EXISTS (
         SELECT 1 FROM app.job_charge_actual WHERE charge_id = charge.charge_id
       ) AS has_actuals
       FROM app.job_charge AS charge
       WHERE charge.charge_id = $2::uuid AND charge.job_id = $1::uuid
         AND charge.removed_at IS NULL`,
      [jobId, chargeId],
    );
    if (existing.rows.length === 0) return "not_found";
    if (existing.rows[0].has_actuals) return "has_actuals";
    await this.pool.query(
      `UPDATE app.job_charge
       SET removed_at = clock_timestamp(), removed_by = $3::uuid
       WHERE charge_id = $2::uuid AND job_id = $1::uuid`,
      [jobId, chargeId, removedBy],
    );
    return "removed";
  }

  async appendChargeActual(actual: {
    jobId: string;
    chargeId: string;
    amountMinor: number;
    currency: string;
    exchangeRate: string | null;
    convertedMinor: number | null;
    rateNote: string | null;
    supplierDocumentId: string | null;
    note: string | null;
    correctionOf: string | null;
    recordedBy: string;
  }): Promise<
    | ChargeActualRecord
    | "charge_not_found"
    | "document_invalid"
    | "correction_not_found"
  > {
    const charge = await this.pool.query(
      `SELECT 1 FROM app.job_charge
       WHERE charge_id = $2::uuid AND job_id = $1::uuid AND removed_at IS NULL`,
      [actual.jobId, actual.chargeId],
    );
    if (charge.rows.length === 0) return "charge_not_found";
    if (actual.supplierDocumentId) {
      const document = await this.pool.query(
        `SELECT 1 FROM app.document
         WHERE document_id = $2::uuid AND job_id = $1::uuid
           AND document_type IN ('supplier_invoice', 'disbursement_evidence')`,
        [actual.jobId, actual.supplierDocumentId],
      );
      if (document.rows.length === 0) return "document_invalid";
    }
    if (actual.correctionOf) {
      const earlier = await this.pool.query(
        `SELECT 1 FROM app.job_charge_actual
         WHERE actual_id = $1::uuid AND charge_id = $2::uuid`,
        [actual.correctionOf, actual.chargeId],
      );
      if (earlier.rows.length === 0) return "correction_not_found";
    }
    const result = await this.pool.query(
      `INSERT INTO app.job_charge_actual
        (charge_id, amount_minor, currency, exchange_rate, converted_minor,
         rate_note, supplier_document_id, note, correction_of, recorded_by)
       VALUES ($1::uuid, $2, $3, $4::numeric, $5, $6, $7::uuid, $8, $9::uuid, $10::uuid)
       RETURNING *`,
      [
        actual.chargeId,
        actual.amountMinor,
        actual.currency,
        actual.exchangeRate,
        actual.convertedMinor,
        actual.rateNote,
        actual.supplierDocumentId,
        actual.note,
        actual.correctionOf,
        actual.recordedBy,
      ],
    );
    return this.mapChargeActual(result.rows[0]);
  }

  async findAcceptedQuoteLines(jobId: string): Promise<{
    currency: string;
    sizeLabels: string[];
    lines: QuoteLineRecord[];
  } | null> {
    const result = await this.pool.query(
      `SELECT version.currency, version.size_labels, line.*
       FROM app.job AS job
       JOIN app.quote_decision AS decision
         ON decision.quote_id = job.quote_id AND decision.decision = 'accepted'
       JOIN app.quote_version AS version ON version.version_id = decision.version_id
       JOIN app.quote_line AS line ON line.version_id = version.version_id
       WHERE job.job_id = $1::uuid
       ORDER BY line.position`,
      [jobId],
    );
    if (result.rows.length === 0) return null;
    return {
      currency: String(result.rows[0].currency),
      sizeLabels: result.rows[0].size_labels as string[],
      lines: result.rows.map((row) => this.mapQuoteLine(row)),
    };
  }

  private mapJobCharge(
    row: Record<string, unknown>,
    actuals: Array<Record<string, unknown>>,
  ): JobChargeRecord {
    return {
      id: String(row.charge_id),
      jobId: String(row.job_id),
      kind: row.kind as ChargeKind,
      description: String(row.description),
      currency: String(row.currency),
      quantity: Number(row.quantity),
      unitQuotedMinor:
        row.unit_quoted_minor === null ? null : Number(row.unit_quoted_minor),
      quoteLineId: row.quote_line_id ? String(row.quote_line_id) : null,
      quoteContainerSize: row.quote_container_size
        ? String(row.quote_container_size)
        : null,
      createdBy: String(row.created_by),
      createdAt: this.toIsoString(row.created_at),
      actuals: actuals.map((actual) => this.mapChargeActual(actual)),
    };
  }

  private mapChargeActual(row: Record<string, unknown>): ChargeActualRecord {
    return {
      id: String(row.actual_id),
      amountMinor: Number(row.amount_minor),
      currency: String(row.currency),
      exchangeRate:
        row.exchange_rate === null
          ? null
          : String(row.exchange_rate)
              .replace(/(\.\d*?)0+$/, "$1")
              .replace(/\.$/, ""),
      convertedMinor:
        row.converted_minor === null ? null : Number(row.converted_minor),
      rateNote: row.rate_note ? String(row.rate_note) : null,
      supplierDocumentId: row.supplier_document_id
        ? String(row.supplier_document_id)
        : null,
      note: row.note ? String(row.note) : null,
      correctionOf: row.correction_of ? String(row.correction_of) : null,
      recordedBy: String(row.recorded_by),
      recordedAt: this.toIsoString(row.recorded_at),
    };
  }

  async createDriver(
    driver: { name: string; phone: string },
    createdBy: string,
  ): Promise<DriverRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.driver (driver_name, phone, created_by)
       VALUES ($1, $2, $3::uuid) RETURNING *`,
      [driver.name, driver.phone, createdBy],
    );
    return this.mapDriver(result.rows[0]);
  }

  async listDrivers(): Promise<DriverRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.driver
       ORDER BY (deactivated_at IS NOT NULL), lower(driver_name), driver_id`,
    );
    return result.rows.map((row) => this.mapDriver(row));
  }

  async setDriverActive(
    id: string,
    active: boolean,
  ): Promise<DriverRecord | null> {
    const result = await this.pool.query(
      `UPDATE app.driver
       SET deactivated_at = CASE WHEN $2::boolean THEN NULL
                                 ELSE COALESCE(deactivated_at, clock_timestamp()) END
       WHERE driver_id = $1::uuid RETURNING *`,
      [id, active],
    );
    return result.rows.length > 0 ? this.mapDriver(result.rows[0]) : null;
  }

  async createVehicle(
    vehicle: VehicleInput,
    createdBy: string,
  ): Promise<VehicleRecord | "duplicate_registration"> {
    const result = await this.pool.query(
      `INSERT INTO app.vehicle
         (registration, description, insurance_start_on, insurance_end_on,
          dvla_expires_on, service_every_months, last_serviced_on, created_by)
       VALUES ($1, $2, $3::date, $4::date, $5::date, $6, $7::date, $8::uuid)
       ON CONFLICT (upper(registration)) DO NOTHING
       RETURNING *`,
      [...this.vehicleValues(vehicle), createdBy],
    );
    return result.rows.length > 0
      ? this.mapVehicle(result.rows[0])
      : "duplicate_registration";
  }

  async updateVehicle(
    id: string,
    vehicle: VehicleInput,
  ): Promise<VehicleRecord | "not_found" | "duplicate_registration"> {
    try {
      const result = await this.pool.query(
        `UPDATE app.vehicle
         SET registration = $2, description = $3, insurance_start_on = $4::date,
             insurance_end_on = $5::date, dvla_expires_on = $6::date,
             service_every_months = $7, last_serviced_on = $8::date
         WHERE vehicle_id = $1::uuid RETURNING *`,
        [id, ...this.vehicleValues(vehicle)],
      );
      return result.rows.length > 0
        ? this.mapVehicle(result.rows[0])
        : "not_found";
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        return "duplicate_registration";
      }
      throw error;
    }
  }

  private vehicleValues(vehicle: VehicleInput) {
    return [
      vehicle.registration,
      vehicle.description,
      vehicle.insuranceStartOn,
      vehicle.insuranceEndOn,
      vehicle.dvlaExpiresOn,
      vehicle.serviceEveryMonths,
      vehicle.lastServicedOn,
    ];
  }

  async raiseVehicleNotices(daysBefore: number): Promise<number> {
    // Each paper's date per active vehicle; then a "soon" notice from
    // daysBefore days ahead and a "due" notice on the day (and after, if it
    // was never raised). Dates are Ghana days (UTC).
    const result = await this.pool.query(
      `WITH papers AS (
         SELECT v.vehicle_id, v.registration, p.what, p.label, p.due_on
         FROM app.vehicle AS v
         CROSS JOIN LATERAL (VALUES
           ('insurance', 'Insurance', v.insurance_end_on),
           ('dvla', 'DVLA roadworthy', v.dvla_expires_on),
           ('service', 'Servicing',
             (v.last_serviced_on + make_interval(months => v.service_every_months))::date)
         ) AS p (what, label, due_on)
         WHERE v.deactivated_at IS NULL AND p.due_on IS NOT NULL
       ),
       today AS (SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date AS day),
       staged AS (
         SELECT papers.*,
                CASE WHEN papers.due_on <= today.day THEN 'due' ELSE 'soon' END AS stage
         FROM papers, today
         WHERE papers.due_on <= today.day + $1::integer
       )
       INSERT INTO app.staff_notification
         (user_id, kind, vehicle_id, dedupe_key, title)
       SELECT admin.user_id, 'vehicle_due', staged.vehicle_id,
              'vehicle:' || staged.vehicle_id || ':' || staged.what || ':'
                || staged.due_on || ':' || staged.stage,
              left(staged.label || ' for ' || staged.registration
                || CASE WHEN staged.stage = 'due'
                     THEN ' was due on ' ELSE ' is due on ' END
                || to_char(staged.due_on, 'FMDD Mon YYYY'), 200)
       FROM staged
       CROSS JOIN (
         SELECT DISTINCT user_id FROM app.staff_role_assignment
         WHERE role_key = 'super_admin' AND revoked_at IS NULL
       ) AS admin
       ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL
       DO NOTHING`,
      [daysBefore],
    );
    return result.rowCount ?? 0;
  }

  async listVehicles(): Promise<VehicleRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.vehicle
       ORDER BY (deactivated_at IS NOT NULL), upper(registration), vehicle_id`,
    );
    return result.rows.map((row) => this.mapVehicle(row));
  }

  async setVehicleActive(
    id: string,
    active: boolean,
  ): Promise<VehicleRecord | null> {
    const result = await this.pool.query(
      `UPDATE app.vehicle
       SET deactivated_at = CASE WHEN $2::boolean THEN NULL
                                 ELSE COALESCE(deactivated_at, clock_timestamp()) END
       WHERE vehicle_id = $1::uuid RETURNING *`,
      [id, active],
    );
    return result.rows.length > 0 ? this.mapVehicle(result.rows[0]) : null;
  }

  async createDelivery(
    delivery: {
      jobId: string;
      driverId: string | null;
      driverName: string | null;
      driverPhone: string | null;
      vehicleId: string | null;
      vehicleRegistration: string | null;
      cargoDescription: string;
      packages: number | null;
      grossWeightKg: number | null;
      pickupLocation: string | null;
      deliveryAddress: string;
    },
    dispatchedBy: string,
    year: number,
  ): Promise<DeliveryRecord | "driver_unavailable" | "vehicle_unavailable"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // An outside driver or vehicle has no record: the typed text is used.
      let driverName = delivery.driverName ?? "";
      let driverPhone = delivery.driverPhone ?? "";
      if (delivery.driverId) {
        const driver = await client.query(
          `SELECT driver_name, phone FROM app.driver
           WHERE driver_id = $1::uuid AND deactivated_at IS NULL FOR SHARE`,
          [delivery.driverId],
        );
        if (driver.rows.length === 0) {
          await client.query("ROLLBACK");
          return "driver_unavailable";
        }
        driverName = String(driver.rows[0].driver_name);
        driverPhone = String(driver.rows[0].phone);
      }
      let registration = delivery.vehicleRegistration ?? "";
      if (delivery.vehicleId) {
        const vehicle = await client.query(
          `SELECT registration FROM app.vehicle
           WHERE vehicle_id = $1::uuid AND deactivated_at IS NULL FOR SHARE`,
          [delivery.vehicleId],
        );
        if (vehicle.rows.length === 0) {
          await client.query("ROLLBACK");
          return "vehicle_unavailable";
        }
        registration = String(vehicle.rows[0].registration);
      }
      const allocated = await client.query(
        `SELECT app.allocate_waybill_number($1, COALESCE(
           (SELECT settings #>> '{numbering,waybillPrefix}'
            FROM app.business_settings_revision
            ORDER BY revision_number DESC LIMIT 1), 'BJH/WB')) AS waybill_number`,
        [year],
      );
      const inserted = await client.query(
        `INSERT INTO app.delivery
          (job_id, waybill_number, driver_id, vehicle_id, driver_name,
           driver_phone, vehicle_registration, cargo_description, packages,
           gross_weight_kg, pickup_location, delivery_address, dispatched_by)
         VALUES ($1::uuid, $2, $3::uuid, $4::uuid, $5, $6, $7, $8, $9, $10, $11, $12, $13::uuid)
         RETURNING *`,
        [
          delivery.jobId,
          String(allocated.rows[0].waybill_number),
          delivery.driverId,
          delivery.vehicleId,
          driverName,
          driverPhone,
          registration,
          delivery.cargoDescription,
          delivery.packages,
          delivery.grossWeightKg,
          delivery.pickupLocation,
          delivery.deliveryAddress,
          dispatchedBy,
        ],
      );
      await client.query("COMMIT");
      return this.mapDelivery(inserted.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listDeliveries(jobId: string): Promise<DeliveryRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.delivery
       WHERE job_id = $1::uuid ORDER BY dispatched_at, delivery_id`,
      [jobId],
    );
    return result.rows.map((row) => this.mapDelivery(row));
  }

  async recordProofOfDelivery(
    jobId: string,
    deliveryId: string,
    proof: {
      receiverName: string;
      receiverPhone: string | null;
      deliveredAt: string;
      damageNotes: string | null;
      podDocumentId: string | null;
    },
    recordedBy: string,
  ): Promise<
    DeliveryRecord | "not_found" | "already_delivered" | "document_invalid"
  > {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const current = await client.query(
        `SELECT status FROM app.delivery
         WHERE delivery_id = $2::uuid AND job_id = $1::uuid FOR UPDATE`,
        [jobId, deliveryId],
      );
      if (current.rows.length === 0) {
        await client.query("ROLLBACK");
        return "not_found";
      }
      if (current.rows[0].status === "delivered") {
        await client.query("ROLLBACK");
        return "already_delivered";
      }
      if (proof.podDocumentId) {
        const document = await client.query(
          `SELECT 1 FROM app.document
           WHERE document_id = $2::uuid AND job_id = $1::uuid
             AND document_type = 'delivery_note'`,
          [jobId, proof.podDocumentId],
        );
        if (document.rows.length === 0) {
          await client.query("ROLLBACK");
          return "document_invalid";
        }
      }
      const updated = await client.query(
        `UPDATE app.delivery
         SET status = 'delivered', receiver_name = $3, receiver_phone = $4,
             delivered_at = $5::timestamptz, damage_notes = $6,
             pod_document_id = $7::uuid, pod_recorded_by = $8::uuid,
             pod_recorded_at = clock_timestamp()
         WHERE delivery_id = $2::uuid AND job_id = $1::uuid
         RETURNING *`,
        [
          jobId,
          deliveryId,
          proof.receiverName,
          proof.receiverPhone,
          proof.deliveredAt,
          proof.damageNotes,
          proof.podDocumentId,
          recordedBy,
        ],
      );
      await client.query("COMMIT");
      return this.mapDelivery(updated.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createInvoice(invoice: {
    jobId: string | null;
    customerCompanyId: string;
    shipment: InvoiceShipment | null;
    currency: string;
    lines: InvoiceLineRecord[];
    dueDate: string | null;
    notes: string | null;
    bankAccounts: BankAccount[] | null;
    totals: InvoiceTotals;
    createdBy: string;
  }): Promise<InvoiceRecord> {
    const inserted = await this.pool.query(
      // The number is taken with the insert, so a printed draft already has
      // it and a failed insert leaves no gap.
      `INSERT INTO app.invoice
        (job_id, customer_company_id, currency, lines, due_date, notes,
         subtotal_minor, tax_lines, tax_total_minor, total_minor, created_by,
         bank_account, shipment, invoice_number)
       VALUES ($1::uuid, $12::uuid, $2, $3::jsonb, $4::date, $5, $6, $7::jsonb,
         $8, $9, $10::uuid, $11::jsonb, $13::jsonb,
         app.allocate_invoice_number($14::integer, COALESCE(
           (SELECT settings #>> '{numbering,invoicePrefix}'
            FROM app.business_settings_revision
            ORDER BY revision_number DESC LIMIT 1), 'BJH/INV')))
       RETURNING *, to_char(due_date, 'YYYY-MM-DD') AS due_date_text`,
      [
        invoice.jobId,
        invoice.currency,
        JSON.stringify(invoice.lines),
        invoice.dueDate,
        invoice.notes,
        invoice.totals.subtotalMinor,
        JSON.stringify(invoice.totals.taxLines),
        invoice.totals.taxTotalMinor,
        invoice.totals.totalMinor,
        invoice.createdBy,
        invoice.bankAccounts ? JSON.stringify(invoice.bankAccounts) : null,
        invoice.customerCompanyId,
        invoice.shipment ? JSON.stringify(invoice.shipment) : null,
        new Date().getUTCFullYear(),
      ],
    );
    return this.mapInvoice(inserted.rows[0]);
  }

  async listInvoices(ownerId: string): Promise<InvoiceRecord[]> {
    const result = await this.pool.query(
      `SELECT *, to_char(due_date, 'YYYY-MM-DD') AS due_date_text
       FROM app.invoice WHERE ${ownedBy()} ORDER BY created_at, invoice_id`,
      [ownerId],
    );
    return result.rows.map((row) => this.mapInvoice(row));
  }

  async listInvoicePayments(ownerId: string): Promise<InvoicePaymentRecord[]> {
    const result = await this.pool.query(
      `SELECT ${PAYMENT_COLUMNS}
       FROM app.invoice_payment p
       JOIN app.invoice i ON i.invoice_id = p.invoice_id
       LEFT JOIN app.invoice_payment_reversal r ON r.payment_id = p.payment_id
       WHERE ${ownedBy("i.")}
       ORDER BY p.recorded_at, p.payment_id`,
      [ownerId],
    );
    return result.rows.map((row) => this.mapPayment(row));
  }

  async listReportInvoices(
    from: string,
    to: string,
    scope: JobScope,
  ): Promise<ReportInvoiceRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT i.*, to_char(i.due_date, 'YYYY-MM-DD') AS due_date_text,
              job.file_number, company.company_name AS customer_company_name
       FROM app.invoice i
       LEFT JOIN app.job job ON job.job_id = i.job_id
       JOIN app.customer_company company ON company.company_id = i.customer_company_id
       WHERE i.status = 'issued'
         AND i.issued_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Accra')
         AND i.issued_at < (($2::date + 1)::timestamp AT TIME ZONE 'Africa/Accra')
         AND ($3::uuid[] IS NULL OR i.customer_company_id = ANY($3::uuid[]))
         AND ($4::text[] IS NULL OR job.job_id IS NULL OR job.service_line = ANY($4::text[]))
       ORDER BY i.issued_at, i.invoice_number`,
      [from, to, scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    return result.rows.map((row) => ({
      jobId: row.job_id ? String(row.job_id) : null,
      fileNumber: row.file_number ? String(row.file_number) : null,
      customerCompanyName: String(row.customer_company_name),
      invoice: this.mapInvoice(row),
    }));
  }

  async listReportPayments(
    from: string,
    to: string,
    scope: JobScope,
  ): Promise<ReportPaymentRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT ${PAYMENT_COLUMNS}, job.job_id, job.file_number,
              i.customer_company_id,
              company.company_name AS customer_company_name,
              i.currency, i.invoice_number
       FROM app.invoice_payment p
       JOIN app.invoice i ON i.invoice_id = p.invoice_id AND i.status = 'issued'
       LEFT JOIN app.job job ON job.job_id = i.job_id
       JOIN app.customer_company company ON company.company_id = i.customer_company_id
       LEFT JOIN app.invoice_payment_reversal r ON r.payment_id = p.payment_id
       WHERE p.received_on >= $1::date AND p.received_on <= $2::date
         AND ($3::uuid[] IS NULL OR i.customer_company_id = ANY($3::uuid[]))
         AND ($4::text[] IS NULL OR job.job_id IS NULL OR job.service_line = ANY($4::text[]))
       ORDER BY p.received_on, p.recorded_at, p.payment_id`,
      [from, to, scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    return result.rows.map((row) => ({
      jobId: row.job_id ? String(row.job_id) : null,
      fileNumber: row.file_number ? String(row.file_number) : null,
      customerCompanyId: String(row.customer_company_id),
      customerCompanyName: String(row.customer_company_name),
      currency: String(row.currency),
      invoiceNumber: String(row.invoice_number),
      payment: this.mapPayment(row),
    }));
  }

  async updateInvoice(
    ownerId: string,
    invoiceId: string,
    edit: {
      currency: string;
      shipment: InvoiceShipment | null;
      lines: InvoiceLineRecord[];
      dueDate: string | null;
      notes: string | null;
      bankAccounts: BankAccount[] | null;
      totals: InvoiceTotals;
      editedBy: string;
    },
  ): Promise<InvoiceRecord | "not_found" | "void" | "has_payments"> {
    const values = [
      edit.currency,
      JSON.stringify(edit.lines),
      edit.dueDate,
      edit.notes,
      edit.totals.subtotalMinor,
      JSON.stringify(edit.totals.taxLines),
      edit.totals.taxTotalMinor,
      edit.totals.totalMinor,
      edit.bankAccounts ? JSON.stringify(edit.bankAccounts) : null,
      edit.shipment ? JSON.stringify(edit.shipment) : null,
    ];
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const current = await client.query(
        `SELECT status, to_jsonb(invoice) AS previous, revision,
           ROW(lines, due_date, notes, subtotal_minor, tax_lines,
               tax_total_minor, total_minor, shipment)
           IS DISTINCT FROM
           ROW($3::jsonb, $4::date, $5, $6::bigint, $7::jsonb, $8::bigint,
               $9::bigint, $10::jsonb) AS changed,
           EXISTS (
             SELECT 1 FROM app.invoice_payment p
             WHERE p.invoice_id = invoice.invoice_id
               AND NOT EXISTS (
                 SELECT 1 FROM app.invoice_payment_reversal r
                 WHERE r.payment_id = p.payment_id)
           ) AS has_payments
         FROM app.invoice AS invoice
         WHERE invoice_id = $2::uuid AND ${ownedBy("invoice.")} FOR UPDATE`,
        // $1 is the owner and $2 the invoice; the content follows from $3.
        [
          ownerId,
          invoiceId,
          values[1],
          values[2],
          values[3],
          values[4],
          values[5],
          values[6],
          values[7],
          values[9],
        ],
      );
      if (current.rows.length === 0) {
        await client.query("ROLLBACK");
        return "not_found";
      }
      const row = current.rows[0];
      if (row.status === "void") {
        await client.query("ROLLBACK");
        return "void";
      }
      // An issued invoice is edited only while nothing is paid on it.
      const revises = row.status === "issued" && row.changed === true;
      if (revises && row.has_payments === true) {
        await client.query("ROLLBACK");
        return "has_payments";
      }
      if (revises) {
        await client.query(
          `INSERT INTO app.invoice_revision
            (invoice_id, revision, previous, edited_by)
           VALUES ($1::uuid, $2::integer + 1, $3::jsonb, $4::uuid)`,
          [
            invoiceId,
            Number(row.revision),
            JSON.stringify(row.previous),
            edit.editedBy,
          ],
        );
      }
      const updated = await client.query(
        `UPDATE app.invoice
         SET currency = $3, lines = $4::jsonb, due_date = $5::date, notes = $6,
             subtotal_minor = $7, tax_lines = $8::jsonb, tax_total_minor = $9,
             total_minor = $10, bank_account = $11::jsonb,
             shipment = $12::jsonb, updated_at = clock_timestamp(),
             revision = revision + $13::integer,
             revised_at = CASE WHEN $13::integer = 1
               THEN clock_timestamp() ELSE revised_at END,
             revised_by = CASE WHEN $13::integer = 1
               THEN $14::uuid ELSE revised_by END
         WHERE invoice_id = $2::uuid AND ${ownedBy()}
         RETURNING *, to_char(due_date, 'YYYY-MM-DD') AS due_date_text`,
        [
          ownerId,
          invoiceId,
          ...values.slice(0, 8),
          values[8],
          values[9],
          revises ? 1 : 0,
          edit.editedBy,
        ],
      );
      await client.query("COMMIT");
      return this.mapInvoice(updated.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async issueInvoice(
    ownerId: string,
    invoiceId: string,
    issue: {
      issuedBy: string;
      year: number;
      dueDate: string | null;
      totals: InvoiceTotals;
    },
  ): Promise<InvoiceRecord | "not_found" | "not_draft" | "no_lines"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const current = await client.query(
        `SELECT status, invoice_number, jsonb_array_length(lines) AS line_count
         FROM app.invoice
         WHERE invoice_id = $2::uuid AND ${ownedBy()} FOR UPDATE`,
        [ownerId, invoiceId],
      );
      if (current.rows.length === 0) {
        await client.query("ROLLBACK");
        return "not_found";
      }
      if (current.rows[0].status !== "draft") {
        await client.query("ROLLBACK");
        return "not_draft";
      }
      if (Number(current.rows[0].line_count) === 0) {
        await client.query("ROLLBACK");
        return "no_lines";
      }
      // The number was given at creation; only a draft from before that rule
      // still needs one.
      const invoiceNumber = current.rows[0].invoice_number
        ? String(current.rows[0].invoice_number)
        : String(
            (
              await client.query(
                `SELECT app.allocate_invoice_number($1, COALESCE(
                   (SELECT settings #>> '{numbering,invoicePrefix}'
                    FROM app.business_settings_revision
                    ORDER BY revision_number DESC LIMIT 1), 'BJH/INV')) AS invoice_number`,
                [issue.year],
              )
            ).rows[0].invoice_number,
          );
      const updated = await client.query(
        `UPDATE app.invoice
         SET status = 'issued', invoice_number = $3, issued_by = $4::uuid,
             issued_at = clock_timestamp(), due_date = $5::date,
             subtotal_minor = $6, tax_lines = $7::jsonb, tax_total_minor = $8,
             total_minor = $9, updated_at = clock_timestamp()
         WHERE invoice_id = $2::uuid AND ${ownedBy()}
         RETURNING *, to_char(due_date, 'YYYY-MM-DD') AS due_date_text`,
        [
          ownerId,
          invoiceId,
          invoiceNumber,
          issue.issuedBy,
          issue.dueDate,
          issue.totals.subtotalMinor,
          JSON.stringify(issue.totals.taxLines),
          issue.totals.taxTotalMinor,
          issue.totals.totalMinor,
        ],
      );
      await client.query("COMMIT");
      return this.mapInvoice(updated.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async voidInvoice(
    ownerId: string,
    invoiceId: string,
    voidedBy: string,
    reason: string,
  ): Promise<InvoiceRecord | "not_found" | "already_void" | "has_payments"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const current = await client.query(
        `SELECT status FROM app.invoice
         WHERE invoice_id = $2::uuid AND ${ownedBy()} FOR UPDATE`,
        [ownerId, invoiceId],
      );
      if (current.rows.length === 0) {
        await client.query("ROLLBACK");
        return "not_found";
      }
      if (current.rows[0].status === "void") {
        await client.query("ROLLBACK");
        return "already_void";
      }
      const standing = await client.query(
        `SELECT 1 FROM app.invoice_payment p
         WHERE p.invoice_id = $1::uuid
           AND NOT EXISTS (
             SELECT 1 FROM app.invoice_payment_reversal r WHERE r.payment_id = p.payment_id
           )`,
        [invoiceId],
      );
      if (standing.rows.length > 0) {
        await client.query("ROLLBACK");
        return "has_payments";
      }
      const updated = await client.query(
        `UPDATE app.invoice
         SET status = 'void', voided_by = $3::uuid, voided_at = clock_timestamp(),
             void_reason = $4, updated_at = clock_timestamp()
         WHERE invoice_id = $2::uuid AND ${ownedBy()}
         RETURNING *, to_char(due_date, 'YYYY-MM-DD') AS due_date_text`,
        [ownerId, invoiceId, voidedBy, reason],
      );
      await client.query("COMMIT");
      return this.mapInvoice(updated.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listInvoiceAcceptances(
    ownerId: string,
  ): Promise<InvoiceAcceptanceRecord[]> {
    const result = await this.pool.query(
      `SELECT a.* FROM app.invoice_acceptance a
       JOIN app.invoice i ON i.invoice_id = a.invoice_id
       WHERE ${ownedBy("i.")}
       ORDER BY a.accepted_at`,
      [ownerId],
    );
    return result.rows.map((row) => this.mapInvoiceAcceptance(row));
  }

  async recordInvoiceAcceptance(
    ownerId: string,
    invoiceId: string,
    acceptance: {
      acceptedBy: string;
      signatoryName: string;
      via: InvoiceAcceptanceRecord["via"];
    },
  ): Promise<
    InvoiceAcceptanceRecord | "not_found" | "not_issued" | "already_accepted"
  > {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const invoice = await client.query(
        `SELECT status FROM app.invoice
         WHERE invoice_id = $2::uuid AND ${ownedBy()} FOR UPDATE`,
        [ownerId, invoiceId],
      );
      if (invoice.rows.length === 0) {
        await client.query("ROLLBACK");
        return "not_found";
      }
      if (invoice.rows[0].status !== "issued") {
        await client.query("ROLLBACK");
        return "not_issued";
      }
      const inserted = await client.query(
        `INSERT INTO app.invoice_acceptance
           (invoice_id, accepted_by, signatory_name, via)
         VALUES ($1::uuid, $2::uuid, $3, $4)
         ON CONFLICT (invoice_id) DO NOTHING
         RETURNING *`,
        [
          invoiceId,
          acceptance.acceptedBy,
          acceptance.signatoryName,
          acceptance.via,
        ],
      );
      await client.query("COMMIT");
      return inserted.rows.length === 0
        ? "already_accepted"
        : this.mapInvoiceAcceptance(inserted.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listJobAssignments(jobId: string): Promise<JobAssignmentRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.job_assignment WHERE job_id = $1::uuid
       ORDER BY assigned_at, assignment_id`,
      [jobId],
    );
    return result.rows.map((row) => this.mapJobAssignment(row));
  }

  async assignJob(
    jobId: string,
    assignment: {
      userId: string;
      kind: JobAssignmentRecord["kind"];
      assignedBy: string;
      overrideReason: string | null;
    },
  ): Promise<JobAssignmentRecord | "already_on_job"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Serialises assignments on one job, so two people cannot both become lead.
      await client.query(
        "SELECT 1 FROM app.job WHERE job_id = $1::uuid FOR UPDATE",
        [jobId],
      );
      const existing = await client.query(
        `SELECT kind FROM app.job_assignment
         WHERE job_id = $1::uuid AND user_id = $2::uuid AND removed_at IS NULL`,
        [jobId, assignment.userId],
      );
      // An assistant may be promoted to lead; anything else is a repeat.
      const promoting =
        assignment.kind === "lead" && existing.rows[0]?.kind === "assistant";
      if (existing.rows.length > 0 && !promoting) {
        await client.query("ROLLBACK");
        return "already_on_job";
      }
      await client.query(
        `UPDATE app.job_assignment
         SET removed_by = $2::uuid, removed_at = clock_timestamp()
         WHERE job_id = $1::uuid AND removed_at IS NULL
           AND (($3 = 'lead' AND kind = 'lead') OR user_id = $4::uuid)`,
        [jobId, assignment.assignedBy, assignment.kind, assignment.userId],
      );
      const inserted = await client.query(
        `INSERT INTO app.job_assignment
           (job_id, user_id, kind, assigned_by, override_reason)
         VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5)
         RETURNING *`,
        [
          jobId,
          assignment.userId,
          assignment.kind,
          assignment.assignedBy,
          assignment.overrideReason,
        ],
      );
      await client.query("COMMIT");
      return this.mapJobAssignment(inserted.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async removeJobAssignment(
    jobId: string,
    assignmentId: string,
    removedBy: string,
  ): Promise<JobAssignmentRecord | "not_found"> {
    const result = await this.pool.query(
      `UPDATE app.job_assignment
       SET removed_by = $3::uuid, removed_at = clock_timestamp()
       WHERE job_id = $1::uuid AND assignment_id = $2::uuid
         AND removed_at IS NULL
       RETURNING *`,
      [jobId, assignmentId, removedBy],
    );
    return result.rows.length === 0
      ? "not_found"
      : this.mapJobAssignment(result.rows[0]);
  }

  private mapInvoiceAcceptance(
    row: Record<string, unknown>,
  ): InvoiceAcceptanceRecord {
    return {
      invoiceId: String(row.invoice_id),
      acceptedAt: this.toIsoString(row.accepted_at),
      acceptedBy: String(row.accepted_by),
      signatoryName: String(row.signatory_name),
      via: row.via as InvoiceAcceptanceRecord["via"],
    };
  }

  private mapJobAssignment(row: Record<string, unknown>): JobAssignmentRecord {
    return {
      id: String(row.assignment_id),
      jobId: String(row.job_id),
      userId: String(row.user_id),
      kind: row.kind as JobAssignmentRecord["kind"],
      assignedBy: String(row.assigned_by),
      assignedAt: this.toIsoString(row.assigned_at),
      overrideReason: (row.override_reason as string | null) ?? null,
      removedBy: (row.removed_by as string | null) ?? null,
      removedAt: row.removed_at ? this.toIsoString(row.removed_at) : null,
    };
  }

  async listLeadActivities(leadId: string): Promise<LeadActivityRecord[]> {
    const result = await this.pool.query(
      `SELECT activity.*, author.email AS created_by_email,
              NULLIF(btrim(author.raw_user_meta_data->>'full_name'), '') AS created_by_name
       FROM app.lead_activity AS activity
       LEFT JOIN auth.users AS author ON author.id = activity.created_by
       WHERE activity.lead_id = $1::uuid
       ORDER BY activity.occurred_at DESC, activity.activity_id`,
      [leadId],
    );
    return result.rows.map((row) => this.mapLeadActivity(row));
  }

  async addLeadActivity(activity: {
    leadId: string;
    kind: LeadActivityRecord["kind"];
    note: string;
    occurredAt: string;
    createdBy: string;
  }): Promise<LeadActivityRecord | "not_found"> {
    const result = await this.pool.query(
      `WITH added AS (
         INSERT INTO app.lead_activity (lead_id, kind, note, occurred_at, created_by)
         SELECT lead_id, $2, $3, $4::timestamptz, $5::uuid
         FROM app.lead WHERE lead_id = $1::uuid
         RETURNING *
       )
       SELECT added.*, author.email AS created_by_email,
              NULLIF(btrim(author.raw_user_meta_data->>'full_name'), '') AS created_by_name
       FROM added LEFT JOIN auth.users AS author ON author.id = added.created_by`,
      [
        activity.leadId,
        activity.kind,
        activity.note,
        activity.occurredAt,
        activity.createdBy,
      ],
    );
    return result.rows[0] ? this.mapLeadActivity(result.rows[0]) : "not_found";
  }

  async winLeadsForAcceptedQuote(
    companyId: string,
    quoteRequestId: string | null,
  ): Promise<number> {
    const result = await this.pool.query(
      `UPDATE app.lead
       SET stage = 'won',
           customer_company_id = COALESCE(customer_company_id, $1::uuid),
           lost_reason = NULL,
           stage_changed_at = clock_timestamp(),
           updated_at = clock_timestamp()
       WHERE stage IN ('new', 'contacted', 'replied', 'interested', 'quoted')
         AND (customer_company_id = $1::uuid
           OR ($2::uuid IS NOT NULL AND quote_request_id = $2::uuid))`,
      [companyId, quoteRequestId],
    );
    return result.rowCount ?? 0;
  }

  async markLeadsQuoted(companyId: string): Promise<number> {
    const result = await this.pool.query(
      `UPDATE app.lead
       SET stage = 'quoted',
           stage_changed_at = clock_timestamp(),
           updated_at = clock_timestamp()
       WHERE stage IN ('new', 'contacted', 'replied', 'interested')
         AND customer_company_id = $1::uuid`,
      [companyId],
    );
    return result.rowCount ?? 0;
  }

  async salesPeriod(from: string, to: string): Promise<SalesPeriodRecord> {
    const result = await this.pool.query(
      `SELECT
         (SELECT count(*) FROM app.lead
          WHERE (created_at AT TIME ZONE 'UTC')::date >= $1::date
            AND (created_at AT TIME ZONE 'UTC')::date < $2::date) AS new_leads,
         (SELECT coalesce(json_agg(company.company_name ORDER BY first.accepted_at), '[]'::json)
          FROM (
            SELECT q.customer_company_id, min(d.decided_at) AS accepted_at
            FROM app.quote_decision AS d
            JOIN app.quote AS q ON q.quote_id = d.quote_id
            WHERE d.decision = 'accepted'
            GROUP BY q.customer_company_id
          ) AS first
          JOIN app.customer_company AS company
            ON company.company_id = first.customer_company_id
          WHERE (first.accepted_at AT TIME ZONE 'UTC')::date >= $1::date
            AND (first.accepted_at AT TIME ZONE 'UTC')::date < $2::date
         ) AS converted_companies`,
      [from, to],
    );
    const row = result.rows[0];
    const companies = (row.converted_companies as string[]) ?? [];
    return {
      newLeads: Number(row.new_leads),
      converted: companies.length,
      convertedCompanies: companies,
    };
  }

  async reportSalesAndService(
    from: string,
    to: string,
  ): Promise<SalesServiceReportRecord> {
    const result = await this.pool.query(
      `WITH period_leads AS (
         SELECT source, campaign_id, stage FROM app.lead
         WHERE (created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
       ),
       period_requests AS (
         SELECT request_id, created_at, source, mailbox, kind, reply_sent_at
         FROM app.quote_request
         WHERE (created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
       ),
       first_issue AS (
         SELECT q.quote_id, q.quote_request_id, min(v.issued_at) AS issued_at
         FROM app.quote AS q
         JOIN app.quote_version AS v ON v.quote_id = q.quote_id
         WHERE v.status = 'issued'
         GROUP BY q.quote_id, q.quote_request_id
       ),
       period_decisions AS (
         SELECT decision FROM app.quote_decision
         WHERE (decided_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
       )
       SELECT
         (SELECT count(*) FROM period_leads) AS new_leads,
         (SELECT coalesce(json_object_agg(source, n), '{}'::json)
          FROM (SELECT source, count(*) AS n FROM period_leads GROUP BY source) AS x
         ) AS leads_by_source,
         (SELECT coalesce(json_agg(json_build_object(
                    'campaign', x.name, 'newLeads', x.n, 'won', x.won)
                  ORDER BY x.n DESC, x.name), '[]'::json)
          FROM (SELECT coalesce(campaign.name, 'A campaign that was deleted') AS name,
                       count(*) AS n,
                       count(*) FILTER (WHERE lead.stage = 'won') AS won
                FROM period_leads AS lead
                LEFT JOIN app.lead_campaign AS campaign
                  ON campaign.campaign_id = lead.campaign_id
                WHERE lead.source = 'campaign'
                GROUP BY campaign.campaign_id, campaign.name) AS x
         ) AS leads_by_campaign,
         (SELECT coalesce(json_object_agg(stage, n), '{}'::json)
          FROM (SELECT stage, count(*) AS n FROM app.lead GROUP BY stage) AS x
         ) AS pipeline,
         (SELECT coalesce(json_object_agg(source, n), '{}'::json)
          FROM (SELECT coalesce(source, 'earlier') AS source, count(*) AS n
                FROM period_requests WHERE mailbox = 'quotes'
                GROUP BY coalesce(source, 'earlier')) AS x
         ) AS requests_by_source,
         (SELECT count(*) FROM period_requests WHERE mailbox = 'inquiries') AS inquiries,
         (SELECT count(*) FROM period_requests
          WHERE mailbox = 'inquiries' AND reply_sent_at IS NOT NULL) AS inquiries_answered,
         (SELECT count(*) FROM first_issue
          WHERE (issued_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
         ) AS quotes_issued,
         (SELECT count(*) FROM period_decisions WHERE decision = 'accepted') AS accepted,
         (SELECT count(*) FROM period_decisions WHERE decision = 'rejected') AS rejected,
         (SELECT percentile_cont(0.5) WITHIN GROUP (
            ORDER BY extract(epoch FROM (issue.issued_at - request.created_at)) / 3600)
          FROM period_requests AS request
          JOIN LATERAL (
            SELECT min(issued_at) AS issued_at FROM first_issue
            WHERE first_issue.quote_request_id = request.request_id
          ) AS issue ON issue.issued_at IS NOT NULL
         ) AS median_hours,
         (SELECT count(*) FROM period_requests AS request
          WHERE request.mailbox = 'quotes' AND request.kind IS DISTINCT FROM 'other'
            AND NOT EXISTS (SELECT 1 FROM first_issue
                            WHERE first_issue.quote_request_id = request.request_id)
         ) AS waiting`,
      [from, to],
    );
    const row = result.rows[0];
    const counts = (value: unknown) =>
      Object.fromEntries(
        Object.entries((value as Record<string, unknown>) ?? {}).map(
          ([key, n]) => [key, Number(n)],
        ),
      );
    return {
      newLeads: Number(row.new_leads),
      leadsBySource: counts(row.leads_by_source),
      leadsByCampaign: (
        (row.leads_by_campaign as Array<Record<string, unknown>>) ?? []
      ).map((entry) => ({
        campaign: String(entry.campaign),
        newLeads: Number(entry.newLeads),
        won: Number(entry.won),
      })),
      pipeline: counts(row.pipeline),
      requestsBySource: counts(row.requests_by_source),
      inquiries: Number(row.inquiries),
      inquiriesAnswered: Number(row.inquiries_answered),
      quotesIssued: Number(row.quotes_issued),
      quotesAccepted: Number(row.accepted),
      quotesRejected: Number(row.rejected),
      medianHoursToQuote:
        row.median_hours === null
          ? null
          : Math.round(Number(row.median_hours) * 10) / 10,
      waitingForQuote: Number(row.waiting),
    };
  }

  private mapLeadActivity(row: Record<string, unknown>): LeadActivityRecord {
    return {
      id: String(row.activity_id),
      leadId: String(row.lead_id),
      kind: row.kind as LeadActivityRecord["kind"],
      note: String(row.note),
      occurredAt: this.toIsoString(row.occurred_at),
      createdBy: String(row.created_by),
      createdByName: row.created_by_email
        ? staffDisplayName({
            name: row.created_by_name ? String(row.created_by_name) : null,
            email: String(row.created_by_email),
          })
        : null,
    };
  }

  async countWorkspaceBadges(
    serviceLines: ServiceLine[] | null,
  ): Promise<WorkspaceBadgeCounts> {
    const result = await this.pool.query(
      `SELECT
         (SELECT count(*) FROM app.quote_request AS r
          WHERE r.mailbox = 'quotes' AND r.inbound_email_id IS NOT NULL
            AND r.reviewed_at IS NULL) AS new_quote_requests,
         (SELECT count(*) FROM app.quote_request AS r
          WHERE r.mailbox = 'inquiries' AND r.inbound_email_id IS NOT NULL
            AND r.escalated_at IS NOT NULL AND r.reply_sent_at IS NULL)
           AS inquiries_for_a_person,
         (SELECT count(*) FROM app.quote AS q
          WHERE ($1::text[] IS NULL OR q.service_line = ANY($1::text[]))
            AND (SELECT v.status FROM app.quote_version AS v
                 WHERE v.quote_id = q.quote_id
                 ORDER BY v.version_number DESC LIMIT 1) = 'draft')
           AS draft_quotes,
         (SELECT count(*) FROM app.notification AS n
          WHERE n.created_at >= clock_timestamp() - interval '7 days'
            AND ($1::text[] IS NULL OR n.job_id IS NULL OR EXISTS (
              SELECT 1 FROM app.job AS scoped
              WHERE scoped.job_id = n.job_id
                AND scoped.service_line = ANY($1::text[])))
            AND EXISTS (
              SELECT 1 FROM app.notification_delivery AS d
              WHERE d.notification_id = n.notification_id
                AND d.status = 'failed')) AS failed_messages,
         (SELECT count(*) FROM app.chat_message AS m
          WHERE m.direction = 'from_client' AND m.read_at IS NULL)
           AS chat_unread`,
      [serviceLines],
    );
    const row = result.rows[0];
    return {
      newQuoteRequests: Number(row.new_quote_requests),
      inquiriesForAPerson: Number(row.inquiries_for_a_person),
      draftQuotes: Number(row.draft_quotes),
      failedMessages: Number(row.failed_messages),
      chatUnread: Number(row.chat_unread),
    };
  }

  async listChatThreads(): Promise<ChatThreadRecord[]> {
    const result = await this.pool.query(
      `SELECT DISTINCT ON (m.company_id)
              m.company_id, company.company_name, company.customer_number,
              m.created_at AS last_message_at, m.body AS last_body,
              m.direction AS last_direction,
              (SELECT count(*) FROM app.chat_message AS u
               WHERE u.company_id = m.company_id
                 AND u.direction = 'from_client' AND u.read_at IS NULL) AS unread
       FROM app.chat_message AS m
       JOIN app.customer_company AS company ON company.company_id = m.company_id
       ORDER BY m.company_id, m.created_at DESC, m.message_id DESC`,
    );
    return result.rows
      .map((row) => ({
        companyId: String(row.company_id),
        companyName: String(row.company_name),
        customerNumber: row.customer_number
          ? String(row.customer_number)
          : null,
        lastMessageAt: this.toIsoString(row.last_message_at),
        lastBody: String(row.last_body),
        lastDirection: row.last_direction as ChatMessageRecord["direction"],
        unread: Number(row.unread),
      }))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }

  async listChatMessages(companyId: string): Promise<ChatMessageRecord[]> {
    const result = await this.pool.query(
      `SELECT message.*,
              COALESCE(
                NULLIF(btrim(author.raw_user_meta_data->>'full_name'), ''),
                (SELECT contact.contact_name FROM app.customer_contact contact
                  WHERE contact.company_id = message.company_id
                    AND lower(contact.email) = lower(author.email)
                  ORDER BY contact.created_at LIMIT 1)
              ) AS resolved_name
       FROM app.chat_message message
       LEFT JOIN auth.users author ON author.id = message.author_user_id
       WHERE message.company_id = $1::uuid
       ORDER BY message.created_at, message.message_id`,
      [companyId],
    );
    return result.rows.map((row) => this.mapChatMessage(row));
  }

  async addChatMessage(
    message: Omit<ChatMessageRecord, "id" | "createdAt" | "readAt">,
    emailMessageId: string | null = null,
  ): Promise<ChatMessageRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.chat_message
         (company_id, direction, channel, body, author_user_id, author_name,
          email_from, job_id, email_message_id)
       VALUES ($1::uuid, $2, $3, $4, $5::uuid, $6, $7, $8::uuid, $9)
       RETURNING *`,
      [
        message.companyId,
        message.direction,
        message.channel,
        message.body,
        message.authorUserId,
        message.authorName,
        message.emailFrom,
        message.jobId,
        emailMessageId,
      ],
    );
    return this.mapChatMessage(result.rows[0]);
  }

  async hasChatEmail(emailMessageId: string): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM app.chat_message WHERE email_message_id = $1 LIMIT 1`,
      [emailMessageId],
    );
    return result.rows.length > 0;
  }

  async markChatRead(
    companyId: string,
    direction: ChatMessageRecord["direction"],
  ): Promise<void> {
    await this.pool.query(
      `UPDATE app.chat_message SET read_at = clock_timestamp()
       WHERE company_id = $1::uuid AND direction = $2 AND read_at IS NULL`,
      [companyId, direction],
    );
  }

  // --- Internal team chat (Evans, 2026-11-02) ---

  private static readonly teamConversationSelect = `
    SELECT conversation.*,
           COALESCE((SELECT array_agg(member.user_id::text ORDER BY member.added_at)
                     FROM app.team_conversation_member AS member
                     WHERE member.conversation_id = conversation.conversation_id
                       AND member.left_at IS NULL), '{}') AS member_ids
    FROM app.team_conversation AS conversation`;

  private mapTeamConversation(
    row: Record<string, unknown>,
  ): TeamConversationRecord {
    return {
      id: String(row.conversation_id),
      kind: row.kind as TeamConversationRecord["kind"],
      title: (row.title as string | null) ?? null,
      teamKey: (row.team_key as TeamKey | null) ?? null,
      createdBy: row.created_by ? String(row.created_by) : null,
      createdAt: this.toIsoString(row.created_at),
      memberIds: (row.member_ids as string[] | null) ?? [],
    };
  }

  private mapTeamMessage(row: Record<string, unknown>): TeamMessageRecord {
    return {
      id: String(row.message_id),
      conversationId: String(row.conversation_id),
      authorUserId: row.author_user_id ? String(row.author_user_id) : null,
      body: String(row.body),
      tags: (row.tags as TeamTag[] | null) ?? [],
      createdAt: this.toIsoString(row.created_at),
    };
  }

  async listTeamConversations(
    userId: string,
    teamKeys: TeamKey[],
  ): Promise<TeamConversationSummary[]> {
    const result = await this.pool.query(
      `WITH mine AS (
         ${PostgresDatabaseService.teamConversationSelect}
         WHERE (conversation.kind = 'team' AND conversation.team_key = ANY($2::text[]))
            OR EXISTS (
              SELECT 1 FROM app.team_conversation_member AS member
              WHERE member.conversation_id = conversation.conversation_id
                AND member.user_id = $1::uuid AND member.left_at IS NULL)
       )
       SELECT mine.*, last.body AS last_body,
              last.author_user_id AS last_author, last.created_at AS last_at,
              (SELECT count(*) FROM app.team_message AS unseen
               WHERE unseen.conversation_id = mine.conversation_id
                 AND unseen.author_user_id IS DISTINCT FROM $1::uuid
                 AND unseen.created_at > COALESCE(
                   (SELECT state.last_read_at FROM app.team_read_state AS state
                    WHERE state.conversation_id = mine.conversation_id
                      AND state.user_id = $1::uuid),
                   '-infinity'::timestamptz)) AS unread
       FROM mine
       LEFT JOIN LATERAL (
         SELECT body, author_user_id, created_at FROM app.team_message AS newest
         WHERE newest.conversation_id = mine.conversation_id
         ORDER BY newest.created_at DESC, newest.message_id DESC LIMIT 1
       ) AS last ON true
       ORDER BY COALESCE(last.created_at, mine.created_at) DESC`,
      [userId, teamKeys],
    );
    return result.rows.map((row) => ({
      ...this.mapTeamConversation(row),
      lastMessage: row.last_at
        ? {
            body: String(row.last_body),
            authorUserId: row.last_author ? String(row.last_author) : null,
            createdAt: this.toIsoString(row.last_at),
          }
        : null,
      unread: Number(row.unread),
    }));
  }

  async findTeamConversation(
    id: string,
  ): Promise<TeamConversationRecord | null> {
    const result = await this.pool.query(
      `${PostgresDatabaseService.teamConversationSelect}
       WHERE conversation.conversation_id = $1::uuid`,
      [id],
    );
    return result.rows[0] ? this.mapTeamConversation(result.rows[0]) : null;
  }

  async ensureTeamChannels(): Promise<void> {
    await this.pool.query(
      `INSERT INTO app.team_conversation (kind, title, team_key) VALUES
         ('team', 'Sales', 'sales'),
         ('team', 'Customer Service', 'customer_service'),
         ('team', 'Operations', 'operations'),
         ('team', 'Finance', 'finance')
       ON CONFLICT (team_key) DO NOTHING`,
    );
  }

  async findTeamChannel(teamKey: TeamKey): Promise<TeamConversationRecord> {
    const result = await this.pool.query(
      `${PostgresDatabaseService.teamConversationSelect}
       WHERE conversation.team_key = $1`,
      [teamKey],
    );
    return this.mapTeamConversation(result.rows[0]);
  }

  async findOrCreateDirectConversation(
    userA: string,
    userB: string,
    createdBy: string,
  ): Promise<TeamConversationRecord> {
    const directKey = [userA, userB].sort().join(":");
    const client = await this.pool.connect();
    let id: string;
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO app.team_conversation (kind, direct_key, created_by)
         VALUES ('direct', $1, $2::uuid)
         ON CONFLICT (direct_key) DO NOTHING`,
        [directKey, createdBy],
      );
      const found = await client.query(
        `SELECT conversation_id FROM app.team_conversation WHERE direct_key = $1`,
        [directKey],
      );
      id = String(found.rows[0].conversation_id);
      await client.query(
        `INSERT INTO app.team_conversation_member (conversation_id, user_id, added_by)
         SELECT $1::uuid, unnest($2::uuid[]), $3::uuid
         ON CONFLICT (conversation_id, user_id) DO NOTHING`,
        [id, [userA, userB], createdBy],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    // Read back after the connection is released, not while holding it.
    return (await this.findTeamConversation(id))!;
  }

  async createTeamGroup(
    title: string,
    memberIds: string[],
    createdBy: string,
  ): Promise<TeamConversationRecord> {
    const client = await this.pool.connect();
    let id: string;
    try {
      await client.query("BEGIN");
      const created = await client.query(
        `INSERT INTO app.team_conversation (kind, title, created_by)
         VALUES ('group', $1, $2::uuid) RETURNING conversation_id`,
        [title, createdBy],
      );
      id = String(created.rows[0].conversation_id);
      await client.query(
        `INSERT INTO app.team_conversation_member (conversation_id, user_id, added_by)
         SELECT $1::uuid, member, $3::uuid
         FROM unnest($2::uuid[]) AS member
         ON CONFLICT (conversation_id, user_id) DO NOTHING`,
        [id, [createdBy, ...memberIds], createdBy],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return (await this.findTeamConversation(id))!;
  }

  async addTeamConversationMember(
    conversationId: string,
    userId: string,
    addedBy: string,
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO app.team_conversation_member (conversation_id, user_id, added_by)
       VALUES ($1::uuid, $2::uuid, $3::uuid)
       ON CONFLICT (conversation_id, user_id)
       DO UPDATE SET left_at = NULL, added_by = EXCLUDED.added_by,
                     added_at = clock_timestamp()
       WHERE app.team_conversation_member.left_at IS NOT NULL`,
      [conversationId, userId, addedBy],
    );
  }

  async leaveTeamConversation(
    conversationId: string,
    userId: string,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE app.team_conversation_member SET left_at = clock_timestamp()
       WHERE conversation_id = $1::uuid AND user_id = $2::uuid AND left_at IS NULL`,
      [conversationId, userId],
    );
  }

  async listTeamMessages(
    conversationId: string,
    before: string | null,
    limit: number,
  ): Promise<TeamMessageRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM (
         SELECT * FROM app.team_message
         WHERE conversation_id = $1::uuid
           AND ($2::timestamptz IS NULL OR created_at < $2::timestamptz)
         ORDER BY created_at DESC, message_id DESC
         LIMIT $3::int
       ) AS page
       ORDER BY created_at, message_id`,
      [conversationId, before, limit],
    );
    return result.rows.map((row) => this.mapTeamMessage(row));
  }

  async addTeamMessage(
    message: Omit<TeamMessageRecord, "id" | "createdAt">,
  ): Promise<TeamMessageRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.team_message (conversation_id, author_user_id, body, tags)
       VALUES ($1::uuid, $2::uuid, $3, $4::jsonb)
       RETURNING *`,
      [
        message.conversationId,
        message.authorUserId,
        message.body,
        JSON.stringify(message.tags),
      ],
    );
    return this.mapTeamMessage(result.rows[0]);
  }

  async markTeamConversationRead(
    conversationId: string,
    userId: string,
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO app.team_read_state (conversation_id, user_id, last_read_at)
       VALUES ($1::uuid, $2::uuid, clock_timestamp())
       ON CONFLICT (conversation_id, user_id)
       DO UPDATE SET last_read_at = GREATEST(
         app.team_read_state.last_read_at, EXCLUDED.last_read_at)`,
      [conversationId, userId],
    );
  }

  /** The same job scope rule as `findJob`, for the alias `job`. */
  private static readonly teamJobScope = `
    ($2::uuid[] IS NULL OR job.customer_company_id = ANY($2::uuid[]))
    AND ($3::text[] IS NULL OR job.service_line = ANY($3::text[]))`;

  private async teamTagTargets(
    where: { jobs: string; invoices: string; documents: string },
    first: unknown,
    scope: JobScope,
    limit: number | null,
  ): Promise<TeamTagTargets> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return { jobs: [], invoices: [], documents: [] };
    }
    const params = [
      first,
      scope.companyIds ?? null,
      scope.serviceLines ?? null,
      scope.hiddenDocumentTypes ?? [],
    ];
    const cap = limit === null ? "" : `LIMIT ${Math.trunc(limit)}`;
    const [jobs, invoices, documents] = await Promise.all([
      this.pool.query(
        `SELECT job.job_id, job.file_number FROM app.job AS job
         WHERE ${where.jobs} AND ${PostgresDatabaseService.teamJobScope}
         ORDER BY job.opened_at DESC ${cap}`,
        params.slice(0, 3),
      ),
      this.pool.query(
        `SELECT invoice.invoice_id, invoice.job_id, invoice.invoice_number,
                invoice.status
         FROM app.invoice AS invoice
         JOIN app.job AS job ON job.job_id = invoice.job_id
         WHERE invoice.status <> 'draft' AND ${where.invoices}
           AND ${PostgresDatabaseService.teamJobScope}
         ORDER BY invoice.issued_at DESC ${cap}`,
        params.slice(0, 3),
      ),
      this.pool.query(
        `SELECT document.document_id, document.job_id,
                COALESCE(document.title, latest.original_filename,
                         replace(document.document_type, '_', ' ')) AS label
         FROM app.document AS document
         LEFT JOIN app.job AS job ON job.job_id = document.job_id
         LEFT JOIN LATERAL (
           SELECT original_filename FROM app.document_version AS version
           WHERE version.document_id = document.document_id
           ORDER BY version.version_number DESC LIMIT 1
         ) AS latest ON true
         WHERE ${where.documents}
           AND NOT (document.document_type = ANY($4::text[]))
           AND (($2::uuid[] IS NULL AND $3::text[] IS NULL)
             OR ($2::uuid[] IS NOT NULL
                 AND COALESCE(job.customer_company_id, document.company_id) = ANY($2::uuid[]))
             OR ($3::text[] IS NOT NULL
                 AND (document.job_id IS NULL OR job.service_line = ANY($3::text[]))))
         ORDER BY document.created_at DESC ${cap}`,
        params,
      ),
    ]);
    return {
      jobs: jobs.rows.map((row) => ({
        id: String(row.job_id),
        fileNumber: String(row.file_number),
      })),
      invoices: invoices.rows.map((row) => ({
        id: String(row.invoice_id),
        jobId: String(row.job_id),
        invoiceNumber: String(row.invoice_number),
        status: row.status as "issued" | "void",
      })),
      documents: documents.rows.map((row) => ({
        id: String(row.document_id),
        jobId: row.job_id ? String(row.job_id) : null,
        label: String(row.label),
      })),
    };
  }

  async findTeamTagTargets(
    ids: { jobIds: string[]; invoiceIds: string[]; documentIds: string[] },
    scope: JobScope,
  ): Promise<TeamTagTargets> {
    const all = [...ids.jobIds, ...ids.invoiceIds, ...ids.documentIds];
    if (all.length === 0) return { jobs: [], invoices: [], documents: [] };
    return this.teamTagTargets(
      {
        jobs: "job.job_id = ANY($1::uuid[])",
        invoices: "invoice.invoice_id = ANY($1::uuid[])",
        documents: "document.document_id = ANY($1::uuid[])",
      },
      all,
      scope,
      null,
    );
  }

  async searchTeamTagTargets(
    term: string,
    scope: JobScope,
  ): Promise<TeamTagTargets> {
    return this.teamTagTargets(
      {
        jobs: "strpos(lower(job.file_number), lower($1::text)) > 0",
        invoices: "strpos(lower(invoice.invoice_number), lower($1::text)) > 0",
        documents: `strpos(lower(COALESCE(document.title, '') || ' ' ||
                     COALESCE(latest.original_filename, '')), lower($1::text)) > 0`,
      },
      term,
      scope,
      6,
    );
  }

  async findCompanyByCustomerNumber(
    customerNumber: string,
  ): Promise<string | null> {
    const result = await this.pool.query(
      `SELECT company_id FROM app.customer_company
       WHERE upper(customer_number) = upper($1)`,
      [customerNumber],
    );
    return result.rows[0] ? String(result.rows[0].company_id) : null;
  }

  /** Messages saved before names existed carry an email: show it as a tidy name. */
  private chatAuthorName(name: string | null): string | null {
    return name?.includes("@") ? staffDisplayName({ email: name }) : name;
  }

  private mapChatMessage(row: Record<string, unknown>): ChatMessageRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    return {
      id: String(row.message_id),
      companyId: String(row.company_id),
      direction: row.direction as ChatMessageRecord["direction"],
      channel: row.channel as ChatMessageRecord["channel"],
      body: String(row.body),
      authorUserId: optional(row.author_user_id),
      authorName: this.chatAuthorName(
        optional(row.resolved_name) ?? optional(row.author_name),
      ),
      emailFrom: optional(row.email_from),
      jobId: optional(row.job_id),
      createdAt: this.toIsoString(row.created_at),
      readAt: row.read_at ? this.toIsoString(row.read_at) : null,
    };
  }

  async createSupportRequest(
    request: Omit<
      SupportRequestRecord,
      "id" | "companyName" | "status" | "messages" | "createdAt" | "updatedAt"
    >,
  ): Promise<SupportRequestRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.support_request (reporter_user_id, reporter_email,
         reporter_kind, company_id, kind, description, page_path, user_agent,
         last_error)
       VALUES ($1::uuid, $2, $3, $4::uuid, $5, $6, $7, $8, $9)
       RETURNING support_request_id`,
      [
        request.reporterUserId,
        request.reporterEmail,
        request.reporterKind,
        request.companyId,
        request.kind,
        request.description,
        request.pagePath,
        request.userAgent,
        request.lastError,
      ],
    );
    return (await this.findSupportRequest(
      String(result.rows[0].support_request_id),
    ))!;
  }

  async listSupportRequests(
    reporterUserId?: string,
  ): Promise<SupportRequestRecord[]> {
    const result = await this.pool.query(
      `SELECT request.*, company.company_name,
              NULLIF(btrim(reporter.raw_user_meta_data->>'full_name'), '') AS reporter_name
       FROM app.support_request request
       LEFT JOIN app.customer_company company USING (company_id)
       LEFT JOIN auth.users reporter ON reporter.id = request.reporter_user_id
       WHERE $1::uuid IS NULL OR request.reporter_user_id = $1::uuid
       ORDER BY request.created_at DESC, request.support_request_id
       LIMIT 500`,
      [reporterUserId ?? null],
    );
    const messages = await this.supportMessages(
      result.rows.map((row) => String(row.support_request_id)),
    );
    return result.rows.map((row) =>
      this.mapSupportRequest(
        row,
        messages.get(String(row.support_request_id)) ?? [],
      ),
    );
  }

  async addSupportMessage(
    id: string,
    message: {
      authorUserId: string;
      authorRole: SupportMessageRecord["authorRole"];
      body: string;
    },
  ): Promise<SupportRequestRecord | null> {
    // One statement, so a reply and the status change it causes never part.
    const result = await this.pool.query(
      `WITH inserted AS (
         INSERT INTO app.support_message
           (support_request_id, author_user_id, author_role, body)
         SELECT support_request_id, $2::uuid, $3::text, $4
         FROM app.support_request
         WHERE support_request_id = $1::uuid
         RETURNING support_request_id
       )
       UPDATE app.support_request request
       SET status = CASE
             WHEN $3::text = 'support' AND request.status = 'new' THEN 'in_progress'
             WHEN $3::text = 'reporter' AND request.status = 'done' THEN 'new'
             ELSE request.status
           END,
           updated_at = clock_timestamp()
       FROM inserted
       WHERE request.support_request_id = inserted.support_request_id`,
      [id, message.authorUserId, message.authorRole, message.body],
    );
    return (result.rowCount ?? 0) > 0 ? this.findSupportRequest(id) : null;
  }

  private async supportMessages(
    requestIds: string[],
  ): Promise<Map<string, SupportMessageRecord[]>> {
    const byRequest = new Map<string, SupportMessageRecord[]>();
    if (requestIds.length === 0) return byRequest;
    const result = await this.pool.query(
      `SELECT message.*, author.email AS author_email,
              NULLIF(btrim(author.raw_user_meta_data->>'full_name'), '') AS author_name
       FROM app.support_message message
       LEFT JOIN auth.users author ON author.id = message.author_user_id
       WHERE message.support_request_id = ANY($1::uuid[])
       ORDER BY message.created_at, message.support_message_id`,
      [requestIds],
    );
    for (const row of result.rows) {
      const requestId = String(row.support_request_id);
      const list = byRequest.get(requestId) ?? [];
      list.push({
        id: String(row.support_message_id),
        authorRole: row.author_role as SupportMessageRecord["authorRole"],
        authorName: row.author_email
          ? staffDisplayName({
              name: row.author_name ? String(row.author_name) : null,
              email: String(row.author_email),
            })
          : null,
        body: String(row.body),
        createdAt: this.toIsoString(row.created_at),
      });
      byRequest.set(requestId, list);
    }
    return byRequest;
  }

  async setSupportRequestStatus(
    id: string,
    status: SupportRequestRecord["status"],
  ): Promise<SupportRequestRecord | null> {
    const result = await this.pool.query(
      `UPDATE app.support_request
       SET status = $2, updated_at = clock_timestamp()
       WHERE support_request_id = $1::uuid`,
      [id, status],
    );
    return (result.rowCount ?? 0) > 0 ? this.findSupportRequest(id) : null;
  }

  async findSupportRequest(id: string): Promise<SupportRequestRecord | null> {
    const result = await this.pool.query(
      `SELECT request.*, company.company_name,
              NULLIF(btrim(reporter.raw_user_meta_data->>'full_name'), '') AS reporter_name
       FROM app.support_request request
       LEFT JOIN app.customer_company company USING (company_id)
       LEFT JOIN auth.users reporter ON reporter.id = request.reporter_user_id
       WHERE request.support_request_id = $1::uuid`,
      [id],
    );
    if (!result.rows[0]) return null;
    const messages = await this.supportMessages([id]);
    return this.mapSupportRequest(result.rows[0], messages.get(id) ?? []);
  }

  private mapSupportRequest(
    row: Record<string, unknown>,
    messages: SupportMessageRecord[],
  ): SupportRequestRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    return {
      id: String(row.support_request_id),
      reporterUserId: String(row.reporter_user_id),
      reporterEmail: optional(row.reporter_email),
      reporterName: row.reporter_email
        ? staffDisplayName({
            name: optional(row.reporter_name),
            email: String(row.reporter_email),
          })
        : null,
      reporterKind: row.reporter_kind as SupportRequestRecord["reporterKind"],
      companyId: optional(row.company_id),
      companyName: optional(row.company_name),
      kind: row.kind as SupportRequestRecord["kind"],
      description: String(row.description),
      pagePath: optional(row.page_path),
      userAgent: optional(row.user_agent),
      lastError: optional(row.last_error),
      status: row.status as SupportRequestRecord["status"],
      messages,
      createdAt: this.toIsoString(row.created_at),
      updatedAt: this.toIsoString(row.updated_at),
    };
  }

  async listAssistantConversations(
    userId: string,
  ): Promise<
    Array<Pick<AssistantConversationRecord, "id" | "title" | "updatedAt">>
  > {
    const result = await this.pool.query(
      `SELECT conversation_id, title, updated_at
       FROM app.assistant_conversation
       WHERE user_id = $1::uuid
       ORDER BY updated_at DESC, conversation_id
       LIMIT 200`,
      [userId],
    );
    return result.rows.map((row) => ({
      id: String(row.conversation_id),
      title: String(row.title),
      updatedAt: this.toIsoString(row.updated_at),
    }));
  }

  async getAssistantConversation(
    id: string,
    userId: string,
  ): Promise<AssistantConversationRecord | null> {
    const result = await this.pool.query(
      `SELECT * FROM app.assistant_conversation
       WHERE conversation_id = $1::uuid AND user_id = $2::uuid`,
      [id, userId],
    );
    return result.rows[0]
      ? this.mapAssistantConversation(result.rows[0])
      : null;
  }

  async createAssistantConversation(conversation: {
    userId: string;
    title: string;
    messages: unknown[];
    lines: AssistantLine[];
  }): Promise<AssistantConversationRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.assistant_conversation (user_id, title, messages, lines)
       VALUES ($1::uuid, $2, $3::jsonb, $4::jsonb)
       RETURNING *`,
      [
        conversation.userId,
        conversation.title,
        JSON.stringify(conversation.messages),
        JSON.stringify(conversation.lines),
      ],
    );
    return this.mapAssistantConversation(result.rows[0]);
  }

  async updateAssistantConversation(
    id: string,
    userId: string,
    contents: { messages: unknown[]; lines: AssistantLine[] },
  ): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE app.assistant_conversation
       SET messages = $3::jsonb, lines = $4::jsonb, updated_at = clock_timestamp()
       WHERE conversation_id = $1::uuid AND user_id = $2::uuid`,
      [
        id,
        userId,
        JSON.stringify(contents.messages),
        JSON.stringify(contents.lines),
      ],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async deleteAssistantConversation(
    id: string,
    userId: string,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM app.assistant_conversation
       WHERE conversation_id = $1::uuid AND user_id = $2::uuid`,
      [id, userId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  private mapAssistantConversation(
    row: Record<string, unknown>,
  ): AssistantConversationRecord {
    return {
      id: String(row.conversation_id),
      title: String(row.title),
      messages: row.messages as unknown[],
      lines: row.lines as AssistantLine[],
      updatedAt: this.toIsoString(row.updated_at),
    };
  }

  async listStaffNotifications(
    userId: string,
  ): Promise<StaffNotificationRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.staff_notification
       WHERE user_id = $1::uuid AND dismissed_at IS NULL
       ORDER BY due_at, notification_id`,
      [userId],
    );
    return result.rows.map((row) => this.mapStaffNotification(row));
  }

  async createStaffReminder(reminder: {
    userId: string;
    quoteRequestId: string | null;
    jobId?: string | null;
    title: string;
    note: string | null;
    dueAt: string;
    createdBy: string;
  }): Promise<StaffNotificationRecord> {
    const result = await this.pool.query(
      `INSERT INTO app.staff_notification
         (user_id, kind, quote_request_id, job_id, title, note, due_at, created_by)
       VALUES ($1::uuid, 'reminder', $2::uuid, $7::uuid, $3, $4, $5::timestamptz, $6::uuid)
       RETURNING *`,
      [
        reminder.userId,
        reminder.quoteRequestId,
        reminder.title,
        reminder.note,
        reminder.dueAt,
        reminder.createdBy,
        reminder.jobId ?? null,
      ],
    );
    return this.mapStaffNotification(result.rows[0]);
  }

  async updateStaffNotification(
    userId: string,
    notificationId: string,
    change: { dismiss: true } | { dueAt: string },
  ): Promise<StaffNotificationRecord | "not_found"> {
    const result = await this.pool.query(
      `UPDATE app.staff_notification
       SET dismissed_at = CASE WHEN $3::boolean THEN clock_timestamp() ELSE dismissed_at END,
           due_at = COALESCE($4::timestamptz, due_at)
       WHERE notification_id = $2::uuid AND user_id = $1::uuid
         AND dismissed_at IS NULL
       RETURNING *`,
      [
        userId,
        notificationId,
        "dismiss" in change,
        "dueAt" in change ? change.dueAt : null,
      ],
    );
    return result.rows.length === 0
      ? "not_found"
      : this.mapStaffNotification(result.rows[0]);
  }

  async raiseOverdueRequestNotices(
    afterHours: number,
    withinDays: number,
  ): Promise<number> {
    const result = await this.pool.query(
      `INSERT INTO app.staff_notification (user_id, kind, quote_request_id, title)
       SELECT desk.user_id,
              CASE WHEN r.mailbox = 'inquiries' THEN 'inquiry_overdue' ELSE 'request_overdue' END,
              r.request_id,
              left(CASE WHEN r.mailbox = 'inquiries'
                     THEN 'No reply yet to the inquiry from ' || r.company_name
                     ELSE 'No quote sent yet for the request from ' || r.company_name
                   END, 200)
       FROM app.quote_request AS r
       CROSS JOIN (
         SELECT DISTINCT user_id FROM app.staff_role_assignment
         WHERE role_key = 'customer_service_rep' AND revoked_at IS NULL
       ) AS desk
       WHERE r.created_at <= clock_timestamp() - make_interval(hours => $1)
         AND r.created_at >= clock_timestamp() - make_interval(days => $2)
         AND r.kind IS DISTINCT FROM 'other'
         AND CASE WHEN r.mailbox = 'inquiries'
               THEN r.reply_sent_at IS NULL
               ELSE NOT EXISTS (
                 SELECT 1 FROM app.quote AS q
                 JOIN app.quote_version AS v ON v.quote_id = q.quote_id
                 WHERE q.quote_request_id = r.request_id AND v.status = 'issued')
             END
       ON CONFLICT (user_id, kind, quote_request_id) WHERE kind <> 'reminder'
       DO NOTHING`,
      [afterHours, withinDays],
    );
    return result.rowCount ?? 0;
  }

  async raiseEtaDueNotices(withinDays: number): Promise<number> {
    // Each open job's newest ETA; the ones already passed.
    const current = `
      SELECT DISTINCT ON (e.job_id) e.eta_id, e.eta_at, e.job_id
      FROM app.eta_event AS e
      JOIN app.job AS j ON j.job_id = e.job_id
      WHERE j.status NOT IN ('closed', 'cancelled')
      ORDER BY e.job_id, e.recorded_at DESC, e.eta_id DESC`;
    // An older notice whose ETA was replaced, or whose job closed, is stale.
    await this.pool.query(
      `UPDATE app.staff_notification AS n
       SET dismissed_at = clock_timestamp()
       WHERE n.kind = 'eta_due' AND n.dismissed_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM (${current}) AS latest
           WHERE latest.job_id = n.job_id
             AND n.dedupe_key = 'eta:' || latest.eta_id || ':due')`,
    );
    const result = await this.pool.query(
      `WITH due AS (
         SELECT latest.*, j.file_number
         FROM (${current}) AS latest
         JOIN app.job AS j ON j.job_id = latest.job_id
         WHERE latest.eta_at <= clock_timestamp()
           AND latest.eta_at >= clock_timestamp() - make_interval(days => $1)
       ),
       people AS (
         SELECT due.job_id, a.user_id
         FROM due
         JOIN app.job_assignment AS a
           ON a.job_id = due.job_id AND a.removed_at IS NULL
         UNION
         SELECT due.job_id, admin.user_id
         FROM due
         CROSS JOIN (
           SELECT DISTINCT user_id FROM app.staff_role_assignment
           WHERE role_key = 'super_admin' AND revoked_at IS NULL
         ) AS admin
         WHERE NOT EXISTS (
           SELECT 1 FROM app.job_assignment AS a
           WHERE a.job_id = due.job_id AND a.removed_at IS NULL)
       )
       INSERT INTO app.staff_notification
         (user_id, kind, job_id, dedupe_key, title, note, due_at)
       SELECT people.user_id, 'eta_due', due.job_id,
              'eta:' || due.eta_id || ':due',
              left('Job ' || due.file_number || ' has reached its ETA', 200),
              'ETA ' || to_char(due.eta_at AT TIME ZONE 'UTC', 'FMDD Mon YYYY, HH24:MI')
                || ' (UTC). Check whether the shipment has arrived, then dismiss this.',
              due.eta_at
       FROM due
       JOIN people ON people.job_id = due.job_id
       ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL
       DO NOTHING`,
      [withinDays],
    );
    return result.rowCount ?? 0;
  }

  private mapStaffNotification(
    row: Record<string, unknown>,
  ): StaffNotificationRecord {
    return {
      id: String(row.notification_id),
      userId: String(row.user_id),
      kind: row.kind as StaffNotificationRecord["kind"],
      quoteRequestId: row.quote_request_id
        ? String(row.quote_request_id)
        : null,
      vehicleId: row.vehicle_id ? String(row.vehicle_id) : null,
      jobId: row.job_id ? String(row.job_id) : null,
      title: String(row.title),
      note: (row.note as string | null) ?? null,
      dueAt: this.toIsoString(row.due_at),
      createdAt: this.toIsoString(row.created_at),
      createdBy: row.created_by ? String(row.created_by) : null,
      dismissedAt: row.dismissed_at ? this.toIsoString(row.dismissed_at) : null,
    };
  }

  async recordInvoicePayment(
    ownerId: string,
    invoiceId: string,
    payment: {
      amountMinor: number;
      receivedOn: string;
      method: InvoicePaymentRecord["method"];
      reference: string | null;
      evidenceDocumentId: string | null;
      note: string | null;
    },
    recordedBy: string,
    year: number,
  ): Promise<
    | InvoicePaymentRecord
    | "not_found"
    | "not_issued"
    | "exceeds_balance"
    | "document_invalid"
  > {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // The invoice row is locked so simultaneous payments are checked one by one.
      const invoice = await client.query(
        `SELECT status, total_minor FROM app.invoice
         WHERE invoice_id = $2::uuid AND ${ownedBy()} FOR UPDATE`,
        [ownerId, invoiceId],
      );
      if (invoice.rows.length === 0) {
        await client.query("ROLLBACK");
        return "not_found";
      }
      if (invoice.rows[0].status !== "issued") {
        await client.query("ROLLBACK");
        return "not_issued";
      }
      const standing = await client.query(
        `SELECT COALESCE(sum(p.amount_minor), 0) AS paid
         FROM app.invoice_payment p
         WHERE p.invoice_id = $1::uuid
           AND NOT EXISTS (
             SELECT 1 FROM app.invoice_payment_reversal r WHERE r.payment_id = p.payment_id
           )`,
        [invoiceId],
      );
      if (
        Number(standing.rows[0].paid) + payment.amountMinor >
        Number(invoice.rows[0].total_minor)
      ) {
        await client.query("ROLLBACK");
        return "exceeds_balance";
      }
      if (payment.evidenceDocumentId) {
        const document = await client.query(
          `SELECT 1 FROM app.document
           WHERE document_id = $2::uuid AND job_id = $1::uuid`,
          [ownerId, payment.evidenceDocumentId],
        );
        if (document.rows.length === 0) {
          await client.query("ROLLBACK");
          return "document_invalid";
        }
      }
      const receipt = await client.query(
        `SELECT app.allocate_receipt_number($1, COALESCE(
           (SELECT settings #>> '{numbering,receiptPrefix}'
            FROM app.business_settings_revision
            ORDER BY revision_number DESC LIMIT 1), 'BJH/RCT')) AS receipt_number`,
        [year],
      );
      const inserted = await client.query(
        `INSERT INTO app.invoice_payment
          (invoice_id, receipt_number, amount_minor, received_on, method,
           reference, evidence_document_id, note, recorded_by)
         VALUES ($1::uuid, $2, $3, $4::date, $5, $6, $7::uuid, $8, $9::uuid)
         RETURNING payment_id`,
        [
          invoiceId,
          String(receipt.rows[0].receipt_number),
          payment.amountMinor,
          payment.receivedOn,
          payment.method,
          payment.reference,
          payment.evidenceDocumentId,
          payment.note,
          recordedBy,
        ],
      );
      const saved = await this.selectPayment(
        client,
        String(inserted.rows[0].payment_id),
      );
      await client.query("COMMIT");
      return saved;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listBatchReceipt(
    batchId: string,
    companyIds?: string[],
  ): Promise<BatchReceiptLine[]> {
    const result = await this.pool.query(
      `SELECT ${PAYMENT_COLUMNS}, i.invoice_number, i.currency, i.total_minor,
              i.total_minor - COALESCE((
                SELECT sum(s.amount_minor) FROM app.invoice_payment s
                WHERE s.invoice_id = i.invoice_id
                  AND NOT EXISTS (
                    SELECT 1 FROM app.invoice_payment_reversal sr
                    WHERE sr.payment_id = s.payment_id)
              ), 0) AS outstanding_minor,
              job.job_id, job.file_number, i.customer_company_id,
              company.company_name AS customer_company_name
       FROM app.invoice_payment p
       JOIN app.invoice i ON i.invoice_id = p.invoice_id
       LEFT JOIN app.job job ON job.job_id = i.job_id
       JOIN app.customer_company company ON company.company_id = i.customer_company_id
       LEFT JOIN app.invoice_payment_reversal r ON r.payment_id = p.payment_id
       WHERE p.batch_id = $1::uuid
         AND ($2::uuid[] IS NULL OR i.customer_company_id = ANY($2::uuid[]))
       ORDER BY i.invoice_number, p.payment_id`,
      [batchId, companyIds ?? null],
    );
    return result.rows.map((row) => ({
      payment: this.mapPayment(row),
      invoiceNumber: String(row.invoice_number),
      jobId: row.job_id ? String(row.job_id) : null,
      fileNumber: row.file_number ? String(row.file_number) : null,
      customerCompanyId: String(row.customer_company_id),
      customerCompanyName: String(row.customer_company_name),
      currency: String(row.currency),
      invoiceTotalMinor: Number(row.total_minor),
      invoiceOutstandingMinor: Number(row.outstanding_minor),
    }));
  }

  async recordPaymentBatch(
    batch: {
      companyId: string | null;
      currency: string | null;
      totalMinor: number | null;
      receivedOn: string;
      method: InvoicePaymentRecord["method"];
      reference: string | null;
      note: string | null;
      allocations: Array<{ invoiceId: string; amountMinor: number }>;
    },
    recordedBy: string,
    year: number,
    scope: JobScope,
  ): Promise<PaymentBatchResult> {
    const missing: PaymentBatchResult = {
      failed: "not_found",
      invoiceNumber: null,
    };
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return missing;
    }
    const allocated = batch.allocations.reduce(
      (sum, item) => sum + item.amountMinor,
      0,
    );
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const fail = async (
        failure: Extract<PaymentBatchResult, { failed: unknown }>,
      ) => {
        await client.query("ROLLBACK");
        return failure;
      };
      let companyId = batch.companyId;
      let currency = batch.currency;
      let recorded: PaymentBatchLine[] = [];
      if (batch.allocations.length > 0) {
        const outcome = await this.allocateToInvoices(
          client,
          batch.allocations,
          {
            receivedOn: batch.receivedOn,
            method: batch.method,
            reference: batch.reference,
            note: batch.note,
            creditId: null,
            year,
          },
          recordedBy,
          scope,
        );
        if ("failed" in outcome) return fail(outcome);
        if (companyId && companyId !== outcome.companyId) {
          return fail({ failed: "company_mismatch", invoiceNumber: null });
        }
        if (currency && currency !== outcome.currency) {
          return fail({ failed: "currency_mismatch", invoiceNumber: null });
        }
        companyId = outcome.companyId;
        currency = outcome.currency;
        recorded = outcome.recorded;
      } else {
        // No invoice: the whole payment becomes credit for this customer.
        const company = await client.query(
          `SELECT 1 FROM app.customer_company
           WHERE company_id = $1::uuid
             AND ($2::uuid[] IS NULL OR company_id = ANY($2::uuid[]))`,
          [companyId, scope.companyIds ?? null],
        );
        if (company.rows.length === 0) return fail(missing);
      }
      const leftover = (batch.totalMinor ?? allocated) - allocated;
      let credit: CustomerCreditRecord | null = null;
      if (leftover > 0) {
        const receipt = await this.allocateReceiptNumber(client, year);
        const inserted = await client.query(
          `INSERT INTO app.customer_credit
            (company_id, currency, amount_minor, received_on, method,
             reference, note, receipt_number, recorded_by)
           VALUES ($1::uuid, $2, $3, $4::date, $5, $6, $7, $8, $9::uuid)
           RETURNING credit_id`,
          [
            companyId,
            currency,
            leftover,
            batch.receivedOn,
            batch.method,
            batch.reference,
            batch.note,
            receipt,
            recordedBy,
          ],
        );
        credit = (
          await this.selectCredits(client, {
            creditId: String(inserted.rows[0].credit_id),
          })
        )[0];
      }
      await client.query("COMMIT");
      return {
        recorded,
        credit,
        companyId: companyId!,
        currency: currency!,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listCustomerCredits(
    companyId: string | null,
    scope: JobScope,
  ): Promise<CustomerCreditRecord[]> {
    if (scope.companyIds?.length === 0) return [];
    return this.selectCredits(this.pool, {
      companyId,
      companyIds: scope.companyIds ?? null,
    });
  }

  async applyCustomerCredit(
    creditId: string,
    allocations: Array<{ invoiceId: string; amountMinor: number }>,
    appliedBy: string,
    appliedOn: string,
    scope: JobScope,
  ): Promise<PaymentBatchResult> {
    const missing: PaymentBatchResult = {
      failed: "not_found",
      invoiceNumber: null,
    };
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return missing;
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const fail = async (
        failure: Extract<PaymentBatchResult, { failed: unknown }>,
      ) => {
        await client.query("ROLLBACK");
        return failure;
      };
      // Locked first, so two applications cannot both spend the same credit.
      const locked = await client.query(
        `SELECT credit_id FROM app.customer_credit
         WHERE credit_id = $1::uuid
           AND ($2::uuid[] IS NULL OR company_id = ANY($2::uuid[]))
         FOR UPDATE`,
        [creditId, scope.companyIds ?? null],
      );
      if (locked.rows.length === 0) return fail(missing);
      const [credit] = await this.selectCredits(client, { creditId });
      const wanted = allocations.reduce(
        (sum, item) => sum + item.amountMinor,
        0,
      );
      if (credit.reversal || wanted > credit.availableMinor) {
        return fail({ failed: "exceeds_credit", invoiceNumber: null });
      }
      const outcome = await this.allocateToInvoices(
        client,
        allocations,
        {
          receivedOn: appliedOn,
          method: credit.method,
          reference: `Credit ${credit.receiptNumber}`,
          note: null,
          creditId,
          year: 0,
        },
        appliedBy,
        scope,
      );
      if ("failed" in outcome) return fail(outcome);
      if (outcome.companyId !== credit.companyId) {
        return fail({ failed: "company_mismatch", invoiceNumber: null });
      }
      if (outcome.currency !== credit.currency) {
        return fail({ failed: "currency_mismatch", invoiceNumber: null });
      }
      const [after] = await this.selectCredits(client, { creditId });
      await client.query("COMMIT");
      return { ...outcome, credit: after };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async reverseCustomerCredit(
    creditId: string,
    reason: string,
    reversedBy: string,
    scope: JobScope,
  ): Promise<
    CustomerCreditRecord | "not_found" | "already_reversed" | "applied"
  > {
    if (scope.companyIds?.length === 0) return "not_found";
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query(
        `SELECT credit_id FROM app.customer_credit
         WHERE credit_id = $1::uuid
           AND ($2::uuid[] IS NULL OR company_id = ANY($2::uuid[]))
         FOR UPDATE`,
        [creditId, scope.companyIds ?? null],
      );
      if (locked.rows.length === 0) {
        await client.query("ROLLBACK");
        return "not_found";
      }
      const [credit] = await this.selectCredits(client, { creditId });
      const refusal = credit.reversal
        ? "already_reversed"
        : credit.appliedMinor > 0
          ? "applied"
          : null;
      if (refusal) {
        await client.query("ROLLBACK");
        return refusal;
      }
      await client.query(
        `UPDATE app.customer_credit
         SET reversed_at = clock_timestamp(), reversed_by = $2::uuid,
             reversal_reason = $3
         WHERE credit_id = $1::uuid`,
        [creditId, reversedBy, reason],
      );
      const [after] = await this.selectCredits(client, { creditId });
      await client.query("COMMIT");
      return after;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async allocateReceiptNumber(
    client: PostgresClient,
    year: number,
  ): Promise<string> {
    const receipt = await client.query(
      `SELECT app.allocate_receipt_number($1, COALESCE(
         (SELECT settings #>> '{numbering,receiptPrefix}'
          FROM app.business_settings_revision
          ORDER BY revision_number DESC LIMIT 1), 'BJH/RCT')) AS receipt_number`,
      [year],
    );
    return String(receipt.rows[0].receipt_number);
  }

  /**
   * Inside the caller's transaction: sets amounts against issued invoices of
   * one customer and currency, each within what it still owes. New money gets
   * one receipt: on one invoice its own, across several a batch whose receipt
   * lists them all. A payment from credit gets none.
   */
  private async allocateToInvoices(
    client: PostgresClient,
    allocations: Array<{ invoiceId: string; amountMinor: number }>,
    payment: {
      receivedOn: string;
      method: InvoicePaymentRecord["method"];
      reference: string | null;
      note: string | null;
      creditId: string | null;
      year: number;
    },
    recordedBy: string,
    scope: JobScope,
  ): Promise<
    | Extract<PaymentBatchResult, { failed: unknown }>
    | { recorded: PaymentBatchLine[]; companyId: string; currency: string }
  > {
    const ids = allocations.map((item) => item.invoiceId);
    // Locked in a fixed order so two simultaneous batches cannot deadlock,
    // and each invoice's balance is checked one batch at a time.
    const found = await client.query(
      `SELECT i.invoice_id, i.invoice_number, i.status, i.total_minor, i.currency,
              i.job_id, i.customer_company_id
       FROM app.invoice i
       LEFT JOIN app.job job ON job.job_id = i.job_id
       WHERE i.invoice_id = ANY($1::uuid[])
         AND ($2::uuid[] IS NULL OR i.customer_company_id = ANY($2::uuid[]))
         AND ($3::text[] IS NULL OR job.job_id IS NULL OR job.service_line = ANY($3::text[]))
       ORDER BY i.invoice_id
       FOR UPDATE OF i`,
      [ids, scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    if (found.rows.length !== ids.length) {
      return { failed: "not_found", invoiceNumber: null };
    }
    const byId = new Map(
      found.rows.map((row) => [String(row.invoice_id), row]),
    );
    const numberOf = (row: Record<string, unknown>) =>
      row.invoice_number ? String(row.invoice_number) : null;
    const first = found.rows[0];
    for (const row of found.rows) {
      if (row.status !== "issued") {
        return { failed: "not_issued", invoiceNumber: numberOf(row) };
      }
      if (row.customer_company_id !== first.customer_company_id) {
        return { failed: "mixed_customers", invoiceNumber: numberOf(row) };
      }
      if (row.currency !== first.currency) {
        return { failed: "mixed_currencies", invoiceNumber: numberOf(row) };
      }
    }
    const standing = await client.query(
      `SELECT p.invoice_id, sum(p.amount_minor) AS paid
       FROM app.invoice_payment p
       WHERE p.invoice_id = ANY($1::uuid[])
         AND NOT EXISTS (
           SELECT 1 FROM app.invoice_payment_reversal r WHERE r.payment_id = p.payment_id
         )
       GROUP BY p.invoice_id`,
      [ids],
    );
    const paidBefore = new Map(
      standing.rows.map((row) => [String(row.invoice_id), Number(row.paid)]),
    );
    for (const allocation of allocations) {
      const row = byId.get(allocation.invoiceId)!;
      if (
        (paidBefore.get(allocation.invoiceId) ?? 0) + allocation.amountMinor >
        Number(row.total_minor)
      ) {
        return { failed: "exceeds_balance", invoiceNumber: numberOf(row) };
      }
    }
    const recorded: PaymentBatchLine[] = [];
    let batchId: string | null = null;
    let batchReceipt: string | null = null;
    if (!payment.creditId && allocations.length > 1) {
      batchReceipt = await this.allocateReceiptNumber(client, payment.year);
      const batch = await client.query(
        `INSERT INTO app.payment_batch (receipt_number) VALUES ($1)
         RETURNING batch_id`,
        [batchReceipt],
      );
      batchId = String(batch.rows[0].batch_id);
    }
    for (const allocation of allocations) {
      const row = byId.get(allocation.invoiceId)!;
      const receipt = payment.creditId
        ? null
        : (batchReceipt ??
          (await this.allocateReceiptNumber(client, payment.year)));
      const inserted = await client.query(
        `INSERT INTO app.invoice_payment
          (invoice_id, receipt_number, amount_minor, received_on, method,
           reference, evidence_document_id, note, recorded_by, credit_id, batch_id)
         VALUES ($1::uuid, $2, $3, $4::date, $5, $6, NULL, $7, $8::uuid, $9::uuid, $10::uuid)
         RETURNING payment_id`,
        [
          allocation.invoiceId,
          receipt,
          allocation.amountMinor,
          payment.receivedOn,
          payment.method,
          payment.reference,
          payment.note,
          recordedBy,
          payment.creditId,
          batchId,
        ],
      );
      recorded.push({
        payment: await this.selectPayment(
          client,
          String(inserted.rows[0].payment_id),
        ),
        invoiceNumber: numberOf(row) ?? "",
        jobId: String(row.job_id),
        balanceMinor:
          Number(row.total_minor) -
          (paidBefore.get(allocation.invoiceId) ?? 0) -
          allocation.amountMinor,
      });
    }
    return {
      recorded,
      companyId: String(first.customer_company_id),
      currency: String(first.currency),
    };
  }

  /** Credits with what is applied and left, by id or by customer (within companyIds). */
  private async selectCredits(
    client: PostgresClient | PostgresPool,
    filter: {
      creditId?: string;
      companyId?: string | null;
      companyIds?: string[] | null;
    },
  ): Promise<CustomerCreditRecord[]> {
    const result = await client.query(
      `SELECT c.*, to_char(c.received_on, 'YYYY-MM-DD') AS received_on_text,
              company.company_name,
              COALESCE((
                SELECT sum(p.amount_minor) FROM app.invoice_payment p
                WHERE p.credit_id = c.credit_id
                  AND NOT EXISTS (
                    SELECT 1 FROM app.invoice_payment_reversal r
                    WHERE r.payment_id = p.payment_id)
              ), 0) AS applied_minor
       FROM app.customer_credit c
       JOIN app.customer_company company ON company.company_id = c.company_id
       WHERE ($1::uuid IS NULL OR c.credit_id = $1::uuid)
         AND ($2::uuid IS NULL OR c.company_id = $2::uuid)
         AND ($3::uuid[] IS NULL OR c.company_id = ANY($3::uuid[]))
       ORDER BY c.received_on DESC, c.recorded_at DESC`,
      [
        filter.creditId ?? null,
        filter.companyId ?? null,
        filter.companyIds ?? null,
      ],
    );
    return result.rows.map((row) => {
      const amount = Number(row.amount_minor);
      const applied = Number(row.applied_minor);
      const optional = (value: unknown) => (value ? String(value) : null);
      return {
        id: String(row.credit_id),
        companyId: String(row.company_id),
        companyName: String(row.company_name),
        currency: String(row.currency),
        amountMinor: amount,
        appliedMinor: applied,
        availableMinor: row.reversed_at ? 0 : amount - applied,
        receivedOn: String(row.received_on_text),
        method: row.method as InvoicePaymentRecord["method"],
        reference: optional(row.reference),
        note: optional(row.note),
        receiptNumber: String(row.receipt_number),
        recordedBy: String(row.recorded_by),
        recordedAt: this.toIsoString(row.recorded_at),
        reversal: row.reversed_at
          ? {
              reason: String(row.reversal_reason),
              reversedBy: String(row.reversed_by),
              reversedAt: this.toIsoString(row.reversed_at),
            }
          : null,
      };
    });
  }

  async reverseInvoicePayment(
    ownerId: string,
    invoiceId: string,
    paymentId: string,
    reason: string,
    reversedBy: string,
  ): Promise<InvoicePaymentRecord | "not_found" | "already_reversed"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const payment = await client.query(
        `SELECT 1
         FROM app.invoice_payment p
         JOIN app.invoice i ON i.invoice_id = p.invoice_id
         WHERE p.payment_id = $3::uuid AND p.invoice_id = $2::uuid
           AND ${ownedBy("i.")}
         FOR UPDATE OF p`,
        [ownerId, invoiceId, paymentId],
      );
      if (payment.rows.length === 0) {
        await client.query("ROLLBACK");
        return "not_found";
      }
      // A separate statement, so a reversal committed while this one waited
      // for the row lock is seen.
      const reversed = await client.query(
        `SELECT 1 FROM app.invoice_payment_reversal WHERE payment_id = $1::uuid`,
        [paymentId],
      );
      if (reversed.rows.length > 0) {
        await client.query("ROLLBACK");
        return "already_reversed";
      }
      await client.query(
        `INSERT INTO app.invoice_payment_reversal (payment_id, reason, reversed_by)
         VALUES ($1::uuid, $2, $3::uuid)`,
        [paymentId, reason, reversedBy],
      );
      const saved = await this.selectPayment(client, paymentId);
      await client.query("COMMIT");
      return saved;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async selectPayment(
    client: {
      query: (
        text: string,
        values: unknown[],
      ) => Promise<{ rows: Record<string, unknown>[] }>;
    },
    paymentId: string,
  ): Promise<InvoicePaymentRecord> {
    const result = await client.query(
      `SELECT ${PAYMENT_COLUMNS}
       FROM app.invoice_payment p
       LEFT JOIN app.invoice_payment_reversal r ON r.payment_id = p.payment_id
       WHERE p.payment_id = $1::uuid`,
      [paymentId],
    );
    return this.mapPayment(result.rows[0]);
  }

  async addJobCorrespondence(entry: {
    jobId: string;
    channel: JobCorrespondenceRecord["channel"];
    direction: JobCorrespondenceRecord["direction"];
    occurredAt: string;
    counterparty: string | null;
    subject: string | null;
    body: string;
    documentId: string | null;
    recordedBy: string;
  }): Promise<JobCorrespondenceRecord | "document_invalid"> {
    if (entry.documentId) {
      const document = await this.pool.query(
        `SELECT 1 FROM app.document
         WHERE document_id = $2::uuid AND job_id = $1::uuid`,
        [entry.jobId, entry.documentId],
      );
      if (document.rows.length === 0) return "document_invalid";
    }
    const inserted = await this.pool.query(
      `INSERT INTO app.job_correspondence
        (job_id, channel, direction, occurred_at, counterparty, subject, body,
         document_id, recorded_by)
       VALUES ($1::uuid, $2, $3, $4::timestamptz, $5, $6, $7, $8::uuid, $9::uuid)
       RETURNING *`,
      [
        entry.jobId,
        entry.channel,
        entry.direction,
        entry.occurredAt,
        entry.counterparty,
        entry.subject,
        entry.body,
        entry.documentId,
        entry.recordedBy,
      ],
    );
    return this.mapCorrespondence(inserted.rows[0]);
  }

  async listJobCorrespondence(
    jobId: string,
  ): Promise<JobCorrespondenceRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.job_correspondence
       WHERE job_id = $1::uuid ORDER BY occurred_at DESC, recorded_at DESC, entry_id`,
      [jobId],
    );
    return result.rows.map((row) => this.mapCorrespondence(row));
  }

  private mapCorrespondence(
    row: Record<string, unknown>,
  ): JobCorrespondenceRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    return {
      id: String(row.entry_id),
      jobId: String(row.job_id),
      channel: row.channel as JobCorrespondenceRecord["channel"],
      direction: row.direction as JobCorrespondenceRecord["direction"],
      occurredAt: this.toIsoString(row.occurred_at),
      counterparty: optional(row.counterparty),
      subject: optional(row.subject),
      body: String(row.body),
      documentId: optional(row.document_id),
      recordedBy: String(row.recorded_by),
      recordedAt: this.toIsoString(row.recorded_at),
    };
  }

  private readonly expenseColumns = `expense.*,
       to_char(expense.spent_on, 'YYYY-MM-DD') AS spent_on_text,
       author.email AS recorded_by_email,
       NULLIF(btrim(author.raw_user_meta_data->>'full_name'), '') AS recorded_by_name`;

  /** The shared WHERE clause of the expense list and its sums ($1..$7). */
  private expenseFilter(filter: BusinessExpenseFilter) {
    const search = filter.search
      ? `%${filter.search.replace(/[\\%_]/g, (match) => `\\${match}`)}%`
      : null;
    return {
      where: `expense.category = ANY($1::text[])
         AND ($2::date IS NULL OR expense.spent_on >= $2::date)
         AND ($3::date IS NULL OR expense.spent_on <= $3::date)
         AND ($4::text IS NULL OR expense.payment_method = $4)
         AND ($5::text IS NULL OR expense.currency = $5)
         AND ($6::text IS NULL
              OR expense.description ILIKE $6 OR expense.payee ILIKE $6
              OR expense.reference ILIKE $6 OR expense.note ILIKE $6)`,
      values: [
        filter.categories,
        filter.from,
        filter.to,
        filter.paymentMethod,
        filter.currency,
        search,
      ] as unknown[],
    };
  }

  async listBusinessExpenses(
    filter: BusinessExpenseFilter,
  ): Promise<BusinessExpenseRecord[]> {
    const { where, values } = this.expenseFilter(filter);
    const result = await this.pool.query(
      `SELECT ${this.expenseColumns}
       FROM app.business_expense AS expense
       LEFT JOIN auth.users AS author ON author.id = expense.recorded_by
       WHERE ${where}
         AND ($7::boolean OR expense.voided_at IS NULL)
       ORDER BY expense.spent_on DESC, expense.recorded_at DESC
       LIMIT 2000`,
      [...values, filter.includeVoided],
    );
    return result.rows.map((row) => this.mapExpense(row));
  }

  async sumBusinessExpenses(filter: BusinessExpenseFilter): Promise<
    Array<{
      category: string;
      currency: string;
      amountMinor: number;
      count: number;
    }>
  > {
    const { where, values } = this.expenseFilter(filter);
    const result = await this.pool.query(
      `SELECT expense.category, expense.currency,
              sum(expense.amount_minor)::bigint AS amount_minor,
              count(*)::int AS expense_count
       FROM app.business_expense AS expense
       WHERE ${where} AND expense.voided_at IS NULL
       GROUP BY expense.category, expense.currency`,
      values,
    );
    return result.rows.map((row) => ({
      category: String(row.category),
      currency: String(row.currency),
      amountMinor: Number(row.amount_minor),
      count: Number(row.expense_count),
    }));
  }

  async sumBusinessExpensesByMonth(categories: string[], from: string) {
    const result = await this.pool.query(
      `SELECT to_char(expense.spent_on, 'YYYY-MM') AS month, expense.currency,
              sum(expense.amount_minor)::bigint AS amount_minor
       FROM app.business_expense AS expense
       WHERE expense.category = ANY($1::text[])
         AND expense.spent_on >= $2::date
         AND expense.voided_at IS NULL
       GROUP BY 1, 2
       ORDER BY 1, 2`,
      [categories, from],
    );
    return result.rows.map((row) => ({
      month: String(row.month),
      currency: String(row.currency),
      amountMinor: Number(row.amount_minor),
    }));
  }

  async createBusinessExpense(
    expense: Omit<
      BusinessExpenseRecord,
      "id" | "recordedByName" | "recordedAt" | "voidedAt" | "voidReason"
    >,
  ): Promise<BusinessExpenseRecord> {
    const result = await this.pool.query(
      `WITH added AS (
         INSERT INTO app.business_expense
           (spent_on, category, description, payee, amount_minor, currency,
            payment_method, reference, note, recorded_by)
         VALUES ($1::date, $2, $3, $4, $5, $6, $7, $8, $9, $10::uuid)
         RETURNING *
       )
       SELECT ${this.expenseColumns}
       FROM added AS expense
       LEFT JOIN auth.users AS author ON author.id = expense.recorded_by`,
      [
        expense.spentOn,
        expense.category,
        expense.description,
        expense.payee,
        expense.amountMinor,
        expense.currency,
        expense.paymentMethod,
        expense.reference,
        expense.note,
        expense.recordedBy,
      ],
    );
    return this.mapExpense(result.rows[0]);
  }

  async voidBusinessExpense(
    id: string,
    voidedBy: string,
    reason: string,
  ): Promise<BusinessExpenseRecord | "voided" | null> {
    const result = await this.pool.query(
      `WITH changed AS (
         UPDATE app.business_expense
         SET voided_at = clock_timestamp(), voided_by = $2::uuid, void_reason = $3
         WHERE expense_id = $1::uuid AND voided_at IS NULL
         RETURNING *
       )
       SELECT ${this.expenseColumns}
       FROM changed AS expense
       LEFT JOIN auth.users AS author ON author.id = expense.recorded_by`,
      [id, voidedBy, reason],
    );
    if (result.rows[0]) return this.mapExpense(result.rows[0]);
    const existing = await this.pool.query(
      `SELECT 1 FROM app.business_expense WHERE expense_id = $1::uuid`,
      [id],
    );
    return existing.rows.length > 0 ? "voided" : null;
  }

  /** The category of one expense, so the service can check who may void it. */
  async businessExpenseCategory(id: string): Promise<string | null> {
    const result = await this.pool.query(
      `SELECT category FROM app.business_expense WHERE expense_id = $1::uuid`,
      [id],
    );
    return result.rows[0] ? String(result.rows[0].category) : null;
  }

  async listWarehouseLocations(): Promise<WarehouseLocationRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.warehouse_location ORDER BY lower(location_name)`,
    );
    return result.rows.map((row) => this.mapLocation(row));
  }

  async createWarehouseLocation(
    name: string,
    createdBy: string,
  ): Promise<WarehouseLocationRecord | "duplicate_name"> {
    const result = await this.pool.query(
      `INSERT INTO app.warehouse_location (location_name, created_by)
       VALUES ($1, $2::uuid)
       ON CONFLICT DO NOTHING
       RETURNING *`,
      [name, createdBy],
    );
    return result.rows[0] ? this.mapLocation(result.rows[0]) : "duplicate_name";
  }

  async setWarehouseLocationActive(
    id: string,
    active: boolean,
  ): Promise<WarehouseLocationRecord | null> {
    const result = await this.pool.query(
      `UPDATE app.warehouse_location
       SET deactivated_at = CASE WHEN $2 THEN NULL ELSE COALESCE(deactivated_at, clock_timestamp()) END
       WHERE location_id = $1::uuid
       RETURNING *`,
      [id, active],
    );
    return result.rows[0] ? this.mapLocation(result.rows[0]) : null;
  }

  async addStockMovement(movement: {
    jobId: string;
    locationId: string;
    kind: StockMovementRecord["kind"];
    item: string;
    unit: string;
    quantity: number;
    conditionNotes: string | null;
    reference: string | null;
    occurredAt: string;
    recordedBy: string;
  }): Promise<
    StockMovementRecord | "location_unavailable" | "insufficient_stock"
  > {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const location = await client.query(
        `SELECT 1 FROM app.warehouse_location
         WHERE location_id = $1::uuid AND deactivated_at IS NULL FOR SHARE`,
        [movement.locationId],
      );
      if (location.rows.length === 0) {
        await client.query("ROLLBACK");
        return "location_unavailable";
      }
      let inserted;
      try {
        inserted = await client.query(
          `INSERT INTO app.stock_movement
            (job_id, location_id, kind, item, unit, quantity, condition_notes,
             reference, occurred_at, recorded_by)
           VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9::timestamptz, $10::uuid)
           RETURNING movement_id`,
          [
            movement.jobId,
            movement.locationId,
            movement.kind,
            movement.item,
            movement.unit,
            movement.quantity,
            movement.conditionNotes,
            movement.reference,
            movement.occurredAt,
            movement.recordedBy,
          ],
        );
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.includes("insufficient stock")
        ) {
          await client.query("ROLLBACK");
          return "insufficient_stock";
        }
        throw error;
      }
      const saved = await client.query(
        `SELECT m.*, l.location_name
         FROM app.stock_movement m
         JOIN app.warehouse_location l ON l.location_id = m.location_id
         WHERE m.movement_id = $1::uuid`,
        [String(inserted.rows[0].movement_id)],
      );
      await client.query("COMMIT");
      return this.mapStockMovement(saved.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listStockMovements(jobId: string): Promise<StockMovementRecord[]> {
    const result = await this.pool.query(
      `SELECT m.*, l.location_name
       FROM app.stock_movement m
       JOIN app.warehouse_location l ON l.location_id = m.location_id
       WHERE m.job_id = $1::uuid
       ORDER BY m.occurred_at DESC, m.recorded_at DESC, m.movement_id`,
      [jobId],
    );
    return result.rows.map((row) => this.mapStockMovement(row));
  }

  async listReportStockMovements(
    from: string,
    to: string,
    scope: JobScope,
  ): Promise<ReportStockMovementRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT movement.*, location.location_name, job.job_id, job.file_number,
              company.company_name AS customer_company_name
       FROM app.stock_movement movement
       JOIN app.job job ON job.job_id = movement.job_id
       JOIN app.customer_company company ON company.company_id = job.customer_company_id
       JOIN app.warehouse_location location ON location.location_id = movement.location_id
       WHERE movement.occurred_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Accra')
         AND movement.occurred_at < (($2::date + 1)::timestamp AT TIME ZONE 'Africa/Accra')
         AND ($3::uuid[] IS NULL OR job.customer_company_id = ANY($3::uuid[]))
         AND ($4::text[] IS NULL OR job.service_line = ANY($4::text[]))
       ORDER BY movement.occurred_at, movement.recorded_at, movement.movement_id`,
      [from, to, scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    return result.rows.map((row) => ({
      jobId: String(row.job_id),
      fileNumber: String(row.file_number),
      customerCompanyName: String(row.customer_company_name),
      movement: this.mapStockMovement(row),
    }));
  }

  async listReportDeliveries(
    from: string,
    to: string,
    scope: JobScope,
  ): Promise<ReportDeliveryRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT d.*, job.file_number, company.company_name AS customer_company_name
       FROM app.delivery d
       JOIN app.job job ON job.job_id = d.job_id
       JOIN app.customer_company company ON company.company_id = job.customer_company_id
       WHERE (d.status = 'dispatched'
              OR (d.dispatched_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Accra')
                  AND d.dispatched_at < (($2::date + 1)::timestamp AT TIME ZONE 'Africa/Accra'))
              OR (d.delivered_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Accra')
                  AND d.delivered_at < (($2::date + 1)::timestamp AT TIME ZONE 'Africa/Accra')))
         AND ($3::uuid[] IS NULL OR job.customer_company_id = ANY($3::uuid[]))
         AND ($4::text[] IS NULL OR job.service_line = ANY($4::text[]))
       ORDER BY d.dispatched_at, d.delivery_id`,
      [from, to, scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    return result.rows.map((row) => ({
      fileNumber: String(row.file_number),
      customerCompanyName: String(row.customer_company_name),
      delivery: this.mapDelivery(row),
    }));
  }

  async listStockBalances(filter: {
    asOf: string | null;
    jobId: string | null;
    companyId: string | null;
    scope: JobScope;
  }): Promise<StockBalanceRecord[]> {
    const { scope } = filter;
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT job.job_id, job.file_number, job.customer_company_id,
              company.company_name AS customer_company_name,
              location.location_id, location.location_name,
              (array_agg(m.item ORDER BY m.recorded_at))[1] AS item,
              (array_agg(m.unit ORDER BY m.recorded_at))[1] AS unit,
              sum(CASE WHEN m.kind = 'receipt' THEN m.quantity ELSE -m.quantity END) AS balance
       FROM app.stock_movement m
       JOIN app.job job ON job.job_id = m.job_id
       JOIN app.customer_company company ON company.company_id = job.customer_company_id
       JOIN app.warehouse_location location ON location.location_id = m.location_id
       WHERE ($1::date IS NULL OR m.occurred_at < ($1::date + 1))
         AND ($2::uuid IS NULL OR job.job_id = $2::uuid)
         AND ($3::uuid IS NULL OR job.customer_company_id = $3::uuid)
         AND ($4::uuid[] IS NULL OR job.customer_company_id = ANY($4::uuid[]))
         AND ($5::text[] IS NULL OR job.service_line = ANY($5::text[]))
       GROUP BY job.job_id, job.file_number, job.customer_company_id, company.company_name,
                location.location_id, location.location_name,
                lower(btrim(m.item)), lower(btrim(m.unit))
       HAVING sum(CASE WHEN m.kind = 'receipt' THEN m.quantity ELSE -m.quantity END) > 0
       ORDER BY company.company_name, job.file_number, location.location_name, item`,
      [
        filter.asOf,
        filter.jobId,
        filter.companyId,
        scope.companyIds ?? null,
        scope.serviceLines ?? null,
      ],
    );
    return result.rows.map((row) => ({
      jobId: String(row.job_id),
      fileNumber: String(row.file_number),
      customerCompanyId: String(row.customer_company_id),
      customerCompanyName: String(row.customer_company_name),
      locationId: String(row.location_id),
      locationName: String(row.location_name),
      item: String(row.item),
      unit: String(row.unit),
      balance: Number(row.balance),
    }));
  }

  private mapExpense(row: Record<string, unknown>): BusinessExpenseRecord {
    const text = (value: unknown) =>
      value === null || value === undefined ? null : String(value);
    return {
      id: String(row.expense_id),
      spentOn: String(row.spent_on_text),
      category: String(row.category),
      description: text(row.description),
      payee: text(row.payee),
      amountMinor: Number(row.amount_minor),
      currency: String(row.currency),
      paymentMethod: String(row.payment_method),
      reference: text(row.reference),
      note: text(row.note),
      recordedBy: String(row.recorded_by),
      recordedByName: row.recorded_by
        ? staffDisplayName({
            name: text(row.recorded_by_name),
            email: text(row.recorded_by_email),
          })
        : null,
      recordedAt: this.toIsoString(row.recorded_at),
      voidedAt: row.voided_at ? this.toIsoString(row.voided_at) : null,
      voidReason: text(row.void_reason),
    };
  }

  private mapLocation(row: Record<string, unknown>): WarehouseLocationRecord {
    return {
      id: String(row.location_id),
      name: String(row.location_name),
      createdAt: this.toIsoString(row.created_at),
      deactivatedAt: row.deactivated_at
        ? this.toIsoString(row.deactivated_at)
        : null,
    };
  }

  private mapStockMovement(row: Record<string, unknown>): StockMovementRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    return {
      id: String(row.movement_id),
      jobId: String(row.job_id),
      locationId: String(row.location_id),
      locationName: String(row.location_name),
      kind: row.kind as StockMovementRecord["kind"],
      item: String(row.item),
      unit: String(row.unit),
      quantity: Number(row.quantity),
      conditionNotes: optional(row.condition_notes),
      reference: optional(row.reference),
      occurredAt: this.toIsoString(row.occurred_at),
      recordedBy: String(row.recorded_by),
      recordedAt: this.toIsoString(row.recorded_at),
    };
  }

  async queueNotification(notification: {
    companyId: string;
    jobId: string | null;
    event: string;
    dedupeKey: string;
    subject: string;
    body: string;
    smsText: string;
    linkUrl: string | null;
    createdBy: string | null;
    jobReportQuery?: JobReportQuery | null;
    deliveries: Array<{
      contactId: string | null;
      channel: "email" | "sms";
      recipient: string | null;
      skipReason: string | null;
    }>;
  }): Promise<NotificationRecord | "duplicate"> {
    const client = await this.pool.connect();
    let notificationId: string;
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO app.notification
          (company_id, job_id, event, dedupe_key, subject, body, sms_text, link_url, created_by, job_report_query)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9::uuid, $10::jsonb)
         ON CONFLICT (dedupe_key) DO NOTHING
         RETURNING *`,
        [
          notification.companyId,
          notification.jobId,
          notification.event,
          notification.dedupeKey,
          notification.subject,
          notification.body,
          notification.smsText,
          notification.linkUrl,
          notification.createdBy,
          notification.jobReportQuery
            ? JSON.stringify(notification.jobReportQuery)
            : null,
        ],
      );
      if (inserted.rows.length === 0) {
        await client.query("ROLLBACK");
        return "duplicate";
      }
      notificationId = String(inserted.rows[0].notification_id);
      for (const delivery of notification.deliveries) {
        await client.query(
          `INSERT INTO app.notification_delivery
            (notification_id, contact_id, channel, recipient, status, last_error)
           VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6)`,
          [
            notificationId,
            delivery.contactId,
            delivery.channel,
            delivery.recipient,
            delivery.skipReason ? "skipped" : "pending",
            delivery.skipReason,
          ],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    const [saved] = await this.selectNotifications(
      "n.notification_id = $1::uuid",
      [notificationId],
    );
    return saved;
  }

  async claimDueDeliveries(limit: number): Promise<DueDelivery[]> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const claimed = await client.query(
        `WITH due AS (
           SELECT d.delivery_id FROM app.notification_delivery d
           WHERE d.status = 'pending' AND d.next_attempt_at <= clock_timestamp()
           ORDER BY d.next_attempt_at
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE app.notification_delivery d
         SET attempts = d.attempts + 1,
             -- A lease: if the worker dies, the delivery comes back after 5 minutes.
             next_attempt_at = clock_timestamp() + interval '5 minutes'
         FROM due
         WHERE d.delivery_id = due.delivery_id
         RETURNING d.delivery_id, d.channel, d.recipient, d.attempts, d.notification_id`,
        [limit],
      );
      const ids = claimed.rows.map((row) => String(row.notification_id));
      const notifications = ids.length
        ? await client.query(
            `SELECT notification_id, company_id, event, dedupe_key, subject, body, sms_text, link_url, job_report_query
             FROM app.notification WHERE notification_id = ANY($1::uuid[])`,
            [ids],
          )
        : { rows: [] as Array<Record<string, unknown>> };
      await client.query("COMMIT");
      const byId = new Map(
        notifications.rows.map((row) => [String(row.notification_id), row]),
      );
      return claimed.rows.map((row) => {
        const notification = byId.get(String(row.notification_id))!;
        return {
          id: String(row.delivery_id),
          companyId: String(notification.company_id),
          event: String(notification.event),
          dedupeKey: String(notification.dedupe_key),
          channel: row.channel as "email" | "sms",
          recipient: String(row.recipient),
          attempts: Number(row.attempts),
          subject: String(notification.subject),
          body: String(notification.body),
          smsText: String(notification.sms_text),
          linkUrl: notification.link_url ? String(notification.link_url) : null,
          jobReportQuery:
            (notification.job_report_query as JobReportQuery | null) ?? null,
        };
      });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async markDeliverySent(
    id: string,
    provider: string,
    providerMessageId: string | null,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE app.notification_delivery
       SET status = 'sent', sent_at = clock_timestamp(), provider = $2,
           provider_message_id = $3, last_error = NULL
       WHERE delivery_id = $1::uuid AND status = 'pending'`,
      [id, provider, providerMessageId],
    );
  }

  async markDeliveryFailed(
    id: string,
    error: string,
    retryInSeconds: number | null,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE app.notification_delivery
       SET last_error = left($2, 1000),
           status = CASE WHEN $3::integer IS NULL THEN 'failed' ELSE 'pending' END,
           next_attempt_at = CASE WHEN $3::integer IS NULL THEN next_attempt_at
                                  ELSE clock_timestamp() + ($3::integer * interval '1 second') END
       WHERE delivery_id = $1::uuid AND status = 'pending'`,
      [id, error, retryInSeconds],
    );
  }

  async listJobNotifications(jobId: string): Promise<NotificationRecord[]> {
    return this.selectNotifications("n.job_id = $1::uuid", [jobId]);
  }

  private async selectNotifications(
    where: string,
    values: unknown[],
    limit?: number,
  ): Promise<NotificationRecord[]> {
    const notifications = await this.pool.query(
      `SELECT n.* FROM app.notification n WHERE ${where}
       ORDER BY n.created_at DESC, n.notification_id${
         limit ? ` LIMIT ${Math.trunc(limit)}` : ""
       }`,
      values,
    );
    if (notifications.rows.length === 0) return [];
    const deliveries = await this.pool.query(
      `SELECT d.*, c.contact_name
       FROM app.notification_delivery d
       LEFT JOIN app.customer_contact c ON c.contact_id = d.contact_id
       WHERE d.notification_id = ANY($1::uuid[])
       ORDER BY d.created_at, d.delivery_id`,
      [notifications.rows.map((row) => String(row.notification_id))],
    );
    return notifications.rows.map((row) => ({
      id: String(row.notification_id),
      companyId: String(row.company_id),
      jobId: row.job_id ? String(row.job_id) : null,
      event: String(row.event),
      subject: String(row.subject),
      body: String(row.body),
      smsText: String(row.sms_text),
      linkUrl: row.link_url ? String(row.link_url) : null,
      createdBy: row.created_by ? String(row.created_by) : null,
      createdAt: this.toIsoString(row.created_at),
      deliveries: deliveries.rows
        .filter((delivery) => delivery.notification_id === row.notification_id)
        .map((delivery) => this.mapDelivery2(delivery)),
    }));
  }

  private mapDelivery2(
    row: Record<string, unknown>,
  ): NotificationDeliveryRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    return {
      id: String(row.delivery_id),
      notificationId: String(row.notification_id),
      channel: row.channel as "email" | "sms",
      contactId: optional(row.contact_id),
      contactName: optional(row.contact_name),
      recipient: optional(row.recipient),
      status: row.status as NotificationDeliveryRecord["status"],
      attempts: Number(row.attempts),
      lastError: optional(row.last_error),
      provider: optional(row.provider),
      providerMessageId: optional(row.provider_message_id),
      nextAttemptAt: this.toIsoString(row.next_attempt_at),
      sentAt: row.sent_at ? this.toIsoString(row.sent_at) : null,
      createdAt: this.toIsoString(row.created_at),
    };
  }

  async listNotificationFeed(filter: {
    companyId: string | null;
    event: string | null;
    serviceLines: ServiceLine[] | null;
    limit: number;
  }): Promise<NotificationFeedRow[]> {
    const notifications = await this.selectNotifications(
      `($1::uuid IS NULL OR n.company_id = $1::uuid)
       AND ($2::text IS NULL OR n.event = $2)
       AND ($3::text[] IS NULL OR n.job_id IS NULL OR EXISTS (
         SELECT 1 FROM app.job scoped
         WHERE scoped.job_id = n.job_id AND scoped.service_line = ANY($3::text[])))`,
      [filter.companyId, filter.event, filter.serviceLines],
      filter.limit,
    );
    if (notifications.length === 0) return [];
    const [companies, jobs] = await Promise.all([
      this.pool.query(
        `SELECT company_id, company_name FROM app.customer_company
         WHERE company_id = ANY($1::uuid[])`,
        [[...new Set(notifications.map((item) => item.companyId))]],
      ),
      this.pool.query(
        `SELECT job_id, file_number FROM app.job WHERE job_id = ANY($1::uuid[])`,
        [notifications.flatMap((item) => (item.jobId ? [item.jobId] : []))],
      ),
    ]);
    const companyNames = new Map<string, string>(
      companies.rows.map((row) => [
        String(row.company_id),
        String(row.company_name),
      ]),
    );
    const fileNumbers = new Map<string, string>(
      jobs.rows.map((row) => [String(row.job_id), String(row.file_number)]),
    );
    return notifications.map((item) => ({
      ...item,
      companyName: companyNames.get(item.companyId) ?? "",
      fileNumber: item.jobId ? (fileNumbers.get(item.jobId) ?? null) : null,
    }));
  }

  async listNotificationLog(filter: {
    status: NotificationDeliveryRecord["status"] | null;
    limit: number;
  }): Promise<NotificationLogRow[]> {
    const result = await this.pool.query(
      `SELECT d.*, c.contact_name, n.event, n.subject, company.company_name,
              job.file_number
       FROM app.notification_delivery d
       JOIN app.notification n ON n.notification_id = d.notification_id
       JOIN app.customer_company company ON company.company_id = n.company_id
       LEFT JOIN app.customer_contact c ON c.contact_id = d.contact_id
       LEFT JOIN app.job job ON job.job_id = n.job_id
       WHERE ($1::text IS NULL OR d.status = $1)
       ORDER BY d.created_at DESC, d.delivery_id
       LIMIT $2`,
      [filter.status, filter.limit],
    );
    return result.rows.map((row) => ({
      ...this.mapDelivery2(row),
      event: String(row.event),
      subject: String(row.subject),
      companyName: String(row.company_name),
      fileNumber: row.file_number ? String(row.file_number) : null,
    }));
  }

  async retryNotificationDelivery(
    id: string,
  ): Promise<NotificationDeliveryRecord | "not_found" | "not_failed"> {
    const current = await this.pool.query(
      `SELECT status FROM app.notification_delivery WHERE delivery_id = $1::uuid`,
      [id],
    );
    if (current.rows.length === 0) return "not_found";
    if (current.rows[0].status !== "failed") return "not_failed";
    const updated = await this.pool.query(
      `UPDATE app.notification_delivery
       SET status = 'pending', attempts = 0, next_attempt_at = clock_timestamp()
       WHERE delivery_id = $1::uuid AND status = 'failed'
       RETURNING *`,
      [id],
    );
    return updated.rows[0] ? this.mapDelivery2(updated.rows[0]) : "not_failed";
  }

  async listEtaReminderCandidates(
    withinHours: number,
  ): Promise<EtaReminderCandidate[]> {
    const result = await this.pool.query(
      `SELECT * FROM (
         SELECT DISTINCT ON (e.job_id) e.eta_id, e.eta_at, job.job_id, job.file_number,
                job.customer_company_id
         FROM app.eta_event e
         JOIN app.job job ON job.job_id = e.job_id
         WHERE job.status NOT IN ('closed', 'cancelled')
         ORDER BY e.job_id, e.recorded_at DESC, e.eta_id DESC
       ) latest
       WHERE latest.eta_at > clock_timestamp()
         AND latest.eta_at <= clock_timestamp() + ($1::integer * interval '1 hour')`,
      [withinHours],
    );
    return result.rows.map((row) => ({
      jobId: String(row.job_id),
      fileNumber: String(row.file_number),
      companyId: String(row.customer_company_id),
      etaId: String(row.eta_id),
      etaAt: this.toIsoString(row.eta_at),
    }));
  }

  private static readonly EXTRACTION_SELECT = `
    SELECT x.*, (
      SELECT v.original_filename FROM app.document_version v
      WHERE v.document_id = x.document_id AND v.version_number = x.version_number
    ) AS filename
    FROM app.document_extraction x`;

  async createDocumentExtraction(extraction: {
    jobId: string;
    documentId: string;
    versionNumber: number;
    textFound: boolean;
    readBy: string | null;
    fields: ExtractionFieldRecord[];
    createdBy: string;
  }): Promise<DocumentExtractionRecord> {
    const inserted = await this.pool.query(
      `INSERT INTO app.document_extraction
        (job_id, document_id, version_number, text_found, read_by, fields, created_by)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, $7::uuid)
       RETURNING extraction_id`,
      [
        extraction.jobId,
        extraction.documentId,
        extraction.versionNumber,
        extraction.textFound,
        extraction.readBy,
        JSON.stringify(extraction.fields),
        extraction.createdBy,
      ],
    );
    const [saved] = await this.selectExtractions("x.extraction_id = $1::uuid", [
      String(inserted.rows[0].extraction_id),
    ]);
    return saved;
  }

  listDocumentExtractions(jobId: string): Promise<DocumentExtractionRecord[]> {
    return this.selectExtractions("x.job_id = $1::uuid", [jobId]);
  }

  async reviewDocumentExtraction(
    jobId: string,
    extractionId: string,
    review: {
      status: "approved" | "rejected";
      applied: ExtractionApplyResult[] | null;
      reviewedBy: string;
    },
  ): Promise<DocumentExtractionRecord | "not_found" | "not_draft"> {
    const current = await this.pool.query(
      `SELECT status FROM app.document_extraction
       WHERE extraction_id = $2::uuid AND job_id = $1::uuid`,
      [jobId, extractionId],
    );
    if (current.rows.length === 0) return "not_found";
    if (current.rows[0].status !== "draft") return "not_draft";
    const updated = await this.pool.query(
      `UPDATE app.document_extraction
       SET status = $3, applied = $4::jsonb, reviewed_by = $5::uuid,
           reviewed_at = clock_timestamp()
       WHERE extraction_id = $2::uuid AND job_id = $1::uuid AND status = 'draft'
       RETURNING extraction_id`,
      [
        jobId,
        extractionId,
        review.status,
        review.applied ? JSON.stringify(review.applied) : null,
        review.reviewedBy,
      ],
    );
    if (updated.rows.length === 0) return "not_draft";
    const [saved] = await this.selectExtractions("x.extraction_id = $1::uuid", [
      extractionId,
    ]);
    return saved;
  }

  private async selectExtractions(
    where: string,
    values: unknown[],
  ): Promise<DocumentExtractionRecord[]> {
    const result = await this.pool.query(
      `${PostgresDatabaseService.EXTRACTION_SELECT}
       WHERE ${where} ORDER BY x.created_at DESC, x.extraction_id`,
      values,
    );
    return result.rows.map((row) => ({
      id: String(row.extraction_id),
      jobId: String(row.job_id),
      documentId: String(row.document_id),
      versionNumber: Number(row.version_number),
      filename: row.filename ? String(row.filename) : null,
      textFound: row.text_found === true,
      readBy: row.read_by ? String(row.read_by) : null,
      fields: row.fields as ExtractionFieldRecord[],
      status: row.status as DocumentExtractionRecord["status"],
      applied: (row.applied as ExtractionApplyResult[] | null) ?? null,
      createdBy: String(row.created_by),
      createdAt: this.toIsoString(row.created_at),
      reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
      reviewedAt: row.reviewed_at ? this.toIsoString(row.reviewed_at) : null,
    }));
  }

  async createTransportDocument(document: {
    jobId: string;
    kind: TransportDocumentRecord["kind"];
    documentNumber: string | null;
    fields: Record<string, string>;
    createdBy: string;
  }): Promise<TransportDocumentRecord> {
    const inserted = await this.pool.query(
      // A house B/L takes the next BJH/BL number as soon as it is prepared, so
      // the preview already shows it.
      `INSERT INTO app.transport_document (job_id, kind, document_number, fields, created_by)
       VALUES ($1::uuid, $2,
         CASE WHEN $2 = 'house_bl'
           THEN app.allocate_house_bl_number($6::integer, 'BJH/BL')
           ELSE $3 END,
         $4::jsonb, $5::uuid) RETURNING *`,
      [
        document.jobId,
        document.kind,
        document.documentNumber,
        JSON.stringify(document.fields),
        document.createdBy,
        new Date().getUTCFullYear(),
      ],
    );
    return this.mapTransportDocument(inserted.rows[0]);
  }

  async listTransportDocuments(
    jobId: string,
  ): Promise<TransportDocumentRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.transport_document WHERE job_id = $1::uuid
       ORDER BY created_at, document_id`,
      [jobId],
    );
    return result.rows.map((row) => this.mapTransportDocument(row));
  }

  async listShippingDocuments(
    scope: JobScope,
  ): Promise<ShippingDocumentRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT * FROM (
         SELECT d.kind, d.document_id AS id, d.document_number AS number, d.status,
                job.job_id, job.file_number, job.service_line, company.company_name,
                COALESCE(d.issued_at, d.created_at) AS happened_at
         FROM app.transport_document d
         JOIN app.job job ON job.job_id = d.job_id
         JOIN app.customer_company company ON company.company_id = job.customer_company_id
         WHERE ($1::uuid[] IS NULL OR job.customer_company_id = ANY($1::uuid[]))
           AND ($2::text[] IS NULL OR job.service_line = ANY($2::text[]))
         UNION ALL
         SELECT 'waybill', w.delivery_id, w.waybill_number, w.status,
                job.job_id, job.file_number, job.service_line, company.company_name,
                w.dispatched_at
         FROM app.delivery w
         JOIN app.job job ON job.job_id = w.job_id
         JOIN app.customer_company company ON company.company_id = job.customer_company_id
         WHERE ($1::uuid[] IS NULL OR job.customer_company_id = ANY($1::uuid[]))
           AND ($2::text[] IS NULL OR job.service_line = ANY($2::text[]))
       ) item
       ORDER BY happened_at DESC, id`,
      [scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    return result.rows.map((row) => ({
      kind: row.kind as ShippingDocumentRecord["kind"],
      id: String(row.id),
      jobId: String(row.job_id),
      fileNumber: String(row.file_number),
      serviceLine: row.service_line as ShippingDocumentRecord["serviceLine"],
      customerCompanyName: String(row.company_name),
      number: row.number ? String(row.number) : null,
      status: row.status as ShippingDocumentRecord["status"],
      date: this.toIsoString(row.happened_at),
    }));
  }

  async updateTransportDocumentDraft(
    jobId: string,
    documentId: string,
    draft: { documentNumber: string | null; fields: Record<string, string> },
  ): Promise<TransportDocumentRecord | "not_found" | "not_draft"> {
    const updated = await this.pool.query(
      `UPDATE app.transport_document
       SET document_number = COALESCE($3,
             CASE WHEN kind = 'house_bl'
               THEN app.allocate_house_bl_number($5::integer, 'BJH/BL') END),
           fields = $4::jsonb, updated_at = clock_timestamp()
       WHERE document_id = $2::uuid AND job_id = $1::uuid AND status = 'draft'
       RETURNING *`,
      [
        jobId,
        documentId,
        draft.documentNumber,
        JSON.stringify(draft.fields),
        new Date().getUTCFullYear(),
      ],
    );
    if (updated.rows[0]) return this.mapTransportDocument(updated.rows[0]);
    const exists = await this.pool.query(
      `SELECT 1 FROM app.transport_document WHERE document_id = $2::uuid AND job_id = $1::uuid`,
      [jobId, documentId],
    );
    return exists.rows.length > 0 ? "not_draft" : "not_found";
  }

  async issueTransportDocument(
    jobId: string,
    documentId: string,
    issuedBy: string,
  ): Promise<
    | TransportDocumentRecord
    | "not_found"
    | "not_draft"
    | "no_number"
    | "number_taken"
  > {
    const current = await this.pool.query(
      `SELECT kind, status, document_number FROM app.transport_document
       WHERE document_id = $2::uuid AND job_id = $1::uuid`,
      [jobId, documentId],
    );
    if (current.rows.length === 0) return "not_found";
    if (current.rows[0].status !== "draft") return "not_draft";
    // A house B/L with no typed number takes the next one in the BJH/BL series.
    const autoNumber =
      !current.rows[0].document_number && current.rows[0].kind === "house_bl";
    if (!current.rows[0].document_number && !autoNumber) return "no_number";
    try {
      const updated = await this.pool.query(
        `UPDATE app.transport_document
         SET status = 'issued', issued_by = $3::uuid, issued_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             document_number = CASE WHEN $4::boolean
               THEN app.allocate_house_bl_number($5::integer, 'BJH/BL')
               ELSE document_number END
         WHERE document_id = $2::uuid AND job_id = $1::uuid AND status = 'draft'
         RETURNING *`,
        [jobId, documentId, issuedBy, autoNumber, new Date().getUTCFullYear()],
      );
      return updated.rows[0]
        ? this.mapTransportDocument(updated.rows[0])
        : "not_draft";
    } catch (error) {
      if ((error as { code?: string }).code === "23505") return "number_taken";
      throw error;
    }
  }

  async voidTransportDocument(
    jobId: string,
    documentId: string,
    voidedBy: string,
    reason: string,
  ): Promise<TransportDocumentRecord | "not_found" | "already_void"> {
    const current = await this.pool.query(
      `SELECT status FROM app.transport_document
       WHERE document_id = $2::uuid AND job_id = $1::uuid`,
      [jobId, documentId],
    );
    if (current.rows.length === 0) return "not_found";
    if (current.rows[0].status === "void") return "already_void";
    const updated = await this.pool.query(
      `UPDATE app.transport_document
       SET status = 'void', voided_by = $3::uuid, voided_at = clock_timestamp(),
           void_reason = $4, updated_at = clock_timestamp()
       WHERE document_id = $2::uuid AND job_id = $1::uuid AND status <> 'void'
       RETURNING *`,
      [jobId, documentId, voidedBy, reason],
    );
    return updated.rows[0]
      ? this.mapTransportDocument(updated.rows[0])
      : "already_void";
  }

  private mapTransportDocument(
    row: Record<string, unknown>,
  ): TransportDocumentRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    const timestamp = (value: unknown) =>
      value ? this.toIsoString(value) : null;
    return {
      id: String(row.document_id),
      jobId: String(row.job_id),
      kind: row.kind as TransportDocumentRecord["kind"],
      documentNumber: optional(row.document_number),
      status: row.status as TransportDocumentRecord["status"],
      fields: row.fields as Record<string, string>,
      createdBy: String(row.created_by),
      createdAt: this.toIsoString(row.created_at),
      updatedAt: this.toIsoString(row.updated_at),
      issuedBy: optional(row.issued_by),
      issuedAt: timestamp(row.issued_at),
      voidedBy: optional(row.voided_by),
      voidedAt: timestamp(row.voided_at),
      voidReason: optional(row.void_reason),
    };
  }

  async listJobFinance(scope: JobScope): Promise<JobFinanceRecord[]> {
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT job.job_id, job.file_number, company.company_name, money.currency,
              sum(money.invoiced_minor) AS invoiced_minor,
              sum(money.received_minor) AS received_minor,
              sum(money.cost_minor) AS cost_minor
       FROM app.job job
       JOIN app.customer_company company ON company.company_id = job.customer_company_id
       JOIN (
         SELECT i.job_id, i.currency, i.total_minor AS invoiced_minor,
                COALESCE((
                  SELECT sum(p.amount_minor) FROM app.invoice_payment p
                  WHERE p.invoice_id = i.invoice_id
                    AND NOT EXISTS (
                      SELECT 1 FROM app.invoice_payment_reversal r
                      WHERE r.payment_id = p.payment_id)
                ), 0) AS received_minor,
                0::bigint AS cost_minor
         FROM app.invoice i
         WHERE i.status = 'issued'
         UNION ALL
         SELECT c.job_id, actual.currency, 0::bigint, 0::bigint, actual.amount_minor
         FROM app.job_charge c
         JOIN LATERAL (
           SELECT a.currency, a.amount_minor FROM app.job_charge_actual a
           WHERE a.charge_id = c.charge_id
           ORDER BY a.recorded_at DESC, a.actual_id DESC LIMIT 1
         ) actual ON true
         WHERE c.removed_at IS NULL
       ) money ON money.job_id = job.job_id
       WHERE ($1::uuid[] IS NULL OR job.customer_company_id = ANY($1::uuid[]))
         AND ($2::text[] IS NULL OR job.service_line = ANY($2::text[]))
       GROUP BY job.job_id, job.file_number, job.opened_at, company.company_name, money.currency
       ORDER BY job.opened_at DESC, job.job_id, money.currency`,
      [scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    return result.rows.map((row) => ({
      jobId: String(row.job_id),
      fileNumber: String(row.file_number),
      customerCompanyName: String(row.company_name),
      currency: String(row.currency),
      invoicedMinor: Number(row.invoiced_minor),
      receivedMinor: Number(row.received_minor),
      costMinor: Number(row.cost_minor),
    }));
  }

  async listCustomerInsights(
    companyId: string | null,
  ): Promise<CustomerInsightRecord[]> {
    const counts = await this.pool.query(
      `SELECT company.company_id,
              (SELECT count(*) FROM app.job j
                WHERE j.customer_company_id = company.company_id) AS total_jobs,
              (SELECT count(*) FROM app.job j
                WHERE j.customer_company_id = company.company_id
                  AND j.status NOT IN ('closed', 'cancelled')) AS active_jobs,
              (SELECT max(j.opened_at) FROM app.job j
                WHERE j.customer_company_id = company.company_id) AS last_job_at,
              greatest(
                (SELECT max(c.occurred_at) FROM app.job_correspondence c
                  JOIN app.job j ON j.job_id = c.job_id
                  WHERE j.customer_company_id = company.company_id),
                (SELECT max(n.created_at) FROM app.notification n
                  WHERE n.company_id = company.company_id)
              ) AS last_contact_at,
              (SELECT count(*) FROM app.quote q
                WHERE q.customer_company_id = company.company_id
                  AND EXISTS (SELECT 1 FROM app.quote_version v
                    WHERE v.quote_id = q.quote_id AND v.status = 'issued')
              ) AS quotes_sent,
              (SELECT count(*) FROM app.quote q
                WHERE q.customer_company_id = company.company_id
                  AND EXISTS (SELECT 1 FROM app.quote_decision d
                    WHERE d.quote_id = q.quote_id AND d.decision = 'accepted')
              ) AS quotes_accepted,
              (SELECT count(*) FROM app.quote q
                WHERE q.customer_company_id = company.company_id
                  AND EXISTS (
                    SELECT 1 FROM app.quote_version v
                    WHERE v.quote_id = q.quote_id AND v.status = 'issued'
                      AND v.version_number = (
                        SELECT max(l.version_number) FROM app.quote_version l
                        WHERE l.quote_id = q.quote_id AND l.status = 'issued')
                      AND NOT EXISTS (
                        SELECT 1 FROM app.quote_decision d
                        WHERE d.version_id = v.version_id))
              ) AS quotes_awaiting
       FROM app.customer_company company
       WHERE ($1::uuid IS NULL OR company.company_id = $1::uuid)`,
      [companyId],
    );
    const money = await this.pool.query(
      `SELECT i.customer_company_id AS company_id, i.currency,
              sum(i.total_minor) AS invoiced_minor,
              sum(COALESCE(paid.received_minor, 0)) AS received_minor,
              avg(paid.last_received_on - i.issued_at::date)
                FILTER (WHERE paid.received_minor >= i.total_minor) AS days_to_pay
       FROM app.invoice i
       LEFT JOIN app.job job ON job.job_id = i.job_id
       LEFT JOIN LATERAL (
         SELECT sum(p.amount_minor) AS received_minor,
                max(p.received_on) AS last_received_on
         FROM app.invoice_payment p
         WHERE p.invoice_id = i.invoice_id
           AND NOT EXISTS (
             SELECT 1 FROM app.invoice_payment_reversal r
             WHERE r.payment_id = p.payment_id)
       ) paid ON true
       WHERE i.status = 'issued'
         AND ($1::uuid IS NULL OR i.customer_company_id = $1::uuid)
       GROUP BY i.customer_company_id, i.currency
       ORDER BY i.currency`,
      [companyId],
    );
    return counts.rows.map((row) => ({
      companyId: String(row.company_id),
      totalJobs: Number(row.total_jobs),
      activeJobs: Number(row.active_jobs),
      lastJobAt: row.last_job_at ? this.toIsoString(row.last_job_at) : null,
      lastContactAt: row.last_contact_at
        ? this.toIsoString(row.last_contact_at)
        : null,
      quotesSent: Number(row.quotes_sent),
      quotesAccepted: Number(row.quotes_accepted),
      quotesAwaiting: Number(row.quotes_awaiting),
      money: money.rows
        .filter((entry) => String(entry.company_id) === String(row.company_id))
        .map((entry) => ({
          currency: String(entry.currency),
          invoicedMinor: Number(entry.invoiced_minor),
          receivedMinor: Number(entry.received_minor),
          averageDaysToPay:
            entry.days_to_pay === null
              ? null
              : Math.round(Number(entry.days_to_pay)),
        })),
    }));
  }

  private readonly leadSelect = `
    SELECT lead.lead_id, lead.company_name, lead.contact_name, lead.email,
           lead.phone, lead.address, lead.source, lead.stage, lead.owner_id,
           owner.email AS owner_email,
           NULLIF(btrim(owner.raw_user_meta_data->>'full_name'), '') AS owner_name,
           to_char(lead.next_follow_up, 'YYYY-MM-DD') AS next_follow_up_text,
           lead.notes, lead.lost_reason, lead.quote_request_id,
           lead.customer_company_id, company.company_name AS customer_company_name,
           lead.campaign_id, campaign.name AS campaign_name,
           lead.created_at, lead.updated_at, lead.stage_changed_at
    FROM app.lead lead
    LEFT JOIN auth.users owner ON owner.id = lead.owner_id
    LEFT JOIN app.customer_company company
      ON company.company_id = lead.customer_company_id
    LEFT JOIN app.lead_campaign campaign ON campaign.campaign_id = lead.campaign_id`;

  private mapLead(row: Record<string, unknown>): LeadRecord {
    const optional = (value: unknown) =>
      value === null || value === undefined ? null : String(value);
    return {
      id: String(row.lead_id),
      companyName: String(row.company_name),
      contactName: optional(row.contact_name),
      email: optional(row.email),
      phone: optional(row.phone),
      address: optional(row.address),
      source: String(row.source) as LeadSource,
      stage: String(row.stage) as LeadStage,
      ownerId: optional(row.owner_id),
      ownerName: row.owner_email
        ? staffDisplayName({
            name: optional(row.owner_name),
            email: String(row.owner_email),
          })
        : null,
      nextFollowUp: optional(row.next_follow_up_text),
      notes: optional(row.notes),
      lostReason: optional(row.lost_reason),
      quoteRequestId: optional(row.quote_request_id),
      customerCompanyId: optional(row.customer_company_id),
      customerCompanyName: optional(row.customer_company_name),
      campaignId: optional(row.campaign_id),
      campaignName: optional(row.campaign_name),
      createdAt: this.toIsoString(row.created_at),
      updatedAt: this.toIsoString(row.updated_at),
      stageChangedAt: this.toIsoString(row.stage_changed_at),
    };
  }

  async listKnownBusinesses(campaignId: string): Promise<KnownBusinessRow[]> {
    const [customers, leads, prospects] = await Promise.all([
      this.pool.query(
        `SELECT company.company_id AS id, company.company_name,
                company.trading_name, company.website, company.company_email,
                company.phone,
                COALESCE(array_agg(contact.email) FILTER (WHERE contact.email IS NOT NULL), '{}') AS contact_emails,
                COALESCE(array_agg(contact.phone) FILTER (WHERE contact.phone IS NOT NULL), '{}') AS contact_phones
         FROM app.customer_company company
         LEFT JOIN app.customer_contact contact
           ON contact.company_id = company.company_id
         GROUP BY company.company_id`,
      ),
      this.pool.query(
        `SELECT lead_id AS id, company_name, email, phone FROM app.lead`,
      ),
      this.pool.query(
        `SELECT prospect_id AS id, business_name, website, emails, phones,
                source, source_id
         FROM app.prospect WHERE campaign_id = $1::uuid`,
        [campaignId],
      ),
    ]);
    const present = (values: unknown[]) =>
      values.filter((value): value is string => typeof value === "string");
    const list = (value: unknown) =>
      Array.isArray(value) ? present(value) : [];
    return [
      ...customers.rows.map((row): KnownBusinessRow => ({
        kind: "customer",
        id: String(row.id),
        label: String(row.company_name),
        names: present([row.company_name, row.trading_name]),
        websites: present([row.website]),
        emails: present([row.company_email, ...list(row.contact_emails)]),
        phones: present([row.phone, ...list(row.contact_phones)]),
        source: null,
        sourceId: null,
      })),
      ...leads.rows.map((row): KnownBusinessRow => ({
        kind: "lead",
        id: String(row.id),
        label: String(row.company_name),
        names: [String(row.company_name)],
        websites: [],
        emails: present([row.email]),
        phones: present([row.phone]),
        source: null,
        sourceId: null,
      })),
      ...prospects.rows.map((row): KnownBusinessRow => ({
        kind: "prospect",
        id: String(row.id),
        label: String(row.business_name),
        names: [String(row.business_name)],
        websites: present([row.website]),
        emails: list(row.emails),
        phones: list(row.phones),
        source: String(row.source),
        sourceId: row.source_id === null ? null : String(row.source_id),
      })),
    ];
  }

  async claimLeadRun(
    claimId: string,
    leaseSeconds: number,
  ): Promise<ClaimedLeadRun | null> {
    const claimed = await this.pool.query(
      `WITH due AS (
         SELECT run_id, claimed_at IS NOT NULL AS taken_over
         FROM app.lead_campaign_run
         WHERE status IN ('queued', 'running')
           AND next_attempt_at <= clock_timestamp()
           -- A paused or archived campaign does no work; its run waits for it to be active.
           AND EXISTS (SELECT 1 FROM app.lead_campaign campaign
                       WHERE campaign.campaign_id = lead_campaign_run.campaign_id
                         AND campaign.status = 'active')
         ORDER BY created_at
         LIMIT 1
         FOR UPDATE SKIP LOCKED
       )
       UPDATE app.lead_campaign_run run
       SET status = 'running',
           current_step = CASE WHEN run.status = 'queued' THEN 'searching' ELSE run.current_step END,
           started_at = COALESCE(run.started_at, clock_timestamp()),
           claimed_at = clock_timestamp(),
           claimed_by = $1,
           -- A lease: if this worker dies, the run is claimable again when it runs out.
           next_attempt_at = clock_timestamp() + make_interval(secs => $2::int),
           attempt_count = run.attempt_count + CASE WHEN due.taken_over THEN 1 ELSE 0 END,
           updated_at = clock_timestamp()
       FROM due
       WHERE run.run_id = due.run_id
       RETURNING run.run_id, run.campaign_id, run.created_by, run.current_step, run.target_count,
                 run.provider_run_id, run.provider_dataset_id, run.attempt_count`,
      [claimId, leaseSeconds],
    );
    const run = claimed.rows[0];
    if (!run) return null;
    const campaign = await this.pool.query(
      `SELECT target_service, target_industry, target_location, search_keywords,
              excluded_keywords, min_rating, require_website, ideal_customer_profile,
              disqualifiers, qualification_threshold, generate_emails
       FROM app.lead_campaign WHERE campaign_id = $1::uuid`,
      [run.campaign_id],
    );
    const row = campaign.rows[0];
    return {
      runId: String(run.run_id),
      claimId,
      createdBy: String(run.created_by),
      step: run.current_step as LeadRunStep,
      targetCount: Number(run.target_count),
      providerRunId:
        run.provider_run_id === null ? null : String(run.provider_run_id),
      providerDatasetId:
        run.provider_dataset_id === null
          ? null
          : String(run.provider_dataset_id),
      attemptCount: Number(run.attempt_count),
      campaign: {
        campaignId: String(run.campaign_id),
        targetService: String(row.target_service),
        targetIndustry: String(row.target_industry),
        targetLocation: String(row.target_location),
        searchKeywords: row.search_keywords as string[],
        excludedKeywords: row.excluded_keywords as string[],
        minRating: row.min_rating === null ? null : Number(row.min_rating),
        requireWebsite: row.require_website === true,
        idealCustomerProfile:
          row.ideal_customer_profile === null
            ? null
            : String(row.ideal_customer_profile),
        disqualifiers:
          row.disqualifiers === null ? null : String(row.disqualifiers),
        qualificationThreshold: Number(row.qualification_threshold),
        generateEmails: row.generate_emails === true,
      },
    };
  }

  async releaseLeadRun(
    run: { runId: string; claimId: string },
    update: {
      step?: LeadRunStep;
      providerRunId?: string;
      providerDatasetId?: string;
      attemptCount: number;
      nextInSeconds: number;
    },
  ): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE app.lead_campaign_run
       SET current_step = COALESCE($3, current_step),
           provider_run_id = COALESCE($4, provider_run_id),
           provider_dataset_id = COALESCE($5, provider_dataset_id),
           attempt_count = $6,
           claimed_at = NULL,
           claimed_by = NULL,
           next_attempt_at = clock_timestamp() + make_interval(secs => $7::int),
           updated_at = clock_timestamp()
       WHERE run_id = $1::uuid AND claimed_by = $2 AND status = 'running'`,
      [
        run.runId,
        run.claimId,
        update.step ?? null,
        update.providerRunId ?? null,
        update.providerDatasetId ?? null,
        update.attemptCount,
        update.nextInSeconds,
      ],
    );
    return result.rowCount === 1;
  }

  async failLeadRun(
    run: { runId: string; claimId: string },
    message: string,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE app.lead_campaign_run
       SET status = 'failed', current_step = 'failed', error_message = $3,
           finished_at = clock_timestamp(), claimed_at = NULL, claimed_by = NULL,
           updated_at = clock_timestamp()
       WHERE run_id = $1::uuid AND claimed_by = $2 AND status = 'running'`,
      [run.runId, run.claimId, message.slice(0, 1000) || "The run failed"],
    );
    return result.rowCount === 1;
  }

  async finishLeadRun(run: {
    runId: string;
    claimId: string;
  }): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE app.lead_campaign_run
       SET status = 'ready', current_step = 'ready',
           finished_at = clock_timestamp(), claimed_at = NULL, claimed_by = NULL,
           updated_at = clock_timestamp()
       WHERE run_id = $1::uuid AND claimed_by = $2 AND status = 'running'`,
      [run.runId, run.claimId],
    );
    return result.rowCount === 1;
  }

  async saveLeadRunQualification(
    runId: string,
    qualificationThreshold: number,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE app.lead_campaign_run
       SET qualified_count = (SELECT count(*) FROM app.prospect
                              WHERE run_id = $1::uuid AND score >= $2),
           disqualified_count = (SELECT count(*) FROM app.prospect
                                 WHERE run_id = $1::uuid AND score < $2),
           failed_count = (SELECT count(*) FROM app.prospect
                           WHERE run_id = $1::uuid AND enrichment_status = 'failed'),
           updated_at = clock_timestamp()
       WHERE run_id = $1::uuid`,
      [runId, qualificationThreshold],
    );
  }

  async listProspectsToDraft(
    runId: string,
    qualificationThreshold: number,
    limit: number,
  ): Promise<ProspectDraftingInfo[]> {
    const result = await this.pool.query(
      `SELECT prospect.prospect_id, prospect.business_name, prospect.category,
              prospect.address, prospect.emails, prospect.website_summary,
              prospect.score_reason, prospect.score_method,
              campaign.target_service, campaign.target_industry,
              campaign.target_location, campaign.email_context, campaign.email_cta
       FROM app.prospect prospect
       JOIN app.lead_campaign campaign ON campaign.campaign_id = prospect.campaign_id
       WHERE prospect.run_id = $1::uuid
         AND prospect.score >= $2
         AND prospect.duplicate_kind IS NULL
         AND prospect.dismissed_at IS NULL
         AND cardinality(prospect.emails) > 0
         AND NOT EXISTS (SELECT 1 FROM app.outreach_draft draft
                         WHERE draft.prospect_id = prospect.prospect_id)
       ORDER BY prospect.score DESC, prospect.created_at, prospect.prospect_id
       LIMIT $3`,
      [runId, qualificationThreshold, limit],
    );
    return result.rows.map((row) => ({
      prospectId: String(row.prospect_id),
      businessName: String(row.business_name),
      category: row.category === null ? null : String(row.category),
      address: row.address === null ? null : String(row.address),
      emails: row.emails as string[],
      summary:
        row.website_summary === null ? null : String(row.website_summary),
      fitReason:
        row.score_method === "ai" && row.score_reason !== null
          ? String(row.score_reason)
          : null,
      dismissed: false,
      campaign: {
        targetService: String(row.target_service),
        targetIndustry: String(row.target_industry),
        targetLocation: String(row.target_location),
        emailContext:
          row.email_context === null ? null : String(row.email_context),
        callToAction: row.email_cta === null ? null : String(row.email_cta),
      },
    }));
  }

  async storeFoundProspects(
    run: { runId: string; campaignId: string; claimId: string },
    prospects: NewProspect[],
    counts: { found: number; duplicates: number },
  ): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // The claim is checked first, inside the transaction: a worker that lost its
      // lease stores nothing.
      const held = await client.query(
        `SELECT 1 FROM app.lead_campaign_run
         WHERE run_id = $1::uuid AND claimed_by = $2 AND status = 'running'
         FOR UPDATE`,
        [run.runId, run.claimId],
      );
      if (held.rowCount !== 1) {
        await client.query("ROLLBACK");
        return false;
      }
      let stored = 0;
      for (const { prospectId, business, duplicate } of prospects) {
        const inserted = await client.query(
          `INSERT INTO app.prospect (
             prospect_id, campaign_id, run_id, business_name, website, address,
             phones, emails, rating, category, source, source_id, normalized_name,
             normalized_domain, normalized_phone, duplicate_kind, duplicate_ref,
             duplicate_reason, social_links)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7::text[], $8::text[],
                   $9, $10, $11, $12, $13, $14, $15, $16, $17::uuid, $18, $19::jsonb)
           ON CONFLICT (campaign_id, source, source_id) WHERE source_id IS NOT NULL
           DO NOTHING`,
          [
            prospectId,
            run.campaignId,
            run.runId,
            business.businessName,
            business.website,
            business.address,
            business.phones,
            business.emails,
            business.rating,
            business.category,
            business.source,
            business.sourceId,
            business.normalizedName,
            business.normalizedDomain,
            business.normalizedPhone,
            duplicate?.kind ?? null,
            duplicate?.ref ?? null,
            duplicate?.reason ?? null,
            JSON.stringify(business.socialLinks),
          ],
        );
        stored += inserted.rowCount ?? 0;
      }
      await client.query(
        `UPDATE app.lead_campaign_run
         SET found_count = $3, stored_count = $4, duplicate_count = $5,
             current_step = 'enriching', attempt_count = 0,
             claimed_at = NULL, claimed_by = NULL,
             next_attempt_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE run_id = $1::uuid AND claimed_by = $2`,
        [run.runId, run.claimId, counts.found, stored, counts.duplicates],
      );
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listProspectsToEnrich(
    runId: string,
    limit: number,
  ): Promise<ProspectToEnrich[]> {
    const result = await this.pool.query(
      `SELECT prospect_id, website, emails, phones FROM app.prospect
       WHERE run_id = $1::uuid AND enrichment_status = 'pending'
       ORDER BY created_at, prospect_id LIMIT $2`,
      [runId, limit],
    );
    return result.rows.map((row) => ({
      prospectId: String(row.prospect_id),
      website: row.website === null ? null : String(row.website),
      emails: row.emails as string[],
      phones: row.phones as string[],
    }));
  }

  async saveProspectEnrichment(
    prospectId: string,
    enrichment: ProspectEnrichment,
  ): Promise<void> {
    await this.pool.query(
      `UPDATE app.prospect
       SET enrichment_status = $2, enrichment_error = $3, emails = $4::text[],
           phones = $5::text[], website_excerpt = $6, enriched_at = clock_timestamp()
       WHERE prospect_id = $1::uuid AND enrichment_status = 'pending'`,
      [
        prospectId,
        enrichment.status,
        enrichment.error?.slice(0, 500) ?? null,
        enrichment.emails,
        enrichment.phones,
        enrichment.excerpt,
      ],
    );
  }

  async listProspectsToScore(
    runId: string,
    limit: number,
  ): Promise<ProspectToScore[]> {
    const result = await this.pool.query(
      `SELECT prospect_id, business_name, category, address, website, rating,
              cardinality(emails) > 0 AS has_email,
              cardinality(phones) > 0 AS has_phone, website_excerpt
       FROM app.prospect
       WHERE run_id = $1::uuid AND score IS NULL
       ORDER BY created_at, prospect_id LIMIT $2`,
      [runId, limit],
    );
    return result.rows.map((row) => ({
      prospectId: String(row.prospect_id),
      prospect: {
        businessName: String(row.business_name),
        category: row.category === null ? null : String(row.category),
        address: row.address === null ? null : String(row.address),
        website: row.website === null ? null : String(row.website),
        rating: row.rating === null ? null : Number(row.rating),
        hasEmail: row.has_email === true,
        hasPhone: row.has_phone === true,
        websiteText:
          row.website_excerpt === null ? null : String(row.website_excerpt),
      },
    }));
  }

  async saveProspectScore(prospectId: string, fit: FitScore): Promise<void> {
    await this.pool.query(
      `UPDATE app.prospect
       SET score = $2, score_reason = $3, score_method = $4,
           scored_at = clock_timestamp(), website_excerpt = NULL,
           website_summary = $5
       WHERE prospect_id = $1::uuid AND score IS NULL`,
      [prospectId, fit.score, fit.reason, fit.method, fit.summary ?? null],
    );
  }

  private readonly campaignSelect = `
    SELECT campaign.*, author.email AS created_by_email,
           NULLIF(btrim(author.raw_user_meta_data->>'full_name'), '') AS created_by_name_text,
           (SELECT count(*) FROM app.prospect p
             WHERE p.campaign_id = campaign.campaign_id) AS prospect_count,
           (SELECT count(*) FROM app.prospect p
             WHERE p.campaign_id = campaign.campaign_id
               AND p.promoted_lead_id IS NOT NULL) AS promoted_count,
           CASE WHEN latest.run_id IS NULL THEN NULL ELSE to_jsonb(latest) END AS latest_run
    FROM app.lead_campaign campaign
    LEFT JOIN auth.users author ON author.id = campaign.created_by
    LEFT JOIN LATERAL (
      SELECT * FROM app.lead_campaign_run run
      WHERE run.campaign_id = campaign.campaign_id
      ORDER BY run.created_at DESC LIMIT 1
    ) latest ON true`;

  private mapLeadRun(row: Record<string, unknown>): LeadRunRecord {
    const time = (value: unknown) =>
      value === null || value === undefined ? null : this.toIsoString(value);
    return {
      id: String(row.run_id),
      campaignId: String(row.campaign_id),
      status: String(row.status) as LeadRunRecord["status"],
      step: String(row.current_step),
      targetCount: Number(row.target_count),
      foundCount: Number(row.found_count),
      storedCount: Number(row.stored_count),
      duplicateCount: Number(row.duplicate_count),
      qualifiedCount: Number(row.qualified_count),
      disqualifiedCount: Number(row.disqualified_count),
      failedCount: Number(row.failed_count),
      errorMessage:
        row.error_message === null ? null : String(row.error_message),
      startedAt: time(row.started_at),
      finishedAt: time(row.finished_at),
      createdAt: this.toIsoString(row.created_at),
    };
  }

  private mapLeadCampaign(row: Record<string, unknown>): LeadCampaignRecord {
    const text = (value: unknown) =>
      value === null || value === undefined ? null : String(value);
    return {
      id: String(row.campaign_id),
      name: String(row.name),
      status: String(row.status) as LeadCampaignRecord["status"],
      targetService: String(row.target_service),
      targetIndustry: String(row.target_industry),
      targetLocation: String(row.target_location),
      searchKeywords: row.search_keywords as string[],
      excludedKeywords: row.excluded_keywords as string[],
      minRating: row.min_rating === null ? null : Number(row.min_rating),
      requireWebsite: row.require_website === true,
      idealCustomerProfile: text(row.ideal_customer_profile),
      disqualifiers: text(row.disqualifiers),
      generateEmails: row.generate_emails === true,
      emailContext: text(row.email_context),
      emailCta: text(row.email_cta),
      qualificationThreshold: Number(row.qualification_threshold),
      maxProspects: Number(row.max_prospects),
      createdBy: String(row.created_by),
      createdByName: row.created_by_email
        ? staffDisplayName({
            name: text(row.created_by_name_text),
            email: String(row.created_by_email),
          })
        : null,
      createdAt: this.toIsoString(row.created_at),
      updatedAt: this.toIsoString(row.updated_at),
      prospectCount: Number(row.prospect_count),
      promotedCount: Number(row.promoted_count),
      latestRun: row.latest_run
        ? this.mapLeadRun(row.latest_run as Record<string, unknown>)
        : null,
    };
  }

  async createLeadCampaign(
    input: NewLeadCampaign,
  ): Promise<LeadCampaignRecord> {
    await this.pool.query(
      `INSERT INTO app.lead_campaign
         (campaign_id, name, target_service, target_industry, target_location,
          search_keywords, excluded_keywords, min_rating, require_website,
          ideal_customer_profile, disqualifiers, generate_emails, email_context,
          email_cta, qualification_threshold, max_prospects, created_by)
       VALUES ($1::uuid, $2, $3, $4, $5, $6::text[], $7::text[], $8, $9, $10, $11,
               $12, $13, $14, $15, $16, $17::uuid)`,
      [
        input.id,
        input.name,
        input.targetService,
        input.targetIndustry,
        input.targetLocation,
        input.searchKeywords,
        input.excludedKeywords,
        input.minRating,
        input.requireWebsite,
        input.idealCustomerProfile,
        input.disqualifiers,
        input.generateEmails,
        input.emailContext,
        input.emailCta,
        input.qualificationThreshold,
        input.maxProspects,
        input.createdBy,
      ],
    );
    return (await this.findLeadCampaign(input.id))!;
  }

  async listLeadCampaigns(): Promise<LeadCampaignRecord[]> {
    const result = await this.pool.query(
      `${this.campaignSelect} ORDER BY campaign.created_at DESC, campaign.campaign_id`,
    );
    return result.rows.map((row) => this.mapLeadCampaign(row));
  }

  async findLeadCampaign(id: string): Promise<LeadCampaignRecord | null> {
    const result = await this.pool.query(
      `${this.campaignSelect} WHERE campaign.campaign_id = $1::uuid`,
      [id],
    );
    return result.rows[0] ? this.mapLeadCampaign(result.rows[0]) : null;
  }

  async updateLeadCampaign(
    id: string,
    change: LeadCampaignChange,
  ): Promise<LeadCampaignRecord | null> {
    const columns: Record<keyof LeadCampaignChange, string> = {
      name: "name",
      status: "status",
      targetService: "target_service",
      targetIndustry: "target_industry",
      targetLocation: "target_location",
      searchKeywords: "search_keywords",
      excludedKeywords: "excluded_keywords",
      minRating: "min_rating",
      requireWebsite: "require_website",
      idealCustomerProfile: "ideal_customer_profile",
      disqualifiers: "disqualifiers",
      generateEmails: "generate_emails",
      emailContext: "email_context",
      emailCta: "email_cta",
      qualificationThreshold: "qualification_threshold",
      maxProspects: "max_prospects",
    };
    const values: unknown[] = [id];
    const sets: string[] = [];
    for (const key of Object.keys(columns) as Array<keyof LeadCampaignChange>) {
      if (change[key] === undefined) continue;
      values.push(change[key]);
      sets.push(`${columns[key]} = $${values.length}`);
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query(
        `UPDATE app.lead_campaign
         SET ${[...sets, "updated_at = clock_timestamp()"].join(", ")}
         WHERE campaign_id = $1::uuid`,
        values,
      );
      if (updated.rowCount === 0) {
        await client.query("ROLLBACK");
        return null;
      }
      if (change.status === "archived") {
        // An archived campaign has nothing left to run.
        await client.query(
          `UPDATE app.lead_campaign_run
           SET status = 'cancelled', current_step = 'cancelled',
               finished_at = clock_timestamp(), claimed_at = NULL, claimed_by = NULL,
               updated_at = clock_timestamp()
           WHERE campaign_id = $1::uuid AND status IN ('queued', 'running')`,
          [id],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.findLeadCampaign(id);
  }

  async deleteLeadCampaign(id: string): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM app.lead_campaign WHERE campaign_id = $1::uuid`,
      [id],
    );
    return result.rowCount === 1;
  }

  async startLeadRun(
    campaignId: string,
    userId: string,
  ): Promise<StartRunResult> {
    const campaign = await this.pool.query(
      `SELECT status, max_prospects FROM app.lead_campaign WHERE campaign_id = $1::uuid`,
      [campaignId],
    );
    if (!campaign.rows[0]) return "not_found";
    if (campaign.rows[0].status !== "active") return "not_active";
    try {
      const run = await this.pool.query(
        `INSERT INTO app.lead_campaign_run (campaign_id, target_count, created_by)
         VALUES ($1::uuid, $2, $3::uuid) RETURNING *`,
        [campaignId, campaign.rows[0].max_prospects, userId],
      );
      return this.mapLeadRun(run.rows[0]);
    } catch (error) {
      // One run waiting or in progress per campaign (a unique index).
      if ((error as { code?: string }).code === "23505") {
        return "already_running";
      }
      throw error;
    }
  }

  async cancelLeadRun(
    campaignId: string,
    runId: string,
  ): Promise<LeadRunRecord | "over" | null> {
    const cancelled = await this.pool.query(
      `UPDATE app.lead_campaign_run
       SET status = 'cancelled', current_step = 'cancelled',
           finished_at = clock_timestamp(), claimed_at = NULL, claimed_by = NULL,
           updated_at = clock_timestamp()
       WHERE run_id = $1::uuid AND campaign_id = $2::uuid
         AND status IN ('queued', 'running')
       RETURNING *`,
      [runId, campaignId],
    );
    if (cancelled.rows[0]) return this.mapLeadRun(cancelled.rows[0]);
    return (await this.findLeadRun(campaignId, runId)) ? "over" : null;
  }

  async listLeadRuns(
    campaignId: string,
    limit: number,
  ): Promise<LeadRunRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM app.lead_campaign_run WHERE campaign_id = $1::uuid
       ORDER BY created_at DESC, run_id LIMIT $2`,
      [campaignId, limit],
    );
    return result.rows.map((row) => this.mapLeadRun(row));
  }

  async findLeadRun(
    campaignId: string,
    runId: string,
  ): Promise<LeadRunRecord | null> {
    const result = await this.pool.query(
      `SELECT * FROM app.lead_campaign_run
       WHERE run_id = $1::uuid AND campaign_id = $2::uuid`,
      [runId, campaignId],
    );
    return result.rows[0] ? this.mapLeadRun(result.rows[0]) : null;
  }

  async listProspects(
    campaignId: string,
    filter: ProspectFilter,
  ): Promise<{ items: ProspectRecord[]; total: number }> {
    const values: unknown[] = [campaignId];
    const where = ["prospect.campaign_id = $1::uuid"];
    const add = (
      condition: (placeholder: string) => string,
      value: unknown,
    ) => {
      values.push(value);
      where.push(condition(`$${values.length}`));
    };
    const threshold = `(SELECT qualification_threshold FROM app.lead_campaign
                         WHERE campaign_id = $1::uuid)`;
    if (filter.runId) add((p) => `prospect.run_id = ${p}::uuid`, filter.runId);
    if (filter.search) {
      add(
        (p) => `prospect.business_name ILIKE '%' || ${p} || '%'`,
        filter.search.replace(/[\\%_]/g, "\\$&"),
      );
    }
    if (filter.minScore !== undefined) {
      add((p) => `prospect.score >= ${p}`, filter.minScore);
    }
    if (filter.qualified === true) {
      where.push(`prospect.score >= ${threshold}`);
    } else if (filter.qualified === false) {
      where.push(`prospect.score < ${threshold}`);
    }
    if (filter.duplicate !== undefined) {
      where.push(
        filter.duplicate
          ? "prospect.duplicate_kind IS NOT NULL"
          : "prospect.duplicate_kind IS NULL",
      );
    }
    if (filter.enrichment) {
      add((p) => `prospect.enrichment_status = ${p}`, filter.enrichment);
    }
    if (filter.promoted !== undefined) {
      where.push(
        filter.promoted
          ? "prospect.promoted_lead_id IS NOT NULL"
          : "prospect.promoted_lead_id IS NULL",
      );
    }
    const condition = where.join(" AND ");
    const total = await this.pool.query(
      `SELECT count(*) AS total FROM app.prospect prospect WHERE ${condition}`,
      values,
    );
    values.push(filter.limit, filter.offset);
    const result = await this.pool.query(
      `SELECT prospect.* FROM app.prospect prospect WHERE ${condition}
       ORDER BY prospect.score DESC NULLS LAST, prospect.created_at DESC,
                prospect.prospect_id
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return {
      items: result.rows.map((row) => this.mapProspect(row)),
      total: Number(total.rows[0].total),
    };
  }

  async findProspect(
    campaignId: string,
    prospectId: string,
  ): Promise<ProspectRecord | null> {
    const result = await this.pool.query(
      `SELECT * FROM app.prospect
       WHERE campaign_id = $1::uuid AND prospect_id = $2::uuid`,
      [campaignId, prospectId],
    );
    return result.rows[0] ? this.mapProspect(result.rows[0]) : null;
  }

  private mapProspect(row: Record<string, unknown>): ProspectRecord {
    const text = (value: unknown) =>
      value === null || value === undefined ? null : String(value);
    const time = (value: unknown) =>
      value === null || value === undefined ? null : this.toIsoString(value);
    return {
      id: String(row.prospect_id),
      campaignId: String(row.campaign_id),
      runId: text(row.run_id),
      businessName: String(row.business_name),
      website: text(row.website),
      address: text(row.address),
      phones: row.phones as string[],
      emails: row.emails as string[],
      socialLinks: socialLinksFromStored(row.social_links),
      rating: row.rating === null ? null : Number(row.rating),
      category: text(row.category),
      source: String(row.source) as ProspectRecord["source"],
      duplicateKind: text(
        row.duplicate_kind,
      ) as ProspectRecord["duplicateKind"],
      duplicateRef: text(row.duplicate_ref),
      duplicateReason: text(row.duplicate_reason),
      enrichmentStatus: String(
        row.enrichment_status,
      ) as ProspectRecord["enrichmentStatus"],
      enrichmentError: text(row.enrichment_error),
      score: row.score === null ? null : Number(row.score),
      scoreReason: text(row.score_reason),
      scoreMethod: text(row.score_method) as ProspectRecord["scoreMethod"],
      scoredAt: time(row.scored_at),
      promotedLeadId: text(row.promoted_lead_id),
      promotedAt: time(row.promoted_at),
      createdAt: this.toIsoString(row.created_at),
    };
  }

  // ── Sales hub: lead pool, outreach drafts, overview ───────────────────────

  async listPoolProspects(
    filter: PoolFilter,
  ): Promise<{ items: PoolProspect[]; total: number }> {
    const values: unknown[] = [];
    const where: string[] = [];
    const add = (
      condition: (placeholder: string) => string,
      value: unknown,
    ) => {
      values.push(value);
      where.push(condition(`$${values.length}`));
    };
    if (filter.campaignId) {
      add((p) => `prospect.campaign_id = ${p}::uuid`, filter.campaignId);
    }
    if (filter.status === "new") {
      where.push(
        "prospect.dismissed_at IS NULL AND prospect.promoted_lead_id IS NULL",
      );
    } else if (filter.status === "added") {
      where.push("prospect.promoted_lead_id IS NOT NULL");
    } else if (filter.status === "dismissed") {
      where.push("prospect.dismissed_at IS NOT NULL");
    }
    if (filter.minScore !== undefined) {
      add((p) => `prospect.score >= ${p}`, filter.minScore);
    }
    if (filter.hasEmail !== undefined) {
      where.push(
        filter.hasEmail
          ? "cardinality(prospect.emails) > 0"
          : "cardinality(prospect.emails) = 0",
      );
    }
    if (filter.duplicate !== undefined) {
      where.push(
        filter.duplicate
          ? "prospect.duplicate_kind IS NOT NULL"
          : "prospect.duplicate_kind IS NULL",
      );
    }
    if (filter.search) {
      add(
        (p) =>
          `(prospect.business_name ILIKE '%' || ${p} || '%'
            OR prospect.category ILIKE '%' || ${p} || '%'
            OR prospect.address ILIKE '%' || ${p} || '%')`,
        filter.search.replace(/[\\%_]/g, "\\$&"),
      );
    }
    const condition = where.length > 0 ? where.join(" AND ") : "true";
    const order =
      filter.sort === "name"
        ? "prospect.business_name ASC, prospect.prospect_id"
        : filter.sort === "newest"
          ? "prospect.created_at DESC, prospect.prospect_id"
          : "prospect.score DESC NULLS LAST, prospect.created_at DESC, prospect.prospect_id";
    const total = await this.pool.query(
      `SELECT count(*) AS total FROM app.prospect prospect WHERE ${condition}`,
      values,
    );
    values.push(filter.limit, filter.offset);
    const result = await this.pool.query(
      `SELECT prospect.*, campaign.name AS campaign_name,
              campaign.qualification_threshold AS campaign_threshold,
              (SELECT draft.status FROM app.outreach_draft draft
                WHERE draft.prospect_id = prospect.prospect_id
                ORDER BY draft.created_at DESC LIMIT 1) AS draft_status
       FROM app.prospect prospect
       JOIN app.lead_campaign campaign ON campaign.campaign_id = prospect.campaign_id
       WHERE ${condition}
       ORDER BY ${order}
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return {
      items: result.rows.map((row) => ({
        ...this.mapProspect(row),
        campaignName: String(row.campaign_name),
        qualificationThreshold: Number(row.campaign_threshold),
        dismissedAt:
          row.dismissed_at === null ? null : this.toIsoString(row.dismissed_at),
        draftStatus: (row.draft_status ?? null) as PoolProspect["draftStatus"],
      })),
      total: Number(total.rows[0].total),
    };
  }

  async setProspectsDismissed(
    prospectIds: string[],
    dismissed: boolean,
    userId: string,
  ): Promise<number> {
    // Dismissing skips what is already dismissed or already a lead; restoring skips what is not dismissed.
    const result = await this.pool.query(
      `UPDATE app.prospect
       SET dismissed_at = CASE WHEN $2::boolean THEN clock_timestamp() END,
           dismissed_by = CASE WHEN $2::boolean THEN $3::uuid END,
           updated_at = clock_timestamp()
       WHERE prospect_id = ANY($1::uuid[])
         AND promoted_lead_id IS NULL
         AND (dismissed_at IS NULL) = $2::boolean`,
      [prospectIds, dismissed, userId],
    );
    return result.rowCount ?? 0;
  }

  async findProspectsForDrafting(
    prospectIds: string[],
  ): Promise<ProspectDraftingInfo[]> {
    const result = await this.pool.query(
      `SELECT prospect.prospect_id, prospect.business_name, prospect.category,
              prospect.address, prospect.emails, prospect.website_summary,
              prospect.score_reason, prospect.score_method,
              prospect.dismissed_at IS NOT NULL AS dismissed,
              campaign.target_service, campaign.target_industry,
              campaign.target_location, campaign.email_context, campaign.email_cta
       FROM app.prospect prospect
       JOIN app.lead_campaign campaign ON campaign.campaign_id = prospect.campaign_id
       WHERE prospect.prospect_id = ANY($1::uuid[])`,
      [prospectIds],
    );
    return result.rows.map((row) => ({
      prospectId: String(row.prospect_id),
      businessName: String(row.business_name),
      category: row.category === null ? null : String(row.category),
      address: row.address === null ? null : String(row.address),
      emails: row.emails as string[],
      summary:
        row.website_summary === null ? null : String(row.website_summary),
      fitReason:
        row.score_method === "ai" && row.score_reason !== null
          ? String(row.score_reason)
          : null,
      dismissed: row.dismissed === true,
      campaign: {
        targetService: String(row.target_service),
        targetIndustry: String(row.target_industry),
        targetLocation: String(row.target_location),
        emailContext:
          row.email_context === null ? null : String(row.email_context),
        callToAction: row.email_cta === null ? null : String(row.email_cta),
      },
    }));
  }

  private readonly outreachDraftSelect = `
    SELECT draft.*, prospect.business_name, prospect.category, prospect.address,
           prospect.website, prospect.score, prospect.score_reason,
           prospect.campaign_id, campaign.name AS campaign_name,
           COALESCE(NULLIF(btrim(author.raw_user_meta_data->>'full_name'), ''), author.email) AS created_by_name,
           COALESCE(NULLIF(btrim(decider.raw_user_meta_data->>'full_name'), ''), decider.email) AS decided_by_name,
           sent_email.send_status, sent_email.accepted_at
    FROM app.outreach_draft draft
    JOIN app.prospect prospect ON prospect.prospect_id = draft.prospect_id
    JOIN app.lead_campaign campaign ON campaign.campaign_id = prospect.campaign_id
    LEFT JOIN auth.users author ON author.id = draft.created_by
    LEFT JOIN auth.users decider ON decider.id = draft.decided_by
    LEFT JOIN app.sales_email_message sent_email ON sent_email.draft_id = draft.draft_id`;

  private mapOutreachDraft(row: Record<string, unknown>): OutreachDraftRecord {
    const text = (value: unknown) =>
      value === null || value === undefined ? null : String(value);
    return {
      id: String(row.draft_id),
      prospectId: String(row.prospect_id),
      businessName: String(row.business_name),
      category: text(row.category),
      address: text(row.address),
      website: text(row.website),
      score: row.score === null ? null : Number(row.score),
      scoreReason: text(row.score_reason),
      campaignId: String(row.campaign_id),
      campaignName: String(row.campaign_name),
      recipientEmail: String(row.recipient_email),
      subject: String(row.subject),
      body: String(row.body),
      status: String(row.status) as OutreachDraftStatus,
      sendStatus: text(row.send_status) as OutreachDraftRecord["sendStatus"],
      sentAt:
        row.accepted_at === null || row.accepted_at === undefined
          ? null
          : this.toIsoString(row.accepted_at),
      method: String(row.method) as OutreachDraftRecord["method"],
      edited: row.edited === true,
      rejectedReason: text(row.rejected_reason),
      createdByName: text(row.created_by_name),
      decidedByName: text(row.decided_by_name),
      decidedAt:
        row.decided_at === null || row.decided_at === undefined
          ? null
          : this.toIsoString(row.decided_at),
      createdAt: this.toIsoString(row.created_at),
    };
  }

  async createOutreachDraft(
    draft: NewOutreachDraft,
  ): Promise<OutreachDraftRecord | "open_draft_exists"> {
    try {
      await this.pool.query(
        `INSERT INTO app.outreach_draft
           (draft_id, prospect_id, recipient_email, subject, body, method, created_by)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::uuid)`,
        [
          draft.id,
          draft.prospectId,
          draft.recipientEmail,
          draft.subject,
          draft.body,
          draft.method,
          draft.createdBy,
        ],
      );
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        return "open_draft_exists";
      }
      throw error;
    }
    return (await this.findOutreachDraft(draft.id))!;
  }

  async findOutreachDraft(id: string): Promise<OutreachDraftRecord | null> {
    const result = await this.pool.query(
      `${this.outreachDraftSelect} WHERE draft.draft_id = $1::uuid`,
      [id],
    );
    return result.rows[0] ? this.mapOutreachDraft(result.rows[0]) : null;
  }

  async listOutreachDrafts(filter: OutreachDraftFilter) {
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (filter.status === "sent") {
      conditions.push("sent_email.send_status = 'accepted'");
    } else if (filter.status === "approved") {
      conditions.push("draft.status = 'approved'");
      conditions.push("sent_email.send_status IS DISTINCT FROM 'accepted'");
    } else if (filter.status) {
      values.push(filter.status);
      conditions.push(`draft.status = $${values.length}`);
    }
    if (filter.prospectId) {
      values.push(filter.prospectId);
      conditions.push(`draft.prospect_id = $${values.length}::uuid`);
    }
    const condition = conditions.length > 0 ? conditions.join(" AND ") : "true";
    const total = await this.pool.query(
      `SELECT count(*) AS total FROM app.outreach_draft draft
       LEFT JOIN app.sales_email_message sent_email ON sent_email.draft_id = draft.draft_id
       WHERE ${condition}`,
      values,
    );
    values.push(filter.limit, filter.offset);
    // Waiting drafts oldest first (the queue); decided ones newest first.
    const result = await this.pool.query(
      `${this.outreachDraftSelect} WHERE ${condition}
       ORDER BY CASE WHEN draft.status = 'pending' THEN draft.created_at END ASC,
                sent_email.accepted_at DESC NULLS LAST,
                draft.decided_at DESC NULLS LAST, draft.draft_id
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    const counted = await this.pool.query(
      `SELECT
         count(*) FILTER (WHERE draft.status = 'pending') AS pending,
         count(*) FILTER (WHERE draft.status = 'approved'
           AND sent_email.send_status IS DISTINCT FROM 'accepted') AS approved,
         count(*) FILTER (WHERE draft.status = 'rejected') AS rejected,
         count(*) FILTER (WHERE sent_email.send_status = 'accepted') AS sent
       FROM app.outreach_draft draft
       LEFT JOIN app.sales_email_message sent_email ON sent_email.draft_id = draft.draft_id`,
    );
    const counts: Record<OutreachDraftListStatus, number> = {
      pending: 0,
      approved: 0,
      rejected: 0,
      sent: 0,
    };
    for (const status of Object.keys(counts) as OutreachDraftListStatus[]) {
      counts[status] = Number(counted.rows[0]?.[status] ?? 0);
    }
    return {
      items: result.rows.map((row) => this.mapOutreachDraft(row)),
      total: Number(total.rows[0].total),
      counts,
    };
  }

  async editOutreachDraft(
    id: string,
    change: { recipientEmail: string; subject: string; body: string },
  ): Promise<OutreachDraftRecord | "not_found" | "not_pending"> {
    const updated = await this.pool.query(
      `UPDATE app.outreach_draft
       SET edited = edited OR (recipient_email, subject, body)
                              IS DISTINCT FROM ($2::text, $3::text, $4::text),
           recipient_email = $2, subject = $3, body = $4,
           updated_at = clock_timestamp()
       WHERE draft_id = $1::uuid AND status = 'pending'
       RETURNING draft_id`,
      [id, change.recipientEmail, change.subject, change.body],
    );
    if (updated.rowCount === 0) {
      return (await this.findOutreachDraft(id)) ? "not_pending" : "not_found";
    }
    return (await this.findOutreachDraft(id))!;
  }

  async decideOutreachDraft(
    id: string,
    decision:
      { status: "approved" } | { status: "rejected"; reason: string | null },
    userId: string,
  ): Promise<OutreachDraftRecord | "not_found" | "not_pending"> {
    const updated = await this.pool.query(
      `UPDATE app.outreach_draft
       SET status = $2, rejected_reason = $3, decided_by = $4::uuid,
           decided_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE draft_id = $1::uuid AND status = 'pending'
       RETURNING draft_id`,
      [
        id,
        decision.status,
        decision.status === "rejected" ? decision.reason : null,
        userId,
      ],
    );
    if (updated.rowCount === 0) {
      return (await this.findOutreachDraft(id)) ? "not_pending" : "not_found";
    }
    return (await this.findOutreachDraft(id))!;
  }

  async getSalesOverview(): Promise<SalesOverview> {
    const open = "('new', 'contacted', 'replied', 'interested', 'quoted')";
    const [
      prospects,
      leads,
      drafts,
      followUps,
      activity,
      campaigns,
      pipelines,
    ] = await Promise.all([
      this.pool.query(
        `SELECT count(*) AS found,
                  count(*) FILTER (WHERE prospect.score >= campaign.qualification_threshold) AS good_fit,
                  count(*) FILTER (WHERE prospect.promoted_lead_id IS NOT NULL) AS added,
                  count(*) FILTER (WHERE prospect.dismissed_at IS NULL
                                     AND prospect.promoted_lead_id IS NULL) AS waiting,
                  count(*) FILTER (WHERE prospect.dismissed_at IS NULL
                                     AND prospect.promoted_lead_id IS NULL
                                     AND prospect.score >= campaign.qualification_threshold) AS waiting_good_fit,
                  count(*) FILTER (WHERE prospect.dismissed_at IS NULL
                                     AND prospect.promoted_lead_id IS NULL
                                     AND cardinality(prospect.emails) > 0) AS waiting_with_email,
                  count(*) FILTER (WHERE prospect.dismissed_at IS NOT NULL) AS dismissed,
                  count(*) FILTER (WHERE lead.stage IN ('contacted', 'replied', 'interested', 'quoted', 'won')) AS contacted,
                  count(*) FILTER (WHERE lead.stage IN ('quoted', 'won')) AS quoted,
                  count(*) FILTER (WHERE lead.stage = 'won') AS won
           FROM app.prospect prospect
           JOIN app.lead_campaign campaign ON campaign.campaign_id = prospect.campaign_id
           LEFT JOIN app.lead lead ON lead.lead_id = prospect.promoted_lead_id`,
      ),
      this.pool.query(
        `SELECT count(*) FILTER (WHERE stage IN ${open}) AS open,
                  count(*) FILTER (WHERE stage IN ${open}
                                     AND next_follow_up <= current_date) AS follow_ups_due,
                  count(*) FILTER (WHERE stage = 'won') AS won,
                  count(*) FILTER (WHERE stage = 'lost') AS lost
           FROM app.lead
           WHERE source = 'campaign'`,
      ),
      this.pool.query(
        `SELECT
           count(*) FILTER (WHERE draft.status = 'pending') AS pending,
           count(*) FILTER (WHERE draft.status = 'approved'
             AND sent_email.send_status IS DISTINCT FROM 'accepted') AS approved,
           count(*) FILTER (WHERE draft.status = 'rejected') AS rejected,
           count(*) FILTER (WHERE sent_email.send_status = 'accepted') AS sent
         FROM app.outreach_draft draft
         LEFT JOIN app.sales_email_message sent_email ON sent_email.draft_id = draft.draft_id`,
      ),
      this.pool.query(
        `SELECT lead.lead_id, lead.company_name, lead.stage,
                  lead.next_follow_up::text AS next_follow_up,
                  lead.next_follow_up < current_date AS overdue,
                  COALESCE(NULLIF(btrim(owner.raw_user_meta_data->>'full_name'), ''), owner.email) AS owner_name
           FROM app.lead lead
           LEFT JOIN auth.users owner ON owner.id = lead.owner_id
           WHERE lead.source = 'campaign'
             AND lead.stage IN ${open} AND lead.next_follow_up <= current_date
           ORDER BY lead.next_follow_up, lead.created_at LIMIT 8`,
      ),
      this.pool.query(
        `SELECT activity.lead_id, lead.company_name, activity.kind, activity.note,
                  activity.occurred_at,
                  COALESCE(NULLIF(btrim(author.raw_user_meta_data->>'full_name'), ''), author.email) AS by_name
           FROM app.lead_activity activity
           JOIN app.lead lead ON lead.lead_id = activity.lead_id
           LEFT JOIN auth.users author ON author.id = activity.created_by
           WHERE lead.source = 'campaign'
           ORDER BY activity.occurred_at DESC, activity.activity_id LIMIT 8`,
      ),
      this.pool.query(
        `SELECT campaign.campaign_id, campaign.name, campaign.status,
                  count(prospect.prospect_id) AS found,
                  count(prospect.prospect_id) FILTER (WHERE prospect.score >= campaign.qualification_threshold) AS good_fit,
                  count(prospect.prospect_id) FILTER (WHERE prospect.promoted_lead_id IS NOT NULL) AS added
           FROM app.lead_campaign campaign
           LEFT JOIN app.prospect prospect ON prospect.campaign_id = campaign.campaign_id
           WHERE campaign.status <> 'archived'
           GROUP BY campaign.campaign_id
           ORDER BY campaign.created_at DESC LIMIT 6`,
      ),
      // The two pipelines side by side, never added together.
      this.pool.query(
        `SELECT CASE WHEN source = 'campaign' THEN 'generated' ELSE 'manual' END AS pipeline,
                  stage, count(*) AS total,
                  avg(extract(epoch FROM stage_changed_at - created_at) / 86400)
                    FILTER (WHERE stage = 'won') AS days_to_win
           FROM app.lead
           GROUP BY 1, 2`,
      ),
    ]);
    const p = prospects.rows[0];
    const l = leads.rows[0];
    const draftCounts: Record<OutreachDraftListStatus, number> = {
      pending: 0,
      approved: 0,
      rejected: 0,
      sent: Number(drafts.rows[0]?.sent ?? 0),
    };
    if (drafts.rows[0]) {
      draftCounts.pending = Number(drafts.rows[0].pending ?? 0);
      draftCounts.approved = Number(drafts.rows[0].approved ?? 0);
      draftCounts.rejected = Number(drafts.rows[0].rejected ?? 0);
    }
    return {
      pool: {
        waiting: Number(p.waiting),
        goodFit: Number(p.waiting_good_fit),
        withEmail: Number(p.waiting_with_email),
        dismissed: Number(p.dismissed),
      },
      funnel: {
        found: Number(p.found),
        goodFit: Number(p.good_fit),
        addedToLeads: Number(p.added),
        contacted: Number(p.contacted),
        quoted: Number(p.quoted),
        won: Number(p.won),
      },
      leads: {
        open: Number(l.open),
        followUpsDue: Number(l.follow_ups_due),
        won: Number(l.won),
        lost: Number(l.lost),
      },
      pipelines: this.pipelinePerformance(pipelines.rows),
      drafts: draftCounts,
      followUps: followUps.rows.map((row) => ({
        leadId: String(row.lead_id),
        companyName: String(row.company_name),
        stage: String(row.stage),
        ownerName: row.owner_name === null ? null : String(row.owner_name),
        nextFollowUp: String(row.next_follow_up),
        overdue: row.overdue === true,
      })),
      recentActivity: activity.rows.map((row) => ({
        leadId: String(row.lead_id),
        companyName: String(row.company_name),
        kind: String(row.kind),
        note: String(row.note),
        occurredAt: this.toIsoString(row.occurred_at),
        byName: row.by_name === null ? null : String(row.by_name),
      })),
      campaigns: campaigns.rows.map((row) => ({
        id: String(row.campaign_id),
        name: String(row.name),
        status: String(row.status),
        found: Number(row.found),
        goodFit: Number(row.good_fit),
        added: Number(row.added),
      })),
    };
  }

  /** Counts per stage for each pipeline, with the wins, losses and days to win. */
  private pipelinePerformance(
    rows: Array<Record<string, unknown>>,
  ): SalesOverview["pipelines"] {
    const empty = () => ({
      total: 0,
      open: 0,
      won: 0,
      lost: 0,
      avgDaysToWin: null as number | null,
      byStage: {} as Record<string, number>,
    });
    const result = { manual: empty(), generated: empty() };
    for (const row of rows) {
      const side =
        row.pipeline === "generated" ? result.generated : result.manual;
      const stage = String(row.stage);
      const count = Number(row.total);
      side.total += count;
      side.byStage[stage] = count;
      if (stage === "won") {
        side.won = count;
        side.avgDaysToWin =
          row.days_to_win === null
            ? null
            : Math.round(Number(row.days_to_win) * 10) / 10;
      } else if (stage === "lost") side.lost = count;
      else side.open += count;
    }
    return result;
  }

  async promoteProspect(
    campaignId: string,
    prospectId: string,
    userId: string,
  ): Promise<PromoteResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Locking the prospect makes a double click or two people at once safe.
      const found = await client.query(
        `SELECT prospect.*, campaign.name AS campaign_name
         FROM app.prospect prospect
         JOIN app.lead_campaign campaign ON campaign.campaign_id = prospect.campaign_id
         WHERE prospect.prospect_id = $1::uuid AND prospect.campaign_id = $2::uuid
         FOR UPDATE OF prospect`,
        [prospectId, campaignId],
      );
      const row = found.rows[0];
      if (!row) {
        await client.query("ROLLBACK");
        return { outcome: "not_found" };
      }
      if (row.promoted_lead_id) {
        await client.query("COMMIT");
        return {
          outcome: "already_promoted",
          leadId: String(row.promoted_lead_id),
        };
      }
      const prospect = this.mapProspect(row);
      const campaignName = String(row.campaign_name);
      const email = prospect.emails.find(
        (value) => value.length >= 3 && value.length <= 254,
      );
      const phone = prospect.phones.find(
        (value) => value.length >= 5 && value.length <= 40,
      );
      const scored =
        prospect.score === null
          ? "Not scored."
          : `Fit score ${prospect.score} of 100 (${prospect.scoreMethod === "ai" ? "AI" : "simple rules"}): ${prospect.scoreReason}`;
      const notes = [
        `Found by the campaign "${campaignName}".`,
        scored,
        prospect.website ? `Website: ${prospect.website}` : null,
        prospect.category ? `Category: ${prospect.category}` : null,
        prospect.rating !== null
          ? `Public rating: ${prospect.rating} of 5`
          : null,
        prospect.emails.length > 1
          ? `Other emails: ${prospect.emails.filter((value) => value !== email).join(", ")}`
          : null,
        prospect.phones.length > 1
          ? `Other phones: ${prospect.phones.filter((value) => value !== phone).join(", ")}`
          : null,
        socialLinksAsText(prospect.socialLinks)
          ? `Social media: ${socialLinksAsText(prospect.socialLinks)}`
          : null,
        prospect.duplicateReason
          ? `Possible duplicate: ${prospect.duplicateReason}`
          : null,
        prospect.source === "stub" ? "Sample data, not a real business." : null,
      ]
        .filter((line): line is string => line !== null)
        .join("\n")
        .slice(0, 2000);
      const lead = await client.query(
        `INSERT INTO app.lead
           (company_name, email, phone, address, source, stage, owner_id, notes,
            campaign_id, created_by)
         VALUES ($1, $2, $3, $7, 'campaign', 'new', $4::uuid, $5, $6::uuid, $4::uuid)
         RETURNING lead_id`,
        [
          prospect.businessName.slice(0, 160),
          email ?? null,
          phone ?? null,
          userId,
          notes,
          campaignId,
          prospect.address?.trim().slice(0, 500) || null,
        ],
      );
      const leadId = String(lead.rows[0].lead_id);
      await client.query(
        `INSERT INTO app.lead_activity (lead_id, kind, note, occurred_at, created_by)
         VALUES ($1::uuid, 'note', $2, clock_timestamp(), $3::uuid)`,
        [
          leadId,
          `Added from the campaign "${campaignName}".`.slice(0, 2000),
          userId,
        ],
      );
      await client.query(
        `UPDATE app.prospect
         SET promoted_lead_id = $2::uuid, promoted_at = clock_timestamp(),
             promoted_by = $3::uuid
         WHERE prospect_id = $1::uuid`,
        [prospectId, leadId, userId],
      );
      await client.query("COMMIT");
      return { outcome: "promoted", leadId };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listLeads(): Promise<LeadRecord[]> {
    const result = await this.pool.query(
      `${this.leadSelect} ORDER BY lead.created_at DESC, lead.lead_id`,
    );
    return result.rows.map((row) => this.mapLead(row));
  }

  async findLead(id: string): Promise<LeadRecord | null> {
    const result = await this.pool.query(
      `${this.leadSelect} WHERE lead.lead_id = $1::uuid`,
      [id],
    );
    return result.rows[0] ? this.mapLead(result.rows[0]) : null;
  }

  async createLead(
    input: Parameters<DatabasePort["createLead"]>[0],
  ): Promise<LeadRecord | "duplicate_request" | "unknown_reference"> {
    try {
      await this.pool.query(
        `INSERT INTO app.lead
           (lead_id, company_name, contact_name, email, phone, address, source,
            stage, owner_id, next_follow_up, notes, lost_reason, quote_request_id,
            customer_company_id, created_by, created_by_assistant)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::uuid, $10::date, $11,
                 $12, $13::uuid, $14::uuid, $15::uuid, $16)`,
        [
          input.id,
          input.companyName,
          input.contactName,
          input.email,
          input.phone,
          input.address,
          input.source,
          input.stage,
          input.ownerId,
          input.nextFollowUp,
          input.notes,
          input.lostReason,
          input.quoteRequestId,
          input.customerCompanyId,
          input.createdBy,
          input.createdBy === null,
        ],
      );
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "23505") return "duplicate_request";
      if (code === "23503") return "unknown_reference";
      throw error;
    }
    return (await this.findLead(input.id))!;
  }

  async saveLead(
    lead: LeadRecord,
  ): Promise<LeadRecord | "unknown_reference" | null> {
    try {
      const result = await this.pool.query(
        `UPDATE app.lead SET
           company_name = $2, contact_name = $3, email = $4, phone = $5,
           address = $6,
           stage = $7, owner_id = $8::uuid, next_follow_up = $9::date,
           notes = $10, lost_reason = $11, customer_company_id = $12::uuid,
           updated_at = clock_timestamp(),
           stage_changed_at = CASE WHEN stage <> $7
             THEN clock_timestamp() ELSE stage_changed_at END
         WHERE lead_id = $1::uuid`,
        [
          lead.id,
          lead.companyName,
          lead.contactName,
          lead.email,
          lead.phone,
          lead.address,
          lead.stage,
          lead.ownerId,
          lead.nextFollowUp,
          lead.notes,
          lead.lostReason,
          lead.customerCompanyId,
        ],
      );
      if (result.rowCount === 0) return null;
    } catch (error) {
      if ((error as { code?: string }).code === "23503") {
        return "unknown_reference";
      }
      throw error;
    }
    return this.findLead(lead.id);
  }

  async listOutstandingInvoices(filter: {
    companyId: string | null;
    scope: JobScope;
  }): Promise<OutstandingInvoiceRecord[]> {
    const { scope } = filter;
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT * FROM (
         SELECT i.invoice_id, i.invoice_number, i.currency, i.total_minor,
                to_char(i.due_date, 'YYYY-MM-DD') AS due_date_text, i.issued_at,
                job.job_id, job.file_number, i.customer_company_id,
                company.company_name,
                i.total_minor - COALESCE((
                  SELECT sum(p.amount_minor) FROM app.invoice_payment p
                  WHERE p.invoice_id = i.invoice_id
                    AND NOT EXISTS (
                      SELECT 1 FROM app.invoice_payment_reversal r
                      WHERE r.payment_id = p.payment_id)
                ), 0) AS outstanding_minor
         FROM app.invoice i
         LEFT JOIN app.job job ON job.job_id = i.job_id
         JOIN app.customer_company company ON company.company_id = i.customer_company_id
         WHERE i.status = 'issued'
           AND ($1::uuid IS NULL OR i.customer_company_id = $1::uuid)
           AND ($2::uuid[] IS NULL OR i.customer_company_id = ANY($2::uuid[]))
           AND ($3::text[] IS NULL OR job.job_id IS NULL OR job.service_line = ANY($3::text[]))
       ) owing
       WHERE outstanding_minor > 0
       ORDER BY due_date_text NULLS LAST, issued_at, invoice_id`,
      [filter.companyId, scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    return result.rows.map((row) => ({
      invoiceId: String(row.invoice_id),
      invoiceNumber: String(row.invoice_number),
      jobId: row.job_id ? String(row.job_id) : null,
      fileNumber: row.file_number ? String(row.file_number) : null,
      customerCompanyId: String(row.customer_company_id),
      customerCompanyName: String(row.company_name),
      currency: String(row.currency),
      totalMinor: Number(row.total_minor),
      outstandingMinor: Number(row.outstanding_minor),
      dueDate: row.due_date_text ? String(row.due_date_text) : null,
      issuedAt: this.toIsoString(row.issued_at),
    }));
  }

  async listInvoiceRegister(filter: {
    companyId: string | null;
    scope: JobScope;
  }): Promise<InvoiceRegisterRecord[]> {
    const { scope } = filter;
    if (scope.companyIds?.length === 0 || scope.serviceLines?.length === 0) {
      return [];
    }
    const result = await this.pool.query(
      `SELECT i.invoice_id, i.invoice_number, i.status, i.currency, i.total_minor,
              to_char(i.due_date, 'YYYY-MM-DD') AS due_date_text, i.created_at, i.issued_at,
              job.job_id, job.file_number, i.customer_company_id,
              company.company_name,
              COALESCE((
                SELECT sum(p.amount_minor) FROM app.invoice_payment p
                WHERE p.invoice_id = i.invoice_id
                  AND NOT EXISTS (
                    SELECT 1 FROM app.invoice_payment_reversal r
                    WHERE r.payment_id = p.payment_id)
              ), 0) AS paid_minor
       FROM app.invoice i
       LEFT JOIN app.job job ON job.job_id = i.job_id
       JOIN app.customer_company company ON company.company_id = i.customer_company_id
       WHERE ($1::uuid IS NULL OR i.customer_company_id = $1::uuid)
         AND ($2::uuid[] IS NULL OR i.customer_company_id = ANY($2::uuid[]))
         AND ($3::text[] IS NULL OR job.job_id IS NULL OR job.service_line = ANY($3::text[]))
       ORDER BY COALESCE(i.issued_at, i.created_at) DESC, i.invoice_id`,
      [filter.companyId, scope.companyIds ?? null, scope.serviceLines ?? null],
    );
    return result.rows.map((row) => ({
      invoiceId: String(row.invoice_id),
      invoiceNumber: row.invoice_number ? String(row.invoice_number) : null,
      status: row.status as InvoiceRegisterRecord["status"],
      jobId: row.job_id ? String(row.job_id) : null,
      fileNumber: row.file_number ? String(row.file_number) : null,
      customerCompanyId: String(row.customer_company_id),
      customerCompanyName: String(row.company_name),
      currency: String(row.currency),
      totalMinor: Number(row.total_minor),
      paidMinor: Number(row.paid_minor),
      dueDate: row.due_date_text ? String(row.due_date_text) : null,
      createdAt: this.toIsoString(row.created_at),
      issuedAt: row.issued_at ? this.toIsoString(row.issued_at) : null,
    }));
  }

  async listStatementEntries(
    companyId: string,
    serviceLine: ServiceLine | null = null,
  ): Promise<StatementEntryRecord[]> {
    const result = await this.pool.query(
      `SELECT * FROM (
         SELECT 'invoice' AS kind,
                to_char(i.issued_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS entry_date,
                i.issued_at AS recorded_at, i.currency, i.total_minor AS amount_minor,
                i.invoice_number, job.file_number, job.job_id,
                NULL::text AS receipt_number, NULL::text AS method, NULL::text AS reference,
                false AS on_account
         FROM app.invoice i
         LEFT JOIN app.job job ON job.job_id = i.job_id
         WHERE i.customer_company_id = $1::uuid AND i.status = 'issued'
           AND ($2::text IS NULL OR job.service_line = $2::text)
         UNION ALL
         SELECT 'payment', to_char(p.received_on, 'YYYY-MM-DD'), p.recorded_at, i.currency,
                p.amount_minor, i.invoice_number, job.file_number, job.job_id,
                p.receipt_number, p.method, p.reference, false
         FROM app.invoice_payment p
         JOIN app.invoice i ON i.invoice_id = p.invoice_id
         LEFT JOIN app.job job ON job.job_id = i.job_id
         WHERE i.customer_company_id = $1::uuid AND i.status = 'issued'
           AND ($2::text IS NULL OR job.service_line = $2::text)
           -- Paid from credit: the money already shows as the credit below,
           -- except for one service, where the credit (no job) is left out.
           AND (p.credit_id IS NULL OR $2::text IS NOT NULL)
           AND NOT EXISTS (
             SELECT 1 FROM app.invoice_payment_reversal r WHERE r.payment_id = p.payment_id)
         UNION ALL
         SELECT 'payment', to_char(c.received_on, 'YYYY-MM-DD'), c.recorded_at, c.currency,
                c.amount_minor, '', '', NULL::uuid, c.receipt_number, c.method,
                c.reference, true
         FROM app.customer_credit c
         WHERE c.company_id = $1::uuid AND c.reversed_at IS NULL
           AND $2::text IS NULL
       ) entry
       ORDER BY entry_date, recorded_at`,
      [companyId, serviceLine],
    );
    const jobIds = [
      ...new Set(
        result.rows
          .filter((row) => row.job_id)
          .map((row) => String(row.job_id)),
      ),
    ];
    const references = await this.pool.query(
      `SELECT job_id, kind, reference_value FROM app.shipment_reference
       WHERE job_id = ANY($1::uuid[]) AND removed_at IS NULL
       ORDER BY created_at, reference_id`,
      [jobIds],
    );
    const byJob = new Map<string, Array<{ kind: string; value: string }>>();
    for (const row of references.rows) {
      const list = byJob.get(String(row.job_id)) ?? [];
      list.push({ kind: String(row.kind), value: String(row.reference_value) });
      byJob.set(String(row.job_id), list);
    }
    return result.rows.map((row) => ({
      kind: row.kind as StatementEntryRecord["kind"],
      date: String(row.entry_date),
      recordedAt: this.toIsoString(row.recorded_at),
      currency: String(row.currency),
      amountMinor: Number(row.amount_minor),
      invoiceNumber: String(row.invoice_number),
      fileNumber: row.file_number ? String(row.file_number) : "",
      jobReferences: byJob.get(String(row.job_id)) ?? [],
      receiptNumber: row.receipt_number ? String(row.receipt_number) : null,
      method: row.method as StatementEntryRecord["method"],
      reference: row.reference ? String(row.reference) : null,
      onAccount: row.on_account === true,
    }));
  }

  private mapDriver(row: Record<string, unknown>): DriverRecord {
    return {
      id: String(row.driver_id),
      name: String(row.driver_name),
      phone: String(row.phone),
      createdAt: this.toIsoString(row.created_at),
      deactivatedAt: row.deactivated_at
        ? this.toIsoString(row.deactivated_at)
        : null,
    };
  }

  /** A date column as YYYY-MM-DD (node-pg reads DATE as local midnight). */
  private day(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) {
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
    }
    return String(value).slice(0, 10);
  }

  private mapVehicle(row: Record<string, unknown>): VehicleRecord {
    return {
      id: String(row.vehicle_id),
      registration: String(row.registration),
      description: row.description ? String(row.description) : null,
      insuranceStartOn: this.day(row.insurance_start_on),
      insuranceEndOn: this.day(row.insurance_end_on),
      dvlaExpiresOn: this.day(row.dvla_expires_on),
      serviceEveryMonths:
        row.service_every_months === null ||
        row.service_every_months === undefined
          ? null
          : Number(row.service_every_months),
      lastServicedOn: this.day(row.last_serviced_on),
      nextServiceOn:
        row.last_serviced_on && row.service_every_months
          ? addMonths(
              this.day(row.last_serviced_on)!,
              Number(row.service_every_months),
            )
          : null,
      createdAt: this.toIsoString(row.created_at),
      deactivatedAt: row.deactivated_at
        ? this.toIsoString(row.deactivated_at)
        : null,
    };
  }

  private mapInvoice(row: Record<string, unknown>): InvoiceRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    const timestamp = (value: unknown) =>
      value ? this.toIsoString(value) : null;
    return {
      id: String(row.invoice_id),
      jobId: optional(row.job_id),
      customerCompanyId: String(row.customer_company_id),
      invoiceNumber: optional(row.invoice_number),
      status: row.status as InvoiceRecord["status"],
      currency: String(row.currency),
      lines: row.lines as InvoiceLineRecord[],
      dueDate: optional(row.due_date_text),
      notes: optional(row.notes),
      bankAccounts: storedBankAccounts(row.bank_account),
      shipment: (row.shipment as InvoiceShipment | null) ?? null,
      subtotalMinor: Number(row.subtotal_minor),
      taxLines: row.tax_lines as InvoiceRecord["taxLines"],
      taxTotalMinor: Number(row.tax_total_minor),
      totalMinor: Number(row.total_minor),
      createdBy: String(row.created_by),
      createdAt: this.toIsoString(row.created_at),
      updatedAt: this.toIsoString(row.updated_at),
      issuedBy: optional(row.issued_by),
      issuedAt: timestamp(row.issued_at),
      voidedBy: optional(row.voided_by),
      voidedAt: timestamp(row.voided_at),
      voidReason: optional(row.void_reason),
      revision: Number(row.revision ?? 0),
      revisedAt: timestamp(row.revised_at),
      revisedBy: optional(row.revised_by),
    };
  }

  private mapPayment(row: Record<string, unknown>): InvoicePaymentRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    return {
      id: String(row.payment_id),
      invoiceId: String(row.invoice_id),
      receiptNumber: optional(row.receipt_number),
      creditId: optional(row.credit_id),
      batchId: optional(row.batch_id),
      amountMinor: Number(row.amount_minor),
      receivedOn: String(row.received_on_text),
      method: row.method as InvoicePaymentRecord["method"],
      reference: optional(row.reference),
      evidenceDocumentId: optional(row.evidence_document_id),
      note: optional(row.note),
      recordedBy: String(row.recorded_by),
      recordedAt: this.toIsoString(row.recorded_at),
      reversal: row.reversal_reason
        ? {
            reason: String(row.reversal_reason),
            reversedBy: String(row.reversed_by),
            reversedAt: this.toIsoString(row.reversed_at),
          }
        : null,
    };
  }

  private mapDelivery(row: Record<string, unknown>): DeliveryRecord {
    const optional = (value: unknown) => (value ? String(value) : null);
    return {
      id: String(row.delivery_id),
      jobId: String(row.job_id),
      waybillNumber: String(row.waybill_number),
      driverId: optional(row.driver_id),
      vehicleId: optional(row.vehicle_id),
      driverName: String(row.driver_name),
      driverPhone: String(row.driver_phone),
      vehicleRegistration: String(row.vehicle_registration),
      cargoDescription: String(row.cargo_description),
      packages: row.packages === null ? null : Number(row.packages),
      grossWeightKg:
        row.gross_weight_kg === null ? null : Number(row.gross_weight_kg),
      pickupLocation: optional(row.pickup_location),
      deliveryAddress: String(row.delivery_address),
      dispatchedAt: this.toIsoString(row.dispatched_at),
      dispatchedBy: String(row.dispatched_by),
      status: row.status as "dispatched" | "delivered",
      receiverName: optional(row.receiver_name),
      receiverPhone: optional(row.receiver_phone),
      deliveredAt: row.delivered_at ? this.toIsoString(row.delivered_at) : null,
      damageNotes: optional(row.damage_notes),
      podDocumentId: optional(row.pod_document_id),
      podRecordedBy: optional(row.pod_recorded_by),
      podRecordedAt: row.pod_recorded_at
        ? this.toIsoString(row.pod_recorded_at)
        : null,
    };
  }

  async recordActivity(entry: ActivityEntry): Promise<void> {
    await this.pool.query(
      `INSERT INTO app.activity_log
        (actor_user_id, actor_email, method, route, entity_id, status_code, client_ip)
       VALUES ($1::uuid, $2, $3, $4, $5::uuid, $6, $7)`,
      [
        entry.actorUserId,
        entry.actorEmail,
        entry.method,
        entry.route,
        entry.entityId,
        entry.statusCode,
        entry.clientIp,
      ],
    );
  }

  async listActivity(filter: ActivityFilter): Promise<ActivityRecord[]> {
    const result = await this.pool.query(
      `SELECT entry.*,
              NULLIF(btrim(actor.raw_user_meta_data->>'full_name'), '') AS actor_name
       FROM app.activity_log entry
       LEFT JOIN auth.users actor ON actor.id = entry.actor_user_id
       WHERE ($1::uuid IS NULL OR entry.actor_user_id = $1::uuid)
         AND ($2::uuid IS NULL OR entry.entity_id = $2::uuid)
         AND ($3::timestamptz IS NULL OR entry.occurred_at >= $3::timestamptz)
         AND ($4::timestamptz IS NULL OR entry.occurred_at <= $4::timestamptz)
       ORDER BY entry.occurred_at DESC, entry.activity_id DESC
       LIMIT $5 OFFSET $6`,
      [
        filter.actorUserId ?? null,
        filter.entityId ?? null,
        filter.from ?? null,
        filter.to ?? null,
        filter.limit,
        filter.offset,
      ],
    );
    return result.rows.map((row) => ({
      id: String(row.activity_id),
      occurredAt: this.toIsoString(row.occurred_at),
      actorUserId: String(row.actor_user_id),
      actorEmail: row.actor_email ? String(row.actor_email) : null,
      actorName: row.actor_email
        ? staffDisplayName({
            name: row.actor_name ? String(row.actor_name) : null,
            email: String(row.actor_email),
          })
        : null,
      method: String(row.method),
      route: String(row.route),
      entityId: row.entity_id ? String(row.entity_id) : null,
      statusCode: Number(row.status_code),
      clientIp: row.client_ip ? String(row.client_ip) : null,
    }));
  }

  /** A suspended (banned) account gets no companies, even with a token issued before the ban. */
  async getActiveCustomerCompanyIds(userId: string): Promise<string[]> {
    const result = await this.pool.query(
      `SELECT company_id FROM app.customer_membership
       WHERE user_id = $1::uuid AND revoked_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM auth.users
           WHERE id = $1::uuid AND banned_until > now())
       ORDER BY company_id`,
      [userId],
    );
    return result.rows.map((row) => String(row.company_id));
  }

  async listActiveCustomerMemberships(): Promise<
    ActiveCustomerMembershipRecord[]
  > {
    const result = await this.pool.query(
      `SELECT m.user_id, m.company_id, c.company_name, m.granted_at
       FROM app.customer_membership m
       JOIN app.customer_company c ON c.company_id = m.company_id
       WHERE m.revoked_at IS NULL
       ORDER BY c.company_name, m.granted_at`,
    );
    return result.rows.map((row) => ({
      userId: String(row.user_id),
      companyId: String(row.company_id),
      companyName: String(row.company_name),
      grantedAt: this.toIsoString(row.granted_at),
    }));
  }

  async listCustomerMemberships(
    userId: string,
  ): Promise<CustomerMembershipRecord[]> {
    const result = await this.pool.query(
      `SELECT membership_id, company_id, user_id, granted_by, granted_at, revoked_at
       FROM app.customer_membership WHERE user_id = $1::uuid
       ORDER BY granted_at DESC, membership_id DESC`,
      [userId],
    );
    return result.rows.map((row) => ({
      id: String(row.membership_id),
      companyId: String(row.company_id),
      userId: String(row.user_id),
      grantedBy: String(row.granted_by),
      grantedAt: this.toIsoString(row.granted_at),
      revokedAt: row.revoked_at ? this.toIsoString(row.revoked_at) : null,
    }));
  }

  async grantCustomerMembership(
    companyId: string,
    userId: string,
    grantedBy: string,
  ): Promise<CustomerMembershipRecord | "already_active"> {
    const result = await this.pool.query(
      `INSERT INTO app.customer_membership (company_id, user_id, granted_by)
       VALUES ($1::uuid, $2::uuid, $3::uuid)
       ON CONFLICT DO NOTHING
       RETURNING membership_id, company_id, user_id, granted_by, granted_at, revoked_at`,
      [companyId, userId, grantedBy],
    );
    const row = result.rows[0];
    if (!row) return "already_active";
    return {
      id: String(row.membership_id),
      companyId: String(row.company_id),
      userId: String(row.user_id),
      grantedBy: String(row.granted_by),
      grantedAt: this.toIsoString(row.granted_at),
      revokedAt: row.revoked_at ? this.toIsoString(row.revoked_at) : null,
    };
  }

  async revokeCustomerMembership(
    companyId: string,
    userId: string,
    revokedBy: string,
  ): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('request.jwt.claim.sub', $1, true)",
        [revokedBy],
      );
      const result = await client.query(
        `UPDATE app.customer_membership SET revoked_at = now()
         WHERE company_id = $1::uuid AND user_id = $2::uuid AND revoked_at IS NULL`,
        [companyId, userId],
      );
      await client.query("COMMIT");
      return Boolean(result.rowCount);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async hasActiveSuperAdmin(): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT EXISTS (
         SELECT 1 FROM app.super_admin_bootstrap_claim WHERE singleton = true
       ) OR EXISTS (
         SELECT 1 FROM app.staff_role_assignment
         WHERE role_key = 'super_admin' AND revoked_at IS NULL
       ) AS claimed`,
    );
    return Boolean(result.rows[0]?.claimed);
  }

  async claimInitialSuperAdmin(userId: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('bjh_super_admin_role')::bigint)",
      );
      const existing = await client.query(
        `SELECT 1 FROM app.super_admin_bootstrap_claim WHERE singleton = true
         UNION ALL
         SELECT 1 FROM app.staff_role_assignment
         WHERE role_key = 'super_admin' AND revoked_at IS NULL
         LIMIT 1`,
      );
      if (existing.rows.length > 0) {
        await client.query("COMMIT");
        return false;
      }
      await client.query(
        `INSERT INTO app.super_admin_bootstrap_claim
          (singleton, claimed_user_id) VALUES (true, $1::uuid)`,
        [userId],
      );
      await client.query(
        `INSERT INTO app.staff_role_assignment
          (user_id, role_key, assigned_by)
         VALUES ($1::uuid, 'super_admin', $1::uuid)`,
        [userId],
      );
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getActiveStaffRoles(userId: string): Promise<StaffRoleKey[]> {
    const result = await this.pool.query(
      `SELECT role_key FROM app.staff_role_assignment
       WHERE user_id = $1::uuid AND revoked_at IS NULL`,
      [userId],
    );
    return result.rows.map((row) => String(row.role_key) as StaffRoleKey);
  }

  async savePushSubscription(input: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent: string | null;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO app.push_subscription (user_id, endpoint, p256dh, auth, user_agent)
       VALUES ($1::uuid, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE
         SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh,
             auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent`,
      [
        input.userId,
        input.endpoint,
        input.p256dh,
        input.auth,
        input.userAgent?.slice(0, 400) ?? null,
      ],
    );
  }

  async deletePushSubscription(
    userId: string,
    endpoint: string,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM app.push_subscription
       WHERE user_id = $1::uuid AND endpoint = $2`,
      [userId, endpoint],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async deleteExpiredPushSubscription(endpoint: string): Promise<void> {
    await this.pool.query(
      `DELETE FROM app.push_subscription WHERE endpoint = $1`,
      [endpoint],
    );
  }

  async listPushSubscriptions(target: {
    userIds?: string[];
    roles?: StaffRoleKey[];
  }): Promise<PushSubscriptionRecord[]> {
    // Both filters apply together when both are given; each is open when absent.
    const result = await this.pool.query(
      `SELECT subscription.push_subscription_id, subscription.user_id,
              subscription.endpoint, subscription.p256dh, subscription.auth
       FROM app.push_subscription subscription
       WHERE ($1::uuid[] IS NULL OR subscription.user_id = ANY($1::uuid[]))
         AND EXISTS (
           SELECT 1 FROM app.staff_role_assignment assignment
           WHERE assignment.user_id = subscription.user_id
             AND assignment.revoked_at IS NULL
             AND ($2::text[] IS NULL OR assignment.role_key = ANY($2::text[])))`,
      [target.userIds ?? null, target.roles ?? null],
    );
    return result.rows.map((row) => ({
      id: String(row.push_subscription_id),
      userId: String(row.user_id),
      endpoint: String(row.endpoint),
      p256dh: String(row.p256dh),
      auth: String(row.auth),
    }));
  }

  async listStaffRoleAssignments(): Promise<StaffRoleAssignmentRecord[]> {
    const result = await this.pool.query(
      `SELECT assignment_id, user_id, role_key, assigned_by, assigned_at, revoked_at
       FROM app.staff_role_assignment
       ORDER BY assigned_at DESC, assignment_id DESC`,
    );
    return result.rows.map((row) => ({
      id: String(row.assignment_id),
      userId: String(row.user_id),
      roleKey: String(row.role_key) as StaffRoleKey,
      assignedBy: String(row.assigned_by),
      assignedAt: this.toIsoString(row.assigned_at),
      revokedAt: row.revoked_at ? this.toIsoString(row.revoked_at) : null,
    }));
  }

  async assignStaffRole(
    userId: string,
    roleKey: StaffRoleKey,
    assignedBy: string,
  ): Promise<
    StaffRoleAssignmentRecord | "super_admin_exists" | "already_active"
  > {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      if (roleKey === "super_admin") {
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext('bjh_super_admin_role')::bigint)",
        );
        const existing = await client.query(
          `SELECT 1 FROM app.staff_role_assignment
           WHERE role_key = 'super_admin' AND revoked_at IS NULL LIMIT 1`,
        );
        if (existing.rows.length) {
          await client.query("COMMIT");
          return "super_admin_exists";
        }
      }
      const result = await client.query(
        `INSERT INTO app.staff_role_assignment (user_id, role_key, assigned_by)
         VALUES ($1::uuid, $2, $3::uuid)
         ON CONFLICT DO NOTHING
         RETURNING assignment_id, user_id, role_key, assigned_by, assigned_at, revoked_at`,
        [userId, roleKey, assignedBy],
      );
      if (!result.rows[0]) {
        await client.query("COMMIT");
        return "already_active";
      }
      const row = result.rows[0];
      await client.query("COMMIT");
      return {
        id: String(row.assignment_id),
        userId: String(row.user_id),
        roleKey: String(row.role_key) as StaffRoleKey,
        assignedBy: String(row.assigned_by),
        assignedAt: this.toIsoString(row.assigned_at),
        revokedAt: null,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async revokeStaffRole(
    userId: string,
    roleKey: StaffRoleKey,
    revokedBy: string,
  ): Promise<"revoked" | "not_found" | "last_super_admin"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      if (roleKey === "super_admin") {
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext('bjh_super_admin_role')::bigint)",
        );
        const count = await client.query(
          `SELECT COUNT(*) AS count FROM app.staff_role_assignment
           WHERE role_key = 'super_admin' AND revoked_at IS NULL`,
        );
        const active = await client.query(
          `SELECT assignment_id FROM app.staff_role_assignment
           WHERE user_id = $1::uuid AND role_key = 'super_admin' AND revoked_at IS NULL`,
          [userId],
        );
        if (active.rows.length === 0) {
          await client.query("COMMIT");
          return "not_found";
        }
        if (Number(count.rows[0].count) <= 1) {
          await client.query("COMMIT");
          return "last_super_admin";
        }
      }
      await client.query(
        "SELECT set_config('request.jwt.claim.sub', $1, true)",
        [revokedBy],
      );
      const result = await client.query(
        `UPDATE app.staff_role_assignment SET revoked_at = now()
         WHERE user_id = $1::uuid AND role_key = $2 AND revoked_at IS NULL`,
        [userId, roleKey],
      );
      await client.query("COMMIT");
      return result.rowCount ? "revoked" : "not_found";
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async releaseStaffAccountForDeletion(
    userId: string,
  ): Promise<"no_history" | "has_history"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Every column that points at the account without cascading would block
      // a hard delete; push subscriptions are housekeeping, not history.
      const references = await client.query(
        `SELECT format('%I.%I', n.nspname, c.relname) AS relation,
                format('%I', a.attname) AS column_name
         FROM pg_constraint k
         JOIN pg_class c ON c.oid = k.conrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
         JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
         WHERE k.contype = 'f'
           AND k.confrelid = 'auth.users'::regclass
           AND k.confdeltype IN ('a', 'r')
           AND n.nspname <> 'auth'
           AND k.conrelid <> 'app.push_subscription'::regclass`,
      );
      let used = false;
      if (references.rows.length > 0) {
        const checks = references.rows.map(
          (row) =>
            `EXISTS (SELECT 1 FROM ${row.relation} WHERE ${row.column_name} = $1::uuid)`,
        );
        const found = await client.query(
          `SELECT (${checks.join(" OR ")}) AS used`,
          [userId],
        );
        used = Boolean(found.rows[0].used);
      }
      await client.query(
        "DELETE FROM app.push_subscription WHERE user_id = $1::uuid",
        [userId],
      );
      await client.query("COMMIT");
      return used ? "has_history" : "no_history";
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private toQuoteRequest(row: Record<string, unknown>): QuoteRequestRecord {
    return {
      id: String(row.request_id),
      companyName: String(row.company_name),
      contactName: String(row.contact_name),
      email: String(row.email),
      message: String(row.message),
      createdAt: this.toIsoString(row.created_at),
      source:
        row.source === null || row.source === undefined
          ? null
          : (row.source as QuoteRequestSource),
      mailbox: row.mailbox === "inquiries" ? "inquiries" : "quotes",
      customerCompanyId:
        row.customer_company_id === null
          ? null
          : String(row.customer_company_id),
      customerCompanyName:
        row.customer_company_name === null
          ? null
          : String(row.customer_company_name),
      quoteId: row.quote_id === null ? null : String(row.quote_id),
      quoteNumber: row.quote_number === null ? null : String(row.quote_number),
      quoteStatus:
        row.quote_status === null
          ? null
          : (row.quote_status as "draft" | "issued"),
      details: this.toRequestDetails(row.details),
      intake:
        row.inbound_email_id === null
          ? null
          : {
              subject: String(row.email_subject),
              fromName:
                row.email_from_name === null
                  ? null
                  : String(row.email_from_name),
              fromEmail: String(row.email_from_email),
              receivedAt: this.toIsoString(row.email_received_at),
              extractionStatus: row.extraction_status as
                "pending" | "done" | "failed",
              extractionError:
                row.extraction_error === null
                  ? null
                  : String(row.extraction_error),
              reviewedAt:
                row.reviewed_at === null
                  ? null
                  : this.toIsoString(row.reviewed_at),
              reviewedBy:
                row.reviewed_by === null ? null : String(row.reviewed_by),
              attachments: row.attachments as RequestAttachmentRecord[],
              skippedAttachments: row.skipped_attachments as Array<{
                filename: string;
                reason: string;
              }>,
              kind: (row.kind as RequestKind | null) ?? null,
              assistantNotes: (row.assistant_notes as string[] | null) ?? [],
              reply:
                row.reply_body === null || row.reply_body === undefined
                  ? null
                  : {
                      subject: String(row.reply_subject),
                      body: String(row.reply_body),
                      model:
                        row.reply_model === null
                          ? null
                          : String(row.reply_model),
                      draftedAt: row.reply_drafted_at
                        ? this.toIsoString(row.reply_drafted_at)
                        : null,
                      sentAt: row.reply_sent_at
                        ? this.toIsoString(row.reply_sent_at)
                        : null,
                      sentBy: row.reply_sent_by
                        ? String(row.reply_sent_by)
                        : null,
                      sentByAssistant: row.reply_sent_by_assistant === true,
                      sources: (row.reply_sources as string[] | null) ?? [],
                    },
              escalation:
                row.escalated_at === null || row.escalated_at === undefined
                  ? null
                  : {
                      at: this.toIsoString(row.escalated_at),
                      reason: String(row.escalation_reason),
                    },
            },
    };
  }

  /** The stored details with every detail present (unknown ones null). */
  private toRequestDetails(stored: unknown): RequestDetails {
    const parsed = parseContract(requestDetailsSchema, stored ?? {});
    if (parsed.success) return parsed.data;
    return requestDetailsSchema.parse({});
  }

  private groupCustomers(
    rows: Array<Record<string, unknown>>,
  ): CustomerCompanyRecord[] {
    const customers = new Map<string, CustomerCompanyRecord>();
    for (const row of rows) {
      const id = String(row.company_id);
      let customer = customers.get(id);
      if (!customer) {
        customer = {
          id,
          customerNumber: String(row.customer_number),
          companyName: String(row.company_name),
          tradingName: row.trading_name ? String(row.trading_name) : null,
          registrationNumber: row.registration_number
            ? String(row.registration_number)
            : null,
          taxNumber: row.tax_number ? String(row.tax_number) : null,
          phone: row.company_phone ? String(row.company_phone) : null,
          companyEmail: row.company_email ? String(row.company_email) : null,
          website: row.website ? String(row.website) : null,
          businessAddress: row.business_address
            ? String(row.business_address)
            : null,
          billingAddress: row.billing_address
            ? String(row.billing_address)
            : null,
          country: row.country ? String(row.country) : null,
          createdAt: this.toIsoString(row.company_created_at),
          contacts: [],
        };
        customers.set(id, customer);
      }
      if (row.contact_id !== null && row.contact_id !== undefined) {
        customer.contacts.push({
          id: String(row.contact_id),
          name: String(row.contact_name),
          role: row.contact_role ? String(row.contact_role) : null,
          email: String(row.contact_email),
          isPrimary: row.contact_is_primary === true,
          phone: row.contact_phone ? String(row.contact_phone) : null,
          notify: row.contact_notify !== false,
          createdAt: this.toIsoString(row.contact_created_at),
        });
      }
    }
    return [...customers.values()];
  }

  async listSalesEmailMessages(filter: SalesEmailFilter) {
    const values: unknown[] = [];
    const where: string[] = [];
    if (filter.folder) {
      values.push(filter.folder);
      where.push(
        `EXISTS (SELECT 1 FROM app.sales_email_folder_membership folder
         WHERE folder.email_id = message.email_id AND folder.folder_path = $${values.length})`,
      );
    }
    if (filter.search) {
      values.push(`%${filter.search}%`);
      where.push(
        `(subject ILIKE $${values.length} OR body_text ILIKE $${values.length} OR from_email ILIKE $${values.length})`,
      );
    }
    const condition = where.length ? where.join(" AND ") : "true";
    const total = await this.pool.query(
      `SELECT count(*) AS total FROM app.sales_email_message message WHERE ${condition}`,
      values,
    );
    const rows = await this.pool.query(
      `SELECT email_id, folder_path, direction, source, send_status, message_id,
              in_reply_to, references_ids, from_name, from_email, to_recipients, cc_recipients,
              subject, left(body_text, 240) AS body_text,
              received_at, accepted_at, created_at, error,
              length(body_text) > 240 AS body_truncated
       FROM app.sales_email_message message WHERE ${condition}
       ORDER BY COALESCE(message.received_at, message.accepted_at, message.created_at) DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, filter.limit, filter.offset],
    );
    const text = (value: unknown) =>
      value === null || value === undefined ? null : String(value);
    const addresses = (value: unknown) =>
      (Array.isArray(value) ? value : []) as SalesEmailMessage["to"];
    return {
      total: Number(total.rows[0]?.total ?? 0),
      items: rows.rows.map((row) => ({
        id: String(row.email_id),
        folder: filter.folder ?? text(row.folder_path),
        direction: String(row.direction) as SalesEmailMessage["direction"],
        source: String(row.source) as SalesEmailMessage["source"],
        sendStatus: String(row.send_status) as SalesEmailMessage["sendStatus"],
        messageId: text(row.message_id),
        inReplyTo: text(row.in_reply_to),
        references: row.references_ids as string[],
        fromName: text(row.from_name),
        fromEmail: String(row.from_email),
        to: addresses(row.to_recipients),
        cc: addresses(row.cc_recipients),
        subject: String(row.subject),
        body: String(row.body_text),
        bodyTruncated: row.body_truncated === true,
        receivedAt:
          row.received_at === null ? null : this.toIsoString(row.received_at),
        acceptedAt:
          row.accepted_at === null ? null : this.toIsoString(row.accepted_at),
        createdAt: this.toIsoString(row.created_at),
        error: text(row.error),
      })),
    };
  }

  async listSalesEmailFolders(): Promise<string[]> {
    const result = await this.pool.query(
      `SELECT folder_path FROM app.sales_email_folder_membership
       GROUP BY folder_path ORDER BY folder_path`,
    );
    return result.rows.map((row) => String(row.folder_path));
  }

  async findSalesEmailMessage(id: string): Promise<SalesEmailMessage | null> {
    const result = await this.pool.query(
      `SELECT email_id, folder_path, direction, source, send_status, message_id,
              in_reply_to, references_ids, from_name, from_email, to_recipients, cc_recipients,
              subject, body_text, received_at, accepted_at, created_at, error,
              false AS body_truncated
       FROM app.sales_email_message WHERE email_id = $1::uuid`,
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    const text = (value: unknown) =>
      value === null || value === undefined ? null : String(value);
    const addresses = (value: unknown) =>
      (Array.isArray(value) ? value : []) as SalesEmailMessage["to"];
    return {
      id: String(row.email_id),
      folder: text(row.folder_path),
      direction: String(row.direction) as SalesEmailMessage["direction"],
      source: String(row.source) as SalesEmailMessage["source"],
      sendStatus: String(row.send_status) as SalesEmailMessage["sendStatus"],
      messageId: text(row.message_id),
      inReplyTo: text(row.in_reply_to),
      references: row.references_ids as string[],
      fromName: text(row.from_name),
      fromEmail: String(row.from_email),
      to: addresses(row.to_recipients),
      cc: addresses(row.cc_recipients),
      subject: String(row.subject),
      body: String(row.body_text),
      bodyTruncated: false,
      receivedAt:
        row.received_at === null ? null : this.toIsoString(row.received_at),
      acceptedAt:
        row.accepted_at === null ? null : this.toIsoString(row.accepted_at),
      createdAt: this.toIsoString(row.created_at),
      error: text(row.error),
    };
  }

  async listSalesEmailThread(id: string): Promise<SalesEmailMessage[]> {
    const result = await this.pool.query(
      `WITH root AS (
         SELECT COALESCE(references_ids[1], in_reply_to, message_id) AS message_id
         FROM app.sales_email_message WHERE email_id = $1::uuid
       )
       SELECT email.email_id, email.folder_path, email.direction, email.source,
              email.send_status, email.message_id, email.in_reply_to,
              email.references_ids, email.from_name, email.from_email,
              email.to_recipients, email.cc_recipients, email.subject,
              email.body_text, email.received_at, email.accepted_at,
              email.created_at, email.error
       FROM app.sales_email_message email CROSS JOIN root
       WHERE email.email_id = $1::uuid
          OR (root.message_id IS NOT NULL AND (
            email.message_id = root.message_id
            OR email.in_reply_to = root.message_id
            OR email.references_ids @> ARRAY[root.message_id]
          ))
       ORDER BY COALESCE(email.received_at, email.accepted_at, email.created_at), email.email_id
       LIMIT 100`,
      [id],
    );
    return result.rows.map((row) => ({
      id: String(row.email_id),
      folder: row.folder_path === null ? null : String(row.folder_path),
      direction: String(row.direction) as SalesEmailMessage["direction"],
      source: String(row.source) as SalesEmailMessage["source"],
      sendStatus: String(row.send_status) as SalesEmailMessage["sendStatus"],
      messageId: row.message_id === null ? null : String(row.message_id),
      inReplyTo: row.in_reply_to === null ? null : String(row.in_reply_to),
      references: row.references_ids as string[],
      fromName: row.from_name === null ? null : String(row.from_name),
      fromEmail: String(row.from_email),
      to: row.to_recipients as SalesEmailMessage["to"],
      cc: row.cc_recipients as SalesEmailMessage["cc"],
      subject: String(row.subject),
      body: String(row.body_text),
      bodyTruncated: false,
      receivedAt:
        row.received_at === null ? null : this.toIsoString(row.received_at),
      acceptedAt:
        row.accepted_at === null ? null : this.toIsoString(row.accepted_at),
      createdAt: this.toIsoString(row.created_at),
      error: row.error === null ? null : String(row.error),
    }));
  }

  async storeSyncedSalesEmail(
    email: SyncedSalesEmail,
  ): Promise<{ id: string; inserted: boolean }> {
    const result = await this.pool.query(
      `INSERT INTO app.sales_email_message
         (folder_path, uid_validity, mailbox_uid, message_id, in_reply_to,
          references_ids, direction, source, send_status, from_name, from_email,
          to_recipients, cc_recipients, subject, body_text, received_at)
       VALUES ($1, $2::bigint, $3::bigint, $4, $5, $6::text[], $7, 'mailbox',
               'mailbox', $8, $9, $10::jsonb, $11::jsonb, $12, $13, $14::timestamptz)
       ON CONFLICT DO NOTHING
       RETURNING email_id`,
      [
        email.folder,
        email.uidValidity,
        email.uid,
        email.messageId,
        email.inReplyTo,
        email.references,
        email.direction,
        email.fromName,
        email.fromEmail,
        JSON.stringify(email.to),
        JSON.stringify(email.cc),
        email.subject,
        email.body,
        email.receivedAt,
      ],
    );
    if (result.rows[0]) {
      const emailId = String(result.rows[0].email_id);
      await this.pool.query(
        `INSERT INTO app.sales_email_folder_membership
           (folder_path, uid_validity, mailbox_uid, email_id)
         VALUES ($1, $2::bigint, $3::bigint, $4::uuid)
         ON CONFLICT DO NOTHING`,
        [email.folder, email.uidValidity, email.uid, emailId],
      );
      return { id: emailId, inserted: true };
    }
    const existing = await this.pool.query(
      `SELECT email_id FROM app.sales_email_message
       WHERE (folder_path = $1 AND uid_validity = $2::bigint AND mailbox_uid = $3::bigint)
          OR ($4::text IS NOT NULL AND message_id = $4)
       LIMIT 1`,
      [email.folder, email.uidValidity, email.uid, email.messageId],
    );
    if (!existing.rows[0])
      throw new Error("Synced sales email conflict could not be found");
    const emailId = String(existing.rows[0].email_id);
    await this.pool.query(
      `INSERT INTO app.sales_email_folder_membership
         (folder_path, uid_validity, mailbox_uid, email_id)
       VALUES ($1, $2::bigint, $3::bigint, $4::uuid)
       ON CONFLICT DO NOTHING`,
      [email.folder, email.uidValidity, email.uid, emailId],
    );
    return { id: emailId, inserted: false };
  }

  async hasSalesEmailAttachment(
    emailId: string,
    partIndex: number,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `SELECT 1 FROM app.sales_email_attachment WHERE email_id = $1::uuid AND part_index = $2`,
      [emailId, partIndex],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async saveSalesEmailAttachment(input: {
    id: string;
    emailId: string;
    partIndex: number;
    filename: string;
    sizeBytes: number;
    objectKey: string | null;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO app.sales_email_attachment
         (attachment_id, email_id, part_index, filename, size_bytes, object_key)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6)
       ON CONFLICT (email_id, part_index) DO NOTHING`,
      [
        input.id,
        input.emailId,
        input.partIndex,
        input.filename,
        input.sizeBytes,
        input.objectKey,
      ],
    );
  }

  async listSalesEmailAttachments(
    emailId: string,
  ): Promise<SalesEmailAttachment[]> {
    const result = await this.pool.query(
      `SELECT attachment_id, filename, size_bytes, object_key FROM app.sales_email_attachment
       WHERE email_id = $1::uuid ORDER BY part_index`,
      [emailId],
    );
    return result.rows.map((row) => ({
      id: String(row.attachment_id),
      filename: String(row.filename),
      sizeBytes: Number(row.size_bytes),
      available: row.object_key !== null,
    }));
  }

  async findSalesEmailAttachment(
    emailId: string,
    attachmentId: string,
  ): Promise<(SalesEmailAttachment & { objectKey: string | null }) | null> {
    const result = await this.pool.query(
      `SELECT attachment_id, filename, size_bytes, object_key
       FROM app.sales_email_attachment WHERE email_id = $1::uuid AND attachment_id = $2::uuid`,
      [emailId, attachmentId],
    );
    const row = result.rows[0];
    return row
      ? {
          id: String(row.attachment_id),
          filename: String(row.filename),
          sizeBytes: Number(row.size_bytes),
          objectKey: row.object_key === null ? null : String(row.object_key),
          available: row.object_key !== null,
        }
      : null;
  }

  async getSalesEmailSyncCursor(folder: string) {
    const result = await this.pool.query(
      `SELECT uid_validity, last_uid FROM app.sales_email_sync_cursor WHERE folder_path = $1`,
      [folder],
    );
    const row = result.rows[0];
    return row
      ? { uidValidity: String(row.uid_validity), lastUid: Number(row.last_uid) }
      : null;
  }

  async acquireSalesEmailSyncLock(): Promise<(() => Promise<void>) | null> {
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        "SELECT pg_try_advisory_lock(684321, 2) AS acquired",
      );
      if (result.rows[0]?.acquired !== true) {
        client.release();
        return null;
      }
      return async () => {
        try {
          const unlocked = await client.query(
            "SELECT pg_advisory_unlock(684321, 2) AS unlocked",
          );
          if (unlocked.rows[0]?.unlocked !== true) {
            throw new Error("Sales mailbox sync lock was not held");
          }
          client.release();
        } catch (error) {
          client.release(
            error instanceof Error
              ? error
              : new Error("Could not release lock"),
          );
          throw error;
        }
      };
    } catch (error) {
      client.release(error instanceof Error ? error : new Error("Lock failed"));
      throw error;
    }
  }

  async saveSalesEmailSyncCursor(cursor: {
    folder: string;
    uidValidity: string;
    lastUid: number;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO app.sales_email_sync_cursor (folder_path, uid_validity, last_uid)
       VALUES ($1, $2::bigint, $3::bigint)
       ON CONFLICT (folder_path) DO UPDATE SET
         uid_validity = EXCLUDED.uid_validity,
         last_uid = CASE WHEN app.sales_email_sync_cursor.uid_validity = EXCLUDED.uid_validity
                         THEN GREATEST(app.sales_email_sync_cursor.last_uid, EXCLUDED.last_uid)
                         ELSE EXCLUDED.last_uid END,
         synced_at = clock_timestamp()`,
      [cursor.folder, cursor.uidValidity, cursor.lastUid],
    );
  }

  async listCampaignRecipientEmails(campaignIds: string[]): Promise<string[]> {
    if (campaignIds.length === 0) return [];
    const result = await this.pool.query(
      `SELECT DISTINCT lower(btrim(email)) AS email
       FROM app.prospect prospect
       JOIN app.lead_campaign campaign
         ON campaign.campaign_id = prospect.campaign_id AND campaign.status = 'active'
       CROSS JOIN LATERAL unnest(prospect.emails) AS email
       WHERE prospect.campaign_id = ANY($1::uuid[])
         AND prospect.dismissed_at IS NULL
         AND length(btrim(email)) BETWEEN 3 AND 254
       ORDER BY email`,
      [campaignIds],
    );
    return result.rows.map((row) => String(row.email));
  }

  async listSuppressedSalesEmails(emails: string[]): Promise<string[]> {
    if (emails.length === 0) return [];
    const result = await this.pool.query(
      `SELECT lower(email) AS email FROM app.sales_email_suppression
       WHERE lower(email) = ANY($1::text[])`,
      [emails.map((email) => email.toLowerCase())],
    );
    return result.rows.map((row) => String(row.email));
  }

  async suppressSalesEmail(input: {
    email: string;
    reason: "unsubscribe" | "manual" | "bounce";
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO app.sales_email_suppression (email, reason)
       VALUES (lower($1), $2)
       ON CONFLICT (email) DO NOTHING`,
      [input.email, input.reason],
    );
  }

  async queueSalesEmailMessage(
    send: NewSalesEmailSend,
  ): Promise<"queued" | "suppressed" | "draft_already_sent"> {
    const suppressed = await this.listSuppressedSalesEmails([
      send.recipientEmail,
    ]);
    if (suppressed.length) return "suppressed";
    const result = await this.pool.query(
      `INSERT INTO app.sales_email_message
         (email_id, direction, source, send_status, from_email, to_recipients,
          subject, body_text, created_by, draft_id, campaign_ids, in_reply_to, references_ids)
       VALUES ($1::uuid, 'outgoing', 'platform', 'queued', $2,
               $3::jsonb, $4, $5, $6::uuid, $7::uuid, $8::uuid[], $9, $10::text[])
       ON CONFLICT DO NOTHING
       RETURNING email_id`,
      [
        send.id,
        send.fromEmail,
        JSON.stringify([{ name: null, email: send.recipientEmail }]),
        send.subject,
        send.body,
        send.createdBy,
        send.draftId ?? null,
        send.campaignIds,
        send.inReplyTo ?? null,
        send.references ?? [],
      ],
    );
    if (result.rowCount) return "queued";
    return send.draftId ? "draft_already_sent" : "queued";
  }

  async retrySalesEmailMessage(
    id: string,
  ): Promise<"queued" | "suppressed" | "not_failed"> {
    const retried = await this.pool.query(
      `UPDATE app.sales_email_message message
       SET send_status = 'queued', error = NULL, message_id = NULL,
           send_started_at = NULL, accepted_at = NULL
       WHERE message.email_id = $1::uuid AND message.source = 'platform'
         AND message.send_status = 'failed'
         AND NOT EXISTS (
           SELECT 1 FROM app.sales_email_suppression suppression
           WHERE lower(suppression.email) = lower(message.to_recipients->0->>'email')
         )
       RETURNING message.email_id`,
      [id],
    );
    if (retried.rowCount) return "queued";
    const blocked = await this.pool.query(
      `SELECT 1 FROM app.sales_email_message message
       JOIN app.sales_email_suppression suppression
         ON lower(suppression.email) = lower(message.to_recipients->0->>'email')
       WHERE message.email_id = $1::uuid AND message.source = 'platform'
         AND message.send_status = 'failed'`,
      [id],
    );
    return blocked.rowCount ? "suppressed" : "not_failed";
  }

  async findSalesEmailSendRequest(
    id: string,
  ): Promise<SalesEmailSendRequestResult | null> {
    const result = await this.pool.query(
      `SELECT payload_hash, queued_count, suppressed_count
       FROM app.sales_email_send_request WHERE request_id = $1::uuid`,
      [id],
    );
    const row = result.rows[0];
    return row
      ? {
          payloadHash: String(row.payload_hash),
          queued: Number(row.queued_count),
          suppressed: Number(row.suppressed_count),
        }
      : null;
  }

  async queueSalesEmailComposition(input: {
    requestId: string;
    payloadHash: string;
    createdBy: string;
    initialSuppressed: number;
    sends: NewSalesEmailSend[];
  }): Promise<SalesEmailSendRequestResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtext('sales_email_send_request'), hashtext($1))`,
        [input.requestId],
      );
      const existing = await client.query(
        `SELECT payload_hash, queued_count, suppressed_count
         FROM app.sales_email_send_request WHERE request_id = $1::uuid`,
        [input.requestId],
      );
      if (existing.rows[0]) {
        await client.query("COMMIT");
        const row = existing.rows[0];
        return {
          payloadHash: String(row.payload_hash),
          queued: Number(row.queued_count),
          suppressed: Number(row.suppressed_count),
        };
      }
      await client.query(
        `INSERT INTO app.sales_email_send_request (request_id, created_by, payload_hash)
         VALUES ($1::uuid, $2::uuid, $3)`,
        [input.requestId, input.createdBy, input.payloadHash],
      );
      let queued = 0;
      let suppressed = input.initialSuppressed;
      for (const send of input.sends) {
        const blocked = await client.query(
          `SELECT 1 FROM app.sales_email_suppression WHERE lower(email) = lower($1)`,
          [send.recipientEmail],
        );
        if (blocked.rowCount) {
          suppressed += 1;
          continue;
        }
        await client.query(
          `INSERT INTO app.sales_email_message
             (email_id, direction, source, send_status, from_email, to_recipients,
              subject, body_text, created_by, campaign_ids, in_reply_to,
              references_ids, send_request_id)
           VALUES ($1::uuid, 'outgoing', 'platform', 'queued', $2, $3::jsonb,
                   $4, $5, $6::uuid, $7::uuid[], $8, $9::text[], $10::uuid)`,
          [
            send.id,
            send.fromEmail,
            JSON.stringify([{ name: null, email: send.recipientEmail }]),
            send.subject,
            send.body,
            send.createdBy,
            send.campaignIds,
            send.inReplyTo ?? null,
            send.references ?? [],
            input.requestId,
          ],
        );
        queued += 1;
      }
      await client.query(
        `UPDATE app.sales_email_send_request
         SET queued_count = $2, suppressed_count = $3 WHERE request_id = $1::uuid`,
        [input.requestId, queued, suppressed],
      );
      await client.query("COMMIT");
      return { payloadHash: input.payloadHash, queued, suppressed };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async claimSalesEmailMessages(
    limit: number,
  ): Promise<ClaimedSalesEmailSend[]> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(684321, 1)");
      await client.query(
        `WITH stale_attempts AS (
           UPDATE app.sales_email_send_attempt
           SET status = 'unknown', finished_at = clock_timestamp(),
               error = 'Worker stopped before recording the provider result'
           WHERE status = 'sending'
             AND started_at < clock_timestamp() - interval '10 minutes'
           RETURNING email_id
         )
         UPDATE app.sales_email_message message
         SET send_status = 'unknown',
             error = 'Worker stopped before recording the provider result'
         FROM stale_attempts
         WHERE message.email_id = stale_attempts.email_id
           AND message.send_status = 'sending'`,
      );
      await client.query(
        `UPDATE app.sales_email_message email
       SET send_status = 'failed', error = 'Recipient is suppressed'
       WHERE email.send_status = 'queued'
         AND EXISTS (
           SELECT 1 FROM app.sales_email_suppression suppression
           WHERE lower(suppression.email) = lower(email.to_recipients->0->>'email')
         )`,
      );
      const result = await client.query(
        `WITH limits AS (
           SELECT (settings->'salesEmailLimits'->>'dailyCap')::int AS daily_cap,
                  (settings->'salesEmailLimits'->>'gapSeconds')::int AS gap_seconds,
                  (settings->'salesEmailLimits'->>'campaignDailyCap')::int AS campaign_daily_cap
           FROM app.business_settings_revision
           -- A later save that leaves the limit fields blank must not pause
           -- sending: use the latest revision that sets them.
           WHERE settings->'salesEmailLimits' IS NOT NULL
           ORDER BY revision_number DESC LIMIT 1
         ), selected AS (
         SELECT candidate.email_id FROM app.sales_email_message candidate
         WHERE candidate.send_status = 'queued'
           AND EXISTS (SELECT 1 FROM limits WHERE daily_cap BETWEEN 1 AND 500
             AND gap_seconds BETWEEN 1 AND 3600
             AND campaign_daily_cap BETWEEN 1 AND 500)
           AND (
             SELECT count(*) FROM app.sales_email_send_attempt attempt
             JOIN app.sales_email_message sent ON sent.email_id = attempt.email_id
             WHERE sent.source = 'platform'
               AND attempt.started_at >= date_trunc('day', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
           ) < (SELECT daily_cap FROM limits)
           AND NOT EXISTS (
             SELECT 1 FROM app.sales_email_send_attempt attempt
             JOIN app.sales_email_message sent ON sent.email_id = attempt.email_id
             WHERE sent.source = 'platform'
               AND attempt.started_at > clock_timestamp() -
                 make_interval(secs => (SELECT gap_seconds FROM limits))
           )
           AND NOT EXISTS (
             SELECT 1 FROM unnest(candidate.campaign_ids) AS campaign_id(id)
             WHERE (
               SELECT count(*) FROM app.sales_email_send_attempt attempt
               JOIN app.sales_email_message sent ON sent.email_id = attempt.email_id
               WHERE sent.source = 'platform'
                 AND attempt.started_at >= date_trunc('day', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
                 AND campaign_id.id = ANY(sent.campaign_ids)
             ) >= (SELECT campaign_daily_cap FROM limits)
           )
         ORDER BY candidate.created_at
         FOR UPDATE SKIP LOCKED
         LIMIT LEAST($1, 1)
       )
       UPDATE app.sales_email_message email
       SET send_status = 'sending', send_started_at = clock_timestamp()
       FROM selected
       WHERE email.email_id = selected.email_id
       RETURNING email.email_id, email.to_recipients, email.subject, email.body_text,
                 email.in_reply_to, email.references_ids`,
        [limit],
      );
      await client.query(
        `INSERT INTO app.sales_email_send_attempt (email_id, started_at, status)
         SELECT email_id, send_started_at, 'sending'
         FROM app.sales_email_message WHERE email_id = ANY($1::uuid[])`,
        [result.rows.map((row) => String(row.email_id))],
      );
      await client.query("COMMIT");
      return result.rows.map((row) => ({
        id: String(row.email_id),
        recipientEmail: String(
          (row.to_recipients as Array<{ email: string }>)[0]?.email,
        ),
        subject: String(row.subject),
        body: String(row.body_text),
        inReplyTo: row.in_reply_to === null ? null : String(row.in_reply_to),
        references: row.references_ids as string[],
      }));
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async setSalesEmailSendingBody(id: string, body: string): Promise<void> {
    await this.pool.query(
      `UPDATE app.sales_email_message SET body_text = $2
       WHERE email_id = $1::uuid AND send_status = 'sending'`,
      [id, body],
    );
  }

  async finishSalesEmailMessage(input: {
    id: string;
    status: "accepted" | "failed" | "unknown" | "stubbed";
    messageId?: string | null;
    error?: string | null;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const finished = await client.query(
        `UPDATE app.sales_email_message
       SET send_status = $2,
           -- A copy filed in Sent may already hold this Message-ID (unique);
           -- keep the status either way rather than failing the whole finish.
           message_id = COALESCE(
             CASE WHEN $3::text IS NOT NULL AND NOT EXISTS (
                    SELECT 1 FROM app.sales_email_message other
                    WHERE other.message_id = $3::text AND other.email_id <> $1::uuid)
                  THEN $3::text END,
             message_id),
           accepted_at = CASE WHEN $2 = 'accepted' THEN clock_timestamp() END,
           error = $4
       WHERE email_id = $1::uuid AND send_status = 'sending'
       RETURNING draft_id, campaign_ids, to_recipients, subject, created_by`,
        [input.id, input.status, input.messageId ?? null, input.error ?? null],
      );
      const message = finished.rows[0];
      if (message) {
        await client.query(
          `UPDATE app.sales_email_send_attempt
           SET status = $2, finished_at = clock_timestamp(), error = $3,
               provider_message_id = $4
           WHERE email_id = $1::uuid AND status = 'sending'`,
          [
            input.id,
            input.status,
            input.error ?? null,
            input.messageId ?? null,
          ],
        );
      }
      if (message && input.status === "accepted") {
        const recipient = (message.to_recipients as Array<{ email: string }>)[0]
          ?.email;
        const leads = await client.query(
          `SELECT DISTINCT prospect.promoted_lead_id AS lead_id
           FROM app.prospect prospect
           WHERE prospect.promoted_lead_id IS NOT NULL
             AND (
               ($1::uuid IS NOT NULL
                AND prospect.prospect_id = (SELECT draft.prospect_id FROM app.outreach_draft draft
                                            WHERE draft.draft_id = $1::uuid))
               OR ($1::uuid IS NULL AND prospect.campaign_id = ANY($2::uuid[])
                   AND EXISTS (SELECT 1 FROM unnest(prospect.emails) address
                               WHERE lower(address) = lower($3)))
             )
           LIMIT 2`,
          [message.draft_id, message.campaign_ids, recipient],
        );
        if (leads.rows.length === 1) {
          const leadId = String(leads.rows[0].lead_id);
          await client.query(
            `UPDATE app.lead
             SET stage = 'contacted', stage_changed_at = clock_timestamp(),
                 updated_at = clock_timestamp()
             WHERE lead_id = $1::uuid AND stage = 'new'`,
            [leadId],
          );
          await client.query(
            `INSERT INTO app.lead_activity (lead_id, kind, note, created_by)
             VALUES ($1::uuid, 'email', $2, $3::uuid)`,
            [
              leadId,
              `Sales email accepted by SMTP: ${String(message.subject)}`,
              message.created_by,
            ],
          );
        }
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private toIsoString(value: unknown): string {
    const date = value instanceof Date ? value : new Date(String(value));
    return date.toISOString();
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
