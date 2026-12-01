"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { listChecklists, serviceLineLabels } from "../jobs/jobApi";
import type { ChecklistProgress } from "../jobs/jobApi";
import styles from "../jobs/jobs.module.css";
import { ErrorPopup } from "../ErrorPopup";

/** Every unfinished job's documentation checklist, one click from the sidebar. */
export function ChecklistList() {
  const [rows, setRows] = useState<ChecklistProgress[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    listChecklists()
      .then(setRows)
      .catch((cause: unknown) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "The checklists could not be loaded",
        ),
      );
  }, []);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Checklists</h1>
          <p className={styles.muted}>
            The import and export documentation checklist of each open job. Open
            a job to tick its documents.
          </p>
        </div>
      </header>
      <ErrorPopup message={error} />
      {rows && rows.length === 0 && (
        <p className={styles.muted}>No open jobs.</p>
      )}
      {rows && rows.length > 0 && (
        <ul className={`${styles.card} ${styles.checklistJobs}`}>
          {rows.map((row) => {
            const checked = row.done + row.notNeeded;
            return (
              <li key={row.jobId}>
                <Link href={`/jobs/${row.jobId}/checklist`}>
                  <span className={styles.checklistJob}>
                    <strong>{row.fileNumber}</strong>
                    <small>
                      {row.customerCompanyName ?? "No customer"} ·{" "}
                      {serviceLineLabels[row.serviceLine]}
                    </small>
                  </span>
                  <span className={styles.checklistCount}>
                    {checked === row.total
                      ? "All checked"
                      : `${checked} of ${row.total} checked`}
                    <span
                      aria-hidden="true"
                      className={styles.checklistBar}
                      style={{
                        backgroundSize: `${(checked / row.total) * 100}% 100%`,
                      }}
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
