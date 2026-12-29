import { writeFileSync } from "node:fs";
import {
  categories,
  detect,
  resolveOverlaps,
  type Category,
  type Span,
} from "../core/detect.ts";
import { protect } from "../core/protect.ts";
import { fixtures } from "./fixtures.ts";

const types = categories.filter((c) => c !== "MANUAL");
function parse(line: string) {
  let text = "",
    cursor = 0;
  const expected: Span[] = [];
  for (const match of line.matchAll(/\{([A-Z]+):([^{}]+)\}/g)) {
    text += line.slice(cursor, match.index);
    const type = match[1] as Category;
    const value = match[2];
    if (
      type === "MANUAL" ||
      !types.includes(type) ||
      !value.trim() ||
      value !== value.trim()
    )
      throw Error("Bad label");
    expected.push({
      type,
      start: text.length,
      end: text.length + value.length,
    });
    text += value;
    cursor = match.index + match[0].length;
  }
  text += line.slice(cursor);
  if (/[{}]/.test(text) || !text.trim()) throw Error("Invalid fixture");
  return { text, expected };
}
const rows = fixtures.map(parse);
if (new Set(rows.map((r) => r.text)).size !== rows.length)
  throw Error("Duplicate fixture");
const cases = rows.map(({ text, expected }) => ({
  text,
  expected,
  actual: resolveOverlaps(text, detect(text)),
}));
const ratio = (a: number, b: number) => (b ? Number((a / b).toFixed(4)) : 0);
function score(type?: Category) {
  let tp = 0,
    fp = 0,
    fn = 0;
  for (const { expected, actual } of cases) {
    const keep = (s: Span) => !type || s.type === type;
    const gold = expected.filter(keep);
    const found = actual.filter(keep);
    const hits = found.filter((s) =>
      gold.some(
        (g) => s.type === g.type && s.start === g.start && s.end === g.end,
      ),
    ).length;
    tp += hits;
    fp += found.length - hits;
    fn += gold.length - hits;
  }
  return {
    tp,
    fp,
    fn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
  };
}
function decisions(policy: "balanced" | "strict") {
  let correct = 0,
    missed = 0,
    extra = 0;
  for (const { text, expected } of cases) {
    const shouldBlock = expected.some(
      ({ type }) =>
        type === "CREDENTIAL" ||
        type === "SSN" ||
        (policy === "strict" && (type === "PHONE" || type === "AMOUNT")),
    );
    const blocked = protect(text, policy).decision === "block";
    if (shouldBlock === blocked) correct++;
    else if (shouldBlock) missed++;
    else extra++;
  }
  return { correct, missed, extra };
}
const clean = cases.filter((c) => !c.expected.length);
const report = {
  size: cases.length,
  clean: clean.length,
  cleanFlagged: clean.filter((c) => c.actual.length).length,
  cleanFalsePositives: clean.reduce((sum, c) => sum + c.actual.length, 0),
  overall: score(),
  byType: types.map((type) => ({ type, ...score(type) })),
  balanced: decisions("balanced"),
  strict: decisions("strict"),
};
writeFileSync(
  new URL("./report.json", import.meta.url),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(report);
