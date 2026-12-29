import { useState } from "react";
import report from "../eval/report.json";
import historical from "../eval/pre-fix.json";
import timing from "../eval/browser.json";
import { labels } from "../core/protect";
import type { Category } from "../core/detect";

const versions = {
  v1: "V1",
  before: "Prior V2",
  frozen: "Pre-fix",
  rules: "Rules only",
  v2: "V2 release",
};
type Version = keyof typeof versions;
const percentages = new Intl.NumberFormat("en", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const pct = (v: number) => percentages.format(v);
type Row = typeof report.holdout.v2.overall;
function Scores({
  rows,
  heading = "Detector",
}: {
  rows: [string, Row][];
  heading?: string;
}) {
  return (
    <div
      className="scroll"
      tabIndex={0}
      role="region"
      aria-label="Scrollable score table"
    >
      <table>
        <thead>
          <tr>
            {[heading, "TP", "FP", "FN", "Precision", "Recall", "F1"].map(
              (h) => (
                <th key={h}>{h}</th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, r]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{r.tp}</td>
              <td>{r.fp}</td>
              <td>{r.fn}</td>
              <td>{pct(r.precision)}</td>
              <td>{pct(r.recall)}</td>
              <td>{pct(r.f1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Evaluation() {
  const [dataset, select] = useState<keyof typeof report>("fresh");
  const [version, change] = useState<Version>("v2");
  const data = { ...report[dataset], frozen: historical[dataset] },
    current = data[version];
  const names = Object.keys(versions) as Version[];
  return (
    <article>
      <h1>Evaluation</h1>
      <p>
        Veil V2 is experimental. These synthetic tests measure exact category
        and character boundaries. All three sets have been reviewed and are now
        regression tests.
      </p>
      <section className="paper">
        <h2>Detection results</h2>
        <p>
          <label>
            Dataset{" "}
            <select
              value={dataset}
              onChange={(e) => select(e.target.value as typeof dataset)}
            >
              <option value="fresh">
                Regression · {report.fresh.v2.size} prompts
              </option>
              <option value="holdout">
                Reviewed · {report.holdout.v2.size} prompts
              </option>
              <option value="legacy">
                Original · {report.legacy.v2.size} prompts
              </option>
            </select>
          </label>
        </p>
        <Scores rows={names.map((k) => [versions[k], data[k].overall])} />
        <p>
          {dataset === "fresh"
            ? "Only the pre-fix row records the original held-out V2 result. The release addresses errors found on these same prompts. Its score cannot estimate accuracy on unseen data."
            : "These prompts informed development. The pre-fix row preserves the result before the final privacy fix."}{" "}
          Prior V2 predates optimization. Rules only uses current rules and
          Compromise without the model.
        </p>
        <p>
          TP counts exact matches, FP extra detections and FN misses. A boundary
          or category error counts as both an extra and a miss. Undefined ratios
          score zero.
        </p>
        <h2>Category breakdown</h2>
        <p>
          <label>
            Detector{" "}
            <select
              value={version}
              onChange={(e) => change(e.target.value as Version)}
            >
              {names.map((k) => (
                <option key={k} value={k}>
                  {versions[k]}
                </option>
              ))}
            </select>
          </label>
        </p>
        <p>
          {current.cleanFlagged} of {current.clean} clean prompts flagged ·{" "}
          {current.cleanFalsePositives} false positives on clean prompts.
        </p>
        <Scores
          heading="Category"
          rows={current.byType
            .filter((r) => r.tp + r.fp + r.fn)
            .map((r) => [labels[r.type as Category], r])}
        />
        <h2>Block decisions</h2>
        <p>
          All versions are scored against General’s block rules. A value masked
          under another category can still count as a missed block.
        </p>
        {(["balanced", "strict"] as const).map((k) => (
          <p key={k}>
            <b>{k === "balanced" ? "Balanced" : "Strict"}</b> ·{" "}
            {current[k].correct}/{current.size} correct · {current[k].missed}{" "}
            missed · {current[k].extra} unnecessary
          </p>
        ))}
        <h2>Local model performance</h2>
        <p>
          {timing.browser} on{" "}
          {timing.platform === "darwin" ? "macOS" : timing.platform}{" "}
          {timing.arch}. Model and tokenizer total{" "}
          {((timing.modelBytes + timing.tokenizerBytes) / 1e6).toFixed(2)} MB
          before HTTP compression.
        </p>
        <p>
          Worker startup over loopback · {timing.initMs.n} fresh contexts ·
          median {timing.initMs.p50} ms · p95 {timing.initMs.p95} ms.
        </p>
        <p>
          Warm inference · {timing.inferenceMs.n} short prompts · median{" "}
          {timing.inferenceMs.p50} ms · p95 {timing.inferenceMs.p95} ms.
          Excludes typing delay, policy checks and rendering. Actual devices and
          networks vary.
        </p>
        <p>
          Reproduce with <code>npm run evaluate</code> and{" "}
          <code>npm run bench:browser</code>.
        </p>
      </section>
    </article>
  );
}
