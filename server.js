const http = require("node:http"),
  fs = require("node:fs"),
  { scan } = require("./engine");
const port = Number(process.env.PORT || 4173);
const host = "127.0.0.1:" + port;
const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/style.css", ["style.css", "text/css"]],
  ["/example.yml", ["example.yml", "text/plain"]],
]);
http
  .createServer(async (req, res) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.setHeader("Cache-Control", "no-store");
    if (req.headers.host !== host) {
      res.writeHead(403).end();
      return;
    }
    if (req.method === "GET" && assets.has(req.url)) {
      const [file, type] = assets.get(req.url);
      res
        .writeHead(200, { "Content-Type": type + "; charset=utf-8" })
        .end(fs.readFileSync(__dirname + "/" + file));
      return;
    }
    if (
      req.method !== "POST" ||
      req.url !== "/scan" ||
      req.headers.origin !== "http://" + host ||
      req.headers["content-type"] !== "application/yaml"
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      let data = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        data += chunk;
        if (data.length > 100000) throw Error("File too large");
      }
      res.end(JSON.stringify(scan(data)));
    } catch (e) {
      res.writeHead(400).end(e.message);
    }
  })
  .listen(port, "127.0.0.1", () => console.log("FlowGuard  http://" + host));
