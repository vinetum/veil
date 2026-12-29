import { reconcile } from "./context.ts";
import { contextual } from "./rules.ts";
import nlp from "compromise";

export const categories = [
  "CREDENTIAL",
  "CARD",
  "BANK",
  "PASSPORT",
  "SSN",
  "STUDENT",
  "EMPLOYEE",
  "DOB",
  "IP",
  "MEDICAL",
  "EMAIL",
  "PHONE",
  "AMOUNT",
  "ADDRESS",
  "LOCATION",
  "ORG",
  "PERSON",
  "IDENTIFIER",
  "MANUAL",
] as const;
export type Category = (typeof categories)[number];
export type Range = { start: number; end: number };
export type Span = Range & { type: Category; method?: string };
export const limit = 4000;

export class InputError extends Error {}

export function checkText(text: string) {
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > limit ||
    !text.isWellFormed()
  )
    throw new InputError("Use 1–4,000 characters of valid text.");
}

const patterns: Partial<Record<Category, RegExp>> = {
  CREDENTIAL:
    /\b(?:api[_ -]?key|access[_ -]?token|auth[_ -]?token|password|secret|token|client[_ -]?secret)["']?\s*(?:[:=]|\bis\b)\s*(?:"[^"]*"|'[^']*'|\S+)/gi,
  SSN: /(?<!\d)\d{3}([ -]?)\d{2}\1\d{4}(?!\d)/g,
  EMAIL:
    /[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/gi,
  PHONE:
    /(?<!\d)(?:\+?1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}(?!\d)/g,
};

function checkSpan(text: string, { start, end, type }: Span) {
  if (
    !categories.includes(type) ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start ||
    end > text.length ||
    !text.slice(start, end).trim() ||
    !text.slice(start, end).isWellFormed()
  )
    throw new InputError(
      "Select a complete, nonempty phrase inside the prompt.",
    );
}

type NameMatch = {
  terms: { text: string; offset: { start: number; length: number } }[];
};

export function detect(
  text: string,
  manual: Range[] = [],
  learned: Span[] = [],
): Span[] {
  checkText(text);
  if (!Array.isArray(manual) || manual.length > limit)
    throw new InputError("Invalid selections.");
  const spans: Span[] = manual.map(({ start, end }) => ({
    start,
    end,
    type: "MANUAL",
    method: "Text selection",
  }));
  spans.push(...contextual(text));
  const soft = [...learned];
  for (const type of categories) {
    const pattern = patterns[type];
    if (!pattern) continue;
    for (const match of text.matchAll(pattern)) {
      let value = match[0];
      if (type === "CREDENTIAL") {
        // A status sentence is not an assignment. Explicit = or : still blocks.
        if (
          !/^(?:password|secret)\b/i.test(value) &&
          /\s+is\s+(?:missing|unset|absent|undefined|required|empty|invalid|optional|expired|incorrect)[.!?]?$/i.test(
            value,
          ) &&
          !/[=:]/.test(value)
        )
          continue;
        value = value.replace(/[.,;!?]+$/, "");
      }
      spans.push({
        type,
        method:
          type === "CREDENTIAL"
            ? "Labeled credential assignment"
            : type === "SSN"
              ? "Nine-digit SSN shape"
              : "Pattern match",
        start: match.index,
        end: match.index + value.length,
      });
    }
  }
  // Term offsets exclude surrounding punctuation and retain original UTF-16 positions.
  const doc = nlp(text);
  for (const [type, view] of [
    ["PERSON", doc.people()],
    ["ORG", doc.organizations()],
    ["LOCATION", doc.places()],
  ] as const) {
    const people: NameMatch[] = view.json({ offset: true });
    for (const { terms } of people) {
      for (const term of terms) {
        const { start, length } = term.offset;
        if (text.slice(start, start + length) !== term.text)
          throw new InputError(
            "Name offsets could not be verified. Edit the prompt and retry.",
          );
      }
      // A capitalized imperative can be folded into a following full name.
      const command =
        type === "PERSON" &&
        terms.length >= 3 &&
        /^(tell|email|ask|call|contact|notify|remind|thank)$/i.test(
          terms[0].text,
        );
      const first = terms[command ? 1 : 0].offset;
      const last = terms[terms.length - 1].offset;
      soft.push({
        type,
        method:
          type === "PERSON"
            ? "English name heuristic"
            : type === "ORG"
              ? "Organization heuristic"
              : "Place name heuristic",
        start: first.start,
        end: last.start + last.length,
      });
    }
  }
  soft.forEach((span) => checkSpan(text, span));
  const resolved = reconcile(text, spans, soft);
  resolved.forEach((span) => checkSpan(text, span));
  return resolved;
}

// Connected overlaps mask the whole union. Category order breaks ties, never the extent.
export function resolveOverlaps(text: string, spans: Span[]): Span[] {
  const result: Span[] = [];
  for (const span of [...spans].sort(
    (a, b) => a.start - b.start || b.end - a.end,
  )) {
    checkSpan(text, span);
    const prev = result.at(-1);
    if (!prev || span.start >= prev.end) result.push({ ...span });
    else {
      prev.end = Math.max(prev.end, span.end);
      if (categories.indexOf(span.type) < categories.indexOf(prev.type)) {
        prev.type = span.type;
        if (span.method) prev.method = span.method;
      }
    }
  }
  return result;
}
