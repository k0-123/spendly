// Loads the real extension in Chromium against a hand-made page. It can't prove the live Facebook layout matches.
const { chromium } = require("playwright");
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const card = (id, dates, extra = "") => `<div class="c"><div class="box"><div><span>Active</span></div><div><span>Library ID: ${id}</span></div>
  <div>${dates}</div>${extra}<a href="https://www.facebook.com/glow/"><span>Glow &lt;b&gt;Lab</span></a><div>Sponsored</div>
  <a href="https://l.facebook.com/l.php?u=${encodeURIComponent("https://shop.example/serum?fbclid=1")}">Shop now</a></div></div>`;
const page1 = `<!doctype html><meta charset="utf-8"><style>#grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;font:14px sans-serif;background:#eee;padding:16px;align-items:start}.box{background:#fff;border-radius:8px;padding:16px;box-shadow:0 0 2px #999}</style><body><div role="main"><div>~42 results</div><div id="grid">
  ${card("111111111", "12 Aug 2026 - 10 Oct 2026", "<div>3 ads use this creative and text</div><div>Serum ₹649. Free delivery in Mumbai</div>")}
  ${card("222222222", "Started running on Dec 1, 2026")}${card("333333333", "Unreadable date")}</div></div></body>`;
// Built from a written description of the live page: one result, Meta's footer, and a details pop-up with a fixed header.
const live = `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:14px sans-serif}.box{border-radius:8px;box-shadow:0 0 2px #999;padding:16px;width:360px}
  #d{position:fixed;inset:40px 200px;background:#fff;overflow:hidden;display:flex;flex-direction:column}#h{height:60px;flex:none;position:relative;z-index:2;background:#ddd}#s{overflow-y:auto;flex:1;padding:16px}</style>
  <body><div><div><input placeholder="Search"></div><div class="grid"><div class="box"><div><span>Library ID: 555555555</span></div><div>Started running on Dec 1, 2026</div><a href="https://www.facebook.com/coach/">Demo Coaching</a>
  <div>Kya aap bhi sarkari naukri ka sapna dekh rahe ho? SSC aur Bank exams, Jaipur</div><div>API.WHATSAPP.COM</div><a href="https://l.facebook.com/l.php?u=${encodeURIComponent("https://api.whatsapp.com/send?phone=1")}">WhatsApp</a></div></div>
  <div><a href="https://metastatus.com/ads-transparency">System status</a></div></div>
  <div id="d" role="dialog"><div id="h"><button>Close details</button></div><div id="s"><div id="pv"><div>Demo Coaching</div><div>Sponsored</div><div><span>Library ID: 555555555</span></div></div><div id="st"><div>Active</div><div style="display:flex"><span>Library ID: 555555555</span></div></div><a href="https://metastatus.com/ads-transparency">Status</a><div>Learn more</div>
  <div>Transparency by location</div><div>EU ad audience</div><div>All location types</div><div>(Include/exclude filter)</div><div>Country</div><div>Included</div><div>Germany</div><div>Country</div><div>Included</div>
  <div>EU ad delivery</div><div>Reach</div><div>74,168</div><div>Germany</div><div>25-34</div><div>Male</div><div>80,000</div><div style="height:900px"></div></div></div></body>`;
