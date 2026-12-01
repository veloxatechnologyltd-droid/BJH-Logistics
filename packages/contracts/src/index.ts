import { z } from "zod";

// The staff app runs in browsers under a Content Security Policy that forbids
// `eval`. Zod would probe `new Function` to compile faster parsers, and a strict
// policy reports that probe as a violation on every page. In a browser (never in
// the API) skip it. This must come before any schema is built (audit S10).
if (typeof window !== "undefined") z.config({ jitless: true });

export const departmentRoleKeys = [
  "import_rep",
  "export_rep",
  "customer_service_rep",
  "sales_rep",
  "finance_rep",
] as const;
export const staffRoleKeys = ["super_admin", ...departmentRoleKeys] as const;

export type StaffRoleKey = (typeof staffRoleKeys)[number];

/**
 * The roles used before 2026-11-01, one per mode and direction. Production
 * accounts may still hold them until the conversion migration runs, so they are
 * honoured when read but can no longer be assigned.
 */
export const legacyStaffRoleKeys = [
  "air_import_rep",
  "air_export_rep",
  "sea_import_rep",
  "sea_export_rep",
] as const;
export type LegacyStaffRoleKey = (typeof legacyStaffRoleKeys)[number];
/** A role an account may hold today: a current one or a not-yet-converted legacy one. */
export type HeldStaffRoleKey = StaffRoleKey | LegacyStaffRoleKey;

export const legacyRoleReplacement: Record<LegacyStaffRoleKey, StaffRoleKey> = {
  air_import_rep: "import_rep",
  sea_import_rep: "import_rep",
  air_export_rep: "export_rep",
  sea_export_rep: "export_rep",
};

export const staffRoleLabels: Record<HeldStaffRoleKey, string> = {
  super_admin: "Super admin",
  import_rep: "Import rep",
  export_rep: "Export rep",
  customer_service_rep: "Customer service",
  sales_rep: "Sales",
  finance_rep: "Finance",
  air_import_rep: "Air import (old role)",
  air_export_rep: "Air export (old role)",
  sea_import_rep: "Sea import (old role)",
  sea_export_rep: "Sea export (old role)",
};

export const serviceLineKeys = [
  "sea_import",
  "sea_export",
  "air_import",
  "air_export",
  "warehousing",
  "road_transport",
] as const;
export type ServiceLine = (typeof serviceLineKeys)[number];

/** Warehousing and road transport have no department of their own: any rep works them. */
const sharedServiceLines: ServiceLine[] = ["warehousing", "road_transport"];

const roleServiceLines: Record<
  Exclude<HeldStaffRoleKey, "super_admin">,
  readonly ServiceLine[]
> = {
  import_rep: ["sea_import", "air_import"],
  export_rep: ["sea_export", "air_export"],
  // Customer service faces the client on every job; sales and finance see the rest.
  customer_service_rep: serviceLineKeys,
  sales_rep: serviceLineKeys,
  finance_rep: serviceLineKeys,
  air_import_rep: ["air_import"],
  air_export_rep: ["air_export"],
  sea_import_rep: ["sea_import"],
  sea_export_rep: ["sea_export"],
};

/** Service lines the given roles work on; `super_admin` alone maps to none (it sees all). */
export function serviceLinesForRoles(
  roles: readonly HeldStaffRoleKey[],
): ServiceLine[] {
  const lines = new Set<ServiceLine>();
  for (const role of roles) {
    if (role === "super_admin") continue;
    for (const line of roleServiceLines[role] ?? []) lines.add(line);
    for (const line of sharedServiceLines) lines.add(line);
  }
  return serviceLineKeys.filter((line) => lines.has(line));
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID_PATTERN.test(value);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trimmed, required text of 1..max characters, with the API's error wording. */
function requiredText(field: string, maximumLength: number) {
  return z
    .string({ error: `${field} is required` })
    .transform((value) => value.trim())
    .refine((value) => value.length >= 1 && value.length <= maximumLength, {
      error: `${field} must contain 1 to ${maximumLength} characters`,
    });
}

const emailField = requiredText("email", 254).refine(
  (value) => EMAIL_PATTERN.test(value),
  { error: "email must be a valid email address" },
);

const objectError = (message: string) => ({ error: message });

const optionalText = (field: string, maximumLength: number) =>
  z
    .string({ error: `${field} must be text` })
    .transform((value) => value.trim())
    .refine((value) => value.length <= maximumLength, {
      error: `${field} must be at most ${maximumLength} characters`,
    })
    .nullish()
    .transform((value) => value || null);

/** A phone number people can type: digits with an optional +, spaces, dashes and brackets. */
const phoneField = z
  .string({ error: "phone must be text" })
  .transform((value) => value.trim())
  .refine((value) => value === "" || /^\+?[0-9][0-9 ()-]{4,38}$/.test(value), {
    error:
      "phone must be a phone number such as 024 405 8592 or +233 24 405 8592",
  })
  .nullish()
  .transform((value) => value || null);

export const customerInputSchema = z.object(
  {
    companyName: requiredText("companyName", 160),
    tradingName: optionalText("tradingName", 160),
    registrationNumber: optionalText("registrationNumber", 120),
    taxNumber: optionalText("taxNumber", 120),
    companyPhone: phoneField,
    companyEmail: z
      .string({ error: "companyEmail must be text" })
      .transform((value) => value.trim())
      .refine((value) => value === "" || EMAIL_PATTERN.test(value), {
        error: "companyEmail must be a valid email address",
      })
      .nullish()
      .transform((value) => value || null),
    website: optionalText("website", 300),
    businessAddress: optionalText("businessAddress", 1000),
    billingAddress: optionalText("billingAddress", 1000),
    country: optionalText("country", 100),
    contactName: requiredText("contactName", 160),
    contactRole: optionalText("contactRole", 120),
    email: emailField,
    phone: phoneField,
  },
  objectError("A customer object is required"),
);
export type CustomerInput = z.infer<typeof customerInputSchema>;

export const customerCompanyUpdateSchema = z.object(
  {
    companyName: requiredText("companyName", 160),
    tradingName: optionalText("tradingName", 160),
    registrationNumber: optionalText("registrationNumber", 120),
    taxNumber: optionalText("taxNumber", 120),
    phone: phoneField,
    companyEmail: z
      .string({ error: "companyEmail must be text" })
      .transform((value) => value.trim())
      .refine((value) => value === "" || EMAIL_PATTERN.test(value), {
        error: "companyEmail must be a valid email address",
      })
      .nullish()
      .transform((value) => value || null),
    website: optionalText("website", 300),
    businessAddress: optionalText("businessAddress", 1000),
    billingAddress: optionalText("billingAddress", 1000),
    country: optionalText("country", 100),
  },
  objectError("A customer company update is required"),
);
export type CustomerCompanyUpdate = z.infer<typeof customerCompanyUpdateSchema>;

export const customerContactInputSchema = z.object(
  {
    name: requiredText("name", 160),
    role: optionalText("role", 120),
    email: emailField,
    phone: phoneField,
    isPrimary: z.boolean().default(false),
  },
  objectError("A contact object is required"),
);
export type CustomerContactInput = z.infer<typeof customerContactInputSchema>;

/** Update a contact's details and notification settings. */
export const customerContactUpdateSchema = z
  .object(
    {
      name: requiredText("name", 160),
      role: optionalText("role", 120),
      email: emailField,
      phone: phoneField,
      notify: z.boolean({ error: "notify must be true or false" }),
      isPrimary: z.boolean({ error: "isPrimary must be true or false" }),
    },
    objectError("A contact update object is required"),
  )
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    error: "At least one contact field must be provided",
  });
export type CustomerContactUpdate = z.infer<typeof customerContactUpdateSchema>;

export const quoteRequestInputSchema = z.object(
  {
    companyName: requiredText("companyName", 160),
    contactName: requiredText("contactName", 160),
    email: emailField,
    message: requiredText("message", 5000),
  },
  objectError("A quote request object is required"),
);
export type QuoteRequestInput = z.infer<typeof quoteRequestInputSchema>;

/**
 * The details of a shipping request that staff work from. For a request that
 * arrived by email they are read from the email by AI and then checked, and
 * corrected if need be, by a person. Every detail may be unknown.
 */
export const requestDetailKeys = [
  "service",
  "origin",
  "destination",
  "cargo",
  "quantity",
  "weightVolume",
  "incoterm",
  "neededBy",
  "contactPhone",
] as const;
export type RequestDetailKey = (typeof requestDetailKeys)[number];

export const requestDetailLabels: Record<RequestDetailKey, string> = {
  service: "Service",
  origin: "From",
  destination: "To",
  cargo: "Cargo",
  quantity: "Containers or packages",
  weightVolume: "Weight or volume",
  incoterm: "Shipping terms",
  neededBy: "Needed by",
  contactPhone: "Contact phone",
};

export const requestDetailsSchema = z.object(
  {
    service: z
      .enum(serviceLineKeys, {
        error: `service must be one of ${serviceLineKeys.join(", ")}`,
      })
      .nullish()
      .transform((value) => value ?? null),
    origin: optionalText("origin", 200),
    destination: optionalText("destination", 200),
    cargo: optionalText("cargo", 500),
    quantity: optionalText("quantity", 200),
    weightVolume: optionalText("weightVolume", 200),
    incoterm: optionalText("incoterm", 20),
    neededBy: optionalText("neededBy", 100),
    contactPhone: optionalText("contactPhone", 40),
  },
  objectError("A request details object is required"),
);
export type RequestDetails = z.infer<typeof requestDetailsSchema>;

/** What an emailed request is: a request for a quote, a question, or something else (a newsletter, a reply to a thread). */
export const requestKinds = ["quote", "inquiry", "other"] as const;
export type RequestKind = (typeof requestKinds)[number];

/** The assistant's reply to an emailed request, as a person edits it before sending. */
export const requestReplyInputSchema = z.object(
  {
    subject: requiredText("subject", 300),
    body: requiredText("body", 5000),
  },
  objectError("A reply with a subject and a body is required"),
);
export type RequestReplyInput = z.infer<typeof requestReplyInputSchema>;

/** The two inboxes: quote requests, and questions (inquiries). */
export const requestMailboxes = ["quotes", "inquiries"] as const;
export type RequestMailboxKey = (typeof requestMailboxes)[number];

export const requestMoveInputSchema = z.object(
  {
    mailbox: z.enum(requestMailboxes, {
      error: "mailbox must be quotes or inquiries",
    }),
  },
  objectError("A mailbox is required"),
);

/** One topic of the knowledge base the assistant answers inquiries from. */
export const knowledgeEntryInputSchema = z.object(
  {
    title: requiredText("title", 200),
    answer: requiredText("answer", 5000),
  },
  objectError("A title and an answer are required"),
);
export type KnowledgeEntryInput = z.infer<typeof knowledgeEntryInputSchema>;

const staffRoleField = z.enum(staffRoleKeys, {
  error: "roleKey is not a supported staff role",
});

export const staffRoleInputSchema = z.object(
  {
    email: z.string().optional().catch(undefined),
    roleKey: staffRoleField,
  },
  objectError("A roleKey is required"),
);
export type StaffRoleInput = z.infer<typeof staffRoleInputSchema>;

/** The one password rule: the API enforces it and the screens show it. */
export const passwordRuleText =
  "At least 6 characters, with an upper-case letter, a lower-case letter and a number";

/** Null when the password is acceptable, otherwise what is wrong with it. */
export function passwordProblem(password: string): string | null {
  return password.length >= 6 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /[0-9]/.test(password)
    ? null
    : `Password must have ${passwordRuleText.charAt(0).toLowerCase()}${passwordRuleText.slice(1)}`;
}

export const passwordResetRequestSchema = z.object(
  {
    email: z
      .string({ error: "Enter a valid email address" })
      .trim()
      .toLowerCase()
      .max(254, "Enter a valid email address")
      .pipe(z.email({ error: "Enter a valid email address" })),
  },
  objectError("Enter a valid email address"),
);

export const staffCreateInputSchema = z.object(
  {
    email: z.string().catch(""),
    password: z.string().catch(""),
    roleKey: staffRoleField,
    name: z.string().trim().max(80).catch(""),
  },
  objectError("Email, password and roleKey are required"),
);
export type StaffCreateInput = z.infer<typeof staffCreateInputSchema>;

const uuidField = (field: string) =>
  z
    .string({ error: `${field} is required` })
    .refine(isUuid, { error: `${field} must be a valid ID` });

/** The Settings bank accounts a quote or invoice prints; absent means the default accounts. */
const bankAccountIdList = z
  .array(uuidField("bankAccountIds"), {
    error: "bankAccountIds must be a list of bank account IDs",
  })
  .max(10, { error: "At most 10 bank accounts can be printed" })
  .nullish()
  .transform((value) => value ?? undefined);

export const jobCreateInputSchema = z.object(
  {
    customerCompanyId: uuidField("customerCompanyId"),
    serviceLine: z.enum(serviceLineKeys, {
      error:
        "serviceLine must be sea_import, sea_export, air_import, air_export, warehousing or road_transport",
    }),
    quoteRequestId: uuidField("quoteRequestId")
      .nullish()
      .transform((v) => v ?? null),
  },
  objectError("A job object is required"),
);
export type JobCreateInput = z.infer<typeof jobCreateInputSchema>;

export const jobStatusKeys = [
  "open",
  "in_progress",
  "on_hold",
  "ready_to_close",
  "closed",
  "cancelled",
] as const;
export type JobStatus = (typeof jobStatusKeys)[number];

/**
 * A date or date-and-time that exists. `Date.parse` rolls 2026-02-30 into March
 * instead of refusing it, so a value that starts with a calendar day must name
 * a real one; other shapes are left to `Date.parse`.
 */
