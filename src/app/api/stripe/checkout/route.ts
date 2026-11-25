import { handleCheckout } from "@/lib/billing/handler";
import { checkoutDeps } from "@/lib/billing/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleCheckout(request, checkoutDeps());
  } catch (error) {
    console.error("Billing setup failed:", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "internal" }, { status: 500 });
  }
}

function notAllowed(): Response {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

export const GET = notAllowed;
export const HEAD = notAllowed;
export const OPTIONS = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
