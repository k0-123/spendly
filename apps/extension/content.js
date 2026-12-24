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

  function panel(ad) {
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
      el("p", "Spend estimate: not available. The model hasn't been tested on real ad data yet.", "note"), button);
    return box;
  }

  function attach(idEl) {
    const id = [...AdExtract.idsIn(idEl)][0], old = bars.get(idEl);
    if (old && old.id === id && old.host.isConnected) return;
    old?.host.remove(); // Facebook redrew the card or reused it for another ad
    const host = el("div"), root = host.attachShadow({ mode: "open" });
    const button = el("button", "Show ad facts", "bar");
    button.setAttribute("aria-expanded", "false");
    root.append(el("style", CSS), button);
    // Nothing on the card is read until this click.
    button.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      const open = root.querySelector(".panel");
      if (open) open.remove(); else root.append(panel(AdExtract.read(AdExtract.cardOf(idEl))));
      button.textContent = open ? "Show ad facts" : "Hide ad facts";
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