function isRealDateTime(value: string): boolean {
  if (Number.isNaN(Date.parse(value))) return false;
  const day = /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0];
  if (!day) return true;
  const parsed = new Date(`${day}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day
  );
}

const queryDate = (field: string) =>
  z
    .string({ error: `${field} must be a date (YYYY-MM-DD)` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, {
      error: `${field} must be a date (YYYY-MM-DD)`,
    })
    // A real calendar day: 2026-02-30 would otherwise roll over to March.
    .refine(
      (value) => {
        const day = new Date(`${value}T00:00:00Z`);
        return (
          !Number.isNaN(day.getTime()) &&
          day.toISOString().slice(0, 10) === value
        );
      },
      { error: `${field} must be a date (YYYY-MM-DD)` },
    )
    .optional();

/** A comma-separated query value, each part one of `keys`. */
const queryList = <K extends string>(field: string, keys: readonly K[]) =>
  z
    .string({ error: `${field} must be text` })
    .optional()
    .transform((value) =>
      value
        ? value
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean)
        : undefined,
    )
    .refine(
      (parts) => !parts || parts.every((part) => keys.includes(part as K)),
      { error: `${field} must be one or more of ${keys.join(", ")}` },
    )
    .transform((parts) => parts as K[] | undefined);

/** Narrowing the jobs list or board; every filter is optional and they combine. */
export const jobListQuerySchema = z.object({
  status: queryList("status", jobStatusKeys),
  serviceLine: queryList("serviceLine", serviceLineKeys),
  customerCompanyId: uuidField("customerCompanyId").optional(),
  /** `me` for the signed-in person, or a staff member's ID: jobs they lead or assist. */
  assignedTo: z
    .string({ error: "assignedTo must be me or a valid ID" })
    .refine((value) => value === "me" || isUuid(value), {
      error: "assignedTo must be me or a valid ID",
    })
    .optional(),
  openedFrom: queryDate("openedFrom"),
  openedTo: queryDate("openedTo"),
  etaFrom: queryDate("etaFrom"),
  etaTo: queryDate("etaTo"),
  /** Leaves out closed and cancelled jobs that finished before this date. */
  closedSince: queryDate("closedSince"),
  vessel: z
    .string({ error: "vessel must be text" })
    .max(120, { error: "vessel must be at most 120 characters" })
    .optional(),
  /** Matches the port of loading or of discharge. */
  port: z
    .string({ error: "port must be text" })
    .max(120, { error: "port must be at most 120 characters" })
    .optional(),
});

/** The vessel and ports on a job; an empty value clears it. */
export const jobVoyageInputSchema = z.object(
  {
    vessel: optionalText("vessel", 120),
    portOfLoading: optionalText("portOfLoading", 120),
    portOfDischarge: optionalText("portOfDischarge", 120),
  },
  objectError("A voyage object is required"),
);
export type JobListQuery = z.infer<typeof jobListQuerySchema>;

/** A customer is active with an unfinished job or one opened within this many days. */
export const customerActiveDays = 90;

/** Allowed moves. Leaving closed/cancelled is a reopen. */
export const jobStatusTransitions: Record<JobStatus, readonly JobStatus[]> = {
  open: ["in_progress", "on_hold", "closed", "cancelled"],
  in_progress: ["on_hold", "ready_to_close", "closed", "cancelled"],
  on_hold: ["in_progress", "cancelled"],
  ready_to_close: ["in_progress", "closed", "cancelled"],
  closed: ["in_progress"],
  cancelled: ["in_progress"],
};

/**
 * A written reason is required to cancel, to reopen a closed/cancelled job and
 * to close a job that was not first marked ready_to_close (a closure override).
 */
export function jobStatusReasonRequired(
  from: JobStatus,
  to: JobStatus,
): boolean {
  return (
    to === "cancelled" ||
    from === "closed" ||
    from === "cancelled" ||
    (to === "closed" && from !== "ready_to_close")
  );
}

export const jobStatusChangeInputSchema = z.object(
  {
    status: z.enum(jobStatusKeys, {
      error: "status is not a supported job status",
    }),
    reason: z
      .string({ error: "reason must be text" })
      .transform((value) => value.trim())
      .refine((value) => value.length <= 2000, {
        error: "reason must be at most 2000 characters",
      })
      .nullish()
      .transform((value) => value || null),
  },
  { error: "A status object is required" },
);
export type JobStatusChangeInput = z.infer<typeof jobStatusChangeInputSchema>;

export const partyRoleKeys = [
  "shipper",
  "consignee",
  "notify_party",
  "agent",
] as const;
export type PartyRole = (typeof partyRoleKeys)[number];

export const jobPartyInputSchema = z.object(
  {
    role: z.enum(partyRoleKeys, {
      error: "role must be shipper, consignee, notify_party or agent",
    }),
    name: requiredText("name", 200),
    details: z
      .string({ error: "details must be text" })
      .transform((value) => value.trim())
      .refine((value) => value.length <= 1000, {
        error: "details must be at most 1000 characters",
      })
      .nullish()
      .transform((value) => value || null),
  },
  { error: "A party object is required" },
);
export type JobPartyInput = z.infer<typeof jobPartyInputSchema>;

export const referenceKindKeys = [
  "master_bl",
  "house_bl",
  "master_awb",
  "house_awb",
  "booking",
  "container",
] as const;
export type ReferenceKind = (typeof referenceKindKeys)[number];

const seaOnlyKinds: readonly ReferenceKind[] = [
  "master_bl",
  "house_bl",
  "container",
];
const airOnlyKinds: readonly ReferenceKind[] = ["master_awb", "house_awb"];

/** Bills of lading and containers belong to sea jobs, air waybills to air jobs. */
export function referenceKindAllowedFor(
  serviceLine: ServiceLine,
  kind: ReferenceKind,
): boolean {
  if (serviceLine.startsWith("sea")) return !airOnlyKinds.includes(kind);
  if (serviceLine.startsWith("air")) return !seaOnlyKinds.includes(kind);
  // Warehousing and road jobs: a booking or a container, no bills of lading.
  return kind === "booking" || kind === "container";
}

/** House documents hang under a master of the matching kind. */
export const referenceParentKind: Partial<
  Record<ReferenceKind, ReferenceKind>
> = { house_bl: "master_bl", house_awb: "master_awb" };

export const shipmentReferenceInputSchema = z.object(
  {
    kind: z.enum(referenceKindKeys, {
      error:
        "kind must be master_bl, house_bl, master_awb, house_awb, booking or container",
    }),
    value: requiredText("value", 80),
    sealNumber: z
      .string({ error: "sealNumber must be text" })
      .transform((value) => value.trim())
      .refine((value) => value.length <= 80, {
        error: "sealNumber must be at most 80 characters",
      })
      .nullish()
      .transform((value) => value || null),
    parentReferenceId: uuidField("parentReferenceId")
      .nullish()
      .transform((value) => value ?? null),
  },
  { error: "A reference object is required" },
);
export type ShipmentReferenceInput = z.infer<
  typeof shipmentReferenceInputSchema
>;

export const documentTypeLabels = {
  bill_of_lading: "Bill of lading",
  airway_bill: "Airway bill",
  commercial_invoice: "Commercial invoice",
  packing_list: "Packing list",
  customs_document: "Customs document",
  delivery_note: "Delivery note / proof of delivery",
  eir: "EIR (equipment interchange receipt)",
  supplier_invoice: "Supplier invoice",
  disbursement_evidence: "Disbursement evidence",
  office_letter: "Office letter",
  other: "Other",
} as const;
export type DocumentType = keyof typeof documentTypeLabels;
export const documentTypeKeys = Object.keys(
  documentTypeLabels,
) as DocumentType[];

/** Fields sent with an uploaded file; documentId adds a new version to an existing document. */
export const documentUploadFieldsSchema = z.object(
  {
    documentType: z.enum(
      documentTypeKeys as [DocumentType, ...DocumentType[]],
      {
        error: "documentType is required and must be a supported document type",
      },
    ),
    documentId: uuidField("documentId")
      .nullish()
      .transform((value) => value ?? null),
  },
  { error: "Upload details are required" },
);
export type DocumentUploadFields = z.infer<typeof documentUploadFieldsSchema>;

/** A library upload is always a new document; it may name a job or a company, not both. */
export const libraryUploadFieldsSchema = documentUploadFieldsSchema
  .omit({ documentId: true })
  .extend({
    title: z
      .string()
      .trim()
      .max(200, { error: "title can be at most 200 characters" })
      .nullish()
      .transform((value) => value || null),
    jobId: uuidField("jobId")
      .nullish()
      .transform((value) => value ?? null),
    companyId: uuidField("companyId")
      .nullish()
      .transform((value) => value ?? null),
  })
  .refine((fields) => !(fields.jobId && fields.companyId), {
    error: "Choose a job or a customer company, not both",
  });
export type LibraryUploadFields = z.infer<typeof libraryUploadFieldsSchema>;

export interface MilestoneDefinition {
  key: string;
  label: string;
  /**
   * What the customer is told when staff record this step. Only key steps
   * carry one; the other steps show in the portal without a message.
   */
  customerMessage?: string;
  /**
   * Shown on the public tracking page only; recording the step sends no
   * message. Steps with a customerMessage show that wording instead.
   */
  trackingText?: string;
}

/**
 * Steps the job's waybill records: dispatching a delivery fills
 * `container_dispatched`, its proof of delivery fills `delivery_note_signed`.
 * The delivery messages already tell the customer.
 */
export const deliveryMilestoneKeys = {
  dispatched: "container_dispatched",
  delivered: "delivery_note_signed",
} as const;

/**
 * Sea import sequence as the client described it (client-derived; order is
 * indicative and not enforced).
 * Milestones are not enforced in order: real jobs overlap.
 */
export const seaImportMilestones: readonly MilestoneDefinition[] = [
  {
    key: "cargo_arrived",
    label: "Cargo arrived; customer updated",
    customerMessage: "your cargo has arrived at the port",
  },
  {
    key: "customs_declaration_submitted",
    label: "Documents entered with customs",
    trackingText: "your documents have been submitted to customs",
  },
  { key: "duties_assessed", label: "Customs tax / duties generated" },
  { key: "customer_invoice_issued", label: "Bill issued to customer" },
  { key: "customer_payment_recorded", label: "Customer payment recorded" },
  {
    key: "port_charges_paid",
    label: "Port, terminal and other charges paid",
  },
  {
    key: "container_released_by_line",
    label: "Container released by shipping line",
  },
  { key: "terminal_booked", label: "Terminal charges booked" },
  {
    key: "customs_inspection_completed",
    label: "Customs inspection done",
    trackingText: "customs inspection is complete",
  },
  {
    key: "customs_released",
    label: "Customs released; delivery authorisation received",
    customerMessage: "customs has released your cargo",
  },
  {
    key: "container_dispatched",
    label: "Container loaded and dispatched",
    trackingText: "your cargo is on its way to you",
  },
  {
    key: "delivery_note_signed",
    label: "Delivered; delivery note signed by consignee",
    customerMessage: "your cargo has been delivered",
  },
  {
    key: "empty_container_returned",
    label: "Empty container returned to terminal",
  },
  { key: "eir_received", label: "EIR (equipment condition) received" },
];

/** Sea export, as the client described it: invoice, booking, stuffing, customs, shipping. */
export const seaExportMilestones: readonly MilestoneDefinition[] = [
  { key: "customer_invoice_issued", label: "Cost arranged; invoice sent" },
  {
    key: "vessel_booked",
    label: "Vessel booked",
    trackingText: "space has been booked on a vessel",
  },
  {
    key: "container_sent_to_customer",
    label: "Container sent to customer for loading",
  },
  {
    key: "container_stuffed",
    label: "Container stuffed",
    trackingText: "your cargo has been loaded into the container",
  },
  {
    key: "container_returned_to_port",
    label: "Loaded container returned to port",
    trackingText: "your loaded container is at the port",
  },
  { key: "customs_processed", label: "Customs process done" },
  {
    key: "customs_released",
    label: "Customs release received",
    customerMessage: "customs has cleared your cargo for export",
  },
  {
    key: "terminal_charges_paid",
    label: "Terminal handling charges paid",
  },
  {
    key: "container_shipped",
    label: "Container shipped out",
    customerMessage: "your container has been shipped",
  },
  {
    key: "final_invoice_or_waybill_issued",
    label: "Final invoice / waybill issued to customer",
  },
];

/** Air import: the same clearance and delivery steps as sea, without container steps or EIR. */
export const airImportMilestones: readonly MilestoneDefinition[] = [
  {
    key: "cargo_arrived",
    label: "Cargo arrived; customer updated",
    customerMessage: "your cargo has arrived at the airport",
  },
  {
    key: "customs_declaration_submitted",
    label: "Documents entered with customs",
    trackingText: "your documents have been submitted to customs",
  },
  { key: "duties_assessed", label: "Customs tax / duties generated" },
  { key: "customer_invoice_issued", label: "Bill issued to customer" },
  { key: "customer_payment_recorded", label: "Customer payment recorded" },
  { key: "airport_charges_paid", label: "Airport and other charges paid" },
  {
    key: "customs_released",
    label: "Customs released cargo",
    customerMessage: "customs has released your cargo",
  },
  {
    key: "delivery_note_signed",
    label: "Delivered; delivery note signed by consignee",
    customerMessage: "your cargo has been delivered",
  },
];

/** Air export: booking, customs, charges, departure and waybill. */
export const airExportMilestones: readonly MilestoneDefinition[] = [
  {
    key: "air_booked",
    label: "Air booking made with airline",
    trackingText: "space has been booked with the airline",
  },
  {
    key: "cargo_received_from_customer",
    label: "Goods received from customer",
    trackingText: "we have received your goods",
  },
  { key: "customs_arranged", label: "Customs arrangements made" },
  {
    key: "customs_released",
    label: "Customs released goods",
    customerMessage: "customs has cleared your goods for export",
  },
  {
    key: "airport_airline_charges_paid",
    label: "Airport and airline charges paid",
  },
  {
    key: "cargo_departed",
    label: "Cargo left Ghana",
    customerMessage: "your cargo has left Ghana",
  },
  { key: "waybill_issued", label: "Waybill issued" },
];

export const milestoneTemplates: Record<
  ServiceLine,
  readonly MilestoneDefinition[]
> = {
  sea_import: seaImportMilestones,
  sea_export: seaExportMilestones,
  air_import: airImportMilestones,
  air_export: airExportMilestones,
  // Warehousing and road jobs have no milestone list: stock movements and
  // deliveries carry their progress.
  warehousing: [],
  road_transport: [],
};

export const milestoneEventInputSchema = z.object(
  {
    milestoneKey: requiredText("milestoneKey", 80),
    occurredAt: z
      .string({ error: "occurredAt must be a date and time" })
      .refine(isRealDateTime, {
        error: "occurredAt must be a date and time",
      })
      .nullish()
      .transform((value) => (value ? new Date(value).toISOString() : null)),
    note: z
      .string({ error: "note must be text" })
      .transform((value) => value.trim())
      .refine((value) => value.length <= 2000, {
        error: "note must be at most 2000 characters",
      })
      .nullish()
      .transform((value) => value || null),
    correctionOf: uuidField("correctionOf")
      .nullish()
      .transform((value) => value ?? null),
  },
  objectError("A milestone object is required"),
);
export type MilestoneEventInput = z.infer<typeof milestoneEventInputSchema>;

/**
 * Parses untrusted input with a contract schema. Returns the parsed value or
 * the first issue's message, so callers can raise their own HTTP error.
 */
export function parseContract<T>(
  schema: z.ZodType<T>,
  input: unknown,
): { success: true; data: T } | { success: false; message: string } {
  const result = schema.safeParse(input);
  if (result.success) return { success: true, data: result.data };
  return { success: false, message: result.error.issues[0].message };
}

export const etaInputSchema = z.object(
  {
    etaAt: z
      .string({ error: "etaAt is required" })
      .refine(isRealDateTime, {
        error: "etaAt must be a date and time",
      })
      .transform((value) => new Date(value).toISOString()),
    source: requiredText("source", 200),
    note: z
      .string({ error: "note must be text" })
      .transform((value) => value.trim())
      .refine((value) => value.length <= 2000, {
        error: "note must be at most 2000 characters",
      })
      .nullish()
      .transform((value) => value || null),
    correctionOf: uuidField("correctionOf")
      .nullish()
      .transform((value) => value ?? null),
  },
  objectError("An ETA object is required"),
);
export type EtaInput = z.infer<typeof etaInputSchema>;

/** The estimated departure (ETD): one current value on the job; an empty value clears it. */
export const jobEtdInputSchema = z.object(
  {
    etdAt: z
      .string({ error: "etdAt must be a date and time" })
      .transform((value) => value.trim())
      .refine((value) => value === "" || isRealDateTime(value), {
        error: "etdAt must be a date and time",
      })
      .nullish()
      .transform((value) => (value ? new Date(value).toISOString() : null)),
  },
  objectError("An ETD object is required"),
);
export type JobEtdInput = z.infer<typeof jobEtdInputSchema>;

export const taskKinds = [
  "task",
  "missing_documents",
  "damage",
  "delay",
  "other",
] as const;
export type TaskKind = (typeof taskKinds)[number];

export const jobTaskInputSchema = z
  .object(
    {
      kind: z
        .enum(taskKinds, {
          error: `kind must be one of ${taskKinds.join(", ")}`,
        })
        .default("task"),
      title: requiredText("title", 200),
      details: optionalText("details", 2000),
      // A task is assigned to a person (Evans, 2026-11-16). A role is still
      // accepted for older callers, but one of the two is required.
      assignedUserId: uuidField("assignedUserId").nullish(),
      assignedRole: z
        .enum(staffRoleKeys, {
          error: `assignedRole must be one of ${staffRoleKeys.join(", ")}`,
        })
        .nullish(),
      dueDate: z
        .string({ error: "dueDate must be a date (YYYY-MM-DD)" })
        .regex(/^\d{4}-\d{2}-\d{2}$/, {
          error: "dueDate must be a date (YYYY-MM-DD)",
        })
        .refine((value) => isRealDateTime(`${value}T00:00:00Z`), {
          error: "dueDate must be a date (YYYY-MM-DD)",
        })
        .nullish()
        .transform((value) => value ?? null),
      /** Pops up on the assigned person's screen at this time; needs a person. */
      remindAt: z
        .string({ error: "remindAt must be a date and time" })
        .refine(isRealDateTime, { error: "remindAt must be a date and time" })
        .transform((value) => new Date(value).toISOString())
        .nullish()
        .transform((value) => value ?? null),
    },
    objectError("A task object is required"),
  )
  .refine((task) => task.assignedUserId || task.assignedRole, {
    error: "Choose who the task is for (assignedUserId)",
    path: ["assignedUserId"],
  })
  .refine((task) => !task.remindAt || task.assignedUserId, {
    error: "A reminder needs a person to remind (assignedUserId)",
    path: ["remindAt"],
  })
  .transform((task) => ({
    ...task,
    assignedUserId: task.assignedUserId ?? null,
    assignedRole: task.assignedRole ?? null,
  }));
export type JobTaskInput = z.infer<typeof jobTaskInputSchema>;

/** A to-do that belongs to no job: always for a named person. */
export const todoInputSchema = jobTaskInputSchema.refine(
  (task) => task.assignedUserId,
  {
    error: "Choose who the to-do is for (assignedUserId)",
    path: ["assignedUserId"],
  },
);

export const taskCompletionSchema = z.object(
  { note: optionalText("note", 2000) },
  objectError("A completion object is required"),
);

/**
 * The job checklist: BJH's "Import & export shipment documentation" sheet,
 * ticked by staff as they work a job. Item keys are stored with each job's
 * ticks, so a key never changes once released; labels may.
 */
export const checklistStatuses = ["open", "done", "not_needed"] as const;
export type ChecklistStatus = (typeof checklistStatuses)[number];

/** Freight mode of a service line; some items only apply to one mode. */
type FreightMode = "sea" | "air" | "road";
type ChecklistItem = { key: string; label: string; only?: FreightMode };
type ChecklistSection = { title: string; items: ChecklistItem[] };

const importChecklist: ChecklistSection[] = [
  {
    title: "Standard documents",
    items: [
      { key: "import.commercial_invoice", label: "Commercial invoice" },
      { key: "import.packing_list", label: "Packing list" },
      { key: "import.bl", label: "Bill of Lading (BL)", only: "sea" },
      { key: "import.awb", label: "Air Waybill (AWB)", only: "air" },
      { key: "import.road_waybill", label: "Waybill", only: "road" },
      { key: "import.tin", label: "Importer TIN / Ghana Card PIN" },
      {
        key: "import.company_registration",
        label: "Importer company registration details",
      },
      {
        key: "import.authorization_letter",
        label: "Customs clearance authorization letter",
      },
      { key: "import.freight_invoice", label: "Freight invoice" },
      {
        key: "import.insurance",
        label: "Marine cargo insurance certificate",
      },
      { key: "import.certificate_of_origin", label: "Certificate of Origin" },
      {
        key: "import.original_bl_or_telex",
        label: "Original Bill of Lading or Telex Release confirmation",
        only: "sea",
      },
    ],
  },
  {
    title: "Additional permits and certificates",
    items: [
      { key: "import.gsa", label: "Ghana Standards Authority (GSA) approval" },
      { key: "import.coc", label: "Certificate of Conformity (CoC)" },
      {
        key: "import.fda",
        label: "Food and Drugs Authority (FDA) import permit",
      },
      {
        key: "import.epa",
        label: "Environmental Protection Authority (EPA) permit",
      },
      { key: "import.minerals", label: "Minerals Commission permit" },
      { key: "import.energy", label: "Energy Commission permit" },
      {
        key: "import.free_zones",
        label: "Ghana Free Zones Authority approval",
      },
      {
        key: "import.veterinary",
        label: "Veterinary import permit and health certificate",
      },
      { key: "import.phytosanitary", label: "Phytosanitary certificate" },
      { key: "import.msds", label: "Material Safety Data Sheet (MSDS/SDS)" },
      { key: "import.dangerous_goods", label: "Dangerous Goods Declaration" },
      { key: "import.exemption", label: "Exemption approval" },
    ],
  },
  {
    title: "Vehicle imports",
    items: [
      {
        key: "import.vehicle_title",
        label: "Original vehicle title or ownership certificate",
      },
      { key: "import.vehicle_invoice", label: "Vehicle purchase invoice" },
      { key: "import.vin", label: "Vehicle Identification Number (VIN)" },
      {
        key: "import.vehicle_make",
        label: "Vehicle make, model and year of manufacture",
      },
      { key: "import.engine", label: "Engine capacity and fuel type" },
      { key: "import.salvage", label: "Salvage certificate" },
    ],
  },
];

const exportChecklist: ChecklistSection[] = [
  {
    title: "Standard documents and shipping information",
    items: [
      { key: "export.commercial_invoice", label: "Commercial invoice" },
      { key: "export.packing_list", label: "Packing list" },
      {
        key: "export.tin",
        label: "Exporter TIN and company registration details",
      },
      {
        key: "export.registration",
        label: "Exporter registration with relevant authorities",
      },
      {
        key: "export.authorization_letter",
        label: "Customs clearance authorization letter",
      },
      { key: "export.shipping_instructions", label: "Shipping instructions" },
      {
        key: "export.consignee",
        label: "Consignee full name, address and contact details",
      },
      { key: "export.notify_party", label: "Notify party details" },
      { key: "export.hs_code", label: "Cargo description and HS code" },
      { key: "export.packages", label: "Total number of packages" },
      {
        key: "export.weights",
        label: "Gross weight, net weight and cargo dimensions",
      },
      { key: "export.ports", label: "Port of loading and destination" },
      { key: "export.booking", label: "Freight booking confirmation" },
      { key: "export.incoterms", label: "Applicable Incoterms" },
      {
        key: "export.vgm",
        label: "Verified Gross Mass (VGM) for container shipments",
        only: "sea",
      },
    ],
  },
  {
    title: "Additional export certificates and permits",
    items: [
      { key: "export.certificate_of_origin", label: "Certificate of Origin" },
      { key: "export.phytosanitary", label: "Phytosanitary certificate" },
      {
        key: "export.fumigation",
        label: "Fumigation or disinfection certificate",
      },
      { key: "export.gsa", label: "Ghana Standards Authority certificate" },
      { key: "export.fda", label: "FDA export permit" },
      { key: "export.epa", label: "EPA export permit" },
      { key: "export.minerals", label: "Minerals Commission export permit" },
      {
        key: "export.tree_crops",
        label: "Tree Crops Development Authority permit",
      },
      { key: "export.veterinary", label: "Veterinary health certificate" },
      { key: "export.dangerous_goods", label: "Dangerous Goods Declaration" },
      { key: "export.msds", label: "Material Safety Data Sheet (MSDS/SDS)" },
      { key: "export.insurance", label: "Marine cargo insurance certificate" },
      {
        key: "export.destination_permit",
        label: "Destination country import permit",
      },
      {
        key: "export.preferential_origin",
        label: "Preferential Certificate of Origin (ECOWAS/AfCFTA)",
      },
    ],
  },
];

const processedByBjh: ChecklistSection = {
  title: "Documents processed by BJH Logistics",
  items: [
    {
      key: "bjh.icums_declaration",
      label: "ICUMS customs declaration / Bill of Entry",
    },
    { key: "bjh.assessment", label: "Customs assessment and tax bill" },
    {
      key: "bjh.carrier_release",
      label: "Shipping line or airline release documentation",
    },
    {
      key: "bjh.terminal_release",
      label: "Port or airport terminal release documentation",
    },
    {
      key: "bjh.examination",
      label: "Customs examination and inspection arrangements",
    },
    { key: "bjh.house_bl", label: "House Bill of Lading", only: "sea" },
    { key: "bjh.house_awb", label: "House Air Waybill", only: "air" },
    { key: "bjh.manifest", label: "Cargo manifest" },
    { key: "bjh.delivery_order", label: "Delivery Order" },
    { key: "bjh.road_waybill", label: "Road transport waybill" },
    { key: "bjh.transit", label: "Transit customs documentation" },
    { key: "bjh.proof_of_delivery", label: "Proof of Delivery (POD)" },
    {
      key: "bjh.invoice_receipt",
      label: "Service invoice and payment receipt",
    },
  ],
};

const serviceLineModes: Record<ServiceLine, FreightMode | null> = {
  sea_import: "sea",
  sea_export: "sea",
  air_import: "air",
  air_export: "air",
  road_transport: "road",
  warehousing: null,
};

/**
 * The checklist for a job of this service line: the import or export sheet
 * (road transport and warehousing have no direction, so only BJH's own
 * documents), leaving out items for another freight mode.
 */
export function jobChecklistFor(
  serviceLine: ServiceLine,
): { title: string; items: { key: string; label: string }[] }[] {
  const mode = serviceLineModes[serviceLine];
  const sheet = serviceLine.endsWith("_import")
    ? importChecklist
    : serviceLine.endsWith("_export")
      ? exportChecklist
      : [];
  return [...sheet, processedByBjh].map((section) => ({
    title: section.title,
    items: section.items
      .filter((item) => !item.only || item.only === mode)
      .map(({ key, label }) => ({ key, label })),
  }));
}

export const checklistUpdateSchema = z.object(
  {
    status: z.enum(checklistStatuses, {
      error: `status must be one of ${checklistStatuses.join(", ")}`,
    }),
  },
  objectError("A checklist update object is required"),
);

export const quoteBasisKeys = [
  "fixed",
  "per_bl",
  "per_container",
  "at_cost",
] as const;
export type QuoteBasis = (typeof quoteBasisKeys)[number];

export const quoteBasisLabels: Record<QuoteBasis, string> = {
  fixed: "Fixed",
  per_bl: "Per bill of lading",
  per_container: "Per container",
  at_cost: "At cost",
};

const MAX_MINOR_AMOUNT = 1_000_000_000_000;
const minorAmount = (field: string) =>
  z
    .number({ error: `${field} must be a whole number of minor units` })
    .int({ error: `${field} must be a whole number of minor units` })
    .min(0, { error: `${field} cannot be negative` })
    .max(MAX_MINOR_AMOUNT, { error: `${field} is too large` })
    .nullish()
    .transform((value) => value ?? null);

const textList = (field: string, maximumItems: number, maximumLength: number) =>
  z
    .array(
      z
        .string({ error: `${field} must be a list of text` })
        .transform((value) => value.trim())
        .refine((value) => value.length >= 1 && value.length <= maximumLength, {
          error: `each ${field} entry must contain 1 to ${maximumLength} characters`,
        }),
      { error: `${field} must be a list of text` },
    )
    .max(maximumItems, {
      error: `${field} can have at most ${maximumItems} entries`,
    })
    .nullish()
    .transform((value) => value ?? []);

/**
 * One charge row. Normally a unit price (`amountMinor`) times a quantity, with
 * an optional container size label such as 40ft. Earlier quotes priced a row
 * per size column instead (`sizeAmountsMinor`); those keep a quantity of 1.
 */
export const quoteLineInputSchema = z
  .object(
    {
      section: optionalText("section", 200),
      description: requiredText("description", 300),
      /** Optional description printed under the charge name. */
      details: optionalText("details", 500),
      basis: z.enum(quoteBasisKeys, {
        error: `basis must be one of ${quoteBasisKeys.join(", ")}`,
      }),
      basisNote: optionalText("basisNote", 300),
      amountMinor: minorAmount("amountMinor"),
      quantity: z
        .number({ error: "quantity must be a whole number" })
        .int({ error: "quantity must be a whole number" })
        .min(1, { error: "quantity must be at least 1" })
        .max(100_000, { error: "quantity is too large" })
        .nullish()
        .transform((value) => value ?? 1),
      containerSize: optionalText("containerSize", 30),
      sizeAmountsMinor: z
        .array(
          z
            .number({ error: "sizeAmountsMinor must be whole minor units" })
            .int({ error: "sizeAmountsMinor must be whole minor units" })
            .min(0, { error: "sizeAmountsMinor cannot be negative" })
            .max(MAX_MINOR_AMOUNT, { error: "sizeAmountsMinor is too large" }),
          { error: "sizeAmountsMinor must be a list of amounts" },
        )
        .min(1, { error: "sizeAmountsMinor needs at least one amount" })
        .max(4, { error: "sizeAmountsMinor has at most 4 amounts" })
        .nullish()
        .transform((value) => value ?? null),
    },
    objectError("A charge line object is required"),
  )
  .superRefine((line, context) => {
    const sized = line.sizeAmountsMinor !== null;
    if (sized && line.amountMinor !== null) {
      context.addIssue({
        code: "custom",
        message: "Use either one amount or an amount per size, not both",
      });
    } else if (sized && line.quantity !== 1) {
      context.addIssue({
        code: "custom",
        message: "A line priced per size column has a quantity of 1",
      });
    } else if (
      line.basis !== "at_cost" &&
      line.amountMinor === null &&
      !sized
    ) {
      context.addIssue({
        code: "custom",
        message: "Only at-cost lines can leave the amount out",
      });
    }
  });
export type QuoteLineInput = z.infer<typeof quoteLineInputSchema>;

/** A line's total in minor units: quantity x unit price; null when it has no single price. */
export function quoteLineTotalMinor(line: {
  amountMinor: number | null;
  quantity: number;
}): number | null {
  return line.amountMinor === null ? null : line.amountMinor * line.quantity;
}

export const quoteVersionInputSchema = z
  .object(
    {
      currency: z
        .string({ error: "currency is required" })
        .transform((value) => value.trim().toUpperCase())
        .refine((value) => /^[A-Z]{3}$/.test(value), {
          error: "currency must be a 3-letter code such as USD or GHS",
        }),
      title: requiredText("title", 200),
      subtitle: optionalText("subtitle", 200),
      shipmentScope: optionalText("shipmentScope", 500),
      intro: optionalText("intro", 4000),
      atCostNote: optionalText("atCostNote", 2000),
      procedureSteps: textList("procedureSteps", 30, 1000),
      requiredDocuments: textList("requiredDocuments", 30, 300),
      documentsNote: optionalText("documentsNote", 2000),
      timeline: optionalText("timeline", 2000),
      terms: textList("terms", 30, 1000),
      /** Accounts in Settings the quote prints; absent means the default accounts, empty means none. */
      bankAccountIds: bankAccountIdList,
      /** Names of the size columns, for example 20ft and 40ft; empty for none. */
      sizeLabels: textList("sizeLabels", 4, 30),
      lines: z
        .array(quoteLineInputSchema, { error: "lines must be a list" })
        .max(100, { error: "A quote can have at most 100 charge lines" }),
    },
    objectError("A quote version object is required"),
  )
  .superRefine((version, context) => {
    const names = version.sizeLabels.map((label) => label.toLowerCase());
    if (new Set(names).size !== names.length) {
      context.addIssue({
        code: "custom",
        message: "sizeLabels must not repeat",
      });
    } else if (
      version.lines.some(
        (line) =>
          line.sizeAmountsMinor !== null &&
          line.sizeAmountsMinor.length !== version.sizeLabels.length,
      )
    ) {
      context.addIssue({
        code: "custom",
        message: "Give one amount for each size column, or use one amount",
      });
    }
  });
export type QuoteVersionInput = z.infer<typeof quoteVersionInputSchema>;

export const quoteCreateInputSchema = z.object(
  {
    customerCompanyId: uuidField("customerCompanyId"),
    serviceLine: z.enum(serviceLineKeys, {
      error:
        "serviceLine must be sea_import, sea_export, air_import, air_export, warehousing or road_transport",
    }),
    quoteRequestId: uuidField("quoteRequestId")
      .nullish()
      .transform((value) => value ?? null),
    version: quoteVersionInputSchema,
  },
  objectError("A quote object is required"),
);
export type QuoteCreateInput = z.infer<typeof quoteCreateInputSchema>;

export const quoteDecisionKeys = ["accepted", "rejected"] as const;
export type QuoteDecision = (typeof quoteDecisionKeys)[number];

/** Staff record the client's decision on one issued version of a quote. */
export const quoteDecisionInputSchema = z.object(
  {
    versionNumber: z
      .number({ error: "versionNumber is required" })
      .int({ error: "versionNumber must be a whole number" })
      .min(1, { error: "versionNumber must be a whole number" }),
    decision: z.enum(quoteDecisionKeys, {
      error: "decision must be accepted or rejected",
    }),
    clientSignatory: requiredText("clientSignatory", 160),
    decidedAt: z
      .string({ error: "decidedAt must be a date and time" })
      .refine(isRealDateTime, {
        error: "decidedAt must be a date and time",
      })
      .nullish()
      .transform((value) => (value ? new Date(value).toISOString() : null)),
    note: optionalText("note", 2000),
  },
  objectError("A quote decision object is required"),
);
export type QuoteDecisionInput = z.infer<typeof quoteDecisionInputSchema>;

const PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/-]{0,19}$/;
const prefixField = (field: string) =>
  z
    .string({ error: `${field} is required` })
    .transform((value) => value.trim())
    .refine((value) => PREFIX_PATTERN.test(value), {
      error: `${field} must be 1 to 20 letters, digits, "/" or "-"`,
    });

const optionalEmail = z
  .string({ error: "email must be text" })
  .transform((value) => value.trim())
  .refine((value) => value === "" || EMAIL_PATTERN.test(value), {
    error: "email must be a valid email address",
  })
  .nullish()
  .transform((value) => value || null);

/**
 * BJH's business settings. Tax rates are basis points (1500 = 15%); how levies
 * combine on an invoice is decided with the invoice work (F3), not here.
 */
export const notificationChannelModes = ["email", "sms", "both"] as const;
export type NotificationChannelMode = (typeof notificationChannelModes)[number];

/** One bank account of the business, listed in Settings and printed on quotes and invoices. */
export const bankAccountSchema = z.object(
  {
    id: uuidField("bank account id"),
    bankName: requiredText("bank name", 120),
    branch: optionalText("bank branch", 120),
    accountName: requiredText("account name", 160),
    accountNumber: requiredText("account number", 60),
    currency: z
      .string({ error: "bank account currency is required" })
      .transform((value) => value.trim().toUpperCase())
      .refine((value) => /^[A-Z]{3}$/.test(value), {
        error: "bank account currency must be a 3-letter code such as GHS",
      }),
    swiftCode: optionalText("SWIFT code", 20),
    address: optionalText("bank account address", 300),
    /** Printed on every new quote and invoice unless the person preparing it unticks it. */
    isDefault: z
      .boolean({ error: "isDefault must be true or false" })
      .optional(),
  },
  objectError("A bank account object is required"),
);
export type BankAccount = z.infer<typeof bankAccountSchema>;

/**
 * The accounts a quote or invoice prints. With `wantedIds` (the person's own
 * ticks, an empty list meaning none), exactly the listed accounts among them;
 * without, the accounts marked as default, else the first account in the
 * document's currency. Always in the order of the Settings list.
 */
export function pickBankAccounts(
  accounts: readonly BankAccount[],
  currency: string,
  wantedIds?: readonly string[] | null,
): BankAccount[] {
  if (wantedIds) {
    return accounts.filter((account) => wantedIds.includes(account.id));
  }
  const defaults = accounts.filter((account) => account.isDefault);
  if (defaults.length > 0) return defaults;
  const sameCurrency = accounts.find(
    (account) => account.currency === currency,
  );
  return sameCurrency ? [sameCurrency] : [];
}

export const businessSettingsSchema = z
  .object(
    {
      issuer: z.object(
        {
          name: requiredText("issuer name", 160),
          address: optionalText("issuer address", 500),
          phone: optionalText("issuer phone", 80),
          email: optionalEmail,
          website: optionalText("issuer website", 200),
        },
        objectError("issuer details are required"),
      ),
      currencies: z
        .array(
          z
            .string({ error: "currencies must be 3-letter codes" })
            .transform((value) => value.trim().toUpperCase())
            .refine((value) => /^[A-Z]{3}$/.test(value), {
              error: "currencies must be 3-letter codes such as USD or GHS",
            }),
          { error: "currencies must be a list of 3-letter codes" },
        )
        .min(1, { error: "Configure at least one currency" })
        .max(10, { error: "At most 10 currencies can be configured" }),
      taxLines: z
        .array(
          z.object(
            {
              name: requiredText("tax line name", 80),
              rateBasisPoints: z
                .number({ error: "rateBasisPoints must be a whole number" })
                .int({ error: "rateBasisPoints must be a whole number" })
                .min(0, { error: "rateBasisPoints must be 0 to 10000" })
                .max(10000, { error: "rateBasisPoints must be 0 to 10000" }),
            },
            objectError("A tax line object is required"),
          ),
          { error: "taxLines must be a list" },
        )
        .max(10, { error: "At most 10 tax lines can be configured" })
        .nullish()
        .transform((value) => value ?? []),
      paymentTermsDays: z
        .number({ error: "paymentTermsDays must be a whole number" })
        .int({ error: "paymentTermsDays must be a whole number" })
        .min(0, { error: "paymentTermsDays must be 0 to 365" })
        .max(365, { error: "paymentTermsDays must be 0 to 365" })
        .nullish()
        .transform((value) => value ?? null),
      // Printed on quotes and invoices; the person preparing one picks which.
      // Absent in settings saved before bank accounts existed.
      bankAccounts: z
        .array(bankAccountSchema, { error: "bankAccounts must be a list" })
        .max(10, { error: "At most 10 bank accounts can be configured" })
        .nullish()
        .transform((value) => value ?? undefined)
        .optional(),
      numbering: z.object(
        {
          quotePrefix: prefixField("quotePrefix"),
          invoicePrefix: prefixField("invoicePrefix"),
          receiptPrefix: prefixField("receiptPrefix"),
          waybillPrefix: prefixField("waybillPrefix")
            .nullish()
            .transform((value) => value ?? "BJH/WB"),
        },
        objectError("numbering prefixes are required"),
      ),
      quoteDefaults: z
        .object(
          {
            intro: optionalText("quote intro", 4000),
            atCostNote: optionalText("at-cost note", 2000),
            procedureSteps: textList("procedureSteps", 30, 1000),
            requiredDocuments: textList("requiredDocuments", 30, 300),
            documentsNote: optionalText("documents note", 2000),
            timeline: optionalText("timeline", 2000),
            terms: textList("terms", 30, 1000),
          },
          objectError("quoteDefaults must be an object"),
        )
        .nullish()
        .transform(
          (value) =>
            value ?? {
              intro: null,
              atCostNote: null,
              procedureSteps: [],
              requiredDocuments: [],
              documentsNote: null,
              timeline: null,
              terms: [],
            },
        ),
      // Which channel every customer message uses: email, SMS or both.
      notifications: z
        .object(
          {
            channels: z.enum(notificationChannelModes, {
              error: "notification channels must be email, sms or both",
            }),
          },
          objectError("notifications must be an object"),
        )
        .nullish()
        .transform((value) => value ?? { channels: "both" as const }),
      // What the email assistant may tell customers: BJH's services, documents, procedures, hours.
      assistant: z
        .object(
          { knowledge: optionalText("assistant knowledge", 20000) },
          objectError("assistant must be an object"),
        )
        .nullish()
        .transform((value) => value ?? undefined)
        .optional(),
      salesEmailLimits: z
        .object({
          dailyCap: z.number().int().min(1).max(500),
          gapSeconds: z.number().int().min(1).max(3600),
          campaignDailyCap: z.number().int().min(1).max(500),
        })
        .optional(),
    },
    objectError("A settings object is required"),
  )
  .superRefine((settings, context) => {
    if (new Set(settings.currencies).size !== settings.currencies.length) {
      context.addIssue({
        code: "custom",
        message: "currencies must not repeat",
      });
    }
    const ids = (settings.bankAccounts ?? []).map((account) => account.id);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: "custom",
        message: "bank accounts must not repeat",
      });
    }
  });
export type BusinessSettings = z.infer<typeof businessSettingsSchema>;

export const chargeKinds = ["service", "disbursement"] as const;
export type ChargeKind = (typeof chargeKinds)[number];
export const chargeKindLabels: Record<ChargeKind, string> = {
  service: "Service charge",
  disbursement: "Disbursement (third-party cost)",
};

const currencyCode = (field: string) =>
  z
    .string({ error: `${field} is required` })
    .transform((value) => value.trim().toUpperCase())
    .refine((value) => /^[A-Z]{3}$/.test(value), {
      error: `${field} must be a 3-letter code such as USD or GHS`,
    });

export const jobChargeInputSchema = z.object(
  {
    kind: z.enum(chargeKinds, {
      error: `kind must be one of ${chargeKinds.join(", ")}`,
    }),
    description: requiredText("description", 300),
    currency: currencyCode("currency"),
    quantity: z
      .number({ error: "quantity must be a whole number" })
      .int({ error: "quantity must be a whole number" })
      .min(1, { error: "quantity must be 1 to 10000" })
      .max(10000, { error: "quantity must be 1 to 10000" })
      .nullish()
      .transform((value) => value ?? 1),
    unitQuotedMinor: minorAmount("unitQuotedMinor"),
  },
  objectError("A charge object is required"),
);
export type JobChargeInput = z.infer<typeof jobChargeInputSchema>;

/** An exchange rate as text, e.g. "15.2500": positive, up to 8 decimals. */
export const exchangeRateSchema = z
  .string({
    error: "exchangeRate must be a positive number with up to 8 decimals",
  })
  .transform((value) => value.trim())
  .refine((value) => /^\d{1,10}(\.\d{1,8})?$/.test(value), {
    error: "exchangeRate must be a positive number with up to 8 decimals",
  })
  .refine((value) => Number(value) > 0, {
    error: "exchangeRate must be a positive number with up to 8 decimals",
  });

export const chargeActualInputSchema = z.object(
  {
    amountMinor: z
      .number({ error: "amountMinor must be a whole number of minor units" })
      .int({ error: "amountMinor must be a whole number of minor units" })
      .min(0, { error: "amountMinor cannot be negative" })
      .max(MAX_MINOR_AMOUNT, { error: "amountMinor is too large" }),
    currency: currencyCode("currency"),
    exchangeRate: exchangeRateSchema.nullish().transform((v) => v ?? null),
    rateNote: optionalText("rateNote", 200),
    supplierDocumentId: uuidField("supplierDocumentId")
      .nullish()
      .transform((value) => value ?? null),
    note: optionalText("note", 2000),
    correctionOf: uuidField("correctionOf")
      .nullish()
      .transform((value) => value ?? null),
  },
  objectError("An actual amount object is required"),
);
export type ChargeActualInput = z.infer<typeof chargeActualInputSchema>;

export const chargeImportInputSchema = z.object(
  {
    /** One of the size column names of the accepted quote, such as 20ft. */
    containerSize: optionalText("containerSize", 30),
    quantity: z
      .number({ error: "quantity must be a whole number" })
      .int({ error: "quantity must be a whole number" })
      .min(1, { error: "quantity must be at least 1" })
      .max(10000, { error: "quantity cannot exceed 10000" })
      .nullish()
      .transform((value) => value ?? 1),
  },
  objectError("An import object is required"),
);
export type ChargeImportInput = z.infer<typeof chargeImportInputSchema>;

/**
 * Converts minor units with an exchange rate, rounding half up, using integer
 * arithmetic only (money never passes through floating point).
 */
export function convertMinor(
  amountMinor: number,
  exchangeRate: string,
): number {
  const [whole, fraction = ""] = exchangeRate.split(".");
  const scaled = BigInt(whole + fraction.padEnd(8, "0"));
  const half = BigInt(50_000_000);
  return Number((BigInt(amountMinor) * scaled + half) / BigInt(100_000_000));
}

export const driverInputSchema = z.object(
  {
    name: requiredText("name", 160),
    phone: requiredText("phone", 40),
  },
  objectError("A driver object is required"),
);
export type DriverInput = z.infer<typeof driverInputSchema>;

/** A calendar date (YYYY-MM-DD), or empty for none. A declaration, so usable above isoDate. */
function optionalDay(field: string) {
  return z
    .string({ error: `${field} must be a date (YYYY-MM-DD)` })
    .transform((value) => value.trim())
    .refine(
      (value) =>
        value === "" ||
        (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
          !Number.isNaN(Date.parse(value)) &&
          new Date(value).toISOString().slice(0, 10) === value),
      { error: `${field} must be a date (YYYY-MM-DD)` },
    )
    .nullish()
    .transform((value) => value || null);
}

export const vehicleInputSchema = z
  .object(
    {
      registration: requiredText("registration", 40),
      description: optionalText("description", 200),
      insuranceStartOn: optionalDay("insuranceStartOn"),
      insuranceEndOn: optionalDay("insuranceEndOn"),
      /** DVLA roadworthy certificate expiry. */
      dvlaExpiresOn: optionalDay("dvlaExpiresOn"),
      /** Serviced every this many months, counted from the last service. */
      serviceEveryMonths: z
        .number({
          error: "serviceEveryMonths must be a whole number of months",
        })
        .int({ error: "serviceEveryMonths must be a whole number of months" })
        .min(1, { error: "serviceEveryMonths must be 1 to 60" })
        .max(60, { error: "serviceEveryMonths must be 1 to 60" })
        .nullish()
        .transform((value) => value ?? null),
      lastServicedOn: optionalDay("lastServicedOn"),
    },
    objectError("A vehicle object is required"),
  )
  .refine(
    (value) =>
      !value.insuranceStartOn ||
      !value.insuranceEndOn ||
      value.insuranceEndOn >= value.insuranceStartOn,
    { error: "The insurance end date must be on or after its start date" },
  );
export type VehicleInput = z.infer<typeof vehicleInputSchema>;

export const activeInputSchema = z.object(
  { active: z.boolean({ error: "active must be true or false" }) },
  objectError("An active flag is required"),
);

export const deliveryInputSchema = z
  .object(
    {
      /** An internal driver; or leave it out and type an outside driver's name and phone. */
      driverId: uuidField("driverId")
        .nullish()
        .transform((value) => value ?? null),
      driverName: optionalText("driverName", 160),
      driverPhone: optionalText("driverPhone", 40),
      /** An internal vehicle; or leave it out and type an outside vehicle's registration. */
      vehicleId: uuidField("vehicleId")
        .nullish()
        .transform((value) => value ?? null),
      vehicleRegistration: optionalText("vehicleRegistration", 40),
      cargoDescription: requiredText("cargoDescription", 500),
      packages: z
        .number({ error: "packages must be a whole number" })
        .int({ error: "packages must be a whole number" })
        .min(1, { error: "packages must be 1 to 1000000" })
        .max(1_000_000, { error: "packages must be 1 to 1000000" })
        .nullish()
        .transform((value) => value ?? null),
      grossWeightKg: z
        .number({ error: "grossWeightKg must be a number" })
        .min(0, { error: "grossWeightKg must be 0 to 100000000" })
        .max(100_000_000, { error: "grossWeightKg must be 0 to 100000000" })
        .nullish()
        .transform((value) => value ?? null),
      pickupLocation: optionalText("pickupLocation", 300),
      deliveryAddress: requiredText("deliveryAddress", 500),
    },
    objectError("A delivery object is required"),
  )
  .superRefine((value, context) => {
    if (!value.driverId && !(value.driverName && value.driverPhone)) {
      context.addIssue({
        code: "custom",
        message: "Choose a driver, or type the outside driver's name and phone",
      });
    }
    if (!value.vehicleId && !value.vehicleRegistration) {
      context.addIssue({
        code: "custom",
        message: "Choose a vehicle, or type the outside vehicle's registration",
      });
    }
  });
export type DeliveryInput = z.infer<typeof deliveryInputSchema>;

/** The proof of delivery: who received the goods, when, and any damage. */
export const proofOfDeliveryInputSchema = z.object(
  {
    receiverName: requiredText("receiverName", 160),
    receiverPhone: optionalText("receiverPhone", 40),
    deliveredAt: z
      .string({ error: "deliveredAt must be a date and time" })
      .refine(isRealDateTime, {
        error: "deliveredAt must be a date and time",
      })
      .nullish()
      .transform((value) => (value ? new Date(value).toISOString() : null)),
    damageNotes: optionalText("damageNotes", 2000),
    podDocumentId: uuidField("podDocumentId")
      .nullish()
      .transform((value) => value ?? null),
  },
  objectError("A proof of delivery object is required"),
);
export type ProofOfDeliveryInput = z.infer<typeof proofOfDeliveryInputSchema>;

const isoDate = (field: string) =>
  z
    .string({ error: `${field} must be a date (YYYY-MM-DD)` })
    .transform((value) => value.trim())
    .refine(
      (value) =>
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(value)) &&
        new Date(value).toISOString().slice(0, 10) === value,
      { error: `${field} must be a date (YYYY-MM-DD)` },
    );

/**
 * An invoice line: a description and an amount, or a quantity times a unit
 * price (then the amount is worked out from them, rounded to the minor unit).
 */
export const invoiceLineSchema = z
  .object(
    {
      description: requiredText("description", 300),
      amountMinor: z
        .number({ error: "amountMinor must be a whole number of minor units" })
        .int({ error: "amountMinor must be a whole number of minor units" })
        .min(0, { error: "amountMinor cannot be negative" })
        .max(MAX_MINOR_AMOUNT, { error: "amountMinor is too large" })
        .nullish(),
      quantity: z
        .number({ error: "quantity must be a number" })
        .positive({ error: "quantity must be more than zero" })
        .max(1_000_000, { error: "quantity is too large" })
        .refine((value) => Math.round(value * 1000) === value * 1000, {
          error: "quantity can have at most three decimal places",
        })
        .nullish()
        .transform((value) => value ?? null),
      unitAmountMinor: z
        .number({
          error: "unitAmountMinor must be a whole number of minor units",
        })
        .int({ error: "unitAmountMinor must be a whole number of minor units" })
        .min(0, { error: "unitAmountMinor cannot be negative" })
        .max(MAX_MINOR_AMOUNT, { error: "unitAmountMinor is too large" })
        .nullish()
        .transform((value) => value ?? null),
      taxable: z
        .boolean({ error: "taxable must be true or false" })
        .nullish()
        .transform((value) => value ?? true),
    },
    objectError("An invoice line object is required"),
  )
  .superRefine((line, context) => {
    if ((line.quantity === null) !== (line.unitAmountMinor === null)) {
      context.addIssue({
        code: "custom",
        message: "Give both a quantity and a unit price, or neither",
      });
    } else if (line.quantity === null && line.amountMinor == null) {
      context.addIssue({
        code: "custom",
        message: "Each line needs an amount, or a quantity and a unit price",
      });
    } else if (
      line.quantity !== null &&
      Math.round(line.quantity * line.unitAmountMinor!) > MAX_MINOR_AMOUNT
    ) {
      context.addIssue({ code: "custom", message: "amountMinor is too large" });
    }
  })
  .transform((line) => ({
    description: line.description,
    amountMinor:
      line.quantity !== null
        ? Math.round(line.quantity * line.unitAmountMinor!)
        : line.amountMinor!,
    quantity: line.quantity,
    unitAmountMinor: line.unitAmountMinor,
    taxable: line.taxable,
  }));
export type InvoiceLineInput = z.infer<typeof invoiceLineSchema>;

/**
 * The shipment an invoice is for, printed as a "Shipment details" table. Staff
 * type each detail (or it is copied from the job when the invoice is made); a
 * detail left empty is not printed, and none at all prints no table.
 */
export const invoiceShipmentSchema = z
  .object(
    {
      // Parties, each a name with its address or contact lines (client
      // request, 2026-11-26, after a carrier's invoice that prints them).
      shipper: optionalText("shipper", 500),
      consignee: optionalText("consignee", 500),
      notifyParty: optionalText("notify party", 500),
      freightForwarder: optionalText("freight forwarder", 500),
      billOfLading: optionalText("bill of lading", 100),
      billOfLadingDate: isoDate("bill of lading date")
        .nullish()
        .transform((value) => value ?? null),
      waybillNumber: optionalText("waybill number", 100),
      vessel: optionalText("vessel", 120),
      voyage: optionalText("voyage", 60),
      callDate: isoDate("call date")
        .nullish()
        .transform((value) => value ?? null),
      placeOfReceipt: optionalText("place of receipt", 120),
      portOfLoading: optionalText("port of loading", 120),
      portOfDischarge: optionalText("port of discharge", 120),
      placeOfDelivery: optionalText("place of delivery", 120),
      containerNumbers: optionalText("container numbers", 300),
      containerType: optionalText("container type", 100),
      sealNumbers: optionalText("seal numbers", 200),
      commodityCode: optionalText("commodity code", 60),
      goods: optionalText("goods", 600),
      otherReferences: optionalText("other references", 300),
      packages: optionalText("packages", 60),
      weightKg: optionalText("weight", 60),
      volumeCbm: optionalText("volume", 60),
    },
    objectError("A shipment object is required"),
  )
  .transform((value) =>
    Object.values(value).some((row) => row !== null) ? value : null,
  );
export type InvoiceShipment = NonNullable<
  z.infer<typeof invoiceShipmentSchema>
>;

export const invoiceInputSchema = z.object(
  {
    currency: currencyCode("currency"),
    shipment: invoiceShipmentSchema
      .nullish()
      .transform((value) => value ?? null),
    lines: z
      .array(invoiceLineSchema, { error: "lines must be a list" })
      .max(100, { error: "An invoice can have at most 100 lines" })
      .nullish()
      .transform((value) => value ?? []),
    dueDate: isoDate("dueDate")
      .nullish()
      .transform((value) => value ?? null),
    notes: optionalText("notes", 2000),
    /** Accounts in Settings the invoice prints; absent means the default accounts, empty means none. */
    bankAccountIds: bankAccountIdList,
  },
  objectError("An invoice object is required"),
);
export type InvoiceInput = z.infer<typeof invoiceInputSchema>;

/** Starting an invoice from the job's charges: no lines are sent. */
export const invoiceFromChargesInputSchema = invoiceInputSchema.omit({
  lines: true,
});
export type InvoiceFromChargesInput = z.infer<
  typeof invoiceFromChargesInputSchema
>;

export const invoiceReasonInputSchema = z.object(
  { reason: requiredText("reason", 500) },
  objectError("A reason is required"),
);

/** The client accepting an issued invoice: the name of the person who agreed. */
export const invoiceAcceptanceInputSchema = z.object(
  { signatoryName: requiredText("signatoryName", 160) },
  objectError("A signatoryName is required"),
);

/** "I will attend to this on <date, time>": a reminder that pops up for its author. */
export const reminderInputSchema = z.object(
  {
    remindAt: z
      .string({ error: "remindAt is required" })
      .refine(isRealDateTime, {
        error: "remindAt must be a date and time",
      })
      .transform((value) => new Date(value).toISOString()),
    note: optionalText("note", 500),
  },
  objectError("A reminder object is required"),
);

/** Putting a notice off: show it again after this many minutes (up to a week). */
export const snoozeInputSchema = z.object(
  {
    minutes: z
      .number({ error: "minutes must be a whole number" })
      .int({ error: "minutes must be a whole number" })
      .min(5, { error: "minutes must be at least 5" })
      .max(10_080, { error: "minutes must be at most 10080 (a week)" }),
  },
  objectError("A snooze object is required"),
);

/** A message in a client conversation; a customer with several companies names one. */
export const chatMessageInputSchema = z.object(
  {
    body: requiredText("body", 5000),
    jobId: uuidField("jobId")
      .nullish()
      .transform((value) => value ?? null),
    companyId: uuidField("companyId")
      .nullish()
      .transform((value) => value ?? null),
  },
  objectError("A message object is required"),
);

/** Internal team chat (Evans, 2026-11-02): what a message may point to. */
export const teamTagKinds = ["user", "job", "invoice", "document"] as const;
export type TeamTagKind = (typeof teamTagKinds)[number];
export const teamKeys = [
  "sales",
  "customer_service",
  "operations",
  "finance",
] as const;
export type TeamKey = (typeof teamKeys)[number];

/**
 * A daily or weekly performance report (Evans, 2026-11-16). The counts are not
 * sent: the API computes them from the person's tasks. The person adds the
 * blockers (none when empty) and a note; a team is named only by people who
 * belong to more than one (the super admin).
 */
export const performancePeriods = ["daily", "weekly"] as const;
export type PerformancePeriod = (typeof performancePeriods)[number];
/** The client's seven departments, as on their tracker form (2026-11-18). */
export const performanceDepartments = [
  "customer_service",
  "operations",
  "documentation",
  "field_operations",
  "finance",
  "transport",
  "sales_marketing",
] as const;
export type PerformanceDepartment = (typeof performanceDepartments)[number];
export const performanceJobStatuses = [
  "not_started",
  "in_progress",
  "blocked",
  "completed",
] as const;
export type PerformanceJobStatus = (typeof performanceJobStatuses)[number];
/**
 * One job update in a daily report. A system job, or (for a prospect or work
 * not opened as a job yet) the client's name.
 */
export const performanceJobUpdateSchema = z
  .object(
    {
      jobId: uuidField("jobId")
        .nullish()
        .transform((value) => value ?? null),
      client: optionalText("client", 500),
      workDone: requiredText("workDone", 4000),
      agreedDeadline: optionalText("agreedDeadline", 100),
      nextAction: requiredText("nextAction", 2000),
      nextActionUserId: uuidField("nextActionUserId")
        .nullish()
        .transform((value) => value ?? null),
      followUpDate: z
        .string({ error: "followUpDate must be a date (YYYY-MM-DD)" })
        .regex(/^\d{4}-\d{2}-\d{2}$/, {
          error: "followUpDate must be a date (YYYY-MM-DD)",
        })
        .refine((value) => isRealDateTime(`${value}T00:00:00Z`), {
          error: "followUpDate must be a date (YYYY-MM-DD)",
        })
        .nullish()
        .transform((value) => value ?? null),
      evidence: optionalText("evidence", 1000),
      status: z.enum(performanceJobStatuses, {
        error: `status must be one of ${performanceJobStatuses.join(", ")}`,
      }),
    },
    objectError("A job update object is required"),
  )
  .refine((update) => update.jobId || update.client, {
    error: "Choose a job or write the client's name for each update",
  });
export const performanceReportInputSchema = z
  .object(
    {
      period: z.enum(performancePeriods, {
        error: `period must be one of ${performancePeriods.join(", ")}`,
      }),
      teamKey: z
        .enum(teamKeys, {
          error: `teamKey must be one of ${teamKeys.join(", ")}`,
        })
        .nullish()
        .transform((value) => value ?? null),
      department: z.enum(performanceDepartments, {
        error: `department must be one of ${performanceDepartments.join(", ")}`,
      }),
      // Daily: one or more job updates, as the person chooses.
      jobUpdates: z
        .array(performanceJobUpdateSchema, {
          error: "jobUpdates must be a list",
        })
        .max(20, { error: "A report can carry at most 20 job updates" })
        .default([]),
      // Weekly: the week's progress, in the person's own words.
      summary: optionalText("summary", 4000),
      // Weekly: the person's own department figure.
      kpiTarget: optionalText("kpiTarget", 1000),
      kpiActual: optionalText("kpiActual", 1000),
      kpiAction: optionalText("kpiAction", 1000),
      blockers: optionalText("blockers", 2000),
      // Weekly: next action, person responsible and follow-up deadline.
      plan: optionalText("plan", 2000),
      notes: optionalText("notes", 2000),
    },
    objectError("A report object is required"),
  )
  .superRefine((report, context) => {
    const need = (ok: unknown, path: string, message: string) => {
      if (!ok) context.addIssue({ code: "custom", path: [path], message });
    };
    if (report.period === "daily") {
      need(
        report.jobUpdates.length > 0,
        "jobUpdates",
        "Add at least one job update",
      );
    } else {
      need(report.summary, "summary", "Write a summary of the week");
      need(report.kpiTarget, "kpiTarget", "Enter your department target");
      need(report.kpiActual, "kpiActual", "Enter your department actual");
      need(report.kpiAction, "kpiAction", "Enter your department action");
      need(report.plan, "plan", "Write the next action");
    }
  });
export type PerformanceJobUpdateInput = z.infer<
  typeof performanceJobUpdateSchema
>;
export type PerformanceReportInput = z.infer<
  typeof performanceReportInputSchema
>;

/** A staff message, with the people, jobs, invoices and documents it tags. */
export const teamMessageInputSchema = z.object(
  {
    body: requiredText("body", 4000),
    tags: z
      .array(
        z.object({
          kind: z.enum(teamTagKinds, {
            error: "tag kind must be user, job, invoice or document",
          }),
          id: uuidField("tag id"),
        }),
        { error: "tags must be a list" },
      )
      .max(20, { error: "A message can tag at most 20 things" })
      .default([]),
  },
  objectError("A message object is required"),
);

/** A new group conversation: its name and who else is in it. */
export const teamGroupInputSchema = z.object(
  {
    title: requiredText("title", 80),
    memberIds: z
      .array(uuidField("memberIds"), { error: "memberIds must be a list" })
      .max(50, { error: "A group can start with at most 50 people" })
      .default([]),
  },
  objectError("A group object is required"),
);

/** One staff member: to message directly, or to add to a group. */
export const teamPersonInputSchema = z.object(
  { userId: uuidField("userId") },
  objectError("A userId is required"),
);

export const jobAssignmentKinds = ["lead", "assistant"] as const;
export type JobAssignmentKind = (typeof jobAssignmentKinds)[number];

/** Customer service putting a rep on a job, as its lead or to assist. */
export const jobAssignmentInputSchema = z.object(
  {
    userId: uuidField("userId"),
    kind: z
      .enum(jobAssignmentKinds, { error: "kind must be lead or assistant" })
      .default("lead"),
    overrideReason: optionalText("overrideReason", 500),
  },
  objectError("An assignment object is required"),
);

export const paymentMethodKeys = [
  "cash",
  "bank_transfer",
  "cheque",
  "mobile_money",
  "other",
] as const;
export type PaymentMethod = (typeof paymentMethodKeys)[number];

/** A payment received outside the system; staff record it, nothing is charged here. */
export const paymentInputSchema = z.object(
  {
    amountMinor: z
      .number({ error: "amountMinor must be a whole number of minor units" })
      .int({ error: "amountMinor must be a whole number of minor units" })
      .min(1, { error: "amountMinor must be more than zero" })
      .max(MAX_MINOR_AMOUNT, { error: "amountMinor is too large" }),
    receivedOn: isoDate("receivedOn"),
    method: z.enum(paymentMethodKeys, {
      error: `method must be one of ${paymentMethodKeys.join(", ")}`,
    }),
    reference: optionalText("reference", 200),
    evidenceDocumentId: uuidField("evidenceDocumentId")
      .nullish()
      .transform((value) => value ?? null),
    note: optionalText("note", 2000),
  },
  objectError("A payment object is required"),
);
export type PaymentInput = z.infer<typeof paymentInputSchema>;

const positiveMinor = (field: string) =>
  z
    .number({ error: `${field} must be a whole number of minor units` })
    .int({ error: `${field} must be a whole number of minor units` })
    .min(1, { error: `${field} must be more than zero` })
    .max(MAX_MINOR_AMOUNT, { error: `${field} is too large` });

/** Amounts set against invoices, each invoice once. */
const allocationsField = z
  .array(
    z.object(
      {
        invoiceId: uuidField("invoiceId"),
        amountMinor: positiveMinor("amountMinor"),
      },
      objectError("Each allocation needs an invoiceId and an amountMinor"),
    ),
    { error: "allocations must be a list of invoices" },
  )
  .max(50, { error: "At most 50 invoices can be paid at once" })
  .refine(
    (items) =>
      new Set(items.map((item) => item.invoiceId)).size === items.length,
    { error: "Each invoice can appear only once" },
  );

/**
 * One customer payment of any amount, in one step: set against any of their
 * issued invoices (each invoice gets its own payment and receipt), with
 * whatever is left over, or the whole amount when no invoice is chosen, kept
 * as credit on the customer's account with its own receipt.
 */
export const paymentBatchInputSchema = z
  .object(
    {
      /** The customer; needed when no invoice is chosen. */
      companyId: uuidField("companyId")
        .nullish()
        .transform((value) => value ?? null),
      /** The payment's currency; needed when no invoice is chosen. */
      currency: z
        .string({ error: "currency must be a three-letter code" })
        .regex(/^[A-Z]{3}$/, { error: "currency must be a three-letter code" })
        .nullish()
        .transform((value) => value ?? null),
      /** What the customer paid; defaults to the sum of the allocations. */
      totalMinor: positiveMinor("totalMinor")
        .nullish()
        .transform((value) => value ?? null),
      receivedOn: isoDate("receivedOn"),
      method: z.enum(paymentMethodKeys, {
        error: `method must be one of ${paymentMethodKeys.join(", ")}`,
      }),
      reference: optionalText("reference", 200),
      note: optionalText("note", 2000),
      allocations: allocationsField.default([]),
    },
    objectError("A payment object is required"),
  )
  .superRefine((value, context) => {
    const allocated = value.allocations.reduce(
      (sum, item) => sum + item.amountMinor,
      0,
    );
    if (value.allocations.length === 0) {
      if (!value.companyId || !value.currency || !value.totalMinor) {
        context.addIssue({
          code: "custom",
          message:
            "Enter the amount, customer and currency, or choose an invoice",
        });
      }
    } else if (value.totalMinor !== null && value.totalMinor < allocated) {
      context.addIssue({
        code: "custom",
        message: "The amounts set against invoices are more than the payment",
      });
    }
  });
export type PaymentBatchInput = z.infer<typeof paymentBatchInputSchema>;

/** Credit on a customer's account set against their invoices. */
export const creditApplicationInputSchema = z.object(
  {
    allocations: allocationsField.refine((items) => items.length > 0, {
      error: "Choose at least one invoice",
    }),
  },
  objectError("A credit application object is required"),
);
export type CreditApplicationInput = z.infer<
  typeof creditApplicationInputSchema
>;

/** Which customer and period a statement of account covers; no dates means everything. */
export const statementQuerySchema = z
  .object(
    {
      companyId: uuidField("companyId"),
      from: isoDate("from")
        .nullish()
        .transform((value) => value ?? null),
      to: isoDate("to")
        .nullish()
        .transform((value) => value ?? null),
      /** Only that service's jobs: their invoices and the payments made on them. */
      serviceLine: z
        .enum(serviceLineKeys, {
          error:
            "serviceLine must be sea_import, sea_export, air_import, air_export, warehousing or road_transport",
        })
        .nullish()
        .transform((value) => value ?? null),
    },
    objectError("A statement query is required"),
  )
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    error: "from must not be after to",
  });
export type StatementQuery = z.infer<typeof statementQuerySchema>;

/**
 * A customer's job report: their jobs (all, or the ones listed in `jobIds`,
 * comma separated), optionally only those opened between `from` and `to`.
 */
export const jobReportQuerySchema = z
  .object(
    {
      companyId: uuidField("companyId"),
      jobIds: z
        .string({ error: "jobIds must be a comma-separated list of IDs" })
        .transform((value) =>
          value
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
        )
        .refine((ids) => ids.every(isUuid), {
          error: "jobIds must be a comma-separated list of IDs",
        })
        .refine((ids) => ids.length <= 100, {
          error: "A report can cover at most 100 jobs",
        })
        .nullish()
        .transform((value) => (value && value.length > 0 ? value : null)),
      from: isoDate("from")
        .nullish()
        .transform((value) => value ?? null),
      to: isoDate("to")
        .nullish()
        .transform((value) => value ?? null),
    },
    objectError("A job report query is required"),
  )
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    error: "from must not be after to",
  });
export type JobReportQuery = z.infer<typeof jobReportQuerySchema>;

/**
 * Which jobs a client job report covers when none are ticked: the ones still
 * being worked (the default, so old jobs are not printed), the completed ones,
 * or both.
 */
export const clientJobReportIncludes = ["ongoing", "completed", "all"] as const;
export type ClientJobReportInclude = (typeof clientJobReportIncludes)[number];
export const clientJobReportIncludeSchema = z
  .enum(clientJobReportIncludes, {
    error: "include must be ongoing, completed or all",
  })
  .nullish()
  .transform((value): ClientJobReportInclude => value ?? "ongoing");

/**
 * What the client job report shows beyond the job's own fields: the goods, a
 * status remark staff write by hand and the date the job should finish. Each
 * is free text or a date; an empty value clears it.
 */
export const jobReportDetailsInputSchema = z.object(
  {
    goodsDescription: optionalText("goodsDescription", 500),
    remarks: optionalText("remarks", 300),
    expectedCompletionDate: z
      .string({
        error: "expectedCompletionDate must be a date (YYYY-MM-DD)",
      })
      .transform((value) => value.trim())
      .refine(
        (value) =>
          value === "" ||
          isoDate("expectedCompletionDate").safeParse(value).success,
        { error: "expectedCompletionDate must be a date (YYYY-MM-DD)" },
      )
      .nullish()
      .transform((value) => value || null),
  },
  objectError("A report details object is required"),
);
export type JobReportDetailsInput = z.infer<typeof jobReportDetailsInputSchema>;

/** The super admin creates a customer account directly and links it to one company. */
export const customerAccountCreateInputSchema = z.object(
  {
    email: emailField,
    password: z.string().catch(""),
    companyId: uuidField("companyId"),
  },
  objectError("Email, password and companyId are required"),
);
export type CustomerAccountCreateInput = z.infer<
  typeof customerAccountCreateInputSchema
>;

/** A customer's own quote request; the company and email come from their account. */
export const portalQuoteRequestInputSchema = z.object(
  {
    contactName: requiredText("contactName", 160),
    message: requiredText("message", 5000),
    companyId: uuidField("companyId")
      .nullish()
      .transform((value) => value ?? null),
  },
  objectError("A quote request object is required"),
);
export type PortalQuoteRequestInput = z.infer<
  typeof portalQuoteRequestInputSchema
>;

export const correspondenceChannelKeys = [
  "email",
  "whatsapp",
  "sms",
  "phone",
  "letter",
  "other",
] as const;
export type CorrespondenceChannel = (typeof correspondenceChannelKeys)[number];

export const correspondenceDirectionKeys = ["received", "sent"] as const;
export type CorrespondenceDirection =
  (typeof correspondenceDirectionKeys)[number];

/** A message, call or letter staff log against a job (no message is sent from here). */
export const correspondenceInputSchema = z.object(
  {
    channel: z.enum(correspondenceChannelKeys, {
      error: `channel must be one of ${correspondenceChannelKeys.join(", ")}`,
    }),
    direction: z.enum(correspondenceDirectionKeys, {
      error: "direction must be received or sent",
    }),
    occurredAt: z
      .string({ error: "occurredAt must be a date and time" })
      .refine(isRealDateTime, {
        error: "occurredAt must be a date and time",
      })
      .nullish()
      .transform((value) => (value ? new Date(value).toISOString() : null)),
    counterparty: optionalText("counterparty", 200),
    subject: optionalText("subject", 300),
    body: requiredText("body", 20000),
    documentId: uuidField("documentId")
      .nullish()
      .transform((value) => value ?? null),
  },
  objectError("A correspondence object is required"),
);
export type CorrespondenceInput = z.infer<typeof correspondenceInputSchema>;

export const warehouseLocationInputSchema = z.object(
  { name: requiredText("name", 120) },
  objectError("A location object is required"),
);
export type WarehouseLocationInput = z.infer<
  typeof warehouseLocationInputSchema
>;

export const stockKindKeys = ["receipt", "release"] as const;
export type StockKind = (typeof stockKindKeys)[number];

/** Goods received into, or released from, a location on a warehousing job. */
export const stockMovementInputSchema = z.object(
  {
    locationId: uuidField("locationId"),
    kind: z.enum(stockKindKeys, { error: "kind must be receipt or release" }),
    item: requiredText("item", 200),
    unit: optionalText("unit", 40).transform((value) => value ?? "units"),
    quantity: z
      .number({ error: "quantity must be a whole number" })
      .int({ error: "quantity must be a whole number" })
      .min(1, { error: "quantity must be 1 to 100000000" })
      .max(100_000_000, { error: "quantity must be 1 to 100000000" }),
    conditionNotes: optionalText("conditionNotes", 2000),
    reference: optionalText("reference", 200),
    occurredAt: z
      .string({ error: "occurredAt must be a date and time" })
      .refine(isRealDateTime, {
        error: "occurredAt must be a date and time",
      })
      .nullish()
      .transform((value) => (value ? new Date(value).toISOString() : null)),
  },
  objectError("A stock movement object is required"),
);
export type StockMovementInput = z.infer<typeof stockMovementInputSchema>;

/** A message staff send to a company's contacts by the configured channels. */
export const jobMessageInputSchema = z.object(
  {
    subject: optionalText("subject", 200),
    body: requiredText("body", 1500),
  },
  objectError("A message object is required"),
);
export type JobMessageInput = z.infer<typeof jobMessageInputSchema>;

/** What staff want a message to say, for the AI to draft; nothing is sent. */
export const messageDraftInputSchema = z.object(
  {
    instruction: requiredText("instruction", 1000),
  },
  objectError("A draft request object is required"),
);
export type MessageDraftInput = z.infer<typeof messageDraftInputSchema>;

/**
 * A message to client companies that is not about one job: to every company
 * ("all") or to the companies chosen, by the channels staff pick (or the
 * configured ones).
 */
export const clientMessageInputSchema = z.object(
  {
    audience: z.union(
      [
        z.literal("all"),
        z
          .array(uuidField("audience"), {
            error: "audience must be all or a list of company IDs",
          })
          .min(1, { error: "Choose at least one company" })
          .max(500, { error: "At most 500 companies can be chosen" }),
      ],
      { error: "audience must be all or a list of company IDs" },
    ),
    subject: optionalText("subject", 200),
    body: requiredText("body", 1500),
    /** Email, SMS or both for this message; the Business-settings choice when absent. */
    channels: z
      .enum(notificationChannelModes, {
        error: "channels must be email, sms or both",
      })
      .optional(),
  },
  objectError("A message object is required"),
);
export type ClientMessageInput = z.infer<typeof clientMessageInputSchema>;

/** The fields a person chose to apply from an extraction draft, with any corrections. */
export const extractionApproveInputSchema = z.object(
  {
    fields: z
      .array(
        z.object(
          {
            index: z
              .number({ error: "index must be a whole number" })
              .int({ error: "index must be a whole number" })
              .min(0, { error: "index must be a whole number" }),
            value: requiredText("value", 200),
            sealNumber: optionalText("sealNumber", 80),
            details: optionalText("details", 1000),
          },
          objectError("A field object is required"),
        ),
        { error: "fields must be a list" },
      )
      .min(1, { error: "Choose at least one field to apply" })
      .max(50, { error: "At most 50 fields can be applied at once" }),
  },
  objectError("An approval object is required"),
);
export type ExtractionApproveInput = z.infer<
  typeof extractionApproveInputSchema
>;

export const transportDocumentKinds = [
  "house_bl",
  "house_awb",
  "air_manifest",
  "sea_manifest",
  "delivery_order",
  "proof_of_delivery",
] as const;
export type TransportDocumentKind = (typeof transportDocumentKinds)[number];

export const transportDocumentTitles: Record<TransportDocumentKind, string> = {
  house_bl: "Transport bill of lading (house B/L)",
  house_awb: "House air waybill (HAWB)",
  air_manifest: "Air cargo manifest",
  sea_manifest: "Sea cargo manifest",
  delivery_order: "Delivery order",
  proof_of_delivery: "Proof of delivery note",
};

/** One column of a table field such as a manifest's shipment lines. */
export interface TableColumn {
  key: string;
  label: string;
  /** Several lines of text in the editor and on the page. */
  multiline?: boolean;
  /** Added up in the table's total row. */
  sum?: boolean;
  /** Share of the table width, relative to the other columns. */
  width: number;
  /** Left off the printed table when no row fills it. */
  optional?: boolean;
}

export interface TransportDocumentField {
  key: string;
  label: string;
  /**
   * A table of rows rather than text: the value is a JSON list of rows keyed
   * by these columns (see `parseTableRows`).
   */
  columns?: TableColumn[];
  /** Several lines of text rather than a single line. */
  multiline?: boolean;
  /** Sits beside its neighbours in the printed grid; multiline fields span the row. */
  group: string;
}

/** One container on a house B/L: its own goods, packages, weight and volume. */
const blContainerColumns: TableColumn[] = [
  { key: "number", label: "Container number", width: 1.5 },
  { key: "seal", label: "Seal no.", width: 0.8 },
  { key: "goods", label: "Goods", multiline: true, width: 1.7 },
  { key: "packages", label: "Packages", sum: true, width: 1.1 },
  { key: "grossWeight", label: "Gross wt. (kg)", sum: true, width: 1.1 },
  { key: "volume", label: "Volume (CBM)", sum: true, width: 1 },
];

/** The containers on a manifest, delivery order or proof of delivery. */
const containerColumns: TableColumn[] = [
  { key: "number", label: "Container number", width: 1.5 },
  { key: "size", label: "Size / type", width: 1 },
  { key: "seal", label: "Seal no.", width: 1 },
];

/**
 * The delivery order's and proof of delivery's containers. They were one
 * `container` text and one `seals` text; the key is kept so saved ones load
 * (see `parseDocumentTableRows`).
 */
const containersTable: TransportDocumentField = {
  key: "container",
  label: "Containers",
  group: "Shipment",
  columns: containerColumns,
};

const line = (key: string, label: string, group: string) => ({
  key,
  label,
  group,
});
const block = (key: string, label: string, group: string) => ({
  key,
  label,
  group,
  multiline: true,
});

/**
 * The fields of each document, laid out like BJH's own house B/L, HAWB and
 * manifest samples. Values are free text: BJH types what the document says.
 */
export const transportDocumentFields: Record<
  TransportDocumentKind,
  TransportDocumentField[]
> = {
  // Laid out like the Promasidor sample BJH's client sent: one row per
  // container, each with its own goods, packages, weight and volume.
  house_bl: [
    block("shipper", "Shipper / exporter", "Parties"),
    block("consignee", "Consignee (name and address)", "Parties"),
    block("notifyParty", "Notify party", "Parties"),
    line("masterReference", "Master B/L no.", "Parties"),
    line("portOfLoading", "Port of loading", "Route"),
    line("portOfDischarge", "Port of discharge", "Route"),
    line("vessel", "Vessel", "Route"),
    line("voyage", "Voyage", "Route"),
    line(
      "containerSize",
      "Container quantity / size (e.g. 5 x 40 ft)",
      "Route",
    ),
    block("goods", "Description of goods", "Cargo"),
    {
      key: "containers",
      label: "Containers",
      group: "Cargo",
      columns: blContainerColumns,
    },
    line("freightTerms", "Freight terms / payable at", "Terms"),
    line("shippedOnBoard", "Shipped on board date", "Terms"),
    line("placeAndDateOfIssue", "Place and date of issue", "Terms"),
    line("originals", "Number of original bills of lading", "Terms"),
    // From before the Promasidor layout; printed only when filled in.
    block("forwardingAgent", "Forwarding agent", "Other details (optional)"),
    block("deliveryAgent", "Port delivery agent", "Other details (optional)"),
    line("placeOfReceipt", "Place of receipt", "Other details (optional)"),
    line(
      "placeOfDelivery",
      "Final place of delivery",
      "Other details (optional)",
    ),
    line(
      "containerStatus",
      "Container status (FCL/LCL)",
      "Other details (optional)",
    ),
    line("grossWeight", "Gross weight (kg)", "Other details (optional)"),
    line("measurement", "Measurement (CBM)", "Other details (optional)"),
    line("signatory", "Signed for the shipper by", "Other details (optional)"),
  ],
  house_awb: [
    block("shipper", "Shipper", "Parties"),
    block("forwardingAgent", "Forwarding agent", "Parties"),
    block("consignee", "Consignee", "Parties"),
    block("notifyParty", "Notify", "Parties"),
    line("masterAwb", "MAWB number", "Route"),
    line("agentCode", "Agent IATA code", "Route"),
    line("carrier", "Ship by (airline)", "Route"),
    line("airportOfDeparture", "Airport of departure", "Route"),
    line("airportOfDestination", "Airport of destination", "Route"),
    line("routing", "Routing and destination", "Route"),
    line("flightDate", "Flight / date", "Route"),
    line("currency", "Currency", "Charges"),
    line("airFreight", "Air freight", "Charges"),
    line("hawbFee", "HAWB fee", "Charges"),
    line("originFee", "Origin fee", "Charges"),
    line("totalFreight", "Total freight (prepaid or collect)", "Charges"),
    line("pieces", "No. of pieces", "Cargo"),
    line("grossWeight", "Gross weight (kg)", "Cargo"),
    line("chargeableWeight", "Chargeable weight", "Cargo"),
    line("rate", "Rate / charge", "Cargo"),
    block("goods", "Nature and quantity of goods, dimensions", "Cargo"),
    block("handlingInformation", "Handling information", "Terms"),
    line("dateAndPlaceOfDeparture", "Date and place of departure", "Terms"),
    line("issuingSignatory", "Signature of issuing carrier (name)", "Terms"),
  ],
  air_manifest: [
    line("masterAwb", "Master air waybill", "Reference"),
    line("houseAwb", "House air waybill", "Reference"),
    line("issueDate", "Issue date", "Reference"),
    line("carrierFlight", "Carrier / flight", "Reference"),
    line("route", "Route", "Reference"),
    block("shipper", "Shipper", "Parties"),
    block("hawbConsignee", "HAWB consignee", "Parties"),
    block("handlingAgent", "MAWB consignee / handling agent", "Parties"),
    block("forwardingAgent", "Forwarding agent", "Parties"),
    block("notifyParty", "Notify party", "Parties"),
    block("handlingInformation", "Handling information", "Parties"),
    {
      key: "shipmentLines",
      label: "Shipment details",
      group: "Cargo",
      columns: [
        { key: "hawb", label: "HAWB", width: 1.3 },
        { key: "packages", label: "Packages", sum: true, width: 0.9 },
        { key: "grossWeight", label: "Gross weight (kg)", sum: true, width: 1 },
        {
          key: "chargeableWeight",
          label: "Chargeable weight (kg)",
          sum: true,
          width: 1.1,
        },
        { key: "volume", label: "Volume (CBM)", sum: true, width: 0.9 },
        {
          key: "commodity",
          label: "Commodity description",
          multiline: true,
          width: 3,
        },
        { key: "origin", label: "Country of origin", width: 1.2 },
      ],
    },
    line("departure", "Departure", "Cargo"),
    line("destination", "Destination", "Cargo"),
    line("cargoStatus", "Cargo status", "Cargo"),
    line("preparedBy", "Prepared by", "Cargo"),
  ],
  sea_manifest: [
    block("shipper", "Shipper", "Parties"),
    block("consignee", "Consignee", "Parties"),
    line("masterReference", "MBL", "Shipment"),
    line("vessel", "Vessel and voyage", "Shipment"),
    line("totalPackages", "Total packages", "Shipment"),
    // Was one container number; the key is kept so saved manifests load.
    {
      key: "containerNumber",
      label: "Containers",
      group: "Shipment",
      columns: containerColumns,
    },
    {
      key: "manifestLines",
      label: "Shipment details",
      group: "Cargo",
      columns: [
        { key: "shipper", label: "Shipper", multiline: true, width: 2 },
        { key: "consignee", label: "Consignee", multiline: true, width: 1.8 },
        { key: "blNumber", label: "BL number", width: 2.7 },
        // Which container the B/L's cargo is in, when there are several.
        { key: "container", label: "Container", width: 1.8, optional: true },
        {
          key: "description",
          label: "Item description",
          multiline: true,
          width: 2.4,
        },
        { key: "weightKg", label: "Weight (kg)", sum: true, width: 1 },
      ],
    },
  ],
  // The delivery order and the proof of delivery note start from the same
  // bill of lading particulars (BJH's samples for Premium Bright Line).
  delivery_order: [
    line("addressedTo", "To (terminal operator or cargo custodian)", "Order"),
    line("issueDate", "Order date", "Order"),
    block("consignee", "Consignee (name, address, tel, email)", "Consignee"),
    line("blNumber", "Bill of lading number", "Shipment"),
    line("blDate", "Bill of lading date", "Shipment"),
    block("shipper", "Shipper", "Shipment"),
    line("vesselVoyage", "Vessel / voyage", "Shipment"),
    line("portOfLoading", "Port of loading", "Shipment"),
    line("portOfDischarge", "Port of discharge", "Shipment"),
    line("placeOfDelivery", "Place of delivery", "Shipment"),
    containersTable,
    line("packages", "Packages", "Shipment"),
    line("grossWeight", "Gross weight (kg)", "Shipment"),
    line("volume", "Volume (CBM)", "Shipment"),
    line("marks", "Marks", "Shipment"),
    line("freightTerms", "Freight (prepaid or collect)", "Shipment"),
    line("serviceType", "Service (e.g. CY-CY)", "Shipment"),
    line("releaseNotation", "B/L release notation", "Shipment"),
    block("cargoDescription", "Cargo description (one item per line)", "Cargo"),
  ],
  proof_of_delivery: [
    block("consignee", "Consignee (name, address, tel, email)", "Consignee"),
    line("blNumber", "Bill of lading number", "Shipment"),
    line("blDate", "Bill of lading date", "Shipment"),
    line("vesselVoyage", "Vessel / voyage", "Shipment"),
    line("portOfLoading", "Port of loading", "Shipment"),
    line("portOfDischarge", "Port of discharge", "Shipment"),
    containersTable,
    line("packages", "Packages on the B/L", "Shipment"),
    line("grossWeight", "Gross weight (kg)", "Shipment"),
    line("volume", "Volume (CBM)", "Shipment"),
    block("cargoDescription", "Cargo description (one item per line)", "Cargo"),
    block(
      "receiptItems",
      "Items to confirm on delivery (one per line; each prints with Yes / No)",
      "Cargo",
    ),
  ],
};

/** Which documents belong to which service line. */
export function transportDocumentKindsFor(
  serviceLine: ServiceLine,
): TransportDocumentKind[] {
  if (serviceLine.startsWith("sea"))
    return ["house_bl", "sea_manifest", "delivery_order", "proof_of_delivery"];
  if (serviceLine.startsWith("air")) return ["house_awb", "air_manifest"];
  return [];
}

export const transportDocumentCreateSchema = z.object(
  {
    kind: z.enum(transportDocumentKinds, {
      error: `kind must be one of ${transportDocumentKinds.join(", ")}`,
    }),
    documentNumber: optionalText("documentNumber", 80),
    fields: z
      .record(z.string(), z.string({ error: "field values must be text" }), {
        error: "fields must be an object",
      })
      .nullish()
      .transform((value) => value ?? {}),
  },
  objectError("A document object is required"),
);
export type TransportDocumentCreate = z.infer<
  typeof transportDocumentCreateSchema
>;

export const transportDocumentUpdateSchema = z.object(
  {
    documentNumber: optionalText("documentNumber", 80),
    fields: z
      .record(z.string(), z.string({ error: "field values must be text" }), {
        error: "fields must be an object",
      })
      .nullish()
      .transform((value) => value ?? {}),
  },
  objectError("A document object is required"),
);
export type TransportDocumentUpdate = z.infer<
  typeof transportDocumentUpdateSchema
>;

/** One row of a table field: cell text by column key. */
export type TableRow = Record<string, string>;

/**
 * The rows of a table field. The stored value is a JSON list; text from before
 * the tables existed (one row per line, cells split by `|`) still loads, cells
 * taken in column order.
 */
export function parseTableRows(
  value: string | undefined,
  columns: TableColumn[],
): TableRow[] {
  const text = (value ?? "").trim();
  if (!text) return [];
  if (text.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (row): row is Record<string, unknown> =>
              typeof row === "object" && row !== null,
          )
          .map((row) =>
            Object.fromEntries(
              columns.map((column) => [
                column.key,
                typeof row[column.key] === "string"
                  ? (row[column.key] as string)
                  : "",
              ]),
            ),
          );
      }
    } catch {
      // Not JSON after all: read it as lines.
    }
  }
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const cells = line.split("|").map((cell) => cell.trim());
      return Object.fromEntries(
        columns.map((column, index) => [column.key, cells[index] ?? ""]),
      );
    });
}

/** The value to store: rows with at least one filled cell, as JSON; empty text for none. */
export function formatTableRows(
  rows: TableRow[],
  columns: TableColumn[],
): string {
  const kept = rows
    .map((row) =>
      Object.fromEntries(
        columns.map((column) => [column.key, (row[column.key] ?? "").trim()]),
      ),
    )
    .filter((row) => Object.values(row).some(Boolean));
  return kept.length > 0 ? JSON.stringify(kept) : "";
}

/**
 * A column added up, or null when no row has a readable number. A cell such
 * as "259 CTNS" counts as 259; commas are ignored.
 */
export function sumTableColumn(rows: TableRow[], key: string): string | null {
  const values = rows
    .map((row) => Number.parseFloat((row[key] ?? "").replace(/,/g, "")))
    .filter((value) => Number.isFinite(value) && value >= 0);
  if (values.length === 0) return null;
  return String(
    Math.round(values.reduce((sum, value) => sum + value, 0) * 1000) / 1000,
  );
}

/** One container as the house B/L once stored it: number, optional seal and weight in kg. */
export interface BlContainer {
  number: string;
  seal: string;
  weightKg: string;
}

/** Reads the text back into rows; older lines such as `MSKU1234567, seal 12345` still load. */
export function parseBlContainers(text: string): BlContainer[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const row: BlContainer = { number: "", seal: "", weightKg: "" };
      const parts = line.includes("|")
        ? line.split("|").map((part) => part.trim())
        : line.split(/,\s*(?=seal\b)/i).map((part) => part.trim());
      for (const [index, part] of parts.entries()) {
        const seal = /^seal\s+(.*)$/i.exec(part);
        const weight = /^(.*?)\s*kg$/i.exec(part);
        if (index > 0 && seal) row.seal = seal[1];
        else if (index > 0 && weight) row.weightKg = weight[1];
        else if (index === 0) row.number = part;
      }
      return row;
    });
}

/**
 * The rows of a table field of a document. A house B/L saved before each
 * container had its own goods holds its containers as text, one per line
 * (`MSKU1234567 | Seal A100 | 12500 kg`); those load as rows with the weight
 * in the gross weight column.
 */
export function parseDocumentTableRows(
  kind: TransportDocumentKind,
  field: TransportDocumentField,
  value: string | undefined,
  /** The document's other fields: older delivery documents kept seals apart. */
  fields: Record<string, string | undefined> = {},
): TableRow[] {
  const columns = field.columns ?? [];
  const text = (value ?? "").trim();
  // A delivery order or proof of delivery saved before containers were a
  // table: `MSKU1234567, MSKU7654321` with the seals, in the same order, in
  // `seals`. When the counts differ the seals all go on the first row.
  if (
    (kind === "delivery_order" || kind === "proof_of_delivery") &&
    field.key === "container" &&
    !text.startsWith("[")
  ) {
    const split = (raw: string | undefined) =>
      (raw ?? "")
        .split(/[,\n]/)
        .map((part) => part.trim())
        .filter(Boolean);
    const numbers = split(text);
    const seals = split(fields.seals);
    if (numbers.length === 0 && seals.length === 0) return [];
    const rows = (numbers.length ? numbers : [""]).map((number) => ({
      number,
      size: "",
      seal: "",
    }));
    if (seals.length === rows.length) {
      rows.forEach((row, index) => (row.seal = seals[index]));
    } else {
      rows[0].seal = seals.join(", ");
    }
    return rows;
  }
  if (
    kind === "house_bl" &&
    field.key === "containers" &&
    !text.startsWith("[")
  ) {
    return parseBlContainers(text).map((item) => ({
      number: item.number,
      seal: item.seal,
      goods: "",
      packages: "",
      grossWeight: item.weightKg,
      volume: "",
    }));
  }
  return parseTableRows(value, columns);
}

/**
 * Checks the fields of one document: only known fields, trimmed, empty ones
 * dropped, single-line fields up to 300 characters and blocks up to 2000.
 */
export function cleanTransportDocumentFields(
  kind: TransportDocumentKind,
  fields: Record<string, string>,
):
  | { success: true; data: Record<string, string> }
  | {
      success: false;
      message: string;
    } {
  const known = new Map(
    transportDocumentFields[kind].map((field) => [field.key, field]),
  );
  const cleaned: Record<string, string> = {};
  for (const [key, raw] of Object.entries(fields)) {
    const field = known.get(key);
    if (!field) {
      return {
        success: false,
        message: `${key} is not a field of this document`,
      };
    }
    const value = raw.trim();
    const limit = field.columns ? 20000 : field.multiline ? 2000 : 300;
    if (value.length > limit) {
      return {
        success: false,
        message: `${field.label} must be at most ${limit} characters`,
      };
    }
    if (value) cleaned[key] = value;
  }
  return { success: true, data: cleaned };
}

/** Leads: prospects being won. Stages are deliberately few and in sales order. */
export const leadStageKeys = [
  "new",
  "contacted",
  "replied",
  "interested",
  "quoted",
  "won",
  "lost",
] as const;
export type LeadStage = (typeof leadStageKeys)[number];

/**
 * Two pipelines that are never mixed. A lead found by a campaign is
 * "generated"; every other lead is "manual". The pipeline comes from the
 * lead's source, which is set once: a lead cannot be logged by hand as
 * "campaign", and the source cannot be changed afterwards.
 */
export const leadPipelineKeys = ["manual", "generated"] as const;
export type LeadPipeline = (typeof leadPipelineKeys)[number];

export function leadPipelineOf(source: string): LeadPipeline {
  return source === "campaign" ? "generated" : "manual";
}

/** The stages of each pipeline, in order. Replied and Interested are for generated leads only. */
export function leadStagesFor(pipeline: LeadPipeline): readonly LeadStage[] {
  return pipeline === "generated"
    ? leadStageKeys
    : leadStageKeys.filter(
        (stage) => stage !== "replied" && stage !== "interested",
      );
}

/** A lead that is neither won nor lost. */
export const leadOpenStageKeys: readonly LeadStage[] = [
  "new",
  "contacted",
  "replied",
  "interested",
  "quoted",
];

/** Sources a person can pick when logging a lead; "campaign" leads only come from promoting a prospect. */
export const leadCreateSourceKeys = [
  "quote_request",
  "referral",
  "walk_in",
  "phone",
  "email",
  "other",
] as const;
export type LeadCreateSource = (typeof leadCreateSourceKeys)[number];
export const leadSourceKeys = [...leadCreateSourceKeys, "campaign"] as const;
export type LeadSource = (typeof leadSourceKeys)[number];

const leadDateField = (field: string) =>
  z
    .string({ error: `${field} must be a date such as 2026-10-31` })
    .refine(
      (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && isRealDateTime(value),
      { error: `${field} must be a date such as 2026-10-31` },
    )
    .nullish()
    .transform((value) => value ?? null);

const leadEmailField = z
  .string({ error: "email must be text" })
  .transform((value) => value.trim())
  .refine((value) => value === "" || EMAIL_PATTERN.test(value), {
    error: "email must be a valid email address",
  })
  .nullish()
  .transform((value) => value || null);

export const leadCreateInputSchema = z.object(
  {
    companyName: requiredText("companyName", 160),
    contactName: optionalText("contactName", 160),
    email: leadEmailField,
    phone: phoneField,
    address: optionalText("address", 500),
    source: z
      .enum(leadCreateSourceKeys, {
        error: "source is not a supported lead source",
      })
      .default("other"),
    notes: optionalText("notes", 2000),
    nextFollowUp: leadDateField("nextFollowUp"),
    quoteRequestId: uuidField("quoteRequestId")
      .nullish()
      .transform((value) => value ?? null),
  },
  objectError("A lead object is required"),
);
export type LeadCreateInput = z.infer<typeof leadCreateInputSchema>;

/** Any subset of fields. `owner: "me"` takes the lead; `owner: null` releases it. */
export const leadUpdateInputSchema = z
  .object(
    {
      companyName: requiredText("companyName", 160),
      contactName: optionalText("contactName", 160),
      email: leadEmailField,
      phone: phoneField,
      address: optionalText("address", 500),
      notes: optionalText("notes", 2000),
      nextFollowUp: leadDateField("nextFollowUp"),
      stage: z.enum(leadStageKeys, { error: "stage is not a supported stage" }),
      lostReason: optionalText("lostReason", 500),
      customerCompanyId: uuidField("customerCompanyId"),
      owner: z
        .string({ error: 'owner must be "me", a staff member\'s ID or null' })
        .refine((value) => value === "me" || isUuid(value), {
          error: 'owner must be "me", a staff member\'s ID or null',
        })
        .nullable(),
    },
    objectError("A lead update object is required"),
  )
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    error: "At least one lead field must be provided",
  });
export type LeadUpdateInput = z.infer<typeof leadUpdateInputSchema>;

export const leadActivityKinds = [
  "call",
  "visit",
  "email",
  "meeting",
  "note",
] as const;
export type LeadActivityKind = (typeof leadActivityKinds)[number];

/** A follow-up with a lead: a call, visit, email or meeting, or a note. */
export const leadActivityInputSchema = z.object(
  {
    kind: z.enum(leadActivityKinds, {
      error: `kind must be one of ${leadActivityKinds.join(", ")}`,
    }),
    note: requiredText("note", 2000),
    occurredAt: z
      .string({ error: "occurredAt must be a date and time" })
      .refine(isRealDateTime, {
        error: "occurredAt must be a date and time",
      })
      .transform((value) => new Date(value).toISOString())
      .nullish()
      .transform((value) => value ?? null),
  },
  objectError("An activity object is required"),
);

/** Lead-generation campaigns (plan: docs/crm-lead-generation-plan.md). */
export const campaignStatusKeys = ["active", "paused", "archived"] as const;
export type CampaignStatus = (typeof campaignStatusKeys)[number];

const keywordList = (field: string, most: number) =>
  z
    .array(requiredText(field, 100), {
      error: `${field} must be a list of words or phrases`,
    })
    .max(most, { error: `${field} can have at most ${most} entries` })
    .transform((words) => [...new Set(words)]);

const campaignFields = {
  name: requiredText("name", 160),
  targetService: requiredText("targetService", 160),
  targetIndustry: requiredText("targetIndustry", 160),
  targetLocation: requiredText("targetLocation", 160),
  searchKeywords: keywordList("searchKeywords", 20),
  excludedKeywords: keywordList("excludedKeywords", 50),
  minRating: z
    .number({ error: "minRating must be a number from 0 to 5" })
    .min(0, { error: "minRating must be a number from 0 to 5" })
    .max(5, { error: "minRating must be a number from 0 to 5" })
    .refine((value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-9, {
      error: "minRating can have one decimal place",
    })
    .nullish()
    .transform((value) => value ?? null),
  requireWebsite: z.boolean({ error: "requireWebsite must be true or false" }),
  idealCustomerProfile: optionalText("idealCustomerProfile", 2000),
  disqualifiers: optionalText("disqualifiers", 2000),
  generateEmails: z.boolean({ error: "generateEmails must be true or false" }),
  emailContext: optionalText("emailContext", 2000),
  emailCta: optionalText("emailCta", 500),
  qualificationThreshold: z
    .number({
      error: "qualificationThreshold must be a whole number from 0 to 100",
    })
    .int({
      error: "qualificationThreshold must be a whole number from 0 to 100",
    })
    .min(0, {
      error: "qualificationThreshold must be a whole number from 0 to 100",
    })
    .max(100, {
      error: "qualificationThreshold must be a whole number from 0 to 100",
    }),
  maxProspects: z
    .number({ error: "maxProspects must be a whole number from 1 to 500" })
    .int({ error: "maxProspects must be a whole number from 1 to 500" })
    .min(1, { error: "maxProspects must be a whole number from 1 to 500" })
    .max(500, { error: "maxProspects must be a whole number from 1 to 500" }),
};

/** What to find and how to judge it; what is left out takes the usual value (set by the API). */
export const campaignCreateInputSchema = z.object(
  {
    name: campaignFields.name,
    targetService: campaignFields.targetService,
    targetIndustry: campaignFields.targetIndustry,
    targetLocation: campaignFields.targetLocation,
    searchKeywords: campaignFields.searchKeywords.optional(),
    excludedKeywords: campaignFields.excludedKeywords.optional(),
    minRating: campaignFields.minRating,
    requireWebsite: campaignFields.requireWebsite.optional(),
    idealCustomerProfile: campaignFields.idealCustomerProfile,
    disqualifiers: campaignFields.disqualifiers,
    generateEmails: campaignFields.generateEmails.optional(),
    emailContext: campaignFields.emailContext,
    emailCta: campaignFields.emailCta,
    qualificationThreshold: campaignFields.qualificationThreshold.optional(),
    maxProspects: campaignFields.maxProspects.optional(),
  },
  objectError("A campaign object is required"),
);
export type CampaignCreateInput = z.infer<typeof campaignCreateInputSchema>;

/** Any subset of the fields, and the status (pause, resume or archive). */
export const campaignUpdateInputSchema = z
  .object(
    {
      ...campaignFields,
      status: z.enum(campaignStatusKeys, {
        error: `status must be one of ${campaignStatusKeys.join(", ")}`,
      }),
    },
    objectError("A campaign update object is required"),
  )
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    error: "Nothing to update",
  });
export type CampaignUpdateInput = z.infer<typeof campaignUpdateInputSchema>;

/** The prospects to add to the leads board, at most 100 at a time. */
export const prospectPromoteInputSchema = z.object(
  {
    prospectIds: z
      .array(uuidField("prospectIds"), {
        error: "prospectIds must be a list of prospect IDs",
      })
      .min(1, { error: "Choose at least one prospect" })
      .max(100, { error: "At most 100 prospects can be added at a time" })
      .transform((ids) => [...new Set(ids)]),
  },
  objectError("A prospectIds list is required"),
);
export type ProspectPromoteInput = z.infer<typeof prospectPromoteInputSchema>;

/** Sales hub: prospects to dismiss from the lead pool (or bring back), at most 200 at a time. */
export const poolDismissInputSchema = z.object(
  {
    prospectIds: z
      .array(uuidField("prospectIds"), {
        error: "prospectIds must be a list of prospect IDs",
      })
      .min(1, { error: "Choose at least one business" })
      .max(200, { error: "At most 200 businesses can be changed at a time" })
      .transform((ids) => [...new Set(ids)]),
    dismissed: z.boolean({ error: "dismissed must be true or false" }),
  },
  objectError("prospectIds and dismissed are required"),
);
export type PoolDismissInput = z.infer<typeof poolDismissInputSchema>;

/** Sales hub: email addresses to check against the do-not-email list (the Address book asks for the page it shows). */
export const salesSuppressionCheckInputSchema = z.object(
  {
    emails: z
      .array(z.string({ error: "emails must be a list of addresses" }), {
        error: "emails must be a list of addresses",
      })
      .max(5000, { error: "At most 5000 addresses can be checked at a time" }),
  },
  objectError("emails is required"),
);
export type SalesSuppressionCheckInput = z.infer<
  typeof salesSuppressionCheckInputSchema
>;

/** Prospects to draft an outreach email for. Drafting is a paid AI call, so the batch is small. */
export const outreachDraftCreateInputSchema = z.object(
  {
    prospectIds: z
      .array(uuidField("prospectIds"), {
        error: "prospectIds must be a list of prospect IDs",
      })
      .min(1, { error: "Choose at least one business" })
      .max(20, { error: "At most 20 emails can be drafted at a time" })
      .transform((ids) => [...new Set(ids)]),
  },
  objectError("A prospectIds list is required"),
);
export type OutreachDraftCreateInput = z.infer<
  typeof outreachDraftCreateInputSchema
>;

/** A person's edit of a pending draft. */
export const outreachDraftEditInputSchema = z.object(
  {
    recipientEmail: emailField,
    subject: requiredText("subject", 200),
    body: requiredText("body", 5000),
  },
  objectError("recipientEmail, subject and body are required"),
);
export type OutreachDraftEditInput = z.infer<
  typeof outreachDraftEditInputSchema
>;

export const outreachDraftRejectInputSchema = z.object(
  { reason: optionalText("reason", 500) },
  objectError("The rejection must be a JSON object"),
);
export type OutreachDraftRejectInput = z.infer<
  typeof outreachDraftRejectInputSchema
>;

export const outreachDraftBatchInputSchema = z.object(
  {
    draftIds: z
      .array(uuidField("draftIds"), {
        error: "draftIds must be a list of draft IDs",
      })
      .min(1, { error: "Choose at least one draft" })
      .max(50, { error: "At most 50 drafts can be approved at a time" })
      .transform((ids) => [...new Set(ids)]),
  },
  objectError("A draftIds list is required"),
);
export type OutreachDraftBatchInput = z.infer<
  typeof outreachDraftBatchInputSchema
>;

/** Support requests (Evans, 2026-11-03): a problem, a feature wish or a question. */
export const supportRequestKinds = ["problem", "feature", "question"] as const;
export const supportRequestStatuses = ["new", "in_progress", "done"] as const;

export const supportRequestInputSchema = z.object(
  {
    kind: z.enum(supportRequestKinds, {
      error: "kind must be problem, feature or question",
    }),
    description: requiredText("description", 4000),
    pagePath: optionalText("pagePath", 500),
    userAgent: optionalText("userAgent", 500),
    lastError: optionalText("lastError", 1000),
  },
  objectError("A support request object is required"),
);
export type SupportRequestInput = z.infer<typeof supportRequestInputSchema>;

/** A reply on a support ticket, from the super admin or the person who sent it. */
export const supportReplyInputSchema = z.object(
  { body: requiredText("body", 4000) },
  objectError("A reply object is required"),
);

/**
 * The browser push services a subscription may point at. The API posts to the
 * stored address, so anything else (an internal address, say) is refused.
 */
const pushServiceHost =
  /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

/** True for an https address on one of the browser push services. */
export function isPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (url.port === "" || url.port === "443") &&
      pushServiceHost.test(url.hostname)
    );
  } catch {
    return false;
  }
}

const pushKey = (field: string) =>
  requiredText(field, 256).refine((value) => /^[A-Za-z0-9_-]+=*$/.test(value), {
    error: `${field} is not a valid push key`,
  });

/** A browser agreeing to receive notifications (Evans, 2026-11-04). */
export const pushSubscriptionInputSchema = z.object(
  {
    endpoint: requiredText("endpoint", 2048).refine(isPushEndpoint, {
      error: "endpoint must be a browser push service address",
    }),
    keys: z.object(
      { p256dh: pushKey("p256dh"), auth: pushKey("auth") },
      objectError("keys are required"),
    ),
  },
  objectError("A push subscription object is required"),
);
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;

export const pushUnsubscribeInputSchema = z.object(
  { endpoint: requiredText("endpoint", 2048) },
  objectError("An endpoint is required"),
);

export const supportRequestStatusSchema = z.object(
  {
    status: z.enum(supportRequestStatuses, {
      error: "status must be new, in_progress or done",
    }),
  },
  objectError("A status object is required"),
);

/**
 * Business expenses: what it costs to run BJH (salaries, fuel, rent, tax...),
 * not tied to a client's job. Costs paid for a client's job are job costs
 * (charges), kept on the job. Groups are in the order the form lists them.
 */
export const expenseCategoryGroups = [
  {
    key: "payroll",
    label: "Staff and payroll",
    categories: [
      { key: "salaries", label: "Salaries and wages" },
      { key: "ssnit", label: "SSNIT and pension" },
      { key: "paye", label: "PAYE (staff income tax)" },
      { key: "bonuses", label: "Bonuses and commissions" },
      { key: "staff_allowances", label: "Staff allowances" },
      { key: "staff_medical", label: "Staff medical and welfare" },
    ],
  },
  {
    key: "vehicles",
    label: "Vehicles and transport",
    categories: [
      { key: "fuel", label: "Fuel" },
      { key: "vehicle_repairs", label: "Vehicle repairs and servicing" },
      { key: "tyres_parts", label: "Tyres and spare parts" },
      { key: "vehicle_insurance", label: "Vehicle insurance" },
      { key: "roadworthy", label: "Roadworthy and vehicle licensing" },
      { key: "tolls_parking", label: "Tolls and parking" },
      { key: "driver_trip", label: "Driver trip allowances" },
      { key: "vehicle_hire", label: "Truck and vehicle hire" },
      { key: "staff_transport", label: "Staff transport (taxi, trotro)" },
    ],
  },
  {
    key: "operations",
    label: "Operations",
    categories: [
      { key: "casual_labour", label: "Casual labour and loaders" },
      { key: "equipment_hire", label: "Forklift and equipment hire" },
      { key: "packaging", label: "Packaging and materials" },
      { key: "warehouse_upkeep", label: "Warehouse upkeep" },
      { key: "safety_gear", label: "Uniforms and safety gear" },
      { key: "courier", label: "Courier and postage" },
    ],
  },
  {
    key: "premises",
    label: "Office and premises",
    categories: [
      { key: "rent", label: "Rent" },
      { key: "electricity", label: "Electricity" },
      { key: "water", label: "Water" },
      { key: "internet_phone", label: "Internet, phone and airtime" },
      { key: "security_cleaning", label: "Security and cleaning" },
      { key: "premises_repairs", label: "Office repairs and maintenance" },
      { key: "furniture_equipment", label: "Furniture and office equipment" },
    ],
  },
  {
    key: "taxes",
    label: "Taxes and statutory",
    categories: [
      { key: "vat", label: "VAT, NHIL and GETFund payments" },
      { key: "income_tax", label: "Company income tax" },
      { key: "withholding_tax", label: "Withholding tax" },
      { key: "permits_licences", label: "Business permits and licences" },
      { key: "customs_licence", label: "Customs broker licence and fees" },
      { key: "assembly_levies", label: "District assembly levies" },
      { key: "fines_penalties", label: "Fines and penalties" },
    ],
  },
  {
    key: "admin",
    label: "Admin and services",
    categories: [
      { key: "stationery", label: "Stationery and printing" },
      { key: "software", label: "Software and subscriptions" },
      { key: "professional_fees", label: "Accounting and legal fees" },
      { key: "marketing", label: "Marketing and advertising" },
      { key: "travel", label: "Travel and accommodation" },
      { key: "meals", label: "Meals and entertainment" },
      { key: "training", label: "Training" },
      { key: "donations", label: "Donations and gifts" },
    ],
  },
  {
    key: "finance",
    label: "Banking and finance",
    categories: [
      { key: "bank_charges", label: "Bank and MoMo charges" },
      { key: "loan_repayment", label: "Loan repayments" },
      { key: "interest", label: "Interest" },
      { key: "business_insurance", label: "Business insurance" },
      { key: "exchange_loss", label: "Exchange rate losses" },
    ],
  },
  {
    key: "other",
    label: "Other",
    categories: [{ key: "other", label: "Other (describe it)" }],
  },
] as const;

export type ExpenseGroupKey = (typeof expenseCategoryGroups)[number]["key"];
export type ExpenseCategoryKey =
  (typeof expenseCategoryGroups)[number]["categories"][number]["key"];
export const expenseCategoryKeys = expenseCategoryGroups.flatMap((group) =>
  group.categories.map((category) => category.key),
) as [ExpenseCategoryKey, ...ExpenseCategoryKey[]];
export const expenseGroupKeys = expenseCategoryGroups.map(
  (group) => group.key,
) as [ExpenseGroupKey, ...ExpenseGroupKey[]];
/** The group a category belongs to. */
export function expenseGroupOf(category: string): ExpenseGroupKey | null {
  return (
    expenseCategoryGroups.find((group) =>
      group.categories.some((entry) => entry.key === category),
    )?.key ?? null
  );
}
/** Payroll shows salaries, so only the super admin sees or records it. */
export const restrictedExpenseGroups: readonly ExpenseGroupKey[] = ["payroll"];

export const expensePaymentMethods = [
  { key: "cash", label: "Cash" },
  { key: "bank_transfer", label: "Bank transfer" },
  { key: "mobile_money", label: "Mobile money" },
  { key: "cheque", label: "Cheque" },
  { key: "card", label: "Card" },
  { key: "direct_debit", label: "Direct debit / standing order" },
  { key: "other", label: "Other" },
] as const;
export type ExpensePaymentMethod =
  (typeof expensePaymentMethods)[number]["key"];
const expensePaymentMethodKeys = expensePaymentMethods.map(
  (method) => method.key,
) as [ExpensePaymentMethod, ...ExpensePaymentMethod[]];

export const expenseInputSchema = z
  .object(
    {
      spentOn: isoDate("spentOn"),
      category: z.enum(expenseCategoryKeys, {
        error: "category must be one of the listed expense categories",
      }),
      description: optionalText("description", 300),
      payee: optionalText("payee", 200),
      amountMinor: z
        .number({ error: "amountMinor must be a whole number of minor units" })
        .int({ error: "amountMinor must be a whole number of minor units" })
        .min(1, { error: "amountMinor must be more than zero" })
        .max(MAX_MINOR_AMOUNT, { error: "amountMinor is too large" }),
      currency: currencyCode("currency"),
      paymentMethod: z.enum(expensePaymentMethodKeys, {
        error: `paymentMethod must be one of ${expensePaymentMethodKeys.join(", ")}`,
      }),
      reference: optionalText("reference", 200),
      note: optionalText("note", 2000),
    },
    objectError("An expense object is required"),
  )
  .refine((value) => value.category !== "other" || value.description, {
    error: "Describe the expense when the category is Other",
    path: ["description"],
  });
export type ExpenseInput = z.infer<typeof expenseInputSchema>;

/** Filters for the expense list; every one is optional. */
export const expenseQuerySchema = z.object({
  from: isoDate("from")
    .nullish()
    .transform((value) => value || null),
  to: isoDate("to")
    .nullish()
    .transform((value) => value || null),
  group: z
    .enum(expenseGroupKeys, { error: "group is not a known expense group" })
    .nullish()
    .transform((value) => value ?? null),
  category: z
    .enum(expenseCategoryKeys, {
      error: "category is not a known expense category",
    })
    .nullish()
    .transform((value) => value ?? null),
  paymentMethod: z
    .enum(expensePaymentMethodKeys, {
      error: "paymentMethod is not a known payment method",
    })
    .nullish()
    .transform((value) => value ?? null),
  currency: currencyCode("currency")
    .nullish()
    .transform((value) => value ?? null),
  search: optionalText("search", 100),
  includeVoided: z
    .enum(["true", "false"], { error: "includeVoided must be true or false" })
    .nullish()
    .transform((value) => value === "true"),
});
export type ExpenseQuery = z.infer<typeof expenseQuerySchema>;

export const expenseVoidInputSchema = z.object(
  { reason: requiredText("reason", 300) },
  objectError("A reason is required"),
);
