// Everything that depends on Facebook's page lives here. Uses visible English text, not class names.
// A value that can't be read is null; it is never guessed.
const AdExtract = (() => {
  const ID = /Library ID:?\s*(\d{6,})/g;
  const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  const DATE = "(?:\\d{1,2} [A-Z][a-z]{2,8},? \\d{4}|[A-Z][a-z]{2,8} \\d{1,2}, \\d{4})";
  const DAY = 86400000;

  const idsIn = (el) => new Set([...el.textContent.matchAll(ID)].map((m) => m[1]));

  function idElements(root) {
    const found = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (/Library ID/.test(walker.currentNode.data)) {
        const el = walker.currentNode.parentElement;
        if (el && !el.closest("script,style") && idsIn(el).size === 1) found.push(el);
      }
    }
    return found;
  }

  const META = /(^|\.)(facebook|instagram|fb|meta|metastatus|messenger|whatsapp|threads|oculus)\.(com|me|net)$/;
  const CHATS = [["WhatsApp", /^(wa\.me|(api|web|chat)\.whatsapp\.com)\//], ["Messenger", /^(m\.me|(www\.)?messenger\.com\/t)\//], ["Instagram DM", /^(ig\.me\/m|(www\.)?instagram\.com\/direct)\//]];
  const chatOf = (url) => CHATS.find(([, re]) => re.test(url.replace(/^https?:\/\//, "")))?.[0] ?? null;
  // The page's own search box, menus and footer are never part of an ad, even when only one ad is listed.
  const pageParts = (el) => el.querySelector('input,nav,header,footer,[role=navigation],[role=banner],[role=contentinfo],a[href*="metastatus.com"]');

  // The card is the largest ancestor that still holds exactly one Library ID.
  function cardOf(el) {
    let card = el;
    while (card.parentElement && !card.parentElement.matches("body,main,[role=main]") && idsIn(card.parentElement).size === 1
      && !card.matches("[role=dialog]") && !pageParts(card.parentElement)) {
      card = card.parentElement;
    }
    return card;
  }

  const detailOf = (idEl) => idEl.closest("[role=dialog]");

  // Details name the ad's ID twice: beside its status and inside the preview. Only the first kind gets a bar.
  function barSpots(root) {
    const all = idElements(root), groups = new Map();
    const besideStatus = (e) => {
      for (let n = e; n && n !== detailOf(e); n = n.parentElement) {
        if (/Sponsored/.test(n.textContent)) return false;
        if (/(Active|Inactive)/.test(n.textContent)) return true;
      }
      return false;
    };
    for (const e of all) {
      const d = detailOf(e);
      if (!d) continue;
      if (!groups.has(d)) groups.set(d, new Map());
      const byId = groups.get(d), id = [...idsIn(e)][0];
      if (!byId.has(id) || (!besideStatus(byId.get(id)) && besideStatus(e))) byId.set(id, e);
    }
    const use = (e) => !detailOf(e) || groups.get(detailOf(e)).get([...idsIn(e)][0]) === e;
    return { use: all.filter(use), skip: all.filter((e) => !use(e)) };
  }

  // In "See ad details" the bar goes in the scrolling content, so it can't cover Meta's header.
  function placeInDetail(host, idEl, detail) {
    const scrolls = (el) => /auto|scroll/.test(getComputedStyle(el).overflowY);
    let scroller = idEl;
    while (scroller !== detail && !scrolls(scroller)) scroller = scroller.parentElement;
    if (!scrolls(scroller)) {
      const inner = [...detail.querySelectorAll("div")].find(scrolls);
      if (inner) return inner.prepend(host);
    }
    let line = idEl;
    const inRow = (css) => css.display.startsWith("inline") || (css.display.includes("flex") && css.flexDirection.startsWith("row"));
    while (line.parentElement !== detail && line.parentElement !== scroller && inRow(getComputedStyle(line.parentElement))) line = line.parentElement;
    line.before(host);
  }

  // Where the bar goes on a card: just above the card's rounded white box, or first inside the card.
  function placeOnTop(host, idEl) {
    const detail = detailOf(idEl);
    if (detail) return placeInDetail(host, idEl, detail);
    const card = cardOf(idEl);
    let box = null;
    for (let el = idEl.parentElement; el && card.contains(el); el = el.parentElement) {
      const css = getComputedStyle(el);
      if (parseFloat(css.borderTopLeftRadius) > 0 || css.boxShadow !== "none") box = el;
    }
    if (!box) return card.prepend(host);
    const parent = getComputedStyle(box.parentElement);
    const sideBySide = parent.display.includes("grid") || (parent.display.includes("flex") && parent.flexDirection.startsWith("row"));
    if (box === card || sideBySide) box.prepend(host); else box.before(host);
  }

  function parseDate(text) {
    const month = MONTHS.indexOf((text.match(/[A-Za-z]{3}/) || [""])[0].toLowerCase());
    const day = text.match(/\b\d{1,2}\b/), year = text.match(/\b\d{4}\b/);
    return month < 0 || !day || !year ? null : Date.UTC(+year[0], month, +day[0]);
  }

  // The website the ad opens, else its chat link. Meta's own links (help, status, profile) are skipped.
  function landingUrl(card) {
    let chat = null;
    for (const a of card.querySelectorAll("a[href]")) {
      let url;
      try { url = new URL(a.href); } catch { continue; }
      if (/(^|\.)facebook\.com$/.test(url.hostname) && url.pathname === "/l.php") {
        try { url = new URL(url.searchParams.get("u")); } catch { continue; }
      }
      if (!/^https?:$/.test(url.protocol)) continue;
      const link = url.origin + url.pathname;
      if (chatOf(link)) chat ??= link;
      else if (!META.test(url.hostname)) return link;
    }
    return chat;
  }

  // The chat app the ad opens, from its link, or from a button or address line when there is no website link.
  function channel(url, text) {
    if (url) return chatOf(url);
    if (/^\s*((send |chat on |open )?whatsapp( message)?|api\.whatsapp\.com|wa\.me)\s*$/im.test(text)) return "WhatsApp";
    if (/^\s*((send |chat (on|in) )?messenger( message)?|m\.me|messenger\.com)\s*$/im.test(text)) return "Messenger";
    if (/^\s*(send instagram message|instagram direct|ig\.me)\s*$/im.test(text)) return "Instagram DM";
    return null;
  }

  // The ad's own video or largest image, skipping the small profile picture. Blob videos can't be opened.
  function creativeUrl(card) {
    const video = card.querySelector("video");
    const src = video && (video.currentSrc || video.src);
    if (/^https:/.test(src || "")) return src;
    const image = [...card.querySelectorAll("img")].filter((i) => i.naturalWidth >= 150 && /^https:/.test(i.src))
      .sort((a, b) => b.naturalWidth * b.naturalHeight - a.naturalWidth * a.naturalHeight)[0];
    return image ? image.src : null;
  }

  // "₹1K - ₹1.5K", "<₹100" or ">₹10L" as [low, high]. An open end is null.
  function band(text) {
    const unit = { k: 1e3, m: 1e6, b: 1e9, l: 1e5, lakh: 1e5, cr: 1e7 };
    const parts = [...(text ?? "").matchAll(/([<>≤≥])?\s*[^\d<>≤≥]{0,4}?(\d[\d,]*(?:\.\d+)?)\s*(lakh|cr|k|m|b|l)?\b/gi)]
      .map((x) => [x[1], +x[2].replace(/,/g, "") * (unit[(x[3] ?? "").toLowerCase()] ?? 1)]);
    if (!parts.length) return null;
    const [[mark, a], b] = parts;
    if (/[<≤]/.test(mark ?? "")) return [0, a];
    if (/[>≥]/.test(mark ?? "")) return [a, null];
    return b && b[1] >= a ? [a, b[1]] : null;
  }

  // Meta prints real spend and views, as ranges, on political and social-issue ads only.
  function published(text) {
    const spend = text.match(/Amount spent(?:\s*\(([A-Z]{3})\))?\s*:?\s*([^\n]+)/), views = text.match(/\bImpressions\s*:?\s*([^\n]+)/);
    const range = band(spend?.[2]);
    return range ? { spend: range, views: band(views?.[1]), currency: spend[1] ?? null } : null;
  }

  function read(card, now = Date.now()) {
    const text = card.innerText, url = landingUrl(card);
    const range = text.match(new RegExp(`(${DATE})\\s*[-–]\\s*(${DATE})`));
    const started = text.match(new RegExp(`Started running on (${DATE})`));
    const start = parseDate((range || started || ["", ""])[1]);
    const end = range ? parseDate(range[2]) : start === null ? null : Math.floor(now / DAY) * DAY;
    const variants = text.match(/(\d+) ads? uses? this creative/i);
    const price = text.match(/(?:₹|\bRs\.?|\bINR)\s*(\d[\d,]*(?:\.\d+)?)/i);
    const profile = [...card.querySelectorAll('a[href*="facebook.com/"]')]
      .find((a) => a.innerText.trim() && !/\/(l\.php|ads\/)/.test(a.href));
    // "results" equals the advertiser's ad count only when one advertiser's page is open.
    const onePage = new URLSearchParams(location.search).get("view_all_page_id");
    const results = onePage && document.body.innerText.match(/~?([\d,]+) results?\b/);
    return {
      id: [...idsIn(card)][0],
      advertiser: profile ? profile.innerText.trim().split("\n")[0] : null,
      status: /^\s*Inactive\s*$/m.test(text) ? "Inactive" : /^\s*Active\s*$/m.test(text) ? "Active" : null,
      start, end,
      days: start === null || end === null || end < start ? null : Math.round((end - start) / DAY) + 1,
      variants: variants ? +variants[1] : null,
      activeAds: results ? +results[1].replace(/,/g, "") : null,
      price: price ? +price[1].replace(/,/g, "") : null,
      url, channel: channel(url, text),
      creative: creativeUrl(card),
      format: card.querySelector("video") ? "Video" : creativeUrl(card) ? "Image" : null,
      published: published(text),
      // Political and social-issue ads. Meta prints an audience size on these.
      political: published(text) !== null || /^\s*Estimated audience size/m.test(text),
      audienceSize: band(text.match(/Estimated audience size\s*:?\s*([^\n]+)/)?.[1]),
      text,
    };
  }

  // Details show Meta's own tables and buttons too, so the ad is read from its card behind them when it's there.
  function readFor(idEl) {
    const id = [...idsIn(idEl)][0];
    const card = detailOf(idEl) && idElements(document.body).find((e) => !detailOf(e) && idsIn(e).has(id));
    return read(cardOf(card || idEl));
  }

  return { published, barSpots, readFor, detailOf, idElements, cardOf, placeOnTop, read, idsIn };
})();
