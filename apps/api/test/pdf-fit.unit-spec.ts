import assert from "node:assert/strict";
import { test } from "node:test";
import { renderFitted } from "../src/assets/pdf-fit";

/** A stand-in PDF with this many page objects. */
const pages = (count: number) =>
  Buffer.from("/Type /Pages\n" + "/Type /Page\n".repeat(count), "latin1");

test("a one-page document is drawn once, as laid out", async () => {
  const calls: boolean[] = [];
  const file = await renderFitted((compact) => {
    calls.push(compact);
    return Promise.resolve(pages(1));
  });
  assert.deepEqual(calls, [false]);
  assert.equal(file.toString("latin1"), pages(1).toString("latin1"));
});

test("a longer document is drawn tighter and that copy kept when it saves a page", async () => {
  const file = await renderFitted((compact) =>
    Promise.resolve(compact ? pages(1) : pages(2)),
  );
  assert.equal(file.toString("latin1"), pages(1).toString("latin1"));
});

test("the tighter copy is dropped when it saves nothing", async () => {
  const normal = Buffer.from("/Type /Page\n/Type /Page\nnormal", "latin1");
  const file = await renderFitted((compact) =>
    Promise.resolve(compact ? pages(2) : normal),
  );
  assert.equal(file, normal);
});
