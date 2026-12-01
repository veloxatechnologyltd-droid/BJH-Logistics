import type {
  NewOutreachDraft,
  OutreachDraftFilter,
  OutreachDraftListStatus,
  OutreachDraftRecord,
  PoolFilter,
  PoolProspect,
  ClaimedSalesEmailSend,
  NewSalesEmailSend,
  SalesEmailSendRequestResult,
  ProspectDraftingInfo,
  SalesEmailFilter,
  SalesEmailMessage,
  SalesOverview,
  SyncedSalesEmail,
  SalesEmailAttachment,
} from "../sales/sales";
import type { KnownBusinessRow } from "../leads/duplicate-check";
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
import type {
  JobReportQuery,
  PerformanceDepartment,
  PerformanceJobStatus,
  TeamKey,
  TeamTagKind,
  BankAccount,
  InvoiceShipment,
  BusinessSettings,
  ChargeKind,
  DocumentType,
  HeldStaffRoleKey,
  QuoteDecision,
  QuoteBasis,
  QuoteVersionInput,
  RequestKind,
  TaskKind,
  ChecklistStatus,
  JobStatus,
  PartyRole,
  ReferenceKind,
  CustomerContactUpdate,
  CustomerCompanyUpdate,
  LeadSource,
  LeadStage,
  RequestDetails,
  VehicleInput,
} from "@bjh/contracts";

export interface DatabaseHealth {
  status: "ok" | "error";
  provider: "postgresql";
  schemaVersion?: string;
}

