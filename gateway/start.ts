import { createGateway } from "./server.ts";
import { ollama } from "./ollama.ts";
const local = process.argv.includes("--ollama");
const server = createGateway(
  local ? { label: "ollama", send: ollama } : undefined,
);
await server.listen({ host: "127.0.0.1", port: 8787 });
console.log(
  "Veil listening on http://127.0.0.1:8787 with " +
    (local ? "Ollama" : "simulator"),
);
