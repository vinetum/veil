export function buildRequest(approved: string) {
  return { prompt: approved };
}
export type ProviderRequest = ReturnType<typeof buildRequest>;

export function simulate({ prompt }: ProviderRequest) {
  const first = (type: string) =>
    prompt.match(new RegExp("\\[" + type + "_\\d+_[A-F0-9]{8}\\]"))?.[0];
  const name = first("PERSON"),
    amount = first("AMOUNT"),
    email = first("EMAIL");
  const invoice = prompt.match(/\bINV-\d+\b/i)?.[0];
  if (name && amount && invoice && /remind/i.test(prompt)) {
    return `${email ? "To: " + email + "\n\n" : ""}Hi ${name},\n\nJust a friendly reminder that ${amount} is due on invoice ${invoice}. If you’ve already paid, please disregard this message.\n\nThank you!`;
  }
  const echo = "Simulated response — I received this prompt:\n\n" + prompt;
  return echo.length <= 4000
    ? echo
    : "Simulated response — your prompt was received.";
}
