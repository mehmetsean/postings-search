import { handleSearch } from "@/lib/search/handler";
import { sharedDeps } from "@/lib/search/services";

export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return handleSearch(request, sharedDeps());
}

function notAllowed(): Response {
  return new Response(null, { status: 405, headers: { allow: "GET" } });
}

export const HEAD = notAllowed;
export const OPTIONS = notAllowed;
