import http from "node:http";
import next from "next";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 3000);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
await app.prepare();

http
  .createServer((req, res) => {
    req.headers["x-remote-address"] = req.socket.remoteAddress ?? "unknown";
    handle(req, res);
  })
  .listen(port, hostname, () => {
    console.log(`Ready on http://${hostname}:${port}`);
  });
