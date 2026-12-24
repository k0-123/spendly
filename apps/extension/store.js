// Reads facts a shop publishes in its page's structured data. Anything missing stays null.
const StorePage = (() => {
  const num = (v) => { const n = parseFloat(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };

  function* nodes(value, depth = 0) {
    if (!value || typeof value !== "object" || depth > 12) return;
    if (!Array.isArray(value)) yield value;
    for (const child of Object.values(value)) yield* nodes(child, depth + 1);
  }

  function parse(html) {
    const doc = new DOMParser().parseFromString(html, "text/html"); // scripts don't run
    const meta = (p) => doc.querySelector(`meta[property="${p}"],meta[name="${p}"]`)?.content;
    let price = null, reviews = null;
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      try { data = JSON.parse(script.textContent); } catch { continue; }
      for (const node of nodes(data)) {
        if (!/^Product(Group)?$/.test([].concat(node["@type"]).find((t) => /Product/.test(t)) ?? "")) continue;
        for (const offer of nodes(node.offers)) {
          if (price === null && offer.priceCurrency === "INR") price = num(offer.price ?? offer.lowPrice);
        }
        reviews ??= num(node.aggregateRating?.reviewCount ?? node.aggregateRating?.ratingCount);
      }
    }
    if (price === null && (meta("product:price:currency") ?? meta("og:price:currency")) === "INR") {
      price = num(meta("product:price:amount") ?? meta("og:price:amount"));
    }
    const platform = /cdn\.shopify\.com|Shopify\.theme/.test(html) ? "Shopify" : /woocommerce/i.test(html) ? "WooCommerce"
      : /static\/version\d+\/frontend|Magento_/.test(html) ? "Magento" : null;
    const pixel = /connect\.facebook\.net\/[^"']*fbevents\.js|fbq\(\s*["']init/.test(html) || null;
    return { price, reviews, platform, pixel };
  }
  // The page's title, description and postal address: where a business says it is.
  function about(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const address = [...html.matchAll(/"address(?:Locality|Region)"\s*:\s*"([^"]{2,60})"/g)].map((m) => m[1]);
    return [doc.title, doc.querySelector('meta[name="description"]')?.content, ...address].filter(Boolean).join("\n");
  }
  return { parse, about };
})();
