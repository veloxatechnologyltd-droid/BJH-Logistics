import type {
  InvoiceShipment,
  BankAccount,
  DocumentType,
  JobStatus,
  MilestoneDefinition,
  PartyRole,
  ReferenceKind,
  ServiceLine,
  HeldStaffRoleKey,
  TaskKind,
  ChargeKind,
  PaymentMethod,
  CorrespondenceChannel,
  CorrespondenceDirection,
  StockKind,
  TransportDocumentKind,
} from "@bjh/contracts";
import { staffRoleLabels } from "@bjh/contracts";
import { authenticatedFetch } from "../auth/authenticatedFetch";

export type Job = {
  id: string;
  fileNumber: string;
  /** What the customer types on the public site to follow this job. */
  trackingNumber: string;
  serviceLine: ServiceLine;
  customerCompanyId: string;
  customerCompanyName: string;
  quoteRequestId: string | null;
  quoteId: string | null;
  status: JobStatus;
  openedBy: string;
  openedAt: string;
  closedAt: string | null;
  vessel: string | null;
  portOfLoading: string | null;
  portOfDischarge: string | null;
  /** Shown on the client job report. */
  goodsDescription: string | null;
  remarks: string | null;
  /** YYYY-MM-DD. */
  expectedCompletionDate: string | null;
  /** The estimated departure, set by staff. */
  etdAt: string | null;
  /** On the jobs list: the newest ETA and, for staff, the lead's name. */
  currentEtaAt?: string | null;
  leadUserId?: string | null;
  leadName?: string | null;
};

/** Jobs list and board filters; each is optional and they combine. */
export type JobFilters = {
  status?: JobStatus[];
  serviceLine?: ServiceLine[];
  customerCompanyId?: string;
  assignedTo?: string;
  openedFrom?: string;
  openedTo?: string;
  etaFrom?: string;
  etaTo?: string;
  closedSince?: string;
  vessel?: string;
  /** Port of loading or of discharge. */
  port?: string;
};

/** Saves the vessel and ports; an empty value clears it. */
export const updateVoyage = (
  id: string,
  voyage: { vessel: string; portOfLoading: string; portOfDischarge: string },
) => send<Job>(`/${encodeURIComponent(id)}/voyage`, "PUT", voyage);

/** Saves what the client job report shows beyond the job's own fields; an empty value clears it. */
export const updateReportDetails = (
  id: string,
  details: {
    goodsDescription: string;
    remarks: string;
    expectedCompletionDate: string;
  },
) => send<Job>(`/${encodeURIComponent(id)}/report-details`, "PUT", details);

/** Saves the estimated departure (ISO date and time); an empty value clears it. */
export const updateEtd = (id: string, etdAt: string) =>
  send<Job>(`/${encodeURIComponent(id)}/etd`, "PUT", { etdAt });

export type JobReminder = {
  id: string;
  title: string;
  note: string | null;
  dueAt: string;
};

export const listJobReminders = (id: string) =>
  send<JobReminder[]>(`/${encodeURIComponent(id)}/reminders`, "GET");
export const addJobReminder = (
  id: string,
  input: { remindAt: string; note?: string },
) => send<JobReminder>(`/${encodeURIComponent(id)}/reminders`, "POST", input);

export type MilestoneEvent = {
  id: string;
  milestoneKey: string;
  occurredAt: string;
  recordedAt: string;
  recordedBy: string;
  source: "manual" | "system";
  note: string | null;
  correctionOf: string | null;
};

export type Timeline = {
  job: Job;
  template: MilestoneDefinition[];
  events: MilestoneEvent[];
};

export type StatusHistory = {
  job: Job;
  allowedNext: JobStatus[];
  history: Array<{
    id: string;
    fromStatus: JobStatus;
    toStatus: JobStatus;
    reason: string | null;
    changedBy: string;
    changedAt: string;
  }>;
};

export type Party = {
  id: string;
  role: PartyRole;
  name: string;
  details: string | null;
};

export type Reference = {
  id: string;
  kind: ReferenceKind;
  value: string;
  sealNumber: string | null;
  parentReferenceId: string | null;
};

export const serviceLineLabels: Record<ServiceLine, string> = {
  sea_import: "Sea import",
  sea_export: "Sea export",
  air_import: "Air import",
  air_export: "Air export",
  warehousing: "Warehousing",
  road_transport: "Road transport",
};

export const statusLabels: Record<JobStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  on_hold: "On hold",
  ready_to_close: "Ready to close",
  closed: "Closed",
  cancelled: "Cancelled",
};

const apiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:3001/api";
const jobsUrl = `${apiBaseUrl.replace(/\/$/, "")}/v1/jobs`;

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string | string[];
    } | null;
    const message = Array.isArray(body?.message)
      ? body.message.join(", ")
      : body?.message;
    throw new Error(message ?? "The request could not be completed");
  }
  return (await response.json()) as T;
}

