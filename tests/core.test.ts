import { expect, it, vi } from "vitest";
import { detect, resolveOverlaps, type Range } from "../core/detect.ts";
import { protect, restore, validateReply } from "../core/protect.ts";
import { buildRequest, simulate } from "../core/provider.ts";

it("preserves whitespace and offsets through repeated entities and emoji", () => {
  const text =
    "🪴  Tell John Smith at a@example.org.\nJohn Smith owes $7.50.  ";
  const run = protect(text, "balanced");
  expect(run.spans).toHaveLength(4);
  expect(run.spans[0].start).toBe(text.indexOf("John"));
  expect(run.values.size).toBe(3);
  const tokens = [...run.values.keys()];
  expect(run.approved!.split(tokens[0])).toHaveLength(3);
  expect(restore(run.approved!, run.values, tokens)).toBe(text);
  expect(restore(run.approved!, run.values, [tokens[0]])).toContain(
    "John Smith at [EMAIL_",
  );
  expect(run.approved).toMatch(/^🪴  Tell .*\n.*\.  $/);
});
it("merges connected spans independent of order, preserving adjacent spans", () => {
  const spans = resolveOverlaps("abcdefghij", [
    { start: 4, end: 8, type: "PERSON" },
    { start: 0, end: 3, type: "MANUAL" },
    { start: 2, end: 5, type: "EMAIL" },
    { start: 8, end: 10, type: "AMOUNT" },
  ]);
  expect(spans).toEqual([
    { start: 0, end: 8, type: "EMAIL" },
    { start: 8, end: 10, type: "AMOUNT" },
  ]);
  expect(() =>
    resolveOverlaps("a", [{ start: 0, end: 5, type: "SSN" }]),
  ).toThrow();
});
it("manual spans cover full overlaps and cannot defeat blocks", () => {
  const r = protect("code ember stays", "strict", [{ start: 5, end: 10 }]);
  expect(r.approved).toMatch(/^code \[MANUAL_1_\w{8}\] stays$/);
  const union = protect("code a@example.com end", "balanced", [
    { start: 0, end: 7 },
  ]);
  expect([...union.values.values()]).toEqual(["code a@example.com"]);
  const b = protect("test api_key=EXAMPLE_ONLY", "balanced", [
    { start: 0, end: 25 },
  ]);
  expect(b.decision).toBe("block");
  expect(b.approved).toBeUndefined();
  expect(b.values.size).toBe(0);
  expect(protect("api_key=$45", "balanced").decision).toBe("block");
});
it.each([
  "000-22-1234",
  'password="example only"',
  "access_token: SAMPLE_ONLY",
])("blocks %s under both policies", (text) => {
  for (const p of ["strict", "balanced"] as const)
    expect(protect(text, p).decision).toBe("block");
});
it.each(["$13,500.50", "USD 17", "(312) 555-0100", "+1 312 555 0102"])(
  "strict blocks %s",
  (text) => {
    expect(protect(text, "balanced").decision).toBe("mask");
    expect(protect(text, "strict").decision).toBe("block");
  },
);
it("allows clean text and lookalikes", () => {
  const text = "Review INV-2048, 2026-10-08 and version 1.4.0.";
  expect(protect(text, "strict")).toMatchObject({
    decision: "allow",
    approved: text,
  });
});
it.each([
  "",
  "  ",
  "a".repeat(4001),
  "😀".repeat(2001),
  "[PERSON_1_DEADBEEF]",
  "[EMAIL_2]",
  "\ud800",
])("fails closed on invalid input %#", (text) => {
  expect(() => protect(text, "balanced")).toThrow();
});
it("bounds both text fields", () => {
  expect(protect("a".repeat(4000), "balanced").decision).toBe("allow");
  expect(validateReply("a".repeat(4001), new Map()).error).toBeTruthy();
  expect(() => protect("a", "unknown" as "strict")).toThrow();
});
it("requires valid UTF-16 span boundaries", () => {
  for (const [start, end] of [
    [-1, 1],
    [0, 0],
    [2, 1],
    [0, 7],
    [0, 1],
    [1.5, 3],
    [2, 3],
  ]) {
    const span: Range = { start, end };
    expect(() => detect("😀 abc", [span])).toThrow();
  }
});
it("never restores an unknown, corrupted, stale or unselected token", () => {
  const a = protect("Send a@example.org $35", "balanced");
  const b = protect("Send b@example.org $35", "balanced");
  const [email, amount] = a.values.keys();
  expect(a.approved).not.toBe(b.approved);
  expect(validateReply(email, a.values).missing).toBe(1);
  expect(validateReply(email, b.values).error).toBeTruthy();
  for (const altered of [
    email.toLowerCase(),
    email.slice(1),
    email.slice(0, -1),
    email.replace("EMAIL", "ADDRESS"),
    email.replace("_1_", "_2_"),
    "[EMAIL_1]",
    "[EMAIL-1-BROKEN]",
    email + "]",
  ]) {
    expect(validateReply(altered, a.values).error).toBeTruthy();
    expect(() => restore(altered, a.values, [email])).toThrow();
  }
  expect(() => restore(email, a.values, [amount])).toThrow();
  expect(restore(email, a.values, [])).toBe(email);
  expect(
    restore(
      email,
      new Map([
        [email, amount],
        [amount, "hidden"],
      ]),
      [email],
    ),
  ).toBe(amount);
});
it("detects new sensitive content near placeholders", () => {
  const run = protect("a@example.org", "balanced");
  for (const suffix of ["b@example.org", "$72", "000-11-2233", "John Smith"]) {
    expect(
      validateReply(run.approved! + suffix, run.values).error,
    ).toBeTruthy();
  }
});
it("propagates a failed random source without producing a payload", () => {
  const spy = vi.spyOn(crypto, "getRandomValues").mockImplementation(() => {
    throw Error("offline");
  });
  try {
    expect(() => protect("$25", "balanced")).toThrow("offline");
  } finally {
    spy.mockRestore();
  }
});
it("passes only approved text into a deterministic simulator", () => {
  const r = protect(
    "Please remind Jane Doe about $110 on INV-799.",
    "balanced",
  );
  const req = buildRequest(r.approved!);
  expect(Object.keys(req)).toEqual(["prompt"]);
  expect(simulate(req)).toContain("friendly reminder");
  expect(validateReply(simulate(req), r.values).error).toBe("");
  expect(simulate({ prompt: "test" })).toContain("Simulated response");
});
it("flags manually hidden text reintroduced beside a valid token", () => {
  const run = protect("try ember", "balanced", [{ start: 4, end: 9 }]);
  expect(validateReply(run.approved + " ember", run.values).error).toBeTruthy();
  expect(validateReply("[PERSON]", run.values).error).toBeTruthy();
  expect(protect("email_address=test@example.net", "balanced").decision).toBe(
    "mask",
  );
});
