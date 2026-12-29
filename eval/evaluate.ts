import { readFileSync, writeFileSync } from "node:fs";
import { type Category, type Span } from "../core/detect.ts";
import { protect } from "../core/protect.ts";
import { loadLocalModel } from "../gateway/model.ts";
import { protect as protectV1 } from "./v1/protect.ts";
import { fixtures } from "./fixtures.ts";

import { parse, types } from "./labels.ts";
import { createHash } from "node:crypto";
import { protect as before } from "./v2/protect.ts";
import { loadDetector as loadBefore } from "./v2/model.ts";
import { diagnostics } from "./diagnostics.ts";
const frozen = JSON.parse(
  readFileSync(new URL("./frozen.json", import.meta.url), "utf8"),
);
for (const [file, hash] of Object.entries(frozen.labels)) {
  const bytes = readFileSync(new URL("../" + file, import.meta.url));
  if (createHash("sha256").update(bytes).digest("hex") !== hash)
    throw Error("Frozen labels changed: " + file);
}
const lines = (set: string) =>
  readFileSync(new URL("./" + set + ".txt", import.meta.url), "utf8")
    .trim()
    .split(/\r?\n/);
const holdout = lines("holdout"),
  fresh = lines("fresh");
if (holdout.length < 250 || fresh.length < 100)
  throw Error("Insufficient evaluation cases");
const all = [...fixtures, ...holdout, ...fresh, ...lines("development")].map(
  parse,
);
if (new Set(all.map((r) => r.text)).size !== all.length)
  throw Error("Duplicate prompt");
const detector = await loadLocalModel();
const prior = await loadBefore(
  async (name) =>
    new Response(
      new Uint8Array(
        readFileSync(new URL("../model/" + name, import.meta.url)),
      ),
    ),
);
type Version = "v1" | "beforeRules" | "before" | "rules" | "v2";
const details: Record<string, ReturnType<typeof diagnostics>["report"]> = {};
async function evaluate(rows: typeof all, version: Version, set: string) {
  const log = diagnostics();
  const cases: {
    expected: Span[];
    actual: Span[];
    balanced: string;
    strict: string;
  }[] = [];
  for (const { text, expected } of rows) {
    const learned =
      version === "v2"
        ? await detector.infer(text)
        : version === "before"
          ? await prior.infer(text)
          : [];
    const engine =
      version === "before" || version === "beforeRules" ? before : protect;
    function run(policy: "balanced" | "strict") {
      return version === "v1"
        ? protectV1(text, policy)
        : engine(text, policy, [], learned);
    }
    const balanced = run("balanced"),
      strict = run("strict");
    if ("findings" in balanced) log.trace(cases.length + 1, expected, balanced);
    const actual: Span[] = balanced.spans;
    cases.push({
      expected,
      actual,
      balanced: balanced.decision,
      strict: strict.decision,
    });
  }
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
    for (const row of cases) {
      const { expected } = row;
      const shouldBlock = expected.some(
        ({ type }) =>
          ["CREDENTIAL", "CARD", "BANK", "PASSPORT"].includes(type) ||
          type === "SSN" ||
          (policy === "strict" && (type === "PHONE" || type === "AMOUNT")),
      );
      const blocked = row[policy] === "block";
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
  if (version !== "v1") details[set + "." + version] = log.report;
  return report;
}
async function compare(lines: string[], set: string) {
  const rows = lines.map(parse);
  return {
    v1: await evaluate(rows, "v1", set),
    beforeRules: await evaluate(rows, "beforeRules", set),
    before: await evaluate(rows, "before", set),
    rules: await evaluate(rows, "rules", set),
    v2: await evaluate(rows, "v2", set),
  };
}
try {
  const report = {
    legacy: await compare(fixtures, "legacy"),
    holdout: await compare(holdout, "holdout"),
    fresh: await compare(fresh, "fresh"),
  };
  writeFileSync(
    new URL("./diagnostics.json", import.meta.url),
    JSON.stringify(details, null, 2) + "\n",
  );
  const baseline = JSON.parse(
    readFileSync(new URL("./v1/report.json", import.meta.url), "utf8"),
  );
  const v1 = report.legacy.v1;
  if (
    JSON.stringify(v1.overall) !== JSON.stringify(baseline.overall) ||
    v1.strict.correct !== baseline.strict.correct ||
    v1.balanced.correct !== baseline.balanced.correct
  )
    throw Error("V1 baseline changed");
  writeFileSync(
    new URL("./report.json", import.meta.url),
    JSON.stringify(report, null, 2) + "\n",
  );
  for (const [set, versions] of Object.entries(report)) {
    for (const [version, data] of Object.entries(versions)) {
      console.log(
        set,
        version,
        data.size,
        data.overall,
        "clean flagged",
        data.cleanFlagged,
        "/",
        data.clean,
        "block accuracy",
        data.balanced.correct,
        data.strict.correct,
      );
    }
  }
} finally {
  await Promise.all([detector.dispose(), prior.dispose()]);
}
