import type { SupabaseClient } from "@supabase/supabase-js";

export type SessionAuth = Pick<
  SupabaseClient["auth"],
  "getSession" | "refreshSession"
>;

/**
 * Sends the request with the stored access token. If the API answers 401, the
 * browser thought its token was still fresh but the API did not (a slow PC
 * clock, or a refresh lost to a network drop), so refresh once and resend.
 * A 401 means the API rejected the request before doing anything, so the
 * resend cannot save or issue anything twice.
 */
export async function fetchWithSession(
  auth: SessionAuth,
  input: RequestInfo | URL,
  init: RequestInit,
  accessToken: string,
  doFetch: typeof fetch = fetch,
): Promise<Response> {
  const send = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${token}`);
    return doFetch(input, { ...init, headers });
  };

  const response = await send(accessToken);
  if (response.status !== 401) {
    return response;
  }

  const { data, error } = await auth.refreshSession();
  if (error || !data.session) {
    return response;
  }
  return send(data.session.access_token);
}
