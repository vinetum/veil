import Fastify from "fastify";
import { inferLocal } from "./model.ts";
import {
  protect,
  validateReply,
  replyContext,
  presets,
  defaults,
  type Preset,
} from "../core/protect.ts";
import {
  simulate,
  buildRequest,
  type ProviderRequest,
} from "../core/provider.ts";
import { InputError, checkText } from "../core/detect.ts";

export type Provider = {
  label: "simulator" | "ollama";
  send: (request: ProviderRequest) => string | Promise<string>;
};
export function createGateway(
  provider: Provider = { label: "simulator", send: simulate },
) {
  const server = Fastify({
    logger: false,
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    bodyLimit: 32768,
    connectionTimeout: 20000,
    requestTimeout: 10000,
    keepAliveTimeout: 5000,
    ajv: {
      customOptions: {
        coerceTypes: false,
        removeAdditional: false,
        useDefaults: false,
      },
    },
  });
  let windowStart = Date.now(),
    requests = 0;
  server.addHook("onRequest", async (req, res) => {
    res.header("Cache-Control", "no-store");
    if (
      req.headers.origin !== undefined ||
      req.headers["sec-fetch-site"] !== undefined ||
      !/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(req.headers.host ?? "")
    )
      return res.code(403).send({ error: "Trusted loopback clients only." });
    if (Date.now() - windowStart >= 60000) {
      windowStart = Date.now();
      requests = 0;
    }
    if (++requests > 60)
      return res.code(429).send({ error: "Local rate limit reached." });
    if (
      req.method === "POST" &&
      !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
        req.headers["content-type"] ?? "",
      )
    )
      return res.code(415).send({ error: "Use application/json." });
  });
  server.setErrorHandler((error, _req, res) => {
    const code = (error as { statusCode?: number }).statusCode;
    res
      .code(code && code >= 400 && code < 500 ? code : 500)
      .send({ error: "Request rejected." });
  });
  server.setNotFoundHandler((_req, res) =>
    res.code(404).send({ error: "Route unavailable." }),
  );
  server.get("/health", async () => ({ ok: true, provider: provider.label }));
  const schema = {
    body: {
      type: "object",
      additionalProperties: false,
      required: ["prompt", "policy"],
      properties: {
        prompt: { type: "string" },
        policy: { type: "string", enum: ["balanced", "strict"] },
        preset: { type: "string", enum: Object.keys(presets) },
      },
    },
  };
  for (const route of ["protect", "chat"]) {
    server.post<{
      Body: { prompt: string; policy: "balanced" | "strict"; preset?: Preset };
    }>("/v1/" + route, { schema }, async (req, res) => {
      let run;
      try {
        const { prompt, policy, preset = "general" } = req.body;
        checkText(prompt);
        run = protect(prompt, policy, [], await inferLocal(prompt), {
          ...defaults,
          preset,
        });
      } catch (e) {
        return res.code(400).send({
          error: e instanceof InputError ? e.message : "Unable to check input.",
        });
      }
      const { decision, reason, counts, approved, values } = run;
      const meta = {
        decision,
        reason,
        counts,
        matches: run.spans.length,
        replacements: values.size,
      };
      if (approved === undefined) return res.code(422).send(meta);
      if (route === "protect") return { ...meta, approved };
      try {
        const reply = await provider.send(buildRequest(approved));
        checkText(reply);
        const context = replyContext(reply);
        const result = validateReply(
          reply,
          values,
          context.trim() ? await inferLocal(context) : [],
        );
        if (result.error)
          return res
            .code(502)
            .send({ error: "Provider reply failed validation." });
        return {
          ...meta,
          provider: provider.label,
          reply,
          missingTokens: result.missing,
        };
      } catch {
        return res.code(502).send({
          error:
            provider.label === "ollama"
              ? "Check local Ollama and qwen2.5:0.5b. No valid reply received."
              : "Simulator unavailable.",
        });
      }
    });
  }
  return server;
}
