import { createRedactor, type Progress } from "@newmean-ai/pii";
import type { Category, Span } from "./detect.ts";

export type Infer = (text: string) => Promise<Span[]>;
export type Asset = "model_q4.onnx" | "tokenizer.web.json";

// Supply a closed two-file reader. The SDK never receives a network fetch implementation.
export async function loadDetector(
  read: (name: Asset) => Promise<Response>,
  onProgress?: (event: Progress) => void,
  sensitivity = 0,
) {
  const prefix = "https://veil.invalid/";
  const redactor = await createRedactor({
    size: "small",
    variant: "q4",
    engine: "builtin",
    modelUrl: prefix,
    cache: false,
    verify: true,
    strictShortNames: true,
    sensitivity,
    regex: false,
    onProgress,
    fetch: async (url) => {
      if (String(url) === prefix + "onnx/model_q4.onnx")
        return read("model_q4.onnx");
      if (String(url) === prefix + "tokenizer.web.json")
        return read("tokenizer.web.json");
      throw Error("Unexpected model resource");
    },
  });
  if (!redactor.info.verified) {
    await redactor.dispose();
    throw Error("Model verification failed");
  }
  const infer: Infer = async (text) => {
    const findings: Span[] = [];
    for (const { start, end, label } of await redactor.detect(text)) {
      const value = text
        .slice(start, end)
        .replace(/[.,;:!?]+$/u, "")
        .trimEnd();
      const type = mapLabel(label, value);
      if (type && value)
        findings.push({
          start,
          end: start + value.length,
          type,
          method: "Local PII model",
        });
    }
    return findings;
  };
  return { infer, info: redactor.info, dispose: () => redactor.dispose() };
}

function mapLabel(label: string, value: string): Category | undefined {
  switch (label) {
    case "PERSON":
    case "PERSON_L2":
      return "PERSON";
    case "EMAIL":
      return "EMAIL";
    case "ORG":
      return "ORG";
    case "DATE_OF_BIRTH":
      return "DOB";
    case "ADDRESS":
      return "ADDRESS";
    case "SECRET":
      // Repeated padding can look like a long secret. A labeled assignment is
      // still independently blocked by the rules, regardless of its entropy.
      return /^(.)\1{7,}$/u.test(value) ? undefined : "CREDENTIAL";
    case "PHONE":
      return value.replace(/\D/g, "").length >= 7 ? "PHONE" : undefined;
    // The model's ID and FINANCIAL labels are broad. Do not infer card or account
    // status from them, or turn ordinary invoice references into personal IDs.
    case "ID_NUMBER":
    case "FINANCIAL":
      if (/^(?:INV|TICKET|ORDER|REF)[-#]?\d+$/i.test(value)) return;
      if (/^\d[\d -]{11,}\d$/.test(value)) return;
      return /\d/.test(value) ? "IDENTIFIER" : undefined;
    default:
      return;
  }
}
