// Loads the real extension in Chromium against a hand-made page. It can't prove the live Facebook layout matches.
const { chromium } = require("playwright");
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const card = (id, dates, extra = "") => `<div class="c"><div class="box"><div><span>Active</span></div><div><span>Library ID: ${id}</span></div>
  <div>${dates}</div>${extra}<a href="https://www.facebook.com/glow/"><span>Glow &lt;b&gt;Lab</span></a><div>Sponsored</div>
  <a href="https://l.facebook.com/l.php?u=${encodeURIComponent("https://shop.example/serum?fbclid=1")}">Shop now</a></div></div>`;
const page1 = `<!doctype html><meta charset="utf-8"><style>#grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;font:14px sans-serif;background:#eee;padding:16px;align-items:start}.box{background:#fff;border-radius:8px;padding:16px;box-shadow:0 0 2px #999}</style><body><div role="main"><div>~42 results</div><div id="grid">
  ${card("111111111", "12 Aug 2026 - 10 Oct 2026", "<div>3 ads use this creative and text</div><div>Serum ₹649</div>")}
  ${card("222222222", "Started running on Dec 1, 2026")}${card("333333333", "Unreadable date")}</div></div></body>`;
(async () => {
  const ext = path.resolve(__dirname, ".."), dir = fs.mkdtempSync(path.join(os.tmpdir(), "alf-"));
  const ctx = await chromium.launchPersistentContext(dir, { channel: "chromium", deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
  try {
    await ctx.route("**/*", (r) => r.request().url().startsWith("https://www.facebook.com/")
      ? r.fulfill({ contentType: "text/html", body: page1 }) : r.request().url().startsWith("chrome-extension:") ? r.continue() : r.abort());
    const p = await ctx.newPage();
    const errors = []; p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("https://www.facebook.com/ads/library/?view_all_page_id=1");
    const buttons = p.getByRole("button", { name: "Show ad analysis" });
    await buttons.nth(2).waitFor();
    assert.equal(await buttons.count(), 3);
    for (let i = 0; i < 3; i++) {
      const bar = await buttons.nth(i).boundingBox(), box = await p.locator(".box").nth(i).boundingBox();
      assert(bar.y + bar.height <= box.y && Math.abs(bar.width - box.width) < 1, "bar must sit on top, full width");
    }
    const facts = async (i) => { await p.getByRole("button", { name: /(Show|Hide) ad analysis/ }).nth(i).click(); await p.locator(".panel").nth(i).waitFor(); return p.locator(".panel").last().innerText(); };
    const a = await facts(0);
    for (const s of ["Glow <b>Lab", "2026-08-12", "60", "42", "https://shop.example/serum", "3 of 3"]) assert(a.includes(s), s + "\n" + a);
    assert(!a.includes("fbclid"));
    assert(a.includes("Using 4 example numbers") && a.includes("₹90,000") && a.includes("₹1.17 L"), "results at once, labelled as examples\n" + a);
    for (const [name, v] of [["Daily spend", 600], ["CPM", 100], ["CTR", 1], ["Orders per", 2], ["Product price", 649]]) await p.getByLabel(name).first().fill(String(v));
    const filled = await p.locator(".panel").first().innerText();
    // 600*3=1800/day; *60=1,08,000; /100*1000=10.8 L views; *1%*2%=216 orders; *649=1,40,184
    for (const t of ["₹1,800", "₹1.08 L", "10.8 L", "216", "₹1.4 L", "1.3x", "Using your numbers"]) assert(filled.includes(t), t + "\n" + filled);
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
    await p.getByRole("button", { name: "Save ad" }).click();
    await p.getByRole("button", { name: "Saved" }).waitFor();
    const b = await facts(1);
    assert(b.includes("2026-12-01") && b.includes("₹600") && b.includes("Revenue\nAdd price"), "numbers remembered; no price, no revenue\n" + b);
    assert((await facts(2)).includes("Not found on this card"));
    await p.evaluate((h) => document.getElementById("grid").insertAdjacentHTML("beforeend", h), card("444444444", "Started running on 5 Dec 2026"));
    await p.getByRole("button", { name: "Show ad analysis" }).waitFor();
    assert.equal(await p.getByRole("button", { name: /(Show|Hide) ad analysis/ }).count(), 4);
    // Facebook wiping the bar must bring it back once, not leave a gap or a duplicate.
    await p.evaluate(() => { document.querySelector(".c").firstElementChild.remove(); });
    await p.waitForTimeout(700);
    assert.equal(await p.getByRole("button", { name: /(Show|Hide) ad analysis/ }).count(), 4);
    const m = await ctx.newPage();
    await m.goto("chrome://extensions");
    const id = await m.evaluate(() => new Promise((r) => chrome.developerPrivate.getExtensionsInfo({}, (x) => r(x[0].id))));
    await m.goto(`chrome-extension://${id}/popup.html`);
    await m.getByText("Saved ads: 1").waitFor();
    const [dl] = await Promise.all([m.waitForEvent("download"), m.click("#export")]);
    assert(fs.readFileSync(await dl.path(), "utf8").includes('"Glow <b>Lab","111111111","Active","2026-08-12","2026-10-10","60","3","42","649"'));
    m.on("dialog", (d) => d.accept()); await m.click("#clear"); await m.getByText("Saved ads: 0").waitFor();
    // Reloading the extension under an open page must not make the click do nothing.
    await m.goto("chrome://extensions");
    await m.evaluate((x) => new Promise((r) => chrome.developerPrivate.reload(x, { failQuietly: true }, r)), id);
    await p.waitForTimeout(500);
    const before = await p.locator(".panel").count();
    await p.getByRole("button", { name: "Show ad analysis" }).first().click();
    await p.waitForTimeout(500);
    assert.equal(await p.locator(".panel").count(), before + 1);
    assert.deepEqual(errors, []);
    console.log("All extension checks passed");
  } finally { await ctx.close(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
