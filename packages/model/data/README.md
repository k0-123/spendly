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
