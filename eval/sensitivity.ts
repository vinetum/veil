import { readFileSync, writeFileSync } from "node:fs";
import { loadLocalModel } from "../gateway/model.ts";
import { protect } from "../core/protect.ts";
import type { Span } from "../core/detect.ts";
import { parse } from "./labels.ts";
const rows = readFileSync(new URL("./development.txt", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map(parse);
const levels = [0, -0.6, -0.3, 0.3, 0.6];
const samples = new Map<number, Span[][]>();
for (const level of levels) {
  const detector = await loadLocalModel(level);
  try {
    const predictions: Span[][] = [];
    for (const { text } of rows) predictions.push(await detector.infer(text));
    samples.set(level, predictions);
  } finally {
    await detector.dispose();
  }
}
const focus = [
  "PERSON",
  "ADDRESS",
  "ORG",
  "IDENTIFIER",
  "DOB",
  "EMAIL",
  "PHONE",
  "CREDENTIAL",
] as const;
function score(predictions: Span[][], type?: string) {
  let tp = 0,
    fp = 0,
    fn = 0;
  const keep = (s: Span) => !type || s.type === type;
  for (const [i, { text, expected }] of rows.entries()) {
    const found = protect(text, "balanced", [], predictions[i]).spans.filter(
      keep,
    );
    const gold = expected.filter(keep);
    const hits = found.filter((a) =>
      gold.some(
        (b) => a.type === b.type && a.start === b.start && a.end === b.end,
      ),
    ).length;
    tp += hits;
    fp += found.length - hits;
    fn += gold.length - hits;
  }
  return { tp, fp, fn, f1: +((2 * tp) / (2 * tp + fp + fn) || 0).toFixed(4) };
}
const byCategory = Object.fromEntries(
  focus.map((type) => [
    type,
    levels.map((level) => ({ level, ...score(samples.get(level)!, type) })),
  ]),
);
const best = Object.fromEntries(
  focus.map((type) => [
    type,
    [...byCategory[type]].sort((a, b) => b.f1 - a.f1 || b.tp - a.tp)[0].level,
  ]),
);
// Offline comparison only. Each different setting would require another inference pass.
const mixed = rows.map((_, i) =>
  levels.flatMap((l) =>
    samples.get(l)![i].filter((s) => (best[s.type] ?? 0) === l),
  ),
);
const report = {
  size: rows.length,
  uniform: levels.map((level) => ({ level, ...score(samples.get(level)!) })),
  byCategory,
  best,
  mixed: score(mixed),
};
console.log(report.uniform, report.best, report.mixed);
writeFileSync(
  new URL("./sensitivity.json", import.meta.url),
  JSON.stringify(report, null, 2) + "\n",
);
