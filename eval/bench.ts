import { protect } from "../core/protect.ts";
import { protect as before } from "./v2/protect.ts";
import { protect as v1 } from "./v1/protect.ts";
import { loadLocalModel } from "../gateway/model.ts";
import { fixtures } from "./fixtures.ts";
import { parse } from "./labels.ts";
import { summarize } from "./timing.ts";

const texts = fixtures.map((s) => parse(s).text);
const start = performance.now();
const model = await loadLocalModel();
const init = performance.now() - start;
const samples: { [name: string]: number[] } = {
  v1: [],
  inference: [],
  beforeChecks: [],
  afterChecks: [],
  beforeTotal: [],
  afterTotal: [],
};
function time(f: () => unknown) {
  const start = performance.now();
  f();
  return performance.now() - start;
}
try {
  for (let pass = -1; pass < 4; pass++)
    for (const text of texts) {
      const old = time(() => v1(text, "balanced"));
      const t0 = performance.now();
      const spans = await model.infer(text);
      const inference = performance.now() - t0;
      // Both versions use the same weights and decoder. Alternate execution order.
      const engines = pass % 2 ? [before, protect] : [protect, before];
      for (const engine of engines) {
        const ms = time(() => engine(text, "balanced", [], spans));
        const key = engine === before ? "before" : "after";
        if (pass >= 0) {
          samples[key + "Checks"].push(ms);
          samples[key + "Total"].push(inference + ms);
        }
      }
      if (pass >= 0) {
        samples.v1.push(old);
        samples.inference.push(inference);
      }
    }
} finally {
  await model.dispose();
}
console.log(
  process.version,
  process.platform,
  process.arch,
  "One warmup and four timed passes on the original 50. Times in ms.",
);
console.log({
  initMs: +init.toFixed(2),
  ...Object.fromEntries(
    Object.entries(samples).map(([k, v]) => [k, summarize(v)]),
  ),
});
