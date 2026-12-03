// End-to-end tests for the browser extension: drives every action through the
// registered tool against a local HTTP server with a real headless Chromium.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const artifactDir = await mkdtemp(join(tmpdir(), "pi-playwright-test-"));
process.env.PI_PLAYWRIGHT_ARTIFACT_DIR = artifactDir;
const { default: register } = await import("../extensions/browser.ts");

let tool;
let shutdown;
register({
  registerTool: (definition) => { tool = definition; },
  on: (event, handler) => { if (event === "session_shutdown") shutdown = handler; },
});

const pages = {
  "/": `<title>Home</title><h1>Hello</h1><a href="/two">Go two</a>
    <button onclick="document.getElementById('out').textContent='clicked!'">Press me</button>
    <input aria-label="Name" id="name" onkeydown="if(event.key==='Enter'){document.getElementById('out').textContent='entered '+this.value}">
    <span id="out"></span><button style="display:none">Hidden</button><div role="tab">Tab A</div><p id="late"></p>
    <script>setTimeout(() => { document.getElementById('late').innerHTML = '<button id=lb>Late</button>'; }, 300)</script>`,
  "/two": `<title>Two</title><p>Second page</p><a href="/">Home</a>`,
  "/big": `<title>Big</title><pre>${"x".repeat(120_000)}</pre>`,
};
const server = http.createServer((req, res) => {
  res.writeHead(pages[req.url] ? 200 : 404, { "content-type": "text/html" });
  res.end(pages[req.url] ?? "not found");
});
let base;

const run = (params, signal) => tool.execute("test", params, signal);
const text = (result) => result.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await shutdown?.();
  server.close();
  await rm(artifactDir, { recursive: true, force: true });
});

describe("browser tool", () => {
  it("registers with the expected name and actions", () => {
    assert.equal(tool.name, "browser");
    assert.equal(typeof shutdown, "function");
  });

  it("opens a page and lists visible interactive elements with refs", async () => {
    const result = await run({ action: "open", url: `${base}/` });
    const output = text(result);
    assert.match(output, /Title: Home/);
    assert.match(output, /\[e1\] a "Go two" -> .*\/two/);
    assert.match(output, /\[e2\] button\/submit "Press me"/);
    assert.match(output, /\[e3\] input\/text "Name"/);
    assert.match(output, /div\/tab "Tab A"/);
    assert.doesNotMatch(output, /Hidden/);
    assert.deepEqual(result.details, { url: `${base}/`, title: "Home", elementCount: 4, truncated: false });
  });

  it("fills, presses and clicks by ref or selector", async () => {
    await run({ action: "fill", target: "e3", value: "Ada" });
    await run({ action: "press", target: "#name", value: "Enter" });
    assert.equal(text(await run({ action: "evaluate", value: 'document.getElementById("out").textContent' })), "entered Ada");

    const clicked = await run({ action: "click", target: "e2" });
    assert.match(text(clicked), /^Clicked e2\./);
    assert.match(text(clicked), /clicked!/);
  });

  it("serializes evaluate results", async () => {
    assert.equal(text(await run({ action: "evaluate", value: "({a: 1, b: [2, 3]})" })), '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}');
    assert.equal(text(await run({ action: "evaluate", value: "undefined" })), "undefined");
  });

  it("waits for late elements and for a fixed time", async () => {
    assert.match(text(await run({ action: "wait", target: "#lb" })), /Target #lb is visible\.[\s\S]*"Late"/);
    assert.match(text(await run({ action: "wait", timeout: 20 })), /^Waited 20ms\./);
  });

  it("navigates links and history", async () => {
    assert.match(text(await run({ action: "click", target: "e1" })), /Title: Two/);
    assert.match(text(await run({ action: "back" })), /^Navigated back\.[\s\S]*Title: Home/);
    assert.match(text(await run({ action: "forward" })), /^Navigated forward\.[\s\S]*Title: Two/);
    assert.match(text(await run({ action: "press", value: "Tab" })), /^Pressed Tab\./);
  });

  it("saves screenshots only inside the artifact directory", async () => {
    const result = await run({ action: "screenshot", path: "../../escape/shot" });
    assert.equal(result.details.path, join(artifactDir, "shot.png"));
    const image = result.content.find((c) => c.type === "image");
    assert.equal(image.mimeType, "image/png");
    assert.ok(Buffer.from(image.data, "base64").subarray(1, 4).toString() === "PNG");

    await run({ action: "screenshot", path: "full.png", fullPage: true });
    assert.deepEqual((await readdir(artifactDir)).sort(), ["full.png", "shot.png"]);
  });

  it("truncates huge pages to Pi's output limit", async () => {
    const result = await run({ action: "open", url: `${base}/big` });
    assert.equal(result.details.truncated, true);
    assert.match(text(result), /Snapshot truncated to Pi's output limit/);
  });

  it("rejects non-http URLs and missing arguments", async () => {
    for (const url of ["file:///etc/passwd", "javascript:alert(1)", "data:,x"]) {
      await assert.rejects(run({ action: "open", url }), /Only http:\/\/ and https:\/\/ URLs are allowed/);
    }
    await assert.rejects(run({ action: "open" }), /open requires url/);
    await assert.rejects(run({ action: "fill", target: "e1" }), /fill requires target and value/);
    await assert.rejects(run({ action: "press" }), /press requires value/);
    await assert.rejects(run({ action: "evaluate" }), /evaluate requires JavaScript/);
  });

  it("surfaces Playwright timeouts", async () => {
    await assert.rejects(run({ action: "click", target: "e999", timeout: 300 }), /Timeout 300ms exceeded/);
  });

  it("honours an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(run({ action: "snapshot" }, controller.signal), /Browser operation cancelled/);
  });

  it("serializes concurrent operations and reopens after close", async () => {
    const [opened, closed] = await Promise.all([run({ action: "open", url: `${base}/two` }), run({ action: "close" })]);
    assert.match(text(opened), /Title: Two/);
    assert.equal(text(closed), "Browser closed.");

    const reopened = await run({ action: "snapshot" });
    assert.equal(reopened.details.url, "about:blank");
  });
});
