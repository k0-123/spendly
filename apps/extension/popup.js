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
  await chrome.storage.local.remove((await saved()).map(([k]) => k));
  render();
});
const SITES = { origins: ["https://*/*"] };
const showAccess = async () => { $("access").hidden = await chrome.permissions.contains(SITES); };
$("allow").addEventListener("click", async () => { await chrome.permissions.request(SITES); showAccess(); });
showAccess();
render();
