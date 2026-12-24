// Fetches one landing page, only when the user clicks "Check website" and has allowed website access.
const MAX_BYTES = 3e6;

function allowed(raw) {
  try {
    const { protocol, hostname, port } = new URL(raw);
    return protocol === "https:" && !port && /\.[a-z][a-z0-9-]+$/i.test(hostname) && !/\.(local|internal|lan|home|localhost)$/i.test(hostname);
  } catch { return false; }
}

async function readPage(url) {
  if (!allowed(url)) return { error: "This link can't be checked" };
  if (!(await chrome.permissions.contains({ origins: ["https://*/*"] }))) return { error: "First click the extension's icon, open settings, then \"Allow website checks\"" };
  try {
    const res = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(12000) });
    if (!res.ok || !allowed(res.url) || !/text\/html/.test(res.headers.get("content-type") ?? "")) return { error: "The website didn't return a readable page" };
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let html = "", size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      html += decoder.decode(value, { stream: true });
      if (size > MAX_BYTES) { reader.cancel(); break; }
    }
    return { html };
  } catch { return { error: "The website couldn't be reached" }; }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg?.type === "open-settings") chrome.runtime.openOptionsPage();
  if (msg?.type !== "read-page") return;
  readPage(msg.url).then(reply);
  return true;
});

// A private build may carry the owner's real results in real-results.json. The public code never includes that file.
chrome.runtime.onInstalled.addListener(async () => {
  // Version 0.13.0 could record a wrong country and 0.14.0 a filter label as an EU place. EU details are read again when opened.
  await chrome.storage.local.remove(Object.keys(await chrome.storage.local.get()).filter((k) => /^(seen|eu):/.test(k)));
  try {
    const list = await (await fetch(chrome.runtime.getURL("real-results.json"))).json();
    const { realAds = {} } = await chrome.storage.local.get("realAds");
    for (const { id, ...a } of list) realAds[id] = a;
    await chrome.storage.local.set({ realAds });
  } catch { /* no private file in this build */ }
});
