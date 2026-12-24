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
    .tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0 0 10px; }
    .tile { padding: 8px 10px; border-radius: 6px; background: #eef5f1; } .tile b { display: block; font-size: 17px; }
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

  function scenario(ad, saved) {
    const assumptions = { ...Scenario.EXAMPLES, ...saved };
    const note = el("p", "", "note");
    const box = el("div"), tiles = el("div", "", "tiles"), form = el("details");
    let price = ad.price;
    const draw = () => {
      const examples = Scenario.FIELDS.filter(([k]) => !(k in saved)).length;
      note.textContent = "What-if result, not this ad's real data. " + (examples
        ? `Using ${examples} example number${examples > 1 ? "s" : ""}. Replace with yours below.` : "Using your numbers.");
      const r = Scenario.calculate(ad, assumptions, price), n = Scenario.indian;
      const show = (v, text) => (v !== null ? text(v) : !ad.days ? "No run dates" : !price ? "Add price" : "Check numbers");
      tiles.replaceChildren(...[
        ["Spend per day", show(r.perDay, (v) => "₹" + n(v))], ["Total spend", show(r.spend, (v) => "₹" + n(v))],
        ["Views", show(r.views, n)], ["Orders", show(r.orders, n)],
        ["Revenue", show(r.revenue, (v) => "₹" + n(v))], ["ROAS", show(r.roas, (v) => v.toFixed(1) + "x")],
      ].map(([k, v]) => { const t = el("div", k, "tile"); t.append(el("b", v)); return t; }));
    };
    const field = (name, value, onChange) => {
      const label = el("label", name), input = el("input");
      Object.assign(input, { type: "number", min: "0", step: "any", value: value ?? "" });
      input.addEventListener("input", () => { onChange(input.value === "" ? null : +input.value); draw(); });
      label.append(input); form.append(label);
    };
    form.append(el("summary", "Your numbers"));
    form.open = !price || Scenario.FIELDS.some(([k]) => !(k in saved));
    for (const [key, name] of Scenario.FIELDS) {
      field(name, assumptions[key], (v) => { 
        assumptions[key] = v;
        if (v === null) delete saved[key]; else saved[key] = v;
        store(saved);
      });
    }
    field("Product price, this ad (₹)", price, (v) => { price = v; });
    draw();
    box.append(note, tiles, form);
    return box;
  }

  function panel(ad, assumptions) {
    const box = el("div", "", "panel"), dl = el("dl");
    const show = (v) => (v === null ? "Not found on this card" : String(v));
    for (const [k, v] of [
      ["Advertiser", show(ad.advertiser)], ["Status", show(ad.status)], ["Started", show(day(ad.start))],
      ["Days running", show(ad.days)], ["Ads with this creative", show(ad.variants)],
      ["Advertiser's ads", ad.activeAds === null ? "Open the advertiser's page to see this" : String(ad.activeAds)],
      ["Landing page", show(ad.url)],
    ]) dl.append(el("dt", k), el("dd", v));
    const s = signs(ad);
    const button = el("button", "Save ad");
    button.addEventListener("click", () => save(ad, button));
    box.append(dl,
      el("p", s.known ? `Scaling signs: ${s.met.length} of ${s.known}${s.met.length ? " (" + s.met.join(", ") + ")" : ""}` : "Scaling signs: not enough data"),
      button);
    box.prepend(scenario(ad, assumptions));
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
