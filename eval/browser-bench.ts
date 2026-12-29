import { chromium } from "@playwright/test";
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { preview } from "vite";
import { fixtures } from "./fixtures.ts";
import { summarize } from "./timing.ts";

const files = readdirSync("dist/assets");
function asset(prefix: string) {
  const file = files.find((file) => file.startsWith(prefix));
  if (!file) throw Error("Run a production build first.");
  return file;
}
const size = (prefix: string) => statSync("dist/assets/" + asset(prefix)).size;
const worker = "/veil/assets/" + asset("detector.worker-");
const texts = fixtures.map((s) => s.replace(/\{[A-Z]+:([^{}]+)\}/g, "$1"));
const server = await preview({
  preview: { host: "127.0.0.1", port: 4176, strictPort: true },
});
const browser = await chromium.launch();
try {
  const init: number[] = [],
    inference: number[] = [];
  for (let run = 0; run < 5; run++) {
    const page = await browser.newPage();
    // An empty same-origin page avoids warming the model via the playground.
    await page.route("**/veil/", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>Benchmark</title>",
      }),
    );
    await page.goto("http://127.0.0.1:4176/veil/");
    const timings = await page.evaluate(
      ({ worker, texts }) =>
        new Promise<{ init: number; samples: number[] }>((resolve, reject) => {
          const start = performance.now();
          const w = new Worker(worker, { type: "module" });
          let id = 0,
            init = 0;
          const samples: number[] = [];
          const timer = setTimeout(
            () => reject(Error("Worker benchmark timed out")),
            45000,
          );
          w.onerror = () => reject(Error("Worker failed"));
          w.onmessage = ({ data }) => {
            if (data.kind === "progress") return;
            if (data.kind === "failed") {
              reject(Error("Model failed"));
              return;
            }
            if (data.kind === "ready") init = performance.now() - start;
            else if (data.kind === "result" && id > texts.length)
              samples.push(data.ms);
            if (id === 2 * texts.length) {
              clearTimeout(timer);
              w.terminate();
              resolve({ init, samples });
              return;
            }
            w.postMessage({ text: texts[id % texts.length], id: ++id });
          };
        }),
      { worker, texts },
    );
    init.push(timings.init);
    inference.push(...timings.samples);
    await page.close();
  }
  const result = {
    browser: "Chromium " + browser.version().split(".")[0],
    platform: process.platform,
    arch: process.arch,
    modelBytes: size("model_q4-"),
    tokenizerBytes: size("tokenizer.web-"),
    initMs: summarize(init),
    inferenceMs: summarize(inference),
  };
  console.log(result);
  writeFileSync(
    new URL("./browser.json", import.meta.url),
    JSON.stringify(result, null, 2) + "\n",
  );
} finally {
  await browser.close();
  await server.close();
}
