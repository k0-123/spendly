const COLUMNS = ["advertiser", "id", "status", "start", "end", "days", "variants", "activeAds", "price", "reviews", "platform", "url", "savedAt"];
const $ = (id) => document.getElementById(id);
// A leading apostrophe stops spreadsheets from running ad text as a formula.
const cell = (v) => {
  const s = String(v ?? "");
  return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};
const saved = async () => Object.entries(await chrome.storage.local.get()).filter(([k]) => k.startsWith("ad:"));

async function render() {
  const ads = (await saved()).map(([, ad]) => ad);
  $("count").textContent = `Saved ads: ${ads.length}`;
  $("list").replaceChildren(...ads.map((ad) => Object.assign(document.createElement("li"), {
    textContent: `${ad.advertiser ?? "Unknown advertiser"}: ${ad.days ?? "?"} days`,
  })));
  $("export").disabled = $("clear").disabled = !ads.length;
}
$("export").addEventListener("click", async () => {
  const rows = [COLUMNS.join(","), ...(await saved()).map(([, ad]) => COLUMNS.map((c) => cell(ad[c])).join(","))];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.join("\r\n")], { type: "text/csv" }));
  a.download = "saved-ads.csv";
  a.click();
});
$("clear").addEventListener("click", async () => {
  if (!confirm("Delete all saved ads?")) return;
  await chrome.storage.local.remove(Object.keys(await chrome.storage.local.get()).filter((k) => /^(ad|country|eu):/.test(k)));
  render();
});
async function renderReal() {
  const n = Object.keys((await chrome.storage.local.get("realAds")).realAds ?? {}).length;
  $("realCount").textContent = `Real ad results: ${n}`;
  $("forget").disabled = $("backup").disabled = !n;
}
$("real").addEventListener("change", async () => {
  const file = $("real").files[0];
  if (!file) return;
  try {
    if (file.size > 1e6) throw 0;
    const num = (v) => (Number.isFinite(v) && v > 0 && v <= 1e10 ? v : null);
    const ads = JSON.parse(await file.text()).filter((a) => /^\d{5,25}$/.test(a?.id) && num(a.days) && num(a.spend));
    if (!ads.length) throw 0;
    const { realAds = {} } = await chrome.storage.local.get("realAds");
    for (const a of ads) realAds[a.id] = { days: a.days, variants: num(a.variants), activeAds: num(a.activeAds), spend: a.spend, kind: /^(contact|sales|other)$/.test(a.kind) ? a.kind : null,
      impressions: num(a.impressions), clicks: num(a.clicks), enquiries: num(a.enquiries) };
    await chrome.storage.local.set({ realAds });
    $("realStatus").textContent = `Loaded ${ads.length} ads. Reopen the ad panel to use them.`;
  } catch {
    $("realStatus").textContent = "That file has no ad results we can read.";
  }
  $("real").value = "";
  renderReal();
});
// The copy can be loaded again with "Load real results file".
$("backup").addEventListener("click", async () => {
  const { realAds = {} } = await chrome.storage.local.get("realAds");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.entries(realAds).map(([id, r]) => ({ id, ...r })), null, 1)], { type: "application/json" }));
  a.download = "real-results.json";
  a.click();
});
$("forget").addEventListener("click", async () => {
  if (!confirm("Remove all real ad results?")) return;
  await chrome.storage.local.remove("realAds");
  $("realStatus").textContent = "Removed.";
  renderReal();
});
renderReal();
const SITES = { origins: ["https://*/*"] };
const showAccess = async () => { const on = await chrome.permissions.contains(SITES); $("access").hidden = on; $("accessOn").hidden = !on; };
$("deny").addEventListener("click", async () => { await chrome.permissions.remove(SITES); showAccess(); });
$("allow").addEventListener("click", async () => { await chrome.permissions.request(SITES); showAccess(); });
showAccess();
$("reset").addEventListener("click", async () => {
  await chrome.storage.local.remove(["assumptions", "assumptionsEu"]);
  $("realStatus").textContent = "Numbers reset. Reopen the ad panel to see them.";
});
$("wipe").addEventListener("click", async () => {
  if (!confirm("Delete everything stored by this extension? This can't be undone.")) return;
  await chrome.storage.local.clear();
  $("realStatus").textContent = "Everything was deleted.";
  render(); renderReal();
});
const { name, version } = chrome.runtime.getManifest();
$("brand").textContent = name; $("version").textContent = version;
render();
