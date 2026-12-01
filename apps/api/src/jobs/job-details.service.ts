import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  checklistUpdateSchema,
  etaInputSchema,
  isUuid,
  jobChecklistFor,
  jobPartyInputSchema,
  jobTaskInputSchema,
  parseContract,
  referenceKindAllowedFor,
  reminderInputSchema,
  shipmentReferenceInputSchema,
  staffRoleKeys,
  taskCompletionSchema,
  todoInputSchema,
} from "@bjh/contracts";
import type {
  ChecklistStatus,
  ServiceLine,
  StaffRoleKey,
} from "@bjh/contracts";
import {
  DatabasePort,
  EtaEventRecord,
  JobPartyRecord,
  JobTaskRecord,
  JobRecord,
  JobScope,
  ShipmentReferenceRecord,
  StaffNotificationRecord,
} from "../database/database.port";
import {
  STAFF_AUTH_DIRECTORY,
  staffDisplayName,
} from "../auth/staff-admin.port";
import type { StaffAuthDirectory } from "../auth/staff-admin.port";
import { etaMessage } from "../notifications/notification-messages";
import { NotificationsService } from "../notifications/notifications.service";
import { isValidContainerNumber } from "../documents/document-extraction";
import { JobsService } from "./jobs.service";

/** A job's checklist as the web shows it: the sheet's sections with each item's state. */
export interface ShownChecklist {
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
}

/** One unfinished job's checklist progress, for the Checklists page. */
export interface ChecklistProgress {
  jobId: string;
  fileNumber: string;
  customerCompanyName: string | null;
  serviceLine: ServiceLine;
  total: number;
  done: number;
  notNeeded: number;
}

/** A task as the web shows it: with the assigned person's display name. */
export type ShownTask = JobTaskRecord & { assignedUserName: string | null };

/** Parties, shipment references, manual ETA and tasks on a job. */
@Injectable()
export class JobDetailsService {
  constructor(
    @Inject(DatabasePort) private readonly database: DatabasePort,
    @Inject(JobsService) private readonly jobs: JobsService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
    @Inject(STAFF_AUTH_DIRECTORY) private readonly auth: StaffAuthDirectory,
  ) {}

  async listParties(id: string, scope: JobScope): Promise<JobPartyRecord[]> {
    const job = await this.jobs.get(id, scope);
    return this.database.listJobParties(job.id);
  }

  async addParty(
    id: string,
    input: unknown,
    createdBy: string,
    scope: JobScope,
  ): Promise<JobPartyRecord> {
    const job = await this.editableJob(id, scope);
    const parsed = parseContract(jobPartyInputSchema, input);
    if (!parsed.success) throw new BadRequestException(parsed.message);
    return this.database.addJobParty({
      jobId: job.id,
      ...parsed.data,
      createdBy,
    });
  }

  async removeParty(
    id: string,
    partyId: string,
    removedBy: string,
    scope: JobScope,
  ): Promise<{ removed: true }> {
    const job = await this.editableJob(id, scope);
    if (
      !isUuid(partyId) ||
      !(await this.database.removeJobParty(job.id, partyId, removedBy))
    ) {
      throw new NotFoundException("Party was not found on this job");
    }
    return { removed: true };
  }

  async listReferences(
    id: string,
    scope: JobScope,
  ): Promise<ShipmentReferenceRecord[]> {
    const job = await this.jobs.get(id, scope);
    return this.database.listShipmentReferences(job.id);
  }

  async addReference(
    id: string,
    input: unknown,
    createdBy: string,
    scope: JobScope,
  ): Promise<ShipmentReferenceRecord> {
    const job = await this.editableJob(id, scope);
    const parsed = parseContract(shipmentReferenceInputSchema, input);
    if (!parsed.success) throw new BadRequestException(parsed.message);
    const { kind, sealNumber, parentReferenceId } = parsed.data;
    // Container numbers are stored as printed (no spaces, capitals) and must
    // pass the ISO 6346 check digit, which catches nearly every typo.
    const value =
      kind === "container"
        ? parsed.data.value.replace(/\s+/g, "").toUpperCase()
        : parsed.data.value;
    if (kind === "container" && !isValidContainerNumber(value)) {
      throw new BadRequestException(
        `${value} is not a valid container number: check the letters and digits against the bill of lading`,
      );
    }

    if (!referenceKindAllowedFor(job.serviceLine, kind)) {
      throw new BadRequestException(
        `${kind} cannot be recorded on a ${job.serviceLine} job`,
      );
    }
    if (sealNumber && kind !== "container") {
      throw new BadRequestException("Only containers carry a seal number");
    }
    const isHouse = kind === "house_bl" || kind === "house_awb";
    if (isHouse !== (parentReferenceId !== null)) {
      throw new BadRequestException(
        isHouse
          ? "A house document must reference its master"
          : "Only house documents can reference a master",
      );
    }

    const result = await this.database.addShipmentReference({
      jobId: job.id,
      kind,
      value,
      sealNumber,
      parentReferenceId,
      createdBy,
    });
    if (result === "duplicate_reference") {
      throw new ConflictException("This reference is already on the job");
    }
    if (result === "parent_invalid") {
      throw new BadRequestException(
        "parentReferenceId must be an active master of the matching kind on this job",
      );
    }
    return result;
  }

