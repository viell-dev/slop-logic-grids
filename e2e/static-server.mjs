// Serves the production build under a URL subpath, the way a static host would, with no
// development server, proxy, or backend. Used by the end-to-end tests.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(process.argv[2] ?? fileURLToPath(new URL("../apps/web/dist/", import.meta.url)));
const port = Number(process.env.PORT ?? 4319);
const basePath = process.env.BASE_PATH ?? "/static/logic-grids/";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

try {
  await stat(join(root, "index.html"));
} catch {
  console.error(`No build found at ${root}. Run "npm run build" first.`);
  process.exit(1);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  if (!url.pathname.startsWith(basePath)) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not found outside the base path");
    return;
  }
  let relative;
  try {
    relative = decodeURIComponent(url.pathname.slice(basePath.length));
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (relative === "" || relative.endsWith("/")) relative += "index.html";
  const file = normalize(join(root, relative));
  if (file !== root && !file.startsWith(root + sep)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error("not a file");
    response.writeHead(200, {
      "content-type": types[extname(file).toLowerCase()] ?? "application/octet-stream",
      "content-length": info.size,
      "cache-control": "no-store",
    });
    if (request.method === "HEAD") response.end();
    else createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not found");
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Serving ${root} at http://127.0.0.1:${port}${basePath}`);
});