function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  return authenticatedFetch(`${jobsUrl}${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((response) => readResponse<T>(response));
}

export function listJobs(search: string, filters: JobFilters = {}) {
  const query = new URLSearchParams({ search });
  for (const [key, value] of Object.entries(filters)) {
    const text = Array.isArray(value) ? value.join(",") : value;
    if (text) query.set(key, text);
  }
  return send<Job[]>(`?${query}`, "GET");
}
export const createJob = (input: {
  customerCompanyId: string;
  serviceLine: ServiceLine;
}) => send<Job>("", "POST", input);
export const getTimeline = (id: string) =>
  send<Timeline>(`/${encodeURIComponent(id)}/milestones`, "GET");
export const recordMilestone = (
  id: string,
  input: {
    milestoneKey: string;
    occurredAt?: string;
    note?: string;
    correctionOf?: string;
  },
) =>
  send<MilestoneEvent>(`/${encodeURIComponent(id)}/milestones`, "POST", input);
export const getStatusHistory = (id: string) =>
  send<StatusHistory>(`/${encodeURIComponent(id)}/status-history`, "GET");
export const changeStatus = (
  id: string,
  input: { status: JobStatus; reason?: string },
) => send<Job>(`/${encodeURIComponent(id)}/status`, "POST", input);
export const listParties = (id: string) =>
  send<Party[]>(`/${encodeURIComponent(id)}/parties`, "GET");
export const addParty = (
  id: string,
  input: { role: PartyRole; name: string; details?: string },
) => send<Party>(`/${encodeURIComponent(id)}/parties`, "POST", input);
export const removeParty = (id: string, partyId: string) =>
  send<unknown>(
    `/${encodeURIComponent(id)}/parties/${encodeURIComponent(partyId)}`,
    "DELETE",
  );
export const listReferences = (id: string) =>
  send<Reference[]>(`/${encodeURIComponent(id)}/references`, "GET");
export const addReference = (
  id: string,
  input: {
    kind: ReferenceKind;
    value: string;
    sealNumber?: string;
    parentReferenceId?: string;
  },
) => send<Reference>(`/${encodeURIComponent(id)}/references`, "POST", input);
export const removeReference = (id: string, referenceId: string) =>
  send<unknown>(
    `/${encodeURIComponent(id)}/references/${encodeURIComponent(referenceId)}`,
    "DELETE",
  );

export type JobDocument = {
  id: string;
  documentType: DocumentType;
  createdAt: string;
  versions: Array<{
    versionNumber: number;
    filename: string;
    contentType: string;
    sizeBytes: number;
    uploadedAt: string;
  }>;
};

export type DownloadLink = {
  url: string;
  expiresInSeconds: number;
  filename: string;
};

export const listDocuments = (id: string) =>
  send<JobDocument[]>(`/${encodeURIComponent(id)}/documents`, "GET");

export async function uploadDocument(
  id: string,
  input: { file: File; documentType: DocumentType; documentId?: string },
): Promise<JobDocument> {
  const form = new FormData();
  form.append("documentType", input.documentType);
  if (input.documentId) form.append("documentId", input.documentId);
  form.append("file", input.file);
  // No content-type header: the browser adds the multipart boundary.
  return readResponse<JobDocument>(
    await authenticatedFetch(`${jobsUrl}/${encodeURIComponent(id)}/documents`, {
      method: "POST",
      body: form,
    }),
  );
}

export const getDownloadLink = (
  id: string,
  documentId: string,
  versionNumber: number,
) =>
  send<DownloadLink>(
    `/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}/download?version=${versionNumber}`,
    "GET",
  );

export type EtaEvent = {
  id: string;
  etaAt: string;
  source: string;
  note: string | null;
  recordedAt: string;
  recordedBy: string;
  correctionOf: string | null;
};

export type Eta = { current: EtaEvent | null; history: EtaEvent[] };

export const getEta = (id: string) =>
  send<Eta>(`/${encodeURIComponent(id)}/eta`, "GET");
export const recordEta = (
  id: string,
  input: {
    etaAt: string;
    source: string;
    note?: string;
    correctionOf?: string;
  },
) => send<EtaEvent>(`/${encodeURIComponent(id)}/eta`, "POST", input);

export type JobTask = {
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
  assignedUserName: string | null;
  assignedRole: HeldStaffRoleKey | null;
  dueDate: string | null;
  status: "open" | "done";
  completedAt: string | null;
  completionNote: string | null;
};

export const taskKindLabels: Record<TaskKind, string> = {
  task: "Task",
  missing_documents: "Missing documents",
  damage: "Damage",
  delay: "Delay",
  other: "Other",
};

export const roleLabels = staffRoleLabels;

/** The job checklist (staff only): the sheet's sections and each item's state. */
export type ChecklistStatus = "open" | "done" | "not_needed";
export type JobChecklist = {
  sections: {
    title: string;
    items: {
      key: string;
      label: string;
      status: ChecklistStatus;
      updatedAt: string | null;
      updatedByName: string | null;
    }[];
  }[];
};
export const getJobChecklist = (id: string) =>
  send<JobChecklist>(`/${encodeURIComponent(id)}/checklist`, "GET");
export const setJobChecklistItem = (
  id: string,
  key: string,
  status: ChecklistStatus,
) =>
  send<JobChecklist>(
    `/${encodeURIComponent(id)}/checklist/${encodeURIComponent(key)}`,
    "PUT",
    { status },
  );

export const listJobTasks = (id: string) =>
  send<JobTask[]>(`/${encodeURIComponent(id)}/tasks`, "GET");
export const createJobTask = (
  id: string,
  input: {
    kind: TaskKind;
    title: string;
    details?: string;
    assignedUserId: string;
    dueDate?: string;
    remindAt?: string;
  },
) => send<JobTask>(`/${encodeURIComponent(id)}/tasks`, "POST", input);
export const completeJobTask = (id: string, taskId: string, note?: string) =>
  send<JobTask>(
    `/${encodeURIComponent(id)}/tasks/${encodeURIComponent(taskId)}/complete`,
    "POST",
    { note },
  );
export const listTasks = (
  assignedRole: string,
  status: "open" | "all",
  assignedUserId = "",
) =>
  authenticatedFetch(
    `${apiBaseUrl.replace(/\/$/, "")}/v1/tasks?${new URLSearchParams({
      ...(assignedRole ? { assignedRole } : {}),
      ...(assignedUserId ? { assignedUserId } : {}),
      status,
    })}`,
  ).then((response) => readResponse<JobTask[]>(response));

/** A to-do that belongs to no job, for one named person. */
export const createTodo = (input: {
  title: string;
  details?: string;
  assignedUserId: string;
  dueDate?: string;
  remindAt?: string;
}) =>
  authenticatedFetch(`${apiBaseUrl.replace(/\/$/, "")}/v1/tasks`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  }).then((response) => readResponse<JobTask>(response));
export const completeTodo = (taskId: string, note?: string) =>
  authenticatedFetch(
    `${apiBaseUrl.replace(/\/$/, "")}/v1/tasks/${encodeURIComponent(taskId)}/complete`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ note }),
    },
  ).then((response) => readResponse<JobTask>(response));

export type ChargeActual = {
  id: string;
  amountMinor: number;
  currency: string;
  exchangeRate: string | null;
  convertedMinor: number | null;
  rateNote: string | null;
  supplierDocumentId: string | null;
  note: string | null;
  recordedAt: string;
};

export type JobCharge = {
  id: string;
  kind: ChargeKind;
  description: string;
  currency: string;
  quantity: number;
  unitQuotedMinor: number | null;
  quoteContainerSize: string | null;
  quotedTotalMinor: number | null;
  currentActual: ChargeActual | null;
  actuals: ChargeActual[];
  varianceMinor: number | null;
  evidenceMissing: boolean;
};

export type ChargeTotals = {
  currency: string;
  quotedMinor: number;
  actualMinor: number;
  chargesWithoutActual: number;
  disbursementsWithoutEvidence: number;
};

export const listCharges = (id: string) =>
  send<{ charges: JobCharge[]; totals: ChargeTotals[] }>(
    `/${encodeURIComponent(id)}/charges`,
    "GET",
  );
export const addCharge = (
  id: string,
  input: {
    kind: ChargeKind;
    description: string;
    currency: string;
    quantity?: number;
    unitQuotedMinor?: number;
  },
) => send<JobCharge>(`/${encodeURIComponent(id)}/charges`, "POST", input);
export const removeCharge = (id: string, chargeId: string) =>
  send<unknown>(
    `/${encodeURIComponent(id)}/charges/${encodeURIComponent(chargeId)}`,
    "DELETE",
  );
export const importCharges = (
  id: string,
  containerSize?: string,
  quantity = 1,
) =>
  send<{ created: JobCharge[]; skipped: number }>(
    `/${encodeURIComponent(id)}/charges/import-from-quote`,
    "POST",
    { containerSize, quantity },
  );
export const recordActual = (
  id: string,
  chargeId: string,
  input: {
    amountMinor: number;
    currency: string;
    exchangeRate?: string;
    rateNote?: string;
    supplierDocumentId?: string;
    note?: string;
    correctionOf?: string;
  },
) =>
  send<ChargeActual>(
    `/${encodeURIComponent(id)}/charges/${encodeURIComponent(chargeId)}/actuals`,
    "POST",
    input,
  );

export type InvoiceLine = {
  description: string;
  amountMinor: number;
  /** Set together when the amount is a quantity times a unit price. */
  quantity?: number | null;
  unitAmountMinor?: number | null;
  taxable: boolean;
};

export type InvoicePayment = {
  id: string;
  receiptNumber: string | null;
  amountMinor: number;
  receivedOn: string;
  method: PaymentMethod;
  reference: string | null;
  evidenceDocumentId: string | null;
  note: string | null;
  recordedAt: string;
  reversal: { reason: string; reversedAt: string } | null;
};

export type Invoice = {
  id: string;
  /** Null for an invoice made for a client with no job. */
  jobId: string | null;
  customerCompanyId: string;
  /** The shipment details printed on the invoice, if any. */
  shipment: InvoiceShipment | null;
  invoiceNumber: string | null;
  status: "draft" | "issued" | "void";
  currency: string;
  lines: InvoiceLine[];
  dueDate: string | null;
  notes: string | null;
  bankAccounts: BankAccount[] | null;
  subtotalMinor: number;
  taxLines: Array<{
    name: string;
    rateBasisPoints: number;
    amountMinor: number;
  }>;
  taxTotalMinor: number;
  totalMinor: number;
  issuedAt: string | null;
  voidReason: string | null;
  /** How many times the issued invoice was edited; 0 when never. */
  revision: number;
  paidMinor: number;
  outstandingMinor: number;
  paymentStatus: "draft" | "void" | "unpaid" | "partial" | "paid";
  /** Staff only; customers see the balance but not the ledger. */
  payments?: InvoicePayment[];
  acceptance: InvoiceAcceptance | null;
};

export type InvoiceAcceptance = {
  acceptedAt: string;
  signatoryName: string;
  via: "staff" | "portal";
};

export type JobTeamMember = {
  id: string;
  userId: string;
  name: string | null;
  kind: "lead" | "assistant";
  assignedAt: string;
  overrideReason: string | null;
  removedAt: string | null;
};

export type JobTeam = {
  team: JobTeamMember[];
  history: JobTeamMember[];
  invoiceAccepted: boolean;
  /** Issued invoices by number and date only (no amounts), for recording acceptance. */
  invoices: Array<{
    id: string;
    invoiceNumber: string | null;
    issuedAt: string | null;
    acceptance: {
      signatoryName: string;
      acceptedAt: string;
      via: "staff" | "portal";
    } | null;
  }>;
  candidates: Array<{ userId: string; name: string | null }>;
};

export const getJobTeam = (id: string) =>
  send<JobTeam>(`/${encodeURIComponent(id)}/team`, "GET");
export const assignJobMember = (
  id: string,
  input: {
    userId: string;
    kind: "lead" | "assistant";
    overrideReason?: string;
  },
) => send<JobTeamMember>(`/${encodeURIComponent(id)}/team`, "POST", input);
export const removeJobMember = (id: string, assignmentId: string) =>
  send<JobTeamMember>(
    `/${encodeURIComponent(id)}/team/${encodeURIComponent(assignmentId)}`,
    "DELETE",
  );
export const acceptInvoice = (
  id: string,
  invoiceId: string,
  signatoryName: string,
) =>
  send<InvoiceAcceptance>(
    `/${encodeURIComponent(id)}/invoices/${encodeURIComponent(invoiceId)}/accept`,
    "POST",
    { signatoryName },
  );

/** What is sent for an invoice's shipment details: only the details filled in. */
export type InvoiceShipmentInput = Partial<
  Record<keyof InvoiceShipment, string>
>;

export type InvoiceDraftInput = {
  currency: string;
  shipment?: InvoiceShipmentInput | null;
  lines: InvoiceLine[];
  dueDate?: string;
  notes?: string;
  /** One of the Settings accounts; left out, the invoice uses the one in its currency. */
  bankAccountIds?: string[];
};

/**
 * Invoices are reached through a "home": a job's ID, or `clientHome(id)` for a
 * client's own invoices made without a job.
 */
export const clientHome = (companyId: string) => `company:${companyId}`;
/** The home of an invoice row: its job, else its client. */
export const invoiceHome = (row: {
  jobId: string | null;
  customerCompanyId: string;
}) => row.jobId ?? clientHome(row.customerCompanyId);
/** Finance's page for one invoice. */
export const financeInvoicePath = (row: {
  jobId: string | null;
  customerCompanyId: string;
  invoiceId: string;
}) =>
  row.jobId
    ? `/finance/jobs/${row.jobId}/invoices/${row.invoiceId}`
    : `/finance/clients/${row.customerCompanyId}/invoices/${row.invoiceId}`;
export const homeCompanyId = (home: string) =>
  home.startsWith("company:") ? home.slice("company:".length) : null;
const invoicesPath = (home: string) => {
  const companyId = homeCompanyId(home);
  return companyId
    ? `/companies/${encodeURIComponent(companyId)}/invoices`
    : `/jobs/${encodeURIComponent(home)}/invoices`;
};

export const listInvoices = (id: string) =>
  sendApi<Invoice[]>(invoicesPath(id), "GET");
export const createInvoice = (id: string, input: InvoiceDraftInput) =>
  sendApi<Invoice>(invoicesPath(id), "POST", input);
/** A job charge an invoice started from charges did not include, and why. */
export interface ChargeLeftOut {
  description: string;
  reason: "no_amount" | "other_currency";
  currency?: string;
}

export const createInvoiceFromCharges = (
  id: string,
  input: {
    currency: string;
    dueDate?: string;
    notes?: string;
    bankAccountIds?: string[];
    shipment?: InvoiceShipmentInput | null;
  },
) =>
  send<{ invoice: Invoice; skipped: number; leftOut: ChargeLeftOut[] }>(
    `/${encodeURIComponent(id)}/invoices/from-charges`,
    "POST",
    input,
  );
export const updateInvoice = (
  id: string,
  invoiceId: string,
  input: InvoiceDraftInput,
) =>
  sendApi<Invoice>(
    `${invoicesPath(id)}/${encodeURIComponent(invoiceId)}`,
    "PUT",
    input,
  );
export const issueInvoice = (id: string, invoiceId: string) =>
  sendApi<Invoice>(
    `${invoicesPath(id)}/${encodeURIComponent(invoiceId)}/issue`,
    "POST",
    {},
  );
export const voidInvoice = (id: string, invoiceId: string, reason: string) =>
  sendApi<Invoice>(
    `${invoicesPath(id)}/${encodeURIComponent(invoiceId)}/void`,
    "POST",
    { reason },
  );
export const recordInvoicePayment = (
  id: string,
  invoiceId: string,
  input: {
    amountMinor: number;
    receivedOn: string;
    method: PaymentMethod;
    reference?: string;
    evidenceDocumentId?: string;
    note?: string;
  },
) =>
  sendApi<InvoicePayment>(
    `${invoicesPath(id)}/${encodeURIComponent(invoiceId)}/payments`,
    "POST",
    input,
  );
export const reverseInvoicePayment = (
  id: string,
  invoiceId: string,
  paymentId: string,
  reason: string,
) =>
  sendApi<InvoicePayment>(
    `${invoicesPath(id)}/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(paymentId)}/reverse`,
    "POST",
    { reason },
  );
export async function fetchInvoicePdf(
  id: string,
  invoiceId: string,
): Promise<Blob> {
  const response = await authenticatedFetch(
    `${apiRoot}${invoicesPath(id)}/${encodeURIComponent(invoiceId)}/pdf`,
  );
  if (!response.ok) throw new Error("The invoice could not be created");
  return response.blob();
}

export async function fetchReceiptPdf(
  id: string,
  invoiceId: string,
  paymentId: string,
): Promise<Blob> {
  const response = await authenticatedFetch(
    `${apiRoot}${invoicesPath(id)}/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(paymentId)}/receipt`,
  );
  if (!response.ok) throw new Error("The receipt could not be created");
  return response.blob();
}

export type CorrespondenceEntry = {
  id: string;
  channel: CorrespondenceChannel;
  direction: CorrespondenceDirection;
  occurredAt: string;
  counterparty: string | null;
  subject: string | null;
  body: string;
  documentId: string | null;
  recordedAt: string;
};

export const listCorrespondence = (id: string) =>
  send<CorrespondenceEntry[]>(
    `/${encodeURIComponent(id)}/correspondence`,
    "GET",
  );
export const addCorrespondence = (
  id: string,
  input: {
    channel: CorrespondenceChannel;
    direction: CorrespondenceDirection;
    occurredAt?: string;
    counterparty?: string;
    subject?: string;
    body: string;
    documentId?: string;
  },
) =>
  send<CorrespondenceEntry>(
    `/${encodeURIComponent(id)}/correspondence`,
    "POST",
    input,
  );

export type WarehouseLocation = {
  id: string;
  name: string;
  deactivatedAt: string | null;
};

export type StockMovement = {
  id: string;
  locationId: string;
  locationName: string;
  kind: StockKind;
  item: string;
  unit: string;
  quantity: number;
  conditionNotes: string | null;
  reference: string | null;
  occurredAt: string;
};

export type StockBalance = {
  jobId: string;
  fileNumber: string;
  customerCompanyId: string;
  customerCompanyName: string;
  locationId: string;
  locationName: string;
  item: string;
  unit: string;
  balance: number;
};

const apiRoot = `${apiBaseUrl.replace(/\/$/, "")}/v1`;

async function sendApi<T>(
  path: string,
  method: string,
  body?: unknown,
): Promise<T> {
  return authenticatedFetch(`${apiRoot}${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((response) => readResponse<T>(response));
}

