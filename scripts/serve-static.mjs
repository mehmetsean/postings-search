import { readFileSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

export function resolveFile(pathname, base, root) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded !== base && !decoded.startsWith(`${base}/`)) return null;
  const rest = decoded.slice(base.length);
  const file = path.join(root, rest === "" || rest.endsWith("/") ? `${rest}index.html` : rest);
  const inside = path.relative(root, file);
  if (inside.startsWith("..") || path.isAbsolute(inside)) return null;
  return file;
}

function readFileOrNull(file) {
  try {
    return statSync(file).isFile() ? readFileSync(file) : null;
  } catch {
    return null;
  }
}

function send(response, status, file, body) {
  response.writeHead(status, { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  response.end(body);
}

export function createStaticServer(root, base) {
  return http.createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://local");
    const file = resolveFile(pathname, base, root);
    const found = file === null ? null : readFileOrNull(file);
    if (file !== null && found !== null) return send(response, 200, file, found);
    const page = path.join(root, "404.html");
    const missing = readFileOrNull(page);
    if (missing !== null) return send(response, 404, page, missing);
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("Not found");
  });
}

const here = path.dirname(fileURLToPath(import.meta.url));

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.STATIC_PORT ?? 3200);
  const base = process.env.STATIC_BASE_PATH ?? "/postings-search";
  const server = createStaticServer(path.join(here, "..", "out"), base);
  server.listen(port, "127.0.0.1", () => console.log(`Static demo on http://127.0.0.1:${port}${base}/`));
}
