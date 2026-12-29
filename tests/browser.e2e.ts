import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const field = (page: Page) =>
  page.getByRole("textbox", { name: "Your prompt" });
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
test.beforeEach(async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("request", (req) => {
    if (!req.url().startsWith(baseURL!)) errors.push(req.url());
  });
  await page.goto("./");
  await expect(page.getByTestId("approved")).toBeVisible();
  await expect(
    page.locator('meta[http-equiv="Content-Security-Policy"]'),
  ).toHaveAttribute("content", /connect-src 'none'/);
  await fits(page);
  page.on("request", (req) => errors.push(req.url()));
  test
    .info()
    .annotations.push({
      type: "checks",
      description: "No console errors or background requests",
    });
  pageChecks.set(page, errors);
});
const pageChecks = new WeakMap<Page, string[]>();
test.afterEach(async ({ page }) => {
  await fits(page);
  expect(pageChecks.get(page)).toEqual([]);
});
test("review, simulate, selectively reveal, switch policy and reset", async ({
  page,
}) => {
  const preview = page.getByTestId("approved");
  await expect(
    page.getByText(/4 matches · 3 unique replacements/),
  ).toBeVisible();
  await expect(page.locator(".mirror mark")).toHaveCount(4);
  const text = await preview.innerText();
  const name = text.match(/\[PERSON_1_[A-F0-9]{8}\]/)![0];
  expect(text.split(name)).toHaveLength(3);
  expect(text).not.toMatch(/Smith|john@|4,250/);
  await button(page, "Request JSON").click();
  expect(JSON.parse(await page.locator("pre").innerText())).toEqual({
    prompt: await preview.textContent(),
  });
  await button(page, "What changed?").click();
  await expect(page.getByText("English name heuristic")).toHaveCount(2);
  await expect(page.getByText("Local PII model")).toHaveCount(3);
  await button(page, "Simulate reply").click();
  const reply = page.getByRole("textbox", {
    name: "Simulated reply",
    exact: true,
  });
  expect(await reply.inputValue()).toContain(name);
  expect(await reply.inputValue()).not.toContain("John Smith");
  await expect(button(page, "Reveal selected")).toBeDisabled();
  await page.getByRole("checkbox", { name }).check();
  await button(page, "Reveal selected").click();
  await expect(page.locator(".restored")).toContainText("John Smith");
  await expect(page.locator(".restored")).toContainText("[AMOUNT_");
  await fits(page);
  await button(page, "Strict").click();
  await expect(page.getByText("No request created")).toBeVisible();
  await expect(reply).toHaveCount(0);
  await expect(button(page, "Copy protected")).toBeDisabled();
  await button(page, "Balanced").click();
  await expect(preview).not.toContainText(name);
  await button(page, "Paste reply").click();
  await page.getByLabel("Pasted reply").fill(name);
  await expect(page.getByText(/Unknown or altered/)).toBeVisible();
  await button(page, "Credential").click();
  await expect(button(page, "Simulate reply")).toBeDisabled();
  await expect(page.getByText(/policy blocks/)).toBeVisible();
  await button(page, "Reset").click();
  await expect(field(page)).toHaveValue("");
  await button(page, "Session stats").click();
  await expect(page.getByText("Allow 0 · Mask 0 · Block 0")).toBeVisible();
});
test("examples, real selection by keyboard and edits", async ({ page }) => {
  await button(page, "Support ticket").click();
  await expect(page.getByTestId("approved")).toContainText("[PHONE_");
  await button(page, "Clean prompt").click();
  await expect(page.getByText("Allowed", { exact: true })).toBeVisible();
  await button(page, "Internal code name").click();
  const editor = field(page);
  await editor.focus();
  await editor.press("Control+End");
  await editor.press("End");
  await editor.press("ArrowLeft");
  for (const _ of "Project Lantern") await editor.press("Shift+ArrowLeft");
  await editor.press("Tab");
  await expect(button(page, "Mask selection")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("approved")).toHaveText(
    /plan for \[MANUAL_1_\w+\]\./,
  );
  await button(page, "Simulate reply").click();
  await editor.fill("Contact help@example.net about the test.");
  await expect(page.getByTestId("approved")).toContainText("[EMAIL_1_");
  await expect(page.getByLabel("Simulated reply")).toHaveCount(0);
  await editor.fill("x".repeat(4001));
  await expect(page.getByText("No request created")).toBeVisible();
  await editor.fill("<img src=x onerror=alert(1)>" + "x".repeat(500));
  await expect(page.getByTestId("approved")).toContainText("<img");
  await fits(page);
  await page.getByText("Evaluation", { exact: true }).click();
  await expect(page.getByText("Detection results")).toBeVisible();
  await fits(page);
  await page.getByText("How it works", { exact: true }).click();
  await expect(page.getByText("Review the policy")).toBeVisible();
});
test("manual clipboard fallback, validated paste, no double counting", async ({
  page,
}) => {
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("denied")) },
    }),
  );
  await button(page, "Copy protected").click();
  const text = await page.getByTestId("approved").textContent();
  await expect(page.getByLabel("Protected text to copy")).toHaveValue(text!);
  await button(page, "Paste reply").click();
  const paste = page.getByLabel("Pasted reply");
  await paste.fill("Try a@example.org");
  await expect(page.getByText(/New sensitive/)).toBeVisible();
  await paste.fill(text!.match(/\[EMAIL_1_\w+\]/)![0]);
  await expect(page.getByText(/2 expected token/)).toBeVisible();
  await button(page, "Session stats").click();
  await expect(page.getByText("Allow 0 · Mask 1 · Block 0")).toBeVisible();
});
test("copies exactly the preview and ignores a late clipboard result", async ({
  page,
}) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (text: string) =>
          new Promise<void>((resolve) => {
            document.body.dataset.copied = text;
            document.addEventListener("finish-copy", () => resolve(), {
              once: true,
            });
          }),
      },
    });
  });
  const approved = await page.getByTestId("approved").textContent();
  await button(page, "Copy protected").click();
  expect(await page.locator("body").getAttribute("data-copied")).toBe(approved);
  await button(page, "Strict").click();
  await page.evaluate(() => document.dispatchEvent(new Event("finish-copy")));
  await expect(button(page, "Copy protected")).toBeDisabled();
  expect(
    await page.evaluate(() => [
      localStorage.length,
      sessionStorage.length,
      location.search,
    ]),
  ).toEqual([0, 0, ""]);
});
