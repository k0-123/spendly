// Location clues. Countries come from the Ad Library's own country filter; places come from words in the ad or website.
const Places = (() => {
  const COUNTRIES = ["IN", "AE", "SA", "GB", "US", "DE", "CA", "AU"];
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const country = (code) => names.of(code);
  // Longer names first, so "Navi Mumbai" isn't read as "Mumbai".
  const KNOWN = `Navi Mumbai|Greater Noida|New Delhi|Dubai Marina|Downtown Dubai|Business Bay|Palm Jumeirah|Dubai Hills|Jumeirah Village Circle|Abu Dhabi|Ras Al Khaimah|Tamil Nadu|West Bengal|Uttar Pradesh|Madhya Pradesh|Andhra Pradesh|Himachal Pradesh
    |Mumbai|Delhi|Bengaluru|Bangalore|Hyderabad|Chennai|Kolkata|Pune|Ahmedabad|Surat|Jaipur|Lucknow|Kanpur|Nagpur|Indore|Thane|Bhopal|Visakhapatnam|Vizag|Patna|Vadodara|Ghaziabad|Ludhiana|Agra|Nashik|Faridabad|Rajkot|Varanasi|Srinagar|Amritsar|Prayagraj|Ranchi|Coimbatore|Jabalpur|Gwalior|Vijayawada|Jodhpur|Udaipur|Kota|Ajmer|Raipur|Guwahati|Chandigarh|Mohali|Mysuru|Mysore|Gurugram|Gurgaon|Noida|Dehradun|Kochi|Bhubaneswar|Goa
    |Rajasthan|Maharashtra|Gujarat|Karnataka|Kerala|Punjab|Haryana|Bihar|Odisha|Assam|Telangana|Uttarakhand|Jharkhand|Chhattisgarh|Dubai|Sharjah|Ajman|Riyadh|Jeddah|London|Singapore|Mauritius|India|UAE`.split(/\s*\|\s*/);
  const HINDI = { "मुंबई": "Mumbai", "दिल्ली": "Delhi", "जयपुर": "Jaipur", "पुणे": "Pune", "लखनऊ": "Lucknow", "इंदौर": "Indore", "पटना": "Patna", "राजस्थान": "Rajasthan", "दुबई": "Dubai" };
  const WORDS = new RegExp(`(?<![\\p{L}\\p{N}])(${KNOWN.join("|")})(?![\\p{L}\\p{N}])`, "giu");

  const STATE_CITIES = {
    Rajasthan: "Jaipur|Jodhpur|Udaipur|Kota|Ajmer", Maharashtra: "Mumbai|Navi Mumbai|Pune|Nagpur|Thane|Nashik", Delhi: "New Delhi|Delhi", Karnataka: "Bengaluru|Bangalore|Mysuru|Mysore",
    Telangana: "Hyderabad", "Tamil Nadu": "Chennai|Coimbatore", "West Bengal": "Kolkata", Gujarat: "Ahmedabad|Surat|Vadodara|Rajkot", "Uttar Pradesh": "Lucknow|Kanpur|Ghaziabad|Agra|Varanasi|Prayagraj|Noida|Greater Noida",
    "Madhya Pradesh": "Indore|Bhopal|Jabalpur|Gwalior", "Andhra Pradesh": "Visakhapatnam|Vizag|Vijayawada", Bihar: "Patna", Punjab: "Ludhiana|Amritsar|Mohali", Haryana: "Faridabad|Gurugram|Gurgaon", "Jammu and Kashmir": "Srinagar",
    Jharkhand: "Ranchi", Chhattisgarh: "Raipur", Assam: "Guwahati", Chandigarh: "Chandigarh", Uttarakhand: "Dehradun", Kerala: "Kochi", Odisha: "Bhubaneswar", Goa: "Goa", "Himachal Pradesh": "" };
  // The Indian states of the named places. A state named directly counts as itself.
  const statesOf = (places) => [...new Set(places.map((p) => (p in STATE_CITIES ? p : Object.keys(STATE_CITIES).find((s) => STATE_CITIES[s].split("|").includes(p)))).filter(Boolean))];

  function find(text) {
    const byLower = new Map(KNOWN.map((k) => [k.toLowerCase(), k]));
    const found = [...text.matchAll(WORDS)].map((m) => byLower.get(m[1].toLowerCase()));
    for (const [word, name] of Object.entries(HINDI)) if (text.includes(word)) found.push(name);
    const address = text.match(/(?:📍|\b(?:address|location)\s*:)\s*([^\n]{3,80})/iu)?.[1].trim() ?? null;
    return { places: [...new Set(found)].slice(0, 6), address };
  }

  // The country chosen in the Ad Library's own filter. Searching a Library ID ignores that filter, so it proves nothing.
  function filter(search) {
    const q = new URLSearchParams(search), code = q.get("country");
    return /^[A-Z]{2}$/.test(code ?? "") && !q.has("id") && !/^\s*"?\d{5,}"?\s*$/.test(q.get("q") ?? "") ? code : null;
  }
  const link = (advertiser, code) => `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=${code}&q=${encodeURIComponent(`"${advertiser}"`)}&search_type=keyword_exact_phrase`;
  return { statesOf, COUNTRIES, country, find, filter, link };
})();
