export const checkoutWaitMs = 20000;

export type CheckoutResult = { ok: true; url: string } | { ok: false; message: string };

const successPath = /^\/alerts\?checkout=success&session=cs_[A-Za-z0-9_]{1,200}$/;

export const checkoutMessages = {
  signIn: "Sign in again, then try again",
  unavailable: "Checkout is not available, try again",
  noAnswer: "No answer from checkout, try again",
  failed: "Something went wrong, try again",
} as const;

export async function startCheckout(token: string, fetcher: typeof fetch = fetch, waitMs: number = checkoutWaitMs): Promise<CheckoutResult> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), waitMs);
  try {
    const response = await fetcher("/api/stripe/checkout", { method: "POST", headers: { authorization: `Bearer ${token}` }, signal: stop.signal });
    if (response.status === 401) return { ok: false, message: checkoutMessages.signIn };
    if (response.status === 502) return { ok: false, message: checkoutMessages.unavailable };
    if (!response.ok) return { ok: false, message: checkoutMessages.failed };
    const body: unknown = await response.json();
    const url = typeof body === "object" && body !== null && "url" in body ? body.url : null;
    if (typeof url !== "string" || !successPath.test(url)) return { ok: false, message: checkoutMessages.failed };
    return { ok: true, url };
  } catch {
    return { ok: false, message: stop.signal.aborted ? checkoutMessages.noAnswer : checkoutMessages.failed };
  } finally {
    clearTimeout(timer);
  }
}
