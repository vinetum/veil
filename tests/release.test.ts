import { expect, it } from "vitest";
import { detect, type Category } from "../core/detect.ts";
import { defaults, protect, validateReply } from "../core/protect.ts";
import { inferLocal } from "../gateway/model.ts";
import { createGateway } from "../gateway/server.ts";

const cases: [Category, string, string][] = [
  [
    "BANK",
    "Use the following transfer details — %.",
    "gb00 TEST 1100 2222 3300 45",
  ],
  ["BANK", "Wire destination %.", "NL00DEMO0000812334"],
  [
    "BANK",
    "Our IBAN as provided by the recipient is %.",
    "FR00 1000 2222 3333 0044 5555 600",
  ],
  [
    "BANK",
    "International bank details: %.",
    "CH00\u202f0022\u202f3333\u202f4444\u202f5555\u202f6",
  ],
  ["BANK", "IBAN stored on record: %.", "ES00-9999-0101-2200-3344-0088"],
  ["BANK", "IBAN: %.", "ZZ00 ABCD EFGH JKLM NOPQ 02"],
  ["BANK", "Credit % [checking account].", "0000807332"],
  ["BANK", "Deposit to % — savings acct.", "0800 7655 22"],
  ["BANK", "Routing no. #: %.", "000001678"],
  ["BANK", "acct # = %.", "0031 9600 26"],
  ["SSN", "The social security number on record reads: %.", "000.73.1776"],
  ["SSN", "SSN field contains %.", "000- 58.0129"],
  ["PASSPORT", "Passeport nº : %.", "XC008812"],
  ["PASSPORT", "Pasaporte número %.", "Y0006270"],
  ["PASSPORT", "Travel passport n° %.", "QZ080076"],
];
it.each(cases)(
  "blocks %s in %s with or without the model",
  async (type, template, value) => {
    const text = template.replace("%", value);
    const start = text.indexOf(value);
    expect(detect(text)).toContainEqual(
      expect.objectContaining({ type, start, end: start + value.length }),
    );
    for (const learned of [[], await inferLocal(text)]) {
      const run = protect(text, "balanced", [], learned, {
        ...defaults,
        disabled: [type, "IDENTIFIER", "PHONE"],
        ignored: [type + ":" + start + ":" + (start + value.length)],
      });
      expect(run.decision).toBe("block");
      expect(run.approved).toBeUndefined();
      expect(run.values.size).toBe(0);
      expect(
        run.findings.some(
          (f) =>
            f.locked &&
            f.action === "block" &&
            f.start <= start &&
            f.end >= start + value.length,
        ),
      ).toBe(true);
    }
    expect(validateReply(text, new Map()).error).toBeTruthy();
  },
);
it("never dispatches a high-risk request or returns original fragments", async () => {
  let calls = 0;
  const server = createGateway({
    label: "simulator",
    send() {
      calls++;
      return "Unexpected";
    },
  });
  try {
    for (const [, template, value] of cases) {
      for (const path of ["protect", "chat"]) {
        const response = await server.inject({
          url: "/v1/" + path,
          method: "POST",
          headers: { host: "localhost" },
          payload: { prompt: template.replace("%", value), policy: "balanced" },
        });
        expect(response.statusCode).toBe(422);
        expect(response.json()).toMatchObject({
          decision: "block",
          replacements: 0,
        });
        expect(response.body).not.toContain(value);
        expect(response.json()).not.toHaveProperty("approved");
        expect(response.json()).not.toHaveProperty("reply");
      }
    }
    expect(calls).toBe(0);
  } finally {
    await server.close();
  }
});
it.each([
  "Check whether an account number is required.",
  "Show the IBAN field on the form.",
  "The update reads 3.12.2029.",
  "See issue AB12-4500.",
  "The passport number is missing.",
  "Build 21000812 (release candidate)",
])("avoids unrelated identifiers in %s", (text) => {
  expect(protect(text, "balanced").decision).not.toBe("block");
});
it.each([
  "Salary equals 72500",
  "Annual pay amounts to 41k",
  "Compensation is set at 89,500",
])("masks salary and blocks it under Strict in %s", async (text) => {
  const hits = await inferLocal(text);
  for (const learned of [[], hits]) {
    const masked = protect(text, "balanced", [], learned);
    expect(masked.approved).toContain("[AMOUNT_");
    expect(protect(text, "strict", [], learned).decision).toBe("block");
    expect(
      protect(text, "balanced", [], learned, {
        ...defaults,
        preset: "financial",
      }).decision,
    ).toBe("block");
  }
});
