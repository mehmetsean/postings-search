import { config } from "../accounts/config";

export function offResponse(): Response | null {
  return config === null ? new Response(null, { status: 404 }) : null;
}

export function notAllowed(): Response {
  return offResponse() ?? new Response(null, { status: 405, headers: { allow: "POST" } });
}

export async function run(job: () => Promise<Response>): Promise<Response> {
  const off = offResponse();
  if (off !== null) return off;
  try {
    return await job();
  } catch (error) {
    console.error("Billing setup failed:", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "internal" }, { status: 500 });
  }
}
