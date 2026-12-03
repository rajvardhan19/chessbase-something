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
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: /Alex Rowan/ })).toBeVisible();
  await seek(page, ply);
}

const isContext = (ply: number) => (url: URL) => url.pathname === "/api/context" && url.searchParams.get("ply") === String(ply);

test.beforeAll(async ({ request }) => {
  const expectedBackend = process.env.HISTORY_BACKEND || "fixture";
  const health = await request.get("/api/health");
  expect(health.ok(), "The web proxy must reach the API").toBeTruthy();
  expect((await health.json()).historyBackend,
    "A reused API has the wrong history backend. Stop it or run with CI=1 for fresh servers.").toBe(expectedBackend);
  const context = await request.get("/api/context?gameId=demo-current&ply=8&asOf=2026-01-15");
  expect(context.ok(), "The selected history backend must be ready, not only the health endpoint").toBeTruthy();
});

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
  await page.goto("/demo");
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

test("saved creator evidence survives newer API metadata and a page reload", async ({ page }) => {
  let newerMetadata = false;
  await page.route("**/api/context?**", async route => {
    const response = await route.fetch();
    const data = await response.json();
    if (newerMetadata) data.evidence = data.evidence.map((item: { description: string }) => ({ ...item, description: "Newer source metadata from the API" }));
    await route.fulfill({ response, json: data });
  });
  await openAt(page, 8);
  const connected = page.locator(".context-card.connection").first();
  await connected.locator(".evidence summary").click();
  const original = await connected.locator(".evidence-item p").first().innerText();
  await connected.getByRole("button", { name: "+ Save" }).click();
  await page.getByRole("tab", { name: /Creator desk/ }).click();
  await page.locator(".editor-card").getByRole("button", { name: "Select for overlay" }).click();

  newerMetadata = true;
  await page.reload();
  await expect(page.locator(".context-loading")).toHaveCount(0);
  await connected.locator(".evidence summary").click();
  await expect(connected.locator(".evidence-item p").first()).toHaveText("Newer source metadata from the API");
  await page.getByRole("tab", { name: /Creator desk/ }).click();
  const editor = page.locator(".editor-card");
  await editor.locator(".evidence summary").click();
  await expect(editor.locator(".evidence-item p").first()).toHaveText(original);
  await expect(editor).toContainText("Saved source snapshot");

  const overlay = await page.context().newPage();
  await overlay.goto("/overlay");
  await overlay.locator(".evidence summary").click();
  await expect(overlay.locator(".evidence-item p").first()).toHaveText(original);
});

test("network payloads contain a manifest and only the requested current-game prefix", async ({ request }) => {
  const manifestResponse = await request.get("/api/fixture");
  expect(manifestResponse.headers()["cache-control"]).toBe("no-store");
  const manifest = await manifestResponse.json();
  expect(manifest.version).toBe(2);
  for (const key of ["games", "positions", "result", "evidence", "relationships"]) {
    expect(manifest).not.toHaveProperty(key);
    expect(manifest.game).not.toHaveProperty(key);
  }
  const scope = "gameId=demo-current&ply=8&asOf=2026-01-15&perspective=as_known_then";
  for (const path of ["replay", "games/demo-current"]) {
    const response = await request.get(`/api/${path}?${scope}`);
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    const game = path === "replay" ? body.game : body;
    expect(game.positions.map((p: { ply: number }) => p.ply)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(game.result).toBe("*");
    expect(game.positions.some((p: { san: string }) => p.san === "Bh4")).toBe(false);
  }
  expect((await request.get("/api/games/demo-current")).status()).toBe(422);
  expect((await request.get(`/api/games/demo-future?${scope}`)).status()).toBe(404);
});

test("a mismatched replay frame cannot show a future board, moves, or cards", async ({ page, request }) => {
  const future = await (await request.get("/api/replay?gameId=demo-current&ply=11&asOf=2026-01-15")).text();
  await page.route(url => url.pathname === "/api/replay" && url.searchParams.get("ply") === "8",
    route => route.fulfill({ status: 200, contentType: "application/json", body: future }));
  await page.goto("/demo");
  await expect(plyCount(page)).toHaveText(/^8 \/ 24 plies/);
  await expect(page.locator(".board-loading")).toBeVisible();
  await expect(page.locator(".move-list button")).toHaveCount(0);
  await expect(page.locator(".context-card")).toHaveCount(0);
  await expect(page.locator(".result-banner")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("Bh4");
});

test("rewinding hides a later board immediately while its replacement is pending", async ({ page }) => {
  await openAt(page, 11);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => url.pathname === "/api/replay" && url.searchParams.get("ply") === "8", async route => {
    await gate;
    await route.continue().catch(() => undefined);
  });
  try {
    await scrubber(page).fill("8");
    await expect(page.locator(".board-loading")).toBeVisible();
    await expect(page.locator(".move-list button")).toHaveCount(0);
    await expect(page.locator(".context-card")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("continuum.timeline.v1") || "{}").ply)).toBe(-1);
  } finally { release(); }
  await expect(page.locator(".board-loading")).toHaveCount(0);
  await expect(page.locator(".move-list button")).toHaveCount(8);
});

test("a timed-out history query shows no partial story and retry recovers", async ({ page }) => {
  await openAt(page, 8);
  await page.route(isContext(11), route => route.fulfill({ status: 503, contentType: "application/json", headers: { "Retry-After": "1" }, body: JSON.stringify({ detail: "History query exceeded its time limit. Please retry." }) }));
  await scrubber(page).fill("11");
  await expect(page.getByRole("heading", { name: "Context is taking a break" })).toBeVisible();
  await expect(page.locator(".context-card")).toHaveCount(0);
  await expect(page.locator(".move-list button")).toHaveCount(0);
  await expect(page.locator(".board-loading")).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(plyCount(page)).toHaveText(/^8 \/ 24 plies/);
  await expect(page.locator(".context-card").first()).toBeVisible();
  await expect(page.locator(".board-loading")).toHaveCount(0);
});
