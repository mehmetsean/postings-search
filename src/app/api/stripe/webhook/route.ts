import { handleWebhook } from "@/lib/billing/handler";
import { notAllowed, run } from "@/lib/billing/route";
import { webhookDeps } from "@/lib/billing/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = (request: Request): Promise<Response> => run(() => handleWebhook(request, webhookDeps()));

export const GET = notAllowed;
export const HEAD = notAllowed;
export const OPTIONS = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
