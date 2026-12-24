(() => {
  const bars = new WeakMap(); // Library ID element -> { host, id }
  const CSS = `
    :host { all: initial; display: block; margin: 0 0 8px; position: relative; z-index: 1; font: 13px/1.45 system-ui, sans-serif; }
    button { font: 600 13px system-ui, sans-serif; border: 0; border-radius: 6px; padding: 7px 12px; cursor: pointer; background: #0b6e4f; color: #fff; }
    .bar { display: flex; justify-content: space-between; align-items: center; box-sizing: border-box; width: 100%; padding: 12px 16px; border-radius: 8px; font-size: 14px; }
    .bar::after { content: ""; width: 7px; height: 7px; margin-top: -4px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
    .bar[aria-expanded=true]::after { margin-top: 4px; transform: rotate(225deg); }
    button:focus-visible { outline: 3px solid #f5a623; }
    .panel { margin-top: 6px; padding: 12px; border: 1px solid #cfd8d3; border-radius: 8px; background: #fff; color: #17231d; }
    dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0 0 10px; }
    dt { color: #55655c; } dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
    .tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 0 0 10px; }
    .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; font-size: 14px; }
    .pill { padding: 2px 9px; border-radius: 99px; background: #fdf1d8; color: #6b4700; font-size: 12px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 10px; }
    .chip { padding: 3px 9px; border: 1px solid #9dbdad; border-radius: 99px; font-size: 12px; }
    .actions { display: flex; gap: 8px; margin: 0 0 8px; } .plain { background: #fff; color: #0b6e4f; box-shadow: inset 0 0 0 1px #0b6e4f; }
    button:disabled { opacity: .5; cursor: default; } .note:empty { display: none; }
    .tile { padding: 7px 9px; border-radius: 6px; background: #eef5f1; font-size: 12px; } .tile b { display: block; font-size: 15px; overflow-wrap: anywhere; }
    details { margin: 0 0 12px; } summary { cursor: pointer; font-weight: 600; margin-bottom: 6px; }
    label { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 6px 0; }
    input { width: 90px; font: inherit; padding: 5px 7px; border: 1px solid #8a9a91; border-radius: 5px; background: #fff; color: #17231d; }
    p { margin: 0 0 10px; } .note { color: #55655c; font-size: 12px; }`;

  const day = (ms) => (ms === null ? null : new Date(ms).toISOString().slice(0, 10));
  const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls ?? "" });

  function signs(ad) {
    const checks = [
      [ad.days, 30, "running 30+ days"],
      [ad.variants, 3, "3+ ads share this creative"],
      [ad.activeAds, 20, "advertiser has 20+ ads"],
    ].filter(([v]) => v !== null);
    return { met: checks.filter(([v, min]) => v >= min).map((c) => c[2]), known: checks.length };
  }

  async function save(ad, button) {
    try {
      await chrome.storage.local.set({ ["ad:" + ad.id]: { ...ad, start: day(ad.start), end: day(ad.end), savedAt: new Date().toISOString() } });
      button.textContent = "Saved";
    } catch {
      button.textContent = "Not saved. Reload the page and try again";
    }
  }

  // After an extension update, storage fails until the page is refreshed. The panel must still open.
  async function load() {
    try { return (await chrome.storage.local.get("assumptions")).assumptions ?? {}; } catch { return {}; }
  }
  async function store(assumptions) {
    try { await chrome.storage.local.set({ assumptions }); } catch { /* used for this panel only */ }
  }

  function panel(ad, saved) {
    const assumptions = { ...Scenario.EXAMPLES, ...saved };
    const site = { price: null, reviews: null, platform: null, pixel: null };
    let price = ad.price, priceFrom = price === null ? null : "ad";
    const box = el("div", "", "panel"), head = el("div", "", "head"), pill = el("span", "", "pill");
    const note = el("p", "", "note"), tiles = el("div", "", "tiles"), chips = el("div", "", "chips");
    const form = el("details"), details = el("details"), status = el("p", "", "note"), actions = el("div", "", "actions");
    status.setAttribute("role", "status");
    head.append(el("strong", "What-if overview"), pill);

    const draw = () => {
      const r = Scenario.calculate(ad, assumptions, price), n = Scenario.indian;
      const examples = Scenario.FIELDS.filter(([k]) => !(k in saved)).length;
      pill.textContent = examples ? `${examples} example number${examples > 1 ? "s" : ""}` : "Your numbers";
      note.textContent = "Calculated from the numbers below, not this ad's real spend or sales.";
      const show = (v, text) => (v !== null ? text(v) : !ad.days ? "No run dates" : !price ? "Add price" : "Check numbers");
      const rs = (v) => "₹" + n(v);
      tiles.replaceChildren(...[
        ["Spend per day", show(r.perDay, rs)], ["Total spend", show(r.spend, rs)], ["Views", show(r.views, n)],
        ["Orders", show(r.orders, n)], ["Revenue", show(r.revenue, rs)], ["ROAS", show(r.roas, (v) => v.toFixed(1) + "x")],
        ["Clicks", show(r.clicks, n)], ["Cost per click", show(r.cpc, (v) => "₹" + v.toFixed(2))], ["Cost per order", show(r.cpa, rs)],
      ].map(([k, v]) => { const t = el("div", k, "tile"); t.append(el("b", v)); return t; }));
      chips.replaceChildren(...[
        ad.days && `${ad.days} days running`, ad.variants && `${ad.variants} ads with this creative`,
        ad.activeAds && `${ad.activeAds.toLocaleString("en-IN")} ads by this advertiser`,
        price && priceFrom && `₹${price.toLocaleString("en-IN")} price from ${priceFrom}`,
        site.reviews && `${site.reviews.toLocaleString("en-IN")} reviews on website`,
        site.platform && `${site.platform} store`, site.pixel && "Meta Pixel on website",
      ].filter(Boolean).map((t) => el("span", t, "chip")));
    };

    const field = (name, value, onChange) => {
      const label = el("label", name), input = el("input");
      Object.assign(input, { type: "number", min: "0", step: "any", value: value ?? "" });
      input.addEventListener("input", () => { onChange(input.value === "" ? null : +input.value); draw(); });
      label.append(input); form.append(label);
      return input;
    };
    form.append(el("summary", "Change numbers"));
    for (const [key, name] of Scenario.FIELDS) {
      field(name, assumptions[key], (v) => {
        assumptions[key] = v;
        if (v === null) delete saved[key]; else saved[key] = v;
        store(saved);
      });
    }
    const priceInput = field("Product price, this ad (₹)", price, (v) => { price = v; priceFrom = null; });

    const dl = el("dl"), known = (v) => (v === null ? "Not found on this card" : String(v)), s = signs(ad);
    for (const [k, v] of [
      ["Advertiser", known(ad.advertiser)], ["Status", known(ad.status)], ["Started", known(day(ad.start))],
      ["Days running", known(ad.days)], ["Ads with this creative", known(ad.variants)],
      ["Advertiser's ads", ad.activeAds === null ? "Open the advertiser's page to see this" : String(ad.activeAds)],
      ["Landing page", known(ad.url)],
    ]) dl.append(el("dt", k), el("dd", v));
    details.append(el("summary", "Ad details"), dl);

    const check = el("button", "Check website"), keep = el("button", "Save ad", "plain");
    check.disabled = !ad.url;
    check.addEventListener("click", async () => {
      check.disabled = true; status.textContent = "Checking website…";
      let res;
      try { res = await chrome.runtime.sendMessage({ type: "read-page", url: ad.url }); } catch { res = { error: "Refresh this page and try again" }; }
      if (res?.html) {
        Object.assign(site, StorePage.parse(res.html));
        if (site.price !== null && (price === null || priceFrom === "ad")) { price = site.price; priceFrom = "website"; priceInput.value = price; }
        status.textContent = Object.values(site).some((v) => v !== null) ? "Website checked." : "The website doesn't publish price or review data we can read.";
        draw();
      } else status.textContent = res?.error ?? "The website couldn't be checked";
      check.disabled = false;
    });
    keep.addEventListener("click", () => save({ ...ad, price, reviews: site.reviews, platform: site.platform }, keep));
    actions.append(check, keep);

    draw();
    box.append(head, note, tiles, chips,
      el("p", s.known ? `Scaling signs: ${s.met.length} of ${s.known}${s.met.length ? " (" + s.met.join(", ") + ")" : ""}` : "Scaling signs: not enough data"),
      actions, status, form, details);
    return box;
  }

  function attach(idEl) {
    const id = [...AdExtract.idsIn(idEl)][0], old = bars.get(idEl);
    if (old && old.id === id && old.host.isConnected) return;
    old?.host.remove(); // Facebook redrew the card or reused it for another ad
    const host = el("div"), root = host.attachShadow({ mode: "open" });
    const button = el("button", "Show ad analysis", "bar");
    button.setAttribute("aria-expanded", "false");
    root.append(el("style", CSS), button);
    // Nothing on the card is read until this click.
    button.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      const open = root.querySelector(".panel");
      if (open) open.remove();
      else {
        const assumptions = await load();
        if (root.querySelector(".panel")) return; // double click
        root.append(panel(AdExtract.read(AdExtract.cardOf(idEl)), assumptions));
      }
      button.textContent = open ? "Show ad analysis" : "Hide ad analysis";
      button.setAttribute("aria-expanded", String(!open));
    });
    AdExtract.placeOnTop(host, idEl);
    bars.set(idEl, { host, id });
  }

  let timer = null;
  const scan = () => { timer = null; AdExtract.idElements(document.body).forEach(attach); };
  new MutationObserver(() => { timer ??= setTimeout(scan, 300); }).observe(document.body, { childList: true, subtree: true });
  scan();
})();
