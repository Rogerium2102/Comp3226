import http from "node:http";
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  res.setHeader("Cache-Control", "no-store");
  if (url.pathname === "/health") {
    res.end("ok");
    return;
  }
  if (url.pathname === "/redirect") {
    res.writeHead(302, { Location: "http://redirect.test:18765/pixel" });
    res.end();
    return;
  }
  if (url.pathname === "/pixel") {
    res.setHeader("Content-Type", "image/gif");
    res.end(
      Buffer.from(
        "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        "base64",
      ),
    );
    return;
  }
  if (url.pathname === "/echo") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ cookie: req.headers.cookie ?? "" }));
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const content =
    url.pathname === "/banner"
      ? `<section id="consent"><p>We use cookies for analytics and privacy preferences. Choose how to proceed.</p><button id="accept" onclick="document.body.dataset.choice='accept';this.parentElement.remove()">Accept all</button><button id="reject" onclick="document.body.dataset.choice='reject';this.parentElement.remove()">Reject all</button></section>`
      : url.pathname === "/ordinary"
        ? `<section><p>Ordinary checkout page with no tracking consent interface.</p><button id="continue" onclick="document.body.dataset.clicked='yes'">Continue</button></section>`
        : "";
  res.end(
    `<!doctype html><html><head><title>Knowchip local fixture</title></head><body><h1>Fixture</h1>${content}</body></html>`,
  );
});
server.listen(18765, "127.0.0.1");
