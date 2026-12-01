import { Module } from "@nestjs/common";
import type { MiddlewareConsumer, NestModule } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import { ActivityController } from "./activity/activity.controller";
import { ActivityLogMiddleware } from "./activity/activity.middleware";
import { RequestErrorFilter } from "./request-error.filter";
import { AuthModule } from "./auth/auth.module";
import { PasswordResetController } from "./auth/password-reset.controller";
import { PasswordResetService } from "./auth/password-reset.service";
import { DatabaseModule } from "./database/database.module";
import { HealthController } from "./health.controller";
import { WorkspaceController } from "./workspace/workspace.controller";
import {
  DocumentLibraryController,
  DocumentsController,
} from "./documents/documents.controller";
import { DocumentsService } from "./documents/documents.service";
import { ExtractionsController } from "./documents/extractions.controller";
import { ExtractionsService } from "./documents/extractions.service";
import {
  DOCUMENT_READER,
  createDocumentReader,
} from "./documents/document-reader";
import {
  DOCUMENT_STORAGE,
  SupabaseDocumentStorage,
} from "./documents/document-storage.port";
import {
  JobDetailsController,
  TasksController,
  ChecklistsController,
} from "./jobs/job-details.controller";
import { JobDetailsService } from "./jobs/job-details.service";
import { JobCorrespondenceController } from "./jobs/job-correspondence.controller";
import { JobCorrespondenceService } from "./jobs/job-correspondence.service";
import {
  AdminNotificationsController,
  ClientMessagesController,
  JobMessagesController,
} from "./notifications/notifications.controller";
import { NotificationDispatcher } from "./notifications/notification-dispatcher.service";
import { NotificationsService } from "./notifications/notifications.service";
import {
  EMAIL_PROVIDER,
  INQUIRY_EMAIL_PROVIDER,
  OUTREACH_EMAIL_PROVIDER,
  REPLY_EMAIL_PROVIDER,
  createReplySender,
  SMS_PROVIDER,
  createEmailProvider,
  createOutreachEmailProvider,
  createInquiryEmailProvider,
  createSmsProvider,
} from "./notifications/providers";
import {
  MAILBOX_ALERTS,
  createMailboxAlerts,
  watchSending,
} from "./notifications/mailbox-alerts";
import type { MailboxAlerts } from "./notifications/mailbox-alerts";
import { RequestCopyService } from "./intake/request-copy.service";
import { ChatController } from "./chat/chat.controller";
import { AssistantController } from "./assistant/assistant.controller";
import {
  ASSISTANT_CLAUDE,
  AssistantService,
} from "./assistant/assistant.service";
import { claudeFromEnvironment } from "./ai/claude";
import { createBusinessSearchProvider } from "./leads/apify-business-search";
import { BUSINESS_SEARCH_PROVIDER } from "./leads/business-search";
import type { BusinessSearchProvider } from "./leads/business-search";
import { LeadRunPipeline } from "./leads/lead-run-pipeline.service";
import {
  PROSPECT_SCORER,
  createProspectScorer,
} from "./leads/prospect-scoring";
import {
  WEBSITE_CONTACT_FINDER,
  createWebsiteContactFinder,
} from "./leads/website-contacts";
import { ChatService } from "./chat/chat.service";
import { TeamPerformanceService } from "./performance/team-performance.service";
import { PerformanceController } from "./performance/performance.controller";
import { PerformanceService } from "./performance/performance.service";
import { TeamChatController } from "./team-chat/team-chat.controller";
import { TeamChatService } from "./team-chat/team-chat.service";
import { StaffNotificationsController } from "./notifications/staff-notifications.controller";
import { StaffNotificationsService } from "./notifications/staff-notifications.service";
import { JobAssignmentsController } from "./jobs/job-assignments.controller";
import { JobAssignmentsService } from "./jobs/job-assignments.service";
import { JobsController } from "./jobs/jobs.controller";
import { TrackingController } from "./tracking/tracking.controller";
import { TrackingService } from "./tracking/tracking.service";
import { JobsService } from "./jobs/jobs.service";
import { ClientJobReportsController } from "./jobs/client-job-report.controller";
import { ClientJobReportService } from "./jobs/client-job-report.service";
import { CustomersController } from "./customers/customers.controller";
import { CustomersService } from "./customers/customers.service";
import {
  CAMPAIGN_DRAFTER,
  createCampaignDrafter,
} from "./leads/campaign-drafting";
import { CampaignsController } from "./leads/campaigns.controller";
import { CampaignsService } from "./leads/campaigns.service";
import { LeadsController } from "./leads/leads.controller";
import { LeadsService } from "./leads/leads.service";
import {
  OUTREACH_DRAFTER,
  createOutreachDrafter,
} from "./sales/outreach-drafting";
import { SalesController } from "./sales/sales.controller";
import { SalesUnsubscribeController } from "./sales/sales-unsubscribe.controller";
import { SalesService } from "./sales/sales.service";
import { SalesMailboxService } from "./sales/sales-mailbox.service";
import { QuoteRequestsController } from "./quotations/quote-requests.controller";
import { QuoteRequestsService } from "./quotations/quote-requests.service";
import { SettingsController } from "./settings/settings.controller";
import { SettingsService } from "./settings/settings.service";
import { JobChargesController } from "./finance/job-charges.controller";
import { JobChargesService } from "./finance/job-charges.service";
import {
  InvoicesController,
  ClientInvoicesController,
  FinanceSummaryController,
  OutstandingInvoicesController,
  InvoiceRegisterController,
  PaymentsController,
  CreditsController,
  ReceiptsController,
} from "./finance/invoices.controller";
import { InvoicesService } from "./finance/invoices.service";
import { InboundEmailController } from "./intake/inbound-email.controller";
import { KnowledgeController } from "./intake/knowledge.controller";
import { InboundEmailService } from "./intake/inbound-email.service";
import { EmailAssistantService } from "./intake/email-assistant.service";
import { MailboxReaderService } from "./intake/mailbox-reader.service";
import { REPLY_DRAFTER, createReplyDrafter } from "./intake/reply-drafter";
import {
  MESSAGE_DRAFTER,
  createMessageDrafter,
} from "./notifications/message-drafter";
import { MessageDraftsService } from "./notifications/message-drafts.service";
import {
  EMAIL_EXTRACTOR,
  createEmailExtractor,
} from "./intake/email-extractor";
import {
  JobReportsController,
  StatementsController,
} from "./finance/statements.controller";
import { StatementsService } from "./finance/statements.service";
import { ExpensesController } from "./finance/expenses.controller";
import { ExpensesService } from "./finance/expenses.service";
import { JobReportService } from "./finance/job-report.service";
import {
  DeliveriesController,
  DriversController,
  VehiclesController,
} from "./transport/transport.controller";
import {
  ShippingDocumentsController,
  TransportDocumentsController,
} from "./transport/transport-documents.controller";
import { TransportDocumentsService } from "./transport/transport-documents.service";
import { TransportService } from "./transport/transport.service";
import {
  JobStockController,
  StockReportController,
  WarehouseLocationsController,
} from "./warehouse/warehouse.controller";
import { WarehouseService } from "./warehouse/warehouse.service";
import { QuotesController } from "./quotations/quotes.controller";
import { QuotesService } from "./quotations/quotes.service";
import { ReportsController } from "./reports/reports.controller";
import { ReportPdfService } from "./reports/report-pdf.service";
import { SupportController } from "./support/support.controller";
import { SupportService } from "./support/support.service";
import { PushController } from "./push/push.controller";
import { PUSH_PROVIDER, createPushProvider } from "./push/push-provider";
import { PushService } from "./push/push.service";

