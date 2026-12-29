import type { Span } from "../core/detect.ts";
import type { Run } from "../core/protect.ts";
type Source = "model" | "heuristic" | "rule" | "mixed" | "none";
export function diagnostics() {
  const sources: Record<Source, { extra: number; miss: number }> = {
    model: { extra: 0, miss: 0 },
    heuristic: { extra: 0, miss: 0 },
    rule: { extra: 0, miss: 0 },
    mixed: { extra: 0, miss: 0 },
    none: { extra: 0, miss: 0 },
  };
  const misses = { covered: 0, partial: 0, absent: 0, exposed: 0 };
  const errors: {
    line: number;
    extra: string[];
    miss: string[];
    missedBlock: boolean;
    extraBlock: boolean;
  }[] = [];
  function trace(line: number, gold: Span[], run: Run) {
    const same = (a: Span, b: Span) =>
      a.type === b.type && a.start === b.start && a.end === b.end;
    function source(s: Span): Source {
      const methods = new Set(
        run.findings
          .filter((a) => a.start < s.end && a.end > s.start)
          .flatMap((a) => a.reasons)
          .map((reason) =>
            reason === "Local PII model"
              ? "model"
              : reason.endsWith("heuristic")
                ? "heuristic"
                : "rule",
          ),
      );
      if (methods.size > 1) return "mixed";
      return [...methods][0] ?? "none";
    }
    const extra = run.spans.filter((a) => !gold.some((g) => same(a, g)));
    const miss = gold.filter((g) => !run.spans.some((a) => same(a, g)));
    for (const a of extra) sources[source(a)].extra++;
    const omit = miss.map((g) => {
      sources[source(g)].miss++;
      const covered = run.spans.reduce(
        (sum, a) =>
          sum +
          Math.max(0, Math.min(g.end, a.end) - Math.max(g.start, a.start)),
        0,
      );
      const kind =
        covered === g.end - g.start
          ? "covered"
          : covered
            ? "partial"
            : "absent";
      misses[kind]++;
      if (kind !== "covered" && run.decision !== "block") misses.exposed++;
      return g.type + " " + kind;
    });
    const expected = gold.some((g) =>
      ["SSN", "BANK", "PASSPORT", "CARD", "CREDENTIAL"].includes(g.type),
    );
    const blocked = run.decision === "block";
    if (extra.length || miss.length || expected !== blocked)
      errors.push({
        line,
        extra: extra.map((s) => s.type),
        miss: omit,
        missedBlock: expected && !blocked,
        extraBlock: !expected && blocked,
      });
  }
  return { trace, report: { sources, misses, errors } };
}
