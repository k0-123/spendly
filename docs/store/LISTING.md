# Chrome Web Store listing (draft)

**Name:** not decided. "AdLens" is too close to the existing "Ad Lens for Meta". To rename, change `name` in `manifest.json` and the name in `privacy.html`; the panel, popup and settings follow the manifest.

**Summary** (also `description` in the manifest):
Estimated spend, views and results for an ad you click in the Meta Ad Library. Not affiliated with Meta.

**Category:** Tools

**Description:**

See a quick estimate of what an ad may be spending, right inside the Meta Ad Library.

Click "Show ad analysis" on any ad to see:
- Estimated spend per day, total spend and views, each with a range
- How long it has run, how many copies share the creative, and where it leads
- Countries you've seen it in, and places named in the ad
- Real EU reach, age and gender, when Meta shows them
- Real spend and view ranges on political and social-issue ads, when Meta shows them
- Offers, language and audience clues from the ad's own words
- Which of a brand's ads on the page look like winners

Real or estimated? Every number says which. Meta doesn't publish spend for most ads, so those figures are estimates and can be far off. Enter your own ads' real spend to tune them.

Private by design: no account, no servers and no tracking. Your saved ads and numbers stay in your browser.

Works with Facebook set to English. Not affiliated with or endorsed by Meta.

## Privacy tab

- **Single purpose:** Shows estimated and published facts about an ad the user clicks in the Meta Ad Library.
- **storage:** Keeps the user's saved ads, numbers and settings in the browser.
- **Access to facebook.com/ads/library:** Adds the button to each ad and reads the ad the user clicks. No other Facebook page is used.
- **Optional access to all https sites:** Off by default. Lets "Check website" fetch the clicked ad's landing page to read its published price, reviews and store type. An ad can link to any site, so the list can't be narrowed in advance.
- **Remote code:** None.
- **Data use:** The website text it reads is handled in the browser and never sent to the developer. Read the form's wording and tick what applies. Certify all three statements.
- **Privacy policy:** needs a public web address. Host `apps/extension/privacy.html` and `page.css`.

## Owner's steps

1. Choose the name and check it for trademarks.
2. Register a Chrome Web Store developer account, pay the one-time fee, turn on 2-Step Verification and verify the contact email.
3. Host the privacy policy and paste its link in the dashboard.
4. Take 1 to 5 screenshots at 1280x800 on the live Ad Library.
5. Upload the public zip: `python3 apps/extension/build.py`. Never upload the `-private` one.