export const listLocations = () =>
  sendApi<WarehouseLocation[]>("/warehouse/locations", "GET");
export const addLocation = (name: string) =>
  sendApi<WarehouseLocation>("/warehouse/locations", "POST", { name });
export const setLocationActive = (id: string, active: boolean) =>
  sendApi<WarehouseLocation>(
    `/warehouse/locations/${encodeURIComponent(id)}/active`,
    "POST",
    { active },
  );
export const getJobStock = (id: string) =>
  send<{ movements: StockMovement[]; balances: StockBalance[] }>(
    `/${encodeURIComponent(id)}/stock`,
    "GET",
  );
export const addStockMovement = (
  id: string,
  input: {
    locationId: string;
    kind: StockKind;
    item: string;
    unit?: string;
    quantity: number;
    conditionNotes?: string;
    reference?: string;
    occurredAt?: string;
  },
) => send<StockMovement>(`/${encodeURIComponent(id)}/stock`, "POST", input);
export const getStockReport = (asOf: string, companyId: string) => {
  const query = new URLSearchParams();
  if (asOf) query.set("asOf", asOf);
  if (companyId) query.set("companyId", companyId);
  return sendApi<{ asOf: string | null; balances: StockBalance[] }>(
    `/stock/report${query.size > 0 ? `?${query}` : ""}`,
    "GET",
  );
};

