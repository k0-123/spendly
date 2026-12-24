// Rough estimates. The weights below are hand-picked; a first check on a few small real ads missed by about 5x.
// Replace them with trained ones from packages/model before charging anyone for this.
const Scenario = (() => {
  const FIELDS = [
    ["daily", "Daily spend per ad (₹), blank = automatic", 1e7],
    ["cpm", "CPM: cost per 1,000 views (₹)", 1e5],
    ["ctr", "CTR: clicks per 100 views (%)", 100],
    ["cvr", "Orders per 100 clicks (%)", 100],
    ["frequency", "Times each person sees it", 50],
  ];
  // Round example values. Not measured, not benchmarks; the panel says so.
  const EXAMPLES = { cpm: 100, ctr: 1, cvr: 2, frequency: 2 };
  const valid = (v, max) => Number.isFinite(v) && v > 0 && v <= max;

  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

  // More copies, a longer run and a bigger advertiser each suggest more spend.
  // Covers all copies of the creative together. Null when the run time is unknown.
  function autoPerDay({ days, variants, activeAds }) {
    if (!days) return null;
    return 500 * (variants ?? 1) ** 0.8 * clamp((days / 14) ** 0.3, 0.5, 2)
      * (activeAds ? clamp((activeAds / 20) ** 0.2, 0.6, 2) : 1);
  }

  const quantile = (values, q) => {
    const s = [...values].sort((x, y) => x - y), at = (s.length - 1) * q, i = Math.floor(at);
    return s[i] + ((s[i + 1] ?? s[i]) - s[i]) * (at - i);
  };

  // Learns one correction from ads whose real spend the user entered. With few ads it moves only part way.
  // Until 5 ads are known the range is 10x either way: 3x missed most real ads in a first check.
  // From 5 ads on, `error` is measured by predicting each ad from the others.
  function tune(samples) {
    const logs = samples.filter((s) => valid(s.spend, 1e10) && autoPerDay(s)).map((s) => Math.log(s.spend / s.days / autoPerDay(s)));
    const shift = (v) => quantile(v, 0.5) * v.length / (v.length + 2);
    const n = logs.length;
    if (!n) return { n, scale: 1, factor: 10, error: null };
    if (n < 5) return { n, scale: Math.exp(shift(logs)), factor: 10, error: null };
    const errors = logs.map((v, i) => Math.abs(v - shift(logs.filter((_, j) => j !== i))));
    return { n, scale: Math.exp(shift(logs)), factor: clamp(Math.exp(quantile(errors, 0.8)), 1.3, 10), error: Math.exp(quantile(errors, 0.5)) };
  }

  // Message and lead ads spend and convert differently from sales ads, so each learns only from its own kind.
  const alike = (samples, kind) => samples.filter((s) => !s.kind || s.kind === kind);

  // Typical CPM, CTR and enquiries per 100 clicks from real ads. A rate needs 5 ads that report it.
  function rates(samples) {
    const typical = (list) => (list.length < 5 ? null : +quantile(list, 0.5).toPrecision(3));
    const ads = samples.filter((s) => s.impressions > 0 && s.clicks > 0);
    const found = {
      cpm: typical(ads.map((s) => s.spend / s.impressions * 1000)), ctr: typical(ads.map((s) => s.clicks / s.impressions * 100)),
      enquiryRate: typical(ads.filter((s) => s.enquiries > 0).map((s) => s.enquiries / s.clicks * 100)),
    };
    return Object.fromEntries(Object.entries(found).filter(([k, v]) => valid(v, k === "cpm" ? 1e5 : 100)));
  }

  // Returns null for any result whose inputs are missing.
  function calculate(ad, a, price, scale = 1, realSpend = null) {
    const { days, variants } = ad;
    const ok = Object.fromEntries(FIELDS.map(([k, , max]) => [k, valid(a[k], max)]));
    const auto = autoPerDay(ad);
    const perDay = valid(realSpend, 1e10) && days ? realSpend / days
      : ok.daily ? a.daily * (variants ?? 1) : auto === null ? null : auto * scale;
    const spend = perDay !== null && days ? perDay * days : null;
    const views = spend !== null && ok.cpm ? (spend / a.cpm) * 1000 : null;
    const clicks = views !== null && ok.ctr ? views * (a.ctr / 100) : null;
    const orders = clicks !== null && ok.cvr ? clicks * (a.cvr / 100) : null;
    const revenue = orders !== null && valid(price, 1e8) ? orders * price : null;
    return { perDay, spend, views, clicks, reach: views !== null && ok.frequency ? views / a.frequency : null, orders, revenue,
      cpc: clicks ? spend / clicks : null, cpa: orders ? spend / orders : null, roas: revenue === null ? null : revenue / spend };
  }

  const trim = (n) => String(+n.toFixed(2));
  function indian(n) {
    if (n >= 9999500) return trim(n / 1e7) + " Cr";
    if (n >= 99999.5) return trim(n / 1e5) + " L";
    return Math.round(n).toLocaleString("en-IN");
  }
  return { FIELDS, EXAMPLES, autoPerDay, tune, alike, rates, calculate, indian };
})();
