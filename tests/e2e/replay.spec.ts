import { expect, test, type Page } from "@playwright/test";

// First-demonstration journeys against the authored fixture (all players and games are fictional).
// Plies: 8 = 4…Be7, 9 = 5.Bg5, 10 = 5…h6, 11 = 6.Bh4 (first seen in the corpus), 24 = final position.

const scrubber = (page: Page) => page.getByLabel("Replay position");
const plyCount = (page: Page) => page.locator(".scrubber > div > span").last();

async function seek(page: Page, ply: number) {
  await scrubber(page).fill(String(ply));
  await expect(plyCount(page)).toHaveText(new RegExp(`^${ply} / 24 plies`));
  await expect(page.locator(".context-loading")).toHaveCount(0);
}

async function openAt(page: Page, ply: number) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Alex Rowan/ })).toBeVisible();
  await seek(page, ply);
}

const isContext = (ply: number) => (url: URL) => url.pathname === "/api/context" && url.searchParams.get("ply") === String(ply);

test("story cards appear at their move and vanish on backward scrub", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await openAt(page, 4);
  await expect(page.locator(".context-card")).toHaveCount(0);
  await expect(page.getByText("The story is still unfolding.")).toBeVisible();

  await seek(page, 9);
  const own = page.locator(".context-card", { hasText: "Leaving Alex Rowan's earlier game" });
  await expect(own).toContainText("5.Bf4");
  await expect(own).toContainText("5.Bg5");

  await seek(page, 11);
  await expect(page.locator(".context-card.novelty")).toContainText("6.Bh4");

  await seek(page, 8);
  await expect(page.locator(".context-card.novelty")).toHaveCount(0);
  await expect(own).toHaveCount(0);
  await expect(page.locator(".move-list button")).toHaveCount(8);
  const visible = await page.locator("body").innerText();
  for (const future of ["Bg5", "Bh4", "h6"]) expect(visible, `future move ${future} leaked at ply 8`).not.toContain(future);
  expect(errors).toEqual([]);
});

test("a late context response never renders for a position the viewer has left", async ({ page }) => {
  await openAt(page, 8);
  await page.route(isContext(11), async route => {
    await new Promise(resolve => setTimeout(resolve, 1500));
    await route.continue().catch(() => undefined); // the app may already have aborted it
  });
  await scrubber(page).fill("11");
  await scrubber(page).fill("8");
  await page.waitForTimeout(2000);
  await expect(page.locator(".context-ply")).toHaveText("4… Be7");
  await expect(page.locator(".context-card.novelty")).toHaveCount(0);
  await expect(page.locator(".context-card").first()).toBeVisible();
});

test("a cached response for a later move is not shown at an earlier move", async ({ page, request }) => {
  const future = await (await request.get("/api/context?gameId=demo-current&ply=11&asOf=2026-01-15&perspective=as_known_then")).text();
  await page.route(isContext(8), route => route.fulfill({ status: 200, contentType: "application/json", body: future }));
  await page.goto("/");
  await expect(plyCount(page)).toHaveText(/^8 \/ 24 plies/);
  await page.waitForTimeout(1000);
  await expect(page.locator(".context-card")).toHaveCount(0);
  await expect(page.locator(".context-loading")).toBeVisible();
});

test("the result stays hidden until the final move", async ({ page }) => {
  await openAt(page, 23);
  await expect(page.locator(".result-banner")).toHaveCount(0);
  await seek(page, 24);
  await expect(page.locator(".result-banner")).toBeVisible();
  await seek(page, 23);
  await expect(page.locator(".result-banner")).toHaveCount(0);
});

test("historical comparison shows the first divergence without moving the replay", async ({ page }) => {
  await openAt(page, 8);
  await page.locator(".context-card", { hasText: "A connected player's game" }).getByRole("button", { name: "Explore the game" }).click();
  const panel = page.getByRole("region", { name: "Historical game comparison" });
  await expect(panel).toContainText("Eli Mercer");
  await expect(panel).toContainText("repeated the earlier game's next move so far");

  await panel.getByRole("button", { name: "Next historical move" }).click();
  await panel.getByRole("button", { name: "Next historical move" }).click();
  await expect(plyCount(page)).toHaveText(/^8 \/ 24 plies/);

  await page.getByRole("button", { name: "Next move", exact: true }).click();
  await page.getByRole("button", { name: "Next move", exact: true }).click();
  await expect(panel).toContainText("The lines split at 5… h6");
  await expect(panel).toContainText("5… O-O");
  await panel.getByRole("button", { name: "Show on mini-board" }).click();
  await expect(panel.locator(".comparison-controls strong")).toHaveText("5… O-O");

  await panel.getByRole("button", { name: "Return to replay" }).click();
  await expect(panel).toHaveCount(0);
  await expect(plyCount(page)).toHaveText(/^10 \/ 24 plies/);
});

