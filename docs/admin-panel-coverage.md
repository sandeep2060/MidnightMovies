# Admin panel requirements coverage

This audit maps the provided OTT admin requirements to the current application. It separates working database-backed features from UI-only or provider-dependent work so the panel does not claim capabilities it cannot perform.

## Delivered in the first update

- Grouped, collapsible navigation for existing routes.
- `Ctrl+K` / `Cmd+K` command search across admin pages and catalog titles.
- Quick-add links to the existing movie, season/episode, media, homepage, and plan forms.
- Recent activity popover backed by the real audit log.
- Per-admin dark/light theme preference and profile menu.
- Active video upload progress in the admin utility bar.

## Existing implementation

| Area | Current state | Evidence |
| --- | --- | --- |
| Admin access | API routes under `/admin/*` require a signed-in account with the `admin` role. | `functions/api/index.js` |
| Catalog | Movie/series create, edit, delete, category management, sorting, filtering, CSV export, and direct video upload are wired to Neon. | `src/pages/Admin.jsx`, `/admin/movies` routes |
| Metadata | Title, type, year, rating, age rating, genre, duration, artwork URLs, playback/trailer URLs, cast, crew, and synopsis are persisted. | `db/009_movie_metadata.sql`, catalog routes |
| Series | Seasons and episodes can be created and deleted with database-backed ordering and playback URLs. | `db/010_admin_cms.sql`, `/admin/series` routes |
| Media | Audio, subtitle, and video rendition asset records can be added by URL and removed. | `movie_media_assets`, `/admin/media-assets` |
| Upload | Poster upload and single-video multipart upload to object storage are implemented. Upload progress is shown during the active request. | `/admin/posters`, `/admin/videos/*` |
| Transcoding | Jobs can be queued and statuses/output recorded. No worker or provider integration is configured, so encoding is not automatic. | `video_transcode_jobs`, `/admin/transcode-jobs` |
| Homepage | Hero and carousel records can be created, ordered, toggled, and populated. | `homepage_sections`, `/admin/homepage-sections` |
| Users and analytics | User directory, blocking, watch sessions, search analytics, period summaries, and CSV export use real database data. | `/admin/users`, `/admin/analytics`, `/admin/viewing-sessions`, `/admin/searches` |
| Monetization | Subscription plans, user subscription records, and ad placements are stored and editable. No payment processor is connected. | `subscription_plans`, `user_subscriptions`, `ad_placements` |
| Audit | Admin changes are recorded and searchable in the audit view. | `admin_activity_logs`, `/admin/audit-logs` |

## Gaps to close

1. **Admin shell:** Sidebar links are flat. There is no keyboard command search, quick-add menu, activity notification popover, upload queue indicator, profile menu, or theme switch.
2. **Content lifecycle:** Content has no draft, scheduled, archived, approval, or publication-status fields. The editor is a single form, not a multi-step workflow. SEO, external IDs, original language/country, and rights fields are absent.
3. **Series workflow:** Seasons and episodes do not have full edit/reorder/publish flows, and the public player does not yet provide series episode navigation.
4. **RBAC:** `app_role_permissions` stores permission strings, but the API does not enforce them. `app_user_roles` only accepts `viewer` and `admin`; user role assignment is unavailable.
5. **Upload processing:** Uploading is single-file and does not resume after a page restart. There is no persistent queue, multi-file batch, retry action, speed/ETA, or automatic transcoding worker. Audio and subtitle uploads currently accept URLs rather than files.
6. **Analytics:** The current measures are title opens, viewer sessions, watch time, and search activity. Revenue, bandwidth, completion, traffic source, and device metrics have no source tables or provider integration and must not be fabricated.
7. **Integrations:** TMDB/IMDb lookup, CDN usage, payment processing, DRM, and transcoding require configured providers and server-side credentials before they can be presented as working features.

## Implementation order

1. Admin shell improvements using existing routes and real audit/upload state.
2. RBAC assignment and enforcement, with an additive migration that preserves existing role rows.
3. Content lifecycle and editor fields, backed by a new migration and real API validation.
4. Series editing and public episode playback.
5. Persistent upload jobs and provider-backed transcoding, after a provider and credential path are selected.
6. Additional analytics only after the relevant events or provider data are collected.

The original specification ends partway through the adaptive-resolution list. This audit covers the requirements present in the supplied text.
