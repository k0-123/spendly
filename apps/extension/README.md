# Ad Library Facts (test build)

1. Unzip this folder.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder containing `manifest.json`.
4. Open https://www.facebook.com/ads/library/ with Facebook set to English, and search for a brand.
5. Click **Show ad analysis** on an ad. Saved ads are in the extension's popup.

Shows facts read from the ad card you click. Spend, views, orders and revenue are **what-if results from the numbers in the panel**, not the ad's real data:

Until you enter your own, it uses round example numbers (₹500/day, ₹100 CPM, 1% CTR, 2% orders per click). They are not benchmarks.

- total spend = daily spend per ad × ads with this creative × days running
- views = spend ÷ CPM × 1,000; orders = views × CTR × orders per click; revenue = orders × price

**Check website** opens the ad's landing page in the background, only when clicked, to read published price, reviews and store type. Turn it on once: extension icon → **Allow website checks**.

Saved ads and your numbers stay in your browser.
If no button appears, refresh the page.
