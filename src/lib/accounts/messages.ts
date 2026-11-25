const known: Record<string, string> = {
  "auth/invalid-credential": "Email or password is wrong",
  "auth/wrong-password": "Email or password is wrong",
  "auth/user-not-found": "Email or password is wrong",
  "auth/invalid-email": "Enter a valid email address",
  "auth/missing-password": "Enter a password",
  "auth/email-already-in-use": "An account with this email exists. Use Sign in.",
  "auth/weak-password": "Use a password with at least 6 characters",
  "auth/too-many-requests": "Too many tries, wait a moment",
  "auth/network-request-failed": "The sign-in service cannot be reached",
};

export const noAnswer = "No answer from the service. The change may still have been made, check the Saved page.";
export const authNoAnswer = "No answer from the service, try again";
export const noAuthAnswer = "The account service did not answer. Reload the page to try again.";

export function authMessage(error: unknown): string {
  if (error instanceof Error && error.message === "timeout") return authNoAnswer;
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
  return known[code] ?? "Something went wrong, try again";
}

export const saveFailed = "Could not save, try again";
export const loadFailed = "Could not load your saved items";

export function saveMessage(error: unknown): string {
  return error instanceof Error && error.message === "timeout" ? noAnswer : saveFailed;
}
