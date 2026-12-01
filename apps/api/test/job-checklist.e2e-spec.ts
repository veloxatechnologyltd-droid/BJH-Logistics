import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { after, before, test } from "node:test";
import {
  TEST_CUSTOMER_A_ID,
  TEST_CUSTOMER_A_TOKEN,
  TEST_MATCHING_TOKEN,
  TEST_MATCHING_USER_ID,
  TEST_SUPER_ADMIN_ID,
  TEST_SUPER_ADMIN_TOKEN,
  TEST_UNASSIGNED_TOKEN,
  TEST_UNASSIGNED_USER_ID,
  createTestApplication,
} from "./test-application";
import { DatabasePort } from "../src/database/database.port";
import { beginTestDatabase, endTestDatabase } from "./postgres-test-database";

type Checklist = {
  sections: {
    title: string;
    items: {
      key: string;
      label: string;
      status: string;
      updatedAt: string | null;
      updatedByName: string | null;
    }[];
  }[];
};

let application: INestApplication;
let baseUrl: string;
let companyId: string;

function call(path: string, token: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${token}`);
  if (init.body) headers.set("content-type", "application/json");
  return fetch(`${baseUrl}${path}`, { ...init, headers });
}

const setItem = (jobId: string, key: string, token: string, body: unknown) =>
  call(`/api/v1/jobs/${jobId}/checklist/${key}`, token, {
    method: "PUT",
    body: JSON.stringify(body),
  });

async function openJob(serviceLine: string): Promise<string> {
  const response = await call("/api/v1/jobs", TEST_SUPER_ADMIN_TOKEN, {
    method: "POST",
    body: JSON.stringify({ customerCompanyId: companyId, serviceLine }),
  });
  assert.equal(response.status, 201);
  return ((await response.json()) as { id: string }).id;
}

async function checklist(jobId: string, token = TEST_SUPER_ADMIN_TOKEN) {
  const response = await call(`/api/v1/jobs/${jobId}/checklist`, token);
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as Checklist;
}

const keys = (list: Checklist) =>
  list.sections.flatMap((section) => section.items.map((item) => item.key));
const item = (list: Checklist, key: string) =>
  list.sections.flatMap((section) => section.items).find((i) => i.key === key);

before(async () => {
  await beginTestDatabase();
  const started = await createTestApplication();
  application = started.application;
  baseUrl = started.baseUrl;
  const database = application.get(DatabasePort);
  await database.assignStaffRole(
    TEST_MATCHING_USER_ID,
    "import_rep",
    TEST_SUPER_ADMIN_ID,
  );
  await database.assignStaffRole(
    TEST_UNASSIGNED_USER_ID,
    "export_rep",
    TEST_SUPER_ADMIN_ID,
  );
  companyId = randomUUID();
  await database.createCustomer({
    id: companyId,
    companyName: "Checklist Synthetic Ltd",
    createdAt: new Date().toISOString(),
    contacts: [],
  });
  await database.grantCustomerMembership(
    companyId,
    TEST_CUSTOMER_A_ID,
    TEST_SUPER_ADMIN_ID,
  );
});

after(async () => {
  await application?.close();
  await endTestDatabase();
});

test("each kind of job gets its own sheet, every item open at first", async () => {
  const seaImport = await checklist(await openJob("sea_import"));
  assert.deepEqual(
    seaImport.sections.map((section) => section.title),
    [
      "Standard documents",
      "Additional permits and certificates",
      "Vehicle imports",
      "Documents processed by BJH Logistics",
    ],
  );
  const seaKeys = keys(seaImport);
  assert.ok(seaKeys.includes("import.bl"));
  assert.ok(seaKeys.includes("bjh.house_bl"));
  assert.ok(!seaKeys.includes("import.awb"), "air item on a sea job");
  assert.ok(!seaKeys.includes("bjh.house_awb"), "air item on a sea job");
  assert.ok(
    seaImport.sections
      .flatMap((section) => section.items)
      .every((i) => i.status === "open" && i.updatedByName === null),
  );

  const airExport = keys(await checklist(await openJob("air_export")));
  assert.ok(airExport.includes("export.incoterms"));
  assert.ok(airExport.includes("bjh.house_awb"));
  assert.ok(!airExport.includes("export.vgm"), "sea item on an air job");
  assert.ok(!airExport.some((key) => key.startsWith("import.")));

  // Road transport has no import or export direction: BJH's documents only.
  const road = await checklist(await openJob("road_transport"));
  assert.deepEqual(
    road.sections.map((section) => section.title),
    ["Documents processed by BJH Logistics"],
  );
});

test("a rep ticks an item done or not needed, and can clear it", async () => {
  const jobId = await openJob("sea_import");
  for (const status of ["done", "not_needed", "open"]) {
    const response = await setItem(jobId, "import.bl", TEST_MATCHING_TOKEN, {
      status,
    });
    assert.equal(response.status, 200, await response.clone().text());
    const saved = item((await response.json()) as Checklist, "import.bl");
    assert.equal(saved?.status, status);
    assert.ok(saved?.updatedAt);
    assert.ok(saved?.updatedByName, "who changed it is shown");
  }
  // Other items are untouched.
  assert.equal(
    item(await checklist(jobId), "import.packing_list")?.status,
    "open",
  );
});

test("unknown items, items from another sheet and bad states are refused", async () => {
  const jobId = await openJob("sea_import");
  assert.equal(
    (
      await setItem(jobId, "import.nonsense", TEST_SUPER_ADMIN_TOKEN, {
        status: "done",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await setItem(jobId, "export.incoterms", TEST_SUPER_ADMIN_TOKEN, {
        status: "done",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await setItem(jobId, "import.awb", TEST_SUPER_ADMIN_TOKEN, {
        status: "done",
      })
    ).status,
    404,
    "an air item on a sea job",
  );
  assert.equal(
    (
      await setItem(jobId, "import.bl", TEST_SUPER_ADMIN_TOKEN, {
        status: "maybe",
      })
    ).status,
    400,
  );
});

test("customers and other departments cannot see or tick a job's checklist", async () => {
  const jobId = await openJob("sea_import");
  // The customer owns the job but the checklist is staff only.
  assert.equal(
    (await call(`/api/v1/jobs/${jobId}/checklist`, TEST_CUSTOMER_A_TOKEN))
      .status,
    403,
  );
  assert.equal(
    (
      await setItem(jobId, "import.bl", TEST_CUSTOMER_A_TOKEN, {
        status: "done",
      })
    ).status,
    403,
  );
  // An export rep cannot reach a sea import job.
  assert.equal(
    (await call(`/api/v1/jobs/${jobId}/checklist`, TEST_UNASSIGNED_TOKEN))
      .status,
    404,
  );
  assert.equal(
    (
      await setItem(jobId, "import.bl", TEST_UNASSIGNED_TOKEN, {
        status: "done",
      })
    ).status,
    404,
  );
  assert.equal(item(await checklist(jobId), "import.bl")?.status, "open");
});

test("a cancelled job's checklist can be read but not changed", async () => {
  const jobId = await openJob("sea_import");
  assert.equal(
    (
      await setItem(jobId, "import.bl", TEST_SUPER_ADMIN_TOKEN, {
        status: "done",
      })
    ).status,
    200,
  );
  const cancelled = await call(
    `/api/v1/jobs/${jobId}/status`,
    TEST_SUPER_ADMIN_TOKEN,
    {
      method: "POST",
      body: JSON.stringify({
        status: "cancelled",
        reason: "Synthetic cancellation",
      }),
    },
  );
  assert.equal(cancelled.status, 201, await cancelled.clone().text());
  assert.equal(
    (
      await setItem(jobId, "import.bl", TEST_SUPER_ADMIN_TOKEN, {
        status: "open",
      })
    ).status,
    409,
  );
  assert.equal(item(await checklist(jobId), "import.bl")?.status, "done");
});

test("the Checklists page lists unfinished jobs with their progress, per department", async () => {
  const seaJob = await openJob("sea_import");
  const exportJob = await openJob("sea_export");
  const cancelledJob = await openJob("sea_import");
  await setItem(seaJob, "import.bl", TEST_SUPER_ADMIN_TOKEN, {
    status: "done",
  });
  await setItem(seaJob, "import.minerals", TEST_SUPER_ADMIN_TOKEN, {
    status: "not_needed",
  });
  await setItem(seaJob, "import.packing_list", TEST_SUPER_ADMIN_TOKEN, {
    status: "open",
  });
  await call(`/api/v1/jobs/${cancelledJob}/status`, TEST_SUPER_ADMIN_TOKEN, {
    method: "POST",
    body: JSON.stringify({ status: "cancelled", reason: "Synthetic" }),
  });

  type Progress = {
    jobId: string;
    total: number;
    done: number;
    notNeeded: number;
  };
  const list = async (token: string) => {
    const response = await call("/api/v1/checklists", token);
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json()) as Progress[];
  };

  const forImportRep = await list(TEST_MATCHING_TOKEN);
  const sea = forImportRep.find((row) => row.jobId === seaJob);
  assert.ok(sea, "the sea import job is listed");
  assert.equal(sea.done, 1);
  assert.equal(sea.notNeeded, 1);
  assert.equal(sea.total, keys(await checklist(seaJob)).length);
  assert.ok(!forImportRep.some((row) => row.jobId === cancelledJob));
  assert.ok(
    !forImportRep.some((row) => row.jobId === exportJob),
    "an import rep does not see export jobs",
  );
  assert.ok(
    (await list(TEST_UNASSIGNED_TOKEN)).some((row) => row.jobId === exportJob),
  );

  assert.equal(
    (await call("/api/v1/checklists", TEST_CUSTOMER_A_TOKEN)).status,
    403,
  );
});
