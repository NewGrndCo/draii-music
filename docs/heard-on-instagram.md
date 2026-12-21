# Heard on Instagram | Artist Node review

Status: local maintenance branch only. No production deployment, database migration, remote push, or Netlify agent run.

## Review

- Admin: Settings â†’ Site layout â†’ Homepage Section Management. Search, add, remove and reorder public tracks; preview and save. The mode and ordered collection are separate from existing section visibility/order and the normal Next Up queue.
- Homepage: the same row component and Music Library button render either mode. The Instagram glyph and manual list only appear in Instagram mode. If none of the saved songs is playable, the homepage safely falls back to Next Up. The existing collapsed/landscape preview shows the first five/six songs respectively. A tap on an Instagram track starts the actual player; the remainder of the curated list feeds the existing queue. Once exhausted the standard queue resumes.
- The database is authoritative. New page loads pick up changes; a foreground open tab rechecks about every minute or when focused. Switching the display setting does not replace the active audio element or its queue.
- Analytics: Admin â†’ Analytics â†’ Homepage section analytics shows observed sessions and conversion, and impressions, selections, native playback starts, and listened seconds by mode. Actual Instagram referrers and explicitly tagged traffic are distinguished. To help attribution when an app hides the referrer, use https://draiirynell.com/?utm_source=instagram. This does not recover hidden referrers for untagged links. Dashboard QR keeps dedicated attribution. Duration measures distinct played audio ranges per playback, not seeking or repeat loops, and may be incomplete if a browser discards the page. Counts are observed browser sessions, not people or fraud-audited measures.

## Release after approval

1. Confirm the deployment connections correspond to the live Artist Node app. Apply the two new SQL migrations, then deploy the updated existing admin-mutate and new homepage-analytics functions. No existing datasets are backfilled, and public browsers cannot write profile settings or read analytics tables.
2. Release the reviewed build. The default stays Next Up. Verify the published player and owner settings, then test a tagged visit and an actual playback on a physical phone. The preview test PIN is not a production credential.
3. If rollback is necessary, switch the owner mode to Next Up, leaving the curated list intact. If a code rollback is needed, revert the code independently; the additive data columns and analytics can remain. Production owner login, real-device playback, and live analytics were not exercised for this review.

## Local checks

TypeScript, production build, PostgreSQL migrations and role boundaries using local PGlite, analytics classification and simulated edge validation, and the existing QR/live-listener regression tests. UI verification uses Chromium/Edge with isolated settings, public track names and artwork, and local preview tones. No real listener data or analytics was collected.

Passed: Chrome-family browser at 320, 390, and 1440 px; preview owner save/reorder and cross-context persistence; guest write refusal; mode flip mid-listen without restarting audio; standard track skip, curated mini-player skip/return, and image ad followed by resuming the curated queue. An isolated browser capture verified all five analytics requests with an Instagram-tagged URL. Existing signup, library, campaign and dashboard smoke checks passed with the geo mock updated to the repository's current endpoint. Live backend, real device and live deployment remain untested.
