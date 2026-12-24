// Arithmetic on the user's own assumptions. Not a measurement and not a trained model.
const Scenario = (() => {
  const FIELDS = [
    ["daily", "Daily spend per ad (₹)", 1e7],
    ["cpm", "CPM: cost per 1,000 views (₹)", 1e5],
    ["ctr", "CTR: clicks per 100 views (%)", 100],
    ["cvr", "Orders per 100 clicks (%)", 100],
  ];
  // Round example values so results show at once. Not measured, not benchmarks; the panel says so.
  const EXAMPLES = { daily: 500, cpm: 100, ctr: 1, cvr: 2 };
  const valid = (v, max) => Number.isFinite(v) && v > 0 && v <= max;

  // Returns null for any result whose inputs are missing.
  function calculate({ days, variants }, a, price) {
    const ok = Object.fromEntries(FIELDS.map(([k, , max]) => [k, valid(a[k], max)]));
    const perDay = ok.daily ? a.daily * (variants ?? 1) : null;
    const spend = perDay !== null && days ? perDay * days : null;
    const views = spend !== null && ok.cpm ? (spend / a.cpm) * 1000 : null;
    const clicks = views !== null && ok.ctr ? views * (a.ctr / 100) : null;
    const orders = clicks !== null && ok.cvr ? clicks * (a.cvr / 100) : null;
    const revenue = orders !== null && valid(price, 1e8) ? orders * price : null;
    return { perDay, spend, views, clicks, orders, revenue,
      cpc: clicks ? spend / clicks : null, cpa: orders ? spend / orders : null, roas: revenue === null ? null : revenue / spend };
  }

  const trim = (n) => String(+n.toFixed(2));
  function indian(n) {
    if (n >= 9999500) return trim(n / 1e7) + " Cr";
    if (n >= 99999.5) return trim(n / 1e5) + " L";
    return Math.round(n).toLocaleString("en-IN");
  }
  return { FIELDS, EXAMPLES, calculate, indian };
})();
