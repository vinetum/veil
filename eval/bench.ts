import { protect } from "../core/protect.ts";
import { fixtures } from "./fixtures.ts";
const inputs = fixtures.map((s) => s.replace(/\{[A-Z]+:([^{}]+)\}/g, "$1"));
for (let i = 0; i < 2; i++)
  for (const input of inputs) protect(input, "balanced");
const samples: number[] = [];
for (let i = 0; i < 20; i++)
  for (const input of inputs) {
    const start = performance.now();
    protect(input, "balanced");
    samples.push(performance.now() - start);
  }
samples.sort((a, b) => a - b);
const percentile = (p: number) =>
  samples[Math.ceil(samples.length * p) - 1].toFixed(3);
console.log(
  process.version,
  process.platform,
  process.arch,
  "Balanced protect, two warmup passes, 20 measured passes, no network or generation",
);
console.log(
  "n",
  samples.length,
  "p50",
  percentile(0.5),
  "ms, p95",
  percentile(0.95),
  "ms",
);