  async removeReference(
    id: string,
    referenceId: string,
    removedBy: string,
    scope: JobScope,
  ): Promise<{ removed: true }> {
    const job = await this.editableJob(id, scope);
    const removed = isUuid(referenceId)
      ? await this.database.removeShipmentReference(
          job.id,
          referenceId,
          removedBy,
        )
      : false;
    if (removed === "has_children") {
      throw new ConflictException(
        "Remove the house documents under this master first",
      );
    }
    if (!removed) {
      throw new NotFoundException("Reference was not found on this job");
    }
    return { removed: true };
  }

  /** Newest entry is the current ETA; earlier entries stay as history. */
  async getEta(
    id: string,
    scope: JobScope,
  ): Promise<{ current: EtaEventRecord | null; history: EtaEventRecord[] }> {
    const job = await this.jobs.get(id, scope);
    const history = await this.database.listEtaEvents(job.id);
    return { current: history.at(-1) ?? null, history };
  }

  async recordEta(
    id: string,
    input: unknown,
    recordedBy: string,
    scope: JobScope,
  ): Promise<EtaEventRecord> {
    const job = await this.editableJob(id, scope);
    const parsed = parseContract(etaInputSchema, input);
    if (!parsed.success) throw new BadRequestException(parsed.message);
    const event = await this.database.appendEtaEvent({
      jobId: job.id,
      ...parsed.data,
      recordedBy,
    });
    if (event === "correction_target_not_found") {
      throw new NotFoundException(
        "The ETA being corrected was not found on this job",
      );
    }
    await this.notifications.notify({
      companyId: job.customerCompanyId,
      jobId: job.id,
      event: "eta",
      dedupeKey: `eta:${event.id}`,
      message: (sender) => etaMessage(sender, job.fileNumber, event.etaAt),
      linkPath: `/jobs/${job.id}`,
      createdBy: recordedBy,
    });
    return event;
  }

  /** The signed-in person's own open reminders on this job. */
  async listReminders(
    id: string,
    userId: string,
    scope: JobScope,
  ): Promise<StaffNotificationRecord[]> {
    const job = await this.jobs.get(id, scope);
    const open = await this.database.listStaffNotifications(userId);
    return open.filter(
      (item) => item.kind === "reminder" && item.jobId === job.id,
    );
  }

  /** "Remind me about this job on <date, time>": pops up for the person who set it. */
  async remind(
    id: string,
    input: unknown,
    userId: string,
    scope: JobScope,
  ): Promise<StaffNotificationRecord> {
    const job = await this.editableJob(id, scope);
    const parsed = parseContract(reminderInputSchema, input);
    if (!parsed.success) throw new BadRequestException(parsed.message);
    if (parsed.data.remindAt <= new Date().toISOString()) {
      throw new BadRequestException("remindAt must be in the future");
    }
    return this.database.createStaffReminder({
      userId,
      quoteRequestId: null,
      jobId: job.id,
      title: `Check job ${job.fileNumber}`,
      note: parsed.data.note,
      dueAt: parsed.data.remindAt,
      createdBy: userId,
    });
  }

  async listTasks(id: string, scope: JobScope): Promise<ShownTask[]> {
    const job = await this.jobs.get(id, scope);
    return this.withNames(
      await this.database.listJobTasks({ jobId: job.id }, scope),
    );
  }

  async createTask(
    id: string,
    input: unknown,
    createdBy: string,
    scope: JobScope,
  ): Promise<ShownTask> {
    const job = await this.editableJob(id, scope);
    const parsed = parseContract(jobTaskInputSchema, input);
    if (!parsed.success) throw new BadRequestException(parsed.message);
    return this.saveTask(job.id, parsed.data, createdBy);
  }

