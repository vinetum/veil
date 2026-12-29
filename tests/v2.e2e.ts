import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const editor = (page: Page) =>
  page.getByRole("textbox", { name: "Your prompt" });
async function ready(page: Page) {
  await page.goto("./");
  await expect(page.getByText("Veil is experimental.")).toBeVisible();
  await expect(
    page.getByText("Review the protected text before sharing it."),
  ).toBeVisible();
  await expect(page.getByText("Local model ready")).toBeVisible();
  await expect(page.getByTestId("approved")).toBeVisible();
}
test("loads only first-party assets and scans offline with no browser storage", async ({
  page,
  context,
  baseURL,
}) => {
  const requests: string[] = [];
  context.on("request", (req) => requests.push(req.method() + " " + req.url()));
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route("**/*.onnx", async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("./");
  try {
    await expect(page.getByText(/Loading local model/)).toBeVisible();
    await editor(page).fill("Translate: 저는 김민지입니다.");
    await expect(button(page, "Copy protected")).toBeDisabled();
    await expect(page.getByTestId("approved")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByText("Local model ready")).toBeVisible();
  await expect(page.getByTestId("approved")).toContainText("[PERSON_");
  expect(requests.some((r) => r.endsWith(".onnx"))).toBe(true);
  expect(
    requests.some((r) => r.endsWith(".json") && r.includes("tokenizer.web")),
  ).toBe(true);
  expect(requests.filter((r) => !r.startsWith("GET " + baseURL))).toEqual([]);
  const loaded = requests.length;
  await context.setOffline(true);
  await button(page, "International").click();
  await expect(page.getByTestId("approved")).toHaveText(
    /Call \[PERSON_.* at \[PHONE_.*\]\./,
  );
  await button(page, "Request JSON").click();
  expect(await page.locator("pre").innerText()).not.toMatch(/李小明|5555/);
  await button(page, "Paste reply").click();
  await page.getByLabel("Pasted reply").fill("Translate: 저는 김민지입니다.");
  await expect(page.getByText(/New sensitive text/)).toBeVisible();
  expect(requests.slice(loaded)).toEqual([]);
  expect(
    await page.evaluate(async () => [
      localStorage.length,
      sessionStorage.length,
      await indexedDB.databases(),
      await caches.keys(),
      document.cookie,
    ]),
  ).toEqual([0, 0, [], [], ""]);
});
test("missing model gives a visible warning and retains masking and blocking", async ({
  page,
  context,
}) => {
  await context.route("**/*.onnx", (route) => route.abort());
  await page.goto("./");
  await expect(page.getByRole("alert")).toContainText(
    /local model is unavailable/,
  );
  await expect(page.getByText(/Reduced detection/)).toBeVisible();
  await expect(page.getByTestId("approved")).toContainText("[EMAIL_");
  await editor(page).fill("Send help to test@example.org.");
  await expect(page.getByTestId("approved")).toHaveText(
    /Send help to \[EMAIL_/,
  );
  await editor(page).fill(
    "Wire details are recorded as NL00 DEMO 0019 8822 04.",
  );
  await expect(page.getByText("No request created")).toBeVisible();
  await expect(button(page, "Copy protected")).toBeDisabled();
  await button(page, "Credential").click();
  await expect(page.getByText("No request created")).toBeVisible();
  await expect(button(page, "Copy protected")).toBeDisabled();
});
test("individual exceptions, category choices and locked preset blocks", async ({
  page,
}) => {
  await ready(page);
  const preview = page.getByTestId("approved");
  await button(page, "What changed?").click();
  await button(page, "Keep visible").first().click();
  await expect(preview).toContainText("John Smith");
  await expect(preview).toContainText("[PERSON_");
  await expect(page.getByRole("alert")).toContainText("Review exclusions");
  await button(page, "Mask again").click();
  await expect(preview).not.toContainText("John Smith");
  await button(page, "Categories").click();
  await page.getByRole("checkbox", { name: "Email" }).uncheck();
  await expect(preview).toContainText("john@example.com");
  await expect(
    page.getByRole("checkbox", { name: /Credential/ }),
  ).toBeDisabled();
  await page.getByLabel("Preset").selectOption("financial");
  await expect(page.getByRole("checkbox", { name: "Email" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Amount/ })).toBeDisabled();
  await expect(preview).toHaveCount(0);
  await expect(button(page, "Simulate reply")).toBeDisabled();
  await page.getByLabel("Preset").selectOption("healthcare");
  await editor(page).fill("Patient has asthma.");
  await expect(page.getByText(/policy blocks/)).toBeVisible();
  await page.getByLabel("Preset").selectOption("developer");
  await expect(preview).toContainText("[MEDICAL_");
  await editor(page).fill("Host 192.0.2.42");
  await expect(page.getByText(/policy blocks/)).toBeVisible();
});
test("edits invalidate previews synchronously and stale worker responses cannot reopen them", async ({
  page,
}) => {
  await ready(page);
  const preview = page.getByTestId("approved");
  const original = await preview.textContent();
  await button(page, "Simulate reply").click();
  await expect(page.getByLabel("Simulated reply")).toBeVisible();
  const input = editor(page);
  const first = await input.inputValue();
  await input.fill("word ".repeat(790));
  await expect(preview).toHaveCount(0);
  await expect(page.getByLabel("Simulated reply")).toHaveCount(0);
  await expect(button(page, "Copy protected")).toBeDisabled();
  await input.fill(first);
  await expect(preview).toContainText("[EMAIL_");
  expect(await preview.textContent()).not.toBe(original);
  await input.fill("word ".repeat(790));
  // Let the debounced job reach the worker, then supersede it.
  await page.waitForTimeout(195);
  await input.fill("password=FAKE_ONLY");
  await expect(page.getByText("No request created")).toBeVisible();
  await expect(preview).toHaveCount(0);
  await expect(button(page, "Request JSON")).toBeDisabled();
});
test("accessible controls and navigable results on all three screens", async ({
  page,
}) => {
  await ready(page);
  async function audit() {
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect
      .soft(
        results.violations.map((v) => [
          v.id,
          v.nodes.map((n) => [n.target, n.failureSummary]),
        ]),
      )
      .toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await button(page, "Categories").click();
  await button(page, "What changed?").click();
  await button(page, "Simulate reply").click();
  await expect(button(page, "Reveal selected")).toBeDisabled();
  await audit();
  await page.getByRole("link", { name: "How it works" }).click();
  await expect(page.getByText("Review the policy")).toBeVisible();
  await audit();
  await page.getByRole("link", { name: "Evaluation" }).click();
  await expect(page.getByText("Detection results")).toBeVisible();
  const tables = page.locator(".scroll");
  expect(
    await tables.evaluateAll((els) =>
      els.every((el) => el.scrollWidth <= el.clientWidth),
    ),
  ).toBe(true);
  await expect(page.getByLabel("Dataset")).toHaveValue("fresh");
  await expect(tables.first()).toContainText("Prior V2");
  await expect(tables.first()).toContainText("V2 release");
  await expect(
    tables.first().getByRole("row").filter({ hasText: "Pre-fix" }),
  ).toContainText("79.6%");
  await expect(page.getByText(/original held-out V2 result/)).toBeVisible();
  await page.getByLabel("Dataset").selectOption("holdout");
  await expect(tables.first()).toContainText("84.6%");
  await audit();
  await page.getByLabel("Dataset").selectOption("legacy");
  await page
    .getByRole("combobox", { name: "Detector", exact: true })
    .selectOption("v1");
  await expect(
    page.getByText("2 of 14 clean prompts flagged", { exact: false }),
  ).toBeVisible();
});

test("an IBAN clears the previous preview, mapping and all outgoing actions", async ({
  page,
}) => {
  await ready(page);
  await button(page, "Simulate reply").click();
  await expect(page.getByLabel("Simulated reply")).toBeVisible();
  await editor(page).fill(
    "The bank provided the following IBAN for payment: GB00 DEMO 0003 0004 0005 26.",
  );
  await expect(page.getByText("No request created")).toBeVisible();
  await expect(page.getByText(/policy blocks.*Bank account/)).toBeVisible();
  await expect(page.getByLabel("Simulated reply")).toHaveCount(0);
  await expect(page.getByTestId("approved")).toHaveCount(0);
  for (const name of [
    "Request JSON",
    "Copy protected",
    "Simulate reply",
    "Paste reply",
  ])
    await expect(button(page, name)).toBeDisabled();
  await button(page, "What changed?").click();
  await expect(
    page.getByText("IBAN structure with country and check digits"),
  ).toBeVisible();
  await expect(
    page
      .locator(".finding")
      .filter({ hasText: "IBAN structure" })
      .getByRole("button"),
  ).toHaveCount(0);
});
