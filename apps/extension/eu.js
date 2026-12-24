// Reads Meta's own EU numbers from an ad's details, after the user has opened "Transparency by location".
const EuDetails = (() => {
  const AGE = /^(\d{2}-\d{2}|65\+)$/, GENDER = /^(Male|Female|Unknown)$/, NUMBER = /^\d[\d,]*$/;
  const LABEL = /filter|includ|exclud|^location( type)?$|^all location/i; // headings and dropdowns around the table
  const num = (t) => +t.replace(/,/g, "");

  function parse(text) {
    if (!/EU ad (audience|delivery)/i.test(text)) return null;
    const t = text.split(/[\n\t]+/).map((x) => x.trim()).filter(Boolean);
    const rows = [], targets = [];
    for (let i = 0; i < t.length; i++) {
      if (AGE.test(t[i + 1] ?? "") && GENDER.test(t[i + 2] ?? "") && NUMBER.test(t[i + 3] ?? "")) { rows.push([t[i], t[i + 1], t[i + 2], num(t[i + 3])]); i += 3; }
      else if (/^(Included|Excluded)$/.test(t[i + 2] ?? "") && !LABEL.test(t[i]) && !LABEL.test(t[i + 1])) { targets.push([t[i], t[i + 1], t[i + 2]]); i += 2; }
    }
    const after = (name, ok) => { const i = t.findIndex((x, k) => x === name && ok.test(t[k + 1] ?? "")); return i < 0 ? null : t[i + 1]; };
    const total = after("Reach", NUMBER) ?? text.match(/\bReach:?[ \t]+(\d[\d,]*)/)?.[1] ?? null;
    const sum = (k) => {
      const by = {};
      for (const r of rows) by[r[k]] = (by[r[k]] ?? 0) + r[3];
      return Object.entries(by).sort((a, b) => b[1] - a[1]);
    };
    const pick = (kind) => targets.filter((x) => x[2] === kind).map((x) => (x[1] === "Country" ? x[0] : `${x[0]} (${x[1]})`));
    const eu = {
      reach: total === null ? null : num(total), read: rows.reduce((a, r) => a + r[3], 0),
      countries: sum(0), ages: sum(1), genders: sum(2), included: pick("Included"), excluded: pick("Excluded"),
      age: text.match(/(\d{2}\s*[-–]\s*\d{2}\+?)\s*years old/)?.[1] ?? null, gender: after("Gender", /^(All|Male|Female|Men|Women)$/),
    };
    return eu.reach !== null || rows.length || targets.length ? eu : null;
  }

  // Looks only inside a part of the page that holds this one ad, so another ad's numbers can't be picked up.
  function read(id) {
    for (const start of AdExtract.idElements(document.body)) {
      if (![...AdExtract.idsIn(start)].includes(id)) continue;
      for (let n = start; n && n !== document.body && AdExtract.idsIn(n).size === 1; n = n.parentElement) {
        if (/EU ad (audience|delivery)/i.test(n.textContent)) { const eu = parse(n.innerText); if (eu) return eu; }
      }
    }
    return null;
  }
  return { parse, read };
})();