export type NotificationDelivery = {
  id: string;
  channel: "email" | "sms";
  contactName: string | null;
  recipient: string | null;
  status: "pending" | "sent" | "failed" | "skipped";
  attempts: number;
  lastError: string | null;
  provider: string | null;
  sentAt: string | null;
};

export type JobNotification = {
  id: string;
  event: string;
  subject: string;
  body: string;
  smsText: string;
  linkUrl: string | null;
  createdAt: string;
  deliveries: NotificationDelivery[];
};

export const listJobNotifications = (id: string) =>
  send<JobNotification[]>(`/${encodeURIComponent(id)}/notifications`, "GET");
export const sendJobMessage = (
  id: string,
  input: { subject?: string; body: string },
) =>
  send<JobNotification>(`/${encodeURIComponent(id)}/messages`, "POST", input);
/** The AI drafts a message about this job; nothing is sent. */
export const draftJobMessage = (id: string, instruction: string) =>
  send<{ subject: string; body: string }>(
    `/${encodeURIComponent(id)}/messages/draft`,
    "POST",
    { instruction },
  );

export type ExtractionField = {
  key: string;
  label: string;
  /** The reference or party name; for "eta", an ISO date and time. */
  value: string;
  sealNumber: string | null;
  /** A party's address and contact lines. */
  details?: string | null;
  evidence: string;
};

