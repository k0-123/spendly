# Build plan: ad-spend insights for the Meta Ad Library

Reference product: https://spendo.in/ (public site read 24 December 2026).

## 1. Summary

Spendo is a paid Chrome extension. It adds an "Actual Spend" button to ads in the Meta Ad Library and shows **modeled estimates** of spend, views, sales and revenue. It is aimed at Indian D2C brands, dropshippers and agencies.

The software is straightforward to build. **The estimate is the hard part.** Store trackers report about 10K users but a rating of about 1.67/5 from 24 ratings, and many reviewers say the numbers don't match their own ad accounts.

Recommendation:

1. Build the same core workflow with our own code, design and name.
2. Compete on accuracy: calibrate against real ad-account data, show ranges, and hide what can't be estimated.
3. Test accuracy **before** building billing (Phase 1 gate). If it fails, sell ad research rather than spend numbers.

## 2. What Spendo does

Labels: **O** = observed on its public site or code, **R** = reported by a third party, **I** = inferred.

| Finding | Label |
|---|---|
| Chrome extension, Google sign-in (`openid`, `email`), click a button on each ad card | O |
| Free: 10 distinct ads in total. Re-opening an ad doesn't use another | O |
| Pro ₹299/month or ₹1,799/year. Business ₹799/month or ₹4,799/year, with 3 logins | O |
| Metrics: day/total spend, views, orders, revenue, ROAS, CTR, CPC, CPM, CPA, engagement, audience, campaign intel, confidence level | O |
| Inputs: run time, variants, CTA, offer, advertiser's ad count, ad language, product price, review count, store platform and catalogue size, Meta Pixel | O |
| Its server reads the landing page | O |
| Stack: static site on Netlify, Supabase database and Edge Functions, Razorpay subscriptions | O |
| Website prices and plan features load from a Supabase function, with a fallback in the page | O |
| Refund within 48 hours of first payment. Cancel inside the extension | O |
| Extension permissions: `storage`, `identity`, optional `downloads`. Runs on facebook.com, calls Supabase | R |
| Sample card: 969 orders × ₹649 = ₹6.29 L. Revenue is orders × page price | O (arithmetic) |
| Sample card: ₹2.16 L for 2.2M views implies a CPM near ₹98 | O (arithmetic) |
| Day spend is close to total ÷ days, so it may not be a separate measurement | I |

**Unknown:** the model's formula and weights, its accuracy, its database design, paying customers and revenue, and the extension's internal screens.

**Not examined, on purpose:** the extension package and its servers. Spendo's terms forbid reverse engineering both. This plan uses public pages only, so our version should be a clean, independent build. `/admin/` and `/checkout/` were skipped because robots.txt disallows them.

## 3. What we can honestly estimate

| Metric | Possible from public data? | Our approach |
|---|---|---|
| Run time, variants, active ads | Yes, visible | Show as facts |
| Price, reviews, store platform | Usually, from the landing page | Show as facts, with the source |
| Spend and views, ads with EU reach | Reasonable | Reach × frequency × CPM, shown as a range |
| Spend and views, India-only ads | Weak. Third-party guides say Meta publishes no reach or spend for ordinary commercial ads outside the EU | Calibrated range, or "not enough data" |
| Orders and revenue | Very weak, errors multiply | Wide range, labelled "scenario" |
| CTR, CPC, CPA | Not visible | Category benchmark, never presented as this ad's result |
| Lookalikes, custom audiences, bid strategy, budget | **No reliable public source** | Leave out |

Leaving out the last row is deliberate. Showing invented targeting data would risk refunds, bad reviews and misleading-advertising complaints. For the same reason, don't use the label "Actual Spend"; use "Estimated spend".

## 4. Scope

**Version 1**

- Estimate panel on each ad card: spend range, views range, confidence, signals used
- Facts panel: run time, variants, price, reviews, store platform
- "Likely scaling" score based on run time, variants and ad count
- Save ads to a board, add notes, export own saved ads to CSV
- Google sign-in, free quota, Pro and Business plans, 3 team seats
- "Report a wrong estimate" button
- Website, legal pages, small admin page

**Later:** advertiser tracking and alerts, revenue scenarios, connection to the user's own Meta ad account, Hindi interface.

**Not planned:** bulk scraping, background crawling of the Ad Library, lookalike/custom-audience claims.

## 5. Architecture

```
Chrome extension (MV3)              Website (static)
  content script: reads the card      landing, pricing, legal
  the user clicked, shows panel       checkout page
  service worker: login, API calls          |
            |                               |
            +----------- HTTPS -------------+
                          |
               Supabase Edge Functions
        auth · quota · estimate · billing · team
              |            |             |
          Postgres    Page reader     Razorpay
          (RLS on)    (sandboxed)     (webhooks)
```