/** An attachment kept from an email that became a request. */
export interface RequestAttachmentRecord {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

/** What is known about the email a request came from; null on requests made any other way. */
export interface RequestIntakeRecord {
  subject: string;
  fromName: string | null;
  fromEmail: string;
  receivedAt: string;
  /** `pending`: waiting to be read; `failed`: could not be read, so the details are for a person to fill in. */
  extractionStatus: "pending" | "done" | "failed";
  extractionError: string | null;
  /** When a person checked the details, and who. Null until then. */
  reviewedAt: string | null;
  reviewedBy: string | null;
  attachments: RequestAttachmentRecord[];
  /** Attachments that were not kept, and why. */
  skippedAttachments: Array<{ filename: string; reason: string }>;
  /** A request for a quote, a question, or something else, as AI read it. */
  kind: RequestKind | null;
  /** What the assistant did with the email, in order. */
  assistantNotes: string[];
  /** The reply the assistant drafted, as a person last saved it; null until one is drafted. */
  reply: RequestReplyRecord | null;
  /** The assistant could not answer by itself, and why; a person must read and send the reply. */
  escalation: { at: string; reason: string } | null;
}

export interface RequestReplyRecord {
  subject: string;
  body: string;
  /** The model that drafted it; null when a person wrote it. */
  model: string | null;
  draftedAt: string | null;
  sentAt: string | null;
  sentBy: string | null;
  /** The assistant sent it by itself (ASSISTANT_AUTO_REPLY), so no person did. */
  sentByAssistant: boolean;
  /** Titles of the knowledge entries the drafted reply drew on. */
  sources: string[];
}

/** How a request reached BJH. The website's quote form takes the same intake as an email. */
export type QuoteRequestSource = "portal" | "staff" | "email" | "website";

/** Which inbox a request belongs to: quote requests, or questions (inquiries). The mailbox the email reached decides; a person may move it. */
export type RequestMailbox = "quotes" | "inquiries";

/** One topic the assistant may answer inquiries from, written by BJH. */
export interface KnowledgeEntryRecord {
  id: string;
  title: string;
  answer: string;
  updatedAt: string;
  /** Null on an entry drafted for BJH that nobody has changed yet. */
  updatedBy: string | null;
  /** Drafted for BJH from its published material and not yet checked by the super admin. */
  needsReview: boolean;
}

export interface QuoteRequestRecord {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  message: string;
  createdAt: string;
  /** Null on requests made before this was recorded (and for a customer, who is not told). */
  source: QuoteRequestSource | null;
  mailbox: RequestMailbox;
  customerCompanyId: string | null;
  customerCompanyName: string | null;
  /** The quote prepared for this request (the newest one), if any. */
  quoteId: string | null;
  quoteNumber: string | null;
  quoteStatus: "draft" | "issued" | null;
  /** Service, route, cargo and so on; every detail may be unknown. */
  details: RequestDetails;
  intake: RequestIntakeRecord | null;
}

/** An email waiting to be read for its request details. */
export interface EmailToRead {
  requestId: string;
  fromName: string | null;
  fromEmail: string;
  subject: string;
  bodyText: string;
}

export type WorkspaceBadgeCounts = {
  /** Emailed quote requests nobody has checked yet. */
  newQuoteRequests: number;
  /** Inquiries the assistant could not answer and nobody has replied to. */
  inquiriesForAPerson: number;
  /** Quotes whose latest version is still a draft. */
  draftQuotes: number;
  /** Client messages from the past 7 days with a failed email or SMS. */
  failedMessages: number;
  /** Client chat messages customer service has not read. */
  chatUnread: number;
};

export type ServiceLine =
  | "sea_import"
  | "sea_export"
  | "air_import"
  | "air_export"
  | "warehousing"
  | "road_transport";

export interface JobStatusChangeRecord {
  id: string;
  jobId: string;
  fromStatus: JobStatus;
  toStatus: JobStatus;
  reason: string | null;
  changedBy: string;
  changedAt: string;
}

export interface JobPartyRecord {
  id: string;
  jobId: string;
  role: PartyRole;
  name: string;
  details: string | null;
  createdBy: string;
  createdAt: string;
}

export interface ShipmentReferenceRecord {
  id: string;
  jobId: string;
  kind: ReferenceKind;
  value: string;
  sealNumber: string | null;
  parentReferenceId: string | null;
  createdBy: string;
  createdAt: string;
}

export interface DocumentVersionRecord {
  id: string;
  versionNumber: number;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface DocumentRecord {
  id: string;
  jobId: string;
  documentType: DocumentType;
  createdBy: string;
  createdAt: string;
  versions: DocumentVersionRecord[];
}

/** One row of the document library: a job's document or a standalone one, with its newest version. */
export interface LibraryDocumentRecord {
  id: string;
  jobId: string | null;
  fileNumber: string | null;
  companyId: string | null;
  companyName: string | null;
  title: string | null;
  documentType: DocumentType;
  createdAt: string;
  versionCount: number;
  latest: DocumentVersionRecord;
}

/** Internal only: the storage key is never returned to API clients. */
export interface StoredDocumentVersion extends DocumentVersionRecord {
  objectKey: string;
  documentId: string;
}

export interface JobRecord {
  id: string;
  fileNumber: string;
  /** The random number the customer types on the public site (BJH-XXXX-XXXX). */
  trackingNumber: string;
  serviceLine: ServiceLine;
  customerCompanyId: string;
  customerCompanyName: string;
  quoteRequestId: string | null;
  /** The accepted quote this job was opened from, if any. */
  quoteId: string | null;
  status: JobStatus;
  openedBy: string;
  openedAt: string;
  closedAt: string | null;
  /** Free text kept by staff, for finding jobs; the documents stay authoritative. */
  vessel: string | null;
  portOfLoading: string | null;
  portOfDischarge: string | null;
  /** For the client job report; also free text kept by staff. */
  goodsDescription: string | null;
  remarks: string | null;
  /** YYYY-MM-DD: when the job is expected to finish. */
  expectedCompletionDate: string | null;
  /** The estimated departure (ETD) staff record by hand; the ETA has its own history. */
  etdAt: string | null;
}

export interface MilestoneEventRecord {
  id: string;
  jobId: string;
  milestoneKey: string;
  occurredAt: string;
  recordedAt: string;
  recordedBy: string;
  source: "manual" | "system";
  note: string | null;
  correctionOf: string | null;
}

export interface EtaEventRecord {
  id: string;
  jobId: string;
  etaAt: string;
  source: string;
  note: string | null;
  recordedAt: string;
  recordedBy: string;
  correctionOf: string | null;
}

/** The window a staff performance count covers, as ISO instants (`end` is exclusive). */
export interface StaffPerformanceBounds {
  start: string;
  end: string;
  /** The equal period just before: from `previousStart` up to `start`. */
  previousStart: string;
}

export interface StaffPerformanceCount {
  userId: string;
  metric: string;
  current: number;
  previous: number;
}

/** A money figure a person is credited with, per currency, in minor units. */
export interface StaffPerformanceMoney {
  userId: string;
  metric: string;
  currency: string;
  current: number;
  previous: number;
}

/**
 * One thing the system recorded a person doing: a quote sent, a milestone
 * updated, a payment recorded... `reference` is the quote, file or invoice
 * number; `party` the customer or lead company.
 */
export interface StaffActivityItem {
  at: string;
  kind:
    | "lead_added"
    | "customer_won"
    | "quote_sent"
    | "quote_accepted"
    | "quote_lost"
    | "job_taken"
    | "job_completed"
    | "milestone"
    | "task_done"
    | "invoice_sent"
    | "payment_recorded";
  reference: string | null;
  party: string | null;
  /** A milestone key or a task title. */
  detail: string | null;
  currency: string | null;
  amountMinor: number | null;
}

/** A result in a report: this period and the equal period before it. */
export interface ReportActivityMetric {
  key: string;
  label: string;
  kind: "count" | "money";
  current: number;
  previous: number;
  /** For money: per currency, in minor units. */
  money?: Array<{ currency: string; current: number; previous: number }>;
}

/** What the system recorded for the author in the period, as sent. */
export interface ReportActivity {
  metrics: ReportActivityMetric[];
  items: StaffActivityItem[];
}

/** A submitted daily or weekly performance report; the counts are a snapshot. */
export interface PerformanceReportRecord {
  id: string;
  authorUserId: string;
  teamKey: TeamKey;
  period: "daily" | "weekly";
  /** The day, or the Monday of the week (Ghana time, UTC). */
  periodStart: string;
  newCount: number;
  completedCount: number;
  overdueCount: number;
  blockers: string | null;
  notes: string | null;
  /** What the person worked on, in their words (null on older reports). */
  summary: string | null;
  /** Their plan for the next day or week (weekly: the next action). */
  plan: string | null;
  activity: ReportActivity | null;
  /** The client's department named on the report (null on older reports). */
  department: PerformanceDepartment | null;
  /** Daily: the job updates, as sent. */
  jobUpdates: PerformanceJobUpdate[] | null;
  /** Weekly: the person's tasks open when the week began and when sent. */
  openingActive: number | null;
  closingActive: number | null;
  /** Weekly: the person's own department figure. */
  kpiTarget: string | null;
  kpiActual: string | null;
  kpiAction: string | null;
  createdAt: string;
}

/** A person's workload for a report, counted from the tasks assigned to them. */
export interface ReportTaskCounts {
  openingActive: number;
  newCount: number;
  completedCount: number;
  closingActive: number;
  overdueCount: number;
}

/** One job update in a daily report, kept as it was sent. */
export interface PerformanceJobUpdate {
  jobId: string | null;
  /** The job's file number when the update was sent. */
  jobReference: string | null;
  /** Client or prospect, and the BL, AWB or container reference. */
  client: string | null;
  workDone: string;
  agreedDeadline: string | null;
  nextAction: string;
  nextActionUserId: string | null;
  /** The next action's person, by display name when the update was sent. */
  nextActionName: string | null;
  followUpDate: string | null;
  evidence: string | null;
  status: PerformanceJobStatus;
}

/** A job checklist item's latest state; items with no record are open. */
export interface JobChecklistItemRecord {
  jobId: string;
  itemKey: string;
  status: ChecklistStatus;
  updatedBy: string;
  updatedAt: string;
}

export interface JobTaskRecord {
  id: string;
  /** Null for a to-do that belongs to no job. */
  jobId: string | null;
  fileNumber: string | null;
  customerCompanyName: string | null;
  kind: TaskKind;
  title: string;
  details: string | null;
  /** The person the task is for; null on older tasks that name only a role. */
  assignedUserId: string | null;
  assignedRole: StaffRoleKey | null;
  dueDate: string | null;
  status: "open" | "done";
  createdAt: string;
  createdBy: string;
  completedAt: string | null;
  completedBy: string | null;
  completionNote: string | null;
}

export interface QuoteLineRecord {
  id: string;
  position: number;
  section: string | null;
  description: string;
  details: string | null;
  basis: QuoteBasis;
  basisNote: string | null;
  /** The unit price; the line total is this times `quantity`. */
  amountMinor: number | null;
  quantity: number;
  /** An optional label such as 40ft. */
  containerSize: string | null;
  /** One amount per size column of the version, or null for a single amount. */
  sizeAmountsMinor: number[] | null;
}

/** A quote version as saved: what staff entered plus the bank accounts copied from Settings. */
export type QuoteVersionContent = QuoteVersionInput & {
  bankAccounts: BankAccount[] | null;
};

export interface QuoteVersionRecord {
  id: string;
  versionNumber: number;
  status: "draft" | "issued";
  currency: string;
  title: string;
  subtitle: string | null;
  shipmentScope: string | null;
  intro: string | null;
  atCostNote: string | null;
  procedureSteps: string[];
  requiredDocuments: string[];
  documentsNote: string | null;
  timeline: string | null;
  terms: string[];
  sizeLabels: string[];
  /** Details printed on the quote; null on a version made before bank accounts existed, empty when none is printed. */
  bankAccounts: BankAccount[] | null;
  /** Null when the email assistant drafted this version. */
  createdBy: string | null;
  createdByAssistant: boolean;
  createdAt: string;
  updatedAt: string;
  issuedBy: string | null;
  issuedAt: string | null;
  lines: QuoteLineRecord[];
}

/** A quote as listed: the latest version the viewer may see. */
export interface QuoteSummaryRecord {
  id: string;
  quoteNumber: string | null;
  serviceLine: ServiceLine;
  customerCompanyId: string;
  customerCompanyName: string;
  quoteRequestId: string | null;
  /** Null when the email assistant drafted the quote. */
  createdBy: string | null;
  createdByAssistant: boolean;
  createdAt: string;
  latestVersionNumber: number;
  latestStatus: "draft" | "issued";
  title: string;
  currency: string;
}

export interface QuoteDecisionRecord {
  id: string;
  versionNumber: number;
  decision: QuoteDecision;
  clientSignatory: string;
  decidedAt: string;
  note: string | null;
  recordedAt: string;
  recordedBy: string;
}

export interface QuoteRecord extends Omit<
  QuoteSummaryRecord,
  "latestVersionNumber" | "latestStatus" | "title" | "currency"
> {
  versions: QuoteVersionRecord[];
  decisions: QuoteDecisionRecord[];
  /** The job opened when the quote was accepted, if any. */
  jobId: string | null;
}

export interface BusinessSettingsRevisionRecord {
  revisionNumber: number;
  settings: BusinessSettings;
  changedBy: string;
  changedAt: string;
}

export interface ChargeActualRecord {
  id: string;
  amountMinor: number;
  currency: string;
  exchangeRate: string | null;
  /** Null when the recorded currency differs and no conversion was supplied. */
  convertedMinor: number | null;
  rateNote: string | null;
  supplierDocumentId: string | null;
  note: string | null;
  correctionOf: string | null;
  recordedBy: string;
  recordedAt: string;
}

export interface JobChargeRecord {
  id: string;
  jobId: string;
  kind: ChargeKind;
  description: string;
  currency: string;
  quantity: number;
  unitQuotedMinor: number | null;
  quoteLineId: string | null;
  quoteContainerSize: string | null;
  createdBy: string;
  createdAt: string;
  /** Oldest first; the last entry is the current actual amount. */
  actuals: ChargeActualRecord[];
}

export interface DriverRecord {
  id: string;
  name: string;
  phone: string;
  createdAt: string;
  deactivatedAt: string | null;
}

export interface VehicleRecord {
  id: string;
  registration: string;
  description: string | null;
  insuranceStartOn: string | null;
  insuranceEndOn: string | null;
  dvlaExpiresOn: string | null;
  serviceEveryMonths: number | null;
  lastServicedOn: string | null;
  /** The last service plus the interval; null without both. */
  nextServiceOn: string | null;
  createdAt: string;
  deactivatedAt: string | null;
}

/** A numbered waybill; driver, vehicle and cargo are frozen at dispatch. */
/** A reply sent to an emailed request's sender, as it went through the outbox. */
export interface SentReplyRecord {
  id: string;
  subject: string;
  body: string;
  /** Null: the assistant sent it by itself. */
  sentBy: string | null;
  sentByName: string | null;
  createdAt: string;
  status: "pending" | "sent" | "failed" | "skipped" | null;
}

export interface DeliveryRecord {
  id: string;
  jobId: string;
  waybillNumber: string;
  /** Null for an outside (hired) driver or vehicle. */
  driverId: string | null;
  vehicleId: string | null;
  driverName: string;
  driverPhone: string;
  vehicleRegistration: string;
  cargoDescription: string;
  packages: number | null;
  grossWeightKg: number | null;
  pickupLocation: string | null;
  deliveryAddress: string;
  dispatchedAt: string;
  dispatchedBy: string;
  status: "dispatched" | "delivered";
  receiverName: string | null;
  receiverPhone: string | null;
  deliveredAt: string | null;
  damageNotes: string | null;
  podDocumentId: string | null;
  podRecordedBy: string | null;
  podRecordedAt: string | null;
}

export interface InvoiceLineRecord {
  description: string;
  amountMinor: number;
  /** Set together, when the amount is a quantity times a unit price; absent on older lines. */
  quantity?: number | null;
  unitAmountMinor?: number | null;
  taxable: boolean;
}

export interface InvoiceTaxLineRecord {
  name: string;
  rateBasisPoints: number;
  amountMinor: number;
}

/** Subtotal, tax lines and total, computed by the service and stored with the invoice. */
export interface InvoiceTotals {
  subtotalMinor: number;
  taxLines: InvoiceTaxLineRecord[];
  taxTotalMinor: number;
  totalMinor: number;
}

export interface InvoiceRecord extends InvoiceTotals {
  id: string;
  /** Null for an invoice made without a job. */
  jobId: string | null;
  /** The client billed: the job's client when there is a job. */
  customerCompanyId: string;
  /**
   * Given when the invoice is created, so a printed draft already carries it.
   * Null only for a draft made before that rule.
   */
  invoiceNumber: string | null;
  status: "draft" | "issued" | "void";
  currency: string;
  lines: InvoiceLineRecord[];
  /** YYYY-MM-DD */
  dueDate: string | null;
  notes: string | null;
  /** Details printed on the invoice; null when none was chosen or configured. */
  bankAccounts: BankAccount[] | null;
  /** The "Shipment details" printed on the invoice; null when none. */
  shipment: InvoiceShipment | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  issuedBy: string | null;
  issuedAt: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  /** How many times the issued invoice was edited; 0 when never. */
  revision: number;
  revisedAt: string | null;
  revisedBy: string | null;
}

/** One message in a client company's conversation with customer service. */
export interface ChatMessageRecord {
  id: string;
  companyId: string;
  direction: "from_client" | "to_client";
  channel: "portal" | "email";
  body: string;
  authorUserId: string | null;
  authorName: string | null;
  emailFrom: string | null;
  jobId: string | null;
  createdAt: string;
  /** When the other side first opened it. */
  readAt: string | null;
}

/** A client conversation as listed for customer service. */
export interface ChatThreadRecord {
  companyId: string;
  companyName: string;
  customerNumber: string | null;
  lastMessageAt: string;
  lastBody: string;
  lastDirection: ChatMessageRecord["direction"];
  /** Client messages customer service has not opened yet. */
  unread: number;
}

/** Internal team chat (Evans, 2026-11-02). */
export interface TeamTag {
  kind: TeamTagKind;
  id: string;
}

export interface TeamConversationRecord {
  id: string;
  kind: "direct" | "group" | "team";
  title: string | null;
  teamKey: TeamKey | null;
  createdBy: string | null;
  createdAt: string;
  /** Current members of a direct conversation or group; empty for a team channel. */
  memberIds: string[];
}

export interface TeamConversationSummary extends TeamConversationRecord {
  lastMessage: {
    body: string;
    authorUserId: string | null;
    createdAt: string;
  } | null;
  /** Messages from others since the person last opened it. */
  unread: number;
}

export interface TeamMessageRecord {
  id: string;
  conversationId: string;
  /** Null for a message the system posted. */
  authorUserId: string | null;
  body: string;
  tags: TeamTag[];
  createdAt: string;
}

/** Jobs, invoices and documents a caller may see, for showing or choosing tags. */
export interface TeamTagTargets {
  jobs: Array<{ id: string; fileNumber: string }>;
  /** Issued or voided invoices only; never amounts. */
  invoices: Array<{
    id: string;
    jobId: string;
    invoiceNumber: string;
    status: "issued" | "void";
  }>;
  documents: Array<{ id: string; jobId: string | null; label: string }>;
}

/** One line on the helper's screen. */
export interface AssistantLine {
  kind: "you" | "helper" | "done";
  text: string;
  /** A confirmed action: the tool call it came from, so it cannot run twice. */
  proposalId?: string;
}

/** One reply on a support ticket; the request's own description is the first message. */
export interface SupportMessageRecord {
  id: string;
  /** The super admin answering ("support"), or the person who sent the request. */
  authorRole: "support" | "reporter";
  authorName: string | null;
  body: string;
  createdAt: string;
}

/** A problem, feature wish or question sent from inside the app. */
export interface SupportRequestRecord {
  id: string;
  reporterUserId: string;
  reporterEmail: string | null;
  /** The reporter's name as others see it; email stays for the developer's reply. */
  reporterName: string | null;
  reporterKind: "staff" | "customer";
  companyId: string | null;
  companyName: string | null;
  kind: "problem" | "feature" | "question";
  description: string;
  pagePath: string | null;
  userAgent: string | null;
  lastError: string | null;
  status: "new" | "in_progress" | "done";
  /** The replies, oldest first. */
  messages: SupportMessageRecord[];
  createdAt: string;
  updatedAt: string;
}

/** A staff member's conversation with the helper, private to them. */
export interface AssistantConversationRecord {
  id: string;
  title: string;
  /** The conversation as the model sees it, tool calls and results included. */
  messages: unknown[];
  lines: AssistantLine[];
  updatedAt: string;
}

/** A notice for one staff member: an overdue request or inquiry, or their own reminder. */
export interface StaffNotificationRecord {
  id: string;
  userId: string;
  kind:
    | "request_overdue"
    | "inquiry_overdue"
    | "reminder"
    | "vehicle_due"
    | "eta_due";
  quoteRequestId: string | null;
  vehicleId: string | null;
  /** Set on an "ETA reached" notice: the job to check. */
  jobId: string | null;
  title: string;
  note: string | null;
  /** When it shows (and, for a reminder, pops up). */
  dueAt: string;
  createdAt: string;
  createdBy: string | null;
  dismissedAt: string | null;
}

/** The client's acceptance of an issued invoice, recorded once. */
export interface InvoiceAcceptanceRecord {
  invoiceId: string;
  acceptedAt: string;
  acceptedBy: string;
  signatoryName: string;
  /** `staff`: customer service recorded it; `portal`: the client accepted it. */
  via: "staff" | "portal";
}

/** A person working a job: its lead rep or an assistant. Removed rows are kept. */
export interface JobAssignmentRecord {
  id: string;
  jobId: string;
  userId: string;
  kind: "lead" | "assistant";
  assignedBy: string;
  assignedAt: string;
  /** Set when the super admin assigned before the client accepted an invoice. */
  overrideReason: string | null;
  removedBy: string | null;
  removedAt: string | null;
}

export interface InvoicePaymentRecord {
  id: string;
  invoiceId: string;
  /** Null for payments recorded before receipts existed, and for payments made from credit. */
  receiptNumber: string | null;
  /** Set when the payment was made from credit on the customer's account. */
  creditId: string | null;
  /** Set when one payment settled several invoices; they share one receipt. */
  batchId: string | null;
  amountMinor: number;
  /** YYYY-MM-DD */
  receivedOn: string;
  method: "cash" | "bank_transfer" | "cheque" | "mobile_money" | "other";
  reference: string | null;
  evidenceDocumentId: string | null;
  note: string | null;
  recordedBy: string;
  recordedAt: string;
  reversal: { reason: string; reversedBy: string; reversedAt: string } | null;
}

/** One payment of a batch, with the invoice it settled and what that invoice still owes. */
export interface PaymentBatchLine {
  payment: InvoicePaymentRecord;
  invoiceNumber: string;
  /** Null for an invoice made without a job. */
  jobId: string | null;
  /** What the invoice still owes after this payment. */
  balanceMinor: number;
}

/** One invoice settled by a multi-invoice payment, as its shared receipt lists it. */
export interface BatchReceiptLine {
  payment: InvoicePaymentRecord;
  invoiceNumber: string;
  jobId: string | null;
  fileNumber: string | null;
  customerCompanyId: string;
  customerCompanyName: string;
  currency: string;
  invoiceTotalMinor: number;
  /** What the invoice owes now, after every standing payment. */
  invoiceOutstandingMinor: number;
}

/** Money a customer paid that is not set against an invoice: credit on their account. */
export interface CustomerCreditRecord {
  id: string;
  companyId: string;
  companyName: string;
  currency: string;
  amountMinor: number;
  /** Already set against invoices (payments from this credit not reversed). */
  appliedMinor: number;
  /** What is left to apply; zero once reversed. */
  availableMinor: number;
  /** YYYY-MM-DD */
  receivedOn: string;
  method: InvoicePaymentRecord["method"];
  reference: string | null;
  note: string | null;
  receiptNumber: string;
  recordedBy: string;
  recordedAt: string;
  reversal: { reason: string; reversedBy: string; reversedAt: string } | null;
}

export type PaymentBatchResult =
  | {
      recorded: PaymentBatchLine[];
      /** What was left over, kept as credit on the account; null when none. */
      credit: CustomerCreditRecord | null;
      companyId: string;
      currency: string;
    }
  | {
      failed:
        | "not_found"
        | "not_issued"
        | "mixed_customers"
        | "mixed_currencies"
        | "exceeds_balance"
        /** The chosen customer or currency is not the invoices'. */
        | "company_mismatch"
        | "currency_mismatch"
        /** Applying credit: more than is left on it, or it is reversed. */
        | "exceeds_credit";
      /** The invoice the failure is about, when there is one. */
      invoiceNumber: string | null;
    };

export interface JobCorrespondenceRecord {
  id: string;
  jobId: string;
  channel: "email" | "whatsapp" | "sms" | "phone" | "letter" | "other";
  direction: "received" | "sent";
  occurredAt: string;
  counterparty: string | null;
  subject: string | null;
  body: string;
  documentId: string | null;
  recordedBy: string;
  recordedAt: string;
}

export interface BusinessExpenseRecord {
  id: string;
  spentOn: string;
  category: string;
  description: string | null;
  payee: string | null;
  amountMinor: number;
  currency: string;
  paymentMethod: string;
  reference: string | null;
  note: string | null;
  recordedBy: string;
  recordedByName: string | null;
  recordedAt: string;
  voidedAt: string | null;
  voidReason: string | null;
}

/** Filters for business expenses; categories are already narrowed by the service. */
export interface BusinessExpenseFilter {
  from: string | null;
  to: string | null;
  categories: string[];
  paymentMethod: string | null;
  currency: string | null;
  search: string | null;
  includeVoided: boolean;
}

export interface WarehouseLocationRecord {
  id: string;
  name: string;
  createdAt: string;
  deactivatedAt: string | null;
}

export interface StockMovementRecord {
  id: string;
  jobId: string;
  locationId: string;
  locationName: string;
  kind: "receipt" | "release";
  item: string;
  unit: string;
  quantity: number;
  conditionNotes: string | null;
  reference: string | null;
  occurredAt: string;
  recordedBy: string;
  recordedAt: string;
}

export interface ReportInvoiceRecord {
  /** Null for an invoice made without a job. */
  jobId: string | null;
  fileNumber: string | null;
  customerCompanyName: string;
  invoice: InvoiceRecord;
}

export interface ReportPaymentRecord {
  jobId: string | null;
  fileNumber: string | null;
  customerCompanyId: string;
  customerCompanyName: string;
  currency: string;
  invoiceNumber: string;
  payment: InvoicePaymentRecord;
}

export interface ReportStockMovementRecord {
  jobId: string;
  fileNumber: string;
  customerCompanyName: string;
  movement: StockMovementRecord;
}

export interface ReportDeliveryRecord {
  fileNumber: string;
  customerCompanyName: string;
  delivery: DeliveryRecord;
}

export interface StockBalanceRecord {
  jobId: string;
  fileNumber: string;
  customerCompanyId: string;
  customerCompanyName: string;
  locationId: string;
  locationName: string;
  item: string;
  unit: string;
  balance: number;
}

export interface NotificationDeliveryRecord {
  id: string;
  notificationId: string;
  channel: "email" | "sms";
  contactId: string | null;
  contactName: string | null;
  recipient: string | null;
  status: "pending" | "sent" | "failed" | "skipped";
  attempts: number;
  lastError: string | null;
  provider: string | null;
  providerMessageId: string | null;
  nextAttemptAt: string;
  sentAt: string | null;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  companyId: string;
  jobId: string | null;
  event: string;
  subject: string;
  body: string;
  smsText: string;
  linkUrl: string | null;
  createdBy: string | null;
  createdAt: string;
  deliveries: NotificationDeliveryRecord[];
}

/** A delivery the dispatcher has claimed and must now send. */
export interface DueDelivery {
  id: string;
  companyId: string;
  event: string;
  dedupeKey: string;
  channel: "email" | "sms";
  recipient: string;
  /** Attempts including this one. */
  attempts: number;
  subject: string;
  body: string;
  smsText: string;
  linkUrl: string | null;
  /** The job report to attach, when the email carries one. */
  jobReportQuery: JobReportQuery | null;
}

export interface NotificationLogRow extends NotificationDeliveryRecord {
  event: string;
  subject: string;
  companyName: string;
  fileNumber: string | null;
}

/** A client message as shown in the Messages feed, across every company and job. */
export interface NotificationFeedRow extends NotificationRecord {
  companyName: string;
  fileNumber: string | null;
}

export interface EtaReminderCandidate {
  jobId: string;
  fileNumber: string;
  companyId: string;
  etaId: string;
  etaAt: string;
}

/** A shipment reference, a party (by role) or the ETA. */
export type ExtractionFieldKey = ReferenceKind | PartyRole | "eta";

export interface ExtractionFieldRecord {
  key: ExtractionFieldKey;
  label: string;
  /** The reference or party name; for the ETA, an ISO date and time. */
  value: string;
  sealNumber: string | null;
  /** A party's address and contact lines; absent on older drafts. */
  details?: string | null;
  evidence: string;
}

export interface ExtractionApplyResult {
  index: number;
  key: ExtractionFieldKey;
  value: string;
  /** "added", or why nothing was added. */
  result: string;
}

export interface DocumentExtractionRecord {
  id: string;
  jobId: string;
  documentId: string;
  versionNumber: number;
  filename: string | null;
  /** False for a scanned PDF with no text to read. */
  textFound: boolean;
  /** The AI model that read the document; null when its text layer was read here. */
  readBy: string | null;
  fields: ExtractionFieldRecord[];
  status: "draft" | "approved" | "rejected";
  applied: ExtractionApplyResult[] | null;
  createdBy: string;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface TransportDocumentRecord {
  id: string;
  jobId: string;
  kind:
    | "house_bl"
    | "house_awb"
    | "air_manifest"
    | "sea_manifest"
    | "delivery_order"
    | "proof_of_delivery";
  documentNumber: string | null;
  status: "draft" | "issued" | "void";
  fields: Record<string, string>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  issuedBy: string | null;
  issuedAt: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  voidReason: string | null;
}

/**
 * One bill from any job: a house B/L, house air waybill or air manifest
 * (prepared on the job) or a road waybill (numbered at dispatch).
 */
export interface ShippingDocumentRecord {
  kind: TransportDocumentRecord["kind"] | "waybill";
  id: string;
  jobId: string;
  fileNumber: string;
  serviceLine: ServiceLine;
  customerCompanyName: string;
  /** Null for a house document still without its number. */
  number: string | null;
  status: TransportDocumentRecord["status"] | DeliveryRecord["status"];
  /** When it was issued or dispatched; a draft's creation time. */
  date: string;
}

/** One job's money in one currency: issued invoices, standing payments, current actual costs. */
export interface CustomerInsightRecord {
  companyId: string;
  totalJobs: number;
  activeJobs: number;
  lastJobAt: string | null;
  lastContactAt: string | null;
  quotesSent: number;
  quotesAccepted: number;
  quotesAwaiting: number;
  /** One row per currency; amounts are never summed across currencies. */
  money: Array<{
    currency: string;
    invoicedMinor: number;
    receivedMinor: number;
    /** Average days from issue to the last payment, over fully paid invoices. */
    averageDaysToPay: number | null;
  }>;
}

export interface LeadRecord {
  id: string;
  companyName: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  source: LeadSource;
  stage: LeadStage;
  ownerId: string | null;
  ownerName: string | null;
  /** YYYY-MM-DD */
  nextFollowUp: string | null;
  notes: string | null;
  lostReason: string | null;
  quoteRequestId: string | null;
  customerCompanyId: string | null;
  customerCompanyName: string | null;
  /** The campaign that found it; null for a lead made by hand, or when the campaign was deleted. */
  campaignId: string | null;
  campaignName: string | null;
  createdAt: string;
  updatedAt: string;
  stageChangedAt: string;
}

export interface LeadActivityRecord {
  id: string;
  leadId: string;
  kind: "call" | "visit" | "email" | "meeting" | "note";
  note: string;
  occurredAt: string;
  createdBy: string;
  createdByName: string | null;
}

/** Sales figures for a period: leads logged and clients converted (first accepted quote). */
export interface SalesPeriodRecord {
  newLeads: number;
  converted: number;
  convertedCompanies: string[];
}

/** Sales and customer-service figures for a report period (no money). */
export interface SalesServiceReportRecord {
  newLeads: number;
  leadsBySource: Record<string, number>;
  /**
   * New leads from a campaign, per campaign, with how many of them are won now. Leads
   * whose campaign was deleted are one row, named "A campaign that was deleted".
   */
  leadsByCampaign: Array<{ campaign: string; newLeads: number; won: number }>;
  /** Every lead today, by stage: the pipeline. */
  pipeline: Record<string, number>;
  requestsBySource: Record<string, number>;
  inquiries: number;
  inquiriesAnswered: number;
  quotesIssued: number;
  quotesAccepted: number;
  quotesRejected: number;
  /** Median hours from a request arriving to its first issued quote; null with none. */
  medianHoursToQuote: number | null;
  /** Quote requests from the period that still have no issued quote. */
  waitingForQuote: number;
}

export interface JobFinanceRecord {
  jobId: string;
  fileNumber: string;
  customerCompanyName: string;
  currency: string;
  invoicedMinor: number;
  receivedMinor: number;
  costMinor: number;
}

export interface OutstandingInvoiceRecord {
  invoiceId: string;
  invoiceNumber: string;
  jobId: string | null;
  fileNumber: string | null;
  customerCompanyId: string;
  customerCompanyName: string;
  currency: string;
  totalMinor: number;
  outstandingMinor: number;
  /** YYYY-MM-DD */
  dueDate: string | null;
  issuedAt: string;
}

/** One invoice of any status, with its customer and what has been paid, for Finance's invoice list. */
export interface InvoiceRegisterRecord {
  invoiceId: string;
  /** Null while it is a draft. */
  invoiceNumber: string | null;
  status: "draft" | "issued" | "void";
  /** Null for an invoice made without a job. */
  jobId: string | null;
  fileNumber: string | null;
  customerCompanyId: string;
  customerCompanyName: string;
  currency: string;
  totalMinor: number;
  paidMinor: number;
  /** YYYY-MM-DD */
  dueDate: string | null;
  createdAt: string;
  issuedAt: string | null;
}

/**
 * One line of a customer's account: an issued invoice (money owed) or a
 * payment still standing against one (money received). Reversed payments and
 * voided invoices are not entries.
 */
export interface StatementEntryRecord {
  kind: "invoice" | "payment";
  /** YYYY-MM-DD: the day the invoice was issued or the payment received. */
  date: string;
  recordedAt: string;
  currency: string;
  amountMinor: number;
  invoiceNumber: string;
  fileNumber: string;
  /** Containers, bills of lading and air waybills the job holds. */
  jobReferences: Array<{ kind: string; value: string }>;
  /** Payments only. */
  receiptNumber: string | null;
  method: InvoicePaymentRecord["method"] | null;
  reference: string | null;
  /** A payment kept as credit on the account, not for one invoice. */
  onAccount: boolean;
}

export interface ActivityEntry {
  actorUserId: string;
  actorEmail: string | null;
  method: string;
  route: string;
  entityId: string | null;
  statusCode: number;
  clientIp: string | null;
}

export interface ActivityRecord extends ActivityEntry {
  id: string;
  occurredAt: string;
  /** The actor's name as others see it (the stored email stays for the audit). */
  actorName: string | null;
}

export interface ActivityFilter {
  actorUserId?: string;
  entityId?: string;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}

/** Undefined fields mean unrestricted; an empty array matches nothing. */
/** Filters on the jobs list and board, on top of what the caller may see. */
export interface JobListFilter {
  statuses?: JobStatus[];
  serviceLines?: ServiceLine[];
  customerCompanyId?: string;
  /** Jobs this person leads or assists on. */
  assignedTo?: string;
  /** YYYY-MM-DD, inclusive. */
  openedFrom?: string;
  openedTo?: string;
  etaFrom?: string;
  etaTo?: string;
  /** Closed and cancelled jobs that finished before this day are left out. */
  closedSince?: string;
  /** Part of the vessel name. */
  vessel?: string;
  /** Part of the port of loading or of discharge. */
  port?: string;
}

export interface JobListRecord extends JobRecord {
  currentEtaAt: string | null;
  leadUserId: string | null;
}

export interface JobScope {
  companyIds?: string[];
  serviceLines?: ServiceLine[];
  /** Document types the caller may not see (cost evidence for non-finance callers). */
  hiddenDocumentTypes?: DocumentType[];
}

export interface CustomerContactRecord {
  id: string;
  name: string;
  role?: string | null;
  email: string;
  createdAt: string;
  isPrimary?: boolean;
  /** For SMS notifications; optional. */
  phone?: string | null;
  /** Whether this contact receives customer notifications (default true). */
  notify?: boolean;
}

export interface CustomerCompanyRecord {
  id: string;
  customerNumber?: string;
  companyName: string;
  tradingName?: string | null;
  registrationNumber?: string | null;
  taxNumber?: string | null;
  phone?: string | null;
  companyEmail?: string | null;
  website?: string | null;
  businessAddress?: string | null;
  billingAddress?: string | null;
  country?: string | null;
  createdAt: string;
  contacts: CustomerContactRecord[];
}

export interface CustomerMembershipRecord {
  id: string;
  companyId: string;
  userId: string;
  grantedBy: string;
  grantedAt: string;
  revokedAt: string | null;
}

/** An active customer-company membership with the company's name. */
export interface ActiveCustomerMembershipRecord {
  userId: string;
  companyId: string;
  companyName: string;
  grantedAt: string;
}

/** A role as stored: a current role, or a legacy one not yet converted. */
export type StaffRoleKey = HeldStaffRoleKey;

/** A browser or phone that agreed to receive notifications (Evans, 2026-11-04). */
export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface StaffRoleAssignmentRecord {
  id: string;
  userId: string;
  roleKey: StaffRoleKey;
  assignedBy: string;
  assignedAt: string;
  revokedAt: string | null;
}

export abstract class DatabasePort {
  abstract healthCheck(): Promise<DatabaseHealth>;
  abstract createQuoteRequest(
    request: Omit<
      QuoteRequestRecord,
      "details" | "intake" | "source" | "mailbox"
    > & {
      source: "portal" | "staff";
    },
  ): Promise<QuoteRequestRecord>;
  /** A request made from an email, saved with the email and its attachments in one step. */
  abstract createEmailQuoteRequest(input: {
    email: {
      messageId: string;
      fromEmail: string;
      fromName: string | null;
      toAddress: string | null;
      subject: string;
      bodyText: string;
      receivedAt: string;
    };
    request: {
      id: string;
      companyName: string;
      contactName: string;
      message: string;
      source: "email" | "website";
      mailbox: RequestMailbox;
    };
    attachments: Array<{
      filename: string;
      contentType: string;
      sizeBytes: number;
      sha256: string;
      objectKey: string;
    }>;
    skipped: Array<{ filename: string; reason: string }>;
  }): Promise<{ request: QuoteRequestRecord; duplicate: boolean }>;
  abstract findQuoteRequestByMessageId(
    messageId: string,
  ): Promise<QuoteRequestRecord | null>;
  /** The Message-ID of the email a request came from; null for the website form or a made-up ID. */
  abstract findRequestEmailMessageId(requestId: string): Promise<string | null>;
  /** Records what the AI read (or why it could not), and fills the request's details. */
  abstract completeEmailReading(
    requestId: string,
    outcome:
      | {
          status: "done";
          model: string;
          companyName: string | null;
          contactName: string | null;
          details: RequestDetails;
          kind: RequestKind | null;
        }
      | { status: "failed"; model: string | null; error: string },
  ): Promise<QuoteRequestRecord | null>;
  /** The full text of the email a request came from; null for a request that did not come by email. */
  abstract findInboundEmailBody(requestId: string): Promise<string | null>;
  /** Adds to the list of what the assistant did with an email request. */
  abstract addAssistantNotes(requestId: string, notes: string[]): Promise<void>;
  /** Saves the reply of an email request until it is sent; a sent reply never changes. */
  abstract saveRequestReply(
    requestId: string,
    reply: {
      subject: string;
      body: string;
      model: string | null;
      /** Knowledge entry titles the AI drew on; a person's edit keeps the ones saved. */
      sources?: string[];
    },
  ): Promise<QuoteRequestRecord | "not_found" | "sent">;
  /** Marks an email request as needing a person (with why), or clears that with null. */
  abstract setRequestEscalation(
    requestId: string,
    reason: string | null,
  ): Promise<void>;
  /** Moves a request to the other inbox; its kind follows, so the assistant treats it as the inbox's kind. */
  abstract moveRequestMailbox(
    requestId: string,
    mailbox: RequestMailbox,
  ): Promise<QuoteRequestRecord | null>;
  abstract listKnowledgeEntries(): Promise<KnowledgeEntryRecord[]>;
  abstract createKnowledgeEntry(entry: {
    title: string;
    answer: string;
    updatedBy: string;
  }): Promise<KnowledgeEntryRecord>;
  abstract updateKnowledgeEntry(
    id: string,
    entry: { title: string; answer: string; updatedBy: string },
  ): Promise<KnowledgeEntryRecord | null>;
  abstract deleteKnowledgeEntry(id: string): Promise<boolean>;
  /** The super admin checked a drafted entry and left it as it is. */
  abstract markKnowledgeEntryReviewed(
    id: string,
    reviewedBy: string,
  ): Promise<KnowledgeEntryRecord | null>;
  /** Every reply sent to an emailed request's sender (its outbox messages), oldest first. */
  abstract listRequestReplies(requestId: string): Promise<SentReplyRecord[]>;
  /** Records that the reply went out, with the message that carried it. */
  abstract markRequestReplySent(
    requestId: string,
    sent: {
      subject: string;
      body: string;
      /** Null when the assistant sent it by itself. */
      sentBy: string | null;
      notificationId: string;
    },
  ): Promise<QuoteRequestRecord | "sent">;
  /**
   * Puts an email request back to "waiting to be read" and returns its email,
   * unless it is not an email request or a person already checked it.
   */
  abstract beginEmailReading(
    requestId: string,
  ): Promise<EmailToRead | "not_found" | "not_email" | "reviewed">;
  /** A person's corrected details, which also records that they checked them. */
  abstract saveRequestDetails(
    requestId: string,
    details: RequestDetails,
    reviewedBy: string,
  ): Promise<QuoteRequestRecord | "not_found" | "not_email">;
  abstract findRequestAttachment(
    requestId: string,
    attachmentId: string,
  ): Promise<{ filename: string; objectKey: string } | null>;
  /** The customer company that has a contact with exactly this email address, if there is one. */
  abstract findCustomerByContactEmail(
    email: string,
  ): Promise<{ id: string; companyName: string } | null>;
  /** The requests of one inbox (quote requests unless asked for inquiries). */
  abstract listQuoteRequests(
    customerCompanyId?: string,
    allowedCompanyIds?: string[],
    mailbox?: RequestMailbox,
  ): Promise<QuoteRequestRecord[]>;
  abstract findQuoteRequest(
    id: string,
    allowedCompanyIds?: string[],
  ): Promise<QuoteRequestRecord | null>;
  abstract linkQuoteRequestToCustomer(
    requestId: string,
    customerCompanyId: string,
  ): Promise<QuoteRequestRecord | null>;
  abstract createCustomer(
    customer: CustomerCompanyRecord,
  ): Promise<CustomerCompanyRecord>;
  abstract addCustomerContact(
    companyId: string,
    contact: CustomerContactRecord,
  ): Promise<CustomerContactRecord | null>;
  abstract updateCustomer(
    companyId: string,
    update: CustomerCompanyUpdate,
  ): Promise<CustomerCompanyRecord | null>;
  abstract updateCustomerContact(
    companyId: string,
    contactId: string,
    update: CustomerContactUpdate,
  ): Promise<CustomerContactRecord | null>;
  abstract listCustomers(
    search: string,
    companyIds?: string[],
  ): Promise<CustomerCompanyRecord[]>;
  abstract findCustomer(
    id: string,
    companyIds?: string[],
  ): Promise<CustomerCompanyRecord | null>;
  abstract createJob(
    input: {
      customerCompanyId: string;
      serviceLine: ServiceLine;
      quoteRequestId: string | null;
    },
    openedBy: string,
    year: number,
  ): Promise<JobRecord>;
  abstract listJobs(
    search: string,
    scope: JobScope,
    filter?: JobListFilter,
  ): Promise<JobListRecord[]>;
  abstract updateJobVoyage(
    jobId: string,
    voyage: {
      vessel: string | null;
      portOfLoading: string | null;
      portOfDischarge: string | null;
    },
  ): Promise<JobRecord | null>;
  abstract updateJobReportDetails(
    jobId: string,
    details: {
      goodsDescription: string | null;
      remarks: string | null;
      expectedCompletionDate: string | null;
    },
  ): Promise<JobRecord | null>;
  /** Sets the job's ETD; null clears it. */
  abstract updateJobEtd(
    jobId: string,
    etdAt: string | null,
  ): Promise<JobRecord | null>;
  abstract findJob(id: string, scope: JobScope): Promise<JobRecord | null>;
  /** For the public tracking page only; takes the canonical BJH-XXXX-XXXX form. */
  abstract findJobByTrackingNumber(
    trackingNumber: string,
  ): Promise<JobRecord | null>;
  abstract addJobParty(party: {
    jobId: string;
    role: PartyRole;
    name: string;
    details: string | null;
    createdBy: string;
  }): Promise<JobPartyRecord>;
  abstract listJobParties(jobId: string): Promise<JobPartyRecord[]>;
  abstract removeJobParty(
    jobId: string,
    partyId: string,
    removedBy: string,
  ): Promise<boolean>;
  /** The ticked checklist items of these jobs. */
  abstract listJobChecklist(
    jobIds: string[],
  ): Promise<JobChecklistItemRecord[]>;
  /** Sets one item's state, replacing the previous one. */
  abstract setJobChecklistItem(item: {
    jobId: string;
    itemKey: string;
    status: ChecklistStatus;
    updatedBy: string;
  }): Promise<JobChecklistItemRecord>;
  abstract addShipmentReference(reference: {
    jobId: string;
    kind: ReferenceKind;
    value: string;
    sealNumber: string | null;
    parentReferenceId: string | null;
    createdBy: string;
  }): Promise<
    ShipmentReferenceRecord | "parent_invalid" | "duplicate_reference"
  >;
  abstract listShipmentReferences(
    jobId: string,
  ): Promise<ShipmentReferenceRecord[]>;
  abstract removeShipmentReference(
    jobId: string,
    referenceId: string,
    removedBy: string,
  ): Promise<boolean | "has_children">;
  abstract saveDocumentVersion(upload: {
    jobId: string;
    documentId: string | null;
    documentType: DocumentType;
    filename: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    objectKey: string;
    uploadedBy: string;
  }): Promise<DocumentRecord | "document_not_found">;
  abstract listDocuments(jobId: string): Promise<DocumentRecord[]>;
  /** Creates a new document (job or company optional) with its first version and returns its ID. */
  abstract saveLibraryDocument(upload: {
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
  }): Promise<string>;
  /** Every term must appear somewhere in the document's searchable text; newest first, at most 200. */
  abstract searchDocuments(
    query: {
      terms: string[];
      documentType: DocumentType | null;
      documentId: string | null;
    },
    scope: JobScope,
  ): Promise<LibraryDocumentRecord[]>;
  /** No access check: callers authorise the document first with `searchDocuments`. */
  abstract findDocumentVersionById(
    documentId: string,
    versionNumber?: number,
  ): Promise<StoredDocumentVersion | null>;
  abstract findDocumentVersion(
    jobId: string,
    documentId: string,
    versionNumber?: number,
  ): Promise<StoredDocumentVersion | null>;
  abstract changeJobStatus(change: {
    jobId: string;
    from: JobStatus;
    to: JobStatus;
    reason: string | null;
    changedBy: string;
  }): Promise<JobRecord | "status_changed">;
  abstract listJobStatusHistory(
    jobId: string,
  ): Promise<JobStatusChangeRecord[]>;
  abstract appendMilestoneEvent(event: {
    jobId: string;
    milestoneKey: string;
    occurredAt: string;
    recordedBy: string;
    note: string | null;
    correctionOf: string | null;
  }): Promise<MilestoneEventRecord | "correction_target_not_found">;
  abstract listMilestoneEvents(jobId: string): Promise<MilestoneEventRecord[]>;
  abstract appendEtaEvent(event: {
    jobId: string;
    etaAt: string;
    source: string;
    note: string | null;
    recordedBy: string;
    correctionOf: string | null;
  }): Promise<EtaEventRecord | "correction_target_not_found">;
  abstract listEtaEvents(jobId: string): Promise<EtaEventRecord[]>;
  abstract createJobTask(task: {
    /** Null for a to-do that belongs to no job. */
    jobId: string | null;
    kind: TaskKind;
    title: string;
    details: string | null;
    assignedUserId: string | null;
    assignedRole: StaffRoleKey | null;
    dueDate: string | null;
    createdBy: string;
  }): Promise<JobTaskRecord>;
  /**
   * `viewer` decides who sees a task that belongs to no job: its assignee, its
   * creator, or anyone when `seeAll` (the super admin). Job tasks follow `scope`.
   */
  abstract listJobTasks(
    filter: {
      jobId?: string;
      taskId?: string;
      assignedRole?: StaffRoleKey;
      assignedUserId?: string;
      open?: boolean;
      viewer?: { userId: string; seeAll: boolean };
    },
    scope: JobScope,
  ): Promise<JobTaskRecord[]>;
  /** `jobId` null completes a to-do that belongs to no job. */
  abstract completeJobTask(
    jobId: string | null,
    taskId: string,
    completedBy: string,
    note: string | null,
  ): Promise<JobTaskRecord | "not_found" | "already_done">;
  /**
   * A person's task counts for a report: tasks assigned to them that were open
   * when `from` began, created and completed between `from` and `to` (dates,
   * inclusive), open now, and open and due before `to`.
   */
  abstract countTasksForReport(
    userId: string,
    from: string,
    to: string,
  ): Promise<ReportTaskCounts>;
  /**
   * What each of these people achieved in the window and in the period before
   * it: counts (quotes sent, customers won, jobs completed...) and money
   * (value quoted, revenue from their customers and quotes, collected...).
   */
  abstract staffPerformance(
    userIds: string[],
    bounds: StaffPerformanceBounds,
  ): Promise<{
    counts: StaffPerformanceCount[];
    money: StaffPerformanceMoney[];
  }>;
  /** The items behind a person's results in the window, newest first. */
  abstract staffActivity(
    userId: string,
    bounds: { start: string; end: string },
  ): Promise<StaffActivityItem[]>;
  abstract createPerformanceReport(
    report: Omit<PerformanceReportRecord, "id" | "createdAt">,
  ): Promise<PerformanceReportRecord>;
  abstract findPerformanceReport(
    authorUserId: string,
    period: "daily" | "weekly",
    periodStart: string,
  ): Promise<PerformanceReportRecord | null>;
  /** `teams` null means every team (the super admin). */
  abstract listPerformanceReports(filter: {
    teams: TeamKey[] | null;
    teamKey?: TeamKey;
    period?: "daily" | "weekly";
    /** Only reports for exactly this day or week start. */
    periodStart?: string;
    /** Only reports that name a blocker. */
    withBlockers?: boolean;
  }): Promise<PerformanceReportRecord[]>;
  abstract createQuote(
    input: {
      customerCompanyId: string;
      serviceLine: ServiceLine;
      quoteRequestId: string | null;
      version: QuoteVersionContent;
    },
    /** Null when the email assistant drafts it. */
    createdBy: string | null,
  ): Promise<string>;
  abstract listQuotes(scope: JobScope): Promise<QuoteSummaryRecord[]>;
  /** Customers (a scope with company IDs) only ever see issued versions. */
  abstract findQuote(id: string, scope: JobScope): Promise<QuoteRecord | null>;
  abstract saveQuoteVersionDraft(
    quoteId: string,
    content: QuoteVersionContent,
  ): Promise<"saved" | "no_draft">;
  abstract startQuoteVersion(
    quoteId: string,
    createdBy: string,
  ): Promise<"started" | "draft_exists">;
  abstract issueQuoteVersion(
    quoteId: string,
    issuedBy: string,
    year: number,
  ): Promise<"issued" | "no_draft" | "no_lines">;
  /**
   * Records the client's decision on the latest issued version. Accepting also
   * opens the job in the same transaction. Repeating the same decision returns
   * the stored one (and its job) instead of creating another.
   */
  abstract decideQuote(input: {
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
  >;
  abstract getBusinessSettings(): Promise<BusinessSettingsRevisionRecord | null>;
  abstract listBusinessSettingsRevisions(): Promise<
    BusinessSettingsRevisionRecord[]
  >;
  abstract saveBusinessSettings(
    settings: BusinessSettings,
    changedBy: string,
  ): Promise<BusinessSettingsRevisionRecord>;
  /** Null when this quote line and container-size combination is already on the job. */
  abstract createJobCharge(charge: {
    jobId: string;
    kind: ChargeKind;
    description: string;
    currency: string;
    quantity: number;
    unitQuotedMinor: number | null;
    quoteLineId: string | null;
    quoteContainerSize: string | null;
    createdBy: string;
  }): Promise<JobChargeRecord | null>;
  abstract listJobCharges(jobId: string): Promise<JobChargeRecord[]>;
  abstract removeJobCharge(
    jobId: string,
    chargeId: string,
    removedBy: string,
  ): Promise<"removed" | "not_found" | "has_actuals">;
  abstract appendChargeActual(actual: {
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
  >;
  /** The accepted version's lines for the quote this job was opened from. */
  abstract findAcceptedQuoteLines(jobId: string): Promise<{
    currency: string;
    sizeLabels: string[];
    lines: QuoteLineRecord[];
  } | null>;
  abstract createDriver(
    driver: { name: string; phone: string },
    createdBy: string,
  ): Promise<DriverRecord>;
  abstract listDrivers(): Promise<DriverRecord[]>;
  abstract setDriverActive(
    id: string,
    active: boolean,
  ): Promise<DriverRecord | null>;
  abstract createVehicle(
    vehicle: VehicleInput,
    createdBy: string,
  ): Promise<VehicleRecord | "duplicate_registration">;
  /** Replaces a vehicle's details and papers. */
  abstract updateVehicle(
    id: string,
    vehicle: VehicleInput,
  ): Promise<VehicleRecord | "not_found" | "duplicate_registration">;
  /**
   * Notices for the super admin: a vehicle's insurance end, DVLA expiry or
   * next service is within `daysBefore` days, or has come. Each is raised
   * once per date and stage. Returns how many were raised.
   */
  abstract raiseVehicleNotices(daysBefore: number): Promise<number>;
  abstract listVehicles(): Promise<VehicleRecord[]>;
  abstract setVehicleActive(
    id: string,
    active: boolean,
  ): Promise<VehicleRecord | null>;
  abstract createDelivery(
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
  ): Promise<DeliveryRecord | "driver_unavailable" | "vehicle_unavailable">;
  abstract listDeliveries(jobId: string): Promise<DeliveryRecord[]>;
  abstract recordProofOfDelivery(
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
  >;
  abstract createInvoice(invoice: {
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
  }): Promise<InvoiceRecord>;
  /**
   * The methods below that take an `ownerId` work on one owner's invoices: a
   * job's, or a client's own for invoices made without a job.
   */
  abstract listInvoices(ownerId: string): Promise<InvoiceRecord[]>;
  /** Every payment on the owner's invoices, oldest first, with any reversal. */
  abstract listInvoicePayments(
    ownerId: string,
  ): Promise<InvoicePaymentRecord[]>;
  /**
   * Edits a draft, or an issued invoice with no payment standing against it.
   * An issued invoice keeps its number, issue date and currency; a change to
   * its content raises `revision` and keeps the replaced version.
   */
  abstract updateInvoice(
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
  ): Promise<InvoiceRecord | "not_found" | "void" | "has_payments">;
  abstract issueInvoice(
    ownerId: string,
    invoiceId: string,
    issue: {
      issuedBy: string;
      year: number;
      dueDate: string | null;
      totals: InvoiceTotals;
    },
  ): Promise<InvoiceRecord | "not_found" | "not_draft" | "no_lines">;
  abstract voidInvoice(
    ownerId: string,
    invoiceId: string,
    voidedBy: string,
    reason: string,
  ): Promise<InvoiceRecord | "not_found" | "already_void" | "has_payments">;
  abstract listInvoiceAcceptances(
    ownerId: string,
  ): Promise<InvoiceAcceptanceRecord[]>;
  abstract recordInvoiceAcceptance(
    ownerId: string,
    invoiceId: string,
    acceptance: {
      acceptedBy: string;
      signatoryName: string;
      via: InvoiceAcceptanceRecord["via"];
    },
  ): Promise<
    InvoiceAcceptanceRecord | "not_found" | "not_issued" | "already_accepted"
  >;
  abstract listJobAssignments(jobId: string): Promise<JobAssignmentRecord[]>;
  abstract listLeadActivities(leadId: string): Promise<LeadActivityRecord[]>;
  abstract addLeadActivity(activity: {
    leadId: string;
    kind: LeadActivityRecord["kind"];
    note: string;
    occurredAt: string;
    createdBy: string;
  }): Promise<LeadActivityRecord | "not_found">;
  /**
   * A client is converted when they accept their first quote. Marks their open
   * leads won (by company, or by the request the quote answered). Returns how
   * many leads changed.
   */
  abstract winLeadsForAcceptedQuote(
    companyId: string,
    quoteRequestId: string | null,
  ): Promise<number>;
  /** A quote was issued to the company: its new or contacted leads become quoted. */
  abstract markLeadsQuoted(companyId: string): Promise<number>;
  /** Leads logged and clients converted from `from` (inclusive) to `to` (exclusive), YYYY-MM-DD. */
  abstract salesPeriod(from: string, to: string): Promise<SalesPeriodRecord>;
  /** Report figures from `from` to `to`, both inclusive (YYYY-MM-DD). */
  abstract reportSalesAndService(
    from: string,
    to: string,
  ): Promise<SalesServiceReportRecord>;
  /**
   * The numbers beside the staff menu, counted in the database so the menu
   * never downloads whole lists. `serviceLines` limits quotes and messages as
   * the quote and message lists do; null is every service line.
   */
  abstract countWorkspaceBadges(
    serviceLines: ServiceLine[] | null,
  ): Promise<WorkspaceBadgeCounts>;
  abstract listChatThreads(): Promise<ChatThreadRecord[]>;
  abstract listChatMessages(companyId: string): Promise<ChatMessageRecord[]>;
  /** `emailMessageId` is an emailed reply's Message-ID, kept so it is never added twice. */
  abstract addChatMessage(
    message: Omit<ChatMessageRecord, "id" | "createdAt" | "readAt">,
    emailMessageId?: string | null,
  ): Promise<ChatMessageRecord>;
  /** Whether an emailed reply with this Message-ID is already in a conversation. */
  abstract hasChatEmail(emailMessageId: string): Promise<boolean>;
  /** Marks the other side's messages in a conversation as read. */
  abstract markChatRead(
    companyId: string,
    direction: ChatMessageRecord["direction"],
  ): Promise<void>;
  /** Team channels in `teamKeys`, plus the direct conversations and groups the person is in. */
  abstract listTeamConversations(
    userId: string,
    teamKeys: TeamKey[],
  ): Promise<TeamConversationSummary[]>;
  abstract findTeamConversation(
    id: string,
  ): Promise<TeamConversationRecord | null>;
  abstract findTeamChannel(teamKey: TeamKey): Promise<TeamConversationRecord>;
  /** Creates any of the four team channels that are missing. */
  abstract ensureTeamChannels(): Promise<void>;
  /** The one direct conversation between two people, created on first use. */
  abstract findOrCreateDirectConversation(
    userA: string,
    userB: string,
    createdBy: string,
  ): Promise<TeamConversationRecord>;
  abstract createTeamGroup(
    title: string,
    memberIds: string[],
    createdBy: string,
  ): Promise<TeamConversationRecord>;
  /** Adds someone, or brings back someone who had left. */
  abstract addTeamConversationMember(
    conversationId: string,
    userId: string,
    addedBy: string,
  ): Promise<void>;
  abstract leaveTeamConversation(
    conversationId: string,
    userId: string,
  ): Promise<void>;
  /** The newest `limit` messages before `before` (all when null), oldest first. */
  abstract listTeamMessages(
    conversationId: string,
    before: string | null,
    limit: number,
  ): Promise<TeamMessageRecord[]>;
  abstract addTeamMessage(
    message: Omit<TeamMessageRecord, "id" | "createdAt">,
  ): Promise<TeamMessageRecord>;
  abstract markTeamConversationRead(
    conversationId: string,
    userId: string,
  ): Promise<void>;
  /** Of the given IDs, the ones `scope` may see (documents also skip hidden types). */
  abstract findTeamTagTargets(
    ids: { jobIds: string[]; invoiceIds: string[]; documentIds: string[] },
    scope: JobScope,
  ): Promise<TeamTagTargets>;
  /** Jobs, invoices and documents matching `term` that `scope` may see, a few of each. */
  abstract searchTeamTagTargets(
    term: string,
    scope: JobScope,
  ): Promise<TeamTagTargets>;
  /** The company behind a customer number such as CUS-0012, if any. */
  abstract findCompanyByCustomerNumber(
    customerNumber: string,
  ): Promise<string | null>;
  /** Saves a support request sent from the app. */
  abstract createSupportRequest(
    request: Omit<
      SupportRequestRecord,
      | "id"
      | "companyName"
      | "reporterName"
      | "status"
      | "messages"
      | "createdAt"
      | "updatedAt"
    >,
  ): Promise<SupportRequestRecord>;
  /** One support request with its replies; null when there is none. */
  abstract findSupportRequest(id: string): Promise<SupportRequestRecord | null>;
  /**
   * Adds a reply and returns the request. A first answer from support moves a
   * "new" request to "in_progress"; the reporter writing again on a "done"
   * request reopens it as "new". Null when there is no such request.
   */
  abstract addSupportMessage(
    id: string,
    message: {
      authorUserId: string;
      authorRole: SupportMessageRecord["authorRole"];
      body: string;
    },
  ): Promise<SupportRequestRecord | null>;
  /** Every support request, newest first; only the person's own with `reporterUserId`. */
  abstract listSupportRequests(
    reporterUserId?: string,
  ): Promise<SupportRequestRecord[]>;
  /** Sets a request's status; null when there is no such request. */
  abstract setSupportRequestStatus(
    id: string,
    status: SupportRequestRecord["status"],
  ): Promise<SupportRequestRecord | null>;
  /** The person's helper conversations, most recent first, without their contents. */
  abstract listAssistantConversations(
    userId: string,
  ): Promise<
    Array<Pick<AssistantConversationRecord, "id" | "title" | "updatedAt">>
  >;
  /** One of the person's own conversations; null for anyone else's. */
  abstract getAssistantConversation(
    id: string,
    userId: string,
  ): Promise<AssistantConversationRecord | null>;
  abstract createAssistantConversation(conversation: {
    userId: string;
    title: string;
    messages: unknown[];
    lines: AssistantLine[];
  }): Promise<AssistantConversationRecord>;
  /** Replaces the contents of the person's own conversation; false if not theirs. */
  abstract updateAssistantConversation(
    id: string,
    userId: string,
    contents: { messages: unknown[]; lines: AssistantLine[] },
  ): Promise<boolean>;
  /** Deletes the person's own conversation; false if not theirs. */
  abstract deleteAssistantConversation(
    id: string,
    userId: string,
  ): Promise<boolean>;
  /** The person's notices not yet dismissed, due or upcoming, soonest first. */
  abstract listStaffNotifications(
    userId: string,
  ): Promise<StaffNotificationRecord[]>;
  abstract createStaffReminder(reminder: {
    userId: string;
    quoteRequestId: string | null;
    /** Set on a reminder about a job. */
    jobId?: string | null;
    title: string;
    note: string | null;
    dueAt: string;
    createdBy: string;
  }): Promise<StaffNotificationRecord>;
  abstract updateStaffNotification(
    userId: string,
    notificationId: string,
    change: { dismiss: true } | { dueAt: string },
  ): Promise<StaffNotificationRecord | "not_found">;
  /**
   * Raises a notice for every customer service account on each quote request
   * with no issued quote, and each inquiry with no reply, older than
   * `afterHours` and newer than `withinDays`. Never twice for one person and
   * request. Returns how many were raised.
   */
  abstract raiseOverdueRequestNotices(
    afterHours: number,
    withinDays: number,
  ): Promise<number>;
  /**
   * Tells the lead and assistants of each open job (the super admin when
   * nobody is assigned) once its current ETA has passed, if that was within
   * `withinDays` (older ones are left alone, so switching this on does not
   * flood anyone). One notice per person
   * and ETA, so a new ETA raises a new one; a notice for an ETA that has since
   * been replaced, or for a job that has closed, is dismissed. Returns how many
   * were raised.
   */
  abstract raiseEtaDueNotices(withinDays: number): Promise<number>;
  /** A new lead replaces the current one, in the same transaction. */
  abstract assignJob(
    jobId: string,
    assignment: {
      userId: string;
      kind: JobAssignmentRecord["kind"];
      assignedBy: string;
      overrideReason: string | null;
    },
  ): Promise<JobAssignmentRecord | "already_on_job">;
  abstract removeJobAssignment(
    jobId: string,
    assignmentId: string,
    removedBy: string,
  ): Promise<JobAssignmentRecord | "not_found">;
  abstract recordInvoicePayment(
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
  >;
  /**
   * One customer payment applied to several invoices, all or nothing: every
   * invoice must be issued, in scope, the same customer's and the same
   * currency, and no invoice may be paid beyond its balance.
   */
  /** The invoices one multi-invoice payment settled (within companyIds when given). */
  abstract listBatchReceipt(
    batchId: string,
    companyIds?: string[],
  ): Promise<BatchReceiptLine[]>;

  abstract recordPaymentBatch(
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
  ): Promise<PaymentBatchResult>;
  /** Credits on customers' accounts within the scope, newest first; one customer's when given. */
  abstract listCustomerCredits(
    companyId: string | null,
    scope: JobScope,
  ): Promise<CustomerCreditRecord[]>;
  /** Sets credit against issued invoices of the same customer and currency, all or nothing. */
  abstract applyCustomerCredit(
    creditId: string,
    allocations: Array<{ invoiceId: string; amountMinor: number }>,
    appliedBy: string,
    appliedOn: string,
    scope: JobScope,
  ): Promise<PaymentBatchResult>;
  /** Takes back a credit recorded by mistake; refused once any of it is applied. */
  abstract reverseCustomerCredit(
    creditId: string,
    reason: string,
    reversedBy: string,
    scope: JobScope,
  ): Promise<
    CustomerCreditRecord | "not_found" | "already_reversed" | "applied"
  >;
  abstract reverseInvoicePayment(
    ownerId: string,
    invoiceId: string,
    paymentId: string,
    reason: string,
    reversedBy: string,
  ): Promise<InvoicePaymentRecord | "not_found" | "already_reversed">;
  abstract addJobCorrespondence(entry: {
    jobId: string;
    channel: JobCorrespondenceRecord["channel"];
    direction: JobCorrespondenceRecord["direction"];
    occurredAt: string;
    counterparty: string | null;
    subject: string | null;
    body: string;
    documentId: string | null;
    recordedBy: string;
  }): Promise<JobCorrespondenceRecord | "document_invalid">;
  /** Newest first by the time the exchange happened. */
  abstract listJobCorrespondence(
    jobId: string,
  ): Promise<JobCorrespondenceRecord[]>;
  abstract listBusinessExpenses(
    filter: BusinessExpenseFilter,
  ): Promise<BusinessExpenseRecord[]>;
  abstract createBusinessExpense(
    expense: Omit<
      BusinessExpenseRecord,
      "id" | "recordedByName" | "recordedAt" | "voidedAt" | "voidReason"
    >,
  ): Promise<BusinessExpenseRecord>;
  /**
   * Live (not voided) sums per category and currency for the same filter as
   * the list, counted in the database so a long list never cuts them short.
   */
  abstract sumBusinessExpenses(filter: BusinessExpenseFilter): Promise<
    Array<{
      category: string;
      currency: string;
      amountMinor: number;
      count: number;
    }>
  >;
  /** Live (not voided) expenses per month ("YYYY-MM") and currency, from a day on. */
  abstract sumBusinessExpensesByMonth(
    categories: string[],
    from: string,
  ): Promise<Array<{ month: string; currency: string; amountMinor: number }>>;
  /** The category of one expense, or null when there is none. */
  abstract businessExpenseCategory(id: string): Promise<string | null>;
  /** Null when there is no such expense; "voided" when it was voided already. */
  abstract voidBusinessExpense(
    id: string,
    voidedBy: string,
    reason: string,
  ): Promise<BusinessExpenseRecord | "voided" | null>;
  abstract listWarehouseLocations(): Promise<WarehouseLocationRecord[]>;
  abstract createWarehouseLocation(
    name: string,
    createdBy: string,
  ): Promise<WarehouseLocationRecord | "duplicate_name">;
  abstract setWarehouseLocationActive(
    id: string,
    active: boolean,
  ): Promise<WarehouseLocationRecord | null>;
  abstract addStockMovement(movement: {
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
  >;
  /** Newest first by the time the goods moved. */
  abstract listStockMovements(jobId: string): Promise<StockMovementRecord[]>;
  /** Balances above zero as of the end of `asOf` (a YYYY-MM-DD date), or now. */
  abstract listStockBalances(filter: {
    asOf: string | null;
    jobId: string | null;
    companyId: string | null;
    scope: JobScope;
  }): Promise<StockBalanceRecord[]>;
  /** One notification and its deliveries; "duplicate" if this event was already queued. */
  abstract queueNotification(notification: {
    companyId: string;
    jobId: string | null;
    event: string;
    dedupeKey: string;
    subject: string;
    body: string;
    smsText: string;
    linkUrl: string | null;
    createdBy: string | null;
    /** The job report to attach, when the email carries one. */
    jobReportQuery?: JobReportQuery | null;
    deliveries: Array<{
      contactId: string | null;
      channel: "email" | "sms";
      recipient: string | null;
      /** Set when the delivery cannot be attempted (no address, bad number). */
      skipReason: string | null;
    }>;
  }): Promise<NotificationRecord | "duplicate">;
  /** Claims pending deliveries that are due; a lease keeps two workers off the same one. */
  abstract claimDueDeliveries(limit: number): Promise<DueDelivery[]>;
  abstract markDeliverySent(
    id: string,
    provider: string,
    providerMessageId: string | null,
  ): Promise<void>;
  abstract markDeliveryFailed(
    id: string,
    error: string,
    retryInSeconds: number | null,
  ): Promise<void>;
  abstract listJobNotifications(jobId: string): Promise<NotificationRecord[]>;
  abstract listNotificationLog(filter: {
    status: NotificationDeliveryRecord["status"] | null;
    limit: number;
  }): Promise<NotificationLogRow[]>;
  /**
   * Client messages across all companies and jobs, newest first. A scope with
   * service lines keeps the messages about jobs on those lines, plus messages
   * that are not about a job.
   */
  abstract listNotificationFeed(filter: {
    companyId: string | null;
    event: string | null;
    serviceLines: ServiceLine[] | null;
    limit: number;
  }): Promise<NotificationFeedRow[]>;
  abstract retryNotificationDelivery(
    id: string,
  ): Promise<NotificationDeliveryRecord | "not_found" | "not_failed">;
  abstract listEtaReminderCandidates(
    withinHours: number,
  ): Promise<EtaReminderCandidate[]>;
  abstract createDocumentExtraction(extraction: {
    jobId: string;
    documentId: string;
    versionNumber: number;
    textFound: boolean;
    readBy: string | null;
    fields: ExtractionFieldRecord[];
    createdBy: string;
  }): Promise<DocumentExtractionRecord>;
  abstract listDocumentExtractions(
    jobId: string,
  ): Promise<DocumentExtractionRecord[]>;
  abstract reviewDocumentExtraction(
    jobId: string,
    extractionId: string,
    review: {
      status: "approved" | "rejected";
      applied: ExtractionApplyResult[] | null;
      reviewedBy: string;
    },
  ): Promise<DocumentExtractionRecord | "not_found" | "not_draft">;
  abstract createTransportDocument(document: {
    jobId: string;
    kind: TransportDocumentRecord["kind"];
    documentNumber: string | null;
    fields: Record<string, string>;
    createdBy: string;
  }): Promise<TransportDocumentRecord>;
  abstract listTransportDocuments(
    jobId: string,
  ): Promise<TransportDocumentRecord[]>;
  /** Every house document and road waybill within the scope, newest first. */
  abstract listShippingDocuments(
    scope: JobScope,
  ): Promise<ShippingDocumentRecord[]>;
  abstract updateTransportDocumentDraft(
    jobId: string,
    documentId: string,
    draft: { documentNumber: string | null; fields: Record<string, string> },
  ): Promise<TransportDocumentRecord | "not_found" | "not_draft">;
  abstract issueTransportDocument(
    jobId: string,
    documentId: string,
    issuedBy: string,
  ): Promise<
    | TransportDocumentRecord
    | "not_found"
    | "not_draft"
    | "no_number"
    | "number_taken"
  >;
  abstract voidTransportDocument(
    jobId: string,
    documentId: string,
    voidedBy: string,
    reason: string,
  ): Promise<TransportDocumentRecord | "not_found" | "already_void">;
  /** Issued invoices with something still owing, within the caller's scope. */
  abstract listOutstandingInvoices(filter: {
    companyId: string | null;
    scope: JobScope;
  }): Promise<OutstandingInvoiceRecord[]>;
  /** Every invoice, drafts and void ones included, within the caller's scope, newest first. */
  abstract listInvoiceRegister(filter: {
    companyId: string | null;
    scope: JobScope;
  }): Promise<InvoiceRegisterRecord[]>;
  /**
   * Every issued invoice and standing payment of one customer company, any
   * currency, oldest first. With a service line, only that service's jobs:
   * credit on account belongs to no job, so it is left out and the payments
   * made from it are shown instead.
   */
  abstract listStatementEntries(
    companyId: string,
    serviceLine?: ServiceLine | null,
  ): Promise<StatementEntryRecord[]>;
  abstract listJobFinance(scope: JobScope): Promise<JobFinanceRecord[]>;
  abstract listReportInvoices(
    from: string,
    to: string,
    scope: JobScope,
  ): Promise<ReportInvoiceRecord[]>;
  abstract listReportPayments(
    from: string,
    to: string,
    scope: JobScope,
  ): Promise<ReportPaymentRecord[]>;
  abstract listReportStockMovements(
    from: string,
    to: string,
    scope: JobScope,
  ): Promise<ReportStockMovementRecord[]>;
  /** Deliveries dispatched or completed in the period, plus every one still on the way. */
  abstract listReportDeliveries(
    from: string,
    to: string,
    scope: JobScope,
  ): Promise<ReportDeliveryRecord[]>;
  abstract listCustomerInsights(
    companyId: string | null,
  ): Promise<CustomerInsightRecord[]>;
  /**
   * Every record the duplicate check compares a found business with: all customers
   * (company, trading name, website, contacts), all leads, and the prospects of one
   * campaign. Raw values; the check normalises them.
   */
  abstract listKnownBusinesses(campaignId: string): Promise<KnownBusinessRow[]>;
  /**
   * Claims the oldest campaign run that is due (queued, or running with its lease
   * or wait over) for `leaseSeconds`, or null. A queued run starts: it becomes
   * running at the searching step. A run whose earlier claim was never released
   * (the worker died) counts that as a failed attempt.
   */
  abstract claimLeadRun(
    claimId: string,
    leaseSeconds: number,
  ): Promise<ClaimedLeadRun | null>;
  /**
   * Gives a claimed run back, optionally moving it on and saving the provider's ids,
   * due again in `nextInSeconds`. False when the claim is no longer this worker's.
   */
  abstract releaseLeadRun(
    run: { runId: string; claimId: string },
    update: {
      step?: LeadRunStep;
      providerRunId?: string;
      providerDatasetId?: string;
      attemptCount: number;
      nextInSeconds: number;
    },
  ): Promise<boolean>;
  /** Ends a claimed run as failed; `message` is safe to show staff. */
  abstract failLeadRun(
    run: { runId: string; claimId: string },
    message: string,
  ): Promise<boolean>;
  /** Ends a claimed run as ready. */
  abstract finishLeadRun(run: {
    runId: string;
    claimId: string;
  }): Promise<boolean>;
  /** Saves how many of the run's prospects are qualified, disqualified and failed to be read. */
  abstract saveLeadRunQualification(
    runId: string,
    qualificationThreshold: number,
  ): Promise<void>;
  /**
   * Qualified businesses of the run that have an email address and no draft yet (of any
   * status), skipping duplicates of what BJH already has and any set aside.
   */
  abstract listProspectsToDraft(
    runId: string,
    qualificationThreshold: number,
    limit: number,
  ): Promise<ProspectDraftingInfo[]>;
  /**
   * In one transaction: stores the found businesses, records the run's counts and
   * moves it to the enriching step, due at once. Nothing is stored when the claim
   * is no longer this worker's (false).
   */
  abstract storeFoundProspects(
    run: { runId: string; campaignId: string; claimId: string },
    prospects: NewProspect[],
    counts: { found: number; duplicates: number },
  ): Promise<boolean>;
  abstract listProspectsToEnrich(
    runId: string,
    limit: number,
  ): Promise<ProspectToEnrich[]>;
  abstract saveProspectEnrichment(
    prospectId: string,
    enrichment: ProspectEnrichment,
  ): Promise<void>;
  abstract listProspectsToScore(
    runId: string,
    limit: number,
  ): Promise<ProspectToScore[]>;
  /** Stores the score, its reason and method, and drops the website excerpt. */
  abstract saveProspectScore(prospectId: string, fit: FitScore): Promise<void>;
  abstract createLeadCampaign(
    input: NewLeadCampaign,
  ): Promise<LeadCampaignRecord>;
  abstract listLeadCampaigns(): Promise<LeadCampaignRecord[]>;
  abstract findLeadCampaign(id: string): Promise<LeadCampaignRecord | null>;
  /** Null when the campaign does not exist. Archiving also cancels a queued or running run. */
  abstract updateLeadCampaign(
    id: string,
    change: LeadCampaignChange,
  ): Promise<LeadCampaignRecord | null>;
  /** Removes the campaign with its runs and prospects; leads made from it stay. */
  abstract deleteLeadCampaign(id: string): Promise<boolean>;
  /**
   * Queues a run for an active campaign that has none queued or running; it will
   * find at most the campaign's maximum number of prospects.
   */
  abstract startLeadRun(
    campaignId: string,
    userId: string,
  ): Promise<StartRunResult>;
  /** Cancels a queued or running run. Null when it is not found; "over" when it already ended. */
  abstract cancelLeadRun(
    campaignId: string,
    runId: string,
  ): Promise<LeadRunRecord | "over" | null>;
  /** Newest first. */
  abstract listLeadRuns(
    campaignId: string,
    limit: number,
  ): Promise<LeadRunRecord[]>;
  abstract findLeadRun(
    campaignId: string,
    runId: string,
  ): Promise<LeadRunRecord | null>;
  abstract listProspects(
    campaignId: string,
    filter: ProspectFilter,
  ): Promise<{ items: ProspectRecord[]; total: number }>;
  /** One prospect of this campaign; null when there is none with that id in it. */
  abstract findProspect(
    campaignId: string,
    prospectId: string,
  ): Promise<ProspectRecord | null>;
  /**
   * Makes a lead from a prospect of this campaign: owner the person who adds it,
   * stage new, source campaign, with an activity noting where it came from. Doing it
   * again for the same prospect changes nothing and returns the same lead.
   */
  abstract promoteProspect(
    campaignId: string,
    prospectId: string,
    userId: string,
  ): Promise<PromoteResult>;
  /** The lead pool: prospects of every campaign, one page, with the total that match. */
  abstract listPoolProspects(
    filter: PoolFilter,
  ): Promise<{ items: PoolProspect[]; total: number }>;
  /** Sets aside (or brings back) prospects; returns how many changed. Prospects already added to leads are left alone. */
  abstract setProspectsDismissed(
    prospectIds: string[],
    dismissed: boolean,
    userId: string,
  ): Promise<number>;
  /** What drafting needs for each prospect that exists, in the order asked. */
  abstract findProspectsForDrafting(
    prospectIds: string[],
  ): Promise<ProspectDraftingInfo[]>;
  /** "open_draft_exists" when the prospect already has a pending or approved draft. */
  abstract createOutreachDraft(
    draft: NewOutreachDraft,
  ): Promise<OutreachDraftRecord | "open_draft_exists">;
  abstract listOutreachDrafts(filter: OutreachDraftFilter): Promise<{
    items: OutreachDraftRecord[];
    total: number;
    counts: Record<OutreachDraftListStatus, number>;
  }>;
  abstract findOutreachDraft(id: string): Promise<OutreachDraftRecord | null>;
  /** Only a pending draft can be edited. */
  abstract editOutreachDraft(
    id: string,
    change: { recipientEmail: string; subject: string; body: string },
  ): Promise<OutreachDraftRecord | "not_found" | "not_pending">;
  /** Only a pending draft can be decided; the first decision stands. */
  abstract decideOutreachDraft(
    id: string,
    decision:
      { status: "approved" } | { status: "rejected"; reason: string | null },
    userId: string,
  ): Promise<OutreachDraftRecord | "not_found" | "not_pending">;
  abstract listSalesEmailMessages(filter: SalesEmailFilter): Promise<{
    items: SalesEmailMessage[];
    total: number;
  }>;
  abstract listSalesEmailFolders(): Promise<string[]>;
  abstract findSalesEmailMessage(id: string): Promise<SalesEmailMessage | null>;
  abstract listSalesEmailThread(id: string): Promise<SalesEmailMessage[]>;
  abstract storeSyncedSalesEmail(
    email: SyncedSalesEmail,
  ): Promise<{ id: string; inserted: boolean }>;
  abstract hasSalesEmailAttachment(
    emailId: string,
    partIndex: number,
  ): Promise<boolean>;
  abstract saveSalesEmailAttachment(input: {
    id: string;
    emailId: string;
    partIndex: number;
    filename: string;
    sizeBytes: number;
    objectKey: string | null;
  }): Promise<void>;
  abstract listSalesEmailAttachments(
    emailId: string,
  ): Promise<SalesEmailAttachment[]>;
  abstract findSalesEmailAttachment(
    emailId: string,
    attachmentId: string,
  ): Promise<(SalesEmailAttachment & { objectKey: string | null }) | null>;
  abstract getSalesEmailSyncCursor(folder: string): Promise<{
    uidValidity: string;
    lastUid: number;
  } | null>;
  abstract acquireSalesEmailSyncLock(): Promise<(() => Promise<void>) | null>;
  abstract saveSalesEmailSyncCursor(cursor: {
    folder: string;
    uidValidity: string;
    lastUid: number;
  }): Promise<void>;
  abstract listCampaignRecipientEmails(
    campaignIds: string[],
  ): Promise<string[]>;
  abstract listSuppressedSalesEmails(emails: string[]): Promise<string[]>;
  abstract suppressSalesEmail(input: {
    email: string;
    reason: "unsubscribe" | "manual" | "bounce";
  }): Promise<void>;
  abstract queueSalesEmailMessage(
    send: NewSalesEmailSend,
  ): Promise<"queued" | "suppressed" | "draft_already_sent">;
  abstract retrySalesEmailMessage(
    id: string,
  ): Promise<"queued" | "suppressed" | "not_failed">;
  abstract findSalesEmailSendRequest(
    id: string,
  ): Promise<SalesEmailSendRequestResult | null>;
  abstract queueSalesEmailComposition(input: {
    requestId: string;
    payloadHash: string;
    createdBy: string;
    initialSuppressed: number;
    sends: NewSalesEmailSend[];
  }): Promise<SalesEmailSendRequestResult>;
  abstract claimSalesEmailMessages(
    limit: number,
  ): Promise<ClaimedSalesEmailSend[]>;
  abstract setSalesEmailSendingBody(id: string, body: string): Promise<void>;
  abstract finishSalesEmailMessage(input: {
    id: string;
    status: "accepted" | "failed" | "unknown" | "stubbed";
    messageId?: string | null;
    error?: string | null;
  }): Promise<void>;
  abstract getSalesOverview(): Promise<SalesOverview>;
  abstract listLeads(): Promise<LeadRecord[]>;
  abstract findLead(id: string): Promise<LeadRecord | null>;
  /** Fails with "duplicate_request" or "unknown_reference" instead of throwing. */
  abstract createLead(
    input: Omit<
      LeadRecord,
      | "ownerName"
      | "customerCompanyName"
      | "campaignId"
      | "campaignName"
      | "updatedAt"
      | "stageChangedAt"
      | "createdAt"
    > & {
      /** Null when the assistant opened the lead itself. */
      createdBy: string | null;
    },
  ): Promise<LeadRecord | "duplicate_request" | "unknown_reference">;
  abstract saveLead(
    lead: LeadRecord,
  ): Promise<LeadRecord | "unknown_reference" | null>;
  abstract recordActivity(entry: ActivityEntry): Promise<void>;
  abstract listActivity(filter: ActivityFilter): Promise<ActivityRecord[]>;
  abstract getActiveCustomerCompanyIds(userId: string): Promise<string[]>;
  abstract listActiveCustomerMemberships(): Promise<
    ActiveCustomerMembershipRecord[]
  >;
  abstract listCustomerMemberships(
    userId: string,
  ): Promise<CustomerMembershipRecord[]>;
  abstract grantCustomerMembership(
    companyId: string,
    userId: string,
    grantedBy: string,
  ): Promise<CustomerMembershipRecord | "already_active">;
  abstract revokeCustomerMembership(
    companyId: string,
    userId: string,
    revokedBy: string,
  ): Promise<boolean>;
  abstract hasActiveSuperAdmin(): Promise<boolean>;
  abstract claimInitialSuperAdmin(userId: string): Promise<boolean>;
  /**
   * Keeps a browser's push subscription for a person. A browser's address is
   * unique, so signing in as someone else on it moves the subscription.
   */
  abstract savePushSubscription(input: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent: string | null;
  }): Promise<void>;
  /** Removes the person's own subscription for this browser; false when there was none. */
  abstract deletePushSubscription(
    userId: string,
    endpoint: string,
  ): Promise<boolean>;
  /** Removes a subscription the push service says is gone (HTTP 404 or 410). */
  abstract deleteExpiredPushSubscription(endpoint: string): Promise<void>;
  /**
   * The subscriptions of staff who still hold a role: those named in
   * `userIds`, and/or those holding one of `roles`. A suspended or removed
   * person has no active role, so is never returned.
   */
  abstract listPushSubscriptions(target: {
    userIds?: string[];
    roles?: StaffRoleKey[];
  }): Promise<PushSubscriptionRecord[]>;
  abstract getActiveStaffRoles(userId: string): Promise<StaffRoleKey[]>;
  abstract listStaffRoleAssignments(): Promise<StaffRoleAssignmentRecord[]>;
  abstract assignStaffRole(
    userId: string,
    roleKey: StaffRoleKey,
    assignedBy: string,
  ): Promise<
    StaffRoleAssignmentRecord | "super_admin_exists" | "already_active"
  >;
  abstract revokeStaffRole(
    userId: string,
    roleKey: StaffRoleKey,
    revokedBy: string,
  ): Promise<"revoked" | "not_found" | "last_super_admin">;
  /**
   * Before an account is deleted: removes its browser push subscriptions and
   * says whether anything else in the system records that person (jobs, notes,
   * invoices...). With history the account row must stay so it keeps its place.
   */
  abstract releaseStaffAccountForDeletion(
    userId: string,
  ): Promise<"no_history" | "has_history">;
}
