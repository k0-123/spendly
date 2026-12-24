// Clues taken from the ad's own words and dates. Each says what it is based on; none is Meta targeting data.
const Insights = (() => {
  const GOALS = [
    [/^(send whatsapp message|whatsapp|send message|message)$/i, "Messages"],
    [/^(sign up|get quote|apply now|subscribe|get offer details|request time)$/i, "Leads"],
    [/^(shop now|buy now|order now|get offer|view products)$/i, "Sales"],
    [/^(install now|download|play game|use app)$/i, "App installs"],
    [/^(book now|book tickets|call now|get directions|contact us)$/i, "Bookings or calls"],
    [/^(learn more|watch more|see more details|visit website)$/i, "Traffic or awareness"],
  ];
  const SCRIPTS = [["Hindi or Marathi", /[\u0900-\u097F]/g], ["Bengali or Assamese", /[\u0980-\u09FF]/g], ["Punjabi", /[\u0A00-\u0A7F]/g],
    ["Gujarati", /[\u0A80-\u0AFF]/g], ["Odia", /[\u0B00-\u0B7F]/g], ["Tamil", /[\u0B80-\u0BFF]/g], ["Telugu", /[\u0C00-\u0C7F]/g],
    ["Kannada", /[\u0C80-\u0CFF]/g], ["Malayalam", /[\u0D00-\u0D7F]/g], ["Urdu or Arabic", /[\u0600-\u06FF]/g]];
  const AUDIENCES = [["Women", /\b(women|woman|ladies|girls?|bridal|saree|kurti)\b/i], ["Men", /\b(men|mens|men's|gents|beard)\b/i],
    ["Parents", /\b(parents?|moms?|mothers?|baby|babies|kids?|toddlers?)\b/i], ["Students", /\b(students?|exams?|neet|jee|upsc|college)\b/i],
    ["Business owners", /\b(business owners?|founders?|entrepreneurs?|agency|agencies|b2b)\b/i]];
  const OFFERS = [/(?:flat |up ?to |extra )?\d{1,2}% ?(?:off|discount)/i, /buy \d+,? get \d+(?: free)?/i, /free (?:shipping|delivery|gift|trial|sample)s?/i,
    /(?:cash on delivery|\bCOD\b)/i, /(?:limited time|ends (?:today|tonight|soon)|last chance)/i];

  function stage({ status, days, variants }) {
    if (!days) return null;
    if (status === "Inactive") return days < 7 ? `Stopped after ${days} days (often a test that didn't work)` : `Stopped after ${days} days`;
    if (days < 7) return "Likely testing (under 7 days)";
    if (days >= 30 || (days >= 14 && variants >= 3)) return "Likely scaling (long run or many copies)";
    return "Running (7 to 29 days)";
  }

  function read(ad) {
    const text = ad.text ?? "", lines = text.split("\n").map((l) => l.trim());
    const goal = GOALS.find(([re]) => lines.some((l) => re.test(l)));
    const script = SCRIPTS.map(([name, re]) => [name, (text.match(re) || []).length]).sort((a, b) => b[1] - a[1])[0];
    return {
      goal: goal ? goal[1] : null,
      stage: stage(ad),
      offers: OFFERS.map((re) => text.match(re)?.[0]).filter(Boolean),
      language: script[1] >= 10 ? script[0] : /[a-z]{3}/i.test(text) ? "English or Roman script" : null,
      audience: AUDIENCES.filter(([, re]) => re.test(text)).map(([name]) => name),
    };
  }

  // Longest-running and most-copied ads first: the usual public sign of a winner.
  const rank = (ads) => ads.filter((a) => a.days).sort((a, b) => b.days * (b.variants ?? 1) - a.days * (a.variants ?? 1));
  return { read, rank };
})();