test("playback advances, keeps going during exploration, and pauses", async ({ page }) => {
  await openAt(page, 8);
  await page.getByLabel("Replay speed").selectOption("4");
  await page.getByRole("button", { name: "Play replay" }).click();
  await page.locator(".context-card", { hasText: "A connected player's game" }).getByRole("button", { name: "Explore the game" }).click();
  await expect(page.getByRole("region", { name: "Historical game comparison" })).toBeVisible();
  await expect.poll(async () => Number(await scrubber(page).inputValue()), { timeout: 10_000 }).toBeGreaterThanOrEqual(10);
  await page.getByRole("button", { name: "Pause replay" }).click();
  const paused = await scrubber(page).inputValue();
  await page.waitForTimeout(2000);
  await expect(scrubber(page)).toHaveValue(paused);
});

test("creator edits wording, evidence stays attached, and the overlay follows the timeline", async ({ page }) => {
  await openAt(page, 11);
  const novelty = page.locator(".context-card.novelty");
  const automatedTitle = await novelty.locator("h3").innerText();
  await novelty.getByRole("button", { name: "+ Save" }).click();

  await page.getByRole("tab", { name: /Creator desk/ }).click();
  const editor = page.locator(".editor-card");
  await editor.getByLabel("Headline").fill("Bh4 leaves the map");
  await editor.getByRole("button", { name: "Select for overlay" }).click();
  await expect(editor.locator(".neutral-tag")).toHaveText("Selected");
  await editor.locator(".evidence summary").click();
  await expect(editor.locator(".evidence-item")).toHaveCount(3);

  const overlay = await page.context().newPage();
  await overlay.goto("/overlay");
  await expect(overlay.locator(".overlay-card h1")).toHaveText("Bh4 leaves the map");
  await expect(overlay.locator(".overlay-card")).toContainText("3 evidence records");

  await page.getByRole("tab", { name: "The story" }).click();
  await expect(page.locator(".context-card.novelty h3")).toHaveText(automatedTitle);

  await seek(page, 10);
  await expect(overlay.getByText("Your overlay is clear.")).toBeVisible();
  await page.getByRole("tab", { name: /Creator desk/ }).click();
  await expect(page.locator(".editor-card")).toHaveCount(0);
  await expect(page.locator(".overlay-empty")).toBeVisible();

  await scrubber(page).fill("11");
  await expect(overlay.locator(".overlay-card h1")).toHaveText("Bh4 leaves the map");
  await page.locator(".editor-card").getByRole("button", { name: "Withdraw from overlay" }).click();
  await expect(overlay.getByText("Your overlay is clear.")).toBeVisible();
});

test("selecting a card in one perspective does not publish its copy in the other", async ({ page }) => {
  await openAt(page, 11);
  await page.locator(".context-card.novelty").getByRole("button", { name: "+ Save" }).click();
  await page.getByRole("tab", { name: /Creator desk/ }).click();
  await page.locator(".editor-card").getByRole("button", { name: "Select for overlay" }).click();

  await page.getByLabel("Historical perspective").selectOption("retrospective");
  await page.getByRole("tab", { name: "The story" }).click();
  await expect(page.locator(".context-loading")).toHaveCount(0);
  await page.locator(".context-card.novelty").getByRole("button", { name: "+ Save" }).click();
  await page.getByRole("tab", { name: /Creator desk/ }).click();
  await expect(page.locator(".editor-card .neutral-tag")).toHaveText("Draft");
  await expect(page.locator(".overlay-empty")).toBeVisible();
});

test("the suite runs against the requested history backend", async ({ request }) => {
  const health = await (await request.get("/api/health")).json();
  expect(health.historyBackend).toBe(process.env.HISTORY_BACKEND || "fixture");
});
