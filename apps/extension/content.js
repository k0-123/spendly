(() => {
  const bars = new WeakMap(); // Library ID element -> { host, id }
  const CSS = `
    :host { all: initial; display: block; margin: 0 0 8px; position: relative; z-index: 1; font: 13px/1.45 system-ui, sans-serif; }
    button { font: 600 13px system-ui, sans-serif; border: 0; border-radius: 6px; padding: 7px 12px; cursor: pointer; background: #0b6e4f; color: #fff; }
    .bar { display: flex; justify-content: space-between; align-items: center; box-sizing: border-box; width: 100%; padding: 12px 16px; border-radius: 8px; font-size: 14px; }
    .bar::after { content: ""; width: 7px; height: 7px; margin-top: -4px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
    .bar[aria-expanded=true]::after { margin-top: 4px; transform: rotate(225deg); }
    :host(.detail) .panel { max-height: 55vh; overflow: auto; }
    button:focus-visible { outline: 3px solid #f5a623; }
    .top { margin: 0; } .warn { padding: 8px 10px; border-radius: 6px; background: #fdf1d8; color: #6b4700; }
    .panel { margin-top: 6px; padding: 12px; border: 1px solid #cfd8d3; border-radius: 8px; background: #fff; color: #17231d; }
    dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0 0 10px; }
    dt { color: #55655c; } dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
    .tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 0 0 10px; }
    .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; font-size: 14px; }
    .pill { padding: 2px 9px; border-radius: 99px; background: #fdf1d8; color: #6b4700; font-size: 12px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 10px; }
    .chip { padding: 3px 9px; border: 1px solid #9dbdad; border-radius: 99px; font-size: 12px; }
    .actions a { align-self: center; color: #0b6e4f; } .actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 8px; } .plain { background: #fff; color: #0b6e4f; box-shadow: inset 0 0 0 1px #0b6e4f; }
    button:disabled { opacity: .5; cursor: default; } .note:empty { display: none; }
    .tile { padding: 7px 9px; border-radius: 6px; background: #eef5f1; font-size: 12px; } .tile b { display: block; font-size: 15px; overflow-wrap: anywhere; } .tile i { font-style: normal; font-size: 11px; display: block; } .real { color: #0b6e4f; font-weight: 700; } .est { color: #7a5200; } .tile small { color: #55655c; font-size: 11px; }
    details { margin: 0 0 12px; } summary { cursor: pointer; font-weight: 600; margin-bottom: 6px; }
    label { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 6px 0; }
    input { width: 90px; font: inherit; padding: 5px 7px; border: 1px solid #8a9a91; border-radius: 5px; background: #fff; color: #17231d; }
    .bar span { margin-left: auto; padding-right: 12px; font-weight: 700; }
    .sales { display: flex; justify-content: space-between; gap: 8px; margin: 0 0 10px; padding: 10px 12px; border-radius: 6px; background: #d9ebe2; font-weight: 600; }
    .open { flex: 1; text-align: left; } .open::after { content: "→"; float: right; }
    dialog { box-sizing: border-box; width: min(480px, 100vw); height: 100dvh; max-height: none; margin: 0 0 0 auto; padding: 20px; border: 0; border-radius: 16px 0 0 16px; background: #fff; color: #17231d; font: 14px/1.5 system-ui, sans-serif; overflow: auto; }
    dialog[open] { animation: slide .2s ease-out; } dialog::backdrop { background: rgb(15 30 23 / .45); }
    @keyframes slide { from { transform: translateX(100%); } } @media (prefers-reduced-motion: reduce) { dialog[open] { animation: none; } }
    dialog h2 { font-size: 20px; margin: 8px 0 8px; overflow-wrap: anywhere; } dialog h3 { font-size: 14px; margin: 16px 0 4px; }
    [role=tablist] { display: flex; flex-wrap: wrap; gap: 4px; margin: 12px 0 16px; padding: 4px; border-radius: 8px; background: #eef5f1; }
    [role=tab] { background: none; color: #17231d; padding: 7px 10px; } [role=tab][aria-selected=true] { background: #0b6e4f; color: #fff; }
    [hidden] { display: none !important; } dialog ol { padding-left: 20px; }
    p { margin: 0 0 10px; } .note { color: #55655c; font-size: 12px; }`;

  const BRAND = chrome.runtime.getManifest().name.replace(" (private)", "");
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

  async function save({ text, ...ad }, button) {
    try {
      await chrome.storage.local.set({ ["ad:" + ad.id]: { ...ad, start: day(ad.start), end: day(ad.end), savedAt: new Date().toISOString() } });
      button.textContent = "Saved";
    } catch {
      button.textContent = "Not saved. Reload the page and try again";
    }
  }

  // After an extension update, storage fails until the page is refreshed. The panel must still open.
  async function load(key = "assumptions") {
    try { return (await chrome.storage.local.get(key))[key] ?? {}; } catch { return {}; }
  }
  async function store(assumptions, key = "assumptions") {
    try { await chrome.storage.local.set({ [key]: assumptions }); } catch { /* used for this panel only */ }
  }

  // Remembers which country filters this ad was seen under, on this computer only.
  async function seenIn(id) {
    const key = "country:" + id, seen = await load(key), code = Places.filter(location.search);
    if (code && !seen[code]) { seen[code] = day(Date.now()); await store(seen, key); }
    return seen;
  }

  // Ads with EU reach use euros and their own saved numbers, so Indian rates and EU rates never mix.
  const EURO = { cpm: 5, ctr: 1, cvr: 2, frequency: 2 }; // round examples, not measured

  // Ads whose country checks the user opened. Finding one in a filtered search is the answer.
  const checking = load("checks");

  function panel(ad, saved, realAds, onTotal, seen, eu) {
    const site = { price: null, reviews: null, platform: null, pixel: null, places: null };
    const euReach = eu?.reach || null, paid = ad.published;
    const middle = (b) => (!b ? null : b[1] === null ? b[0] : b[0] > 0 ? Math.sqrt(b[0] * b[1]) : b[1] / 2);
    const paidSpend = middle(paid?.spend), paidViews = middle(paid?.views);
    const currency = paid?.currency ?? (paid ? "INR" : euReach ? "EUR" : "INR"), sign = { INR: "₹", EUR: "€" }[currency] ?? currency + " ";
    const examplesFor = euReach ? EURO : Scenario.EXAMPLES;
    let price = sign === "₹" && !ad.political ? ad.price : null, priceFrom = price === null ? null : "ad";
    const box = el("div", "", "panel"), head = el("div", "", "head"), pill = el("span", "", "pill");
    const note = el("p", "", "note"), tiles = el("div", "", "tiles"), more = el("div", "", "tiles"), summary = el("div", "", "tiles"), sales = el("div", "", "sales"), chips = el("div", "", "chips");
    const form = el("details"), storeFacts = el("dl"), named = el("dl"), pills = [pill, el("span", "", "pill")], status = el("p", "", "note"), actions = el("div", "", "actions");
    status.setAttribute("role", "status");
    head.append(el("strong", "Spend overview"), pill);

    const found = Insights.read(ad), chat = ad.channel, leads = found.goal === "Leads" && !chat;
    const where = Places.find(ad.text ?? ""), countries = Object.keys(seen);
    const rows = (dl, items, empty) => dl.replaceChildren(...items.flatMap(([k, v]) => [el("dt", k), el("dd", v || empty)]));
    const asksContact = chat !== null || leads || found.goal === "Messages";
    const kind = asksContact ? "contact" : "sales", similar = () => Scenario.alike(Object.values(realAds), kind);
    const { enquiryRate, ...learned } = sign !== "₹" ? {} : Scenario.rates(similar());
    if (asksContact && enquiryRate) learned.cvr = enquiryRate;
    const assumptions = { ...examplesFor, ...learned, ...saved };
    const draw = () => {
      const real = euReach ? null : realAds[ad.id]?.spend ?? null, tuned = euReach ? { n: 0, scale: 1, factor: 10, error: null } : Scenario.tune(similar());
      // With Meta's own EU reach, views and cost start from it instead of from run time.
      const fromReach = euReach && assumptions.frequency > 0 && assumptions.cpm > 0 ? euReach * assumptions.frequency * assumptions.cpm / 1000 : null;
      const used = { ...assumptions, ...(euReach && { daily: null }), ...(paidSpend && paidViews && { cpm: paidSpend / paidViews * 1000 }) };
      const r = Scenario.calculate(ad, used, price, tuned.scale, paidSpend ?? real ?? fromReach);
      const n = sign !== "₹" ? (v) => Math.round(v).toLocaleString("en-IE") : Scenario.indian;
      const auto = paid === null && real === null && (euReach || !assumptions.daily);
      const examples = Object.keys(examplesFor).some((k) => !(k in saved) && !(k in learned));
      for (const p of pills) p.textContent = paid ? "Real range from Meta" : euReach ? "From EU reach. Cost can be 10x off" : real !== null ? "Your real spend" : !auto ? "Your daily spend" : !tuned.n ? "Rough guess, can be 10x off"
        : tuned.error ? `Tuned on ${tuned.n} ads, typically ${tuned.error.toFixed(1)}x off on ${asksContact ? "message" : "sales"} ads` : `Tuned on ${tuned.n} of 5 ads needed to test it`;
      note.textContent = paid ? "Meta publishes spend ranges for political and social-issue ads. Clicks are still estimates." : (euReach ? "Starts from Meta's real EU reach, so it covers the EU only. Cost per 1,000 views is an example in euros until you change it." : auto ? "Guessed from run time, copies and advertiser size." : real !== null ? "Spend is the figure you entered." : "Calculated from your daily spend.")
        + (examples ? " Rates you haven't set or loaded are example numbers." : "")
        + (Object.keys(learned).some((k) => !(k in saved)) ? " Some rates are typical of your loaded ads." : "") + " Not Meta's real figures.";
      const show = (v, text) => (v !== null ? text(v) : !ad.days ? "No run dates" : !price ? "Add price" : "Check numbers");
      const rs = (v) => sign + n(v);
      // Sales stack more guesses on top of spend, so their range is wider.
      const range = (v, text, factor) => (auto && v !== null ? `${v / factor < 0.5 ? "Under " + text(1) : text(v / factor)} to ${text(v * factor)}` : "");
      const band = (b, text) => (b[1] === null ? `Over ${text(b[0])}` : b[0] === 0 ? `Under ${text(b[1])}` : `${text(b[0])} to ${text(b[1])}`);
      const tile = ([k, v, span, isMeta]) => { const t = el("div", k, "tile"), own = !paid && real !== null && /^(Spend per day|Total spend)$/.test(k), meta = isMeta || k === "Reach in the EU";
        t.append(el("b", v), el("i", meta ? "Real, from Meta" : own ? "Real, you entered" : k === "CTR" || (k === "CPM" && !paidViews) ? rateFrom(k.toLowerCase()) : "Estimated", own || meta ? "real" : "est")); if (span) t.append(el("small", span)); return t; };
      const rateFrom = (k) => (k in saved ? "You entered" : k in learned ? "From loaded ads" : "Example");
      const noun = leads ? "leads" : asksContact ? "enquiries" : "orders";
      onTotal(r.spend === null ? "" : `≈ ${rs(r.spend)}`);
      sales.replaceChildren(el("span", asksContact ? `Estimated ${noun}` : "Estimated sales"),
        el("span", r.orders === null ? show(null) : `${n(r.orders)} ${noun}${asksContact ? "" : " · " + show(r.revenue, rs)}`));
      for (const box of [tiles, summary]) box.replaceChildren(...[
        ["Spend per day", show(r.perDay, rs), range(r.perDay, rs, tuned.factor)], paid ? ["Total spend", band(paid.spend, rs), "", true] : ["Total spend", show(r.spend, rs), range(r.spend, rs, tuned.factor)],
        paid?.views ? ["Views", band(paid.views, n), "", true] : ["Views", show(r.views, n), !paid && euReach ? `At least ${n(euReach)}` : range(r.views, n, tuned.factor)],
      ].map(tile));
      more.replaceChildren(...[
        [leads ? "Leads" : asksContact ? "Enquiries" : "Orders", show(r.orders, n), range(r.orders, n, tuned.factor * 2)], ["Revenue", show(r.revenue, rs), range(r.revenue, rs, tuned.factor * 2)], ["ROAS", show(r.roas, (v) => v.toFixed(1) + "x")],
        ["Clicks", show(r.clicks, n), range(r.clicks, n, tuned.factor * 1.3)], euReach ? ["Reach in the EU", n(euReach), ""] : ["Reach (people)", show(r.reach, n), range(r.reach, n, tuned.factor * 1.3)], ["CPM", show(used.cpm || null, rs)], ["CTR", show(assumptions.ctr || null, (v) => v + "%")],
        ["Cost per click", show(r.cpc, (v) => sign + v.toFixed(2))], [leads ? "Cost per lead" : asksContact ? "Cost per enquiry" : "Cost per order", show(r.cpa, rs)],
      ].filter(([k]) => !(asksContact || ad.political) || !/^(Revenue|ROAS)$/.test(k)).filter(([k]) => !ad.political || !/^(Orders|Leads|Enquiries|Cost per (order|lead|enquiry))$/.test(k)).map(tile));
      rows(storeFacts, [["Price", price && `${sign}${price.toLocaleString("en-IN")}${priceFrom ? " from " + priceFrom : ""}`], ["Reviews", site.reviews?.toLocaleString("en-IN")],
        ["Store type", site.platform], ["Meta Pixel", site.pixel && "Yes"], ["Landing page", chat ? `Opens a ${chat} chat, not a website` : ad.url]], "Not found yet");
      const onSite = site.places?.length ? site.places.join(", ") : null;
      rows(named, [["Places", where.places.join(", ")], ["Address", where.address], ["On the website", onSite]], "None found");
      chips.replaceChildren(...[
        countries.length && "Seen in " + countries.map(Places.country).join(", "), where.places.length && "Mentions " + where.places.slice(0, 2).join(", "),
        ad.days && `${ad.days} days running`, ad.variants && `${ad.variants} ads with this creative`,
        ad.activeAds && `${ad.activeAds.toLocaleString("en-IN")} ads by this advertiser`,
        price && priceFrom && `₹${price.toLocaleString("en-IN")} price from ${priceFrom}`,
        site.reviews && `${site.reviews.toLocaleString("en-IN")} reviews on website`,
        site.platform && `${site.platform} store`, site.pixel && "Meta Pixel on website", chat && `${chat} ad`,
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
      if ((euReach && key === "daily") || (ad.political && key === "cvr")) continue;
      field(name.replace("₹", sign), assumptions[key], (v) => {
        assumptions[key] = v;
        if (v === null) delete saved[key]; else saved[key] = v;
        store(saved, euReach ? "assumptionsEu" : "assumptions");
      });
    }
    const priceInput = field(`Product price, this ad (${sign})`, price, (v) => { price = v; priceFrom = null; });
    if (ad.political) priceInput.parentElement.remove();

    const teach = el("div"), teachLabel = el("label", "Real total spend, all copies (₹)"), teachInput = el("input");
    Object.assign(teachInput, { type: "number", min: "0", step: "any", value: realAds[ad.id]?.spend ?? "", disabled: !ad.days });
    teachInput.addEventListener("change", async () => {
      const spend = +teachInput.value, latest = await load("realAds");
      if (spend > 0) latest[ad.id] = { ...latest[ad.id], kind, days: ad.days, variants: ad.variants, activeAds: ad.activeAds, spend }; else delete latest[ad.id];
      for (const k of Object.keys(realAds)) delete realAds[k];
      Object.assign(realAds, latest);
      await store(latest, "realAds");
      draw();
    });
    teachLabel.append(teachInput);
    teach.append(el("h3", "Is this your ad?"),
      el("p", "Enter its lifetime spend from Ads Manager. It tunes the estimates for all other ads and stays in your browser.", "note"), teachLabel);
    if (sign !== "₹" || ad.political) teach.replaceChildren(el("p", "Real spend can't be added for this ad: the estimates learn from rupee ads that sell something.", "note"));
    const ownAds = Object.keys(realAds).length;
    teach.prepend(el("p", ownAds ? `Real ad results loaded: ${ownAds}.` : "No real ad results are loaded, so estimates are rough. Load your results file in Settings, or install your private build.", ownAds ? "note" : "warn"));

    const idl = el("dl"), compare = el("button", "Compare this brand's ads on this page", "plain"), ranking = el("ol");
    rows(idl, [
      ["Likely goal", chat ? `Messages (opens ${chat})` : found.goal && found.goal + " (from the button)"], ["Stage", found.stage], ["Fatigue", found.fatigue ?? "Not applicable"], ...(found.whyStopped ? [["Why it stopped", found.whyStopped]] : []), ["Format", ad.format],
      ["Offer in ad", found.offers.join(", ")], ["Ad language", found.language], ["Speaks to", found.audience.length && found.audience.join(", ") + " (words in the ad)"],
    ], "Not found in the ad");
    const ideas = el("dl"), statesNamed = Places.statesOf(where.places);
    rows(ideas, [
      ["Who", found.audience.join(", ")], ["Area named", where.places.join(", ")], ["Interests", found.interests.join("; ")], ["States", [statesNamed.length && statesNamed.join(", ") + " (from places named)", found.states && found.states + " (from language)"].filter(Boolean).join("; ")],
    ], "No clue in the ad");
    compare.disabled = !ad.advertiser;
    compare.addEventListener("click", () => {
      const ads = Insights.rank(AdExtract.idElements(document.body).map((e) => AdExtract.read(AdExtract.cardOf(e)))
        .filter((a, i, all) => a.advertiser === ad.advertiser && all.findIndex((b) => b.id === a.id) === i));
      ranking.replaceChildren(...ads.slice(0, 5).map((a, i) =>
        el("li", `${a.id}${a.id === ad.id ? " (this ad)" : ""}: ${a.days} days, ${a.variants ?? 1} ${a.variants > 1 ? "copies" : "copy"}${i === 0 && ads.length > 1 ? ". Likely winner" : ""}`)));
      if (!ads.length) ranking.replaceChildren(el("li", "No ads with readable dates"));
    });

    const dl = el("dl"), known = (v) => (v === null ? "Not found on this card" : String(v)), s = signs(ad);
    for (const [k, v] of [
      ["Advertiser", known(ad.advertiser)], ["Status", known(ad.status)], ["Started", known(day(ad.start))],
      ["Days running", known(ad.days)], ["Ads with this creative", known(ad.variants)],
      ["Advertiser's ads", ad.activeAds === null ? "Open the advertiser's page to see this" : String(ad.activeAds)],
    ]) dl.append(el("dt", k), el("dd", v));

    const check = el("button", "Check website"), keep = el("button", "Save ad", "plain");
    check.disabled = !ad.url || chat !== null;
    check.addEventListener("click", async () => {
      check.disabled = true; status.textContent = "Checking website…";
      let res;
      try { res = await chrome.runtime.sendMessage({ type: "read-page", url: ad.url }); } catch { res = { error: "Refresh this page and try again" }; }
      if (res?.html) {
        Object.assign(site, StorePage.parse(res.html), { places: Places.find(StorePage.about(res.html)).places });
        if (sign === "₹" && site.price !== null && (price === null || priceFrom === "ad")) { price = site.price; priceFrom = "website"; priceInput.value = price; }
        status.textContent = Object.values(site).some((v) => v !== null && v.length !== 0) ? "Website checked." : "The website doesn't publish price or review data we can read.";
        draw();
      } else status.textContent = res?.error ?? "The website couldn't be checked";
      check.disabled = false;
    });
    keep.addEventListener("click", () => save({ ...ad, price, reviews: site.reviews, platform: site.platform }, keep));
    const open = el("button", "Full ad insights", "open"), drawer = el("dialog"), close = el("button", "Close", "plain");
    actions.append(open, keep);
    if (ad.creative) actions.append(Object.assign(el("a", "Open image/video"), { href: ad.creative, target: "_blank", rel: "noopener noreferrer" }));

    const signText = s.known ? `Scaling signs: ${s.met.length} of ${s.known}${s.met.length ? " (" + s.met.join(", ") + ")" : ""}` : "Scaling signs: not enough data";
    const tabs = el("div"), panes = [], pane = (name, ...content) => {
      const tab = el("button", name), body = el("div");
      tab.setAttribute("role", "tab"); body.setAttribute("role", "tabpanel"); body.setAttribute("aria-label", name);
      body.append(...content); tabs.append(tab); panes.push({ tab, body });
      tab.addEventListener("click", () => select(tab));
    };
    const select = (chosen) => panes.forEach(({ tab, body }) => {
      const on = tab === chosen;
      tab.setAttribute("aria-selected", String(on)); tab.tabIndex = on ? 0 : -1; body.hidden = !on;
    });
    tabs.setAttribute("role", "tablist");
    tabs.addEventListener("keydown", (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], i = panes.findIndex(({ tab }) => tab === e.target);
      if (!step || i < 0) return;
      const next = panes[(i + step + panes.length) % panes.length].tab;
      select(next); next.focus();
    });
    pane("Performance", more, el("p", euReach ? "Only the EU reach is Meta's figure. CPM and CTR are the same for every EU ad until you change them." : "Estimates, not Meta's figures. CPM and CTR are the same for every ad until you change them.", "note"), form);
    pane("Audience", el("h3", "Audience ideas to test"), el("p", "Suggestions from the ad's words. Not the targeting this advertiser used, which Meta doesn't publish here.", "note"), ideas, ...(ad.audienceSize ? [el("h3", "Audience size"), el("span", "Real, from Meta", "real"), el("p", ad.audienceSize[1] === null ? `Over ${Scenario.indian(ad.audienceSize[0])} people` : `${Scenario.indian(ad.audienceSize[0])} to ${Scenario.indian(ad.audienceSize[1])} people`)] : []));
    const checks = el("div", "", "chips");
    if (ad.advertiser) checks.append(...Places.COUNTRIES.filter((c) => !seen[c]).map((c) => {
      const a = Object.assign(el("a", Places.country(c), "chip"), { href: Places.link(ad.advertiser, c), target: "_blank", rel: "noopener noreferrer" });
      a.addEventListener("click", () => store({ [ad.id]: Date.now() }, "checks"));
      return a;
    }));
    const euBox = el("div"), people = (list, max) => list.slice(0, max).map(([k, v]) => `${k}: ${v.toLocaleString("en-IN")}`).join(", ");
    if (eu) {
      const facts = el("dl"), names = (list) => (list.length > 6 ? `${list.slice(0, 6).join(", ")} and ${list.length - 6} more` : list.join(", "));
      rows(facts, [["Reach in the EU", eu.reach?.toLocaleString("en-IN")], ["Top countries", people(eu.countries, 5)], ["Ages reached", people(eu.ages, 6)], ["Genders reached", people(eu.genders, 3)],
        ["Targeted places", names(eu.included)], ["Excluded places", names(eu.excluded)], ["Targeted age", eu.age], ["Targeted gender", eu.gender]], "Not shown");
      euBox.append(el("span", "Real, from Meta", "real"), facts, el("p", "Meta's country, age and gender rows can add up to more than the total reach.", "note"));
      if (eu.reach && eu.countries.length && eu.read < eu.reach * 0.9) euBox.append(el("p", `Meta's table was only partly read: ${eu.read.toLocaleString("en-IN")} of ${eu.reach.toLocaleString("en-IN")} people.`, "note"));
    } else euBox.append(el("p", "Only for ads that ran in the EU. On the ad, click See ad details, open Transparency by location, then open this panel again.", "note"));
    pane("Location", el("h3", "Countries"), el("span", "Real, from Meta's country filter", "real"),
      el("p", countries.length ? countries.map(Places.country).join(", ") : "Choose one country in the Ad Library filter, then open this ad again."),
      el("p", "Check another country: this searches the advertiser's name there. Scroll to look for the ad. If it appears, it's added here the next time you open it. If it doesn't, that isn't proof it never ran there.", "note"), checks, el("h3", "EU details"), euBox,
      el("h3", "Places named in the ad"), el("span", "From the ad's text, not its targeting", "est"), named,
      el("p", "Meta doesn't publish the city or area an ad targets.", "note"));
    pane("Campaign", el("span", "Our reading of the ad, not from Meta", "est"), idl, el("p", signText), el("p", "Meta doesn't publish an ad's real budget or bid strategy, so they aren't shown.", "note"), compare, ranking, el("h3", "Ad details"), el("span", "Real, from Meta", "real"), dl);
    if (!ad.political) pane("Store", el("p", "Price, reviews and store type are real when they come from the ad or website.", "note"), storeFacts, check, status);
    pane("Accuracy", teach);
    select(panes[0].tab);
    const title = el("div", "", "head");
    const settings = el("button", "Settings", "plain"), side = el("div", "", "actions top");
    settings.addEventListener("click", async () => {
      try { await chrome.runtime.sendMessage({ type: "open-settings" }); } catch { settings.textContent = "Refresh the page first"; }
    });
    side.append(settings, close);
    title.append(el("strong", BRAND), side);
    const facts = el("div", "", "chips");
    facts.append(el("span", "Real, from Meta:", "real"), ...[ad.status === "Active" ? "● Live" : ad.status, ad.days && `${ad.days} days running`, `ID ${ad.id}`].filter(Boolean).map((t) => el("span", t, "chip")));
    if (ad.creative) facts.append(Object.assign(el("a", ad.format === "Video" ? "Open video" : "Open image"), { href: ad.creative, target: "_blank", rel: "noopener noreferrer" }));
    const estimates = el("div", "", "head");
    estimates.append(el("strong", paid ? "Spend and views" : "Estimates, not from Meta"), pills[1]);
    drawer.setAttribute("aria-label", "Full ad insights");
    drawer.append(title, el("h2", ad.advertiser ?? "This ad"), facts, estimates, summary, tabs, ...panes.map((x) => x.body));
    open.addEventListener("click", () => drawer.showModal());
    close.addEventListener("click", () => drawer.close());
    drawer.addEventListener("click", (e) => { if (e.target === drawer && e.clientX < drawer.getBoundingClientRect().left) drawer.close(); });
    drawer.addEventListener("keydown", (e) => e.stopPropagation()); // keep Facebook's shortcuts out of the inputs

    draw();
    const english = /^en/i.test(document.documentElement.lang || "en");
    if (!ad.days) box.append(el("p", english ? "This ad's dates couldn't be read, so spend can't be estimated." : "Set Facebook to English so this ad's dates can be read.", "warn"));
    box.append(head, note, tiles, ...(ad.political ? [] : [sales]), chips, actions, drawer);
    return box;
  }

  function attach(idEl) {
    const id = [...AdExtract.idsIn(idEl)][0], old = bars.get(idEl);
    if (old && old.id === id && old.host.isConnected) return;
    old?.host.remove(); // Facebook redrew the card or reused it for another ad
    const host = el("div", "", AdExtract.detailOf(idEl) ? "detail" : ""), root = host.attachShadow({ mode: "open" });
    const button = el("button", "", "bar"), label = document.createTextNode("Show ad analysis"), total = el("span");
    button.append(label, total);
    button.setAttribute("aria-expanded", "false");
    root.append(el("style", CSS), button);
    // Nothing on the card is read until this click.
    button.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      const open = root.querySelector(".panel");
      if (open) open.remove();
      else try {
        const realAds = await load("realAds"), ad = AdExtract.readFor(idEl), seen = await seenIn(ad.id);
        const euNow = EuDetails.read(ad.id), eu = euNow ?? (await load("eu:" + ad.id)).data ?? null;
        if (euNow) await store({ data: euNow }, "eu:" + ad.id);
        const assumptions = await load(eu?.reach ? "assumptionsEu" : "assumptions");
        if (root.querySelector(".panel")) return; // double click
        root.append(panel(ad, assumptions, realAds, (t) => { total.textContent = t; }, seen, eu));
      } catch {
        // Meta may have changed its page. Say so instead of leaving a dead button.
        root.append(el("div", `${BRAND} couldn't read this ad. Refresh the page and try again. If it keeps happening, Meta may have changed its layout and ${BRAND} needs an update.`, "panel"));
      }
      label.data = open ? "Show ad analysis" : "Hide ad analysis";
      button.setAttribute("aria-expanded", String(!open));
    });
    checking.then((ids) => { if (ids[id]) seenIn(id); });
    AdExtract.placeOnTop(host, idEl);
    // Keeps a card's bar below Facebook's pop-ups, which would otherwise have it painted over their header.
    if (!AdExtract.detailOf(idEl)) host.parentElement.style.isolation = "isolate";
    bars.set(idEl, { host, id });
  }

  let timer = null;
  const scan = () => { timer = null; try { addBars(); } catch { /* tried again on the next page change */ } };
  const addBars = () => { const { use, skip } = AdExtract.barSpots(document.body); skip.forEach((e) => { bars.get(e)?.host.remove(); bars.delete(e); }); use.forEach(attach); };
  new MutationObserver(() => { timer ??= setTimeout(scan, 300); }).observe(document.body, { childList: true, subtree: true });
  scan();
})();
