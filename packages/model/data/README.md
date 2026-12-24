# Private calibration data

Everything here except this file is ignored by git. Only add accounts you own or have written permission to use.

1. `exports/<advertiser>.csv`: Ads Manager, **Ads** tab, date range **Maximum**, columns *Ad name*, *Amount spent (INR)*, *Impressions*. One file per advertiser. Ad names must be unique within a file.
2. `signals.csv`: one row per ad, holding what the public Ad Library shows:

```
advertiser,ad_name,category,start_date,end_date,variants,active_ads
glowlab,Serum video 1,beauty,2026-08-12,2026-10-10,3,42
```

`advertiser` matches the export's file name. For an ad still running, set `end_date` to the export date.

## Political ads

Meta publishes spend and view ranges for political and social-issue ads through its official Ad Library API. With a token in `META_AD_LIBRARY_TOKEN`, run `python political.py fetch IN`, then `python political.py test IN`. Check Meta's API terms before using the results in a paid product.

Getting a token (menu names can change):

1. Confirm your identity and location at https://www.facebook.com/ID.
2. Sign up at https://developers.facebook.com with **Get started**.
3. Open https://www.facebook.com/ads/library/api, choose **Access the API**, then **My Apps > Create App**.
4. In the Graph API Explorer, pick the app, choose **User Token** and generate a token. It lasts a few hours at most.
5. Optional: open the token in the Access Token Debugger and choose **Extend Access Token** for about 60 days.

Never put the token in a file, a commit or a chat.