(async () => {
  const src = path.resolve(__dirname, ".."), ext = fs.mkdtempSync(path.join(os.tmpdir(), "alf-ext-"));
  fs.cpSync(src, ext, { recursive: true });
  // Chrome's permission prompt can't be clicked in a test, so this copy has website access already.
  const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json")));
  manifest.host_permissions = manifest.optional_host_permissions;
  fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(manifest));
  const seed = JSON.stringify([{ id: "700001", kind: "contact", days: 5, variants: 1, spend: 100 }]);
  if (process.env.SEED) fs.writeFileSync(path.join(ext, "real-results.json"), seed); else fs.rmSync(path.join(ext, "real-results.json"), { force: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alf-"));
  const ctx = await chromium.launchPersistentContext(dir, { channel: "chromium", viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
  try {
    await ctx.route("**/*", (r) => r.request().url().startsWith("https://www.facebook.com/")
      ? r.fulfill({ contentType: "text/html", body: r.request().url().includes("live=1") ? live : page1 }) : r.request().url().startsWith("chrome-extension:") ? r.continue() : r.abort());
    ctx.setDefaultTimeout(8000);
    if (process.env.SEED) {
      const w = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
      await new Promise((r) => setTimeout(r, 1000));
      assert.equal(await w.evaluate(async () => (await chrome.storage.local.get("realAds")).realAds["700001"].kind), "contact");
      console.log("Private results load on install"); return;
    }
    const p = await ctx.newPage();
    const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await p.goto("https://www.facebook.com/ads/library/?view_all_page_id=1");
    const buttons = p.getByRole("button", { name: "Show ad analysis" });
    await buttons.nth(2).waitFor();
    assert.equal(await buttons.count(), 3);
    for (let i = 0; i < 3; i++) {
      const bar = await buttons.nth(i).boundingBox(), box = await p.locator(".box").nth(i).boundingBox();
      assert(bar.y + bar.height <= box.y && Math.abs(bar.width - box.width) < 1, "bar must sit on top, full width");
    }
    const facts = async (i) => { await p.getByRole("button", { name: /(Show|Hide) ad analysis/ }).nth(i).click(); await p.locator(".panel").nth(i).waitFor(); return p.locator(".panel").last().innerText(); };
    // Opens the drawer of panel i on a tab. Closes any open drawer first.
    const drawer = p.locator("dialog[open]");
    const insights = async (i, tab) => {
      if (await drawer.count()) await p.keyboard.press("Escape");
      await p.getByRole("button", { name: "Full ad insights" }).nth(i).click();
      await drawer.getByRole("tab", { name: tab }).click();
      return drawer.innerText();
    };
    let a = await facts(0);
    if (process.argv[3]) await p.screenshot({ path: process.argv[3] });
    a += await insights(0, "Performance") + await insights(0, "Campaign") + await insights(0, "Store");
    const full = await insights(0, "Performance");
    for (const x of ["AdLens", "● Live", "60 days running", "ID 111111111", "Total spend", "₹1.3 L", "Revenue", "Real, from Meta", "Estimated", "Example"]) assert(full.includes(x), x + "\n" + full);
    const box = await drawer.boundingBox();
    assert(Math.abs(box.x + box.width - 1280) < 2 && box.height === 720, "drawer sits on the right, full height");
    await insights(0, "Performance"); await drawer.getByText("Change numbers").click();
    for (const s of ["Glow <b>Lab", "2026-08-12", "60", "42", "https://shop.example/serum", "3 of 3"]) assert(a.includes(s), s + "\n" + a);
    assert(!a.includes("fbclid"));
    assert(a.includes("Rough guess, can be 10x off") && a.includes("₹2,161") && a.includes("₹216 to ₹21,6") && a.includes("₹1.3 L") && a.includes("6.48 L"), "automatic, labelled, with a range\n" + a);
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
    for (const [name, v] of [["Daily spend", 600], ["CPM", 100], ["CTR", 1], ["Orders per", 2], ["Product price", 649]]) await drawer.getByLabel(name).fill(String(v));
    const filled = await drawer.innerText() + await p.locator(".panel").first().innerText();
    // 600*3=1800/day; *60=1,08,000; /100*1000=10.8 L views; *1%*2%=216 orders; *649=1,40,184
    for (const t of ["₹1,800", "₹1.08 L", "10.8 L", "216", "₹1.4 L", "1.3x", "Your daily spend", "₹10.00", "₹500"]) assert(filled.includes(t), t + "\n" + filled);
    await drawer.getByRole("button", { name: "Close" }).click(); assert.equal(await drawer.count(), 0);
    await insights(0, "Performance"); await drawer.getByRole("tab", { name: "Performance" }).press("ArrowRight");
    assert.equal(await drawer.getByRole("tab", { name: "Audience" }).getAttribute("aria-selected"), "true");
    await p.mouse.click(100, 400); assert.equal(await drawer.count(), 0, "clicking outside closes it");
    await p.getByRole("button", { name: "Save ad" }).click();
    await p.getByRole("button", { name: "Saved" }).waitFor();
    let b = await facts(1); b += await insights(1, "Performance") + await insights(1, "Campaign"); await p.keyboard.press("Escape");
    assert(b.includes("2026-12-01") && b.includes("₹600") && b.includes("Revenue\nAdd price"), "numbers remembered; no price, no revenue\n" + b);
    await facts(2);
    assert((await insights(2, "Campaign")).includes("Not found on this card"));
    const parsed = await (await ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker")).evaluate(() =>
      ["http://a.com", "https://127.0.0.1/", "https://localhost/", "https://x.local/", "https://a.com:8443/", "https://shop.in/p"].map(allowed));
    assert.deepEqual(parsed, [false, false, false, false, false, true]);
    const pg = await ctx.newPage(); await pg.setContent("<p>"); await pg.addScriptTag({ path: path.join(src, "store.js") });
    const facts2 = await pg.evaluate(() => [
      `<script type="application/ld+json">{"@graph":[{"@type":"Product","offers":[{"price":"1,299.00","priceCurrency":"INR"}],"aggregateRating":{"reviewCount":"35490"}}]}<\/script><script src="https://cdn.shopify.com/x.js"><\/script>`,
      `<script type="application/ld+json">{bad<\/script><meta property="og:price:amount" content="20"><meta property="og:price:currency" content="USD">`,
    ].map((h) => StorePage.parse(h)));
    assert.deepEqual(facts2, [{ price: 1299, reviews: 35490, platform: "Shopify", pixel: null }, { price: null, reviews: null, platform: null, pixel: null }]);
    await pg.addScriptTag({ path: path.join(src, "scenario.js") });
    const order = await pg.evaluate(() => {
      const f = (days, variants, activeAds) => Scenario.autoPerDay({ days, variants, activeAds });
      return [f(22, 1, null) < f(22, 3, null), f(5, 1, null) < f(60, 1, null), f(22, 1, 5) < f(22, 1, 900), f(null, 3, 50) === null];
    });
    assert.deepEqual(order, [true, true, true, true]);
    const tuned = await pg.evaluate(() => {
      const ads = (n, off) => Array.from({ length: n }, (_, i) => {
        const a = { days: 10 + i * 5, variants: 1 + (i % 4), activeAds: null };
        return { ...a, spend: Scenario.autoPerDay(a) * a.days * off(i) };
      });
      return { none: Scenario.tune([]), one: Scenario.tune(ads(1, () => 8)), many: Scenario.tune(ads(20, () => 4)), noisy: Scenario.tune(ads(20, (i) => (i % 2 ? 9 : 1 / 9))), bad: Scenario.tune([{ days: 0, spend: 5 }]) };
    });
    const rates = await pg.evaluate(() => {
      const ads = (n) => Array.from({ length: n }, (_, i) => ({ spend: 50, impressions: 1000, clicks: 5, enquiries: i ? 1 : null }));
      return [Scenario.rates(ads(4)), Scenario.rates(ads(5)), Scenario.rates(ads(6)), Scenario.rates([{ spend: 5 }])];
    });
    assert.deepEqual(rates, [{}, { cpm: 50, ctr: 0.5 }, { cpm: 50, ctr: 0.5, enquiryRate: 20 }, {}]);
    assert.equal(await pg.evaluate(() => Scenario.alike([{ kind: "contact" }, { kind: "sales" }, { kind: null }, { kind: "other" }], "sales").length), 2);
    assert.equal(tuned.none.scale, 1); assert.equal(tuned.bad.n, 0);
    assert(tuned.one.scale > 1.5 && tuned.one.scale < 3 && tuned.one.error === null, "one ad only nudges");
    assert(tuned.many.scale > 3 && tuned.many.error < 1.3, JSON.stringify(tuned.many));
    assert(tuned.noisy.error > 5 && tuned.noisy.factor > 5, "unpredictable ads must report a large error");
    await pg.addScriptTag({ path: path.join(src, "insights.js") });
    const ins = await pg.evaluate(() => [
      Insights.read({ status: "Active", days: 40, variants: 1, text: "Serum for women\nFlat 50% off, free shipping\nShop now" }),
      Insights.read({ status: "Inactive", days: 3, variants: 1, text: "यह सीरम आपकी त्वचा के लिए है\nSign up" }),
      Insights.read({ status: null, days: null, variants: null, text: "" }),
      Insights.rank([{ id: 1, days: 5 }, { id: 2, days: 40, variants: 3 }, { id: 3, days: null }]).map((a) => a.id)]);
    assert.deepEqual([ins[0].goal, ins[0].offers, ins[0].audience, ins[0].language], ["Sales", ["Flat 50% off", "free shipping"], ["Women"], "English or Roman script"]);
    assert(ins[0].stage.startsWith("Likely scaling") && ins[1].stage.startsWith("Stopped after 3") && ins[1].goal === "Leads" && ins[1].language === "Hindi or Marathi");
    assert.deepEqual(ins[2], { goal: null, stage: null, offers: [], language: null, fatigue: null, whyStopped: null, interests: [], states: null, audience: [] });
    assert(ins[0].fatigue.startsWith("Medium") && ins[0].whyStopped === null && ins[0].interests[0].startsWith("Skin care") && ins[0].states === null);
    assert(ins[1].fatigue === null && ins[1].whyStopped.includes("poor test") && ins[1].states.includes("Maharashtra"));
    assert.deepEqual(ins[3], [2, 1]);
    await pg.addScriptTag({ path: path.join(src, "places.js") });
    const spots = await pg.evaluate(() => [Places.find("2 BHK in Navi Mumbai, near PUNE\n📍 Tonk Road, Jaipur"), Places.find("Goat milk soap. Kotak offer"), Places.find("अब जयपुर में"),
      Places.filter("?country=AE&q=%22Glow%22"), Places.filter("?country=ALL"), Places.filter("?country=IN&id=5") ?? Places.filter("?country=AE&q=1234567890123456"),
      Places.find(StorePage.about('<title>Homes in Dubai Marina</title><script>{"addressLocality":"Sharjah"}<\/script>')).places]);
    assert.deepEqual(await pg.evaluate(() => [Places.statesOf(["Navi Mumbai", "Pune", "Kerala", "Dubai"]), Places.statesOf([])]), [["Maharashtra", "Kerala"], []]);
    assert.deepEqual(spots, [{ places: ["Navi Mumbai", "Pune", "Jaipur"], address: "Tonk Road, Jaipur" }, { places: [], address: null }, { places: ["Jaipur"], address: null }, "AE", null, null, ["Dubai Marina", "Sharjah"]]);
    await pg.addScriptTag({ path: path.join(src, "extract.js") });
    const media = await pg.evaluate(() => {
      const make = (h) => Object.assign(document.createElement("div"), { innerHTML: h });
      const v = (h) => AdExtract.read(make("Library ID: 123456" + h));
      return [v('<video src="https://cdn.example/a.mp4"></video>').creative, v('<video src="blob:https://x/1"></video>').creative, v('<a href="https://wa.me/911234567890">Chat</a>').url];
    });
    const pol = await pg.evaluate(() => ["Amount spent (INR): ₹1K - ₹1.5K\nImpressions: 45K - 50K", "Amount spent (INR)\n<₹100\nImpressions\n<1K", "Amount spent (USD): >$1M\nImpressions: >1M", "Impressions matter. Amount spent wisely"].map(AdExtract.published));
    assert.deepEqual(pol, [{ spend: [1000, 1500], views: [45000, 50000], currency: "INR" }, { spend: [0, 100], views: [0, 1000], currency: "INR" }, { spend: [1e6, null], views: [1e6, null], currency: "USD" }, null]);
    const ms = await pg.evaluate(() => {
      document.body.innerHTML = Array.from({ length: 600 }, (_, i) => `<div><div><span>Library ID: ${900000 + i}</span></div>${"<p>Some ad text here</p>".repeat(20)}</div>`).join("");
      const t = performance.now(), n = AdExtract.barSpots(document.body).use.length; return n === 600 ? performance.now() - t : -1;
    });
    assert(ms >= 0 && ms < 300, "finding 600 ads took " + ms); console.log(`Finding 600 ads: ${ms.toFixed(0)} ms`);
    assert.deepEqual(media, ["https://cdn.example/a.mp4", null, "https://wa.me/911234567890"]);
    await pg.close();
    // Opening the UAE check for ad 1 records UAE for ad 1 alone, and an unfiltered page records nothing.
    assert((await insights(0, "Location")).includes("Choose one country")); await p.keyboard.press("Escape");
    await insights(0, "Location");
    const [v] = await Promise.all([ctx.waitForEvent("page"), drawer.getByRole("link", { name: "United Arab Emirates" }).click()]);
    const u = new URL(v.url()); assert.deepEqual([u.searchParams.get("country"), u.searchParams.get("q")], ["AE", '"Glow <b>Lab"']);
    await p.keyboard.press("Escape"); await p.waitForTimeout(800);
    await p.getByRole("button", { name: "Hide ad analysis" }).first().click(); await p.getByRole("button", { name: "Show ad analysis" }).first().click();
    await p.getByText("Seen in United Arab Emirates").waitFor(); // recorded by the check tab without another click
    await v.getByRole("button", { name: "Show ad analysis" }).first().click(); await v.getByText("Seen in United Arab Emirates").waitFor();
    await v.getByRole("button", { name: "Full ad insights" }).click(); await v.getByRole("tab", { name: "Location" }).click();
    const loc = await v.locator("dialog[open]").innerText();
    assert(loc.includes("Real, from Meta's country filter") && loc.includes("India") && loc.includes("Mumbai"), loc);
    await v.keyboard.press("Escape");
    // EU details opened on the page are read for this ad only.
    const table = [["Germany", "25-34", "Male", "2,645"], ["Germany", "35-44", "Female", "2,513"], ["France", "65+", "Unknown", "100"]];
    await v.evaluate((rows) => document.body.insertAdjacentHTML("beforeend", `<div role="dialog"><div><span>Library ID: 111111111</span></div><div>European Union</div><div>EU ad audience</div>
      <table><tr><td>Location</td><td>Location type</td><td>Included or excluded</td></tr><tr><td>Germany</td><td>Country</td><td>Included</td></tr><tr><td>Paris</td><td>City</td><td>Excluded</td></tr></table>
      <div>Age</div><div>21-65+ years old</div><div>Gender</div><div>All</div><div>EU ad delivery</div><div>Reach</div><div>74,168</div><div>Location</div><div>Age range</div><div>Gender</div><div>Reach</div>
      ${rows.map((r) => `<div style="display:flex">${r.map((c) => `<span>${c}</span>`).join("")}</div>`).join("")}</div>`), table);
    await v.getByRole("button", { name: "Hide ad analysis" }).first().click(); await v.getByRole("button", { name: "Show ad analysis" }).first().click();
    await v.getByRole("button", { name: "Full ad insights" }).click(); await v.getByRole("tab", { name: "Location" }).click();
    const euText = await v.locator("dialog[open]").innerText();
    for (const x of ["74,168", "Germany: 5,158, France: 100", "Paris (City)", "21-65+", "only partly read: 5,258 of 74,168"]) assert(euText.includes(x), x + "\n" + euText);
    if (process.argv[4]) await v.screenshot({ path: process.argv[4] });
    await v.keyboard.press("Escape"); await v.getByRole("button", { name: "Show ad analysis" }).first().click();
    await v.getByRole("button", { name: "Full ad insights" }).nth(1).click(); await v.locator("dialog[open]").getByRole("tab", { name: "Location" }).click();
    assert((await v.locator("dialog[open]").innerText()).includes("Only for ads that ran in the EU"), "another ad must not get these numbers");
    await v.close();
    const w = await ctx.newPage(); await w.goto("https://www.facebook.com/ads/library/?live=1");
    const bar = w.locator("#d").getByRole("button", { name: "Show ad analysis" }); await bar.waitFor();
    const top = await bar.boundingBox(), head = await w.locator("#h").boundingBox();
    assert(top.y >= head.y + head.height && top.width > 300, "bar must sit below Meta's header " + JSON.stringify([top, head]));
    // The bar of the card behind the pop-up must not show through its header.
    const covered = await w.evaluate(([x, y]) => document.elementFromPoint(x, y).closest("#h") !== null, [head.x + 200, head.y + 5]);
    assert(covered, "another ad's bar covers Meta's header");
    await w.waitForTimeout(800); // later page changes must not add another
    assert.equal(await bar.count(), 1); assert.equal(await w.locator("#pv").getByRole("button").count(), 0, "no bar inside the ad preview");
    await bar.click(); const small = w.locator("#d .panel"); await small.waitFor();
    assert((await small.boundingBox()).height <= 720 * 0.55 + 30);
    if (process.argv[5]) await w.screenshot({ path: process.argv[5] });
    await w.locator("#d").getByRole("button", { name: "Full ad insights" }).click({ timeout: 3000 });
    const box2 = w.locator("dialog[open]"), tab = async (t) => { await box2.getByRole("tab", { name: t }).click(); return box2.innerText(); };
    const perf = await tab("Performance"), aud = await tab("Audience"), camp = await tab("Campaign"), shop = await tab("Store"), place = await tab("Location");
    // 74,168 people * 2 views = 1,48,336 views; at EUR 5 per 1,000 = EUR 742
    for (const x of ["Reach in the EU\n74,168\nReal, from Meta", "148,336", "At least 74,168", "€742", "Estimates, not from Meta"]) assert(perf.includes(x), x + "\n" + perf);
    assert(!perf.includes("₹") && !/€0 to/.test(perf), perf);
    assert(aud.includes("Students") && aud.includes("Government job seekers") && aud.includes("Jaipur") && aud.includes("Rajasthan (from places named)"), aud);
    assert(camp.includes("Hinglish") && camp.includes("opens WhatsApp"), camp);
    assert(shop.includes("Opens a WhatsApp chat") && !shop.includes("metastatus"), shop);
    assert(place.includes("Germany") && !/filter\)/i.test(place) && place.includes("add up to more"), place);
    await box2.getByRole("tab", { name: "Performance" }).click();
    if (process.argv[6]) await w.screenshot({ path: process.argv[6] });
    await w.close();
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.set({ "eu:555555555": { data: { reach: 5000, read: 0, countries: [], ages: [], genders: [], included: [], excluded: [] } } }));
    const t = await ctx.newPage(); await t.goto("https://www.facebook.com/ads/library/?live=1");
    await t.evaluate(() => document.getElementById("d").remove());
    await t.getByRole("button", { name: "Show ad analysis" }).click(); await t.getByText("Under €1 to €").first().waitFor(); await t.close();
    await insights(0, "Store"); await drawer.getByRole("button", { name: "Check website" }).click();
    await drawer.getByText(/couldn't be reached|didn't return/).waitFor(); await p.keyboard.press("Escape"); // shop.example doesn't exist: a clear message, no hang
    await p.evaluate((h) => document.getElementById("grid").insertAdjacentHTML("beforeend", h), card("444444444", "Started running on 5 Dec 2026"));
    await p.getByRole("button", { name: "Show ad analysis" }).waitFor();
    assert.equal(await p.getByRole("button", { name: /(Show|Hide) ad analysis/ }).count(), 4);
    // Facebook wiping the bar must bring it back once, not leave a gap or a duplicate.
    await p.evaluate(() => { document.querySelector(".c").firstElementChild.remove(); });
    await p.waitForTimeout(700);
    assert.equal(await p.getByRole("button", { name: /(Show|Hide) ad analysis/ }).count(), 4);
    // Card 1 got EU details above. Without them it goes back to rupee estimates.
    await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.remove("eu:111111111"));
    // Card 1 was closed when its bar was wiped above; open it again.
    await p.getByRole("button", { name: "Show ad analysis" }).first().click();
    await insights(0, "Performance"); await drawer.getByText("Change numbers").click();
    await drawer.getByLabel(/blank = automatic/).fill("");
    await insights(0, "Campaign"); await drawer.getByRole("button", { name: /Compare this brand/ }).click();
    await drawer.getByText("111111111 (this ad): 60 days, 3 copies. Likely winner").waitFor();
    await insights(0, "Accuracy"); await drawer.getByLabel(/Real total spend/).fill("600000"); await drawer.getByLabel(/Real total spend/).press("Tab");
    await drawer.getByText("Your real spend").waitFor(); assert.equal(await drawer.getByText("Real, you entered").count(), 2); await p.keyboard.press("Escape");
    assert((await p.locator(".panel").first().innerText()).includes("₹10,000"));
    await p.getByRole("button", { name: "Hide ad analysis" }).nth(1).click(); await p.getByRole("button", { name: "Show ad analysis" }).first().click();
    await p.getByText("Tuned on 1 of 5 ads needed to test it").first().waitFor();
    // A political ad shows Meta's range as real. An unreadable layout gives a message, not a dead button.
    const q = await ctx.newPage(); await q.goto("https://www.facebook.com/ads/library/?q=x");
    await q.evaluate((h) => { document.getElementById("grid").innerHTML = h; }, card("666666666", "Started running on Dec 1, 2026", "<div>Estimated audience size: >1M</div><div>Amount spent (INR): ₹50K-₹60K</div><div>Impressions: >1M</div><div>Pension of ₹50 only</div>") + card("777777777", "Lief seit 1. Dezember 2026"));
    await q.getByRole("button", { name: "Show ad analysis" }).nth(1).waitFor(); await q.waitForTimeout(700);
    await q.getByRole("button", { name: "Show ad analysis" }).first().click();
    const pol2 = await q.locator(".panel").innerText();
    for (const x of ["Real range from Meta", "₹50,000 to ₹60,000\nReal, from Meta", "Over 10 L\nReal, from Meta"]) assert(pol2.includes(x), x + "\n" + pol2);
    await q.getByRole("button", { name: "Full ad insights" }).click(); const pd = q.locator("dialog[open]"), polAll = pol2 + await pd.innerText();
    assert(!/sales|orders|revenue|ROAS|price|₹50\b(?!,)/i.test(polAll), polAll); assert.equal(await pd.getByRole("tab", { name: "Store" }).count(), 0);
    await pd.getByRole("tab", { name: "Audience" }).click(); assert((await pd.innerText()).includes("Over 10 L people"));
    await pd.getByRole("tab", { name: "Accuracy" }).click(); assert(/Real ad results loaded: \d/.test(await pd.innerText()));
    const [set] = await Promise.all([ctx.waitForEvent("page"), pd.getByRole("button", { name: "Settings" }).click()]);
    await set.getByText("AdLens settings").waitFor(); await set.close(); await q.keyboard.press("Escape");
    await q.getByRole("button", { name: "Show ad analysis" }).first().click(); await q.getByText("dates couldn't be read").waitFor();
    await q.close();
    const m = await ctx.newPage();
    await m.goto("chrome://extensions");
    const id = await m.evaluate(() => new Promise((r) => chrome.developerPrivate.getExtensionsInfo({}, (x) => r(x[0].id))));
    await m.goto(`chrome-extension://${id}/settings.html`);
    await m.getByText("Saved ads: 1").waitFor();
    const [dl] = await Promise.all([m.waitForEvent("download"), m.click("#export")]);
    assert(fs.readFileSync(await dl.path(), "utf8").includes('"Glow <b>Lab","111111111","Active","2026-08-12","2026-10-10","60","3","42","649","",""'));
    m.on("dialog", (d) => d.accept());
    const load = (text) => m.setInputFiles("#real", { name: "r.json", mimeType: "application/json", buffer: Buffer.from(text) });
    await load("{bad"); await m.getByText("no ad results we can read").waitFor();
    await load(JSON.stringify([...Array.from({ length: 6 }, (_, i) => ({ id: String(900000 + i), days: 10, variants: 1, activeAds: null, spend: 1000, impressions: 20000, clicks: 80, enquiries: 8 })), { id: "<b>", days: 1, spend: 1 }, null]));
    await m.getByText("Loaded 6 ads").waitFor(); await m.getByText("Real ad results: 7").waitFor(); // plus the one typed in the panel
    await p.getByRole("button", { name: "Hide ad analysis" }).nth(1).click(); await p.getByRole("button", { name: "Show ad analysis" }).first().click();
    await p.getByText(/Tuned on 7 ads, typically .*x off on sales ads/).first().waitFor();
    const real = await m.evaluate(async () => (await chrome.storage.local.get("realAds")).realAds["900000"]);
    assert.deepEqual([real.impressions, real.clicks, real.enquiries], [20000, 80, 8]);
    const [copy] = await Promise.all([m.waitForEvent("download"), m.click("#backup")]), kept = fs.readFileSync(await copy.path(), "utf8");
    await m.click("#forget"); await m.getByText("Real ad results: 0").waitFor(); await load(kept); await m.getByText("Real ad results: 7").waitFor(); // a backup loads again
    await m.click("#forget"); await m.getByText("Real ad results: 0").waitFor();
    await m.click("#clear"); await m.getByText("Saved ads: 0").waitFor();
    if (process.argv[7]) await m.screenshot({ path: process.argv[7], fullPage: true });
    await m.click("#wipe"); await m.getByText("Everything was deleted.").waitFor();
    assert.deepEqual(await m.evaluate(() => chrome.storage.local.get()), {});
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
  } finally { await ctx.close(); for (const d of [dir, ext]) fs.rmSync(d, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