export type Extraction = {
  id: string;
  documentId: string;
  versionNumber: number;
  filename: string | null;
  textFound: boolean;
  /** The AI model that read the document; null when the PDF's text was read. */
  readBy: string | null;
  fields: ExtractionField[];
  status: "draft" | "approved" | "rejected";
  applied: Array<{
    index: number;
    key: string;
    value: string;
    result: string;
  }> | null;
  createdAt: string;
};

export const listExtractions = (id: string) =>
  send<Extraction[]>(`/${encodeURIComponent(id)}/extractions`, "GET");
export const extractDocument = (id: string, documentId: string) =>
  send<Extraction>(
    `/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}/extract`,
    "POST",
  );
export const approveExtraction = (
  id: string,
  extractionId: string,
  fields: Array<{
    index: number;
    value: string;
    sealNumber?: string;
    details?: string;
  }>,
) =>
  send<Extraction>(
    `/${encodeURIComponent(id)}/extractions/${encodeURIComponent(extractionId)}/approve`,
    "POST",
    { fields },
  );
export const rejectExtraction = (id: string, extractionId: string) =>
  send<Extraction>(
    `/${encodeURIComponent(id)}/extractions/${encodeURIComponent(extractionId)}/reject`,
    "POST",
  );

export type TransportDocument = {
  id: string;
  kind: TransportDocumentKind;
  documentNumber: string | null;
  status: "draft" | "issued" | "void";
  fields: Record<string, string>;
  issuedAt: string | null;
  voidReason: string | null;
};

