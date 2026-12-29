import type { Span, Category } from "./detect.ts";

// Check the complete digit sequence, never a substring of a longer number.
export function luhn(value: string) {
  const digits = value.replace(/[ -]/g, "");
  if (!/^\d{13,19}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}
function ipv6(value: string) {
  if (!value.includes(":") || value.split("::").length > 2) return false;
  const groups = value.split(":").filter(Boolean);
  return (
    !value.includes(":::") &&
    groups.every((g) => /^[a-f\d]{1,4}$/i.test(g)) &&
    (value.includes("::")
      ? groups.length < 8
      : groups.length === 8 && !value.startsWith(":") && !value.endsWith(":"))
  );
}

type Rule = [Category, string, RegExp, ((value: string) => boolean)?];
// Each capture identifies just the sensitive field, leaving its label in place.
const rules: Rule[] = [
  [
    "CARD",
    "13–19 digits with a valid Luhn checksum",
    /(?<!\d)(\d(?:[ -]?\d){12,18})(?![ -]?\d)/g,
    luhn,
  ],
  [
    "BANK",
    "Labeled account number",
    /\b(?:bank\s+account|account|acct|routing|iban)(?:\s*(?:number|no\.?|id))?\s*(?:is\b|[:=#-])?\s*([A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?|\d(?:[ -]?\d){5,21})\b/gi,
  ],
  [
    "PASSPORT",
    "Passport label and identifier",
    /\bpassport(?:\s*(?:number|no\.?|id))?\s*(?:is\b|[:=#-])?\s*([a-z\d][a-z\d-]{4,13})\b/gi,
    (v) => /\d/.test(v),
  ],
  [
    "STUDENT",
    "Student or campus identifier",
    /\b(?:student|campus|pupil|university)[ _-]*(?:id|number|no\.?|#)\s*(?:is\b|[:=#-])?\s*([a-z\d][a-z\d-]{2,23})\b/gi,
    (v) => /\d/.test(v),
  ],
  [
    "EMPLOYEE",
    "Employee or staff identifier",
    /\b(?:employee|staff|worker|emp|badge)[ _-]*(?:id|number|no\.?|#)\s*(?:is\b|[:=#-])?\s*([a-z\d][a-z\d-]{2,23})\b/gi,
    (v) => /\d/.test(v),
  ],
  [
    "DOB",
    "Birth date context",
    /\b(?:d\.?o\.?b\.?|birth\s*date|date of birth|born(?: on)?)\s*(?:is\b|[:=-])?\s*(\d{1,4}[./-]\d{1,2}[./-]\d{1,4}|(?:\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9}|[a-z]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?),?\s+\d{4})\b/gi,
  ],
  [
    "IP",
    "IPv4 with validated octets",
    /(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?!\d|\.\d)/g,
    (v) => v.split(".").every((n) => Number(n) < 256),
  ],
  ["IP", "IPv6 group structure", /(?<![\w:])([a-f\d:]{2,39})(?![\w:])/gi, ipv6],
  [
    "PHONE",
    "International dialing prefix",
    /(?<!\w)((?:\+|00)[1-9]\d{0,2}(?:[ .()-]*\d){6,14})(?!\d)/g,
    (v) => v.replace(/^00/, "").replace(/\D/g, "").length <= 15,
  ],
  [
    "PHONE",
    "Labeled contact number",
    /\b(?:phone|mobile|tel|call|fax|whatsapp)(?:\s+number)?\s*[:=-]?\s*(\(?\d(?:[ .()-]*\d){7,14})(?!\d)/gi,
  ],
  [
    "ADDRESS",
    "Street number and street suffix",
    /\b(\d{1,6}[a-z]?\s+(?:[\p{L}\d.'’-]+[ \t]+){1,6}(?:street|st|road|rd|avenue|ave|blvd|boulevard|ln|lane|drive|dr|court|ct|way|place|pl|terrace|parkway)\b(?:,?\s+(?:apt|suite|unit|flat)\.?\s*#?[\w-]+)?)/giu,
  ],
  ["ADDRESS", "Postal box", /\b(P\.?\s*O\.?\s*box\s+\d{1,8})\b/gi],
  [
    "AMOUNT",
    "Currency or monetary units",
    /((?:[$€£¥₹₩]|\b(?:USD|EUR|GBP|CAD|AUD|INR|JPY|CHF)\b)\s*\d+(?:[,.]\d+)*(?:[ \u00a0]\d{3})*(?:[.,]\d+)?(?:\s?[km]\b)?|\b\d+(?:[,.]\d+)*(?:[km])?\s*(?:USD|EUR|GBP|CAD|AUD|INR|JPY|CHF|dollars?|pounds?|euros?|rupees?)\b)/gi,
  ],
  [
    "AMOUNT",
    "Salary, wages or income label",
    /\b(?:salary|income|wages|compensation|annual pay|earns?)\s*(?:is|of|[:=])?\s*(\d+(?:[,.]\d+)*[km]?)\b/gi,
  ],
  [
    "AMOUNT",
    "Written currency amount",
    /\b((?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)[ -]){1,7}(?:dollars?|pounds?|euros?|rupees?))\b/gi,
  ],
  [
    "CREDENTIAL",
    "Recognizable key prefix or bearer assignment",
    /\b((?:sk-(?:proj-)?|gh[pousr]_|github_pat_|sk_live_|xox[baprs]-)[\w-]{12,}|AKIA[A-Z0-9]{16}|Bearer\s+[\w.+/=-]{8,})/g,
  ],
  [
    "CREDENTIAL",
    "Labeled secret",
    /\b((?:api[ _-]?token|private[ _-]?key|passphrase|passwd|api[ _-]?secret|secret[ _-]?key|authorization|refresh[ _-]?token)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+))/gi,
  ],
  [
    "MEDICAL",
    "Labeled medical record identifier",
    /\b(?:mrn|medical record(?: number| id)?|patient id|health record id)\s*[:=#-]?\s*([a-z\d][\w-]{2,24})\b/gi,
    (v) => /\d/.test(v),
  ],
  [
    "MEDICAL",
    "Personal diagnosis context and recognized condition",
    /\b(?:diagnos(?:ed with|is)|condition|treated for|suffers from|history of|i have|patient has|allergic to)\s*[:=-]?\s*((?:type [12] )?diabetes(?: mellitus)?|hypertension|asthma|depression|anxiety|hiv|cancer|epilepsy|migraine[s]?|bipolar disorder|multiple sclerosis|leukemia|penicillin|peanuts?)\b/gi,
  ],
  [
    "PERSON",
    "Explicit name context",
    /\b(?:my name is|full name|patient name|employee name|customer name|applicant name|contact name|student name|name:)\s*[:=-]?\s*([\p{L}\p{M}’'-]+[ \t]+(?!(?:is|at|in|on|and|from|with|for|has|was|lives|works|owes)\b)[\p{L}\p{M}’'-]+)/giu,
  ],
  [
    "ORG",
    "Organization suffix",
    /\b((?:[\p{Lu}][\p{L}\d&'-]*[ \t]+){1,4}(?:Ltd|LLC|Inc|Corp|Corporation|Labs|Foundation|University|Hospital|GmbH|Technologies|PLC))\b/gu,
  ],
];
export function contextual(text: string) {
  const spans: Span[] = [];
  for (const [type, method, pattern, valid] of rules) {
    for (const match of text.matchAll(pattern)) {
      const value = match[1];
      if (valid && !valid(value)) continue;
      const start = match.index + match[0].lastIndexOf(value);
      spans.push({ type, method, start, end: start + value.length });
    }
  }
  return spans;
}
