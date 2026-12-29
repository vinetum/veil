import { expect, it } from "vitest";
import { defaults, protect, validateReply } from "../core/protect.ts";
import { inferLocal } from "../gateway/model.ts";
import type { Category, Span } from "../core/detect.ts";
import { readFileSync } from "node:fs";

const modelSpan = (text: string, type: Category): Span => ({
  type,
  start: 0,
  end: text.length,
  method: "Local PII model",
});
it.each([
  ["SSN", "Social security no. 000.77.0019"],
  ["BANK", "Deposit into a/c # 00006849302"],
  ["BANK", "The account ending with 9015 is closed"],
  ["BANK", "Last 4 digits of my checking account are 0206"],
  ["PASSPORT", "Passport: number A9000000"],
  ["PASSPORT", "M00008109 (passport no.)"],
  ["PASSPORT", "Pasaporte: AA000078"],
  ["CREDENTIAL", "password=missing"],
  ["CREDENTIAL", "secret is missing"],
  ["CREDENTIAL", "token=DEMO_234_ONLY"],
] as [Category, string][])(
  "mandatory %s block survives conflicting model spans and exclusions in %s",
  (type, text) => {
    const run = protect(
      text,
      "balanced",
      [{ start: 0, end: text.length }],
      [modelSpan(text, "IDENTIFIER")],
      {
        ...defaults,
        disabled: [type, "IDENTIFIER"],
        ignored: [type + ":0:" + text.length],
      },
    );
    expect(run.decision).toBe("block");
    expect(run.spans[0].type).toBe(type);
    expect(run.approved).toBeUndefined();
    expect(run.values.size).toBe(0);
  },
);
it.each([
  ["full name:jalil el mansour", "jalil el mansour"],
  ["Me llamo nerea díaz.", "nerea díaz"],
  ["Please forward this to Zofia Nowak.", "Zofia Nowak"],
  ["Reviewer: A. B. Almeida", "A. B. Almeida"],
  ["My name is alina petrova.", "alina petrova"],
  ["nikita joshi submitted the file.", "nikita joshi"],
  ["Contact Ruby Lopez about Swift.", "Ruby Lopez"],
  ["Contact Amélie de Vries about billing.", "Amélie de Vries"],
])("keeps personal names intact in %s", async (text, name) => {
  const run = protect(text, "balanced", [], await inferLocal(text));
  expect(
    run.spans.some(
      (s) => s.type === "PERSON" && text.slice(s.start, s.end) === name,
    ),
  ).toBe(true);
  expect(run.approved).not.toContain(name);
});
it.each([
  "Write an array in Ruby and Swift.",
  "Compile the Rust module.",
  "The package is called Cherry.",
  "The release date is 2027-03-12.",
  "Our project is named Diamond Sky.",
  "Use version 1.2.3.4.",
  "The API key is missing.",
  "We meet in June.",
  "Try port 3000.",
])("leaves technical or nonpersonal text intact in %s", async (text) => {
  expect(protect(text, "balanced", [], await inferLocal(text)).approved).toBe(
    text,
  );
});
it("clips syntax surrounding a verified field, retaining the whole identifier", () => {
  for (const [raw, expected] of [
    ["[2001:db8::23]:993", "2001:db8::23"],
    ["(qa@example.net)", "qa@example.net"],
    ["# 192.0.2.100:48", "192.0.2.100"],
  ]) {
    const run = protect(
      raw,
      "balanced",
      [],
      [modelSpan(raw, raw.includes("@") ? "EMAIL" : "IDENTIFIER")],
    );
    expect([...run.values.values()]).toEqual([expected]);
  }
  const raw = "PZ8834 192.0.2.2";
  expect(
    protect(raw, "balanced", [], [modelSpan(raw, "IDENTIFIER")]).approved,
  ).not.toContain("PZ8834");
});
it("preserves separate address and identifier boundaries", () => {
  for (const [text, values] of [
    ["7 Fiction Lane and 8 Story Road", ["7 Fiction Lane", "8 Story Road"]],
    ["Update student ID from Z0101 to Y0202", ["Z0101", "Y0202"]],
    ["Salary range 120k–150k", ["120k", "150k"]],
    [
      "My address is 49 North Trail Rd, Unit 2, Demo City, CA 00000.",
      ["49 North Trail Rd, Unit 2, Demo City, CA 00000"],
    ],
  ] as [string, string[]][]) {
    expect([...protect(text, "balanced").values.values()]).toEqual(values);
  }
});
it("does not waive a real key assignment when a value resembles an email or token", () => {
  expect(protect("api_key=test@example.org", "balanced").decision).toBe(
    "block",
  );
  expect(validateReply("unknown_3_altered", new Map()).error).toBeTruthy();
});
it("distributes the pinned weights and SDK notices with identical license text", () => {
  for (const name of ["LICENSE", "NOTICE"]) {
    const original = readFileSync("model/" + name, "utf8");
    expect(readFileSync("node_modules/@newmean-ai/pii/" + name, "utf8")).toBe(
      original,
    );
    expect(readFileSync("public/" + name + ".txt", "utf8")).toBe(original);
  }
});
