import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createGateway } from "../gateway/server.ts";
import { ollama } from "../gateway/ollama.ts";
import { simulate } from "../core/provider.ts";

const send = vi.fn(simulate);
const server = createGateway({ label: "simulator", send });
let origin: string;
beforeAll(async () => {
  origin = await server.listen({ host: "127.0.0.1", port: 0 });
});
afterAll(async () => {
  await server.close();
});
function post(
  body: unknown,
  path = "chat",
  headers: Record<string, string> = {},
) {
  return fetch(origin + "/v1/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}
const masked = {
  prompt: "Contact Erica Miller at team@example.org for $45.",
  policy: "balanced",
};
it("serves health and protected text over HTTP without the map", async () => {
  const health = await fetch(origin + "/health");
  expect(health.headers.get("cache-control")).toBe("no-store");
  expect(await health.json()).toEqual({ ok: true, provider: "simulator" });
  const res = await post(masked, "protect");
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(data.approved).toContain("[EMAIL_");
  expect(data.matches).toBe(3);
  expect(JSON.stringify(data)).not.toMatch(/Erica|team@|\$45|values/);
  expect(send).not.toHaveBeenCalled();
});
it("never dispatches blocks, invalid bodies, origins or foreign hosts", async () => {
  send.mockClear();
  for (const body of [
    { ...masked, policy: "strict" },
    { ...masked, prompt: "password=EXAMPLE_ONLY" },
    { ...masked, prompt: "000-45-9831" },
  ]) {
    const res = await post(body);
    expect(res.status).toBe(422);
    expect(await res.text()).not.toMatch(
      /EXAMPLE_ONLY|9831|Erica|approved|reply/,
    );
  }
  for (const body of [
    { ...masked, extra: true },
    { ...masked, prompt: 10 },
    { prompt: "hi" },
    { ...masked, policy: "other" },
    { ...masked, prompt: "😀".repeat(2001) },
  ]) {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("Erica");
  }
  const browser = await post(masked, "chat", { Origin: "https://example.org" });
  expect(browser.status).toBe(403);
  expect(browser.headers.get("access-control-allow-origin")).toBeNull();
  expect(
    (await post(masked, "chat", { "Content-Type": "text/plain" })).status,
  ).toBe(415);
  expect((await post({ ...masked, prompt: "x".repeat(33000) })).status).toBe(
    413,
  );
  const foreign = await server.inject({
    url: "/v1/chat",
    method: "POST",
    headers: { host: "example.com" },
    payload: masked,
  });
  expect(foreign.statusCode).toBe(403);
  expect(send).not.toHaveBeenCalled();
});
it("dispatches only approved text and returns only masked results", async () => {
  send.mockClear();
  const response = await post(masked);
  const data = await response.json();
  expect(response.status).toBe(200);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]).toEqual([
    { prompt: expect.stringMatching(/\[PERSON_1_.*\[EMAIL_1_.*\[AMOUNT_1_/) },
  ]);
  expect(data.reply).toContain("[EMAIL_");
  expect(data.provider).toBe("simulator");
  expect(JSON.stringify([data, send.mock.calls])).not.toMatch(
    /Erica|team@|\$45|values|approved/,
  );
});
it("suppresses untrusted provider errors and invalid responses", async () => {
  for (const value of [
    "reply@example.net",
    "[PERSON_1_AAAAAAAA]",
    "x".repeat(4001),
  ]) {
    send.mockReturnValueOnce(value);
    const res = await post(masked);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain(value);
  }
  send.mockImplementationOnce(() => {
    throw Error("EXAMPLE_ONLY");
  });
  const res = await post(masked);
  expect(res.status).toBe(502);
  expect(await res.text()).not.toContain("EXAMPLE_ONLY");
});
it("limits local requests", async () => {
  const limited = createGateway();
  try {
    for (let i = 0; i < 60; i++)
      expect((await limited.inject("/health")).statusCode).toBe(200);
    expect((await limited.inject("/health")).statusCode).toBe(429);
  } finally {
    await limited.close();
  }
});
it("uses a fixed loopback envelope with no redirects", async () => {
  const prompt = "Hi [PERSON_1_ABCD1234]";
  const transport = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      done: true,
      message: { role: "assistant", content: prompt },
    }),
  );
  expect(await ollama({ prompt }, transport)).toBe(prompt);
  const [url, options] = transport.mock.calls[0];
  expect(url).toBe("http://127.0.0.1:11434/api/chat");
  expect(options?.redirect).toBe("error");
  expect(JSON.parse(String(options?.body))).toEqual({
    model: "qwen2.5:0.5b",
    stream: false,
    messages: [
      { role: "system", content: expect.stringContaining("Preserve") },
      { role: "user", content: prompt },
    ],
  });
});
it("rejects timed out, oversized and malformed Ollama responses", async () => {
  const wait: typeof fetch = (_url, options) =>
    new Promise((_, reject) => {
      options!.signal!.addEventListener("abort", () =>
        reject(options!.signal!.reason),
      );
    });
  await expect(ollama({ prompt: "hello" }, wait, 5)).rejects.toHaveProperty(
    "name",
    "TimeoutError",
  );
  for (const response of [
    Response.json({ done: false }),
    Response.json({ done: true, message: { role: "user", content: "hi" } }),
    new Response("x".repeat(65537)),
    new Response("bad json"),
    new Response(null, { status: 503 }),
  ]) {
    await expect(
      ollama({ prompt: "hello" }, async () => response),
    ).rejects.toThrow();
  }
});
it("keeps model findings and preset blocks out of provider payloads", async () => {
  send.mockClear();
  for (const [preset, prompt] of [
    ["healthcare", "DOB: 2000-02-03"],
    ["developer", "staff id: B-900"],
    ["financial", "Pay £12."],
  ]) {
    expect((await post({ policy: "balanced", preset, prompt })).status).toBe(
      422,
    );
  }
  expect((await post({ ...masked, preset: "custom" })).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
  const response = await post({
    policy: "balanced",
    prompt: "Translate: 저는 김민지입니다.",
  });
  expect(response.status).toBe(200);
  expect(send.mock.calls[0][0].prompt).toContain("[PERSON_");
  expect(
    JSON.stringify([send.mock.calls, await response.json()]),
  ).not.toContain("김민지");
  send.mockReturnValueOnce("Translate: 저는 김민지입니다.");
  expect((await post(masked)).status).toBe(502);
});

it("stops nonstandard social security, account and passport forms before dispatch", async () => {
  send.mockClear();
  for (const prompt of [
    "SSN # 000.88.0134",
    "Pay into A/C 00000088221.",
    "Savings account ending in 0901",
    "Passport, no. AB000058",
    "Use N0000891 [passport ID].",
  ]) {
    const res = await post({ prompt, policy: "balanced" });
    expect(res.status).toBe(422);
    expect((await res.json()).decision).toBe("block");
  }
  expect(send).not.toHaveBeenCalled();
});
