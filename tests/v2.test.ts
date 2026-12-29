import { expect, it } from "vitest";
import { detect, type Category } from "../core/detect.ts";
import { loadDetector } from "../core/model.ts";
import {
  protect,
  defaults,
  findingKey,
  validateReply,
  restore,
  type Preset,
} from "../core/protect.ts";
import { luhn } from "../core/rules.ts";
import { loadLocalModel } from "../gateway/model.ts";

it("loads verified weights and finds names missed by rules with UTF-16 offsets", async () => {
  const model = await loadLocalModel();
  try {
    expect(model.info).toMatchObject({
      verified: true,
      modelVersion: "1.1.0",
      variant: "q4",
      engine: "builtin",
    });
    for (const [text, name] of [
      ["🧑🏽‍💻 Call 李小明 at +86 10 5555 0123.", "李小明"],
      ["Translate: 저는 김민지입니다.", "김민지"],
    ]) {
      expect(detect(text).some((s) => s.type === "PERSON")).toBe(false);
      const spans = await model.infer(text);
      expect(
        spans.some(
          (s) => s.type === "PERSON" && text.slice(s.start, s.end) === name,
        ),
      ).toBe(true);
      const run = protect(text, "balanced", [], spans);
      expect(run.approved).not.toContain(name);
      expect(run.approved).toContain("[PERSON_");
      expect(restore(run.approved!, run.values, [...run.values.keys()])).toBe(
        text,
      );
      expect(validateReply(text, new Map(), spans).error).toMatch(/sensitive/);
    }
  } finally {
    await model.dispose();
  }
});
it("refuses corrupt assets before inference", async () => {
  await expect(
    loadDetector(async () => new Response("broken")),
  ).rejects.toThrow();
});
const checks: [Category, string, string][] = [
  ["PERSON", "full name: léa d’amico", "léa d’amico"],
  ["ADDRESS", "Send it to 24 Violet Street, Apt 7.", "24 Violet Street, Apt 7"],
  ["EMAIL", "Use qa+demo@example.org.", "qa+demo@example.org"],
  ["PHONE", "Call +49 30 5550 1472 today", "+49 30 5550 1472"],
  ["DOB", "born on 12 March 1998", "12 March 1998"],
  ["SSN", "SSN 000 12 3456", "000 12 3456"],
  ["BANK", "acct number: 3322 1100", "3322 1100"],
  ["PASSPORT", "Passport no. XY834922", "XY834922"],
  ["EMPLOYEE", "staff id: Z-202", "Z-202"],
  ["STUDENT", "Campus ID = Q-303", "Q-303"],
  ["IP", "Proxy 192.0.2.9.", "192.0.2.9"],
  ["IP", "Proxy 2001:db8::42", "2001:db8::42"],
  ["AMOUNT", "salary is 78k", "78k"],
  ["AMOUNT", "Pay forty pounds.", "forty pounds"],
  ["ORG", "Silver Tree GmbH", "Silver Tree GmbH"],
  ["LOCATION", "I live in Berlin.", "Berlin"],
  ["MEDICAL", "patient has asthma", "asthma"],
  ["MEDICAL", "MRN: ABC-987", "ABC-987"],
  ["CREDENTIAL", 'reset passphrase="sample only"', 'passphrase="sample only"'],
  [
    "CREDENTIAL",
    "key ghp_" + "example".repeat(3),
    "ghp_" + "example".repeat(3),
  ],
];
it.each(checks)(
  "detects %s at the expected boundaries in %s",
  (type, text, value) => {
    expect(
      detect(text).some(
        (s) => s.type === type && text.slice(s.start, s.end) === value,
      ),
    ).toBe(true);
  },
);
it("validates card numbers and avoids common lookalikes", () => {
  expect(luhn("4111-1111-1111-1111")).toBe(true);
  expect(protect("4111 1111 1111 1111", "balanced").decision).toBe("block");
  for (const n of [
    "4111111111111112",
    "0".repeat(16),
    "111",
    "41111111111111111111",
  ]) {
    expect(luhn(n)).toBe(false);
    expect(detect(n).map((s) => s.type)).not.toContain("CARD");
  }
  expect(
    detect(
      "Meet on 2024-06-12 to discuss asthma research at 256.0.0.1. Ref XY834922.",
    ).filter((s) => ["IP", "MEDICAL", "PASSPORT", "DOB"].includes(s.type)),
  ).toEqual([]);
});
it.each([
  ["financial", "Pay €320."],
  ["healthcare", "DOB: 2001-03-02"],
  ["healthcare", "MRN: H-501"],
  ["developer", "IP 192.0.2.55"],
  ["developer", "staff id: Q1022"],
] as [Preset, string][])("%s locks its extra risks for %s", (preset, text) => {
  const normal = protect(text, "balanced");
  expect(normal.decision).toBe("mask");
  const run = protect(text, "balanced", [], [], {
    preset,
    disabled: normal.spans.map((s) => s.type),
    ignored: normal.spans.map(findingKey),
  });
  expect(run.decision).toBe("block");
  expect(run.approved).toBeUndefined();
  expect(run.values.size).toBe(0);
});
it("supports a single occurrence exception without suppressing other occurrences", () => {
  const text = "a@example.org and a@example.org";
  const initial = protect(text, "balanced");
  const run = protect(text, "balanced", [], [], {
    ...defaults,
    ignored: [findingKey(initial.spans[0])],
  });
  expect(run.approved).toMatch(/^a@example.org and \[EMAIL_/);
  expect(run.findings.map((f) => f.action)).toEqual(["visible", "mask"]);
});
it("preserves overlapping enabled signals, manual masks and hidden blocks", () => {
  const text = "a@example.org";
  const learned = [{ start: 0, end: 4, type: "PERSON" as const }];
  const prefs = { ...defaults, disabled: ["EMAIL" as const] };
  expect(protect(text, "balanced", [], learned, prefs).approved).toMatch(
    /^\[PERSON_.*\]$/,
  );
  expect(
    protect(text, "balanced", [{ start: 0, end: 1 }], [], prefs).approved,
  ).not.toContain(text);
  expect(
    protect("password=a@example.org", "balanced", [], [], prefs).decision,
  ).toBe("block");
  expect(validateReply("BANK_1", new Map()).error).toMatch(/altered/);
});
