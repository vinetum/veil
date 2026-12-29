import type { Span } from "./detect.ts";

const instruction =
  /^(?:e-?mail|message|phone|dial|call|archive|pay|notify|contact|tell|ask|thank|remind|reach|try|copy|forward|reply|write|send|print|remove|delete|use|visit|check|save|text|fax|tel|mobile|landline|d\.?o\.?b|ssn|mrn|ip)$/i;
const languages =
  /\b(?:ruby|python|swift|rust|java|javascript|typescript|kotlin|go|scala|perl|lua|julia|haskell|ada|elixir|php|sql|css|html|bash|react|node\.js|linux|docker|git|postgresql|redis|c\+\+)\b/gi;
const technical =
  /\b(?:programming|languages?|code|scripts?|function|class|variable|method|compiler|package|runtime|library|syntax|framework|software|server|program|developer|tutorial|database|repository|version|upgrade|install|debug|compile|implement|write|learn|parse|build|convert|port|deploy|run|loop|array|module|import|query|example|compare|benchmark|versus|vs)\b/i;
const months =
  /^(?:january|february|march|april|may|june|july|august|september|october|november|december)$/i;
const nonHuman =
  /\b(?:product|mascot|project|file|object|method|code ?name|application|app|release|class|function|variable|package|branch|library|game|framework|module|service|feature|repository|software|bot)(?:['’]s)?\s+(?:(?:is|was|named|called|name|code|known|as)\s+){1,4}$/i;
const roleWords =
  /^(?:the|a|an|to|from|it|us|our|me|my|you|your|her|his|them|their|and|or|at|in|on|as|by|of|for|please|with|re|is|are|has|can|will|about|via|today|tomorrow|yesterday|next|after|before|support|team|file|this|that|report|help|service|customer|office|account|email|address|phone|number|staff|employee|student|department|desk|billing|sales|manager|technical|human|resources|code|review|contact|details|info|copy|notes|updates?|list|work|home|city|state|test|sample|demo|unit|bank|group|company|hospital|university|inc|llc|ltd|labs|street|road|avenue|place|drive|court)$/i;
const particles =
  /^(?:de|da|do|dos|del|della|di|van|von|der|den|la|le|al|bin|bint|ben|ibn|el|y|du)$/i;
const personCue =
  /(?:^|[^\p{L}])(?:(?:my |full |patient |employee |customer |applicant |contact |student |legal |first and last )name(?:\s+is|\s*[:=-])?|name(?:\s+is|\s*[:=-])|(?:patient|contact|applicant|client|customer|reviewer|recipient|attendees?|participants?|speakers?|author|beneficiary)(?:\s+(?:is|include|are)|\s*[:=—-])|(?:forward|send|write|reply|deliver|address|assign|return|mail)(?:\s+(?:this|it|the (?:file|letter|message|document|report|package)))?\s+to|(?:call|reach|notify|contact|pay|e-?mail|message|ask|tell|thank|remind|cc|dear|hello|hi)|je m['’]appelle|me llamo|ich heiße|mi nombre es|meu nome é|mi chiamo|nom complet\s*[:=]|ich bin|меня зовут|اسمي)(?:\s+|(?<=[:=]))(?=\p{L})/giu;
const word = /(\p{L}[\p{M}\p{L}'’\u2010\u2011-]*\.?)(?![\p{L}\p{M}])/uy;

// Require a person cue and a plausible pair of words. Keep particles and
// initials inside the name, and avoid expanding into the next sentence.
export function contextualNames(text: string, signals: Span[]) {
  const names: Span[] = [];
  for (const cue of text.matchAll(personCue)) {
    const start = cue.index + cue[0].length;
    if (nonHuman.test(text.slice(Math.max(0, start - 70), start))) continue;
    let at = start,
      count = 0,
      end = start;
    const strong =
      /\b(?:name|patient|applicant|recipient|reviewer|customer|client|contact|attendees?|participants?|speakers?|author|beneficiary)\b/i.test(
        cue[0],
      ) ||
      /appelle|llamo|heiße|nome|nombre|chiamo|complet|зовут|اسمي/i.test(cue[0]);
    for (let n = 0; n < 6; n++) {
      word.lastIndex = at;
      const token = word.exec(text);
      if (!token) break;
      const raw = token[1],
        part = raw.replace(/\.$/, "");
      const initial = part.length === 1 && raw.endsWith(".");
      if (
        roleWords.test(part) ||
        instruction.test(part) ||
        (!initial && part.length < 2)
      )
        break;
      const particle = particles.test(part) && count > 0;
      if (!particle) {
        if (
          count >= 2 &&
          !initial &&
          !/^\p{Lu}/u.test(part) &&
          !particles.test(text.slice(end, at).trim())
        )
          break;
        if (
          count >= 2 &&
          !strong &&
          !signals.some(
            (s) => s.type === "PERSON" && s.start <= at && s.end > at,
          )
        )
          break;
        count++;
        end = at + (initial ? raw : part).length;
      }
      if (raw.endsWith(".") && !initial) break;
      at += raw.length;
      if (!/[ \t]/.test(text[at] ?? "")) break;
      while (/[ \t]/.test(text[at] ?? "")) at++;
    }
    if (count < 2 || /[@\d_]/.test(text[end] ?? "")) continue;
    const value = text.slice(start, end);
    const corroborated = signals.some(
      (s) => s.type === "PERSON" && s.start < end && s.end > start,
    );
    if (!strong && !corroborated && !/^\p{Lu}\S*\s+.*\p{Lu}/u.test(value))
      continue;
    if (
      signals.some(
        (s) =>
          ["EMAIL", "ADDRESS", "ORG"].includes(s.type) &&
          s.start < end &&
          s.end > start,
      )
    )
      continue;
    names.push({
      type: "PERSON",
      start,
      end,
      method: "Person context and name structure",
    });
  }
  return names;
}

function ordinary(text: string, span: Span) {
  const value = text.slice(span.start, span.end);
  const left = text.slice(Math.max(0, span.start - 90), span.start);
  const right = text.slice(span.end, span.end + 90);
  if (
    /^(?:password|username|token|email|address|name|phone|text|input) field$/i.test(
      value,
    )
  )
    return true;
  if (
    nonHuman.test(left) ||
    /^\s+is (?:the )?(?:name|title) of (?:the |our |a |new )*(?:release|product|app|project|game|package)\b/i.test(
      right,
    )
  )
    return true;
  if (
    months.test(value) &&
    (/\b(?:in|until|through|during|last|next|from|to|by|before|after|for|every|since|on)\s+$/i.test(
      left,
    ) ||
      /^\s+\d{1,4}\b/.test(right))
  )
    return true;
  if (
    instruction.test(value) &&
    (/^\s*[:=+#(.\d]/.test(right) ||
      !left.trim() ||
      /\s+(?:at|to|on|from)\s*$/i.test(left))
  )
    return true;
  if (
    /^(?:visa|mastercard|amex|discover)$/i.test(value) &&
    /^\s+(?:card\b|\d{4})/i.test(right)
  )
    return true;
  if (
    /^(?:mock|test|sample|demo|the|my|our) bank$/i.test(value) &&
    /^\s+account\b/i.test(right)
  )
    return true;
  if (
    /^(?:grant|bill|mark|will|hope|rose|may|march|summer|cash|chase)$/i.test(
      value,
    ) &&
    /\b(?:the|a|an|this|that|our|my|your)\s+$/i.test(left)
  )
    return true;
  if (
    /^(?:street|road|email|salary|account|passport|phone|address|password|token|number|sample|example|customer|employee|student|version|https?|api|json|xml|html|http|url|tcp|udp|dns|sdk|cli|sql|cpu|ram)$/i.test(
      value,
    )
  )
    return true;
  const techNames = [...value.matchAll(languages)];
  if (
    techNames.length &&
    value
      .replace(languages, "")
      .replace(/\b(?:and|or|vs|versus|in|on|with|to|for)\b/gi, "")
      .trim() === ""
  ) {
    if (
      /\b(?:contact|call|notify|my name is|dear|hi|person|customer|patient|employee|ask|email)\s*[:=]?\s*$/i.test(
        left,
      )
    )
      return false;
    const sentence =
      left.split(/[!?\n;]/).at(-1) +
      " " +
      value +
      " " +
      right.split(/[!?\n;]/)[0];
    if (
      technical.test(sentence) ||
      [...sentence.matchAll(languages)].length > 1
    )
      return true;
  }
  return false;
}
const structured = new Set([
  "BANK",
  "PASSPORT",
  "SSN",
  "CARD",
  "EMPLOYEE",
  "STUDENT",
  "IP",
  "EMAIL",
  "DOB",
  "MEDICAL",
  "AMOUNT",
  "PHONE",
  "IDENTIFIER",
]);
const intersects = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

// A soft span may include a field label, wrapper, or port. Clip only
// recognizable surrounding syntax. Never drop an independent adjacent value.
export function reconcile(text: string, rules: Span[], soft: Span[]) {
  const result = [...rules];
  for (const original of soft) {
    const span = { ...original };
    const { type } = span;
    const raw = text.slice(span.start, span.end);
    const left = text.slice(Math.max(0, span.start - 65), span.start);
    const precise = rules.find(
      (r) => structured.has(r.type) && intersects(span, r),
    );
    if (
      type === "IDENTIFIER" ||
      type === "EMAIL" ||
      type === "PHONE" ||
      type === "CREDENTIAL"
    ) {
      if (precise && span.start <= precise.start && span.end >= precise.end) {
        const before = text.slice(span.start, precise.start);
        const after = text.slice(precise.end, span.end);
        if (
          /^(?:(?:bank\s+account|account|acct|a\/c|employee|student|address|number|contains|example|from|at|to|use|ip|id)\b\s*)*[\s<({["'=:#+]*$/i.test(
            before,
          ) &&
          /^(?:[\s)\]>,.!;:'"]*|[\])]?[:]\d{1,5})$/.test(after)
        ) {
          if (type === "CREDENTIAL") {
            if (precise.type === "EMAIL" && !before && !after) continue;
          } else if (type === precise.type || type === "IDENTIFIER") {
            span.start = precise.start;
            span.end = precise.end;
            if (type === "IDENTIFIER" && precise.type !== "IDENTIFIER")
              continue;
          }
        }
      }
      if (
        type === "IDENTIFIER" &&
        /^(?:bug|issue|build|ticket|order|inv|ref|pr)[-#_]\d+$/i.test(raw) &&
        !precise
      )
        continue;
      if (
        type === "IDENTIFIER" &&
        /^\d+(?:\.\d+){1,4}$/.test(raw) &&
        !precise &&
        /\b(?:version|build|release|ip|ipv4|address|semver)\b/i.test(
          left + " " + text.slice(span.end, span.end + 40),
        )
      )
        continue;
      if (
        type === "PHONE" &&
        !precise &&
        /\b(?:checksum|version|build|reference|order|invoice|tracking|ticket)(?:\s+(?:number|no|ends|in|is|id)){0,4}\s*[:=#-]?\s*$/i.test(
          left,
        )
      )
        continue;
    }
    if (
      type === "DOB" &&
      /\b(?:release|build|deploy(?:ment)?|meeting|event|appointment|ship(?:ping)?|due|expiry|expiration|launch|deadline|delivery|invoice|publish(?:ed)?|scheduled)(?:\s+(?:date|is|on|for|at|was|set|scheduled|the|to|moved)){0,5}\s*[:=-]?\s*(?:\d{1,4}[-./]){0,2}$/i.test(
        left,
      )
    )
      continue;
    if (type === "PERSON" || type === "LOCATION" || type === "ORG") {
      const label =
        /^(?:(?:home|office|birth) )?(?:city|town|location|country|state|company|employer|name)\s*[:=]\s*/i.exec(
          raw,
        );
      if (label && label[0].length < raw.length) span.start += label[0].length;
      const verb = /^(\p{L}+)\s+(?=\p{L}+\s+\p{L})/u.exec(raw);
      if (type === "PERSON" && verb && instruction.test(verb[1]))
        span.start += verb[0].length;
      if (ordinary(text, span)) continue;
    }
    result.push(span);
  }
  result.push(...contextualNames(text, result));
  // Some scripts produce separate adjacent name spans. An explicit
  // conjunction, punctuation or a line break still separates the people.
  const people = result
    .filter((s) => s.type === "PERSON" && s.method === "Local PII model")
    .sort((a, b) => a.start - b.start);
  for (let i = 1; i < people.length; i++) {
    const prev = people[i - 1],
      next = people[i];
    if (prev.end >= next.start) continue;
    const join = text.slice(prev.end, next.start);
    if (
      /^[ \t]+$/.test(join) ||
      (/^[ \t]+\p{L}+[ \t]+$/u.test(join) && particles.test(join.trim()))
    ) {
      result.push({
        type: "PERSON",
        method: "Adjacent name parts",
        start: prev.start,
        end: next.end,
      });
    }
  }
  // An explicit name or a model organization outranks a place guessed
  // inside it. A larger place range must still be masked.
  const named = result.filter(
    (s) =>
      (s.type === "PERSON" || s.type === "ORG") &&
      s.method !== "English name heuristic" &&
      s.method !== "Organization heuristic",
  );
  return result.filter(
    (s) =>
      s.type !== "LOCATION" ||
      !named.some((n) => n.start <= s.start && n.end >= s.end),
  );
}