@Module({
  imports: [
    ThrottlerModule.forRoot([{ name: "default", ttl: 60_000, limit: 30 }]),
    DatabaseModule,
    AuthModule,
  ],
  controllers: [
    HealthController,
    WorkspaceController,
    PasswordResetController,
    QuoteRequestsController,
    QuotesController,
    SettingsController,
    CustomersController,
    LeadsController,
    CampaignsController,
    SalesController,
    SalesUnsubscribeController,
    JobsController,
    TrackingController,
    ClientJobReportsController,
    JobAssignmentsController,
    StaffNotificationsController,
    ChatController,
    PerformanceController,
    TeamChatController,
    AssistantController,
    JobDetailsController,
    JobCorrespondenceController,
    AdminNotificationsController,
    JobMessagesController,
    ClientMessagesController,
    JobChargesController,
    InvoicesController,
    ClientInvoicesController,
    OutstandingInvoicesController,
    InvoiceRegisterController,
    ReceiptsController,
    FinanceSummaryController,
    ReportsController,
    PaymentsController,
    CreditsController,
    StatementsController,
    ExpensesController,
    JobReportsController,
    InboundEmailController,
    KnowledgeController,
    DriversController,
    VehiclesController,
    DeliveriesController,
    TransportDocumentsController,
    ShippingDocumentsController,
    WarehouseLocationsController,
    JobStockController,
    StockReportController,
    TasksController,
    ChecklistsController,
    DocumentsController,
    DocumentLibraryController,
    ExtractionsController,
    ActivityController,
    SupportController,
    PushController,
  ],
  providers: [
    QuoteRequestsService,
    QuotesService,
    SettingsService,
    CustomersService,
    LeadsService,
    CampaignsService,
    {
      provide: BUSINESS_SEARCH_PROVIDER,
      useFactory: () => createBusinessSearchProvider(process.env),
    },
    {
      provide: WEBSITE_CONTACT_FINDER,
      inject: [BUSINESS_SEARCH_PROVIDER],
      useFactory: (search: BusinessSearchProvider) =>
        createWebsiteContactFinder(search.name),
    },
    { provide: PROSPECT_SCORER, useFactory: () => createProspectScorer() },
    { provide: CAMPAIGN_DRAFTER, useFactory: () => createCampaignDrafter() },
    SalesService,
    SalesMailboxService,
    { provide: OUTREACH_DRAFTER, useFactory: () => createOutreachDrafter() },
    LeadRunPipeline,
    JobsService,
    ClientJobReportService,
    JobAssignmentsService,
    StaffNotificationsService,
    ChatService,
    TeamPerformanceService,
    PerformanceService,
    TeamChatService,
    AssistantService,
    {
      provide: ASSISTANT_CLAUDE,
      useFactory: () => {
        // The same model as every other AI feature (`CLAUDE_MODEL`).
        return claudeFromEnvironment(process.env, { timeoutMs: 120_000 });
      },
    },
    JobDetailsService,
    JobCorrespondenceService,
    PasswordResetService,
    NotificationsService,
    TrackingService,
    NotificationDispatcher,
    MessageDraftsService,
    { provide: MESSAGE_DRAFTER, useFactory: () => createMessageDrafter() },
    {
      // Alerts go out through their own connections to the quotes and sales
      // mailboxes, so they never pass through the watched senders below.
      provide: MAILBOX_ALERTS,
      useFactory: () =>
        createMailboxAlerts(process.env, {
          quotes: createEmailProvider(process.env),
          sales: createOutreachEmailProvider(process.env),
        }),
    },
    {
      provide: EMAIL_PROVIDER,
      inject: [MAILBOX_ALERTS],
      useFactory: (alerts: MailboxAlerts) =>
        watchSending(createEmailProvider(process.env), "quotes", alerts),
    },
    {
      provide: OUTREACH_EMAIL_PROVIDER,
      inject: [MAILBOX_ALERTS],
      useFactory: (alerts: MailboxAlerts) =>
        watchSending(createOutreachEmailProvider(process.env), "sales", alerts),
    },
    {
      provide: INQUIRY_EMAIL_PROVIDER,
      inject: [MAILBOX_ALERTS],
      useFactory: (alerts: MailboxAlerts) =>
        watchSending(
          createInquiryEmailProvider(process.env),
          "inquiries",
          alerts,
        ),
    },
    {
      provide: REPLY_EMAIL_PROVIDER,
      inject: [MAILBOX_ALERTS],
      useFactory: (alerts: MailboxAlerts) => {
        const sender = createReplySender(process.env);
        return sender
          ? { ...sender, email: watchSending(sender.email, "replies", alerts) }
          : null;
      },
    },
    { provide: SMS_PROVIDER, useFactory: () => createSmsProvider(process.env) },
    JobChargesService,
    InvoicesService,
    ReportPdfService,
    StatementsService,
    ExpensesService,
    JobReportService,
    InboundEmailService,
    { provide: EMAIL_EXTRACTOR, useFactory: () => createEmailExtractor() },
    EmailAssistantService,
    MailboxReaderService,
    RequestCopyService,
    { provide: REPLY_DRAFTER, useFactory: () => createReplyDrafter() },
    TransportService,
    TransportDocumentsService,
    WarehouseService,
    DocumentsService,
    ExtractionsService,
    { provide: DOCUMENT_READER, useFactory: () => createDocumentReader() },
    { provide: DOCUMENT_STORAGE, useClass: SupabaseDocumentStorage },
    SupportService,
    PushService,
    {
      provide: PUSH_PROVIDER,
      useFactory: () => createPushProvider(process.env),
    },
    ActivityLogMiddleware,
    { provide: APP_FILTER, useClass: RequestErrorFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(ActivityLogMiddleware).forRoutes("*");
  }
}
