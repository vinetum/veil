import type { ProviderRequest } from "../core/provider.ts";
import { checkText } from "../core/detect.ts";

export const model = "qwen2.5:0.5b";
const maxBytes = 64 * 1024;

export async function ollama(
  { prompt }: ProviderRequest,
  send = fetch,
  timeout = 15000,
) {
  const response = await send("http://127.0.0.1:11434/api/chat", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        {
          role: "system",
          content:
            "Respond to the request. Preserve every bracketed placeholder exactly. Never infer the hidden values.",
        },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!response.ok || !response.body) throw new Error("Ollama unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("Response too large");
    }
    chunks.push(value);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (
    data?.done !== true ||
    data.message?.role !== "assistant" ||
    typeof data.message.content !== "string"
  )
    throw new Error("Invalid Ollama response");
  const reply: string = data.message.content;
  checkText(reply);
  return reply;
}