  /** A to-do that belongs to no job, for one named person. */
  async createTodo(input: unknown, createdBy: string): Promise<ShownTask> {
    const parsed = parseContract(todoInputSchema, input);
    if (!parsed.success) throw new BadRequestException(parsed.message);
    return this.saveTask(null, parsed.data, createdBy);
  }

  async completeTask(
    id: string,
    taskId: string,
    input: unknown,
    completedBy: string,
    scope: JobScope,
  ): Promise<ShownTask> {
    // Finishing follow-up work (a damage claim, a missing document) is allowed
    // after closure; adding tasks still needs an open job.
    const job = await this.jobs.get(id, scope);
    return this.finish(job.id, taskId, input, completedBy);
  }

  /**
   * Finishing a to-do that belongs to no job. Anyone who cannot see it is told
   * it does not exist, so its existence is not revealed.
   */
  async completeTodo(
    taskId: string,
    input: unknown,
    viewer: { userId: string; seeAll: boolean },
  ): Promise<ShownTask> {
    const visible =
      isUuid(taskId) &&
      (await this.database.listJobTasks({ taskId, viewer }, {})).some(
        (task) => task.jobId === null,
      );
    if (!visible) throw new NotFoundException("To-do was not found");
    return this.finish(null, taskId, input, viewer.userId);
  }

  /**
   * Tasks across the jobs the caller can see, plus to-dos that are theirs
   * (everyone's, for the super admin). `assignedUserId` may be `me`.
   */
  async listOpenTasks(
    filters: {
      assignedRole?: string;
      assignedUserId?: string;
      status?: string;
    },
    scope: JobScope,
    viewer: { userId: string; seeAll: boolean },
  ): Promise<ShownTask[]> {
    const { assignedRole, status } = filters;
    if (
      assignedRole !== undefined &&
      !(staffRoleKeys as readonly string[]).includes(assignedRole)
    ) {
      throw new BadRequestException(
        `assignedRole must be one of ${staffRoleKeys.join(", ")}`,
      );
    }
    if (status !== undefined && status !== "open" && status !== "all") {
      throw new BadRequestException("status must be open or all");
    }
    const assignedUserId =
      filters.assignedUserId === "me" ? viewer.userId : filters.assignedUserId;
    if (assignedUserId !== undefined && !isUuid(assignedUserId)) {
      throw new BadRequestException("assignedUserId must be me or a valid ID");
    }
    return this.withNames(
      await this.database.listJobTasks(
        {
          assignedRole: assignedRole as StaffRoleKey | undefined,
          assignedUserId,
          open: status !== "all",
          viewer,
        },
        scope,
      ),
    );
  }

  private async finish(
    jobId: string | null,
    taskId: string,
    input: unknown,
    completedBy: string,
  ): Promise<ShownTask> {
    const parsed = parseContract(taskCompletionSchema, input ?? {});
    if (!parsed.success) throw new BadRequestException(parsed.message);
    const result = isUuid(taskId)
      ? await this.database.completeJobTask(
          jobId,
          taskId,
          completedBy,
          parsed.data.note,
        )
      : "not_found";
    if (result === "not_found") {
      throw new NotFoundException("Task was not found");
    }
    if (result === "already_done") {
      throw new ConflictException("Task is already complete");
    }
    return (await this.withNames([result]))[0];
  }

  /**
   * Saves a task for a person who is active staff and, when asked, sets the
   * reminder that pops up on that person's screen.
   */
  private async saveTask(
    jobId: string | null,
    input: {
      kind: JobTaskRecord["kind"];
      title: string;
      details: string | null;
      assignedUserId: string | null;
      assignedRole: StaffRoleKey | null;
      dueDate: string | null;
      remindAt: string | null;
    },
    createdBy: string,
  ): Promise<ShownTask> {
    if (input.assignedUserId) await this.requireStaff(input.assignedUserId);
    if (input.remindAt && input.remindAt <= new Date().toISOString()) {
      throw new BadRequestException("remindAt must be in the future");
    }
    const task = await this.database.createJobTask({
      jobId,
      kind: input.kind,
      title: input.title,
      details: input.details,
      assignedUserId: input.assignedUserId,
      assignedRole: input.assignedRole,
      dueDate: input.dueDate,
      createdBy,
    });
    if (input.remindAt && input.assignedUserId) {
      await this.database.createStaffReminder({
        userId: input.assignedUserId,
        quoteRequestId: null,
        title: `Task: ${input.title}`.slice(0, 200),
        note: null,
        dueAt: input.remindAt,
        createdBy,
      });
    }
    return (await this.withNames([task]))[0];
  }

