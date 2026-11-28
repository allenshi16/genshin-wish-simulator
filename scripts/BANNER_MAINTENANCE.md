# Banner Data Maintenance

## Update Schedule

Update `banner-schedule.json` when an official wish notice replaces the current phase. Do not fill the next phase from a guessed interval.

## Calendar

Do not invent phase dates. Quote the official notice duration as written. If that line has no timezone label, do not store `startUtc` / `endUtc` and do not convert the clock to UTC.

Verified current phase, from HoYoLAB post 47494924 (“Version 7.2 Event Wishes Notice - Phase II”):

| Version | Phase | Official duration (as written) |
|---------|-------|--------------------------------|
| 7.2 “Hour of Ruin” | Phase II (current) | 2026/11/24 18:00–2026/12/15 14:59 |

Version 7.3 has not been officially announced. Do not add a date, subtitle, Special Program, or lineup for it until an official notice exists.

## Update Checklist

1. Open `banner-schedule.json`
2. Move the finished phase to `banner-history.json` only when its duration and characters come from an official notice
3. Update `phases[0]` with the current phase:
   - `id`, `label`, `version`
   - `durationText` copied from the official notice
   - `wishes[]` for every wish on that notice
   - `upcoming.announced: false` when the next phase has no official notice, with no start date
4. Set `lockedOfficial` to true for an official-notice schedule so the wiki fetcher does not replace it
5. Update `updated` to today's date (YYYY-MM-DD)
6. Run: `node scripts/generate-banner-pages.mjs`
7. Run: `npm run build`
8. Commit and push

## Automation

The GitHub Actions workflow (`.github/workflows/update-banners.yml`) runs weekly on Monday at 06:00 UTC. It attempts to fetch banner data and sends a Feishu notification if data is stale. However, the actual JSON update is manual since no stable free API exists for banner schedules.

## Data Format

```json
{
  "version": "7.2",
  "updated": "2026-11-28",
  "lockedOfficial": true,
  "phases": [
    {
      "id": "7.2-2",
      "label": "Phase II",
      "version": "7.2",
      "durationText": "2026/11/24 18:00–2026/12/15 14:59",
      "wishes": [],
      "upcoming": { "announced": false, "summary": "The next phase has not yet been officially announced." }
    }
  ]
}
```

Leave `startUtc` and `endUtc` unset when the official duration line has no timezone. The page generator then quotes `durationText` and does not render a UTC countdown.
