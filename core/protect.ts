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
export const presets = {
  general: {
    name: "General",
    block: [],
    help: "Mask personal details. Block credentials, SSNs, cards, bank accounts and passports.",
  },
  financial: {
    name: "Financial",
    block: ["AMOUNT"],
    help: "Also block amounts and salaries.",
  },
  healthcare: {
    name: "Healthcare",
    block: ["MEDICAL", "DOB"],
    help: "Also block medical findings and birth dates.",
  },
  developer: {
    name: "Developer",
    block: ["IP", "EMPLOYEE"],
    help: "Also block IP addresses and employee IDs.",
  },
} satisfies Record<string, { name: string; block: Category[]; help: string }>;
export type Preset = keyof typeof presets;
export type Preferences = {
  preset: Preset;
  disabled: Category[];
  ignored: string[];
};
export const defaults: Preferences = {
  preset: "general",
  disabled: [],
  ignored: [],
};
const balanced = {
  CARD: "block",
  BANK: "block",
  PASSPORT: "block",
  IP: "mask",
  MEDICAL: "mask",
  EMPLOYEE: "mask",
  STUDENT: "mask",
  DOB: "mask",
  ORG: "mask",
  LOCATION: "mask",
  ADDRESS: "mask",
  IDENTIFIER: "mask",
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
  CARD: "Card",
  BANK: "Bank account",
  PASSPORT: "Passport",
  IP: "IP address",
  MEDICAL: "Medical",
  EMPLOYEE: "Employee ID",
  STUDENT: "Student ID",
  DOB: "Birth date",
  ORG: "Organization",
  LOCATION: "Location",
  ADDRESS: "Address",
  IDENTIFIER: "Other ID",
  PERSON: "Person",
  AMOUNT: "Amount",
  EMAIL: "Email",
  PHONE: "Phone",
  MANUAL: "Manual",
  CREDENTIAL: "Credential",
  SSN: "SSN",
};
export function blocks(type: Category, policy: Policy, preset: Preset) {
  const extra: readonly Category[] = presets[preset].block;
  return policies[policy][type] === "block" || extra.includes(type);
}
export const findingKey = (span: Span) =>
  span.type + ":" + span.start + ":" + span.end;
export function applyPolicy(
  spans: Span[],
  policy: Policy,
  preset: Preset = "general",
): { decision: Decision; reason: string } {
  if (policy !== "balanced" && policy !== "strict")
    throw new InputError("Choose Balanced or Strict.");
  const blocked = categories.filter(
    (type) =>
      blocks(type, policy, preset) && spans.some((s) => s.type === type),
  );
  if (blocked.length)
    return {
      decision: "block",
      reason: `The ${presets[preset].name} / ${policy} policy blocks these findings — ${blocked.map((c) => labels[c]).join(", ")}.`,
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
const categoryPattern = `(?:${categories.join("|")})`;
const tokenLike = new RegExp(
  String.raw`\[\s*${categoryPattern}(?:\b|_)|\[\s*[a-z]+[ _:-]+\d|${categoryPattern}_\d|[a-z]+_\d+_[a-f0-9]{8}\b|_\d+_[a-f0-9]{8}`,
  "i",
);
export type Finding = Span & {
  reasons: string[];
  action: "mask" | "block" | "visible";
  locked: boolean;
};
export type Run = {
  findings: Finding[];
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
  learned: Span[] = [],
  preferences: Preferences = defaults,
): Run {
  checkText(text);
  const candidates = detect(text, manual, learned);
  // Evaluate every rule before merging or honoring an exception.
  const { preset, disabled, ignored } = preferences;
  const initial = applyPolicy(candidates, policy, preset);
  // A high-risk finding takes precedence over placeholder syntax in a field label.
  if (initial.decision !== "block" && tokenLike.test(text))
    throw new InputError(
      "Remove existing Veil tokens before scanning a new prompt.",
    );
  const findings = resolveOverlaps(text, candidates).map((span): Finding => {
    const group = candidates.filter(
      (c) => c.start < span.end && c.end > span.start,
    );
    const blocked = group.some((c) => blocks(c.type, policy, preset));
    const locked = blocked || group.some((c) => c.type === "MANUAL");
    // Keep the full union when any overlapping signal still needs protection.
    const active = group.filter(
      (c) => !disabled.includes(c.type) || blocks(c.type, policy, preset),
    );
    const type =
      categories.find((t) => active.some((c) => c.type === t)) ?? span.type;
    const visible =
      !locked &&
      (!active.length || ignored.includes(findingKey({ ...span, type })));
    const reasons = [...new Set(group.map((s) => s.method ?? "Pattern match"))];
    return {
      ...span,
      type,
      reasons,
      locked,
      action: blocked ? "block" : visible ? "visible" : "mask",
    };
  });
  const spans = findings.filter((f) => f.action !== "visible");
  const action =
    initial.decision === "block" || spans.length
      ? initial
      : findings.length
        ? {
            decision: "allow" as const,
            reason: "All findings excluded. Original text will be visible.",
          }
        : initial;
  const counts: Run["counts"] = {};
  for (const { type } of spans) counts[type] = (counts[type] ?? 0) + 1;
  const values = new Map<string, string>();
  const result = { ...action, spans, counts, values, findings };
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
export function replyContext(text: string) {
  return text.replace(tokenPattern, " ");
}
export function validateReply(
  reply: string,
  values: ReadonlyMap<string, string>,
  learned: Span[] = [],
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
    if (tokenLike.test(rest) || /[a-z]+_\d+_[\w-]*/i.test(rest))
      return fail(
        "Malformed or altered token. Paste the exact protected tokens.",
      );
    // A manual phrase may have escaped the automatic detector in the first place.
    const repeatsOriginal = [...values.values()].some((value) =>
      rest.includes(value),
    );
    if (repeatsOriginal || (rest.trim() && detect(rest, [], learned).length))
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
  learned: Span[] = [],
) {
  const check = validateReply(reply, values, learned);
  if (check.error || selected.some((key) => !check.tokens.includes(key)))
    throw new InputError("Cannot reveal this selection.");
  return reply.replace(tokenPattern, (token) =>
    selected.includes(token) ? values.get(token)! : token,
  );
}
