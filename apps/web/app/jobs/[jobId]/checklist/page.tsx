"use client";

import { JobChecklist } from "../../JobChecklist";
import { useJob } from "../../JobShell";

export default function JobChecklistPage() {
  const { job, isStaff, closedJob } = useJob();
  return isStaff ? <JobChecklist canEdit={!closedJob} jobId={job.id} /> : null;
}