  /** Checklist progress of every job the caller can see that is not finished. */
  async listChecklists(scope: JobScope): Promise<ChecklistProgress[]> {
    const jobs = await this.database.listJobs("", scope, {
      statuses: ["open", "in_progress", "on_hold", "ready_to_close"],
    });
    const saved = await this.database.listJobChecklist(
      jobs.map((job) => job.id),
    );
    return jobs.map((job) => {
      const keys = new Set(
        jobChecklistFor(job.serviceLine).flatMap((section) =>
          section.items.map((item) => item.key),
        ),
      );
      // Only items still on the job's sheet count.
      const states = saved
        .filter((item) => item.jobId === job.id && keys.has(item.itemKey))
        .map((item) => item.status);
      return {
        jobId: job.id,
        fileNumber: job.fileNumber,
        customerCompanyName: job.customerCompanyName,
        serviceLine: job.serviceLine,
        total: keys.size,
        done: states.filter((status) => status === "done").length,
        notNeeded: states.filter((status) => status === "not_needed").length,
      };
    });
  }

  async getChecklist(id: string, scope: JobScope): Promise<ShownChecklist> {
    return this.showChecklist(await this.jobs.get(id, scope));
  }

  async setChecklistItem(
    id: string,
    itemKey: string,
    input: unknown,
    updatedBy: string,
    scope: JobScope,
  ): Promise<ShownChecklist> {
    const job = await this.editableJob(id, scope);
    const parsed = parseContract(checklistUpdateSchema, input);
    if (!parsed.success) throw new BadRequestException(parsed.message);
    const onList = jobChecklistFor(job.serviceLine).some((section) =>
      section.items.some((item) => item.key === itemKey),
    );
    if (!onList) {
      throw new NotFoundException("That item is not on this job's checklist");
    }
    await this.database.setJobChecklistItem({
      jobId: job.id,
      itemKey,
      status: parsed.data.status,
      updatedBy,
    });
    return this.showChecklist(job);
  }

  private async showChecklist(job: JobRecord): Promise<ShownChecklist> {
    const saved = new Map(
      (await this.database.listJobChecklist([job.id])).map((item) => [
        item.itemKey,
        item,
      ]),
    );
    const ids = [...new Set([...saved.values()].map((item) => item.updatedBy))];
    const users = await Promise.all(ids.map((id) => this.auth.getUser(id)));
    const names = new Map(
      ids.flatMap((id, index) =>
        users[index] ? [[id, staffDisplayName(users[index])] as const] : [],
      ),
    );
    return {
      sections: jobChecklistFor(job.serviceLine).map((section) => ({
        title: section.title,
        items: section.items.map((item) => {
          const state = saved.get(item.key);
          return {
            ...item,
            status: state?.status ?? "open",
            updatedAt: state?.updatedAt ?? null,
            updatedByName: state
              ? (names.get(state.updatedBy) ?? "Staff member")
              : null,
          };
        }),
      })),
    };
  }

  private async requireStaff(userId: string): Promise<void> {
    const active = (await this.database.listStaffRoleAssignments()).some(
      (assignment) => assignment.userId === userId && !assignment.revokedAt,
    );
    if (!active) {
      throw new BadRequestException("Only a staff member can be chosen");
    }
  }

  /** Display names (never emails) for the people tasks are assigned to. */
  private async withNames(tasks: JobTaskRecord[]): Promise<ShownTask[]> {
    const ids = [
      ...new Set(
        tasks.flatMap((t) => (t.assignedUserId ? [t.assignedUserId] : [])),
      ),
    ];
    const users = await Promise.all(ids.map((id) => this.auth.getUser(id)));
    const names = new Map(
      ids.flatMap((id, index) =>
        users[index] ? [[id, staffDisplayName(users[index])] as const] : [],
      ),
    );
    return tasks.map((task) => ({
      ...task,
      assignedUserName: task.assignedUserId
        ? (names.get(task.assignedUserId) ?? "Staff member")
        : null,
    }));
  }

  private async editableJob(id: string, scope: JobScope): Promise<JobRecord> {
    const job = await this.jobs.get(id, scope);
    if (job.status === "closed" || job.status === "cancelled") {
      throw new ConflictException("Reopen the job before changing it");
    }
    return job;
  }
}