export const listTransportDocuments = (id: string) =>
  send<TransportDocument[]>(
    `/${encodeURIComponent(id)}/transport-documents`,
    "GET",
  );
export const prefillTransportDocument = (
  id: string,
  kind: TransportDocumentKind,
) =>
  send<{ documentNumber: string | null; fields: Record<string, string> }>(
    `/${encodeURIComponent(id)}/transport-documents/prefill?kind=${kind}`,
    "GET",
  );
export const createTransportDocument = (
  id: string,
  input: {
    kind: TransportDocumentKind;
    documentNumber?: string;
    fields: Record<string, string>;
  },
) =>
  send<TransportDocument>(
    `/${encodeURIComponent(id)}/transport-documents`,
    "POST",
    input,
  );
export const updateTransportDocument = (
  id: string,
  documentId: string,
  input: { documentNumber?: string; fields: Record<string, string> },
) =>
  send<TransportDocument>(
    `/${encodeURIComponent(id)}/transport-documents/${encodeURIComponent(documentId)}`,
    "PUT",
    input,
  );
export const issueTransportDocument = (id: string, documentId: string) =>
  send<TransportDocument>(
    `/${encodeURIComponent(id)}/transport-documents/${encodeURIComponent(documentId)}/issue`,
    "POST",
    {},
  );
export const voidTransportDocument = (
  id: string,
  documentId: string,
  reason: string,
) =>
  send<TransportDocument>(
    `/${encodeURIComponent(id)}/transport-documents/${encodeURIComponent(documentId)}/void`,
    "POST",
    { reason },
  );
export type ShippingDocument = {
  kind: TransportDocumentKind | "waybill";
  id: string;
  jobId: string;
  fileNumber: string;
  serviceLine: ServiceLine;
  customerCompanyName: string;
  number: string | null;
  status: "draft" | "issued" | "void" | "dispatched" | "delivered";
  date: string;
};

export const listShippingDocuments = () =>
  sendApi<ShippingDocument[]>("/shipping-documents", "GET");

export async function fetchTransportDocumentPdf(
  id: string,
  documentId: string,
): Promise<Blob> {
  const response = await authenticatedFetch(
    `${jobsUrl}/${encodeURIComponent(id)}/transport-documents/${encodeURIComponent(documentId)}/pdf`,
  );
  if (!response.ok) throw new Error("The document could not be created");
  return response.blob();
}

export type OutstandingInvoice = {
  invoiceId: string;
  invoiceNumber: string;
  /** Null for an invoice made for a client with no job. */
  jobId: string | null;
  fileNumber: string | null;
  customerCompanyId: string;
  customerCompanyName: string;
  currency: string;
  totalMinor: number;
  outstandingMinor: number;
  dueDate: string | null;
  overdue: boolean;
  daysOverdue: number;
};

export type FinanceSummary = {
  jobs: Array<{
    jobId: string;
    fileNumber: string;
    customerCompanyName: string;
    currency: string;
    invoicedMinor: number;
    receivedMinor: number;
    owingMinor: number;
    costMinor: number;
    /** Null unless the job has both an invoice and a cost in this currency. */
    marginMinor: number | null;
  }>;
  totals: Array<{
    currency: string;
    invoicedMinor: number;
    receivedMinor: number;
    owingMinor: number;
    costMinor: number;
  }>;
  /** Last six calendar months, oldest first; absent from an API older than the trend. */
  trend?: {
    months: string[];
    rows: Array<{
      month: string;
      currency: string;
      customerCompanyName: string;
      invoicedMinor: number;
      receivedMinor: number;
    }>;
  };
  /** Business expenses (not voided) per currency; payroll only for the super admin. */
  expenses?: {
    totals: Array<{ currency: string; amountMinor: number }>;
    /** Per month over the trend's months; absent from an older API. */
    months?: Array<{ month: string; currency: string; amountMinor: number }>;
    includesPayroll: boolean;
  };
};

