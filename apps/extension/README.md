# AdLens

1. Unzip this folder.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder containing `manifest.json`.
4. Open https://www.facebook.com/ads/library/ with Facebook set to English, and search for a brand.
5. Click **Show ad analysis** on an ad. Saved ads are in the extension's settings.

Shows facts read from the ad card you click. Spend is a **rough guess** from run time, number of copies and advertiser size. The weights are hand-picked and missed by about 5x on a first check of a few small real ads, so don't make money decisions from it. Views, clicks, orders and revenue build on that guess using example rates (₹100 CPM, 1% CTR, 2% orders per click) that you can change.

**Location:** countries are the Ad Library country filters this ad was seen under. The extension never searches other countries by itself: you open each check, which searches the advertiser's name. Searching a Library ID ignores Meta's country filter, so it is never counted. Ads with EU reach use it for views and show cost in euros, from an example CPM. EU reach, age and gender are read from *See ad details* when you have opened *Transparency by location*. Cities come from the ad's or website's words, not its targeting.

**Load real results:** settings accept a JSON list of `{"id", "days", "variants", "activeAds", "spend"}`, one entry per ad with its lifetime spend. Add `impressions`, `clicks` (link clicks) and `enquiries` to at least 5 ads and typical CPM, CTR and enquiry rates replace the examples. Numbers you type always win. Add `kind` (`contact`, `sales` or `other`) so message ads and sales ads don't tune each other. It stays in your browser. *Remove real results* undoes it.

**Improve accuracy:** open your own ads in the Ad Library and enter their lifetime spend from Ads Manager under *Is this your ad?*. From 5 ads on, the panel shows how far off it typically is, measured on ads it wasn't tuned with. Use ads from several advertisers if you can: tuning on one brand may not suit others.

**Full ad insights** lists clues from the ad itself: likely goal, stage, offer, language and who it speaks to. **Audience ideas to test** are suggestions from the ad's words, not the advertiser's targeting. **Compare** ranks the brand's ads loaded on the page by run time and copies.

**Check website** opens the ad's landing page in the background, only when clicked, to read published price, reviews and store type. Turn it on once: extension icon → settings → **Allow website checks**.

Saved ads and your numbers stay in your browser.
If no button appears, refresh the page.

## Developing

- Test: `node test/run.cjs` (needs Playwright). It uses a made-up page, so also check the live Ad Library before a release.
- Build: `python3 build.py` makes the public zip in `dist/`. `--private file.json` adds real results for your own use only.
- Release: raise `version` in `manifest.json` and add it to `CHANGELOG.md`.
