import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

function sameSecret(proof: string, secret: string): boolean {
  const a = Buffer.from(proof);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function remoteAddress(request: Request): string {
  const secret = process.env.REMOTE_SECRET ?? "";
  const value = request.headers.get("x-remote-address") ?? "";
  const proof = request.headers.get("x-remote-secret") ?? "";
  return secret !== "" && sameSecret(proof, secret) && isIP(value) !== 0 ? value : "unknown";
}
