# EventFlow development notes

[Local setup, test commands, and reviewer walkthrough](../README.md)

## Architecture

- [`client/src`](../client/src) contains the React and TypeScript UI. The public event page and organizer preview share a renderer. Vite proxies the API in development, and Tailwind and CSS handle layout. GSAP drives the public program's scroll effects, with reduced-motion support.
- [`server/src`](../server/src) contains the Express API. Organizer routes resolve the tenant from the authenticated session. Sessions use HttpOnly cookies, and bcrypt hashes passwords.
- [`shared/event.ts`](../shared/event.ts) defines shared Zod schemas for typed client input and independent server validation.
- [`server/prisma/schema.prisma`](../server/prisma/schema.prisma) defines PostgreSQL models and relationships. Prisma supplies typed queries and migrations. PostgreSQL foreign keys, unique constraints and row locks support ownership boundaries and concurrent reservations.

## Data and publication

- Dashboard periods use the published schedule and compare UTC instants. **Upcoming** starts in the future, **Active** has started and has yet to end, and **Past** has reached its end. These counts include published events with closed registration. Drafts, unpublished events and cancellations remain in workspace totals until deleted.
- Event images are public assets. Use the image picker for artwork intended for public display.
- **Organization → Event** is one-to-many. Every organizer request uses the organization from the verified session.
- **Event → PageConfig** is one-to-one. Theme and ordered page sections are JSON. **Event → FormField** stores ordered field definitions with stable keys.
- **Event → TicketCategory → Registration** links registrations to both the event and the category through a composite foreign key. Each event accepts one registration per normalized email. PostgreSQL constraints enforce capacity bounds and unique public IDs.
- Publishing copies details, sections and form definitions into a public snapshot. Subsequent edits to those items take effect on republish. Ticket names, availability, capacity, windows and lifecycle controls take effect immediately.
- The reservation transaction locks the event, validates the published form, checks both capacity limits, increments counters and inserts the registration. Email runs after the transaction. Historical answers keep their original labels and field IDs.
- The database stores instants in UTC. Event dates and registration windows display in the event timezone. Ambiguous times during a backward clock change use the first occurrence when entered. Participant date filters use UTC.

## API

All routes start with `/api/v1`. JSON responses use `{ data }` or `{ error: { message, issues? } }`. Mutation requests require the `X-EventFlow: 1` header. Browser origins must match `CLIENT_URL`. Organizer endpoints also require the session cookie.

- `POST /auth/register`, `/auth/login`, `/auth/logout` and `GET /auth/me` handle organizer authentication.
- `GET /dashboard/summary` returns workspace counts and recent activity.
- `GET /events`, `POST /events` and `GET/PATCH/DELETE /events/:id` manage draft records. Delete marks a record as deleted.
- `PUT /events/:id/page`, `/form` and `/tickets` save each editor.
- `POST /events/:id/publish`, `/unpublish`, `/close`, `/reopen` and `/cancel` manage the event lifecycle.
- `GET /events/:id/registrations` and `/export` accept `q`, `category`, `from` and `through`. The list also accepts `page`.
- `GET /public/events/:slug`, `POST /public/events/:slug/register` and `GET /public/registrations/:token` provide public access.
- `POST /media` accepts an organizer's multipart image upload with field name `image`.

## Recorded milestones

| Commit | Change |
| --- | --- |
| `4ce5a68` | Initial nine-file scaffold with a minimal React entry point, Express server, and build, lint and environment configuration. |
| `564244e`, `70e0f22`, `6885d7e` | Tenant-scoped APIs, organizer and public event UI, then core workflow tests and local deployment documentation. |
| `d067b65` | Merged the MVP into `main`. |
| `a94cdd0`, `7cfd13c` | Added accessible public-program navigation and redesigned the event and organizer views. |
| `789034a`, `3a3389a` | Added the public home and themed the arrival-time picker in its publishing demo. |
| `ad665ea`, `6ef384e`, `1507489` | Defined dashboard periods, added local image uploads and added development email capture. |

From the repository root, run `git log --reverse --oneline main` for commits reachable from `main`, including the feature commits merged into it. Use `git log --first-parent --oneline main` for the mainline merge history.

## Deployment and providers

The included Dockerfile builds the frontend and Prisma client. It applies migrations on startup and serves the client and API from the same HTTPS origin behind a reverse proxy. Use a managed PostgreSQL instance such as Neon. Set `DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL` and, when applicable, `TRUST_PROXY`. Point the proxy at port 4000 or set `PORT` to match the host. Use `/api/v1/health` for the HTTP health check.

For a split Vercel and Render deployment, publish `client/dist` with a build command of `npm ci && npm run db:generate && npm run build`, configure an SPA fallback, and proxy `/api/*` to the Express service before the SPA fallback. Leave `VITE_API_URL` blank with this arrangement and set `CLIENT_URL` on the API to the public frontend HTTPS origin. Run `npm run db:migrate` against the production database before startup. Configure the API host to trust only its reverse-proxy hops.

Cloudinary takes precedence when `CLOUDINARY_URL` is set. In development without Cloudinary, authenticated organizers can upload JPEG, PNG or WebP files up to 5 MB. The server decodes inputs up to 24 megapixels, strips metadata and stores WebP under `.eventflow-media/`. Set `LOCAL_MEDIA_DIR` to choose a different directory. In production, local storage requires an explicit persistent directory and a shared filesystem if multiple instances serve the app. Existing HTTPS URLs remain supported. Local files persist on disk and require operator cleanup once no saved or published event references them. Set `RESEND_API_KEY` and a verified `EMAIL_FROM` address for confirmation emails. An email failure is recorded and the registration remains confirmed. There is no automatic delivery retry.
