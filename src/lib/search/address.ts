import { isIP } from "node:net";

export function remoteAddress(request: Request): string {
  const value = request.headers.get("x-remote-address") ?? "";
  return isIP(value) === 0 ? "unknown" : value;
}
