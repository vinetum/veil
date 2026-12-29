import {
  categories,
  detect,
  resolveOverlaps,
  InputError,
  checkText,
  type Category,
  type Range,
  type Span,
} from "./detect.ts";

export type Policy = "balanced" | "strict";
export type Decision = "allow" | "mask" | "block";
const balanced = {
  PERSON: "mask",
  EMAIL: "mask",
  AMOUNT: "mask",
  PHONE: "mask",
  MANUAL: "mask",
  SSN: "block",
  CREDENTIAL: "block",
} as const;
export const policies: Record<Policy, Record<Category, "mask" | "block">> = {
  balanced,
  strict: { ...balanced, AMOUNT: "block", PHONE: "block" },
};
export const labels: Record<Category, string> = {
  PERSON: "Person",
  AMOUNT: "Amount",
  EMAIL: "Email",
  PHONE: "Phone",
  MANUAL: "Manual",
  CREDENTIAL: "Credential",
  SSN: "SSN",
};
export function applyPolicy(
  spans: Span[],
  policy: Policy,
): { decision: Decision; reason: string } {
  if (policy !== "balanced" && policy !== "strict")
    throw new InputError("Choose Balanced or Strict.");
  const blocked = categories.filter(
    (type) =>
      policies[policy][type] === "block" && spans.some((s) => s.type === type),
  );
  if (blocked.length)
    return {
      decision: "block",
      reason: `The ${policy} policy blocks these findings — ${blocked.map((c) => labels[c]).join(", ")}.`,
    };
  if (spans.length)
    return {
      decision: "mask",
      reason: "Sensitive spans replaced with request-specific tokens.",
    };
  return {
    decision: "allow",
    reason: "No supported patterns or manual selections found.",
  };
}

// Reserve token-like fragments too, so broken brackets cannot silently pass as prose.
const tokenLike =
  /\[\s*(?:person|amount|email|phone|manual|ssn|credential)(?:\b|_)|\[\s*[a-z]+[ _:-]+\d|(?:person|amount|email|phone|manual|ssn|credential)_\d|[a-z]+_\d+_[\w-]*|_\d+_[a-f0-9]{8}/i;
export type Run = {
  decision: Decision;
  reason: string;
  spans: Span[];
  counts: Partial<Record<Category, number>>;
  approved?: string;
  values: Map<string, string>;
};
export function protect(
  text: string,
  policy: Policy,
  manual: Range[] = [],
): Run {
  checkText(text);
  if (tokenLike.test(text))
    throw new InputError(
      "Remove existing Veil tokens before scanning a new prompt.",
    );
  const candidates = detect(text, manual);
  const action = applyPolicy(candidates, policy);
  const spans = resolveOverlaps(text, candidates);
  const counts: Run["counts"] = {};
  for (const { type } of spans) counts[type] = (counts[type] ?? 0) + 1;
  const values = new Map<string, string>();
  const result = { ...action, spans, counts, values };
  if (action.decision === "block") return result;
  const id = crypto
    .getRandomValues(new Uint32Array(1))[0]
    .toString(16)
    .padStart(8, "0")
    .toUpperCase();
  const tokens = new Map<string, string>();
  const numbers: Run["counts"] = {};
  let cursor = 0,
    approved = "";
  for (const { start, end, type } of spans) {
    const original = text.slice(start, end);
    const key = type + ":" + original;
    if (!tokens.has(key)) {
      numbers[type] = (numbers[type] ?? 0) + 1;
      const token = `[${type}_${numbers[type]}_${id}]`;
      values.set(token, original);
      tokens.set(key, token);
    }
    approved += text.slice(cursor, start) + tokens.get(key);
    cursor = end;
  }
  return { ...result, approved: approved + text.slice(cursor) };
}

const tokenPattern = /\[[A-Z]+_\d+_[A-F0-9]{8}\]/g;
export function validateReply(
  reply: string,
  values: ReadonlyMap<string, string>,
) {
  const seen = new Set<string>();
  const fail = (error: string) => ({
    error,
    tokens: [] as string[],
    missing: 0,
  });
  try {
    checkText(reply);
    const rest = reply.replace(tokenPattern, (token, offset) => {
      if (
        !values.has(token) ||
        reply[offset - 1] === "[" ||
        reply[offset + token.length] === "]"
      )
        throw new InputError("Unknown or altered token.");
      seen.add(token);
      return " ";
    });
    if (tokenLike.test(rest))
      return fail(
        "Malformed or altered token. Paste the exact protected tokens.",
      );
    // A manual phrase may have escaped the automatic detector in the first place.
    const repeatsOriginal = [...values.values()].some((value) =>
      rest.includes(value),
    );
    if (repeatsOriginal || (rest.trim() && detect(rest).length))
      return fail(
        "New sensitive text detected. Remove it before revealing values.",
      );
    return { error: "", tokens: [...seen], missing: values.size - seen.size };
  } catch (e) {
    return fail(
      e instanceof InputError ? e.message : "Reply could not be checked.",
    );
  }
}
export function restore(
  reply: string,
  values: ReadonlyMap<string, string>,
  selected: string[],
) {
  const check = validateReply(reply, values);
  if (check.error || selected.some((key) => !check.tokens.includes(key)))
    throw new InputError("Cannot reveal this selection.");
  return reply.replace(tokenPattern, (token) =>
    selected.includes(token) ? values.get(token)! : token,
  );
}
