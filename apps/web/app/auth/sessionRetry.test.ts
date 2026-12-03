import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchWithSession, type SessionAuth } from "./sessionRetry.ts";

function fakeAuth(newToken: string | null) {
  let refreshes = 0;
  const auth = {
    getSession: async () => ({ data: { session: null }, error: null }),
    refreshSession: async () => {
      refreshes += 1;
      return newToken
        ? { data: { session: { access_token: newToken } }, error: null }
        : { data: { session: null }, error: new Error("refresh failed") };
    },
  } as unknown as SessionAuth;
  return { auth, refreshes: () => refreshes };
}

function fakeFetch(statusFor: (token: string) => number) {
  const tokens: string[] = [];
  const doFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const token = new Headers(init?.headers)
      .get("authorization")!
      .replace("Bearer ", "");
    tokens.push(token);
    return new Response(null, { status: statusFor(token) });
  }) as typeof fetch;
  return { doFetch, tokens };
}

test("an expired token is refreshed once and the request resent", async () => {
  const { auth, refreshes } = fakeAuth("fresh");
  const { doFetch, tokens } = fakeFetch((t) => (t === "fresh" ? 200 : 401));
  const response = await fetchWithSession(
    auth,
    "/api/x",
    {
      method: "POST",
      body: "{}",
      headers: { "content-type": "application/json" },
    },
    "stale",
    doFetch,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(tokens, ["stale", "fresh"]);
  assert.equal(refreshes(), 1);
});

test("a working token is sent once, with no refresh", async () => {
  const { auth, refreshes } = fakeAuth("fresh");
  const { doFetch, tokens } = fakeFetch(() => 200);
  const response = await fetchWithSession(auth, "/api/x", {}, "good", doFetch);
  assert.equal(response.status, 200);
  assert.deepEqual(tokens, ["good"]);
  assert.equal(refreshes(), 0);
});

test("other errors are not retried", async () => {
  const { auth, refreshes } = fakeAuth("fresh");
  const { doFetch, tokens } = fakeFetch(() => 403);
  const response = await fetchWithSession(auth, "/api/x", {}, "good", doFetch);
  assert.equal(response.status, 403);
  assert.deepEqual(tokens, ["good"]);
  assert.equal(refreshes(), 0);
});

test("if the refresh fails the original 401 is returned, not resent", async () => {
  const { auth } = fakeAuth(null);
  const { doFetch, tokens } = fakeFetch(() => 401);
  const response = await fetchWithSession(auth, "/api/x", {}, "stale", doFetch);
  assert.equal(response.status, 401);
  assert.deepEqual(tokens, ["stale"]);
});
