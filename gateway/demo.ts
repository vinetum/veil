import assert from "node:assert/strict";
for (const [prompt, status] of [
  ["Send the receipt to sample@example.org.", 200],
  ["api_key=DEMO_VALUE_ONLY", 422],
] as const) {
  const response = await fetch("http://127.0.0.1:8787/v1/chat", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, policy: "balanced" }),
  });
  const data = await response.json();
  assert.equal(response.status, status);
  assert.equal(data.decision, status === 200 ? "mask" : "block");
  if (status === 200) assert.match(data.reply, /\[EMAIL_1_[A-F0-9]{8}\]/);
  else assert.equal(data.reply, undefined);
  console.log(
    response.status,
    data.decision,
    data.counts,
    data.provider ?? "No request created",
  );
}