| Part | Choice | Why |
|---|---|---|
| Extension | TypeScript, WXT, Preact, Shadow DOM | Small, and Facebook's CSS can't break the panel |
| Backend | Supabase (Postgres, Auth, Edge Functions) | One service for login, data and API |
| Website | Astro on Netlify | Fast static pages, good for SEO |
| Payments | Razorpay Subscriptions | UPI Autopay, cards, netbanking |
| Model | Python for training, exported as versioned JSON coefficients | API stays simple; each estimate can be traced to a version |
| Errors | Sentry, with ad text and emails removed | Detects breakage when Facebook's page changes |

```
apps/extension    apps/web    supabase/functions    supabase/migrations
packages/shared   (types, plan rules, ₹/lakh/crore formatting)
packages/model    (training, evaluation, exported coefficients)
docs
```

## 6. Extension

1. Detect ad cards using visible text such as "Library ID", not Facebook's generated class names.
2. Add one button to each card. **Read a card only when the user clicks it.**
3. Extract: library ID, start date, status, variants, CTA, ad text, landing URL, advertiser's ad count.
4. Send to `POST /estimate` and show the panel with loading, error, limit-reached and low-confidence states.
5. Keep selectors in one adapter file with saved HTML fixtures. If extraction fails, hide the button and report the failure; never guess missing fields.

Permissions: `storage`, `identity`, the Supabase host, and a content script limited to `facebook.com/ads/library*`. No remote code, as Manifest V3 requires.

Facebook moves between pages without reloading, so test that the script still runs when a user reaches the Ad Library from another Facebook page.

## 7. Backend

| Endpoint | Purpose |
|---|---|
| `GET /plans` | Prices and features, shared by website and extension |
| `GET /me` | Plan, quota left, team |
| `POST /estimate` | Check quota, collect signals, return the estimate |
| `POST /feedback` | Wrong-estimate report |
| `POST /calibration` | Opt-in upload of the user's own Ads Manager CSV |
| `POST /billing/subscribe`, `/billing/cancel` | Razorpay subscription |
| `POST /billing/webhook` | Subscription updates |
| `/boards`, `/team` | Saved ads and seats |

| Table | Main fields |
|---|---|
| `profiles` | id, email, created_at |
| `teams`, `team_members` | owner, member email, status |
| `subscriptions` | team_id, plan, cycle, status, current_period_end, razorpay_subscription_id |
| `ad_views` | user_id, library_id, first_viewed_at; **unique (user_id, library_id)** |
| `ad_snapshots` | library_id, captured_at, signals (JSON) |
| `page_facts` | url_hash, price, currency, reviews, platform, fetched_at |
| `estimates` | library_id, model_version, low, mid, high, confidence, signals_used |
| `calibration_ads` | user_id, consent_at, spend, impressions, purchases, revenue, signals |
| `webhook_events` | event_id (unique), type, processed_at |

Rules:

- Count quota in one database transaction, so parallel clicks can't exceed the limit.
- Enforce plans on the server. Never send locked values to the extension to be blurred.
- Cache page facts for 24 hours and estimates per model version.

**Page reader security.** Users control the URL, so this is the riskiest endpoint. Allow only http/https on standard ports; block private, loopback and cloud-metadata addresses after DNS lookup **and after every redirect**; cap size, time and redirects; send no cookies; rate-limit per user and domain; respect robots.txt. Read JSON-LD and Open Graph data first, then platform-specific parsers.

## 8. Estimation model

**Ads with EU reach**

```
impressions = reach × assumed frequency
spend       = impressions ÷ 1000 × CPM(country, category, month)
```

**Ads without reach**

```
log(daily spend) = base(category) + a·log(days) + b·log(variants)
                 + c·log(active ads) + d·(store signals)
total spend      = daily spend × active days
```

Coefficients must be **learned from real data**, not chosen by hand. Train quantiles so the output is a range.

**Orders and revenue (later):** views × CTR × conversion rate, then × price, with uncertainty carried through every step.

**Where real data comes from**

1. Ads Manager exports from accounts you own or have written permission to use.
2. Opt-in uploads from users, in exchange for extra free ads.
3. Later, read-only connection through Meta's Marketing API, which needs Meta's app review.

**Confidence rules**

| Level | Condition |
|---|---|
| High | EU reach available, or a well-tested category with a narrow range |
| Medium | Calibrated category with most signals present |
| Low | Few signals, shown with a wide range |
| No estimate | Outside the data we have tested |

**Accuracy gate** (proposed targets; test on advertisers not used in training):

- The 80% range contains real spend for at least 75% of ads
- Spearman rank correlation with real **daily** spend is at least 0.5 (total spend is misleading: run time alone scores well)
- Beats a simple baseline (category median × days running)
- At least 300 ads from at least 20 advertisers

Publish the measured accuracy on the website. Spendo's site doesn't, so this is our clearest selling point.

## 9. Plans and billing

Starting proposal, to be tested:

| | Free | Pro | Business |
|---|---|---|---|
| Price | ₹0 | ₹299/month | ₹799/month |
| Ads | 10 distinct | Unlimited, fair use | Unlimited, fair use |
| Estimates and signals | Yes | Yes | Yes |
| Boards and CSV export | – | Yes | Shared |
| Seats | 1 | 1 | 3 |

- Verify the Razorpay webhook signature on the raw body, ignore duplicate events, and handle out-of-order events.
- Grant access from webhook state, not from the browser's success message.
- Cover: failed renewal, cancel at period end, Pro → Business upgrade, refund, expired UPI mandate.
- Run a daily job comparing our subscriptions with Razorpay's.

## 10. Website

Pages: home, pricing, accuracy, FAQ, privacy, terms, refund, contact, checkout.

Spendo's page order works well: hero with sample card, problem, features, signals, audience, steps, pricing, FAQ. Follow the general structure but write original copy and design. Don't reuse its dark violet/lime look, logo, sample card or text.

## 11. Risks to settle first

| Risk | Detail | Action |
|---|---|---|
| **Meta's terms** | Meta prohibits automated data collection without permission. In 2021 it acted against NYU's Ad Observatory browser extension. A click-only design lowers exposure but doesn't remove it | Get a lawyer's opinion before launch; keep the extension user-triggered |
| **Name** | "Spendly" is very close to "Spendo" in the same category, which invites a confusion or passing-off claim | Pick a different public name and run a trademark search |
| **Accuracy** | The main complaint about Spendo | Phase 1 gate |
| **Misleading claims** | Estimates presented as facts | Ranges, "estimated" labels, visible method |
| **Page changes** | Facebook can break extraction at any time | Fixtures, monitoring, server-side off switch |
| **Privacy** | Emails, usage, uploaded ad data | Consent, deletion flow, short retention; review under India's DPDP Act |
| **Chrome Web Store** | Review can reject or remove the extension | Minimal permissions, exact privacy disclosures |
| **Tax** | GST on subscriptions | Confirm with an accountant |

## 12. Build phases

| Phase | Build | Done when |
|---|---|---|
| 0. Decisions | Name, legal opinion, accounts, calibration data | Section 14 answered |
| 1. Accuracy test | Signal extractor, CSV import, first model, report | Accuracy gate passes, or scope changes |
| 2. Foundation | Repo, CI, database, Google login, `/me` | A new user can sign in; users can't read each other's data |
| 3. Core product | Ad card button, page reader, `/estimate`, panel, quota | Works on 50 varied live ads; the 11th new ad is blocked on Free |
| 4. Paid product | Razorpay, plans, boards, export, seats | All billing cases in section 9 pass in test mode |
| 5. Website and admin | Pages in section 10, admin for users, errors and feedback | Prices match the API; mobile and accessibility checks pass |
| 6. Private beta | 20–50 invited users | No critical bugs; wrong-estimate reports reviewed; accuracy rechecked |
| 7. Launch | Web Store listing, live payments, monitoring | Real payment, cancellation and refund each completed once |

Phases 1 and 2 can run in parallel. **Don't start Phase 4 until the Phase 1 gate passes.**

## 13. Testing

- **Unit:** extraction from fixtures, lakh/crore formatting, plan rules, model output
- **Database:** access rules for each role, parallel quota requests
- **Security:** private-IP, redirect and DNS-rebinding attacks on the page reader; forged webhooks
- **End to end:** the built extension in Chromium against saved Ad Library pages
- **Daily live check:** a person opens a few ads and confirms extraction still works
- **Model:** fixed test set; block a release if accuracy drops

## 14. Needed from you

1. **Calibration data:** can you get Ads Manager exports from about 20 advertisers, with permission? This decides whether the plan works.
2. **Public name**, if not Spendly.
3. **Legal opinion** on Meta's terms.
4. **Accounts:** Supabase, Netlify, Razorpay (with KYC), Google Cloud OAuth, Chrome Web Store developer.
5. **Market:** India only, or India plus the EU, where estimates should be stronger.

## 15. Sources

- Spendo: [home](https://spendo.in/), [terms](https://spendo.in/terms), [privacy](https://spendo.in/privacy), [refunds](https://spendo.in/refund)
- Users, rating, permissions (search summaries, pages not opened directly): [chrome-stats](https://chrome-stats.com/d/difnefkmpkamohpcfofhlmaddiebhhdp), [Socket](https://socket.dev/chrome/package/difnefkmpkamohpcfofhlmaddiebhhdp), [Extpose](https://extpose.com/ext/difnefkmpkamohpcfofhlmaddiebhhdp)
- Meta (search summaries): [Automated Data Collection terms](https://developers.facebook.com/docs/development/terms-and-policies/automated-data-collection/), [NYU Ad Observatory statement](https://about.fb.com/news/2021/08/research-cannot-be-the-justification-for-compromising-peoples-privacy)
- Ad Library API limits (third party): [ShortsIntel guide](https://www.shortsintel.com/guides/meta-ad-library-api)
