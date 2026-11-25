import { isIP } from "node:net";

export function remoteAddress(request: Request): string {
  const secret = process.env.REMOTE_SECRET ?? "";
  const value = request.headers.get("x-remote-address") ?? "";
  const proof = request.headers.get("x-remote-secret") ?? "";
  return secret !== "" && proof === secret && isIP(value) !== 0 ? value : "unknown";
}
