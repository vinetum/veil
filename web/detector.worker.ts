import { loadDetector } from "../core/model";
import weights from "../model/model_q4.onnx?url";
import tokenizer from "../model/tokenizer.web.json?url";

const assets = { "model_q4.onnx": weights, "tokenizer.web.json": tokenizer };
const fail = () => self.postMessage({ kind: "failed" });

async function start() {
  const detector = await loadDetector(
    async (name) => {
      // Only fixed build assets can be requested, before accepting any user text.
      const response = await fetch(new URL(assets[name], self.location.href), {
        mode: "same-origin",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw Error("Missing model file");
      return response;
    },
    (p) =>
      self.postMessage({
        kind: "progress",
        file: p.file,
        loaded: p.loaded,
        total: p.total,
      }),
  );
  let queue = Promise.resolve();
  self.onmessage = ({ data: { id, text } }) => {
    queue = queue
      .then(async () => {
        const before = performance.now();
        const spans = await detector.infer(text);
        self.postMessage({
          kind: "result",
          id,
          spans,
          ms: performance.now() - before,
        });
      })
      .catch(fail);
  };
  self.postMessage({ kind: "ready" });
}
start().catch(fail);