export const getFinanceSummary = () =>
  sendApi<FinanceSummary>("/finance/summary", "GET");

export type Statement = {
  company: { id: string; name: string; customerNumber: string | null };
  from: string | null;
  to: string | null;
  serviceLine: ServiceLine | null;
  generatedOn: string;
  sections: Array<{
    currency: string;
    openingMinor: number;
    lines: Array<{
      date: string;
      kind: "invoice" | "payment";
      reference: string;
      debitMinor: number;
      creditMinor: number;
      balanceMinor: number;
    }>;
    debitMinor: number;
    creditMinor: number;
    closingMinor: number;
  }>;
};

const statementPath = (
  path: string,
  companyId: string,
  from: string,
  to: string,
  serviceLine: ServiceLine | "",
) => {
  const query = new URLSearchParams({ companyId });
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  if (serviceLine) query.set("serviceLine", serviceLine);
  return `/finance/statements${path}?${query}`;
};

export const getStatement = (
  companyId: string,
  from: string,
  to: string,
  serviceLine: ServiceLine | "",
) =>
  sendApi<Statement>(
    statementPath("", companyId, from, to, serviceLine),
    "GET",
  );

export async function fetchStatementPdf(
  companyId: string,
  from: string,
  to: string,
  serviceLine: ServiceLine | "",
): Promise<Blob> {
  const response = await authenticatedFetch(
    `${apiRoot}${statementPath("/pdf", companyId, from, to, serviceLine)}`,
  );
  if (!response.ok) throw new Error("The statement could not be created");
  return response.blob();
}

/** A customer's job report PDF: their jobs (all, or those chosen) in detail, with invoices and balances. */
export async function fetchJobReportPdf(
  companyId: string,
  jobIds: string[],
): Promise<Blob> {
  const query = new URLSearchParams({ companyId });
  if (jobIds.length > 0) query.set("jobIds", jobIds.join(","));
  const response = await authenticatedFetch(
    `${apiRoot}/finance/job-reports/pdf?${query.toString()}`,
  );
  if (!response.ok) throw new Error("The job report could not be created");
  return response.blob();
}

/** Which jobs a client job report covers when none are ticked. */
export type ClientJobReportInclude = "ongoing" | "completed" | "all";

/** A customer's jobs, one line each, as a status update for the client (no money). */
export async function fetchClientJobReportPdf(
  companyId: string,
  options: {
    jobIds: string[];
    include: ClientJobReportInclude;
    from: string;
    to: string;
  },
): Promise<Blob> {
  const query = new URLSearchParams({ companyId, include: options.include });
  if (options.jobIds.length > 0) query.set("jobIds", options.jobIds.join(","));
  if (options.from) query.set("from", options.from);
  if (options.to) query.set("to", options.to);
  const response = await authenticatedFetch(
    `${apiRoot}/client-job-reports/pdf?${query.toString()}`,
  );
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: unknown;
    } | null;
    throw new Error(
      typeof body?.message === "string"
        ? body.message
        : "The client job report could not be created",
    );
  }
  return response.blob();
}

/** One of the Reports page's PDF reports; the options only narrow the shipment update. */
export async function fetchReportPdf(
  type: string,
  from: string,
  to: string,
  options: { serviceLine?: string; companyId?: string } = {},
): Promise<Blob> {
  const query = new URLSearchParams({ type, from, to });
  if (options.serviceLine) query.set("serviceLine", options.serviceLine);
  if (options.companyId) query.set("companyId", options.companyId);
  const response = await authenticatedFetch(
    `${apiRoot}/reports/pdf?${query.toString()}`,
  );
  // Throws the API's own reason, such as "This report is for finance staff".
  if (!response.ok) await readResponse(response);
  return response.blob();
}

/** Emails the job report PDF to the customer's contacts. */
export const sendJobReport = (companyId: string, jobIds: string[]) =>
  sendApi<{ queued: boolean }>("/finance/job-reports/send", "POST", {
    companyId,
    ...(jobIds.length > 0 ? { jobIds: jobIds.join(",") } : {}),
  });

/** Money a customer paid that is not set against an invoice: credit on their account. */
export type CustomerCredit = {
  id: string;
  companyId: string;
  companyName: string;
  currency: string;
  amountMinor: number;
  appliedMinor: number;
  availableMinor: number;
  receivedOn: string;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  receiptNumber: string;
  reversal: { reason: string; reversedAt: string } | null;
};

export type PaymentBatch = {
  payments: InvoicePayment[];
  /** What was left over, kept as credit on the account. */
  credit: CustomerCredit | null;
  totalMinor: number;
  currency: string;
};

/**
 * One customer payment of any amount, saved all or nothing: set against any of
 * their invoices, with the rest (or all of it, with no invoice) kept as credit.
 */
export const recordPayments = (input: {
  companyId?: string;
  currency?: string;
  totalMinor?: number;
  receivedOn: string;
  method: PaymentMethod;
  reference?: string;
  note?: string;
  allocations: Array<{ invoiceId: string; amountMinor: number }>;
}) => sendApi<PaymentBatch>("/payments", "POST", input);

