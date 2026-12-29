import { readFile } from "node:fs/promises";
import { loadDetector } from "../core/model.ts";
export function loadLocalModel(sensitivity = 0) {
  return loadDetector(
    async (name) =>
      new Response(
        new Uint8Array(
          await readFile(new URL("../model/" + name, import.meta.url)),
        ),
      ),
    undefined,
    sensitivity,
  );
}
let loading: ReturnType<typeof loadLocalModel> | undefined;
export async function inferLocal(text: string) {
  loading ??= loadLocalModel();
  return (await loading).infer(text);
}
