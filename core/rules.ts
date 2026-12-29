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
// Bound the gap between a field label and its value. Punctuation and
// common linking phrases can occur together, even on a multi-line form.
const fieldGap = String.raw`[\s,:#=_–—-]{0,12}(?:(?:on (?:file|record)|listed|recorded|shown|printed|registered|entered|saved|stored|currently|field|value|reads?|contains?|says?|as|is|was|number|num|no\.?|n[°º]|numéro|número|nummer|id)(?![a-z\d])[\s,:#=_–—-]{0,12}){0,4}`;
const labeled = (label: string, shape: string) =>
  new RegExp(String.raw`\b(?:${label})(?:\b|_)${fieldGap}(${shape})\b`, "gi");

// Each capture identifies just the sensitive field, leaving its label in place.
const rules: Rule[] = [
  [
    "CREDENTIAL",
    "Credential field value",
    /\b(?:password|passphrase|secret|api[ _-]?key|access[ _-]?token)\s+(?:field\s+)?(?:contains|reads|set to|is set to)\s+("[^"]+"|'[^']+'|[^\s,;]+)/gi,
  ],
  [
    "ORG",
    "Organization field",
    /\b(?:[Oo]rgani[sz]ation|[Cc]ompany|[Cc]lient company|[Ee]mployer|[Bb]usiness name)\s*(?:[:=—-]|\bis\b)\s*((?:[\p{Lu}][\p{L}\d&'’-]+[ \t]+){1,4}[\p{Lu}][\p{L}\d&'’-]+)/gu,
  ],
  [
    "PERSON",
    "Name before a personal action",
    /(?:^|[.!?\n]\s+)([\p{Ll}][\p{L}\p{M}'’-]+ [\p{Ll}][\p{L}\p{M}'’-]+) (?:(?:wrote|signed|submitted|called|emailed|requested|joined|replied|resigned|reported|applied)\b)/gu,
    (v) =>
      !/^(?:the|a|an|my|our|your|some|his|her|this|that|their|each|every|no|one|two|we|i|they|you|who|she|he)\b/i.test(
        v,
      ),
  ],

  [
    "SSN",
    "Social security label and grouped digits",
    labeled(
      "ssn|social security",
      String.raw`\d{3}[\s.-]{1,4}\d{2}[\s.-]{1,4}\d{4}`,
    ),
  ],
  [
    "BANK",
    "Labeled account suffix",
    /\b(?:account|acct|a\/c)(?:\s+(?:number|no\.?))?\s+(?:(?:ends?|ending)\s+(?:in|with)|last (?:four|4)(?: digits)?)\s*[:#=-]?\s*(?:[*x•-]+\s*)?(\d{3,8})\b/gi,
  ],
  [
    "BANK",
    "Last digits of a bank account",
    /\blast (?:four|4)(?: digits)? of (?:my |the )?(?:(?:bank|checking|savings) )?(?:account|acct|a\/c)\s*(?:are|is|[:#=-])?\s*(\d{4})\b/gi,
  ],
  [
    "PASSPORT",
    "Identifier followed by passport label",
    /\b([a-z\d][a-z\d-]{4,13})\s*(?:\(\s*|\[\s*|[,—:-]\s*)passport(?:\s+(?:number|no\.?|id))?\b/gi,
    (v) => /\d/.test(v),
  ],
  [
    "IDENTIFIER",
    "Personal identity document label",
    /\b(?:national (?:identity|id)|government id|tax id|driver(?:['’]s)? licen[cs]e|identity card|membership id|voter id|my identifier)(?:[ _-]*(?:number|no\.?|id))?\s*(?:is\b|[:=#-])?\s*([a-z\d][a-z\d-]{3,23})\b/gi,
    (v) => /\d/.test(v),
  ],
  [
    "ORG",
    "Employer context and organization suffix",
    /\b(?:employee of|employed by|works? (?:for|at)|employer(?: is|:))\s+((?:[\p{L}\d&'’-]+[ \t]+){1,5}?(?:ltd|llc|inc|corp|corporation|labs|foundation|university|hospital|gmbh|technologies|plc|trust|llp|industries|holdings))\b/giu,
  ],
  [
    "ADDRESS",
    "Numbered street with an international street label",
    /\b(\d{1,5}\s+(?:rue|via|calle|avenida|rua|avenue|chemin)\s+[\p{L}'’-]+(?:[ \t]+(?:de |du |des |la |del )?[\p{Lu}][\p{L}'’-]+){0,3}(?:,?\s+\d{4,6}\s+[\p{L}'’-]+)?)/gu,
  ],
  [
    "ADDRESS",
    "Street name followed by building number",
    /((?:\p{Lu}[\p{L}’'-]+(?:straße|strasse|weg|platz|gasse|straat|laan))\s+\d{1,5}[a-z]?(?:,?\s+\d{4,6}\s+[\p{L}'’-]+)?)/gu,
  ],

  [
    "CARD",
    "13–19 digits with a valid Luhn checksum",
    /(?<!\d)(\d(?:[ -]?\d){12,18})(?![ -]?\d)/g,
    luhn,
  ],
  [
    "BANK",
    "IBAN structure with country and check digits",
    // A mistyped check digit still warrants protection. Strong shapes
    // also block without a label or when prose separates it from the value.
    /\b([a-z]{2}\d{2}(?:[\s-]?[a-z\d]{4}){2,7}(?:[\s-]?[a-z\d]{1,3})?)\b/gi,
    (value) => {
      const compact = value.replace(/[\s-]/g, "");
      return (
        compact.length >= 15 &&
        compact.length <= 34 &&
        compact.replace(/\D/g, "").length >= 8
      );
    },
  ],
  [
    "BANK",
    "Labeled account number",
    labeled(
      String.raw`bank\s+account|account|acct|a\/c|routing|iban|compte bancaire|cuenta bancaria|bankkonto`,
      String.raw`[a-z]{2}\d{2}(?:[\s-]?[a-z\d]{4}){2,7}(?:[\s-]?[a-z\d]{1,3})?|\d(?:[ \t\u00a0\u202f-]?\d){5,21}`,
    ),
  ],
  [
    "BANK",
    "Account number followed by a bank label",
    /\b(\d(?:[ \t\u00a0\u202f-]?\d){5,21})\s*(?:[([]\s*|[,—:–-]\s*)(?:(?:bank|checking|savings|deposit)\s+)?(?:account|acct|a\/c|iban|routing number)\b/gi,
  ],
  [
    "PASSPORT",
    "Passport label and identifier",
    labeled(
      "passport|passeport|pasaporte|reisepass|passaporto|passaporte",
      String.raw`[a-z\d][a-z\d-]{4,13}`,
    ),
    (v) => /\d/.test(v),
  ],
  [
    "STUDENT",
    "Student or campus identifier",
    /\b(?:student|campus|pupil|university|matriculation|enrollment|enrolment)[ _-]*(?:id|number|no\.?|#)\s*(?:(?:is|from|was)\b|[:=#-])?\s*([a-z\d][a-z\d-]{2,23})\b/gi,
    (v) => /\d/.test(v),
  ],
  [
    "EMPLOYEE",
    "Employee or staff identifier",
    /\b(?:employee|staff|worker|emp|badge|payroll|personnel)[ _-]*(?:id|number|no\.?|#)\s*(?:(?:is|from|was)\b|[:=#-])?\s*([a-z\d][a-z\d-]{2,23})\b/gi,
    (v) => /\d/.test(v),
  ],
  [
    "DOB",
    "Birth date context",
    /\b(?:d\.?o\.?b\.?|birth\s*day|birth\s*date|date de naissance|fecha de nacimiento|geburtsdatum|data de nascimento|date of birth|born(?: on)?)\s*(?:is\b|[:=-])?\s*(\d{1,4}[./-]\d{1,2}[./-]\d{1,4}|(?:\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9}|[a-z]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?),?\s+\d{4})\b/gi,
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
    /\b(\d{1,6}[a-z]?\s+(?:(?!and\b|or\b)[\p{L}\d.'’-]+[ \t]+){1,6}?(?:street|st|road|rd|avenue|ave|blvd|boulevard|ln|lane|drive|dr|court|ct|way|place|pl|terrace|parkway|close|plaza|circle|square|highway|crescent)\b(?:\.?,?\s+(?:apt|suite|unit|flat)\.?\s*#?[\w-]+)?(?:,\s*[\p{L}.'’-]+(?:[ \t]+[\p{L}.'’-]+){0,3},?\s+[a-z]{2}\s+(?:\d{5}(?:-\d{4})?|[a-z]\d[a-z] ?\d[a-z]\d))?)/giu,
  ],
  ["ADDRESS", "Postal box", /\b(P\.?\s*O\.?\s*box\s+\d{1,8})\b/gi],
  [
    "AMOUNT",
    "Currency or monetary units",
    /((?:[$€£¥₹₩]|\b(?:USD|EUR|GBP|CAD|AUD|INR|JPY|CHF)\b)\s*\d+(?:[,.'’]\d+)*(?:[ \u00a0]\d{3})*(?:[.,]\d+)?(?:\s?[km]\b)?|\b\d+(?:[,.]\d+)*(?:[km])?\s*(?:USD|EUR|GBP|CAD|AUD|INR|JPY|CHF|dollars?|pounds?|euros?|rupees?)\b)/gi,
  ],
  [
    "AMOUNT",
    "Salary, wages or income label",
    /\b(?:salary|income|wages|compensation|annual pay|earns?)(?:\s+(?:range|band))?\s*(?:is(?: set at)?|of|equals?|amounts? to|totals?|was|set at|[:=])?\s*(\d+(?:[,.]\d+)*[km]?)\b/gi,
  ],
  [
    "AMOUNT",
    "Written currency amount",
    /\b((?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)[ -](?:and )?){1,7}(?:dollars?|pounds?|euros?|rupees?))\b/gi,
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
    /\b(?:mrn|medical record(?: number| id)?|patient id|health record id)\s*(?:is\b|[:=#-])?\s*([a-z\d][\w-]{2,24})\b/gi,
    (v) => /\d/.test(v),
  ],
  [
    "MEDICAL",
    "Personal diagnosis context and recognized condition",
    /\b(?:diagnos(?:ed with|is)|condition|treated for|suffers from|history of|i have|patient has|allergic to|(?:my|her|his|their) (?:test )?results (?:confirmed|showed)|tested positive for)\s*[:=-]?\s*((?:type [12] )?diabetes(?: mellitus)?|hypertension|asthma|depression|anxiety|hiv|cancer|epilepsy|migraine[s]?|bipolar disorder|multiple sclerosis|leukemia|chronic kidney disease|ana?emia|arthritis|pneumonia|hypothyroidism|penicillin|peanuts?)\b/gi,
  ],
  [
    "ORG",
    "Organization suffix",
    /\b((?:[\p{Lu}][\p{L}\d&'-]*[ \t]+){1,4}(?:Ltd|LLC|Inc|Corp|Corporation|Labs|Foundation|University|Hospital|GmbH|Technologies|PLC|Trust|LLP|Industries|Holdings|Clinic|Solutions|Partners|Enterprises))\b/gu,
  ],
];
export function contextual(text: string) {
  const spans: Span[] = [];
  for (const [type, method, pattern, valid] of rules) {
    for (const match of text.matchAll(pattern)) {
      const value =
        type === "CREDENTIAL" ? match[1].replace(/[.,;!?]+$/, "") : match[1];
      if (valid && !valid(value)) continue;
      if (type === "IP" && method.startsWith("IPv4")) {
        const left = text.slice(Math.max(0, match.index - 100), match.index);
        if (
          /\b(?:version|release|semver|build)\s+v?(?:\d+(?:\.\d+){1,3}\s+(?:and|with|to|vs\.?)\s+v?)?$/i.test(
            left,
          ) &&
          !/\b(?:host|ip|network|server|client|address)\b/i.test(left)
        )
          continue;
      }
      const start = match.index + match[0].lastIndexOf(value);
      const end = start + value.length;
      spans.push({ type, method, start, end });
      // Replacements and ranges often share a single field label.
      if (
        type === "STUDENT" ||
        type === "EMPLOYEE" ||
        type === "BANK" ||
        type === "PASSPORT" ||
        (type === "AMOUNT" && method.startsWith("Salary"))
      ) {
        const next = (
          type === "AMOUNT"
            ? /^\s*(?:to\b|[-–—])\s*(\d+(?:[,.]\d+)*[km]?)\b/i
            : /^\s+(?:to|or|and)\s+([a-z\d][a-z\d-]{2,23})\b/i
        ).exec(text.slice(end));
        if (next && /\d/.test(next[1])) {
          const stop = end + next[0].length;
          spans.push({
            type,
            method: "Continuation of a labeled field",
            start: stop - next[1].length,
            end: stop,
          });
        }
      }
    }
  }
  return spans;
}