export const listCredits = (companyId = "") =>
  sendApi<CustomerCredit[]>(
    `/credits${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ""}`,
    "GET",
  );

export const applyCredit = (
  creditId: string,
  allocations: Array<{ invoiceId: string; amountMinor: number }>,
) =>
  sendApi<CustomerCredit>(
    `/credits/${encodeURIComponent(creditId)}/apply`,
    "POST",
    { allocations },
  );

export const reverseCredit = (creditId: string, reason: string) =>
  sendApi<CustomerCredit>(
    `/credits/${encodeURIComponent(creditId)}/reverse`,
    "POST",
    { reason },
  );

export async function fetchCreditReceiptPdf(creditId: string): Promise<Blob> {
  const response = await authenticatedFetch(
    `${apiRoot}/credits/${encodeURIComponent(creditId)}/receipt`,
  );
  if (!response.ok) throw new Error("The receipt could not be created");
  return response.blob();
}

export const getOutstandingInvoices = (companyId: string) =>
  sendApi<{
    invoices: OutstandingInvoice[];
    totals: Array<{
      currency: string;
      outstandingMinor: number;
      overdueMinor: number;
    }>;
  }>(
    `/invoices/outstanding${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ""}`,
    "GET",
  );

/** One invoice of any status on Finance's invoice list. */
export type InvoiceRegisterRow = {
  invoiceId: string;
  invoiceNumber: string | null;
  status: "draft" | "issued" | "void";
  paymentStatus: Invoice["paymentStatus"];
  jobId: string | null;
  fileNumber: string | null;
  customerCompanyId: string;
  customerCompanyName: string;
  currency: string;
  totalMinor: number;
  paidMinor: number;
  outstandingMinor: number;
  dueDate: string | null;
  overdue: boolean;
  createdAt: string;
  issuedAt: string | null;
};

/** Every invoice, drafts to paid: finance staff only. */
export const listAllInvoices = (companyId: string) =>
  sendApi<InvoiceRegisterRow[]>(
    `/invoices${companyId ? `?companyId=${encodeURIComponent(companyId)}` : ""}`,
    "GET",
  );

export type Receipt = {
  paymentId: string;
  invoiceId: string;
  /** Null for an invoice made for a client with no job. */
  jobId: string | null;
  fileNumber: string | null;
  customerCompanyId: string;
  customerCompanyName: string;
  invoiceNumber: string;
  receiptNumber: string;
  /** Shared by the invoices one payment settled: they share one receipt. */
  batchId: string | null;
  currency: string;
  amountMinor: number;
  receivedOn: string;
  method: PaymentMethod;
  /** Staff only; null for customers. */
  reference: string | null;
  reversed: boolean;
};

export const listReceipts = () => sendApi<Receipt[]>("/receipts", "GET");

/** One PDF adding up a customer's payments; each keeps its own receipt. */
export async function fetchPaymentSummaryPdf(query: {
  companyId: string;
  from: string;
  to: string;
  method: string;
}): Promise<Blob> {
  const params = new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== ""),
  );
  const response = await authenticatedFetch(
    `${apiRoot}/receipts/summary?${params}`,
  );
  if (!response.ok) throw new Error("The payment summary could not be created");
  return response.blob();
}

/** Issues several drafts of one client together; the client gets one message. */
export const issueInvoices = (companyId: string, invoiceIds: string[]) =>
  sendApi<Invoice[]>("/invoices/issue", "POST", { companyId, invoiceIds });

/** Emails the client their issued invoices still owing, in one PDF. */
export const sendInvoiceSummary = (companyId: string) =>
  sendApi<{ queued: boolean }>(
    `/invoices/summary/send?companyId=${encodeURIComponent(companyId)}`,
    "POST",
  );

/** Emails the customer their payment summary, with the page's filters. */
export const sendPaymentSummary = (query: {
  companyId: string;
  from: string;
  to: string;
  method: string;
}) =>
  sendApi<{ queued: boolean }>(
    `/receipts/summary/send?${new URLSearchParams(
      Object.entries(query).filter(([, value]) => value !== ""),
    )}`,
    "POST",
  );

/** A client's invoices in one PDF: a summary, then each invoice in full. */
export async function fetchInvoiceSummaryPdf(
  companyId: string,
  invoiceIds: string[],
): Promise<Blob> {
  const params = new URLSearchParams({
    companyId,
    invoiceIds: invoiceIds.join(","),
  });
  const response = await authenticatedFetch(
    `${apiRoot}/invoices/summary?${params}`,
  );
  if (!response.ok) throw new Error("The invoice summary could not be created");
  return response.blob();
}

/** Emails the receipt, PDF attached, to the client's contacts. */
export const sendReceipt = (id: string, invoiceId: string, paymentId: string) =>
  sendApi<{ queued: boolean }>(
    `${invoicesPath(id)}/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(paymentId)}/receipt/send`,
    "POST",
  );

/** One unfinished job's checklist progress (the Checklists page). */
export type ChecklistProgress = {
  jobId: string;
  fileNumber: string;
  customerCompanyName: string | null;
  serviceLine: ServiceLine;
  total: number;
  done: number;
  notNeeded: number;
};
export const listChecklists = () =>
  sendApi<ChecklistProgress[]>("/checklists", "GET");
