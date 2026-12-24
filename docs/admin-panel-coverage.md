# Admin panel requirements coverage

This audit maps the supplied OTT CMS requirements to the existing application. The goal is to distinguish working Neon-backed operations from unfinished workflows and integrations that need a provider or additional event data.

## Current update

- Added role-based admin access checks in the API. Admin and super admin retain full access; content editors and moderators are restricted by explicit permission grants.
- Added role assignment to the user directory, audit events for role changes, and protection against changing your own role or demoting the last full administrator.
- Added additive migration `db/011_admin_rbac.sql`; existing viewer/admin rows remain valid.
- Added content lifecycle fields for draft, published, scheduled, and archived titles. Public catalog, homepage, recommendations, watchlist, and watch-session access now filter out drafts and archives.
- Draft saves can omit release metadata and playback assets; scheduled and published titles still require complete, validated details.
- Admin-created titles default to published; content editors still default to private drafts. Guests can browse and play published titles without an account, while adult playback requires a signed-in profile that meets the title's age rating.
- Published 18+ titles remain visible in guest catalog/home feeds, but the API withholds their playback URL until a signed-in profile meets the adult age check. The sign-in prompt returns viewers to the selected title.
- Playback links are limited to direct video/HLS files or official YouTube/Vimeo embeds. Arbitrary webpage embeds are rejected and never loaded in the player or upload preview.
- Filtered the admin navigation, command search, quick-add actions, catalog controls, and dashboard requests by the signed-in user's permissions.
- Content editors can create and edit drafts, update existing catalog entries, and manage media. Publishing, scheduling, archiving, editing global taxonomy, catalog deletion, user role changes, and monetization require full admin access unless a full admin explicitly grants that permission.
- Expanded the earlier shell update with grouped navigation, keyboard search, quick add, audit-backed activity, upload progress, profile controls, and a persistent per-admin theme.

## Requirements coverage

| Requirement area | Current implementation | Remaining work |
| --- | --- | --- |
| Admin shell | Grouped collapsible navigation, utility bar, Ctrl/Cmd+K search, quick add, activity from real audit rows, current upload progress, profile menu, dark/light preference, responsive styling. | Notification inbox, mobile-specific navigation review, richer keyboard navigation, skeletons and route-level empty/error states. |
| Dashboard | Real counts for movies, series, published/draft/scheduled/archived titles, registered users, viewers, preview opens, active sessions, and viewing time; period filter and daily activity chart. | Comparison periods and other KPIs require source data. Revenue, bandwidth, completion, retention, devices, geography, and traffic source must not be shown until tracked or connected. |
| Catalog | Neon-backed movie/series list, title search, type filter, sorting, CSV export, editing, deletion for permitted admins, poster/video previews and multipart upload. Titles support draft, published, scheduled, and archived states. | Grid view, pagination, approval workflow, duplicate-as-draft, autosave/recovery, and multi-step editor. |
| Metadata and artwork | Title, type, year, rating, age rating, genre, duration, poster, backdrop, playback/trailer URL, cast, crew, and synopsis are persisted. Poster and video upload dropzones are available. | Original title, alternate titles, slug, country/language, rights, SEO, external IDs, gallery assets, cropping/compression, and reviewed metadata import. |
| RBAC and users | Backend permission checks, explicit role grants, role assignment, user directory, block/unblock, and session visibility. | MFA and IP logging for each action; moderators do not yet have a comment-review workflow because the app has no comments feature. |
| Series | Series, seasons, and episodes are stored with numbering, ordering, descriptions, artwork, playback URLs, and release date. | Full edit/reorder/delete workflows, missing episode detection, batch upload, and episode navigation in the public player. |
| Upload and playback | Poster upload and chunked multipart video upload to object storage with progress. Guests can play published titles from direct video/HLS URLs or official YouTube/Vimeo embeds. 18+ titles stay listed but require an adult profile to receive the playback URL. Arbitrary web pages are not embedded; provider embeds may show provider ads. | Persistent resumable/multi-file queue, speed/ETA, retry/cancel history, subtitle/audio file upload, and automatic adaptive encoding. Current transcode records have no worker/provider behind them. |
| Homepage | Database-backed hero/carousel sections with title assignment, manual ordering, and visibility controls. | Drag-and-drop builder, banner library, ranking automation, and recommendation/search tuning. |
| Monetization | Subscription plan and assignment records and ad placement configuration are stored in Neon. | Payment processor and ad-serving integrations; the current records do not charge users or serve ads. |
| Storage and protection | S3-compatible object storage is used for uploaded posters and videos. | CDN setup, private/signed playback URLs, hotlink protection, DRM, and storage/bandwidth metrics. |
| Audit and analytics | Admin changes, viewing sessions, title opens, and search activity are database-backed and exportable. | Audit IP values are not currently written by the API; analytics need additional event collection for richer reports. |

## Migration and deployment

`db/011_admin_rbac.sql` was applied to production after validation on the temporary Neon branch `admin-rbac-review`; the updated API was deployed and the frontend commit was pushed. `db/012_content_lifecycle.sql` was validated on the same review branch, then applied to production while preserving all existing titles as published. The lifecycle-aware API is deployed; subsequent lifecycle UI changes are committed locally and still need a production deployment.

## Recommended sequence

1. Add an approval/editor workflow so editors can submit drafts for review without publishing directly.
2. Complete season/episode editing and public series playback navigation.
3. Select a licensed transcoding provider and implement persistent uploads plus background job callbacks.
4. Add analytics only as the corresponding events or provider reports become available.

The supplied specification ends partway through the list of adaptive streaming resolutions. This audit covers the complete visible requirements and leaves unprovided text unspecified.
