"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { ReactNode } from "react";
import { canWorkFinance } from "../auth/roleAccess";
import { useStaffAccess } from "../auth/useStaffAccess";
import {
  getStatusHistory,
  getTimeline,
  listDocuments,
  listParties,
  listReferences,
  serviceLineLabels,
  statusLabels,
} from "./jobApi";
import type {
  Job,
  JobDocument,
  Party,
  Reference,
  StatusHistory,
  Timeline,
} from "./jobApi";
import { formatDate } from "./jobFormat";
import styles from "./jobs.module.css";
import { ErrorPopup, plainMessage } from "../ErrorPopup";

type JobContextValue = {
  job: Job;
  timeline: Timeline;
  status: StatusHistory;
  parties: Party[];
  references: Reference[];
  documents: JobDocument[];
  isStaff: boolean;
  closedJob: boolean;
  reload: () => Promise<void>;
  run: (action: () => Promise<unknown>, after?: () => void) => Promise<void>;
};

const JobContext = createContext<JobContextValue | null>(null);

export function useJob(): JobContextValue {
  const value = useContext(JobContext);
  if (!value) throw new Error("useJob must be used inside JobShell");
  return value;
}

type Tab = { slug: string; label: string; staffOnly?: boolean };

const tabs: Tab[] = [
  { slug: "", label: "Overview" },
  { slug: "schedule", label: "ETD & ETA" },
  { slug: "shipment", label: "Shipment details" },
  { slug: "documents", label: "Documents" },
  { slug: "checklist", label: "Checklist", staffOnly: true },
  { slug: "delivery", label: "Delivery" },
  { slug: "money", label: "Invoices" },
  { slug: "tasks", label: "Tasks", staffOnly: true },
  { slug: "messages", label: "Messages", staffOnly: true },
];

export function JobShell({
  jobId,
  children,
}: {
  jobId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { roles, status: accessStatus } = useStaffAccess();
  const isStaff = roles.length > 0;
  const [data, setData] = useState<{
    timeline: Timeline;
    status: StatusHistory;
    parties: Party[];
    references: Reference[];
    documents: JobDocument[];
  } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [timeline, status, parties, references, documents] =
        await Promise.all([
          getTimeline(jobId),
          getStatusHistory(jobId),
          listParties(jobId),
          listReferences(jobId),
          listDocuments(jobId),
        ]);
      setData({ timeline, status, parties, references, documents });
      setLoadError("");
    } catch (cause) {
      setLoadError(
        cause instanceof Error ? cause.message : "The job could not be loaded",
      );
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load, pathname]);

  const run = useCallback(
    async (action: () => Promise<unknown>, after?: () => void) => {
      setError("");
      try {
        await action();
        after?.();
        await load();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "The action failed");
      }
    },
    [load],
  );

  if (loadError) {
    return (
      <main className={styles.page}>
        <Link className={styles.link} href="/jobs">
          ← Jobs
        </Link>
        <ErrorPopup message={loadError} />
        <p className={styles.error}>{plainMessage(loadError)}</p>
      </main>
    );
  }
  // A failed access check must not fall through to the customer view.
  if (accessStatus === "unavailable") {
    return (
      <main className={styles.page}>
        <Link className={styles.link} href="/jobs">
          ← Jobs
        </Link>
        <p className={styles.error}>
          Your access could not be checked. Reload the page to try again.
        </p>
      </main>
    );
  }
  if (!data) {
    return (
      <main className={styles.page}>
        <p role="status">Loading job…</p>
      </main>
    );
  }

  const { job } = data.timeline;
  const closedJob = job.status === "closed" || job.status === "cancelled";
  const base = `/jobs/${jobId}`;
  // Customers see their invoices here. Staff work billing in Finance only
  // (Evans, 2026-11-04), so the job has no money tab for staff.
  const visibleTabs = tabs
    .filter((tab) => isStaff || !tab.staffOnly)
    .filter((tab) => tab.slug !== "money" || !isStaff)
    // ETD and ETA apply to every import and export job, not to warehousing or road.
    .filter(
      (tab) =>
        tab.slug !== "schedule" ||
        /^(sea|air)_(import|export)$/.test(job.serviceLine),
    );

  return (
    <JobContext.Provider
      value={{
        job,
        ...data,
        isStaff,
        closedJob,
        reload: load,
        run,
      }}
    >
      <main className={styles.page}>
        <Link className={styles.link} href="/jobs">
          ← All jobs
        </Link>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>
              {serviceLineLabels[job.serviceLine].toUpperCase()}
            </p>
            <h1 className={styles.title}>{job.fileNumber}</h1>
            <p className={styles.muted}>
              {job.customerCompanyName} · opened {formatDate(job.openedAt)}
            </p>
            <p className={styles.muted}>Tracking number {job.trackingNumber}</p>
          </div>
          <div className={styles.toolbar}>
            {/* Billing is done in Finance; these take finance staff there. */}
            {canWorkFinance(roles) && (
              <>
                {job.status !== "closed" && job.status !== "cancelled" && (
                  <Link
                    className={styles.secondaryButton}
                    href={`/finance/invoices/new?client=${job.customerCompanyId}&job=${job.id}`}
                  >
                    Create invoice
                  </Link>
                )}
                <Link
                  className={styles.secondaryButton}
                  href={`/finance/receipts?pay=${job.customerCompanyId}`}
                >
                  Record payment
                </Link>
              </>
            )}
            <span className={styles.badge}>{statusLabels[job.status]}</span>
          </div>
        </header>

        <nav className={styles.tabs} aria-label="Job sections">
          {visibleTabs.map((tab) => {
            const href = tab.slug ? `${base}/${tab.slug}` : base;
            const active = tab.slug
              ? pathname.startsWith(href)
              : pathname === base;
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={`${styles.tab}${active ? ` ${styles.tabActive}` : ""}`}
                href={href}
                key={tab.slug}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        <ErrorPopup message={error} />

        {children}
      </main>
    </JobContext.Provider>
  );
}
