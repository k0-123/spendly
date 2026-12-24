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

  // The card is the largest ancestor that still holds exactly one Library ID.
  function cardOf(el) {
    let card = el;
    while (card.parentElement && !card.parentElement.matches("body,main,[role=main]") && idsIn(card.parentElement).size === 1) {
      card = card.parentElement;
    }
    return card;
  }

  // Where the bar goes: just above the card's rounded white box, or first inside the card.
  function placeOnTop(host, idEl) {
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

  function landingUrl(card) {
    for (const a of card.querySelectorAll("a[href]")) {
      let url;
      try { url = new URL(a.href); } catch { continue; }
      if (/(^|\.)facebook\.com$/.test(url.hostname) && url.pathname === "/l.php") {
        try { url = new URL(url.searchParams.get("u")); } catch { continue; }
      }
      if (/^https?:$/.test(url.protocol) && !/(^|\.)(facebook|instagram|fb|meta)\.(com|me)$/.test(url.hostname)) {
        return url.origin + url.pathname;
      }
    }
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

  function read(card, now = Date.now()) {
    const text = card.innerText;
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
      url: landingUrl(card),
      creative: creativeUrl(card),
      format: card.querySelector("video") ? "Video" : creativeUrl(card) ? "Image" : null,
      text,
    };
  }

  return { idElements, cardOf, placeOnTop, read, idsIn };
})();
