"use client";

import { useCallback, useEffect, useState } from "react";
import { getJobChecklist, setJobChecklistItem } from "./jobApi";
import type { ChecklistStatus, JobChecklist as Checklist } from "./jobApi";
import { formatDate } from "./jobFormat";
import styles from "./jobs.module.css";
import { ErrorPopup } from "../ErrorPopup";

/**
 * BJH's import & export documentation checklist for this job: staff tick
 * each document as it is received or done, or mark it not needed.
 */
export function JobChecklist({
  jobId,
  canEdit,
}: {
  jobId: string;
  canEdit: boolean;
}) {
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [error, setError] = useState("");
  // The item being saved; its controls wait until the answer comes back.
  const [saving, setSaving] = useState("");

  const load = useCallback(async () => {
    try {
      setChecklist(await getJobChecklist(jobId));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The checklist could not be loaded",
      );
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(key: string, status: ChecklistStatus) {
    setError("");
    setSaving(key);
    try {
      setChecklist(await setJobChecklistItem(jobId, key, status));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The change failed");
    } finally {
      setSaving("");
    }
  }

  if (!checklist) {
    return (
      <section className={styles.card}>
        <ErrorPopup message={error} />
        <p className={styles.muted}>Loading the checklist…</p>
      </section>
    );
  }

  const items = checklist.sections.flatMap((section) => section.items);
  const done = items.filter((item) => item.status === "done").length;
  const notNeeded = items.filter((item) => item.status === "not_needed").length;
  const toDo = items.length - done - notNeeded;

  return (
    <>
      <section className={styles.card} aria-labelledby="checklist-title">
        <h2 id="checklist-title">Documentation checklist</h2>
        <p className={styles.checklistSummary}>
          <strong>
            {done + notNeeded} of {items.length}
          </strong>{" "}
          checked · {done} done · {notNeeded} not needed · {toDo} to do
        </p>
        <div
          aria-hidden="true"
          className={styles.checklistBar}
          style={{
            backgroundSize: `${((done + notNeeded) / items.length) * 100}% 100%`,
          }}
        />
        {!canEdit && (
          <p className={styles.muted}>
            The job is closed: reopen it to change the checklist.
          </p>
        )}
        <ErrorPopup message={error} />
      </section>
      {checklist.sections.map((section) => (
        <section className={styles.card} key={section.title}>
          <h2>{section.title}</h2>
          <ul className={styles.checklist}>
            {section.items.map((item) => {
              const busy = saving === item.key;
              return (
                <li data-status={item.status} key={item.key}>
                  <label className={styles.checklistItem}>
                    <input
                      checked={item.status === "done"}
                      disabled={
                        !canEdit || busy || item.status === "not_needed"
                      }
                      onChange={(event) =>
                        void change(
                          item.key,
                          event.target.checked ? "done" : "open",
                        )
                      }
                      type="checkbox"
                    />
                    <span>
                      <span className={styles.checklistLabel}>
                        {item.label}
                      </span>
                      {item.updatedByName && item.status !== "open" && (
                        <small>
                          {item.status === "done" ? "Done" : "Not needed"} ·{" "}
                          {item.updatedByName}
                          {item.updatedAt
                            ? ` · ${formatDate(item.updatedAt)}`
                            : ""}
                        </small>
                      )}
                    </span>
                  </label>
                  {canEdit && item.status !== "done" && (
                    <button
                      className={styles.textButton}
                      disabled={busy}
                      onClick={() =>
                        void change(
                          item.key,
                          item.status === "not_needed" ? "open" : "not_needed",
                        )
                      }
                      type="button"
                    >
                      {item.status === "not_needed"
                        ? "Needed after all"
                        : "Not needed"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
