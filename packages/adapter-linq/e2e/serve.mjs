// Serves a bot's webhook route, as a web framework would. Usage: node serve.mjs <file with the route>
import { createServer } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { default: route } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (req.method !== "POST") return res.writeHead(200).end();
  const { headers, method, url } = req;
  const request = new Request("http://bot" + url, { method, headers, body: Buffer.concat(chunks) });
  const response = await route(request);
  res.writeHead(response.status).end(await response.text());
}).listen(process.env.PORT, "127.0.0.1");
