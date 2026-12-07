// Browser checks for the usability walkthrough findings, plus an axe accessibility scan of each screen.
// Runs with AI off, so it is deterministic and needs no API key. Uses the installed Chrome.
// usage: npm run e2e -- [base-url]   (default http://localhost:3000)
import { chromium, devices } from "playwright-core";
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";
const axe = readFileSync(new URL("../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const MSG = "Need a website for my dental clinic with appointment booking. Something modern. Budget ₹20,000.";
const b = await chromium.launch({ channel: "chrome" });
const results = [];
const check = (name, ok, got) => results.push({ ok: !!ok, name, got });

async function open(opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, ...opts });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(base);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.getByLabel("Use AI").uncheck();
  return { ctx, p, errors };
}
async function scan(p, screen) {
  await p.addScriptTag({ content: axe });
  const v = await p.evaluate(async () =>
    (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag22aa", "best-practice"] })).violations.map((x) => `${x.id} (${x.nodes.length})`),
  );
  check(`axe: no violations on ${screen}`, v.length === 0, v);
}
const missingCount = (p, label) =>
  p.locator("li[id^=item-]").evaluateAll((els, l) => els.filter((e) => e.querySelector("select").value === "missing" && e.textContent.startsWith(l)).length, label);
const questions = (p) => p.locator("textarea[aria-label^=Question]").evaluateAll((t) => t.map((x) => x.value));

// Desktop, keyboard first.
{
  const { ctx, p, errors } = await open();
  await scan(p, "the start screen");
  await p.getByRole("button", { name: "One-liner", exact: true }).click();
  const demo = await p.locator("figure").textContent();
  check("start page: picking an example shows its brief at once", demo.includes("Build a modern website quickly.") && demo.includes("Never mentioned") && demo.includes("must-know points are clear"), demo.slice(0, 80));
  await p.getByLabel("Client's message", { exact: true }).fill(MSG);
  await p.keyboard.press("Tab");
  await p.keyboard.press("Enter");
  await p.waitForSelector("#result-h");
  await p.waitForTimeout(800); // highlighter animation
  await scan(p, "the review");

  const bg = await p.locator("mark.hl").first().evaluate((e) => getComputedStyle(e).backgroundColor);
  check("highlights show only the stroke, not <mark>'s default yellow", bg === "rgba(0, 0, 0, 0)", bg);
  check("the review says how close the request is to quotable", /of 11 must-know points are clear/.test(await p.locator("main").textContent()));
  const focus = await p.evaluate(() => document.activeElement?.id);
  check("focus moves to the result after a review", focus === "result-h", focus);

  for (let i = 0; i < 3; i++) await p.keyboard.press("Tab");
  await p.keyboard.press("Enter");
  await p.keyboard.press("Tab");
  const landed = await p.evaluate(() => document.activeElement?.getAttribute("role") + ":" + document.activeElement?.textContent);
  check("keyboard: the skip link reaches the Questions tab in 5 key presses", landed.startsWith("tab:Questions"), landed);
  await scan(p, "the questions");

  const asksPages = (qs) => qs.some((q) => /which pages/i.test(q));
  const before = await questions(p);
  await p.locator("form select").last().selectOption({ label: "Pages" });
  await p.getByLabel("New point").fill("Home, Services, Book, Contact");
  await p.getByRole("button", { name: "Add", exact: true }).first().click();
  check("a point you add removes that field's Missing placeholder", (await missingCount(p, "Pages")) === 0);
  check("a point you add removes that field's question", asksPages(before) && !asksPages(await questions(p)));

  const deadline = p.locator("li[id^=item-]", { hasText: "Deadline" }).first();
  await deadline.locator("textarea").fill("Live by 10 January");
  await deadline.locator("textarea").press("Tab");
  const status = await p.locator("li[id^=item-]", { hasText: "Deadline" }).first().locator("select").inputValue();
  check("an answer typed into a Missing point becomes Confirmed", status === "confirmed", status);

  await p.getByRole("tab", { name: /^Brief$/ }).click();
  check("that answer appears in the brief", (await p.locator("article").textContent()).includes("Live by 10 January"));
  await p.getByRole("tab", { name: /^Brief$/ }).focus();
  await p.keyboard.press("ArrowRight");
  const sel = await p.evaluate(() => document.activeElement?.getAttribute("aria-selected") + ":" + document.activeElement?.textContent);
  check("ArrowRight moves to the Questions tab", sel.startsWith("true:Questions"), sel);

  await p.getByRole("button", { name: "Copy as a message to the client" }).focus();
  await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelector("[aria-live=polite]")?.textContent, null, { timeout: 3000 }).catch(() => {});
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  check("copy puts the questions on the clipboard", /^Hi!/.test(clip) && clip.includes("1. "), clip.slice(0, 60));

  await p.getByRole("tab", { name: /^Brief$/ }).click();
  await p.getByRole("button", { name: /questions that close the gaps/ }).click();
  check("the summary button opens the questions", (await p.getByRole("tab", { name: /^Questions/ }).getAttribute("aria-selected")) === "true");

  const small = await p.locator("li[id^=item-] select, li[id^=item-] button").evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width < 24 || r.height < 24; }).length);
  check("point controls are at least 24 px (WCAG 2.2)", small === 0, small);
  check("no page errors (desktop)", errors.length === 0, errors);
  await ctx.close();
}

// Phone: the three panes stack, so the jump link has to bring the questions on screen.
{
  const { ctx, p, errors } = await open({ ...devices["Pixel 7"] });
  await p.getByLabel("Client's message", { exact: true }).fill(MSG);
  await p.getByRole("button", { name: "Review request" }).tap();
  await p.waitForSelector("#result-h");
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check("phone: no sideways scrolling", !overflow);
  const link = p.getByRole("link", { name: /Questions/ });
  check("phone: jump link to the questions is visible", await link.isVisible());
  await link.tap();
  await p.waitForTimeout(800);
  const onScreen = await p.getByRole("button", { name: "Copy as a message to the client" }).evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  check("phone: the jump brings the questions and the copy button on screen", (await questions(p)).length > 0 && onScreen);
  check("no page errors (phone)", errors.length === 0, errors);
  await ctx.close();
}

await b.close();
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.ok ? "" : "  got: " + JSON.stringify(r.got)}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
