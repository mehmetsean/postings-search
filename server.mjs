import { randomUUID } from "node:crypto";
import http from "node:http";
import next from "next";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 3000);

process.env.REMOTE_SECRET = randomUUID();

if (process.env.SEARCH_NOW) {
  console.error(`Warning: SEARCH_NOW is set (${process.env.SEARCH_NOW}). The posted-within cutoff uses this fixed date.`);
}

const loopback = ["127.0.0.1", "::1", "localhost"];
if (!loopback.includes(hostname)) {
  console.error(`Warning: HOST ${hostname} is not a loopback address. This server has no login.`);
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
await app.prepare();

http
  .createServer((req, res) => {
    req.headers["x-remote-address"] = req.socket.remoteAddress ?? "unknown";
    req.headers["x-remote-secret"] = process.env.REMOTE_SECRET;
    handle(req, res).catch(() => {
      res.statusCode = 500;
      res.end();
    });
  })
  .listen(port, hostname, () => {
    console.log(`Ready on http://${hostname}:${port}`);
  });
