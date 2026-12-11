# EventFlow

EventFlow gives an organization one workspace to create events, design a public landing page, collect registrations and export participant data. The public page and organizer preview use the same renderer.

The client uses React, TypeScript, Vite, Tailwind CSS and a Radix-based Button. The API uses Express, Zod and Prisma with PostgreSQL. JWT sessions use HttpOnly cookies and passwords use bcrypt. Cloudinary handles optional image uploads. Resend handles optional confirmation email.

### Why this stack

React shares one renderer between the organizer preview and the guest page, so changes to the event layout can be reviewed before publication. TypeScript and shared Zod schemas keep the browser and Express API aligned while the API independently validates submissions. Vite supports a fast editor feedback loop and a same-origin development proxy. Prisma gives ordinary queries typed models and migrations. PostgreSQL supplies foreign keys, uniqueness constraints and row locks so concurrent requests cannot oversell a free ticket category or the event.

The public program uses a scroll-linked cover photo, section navigation and a reading indicator powered by GSAP ScrollTrigger. The program navigation and registration action remain available with reduced motion enabled.

## Run locally

Requires Node.js 22.12 or newer and PostgreSQL.

```sh
npm ci
cp .env.example .env
openssl rand -hex 32
```

Set `JWT_SECRET` in `.env` to the generated value and point `DATABASE_URL` to an empty PostgreSQL database. Then run the setup and start both services.

```sh
npm run db:generate
npm run db:migrate
npm run dev
```

Open [EventFlow locally](http://localhost:5173). Vite proxies `/api` to the Express API on port 4000. If Vite uses a different origin, update `CLIENT_URL` to match it.

### Demo workspace

Run `npm run db:seed` on the local database. The seed creates the Assembly Studio workspace, a published conference, a workshop draft and a past event with sample attendees. Its dates are relative to the day the seed first runs. Running it again preserves the existing demo workspace.

- Email `demo@eventflow.example`
- Password `EventFlow-Demo-2027`
- Public sample [Common Ground](http://localhost:5173/event/common-ground)

Set `VITE_ENABLE_DEMO=true` locally to prefill the demo login. Restart Vite after changing environment variables. Keep the demo seed and prefill disabled on shared or production systems.

## Organizer workflow

1. Sign up and create a draft in **Events**. Only a title is required to save the first draft.
2. Open **Event page** and arrange the sections. Edit text, images, colors and typography in the builder. The adjacent preview updates as you edit.
3. Open **Registration form** to add questions. The form always collects name and email. A dropdown, radio group or checkbox group takes one option per line.
4. Open **Tickets** to set event-wide capacity, free ticket categories and an optional registration window.
5. Open **Preview & publish** and publish the saved changes. Close registration while keeping the page visible, unpublish the page, or cancel with a visible notice.
6. Open **Participants** to review ticket and attendee details, apply filters and export matching records to CSV.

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

## Verify

```sh
npm run lint
npm run build

# Create a separate PostgreSQL database and set TEST_DATABASE_URL in .env.
DATABASE_URL='postgresql://postgres:postgres@localhost:5432/eventflow_test?schema=public' npm run db:migrate
npm test

# With npm run dev running in another terminal.
npx playwright install chromium
npm run test:browser
```

The integration suite exercises authentication, tenant isolation, draft and published state, custom field validation, CSV export, email failure, lifecycle transitions and concurrent category and event capacity limits. The browser smoke test covers signup through attendee registration and organizer export. It creates a new workspace on the local database. Set `SCREENSHOTS_DIR` to include the seeded workspace, responsive layout checks and screenshots.

## Deploy

The included Dockerfile builds the frontend and Prisma client. It applies migrations on startup and serves the client and API from the same HTTPS origin behind a reverse proxy. Use a managed PostgreSQL instance such as Neon. Set `DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL` and, when applicable, `TRUST_PROXY`. Point the proxy at port 4000 or set `PORT` to match the host. Use `/api/v1/health` for the HTTP health check.

For a split Vercel and Render deployment, publish `client/dist` with a build command of `npm ci && npm run db:generate && npm run build`, configure an SPA fallback, and proxy `/api/*` to the Express service before the SPA fallback. Leave `VITE_API_URL` blank with this arrangement and set `CLIENT_URL` on the API to the public frontend HTTPS origin. Run `npm run db:migrate` against the production database before startup. Configure the API host to trust only its reverse-proxy hops.

Cloudinary takes precedence when `CLOUDINARY_URL` is set. In development without Cloudinary, authenticated organizers can upload JPEG, PNG or WebP files up to 5 MB. The server decodes inputs up to 24 megapixels, strips metadata and stores WebP under `.eventflow-media/`. Set `LOCAL_MEDIA_DIR` to choose a different directory. In production, local storage requires an explicit persistent directory and a shared filesystem if multiple instances serve the app. Existing HTTPS URLs remain supported. Local files persist on disk and require operator cleanup once no saved or published event references them. Set `RESEND_API_KEY` and a verified `EMAIL_FROM` address for confirmation emails. An email failure is recorded and the registration remains confirmed. There is no automatic delivery retry.

**Deployment status** The application has been verified locally. A hosted URL and production provider credentials are pending.

## Scope

The implementation covers the organizer workflow, one editable landing-page template, dynamic registration forms, free tickets, public confirmations and participant management. Payments, QR tickets, additional templates and the optional platform admin are outside the MVP. The Common Ground photographs were generated for the demo, and its speaker profiles are fictional.

## Verify local uploads and confirmation email

Use a disposable migrated PostgreSQL database. Leave `CLOUDINARY_URL` unset to exercise local storage. In one terminal, run:

```sh
node scripts/capture-email.mjs "$(mktemp -d)" 8026
```

Start the app in another terminal with `EMAIL_CAPTURE_PORT=8026 npm run dev`. The receiver binds to loopback, accepts fictional addresses ending in `.test` and stores confirmation payloads in its private inbox directory. A successful capture records `sent` when the local receiver accepts the message. A failed capture records `failed` and the reservation stays confirmed. With neither capture nor Resend configured, delivery records `skipped`.

Run `TEST_LOCAL_UPLOAD=1 npm run test:browser` to upload a banner, publish and verify that the image loads in a separate signed-out browser context. Inspect the local inbox for the confirmation subject and registration link.

## Reviewer walkthrough (3–5 minutes)

Use a fresh disposable database and fictional data. Show the organizer overview, create an event, upload its banner, reorder a page section, add a required question and set free-ticket limits. Preview and publish. Open the public link in a signed-out session, reserve a ticket, show the confirmation reference and captured message, then return to Participants and export a filtered CSV. Explain that closing registration keeps the page visible.

For a private captioned rehearsal, install the Playwright recorder with `npx playwright install ffmpeg` and run `VIDEO_DIR=/absolute/private/output TEST_LOCAL_UPLOAD=1 npm run test:browser` against the isolated dev server. Set `BROWSER_BASE_URL` if it uses another port. Verify the duration and play back the recording, and check that the intended reviewer can access the final recording and repository commit before submission.

## Known limitations

The guest receipt shows a reference and event title. Organizer Participants and CSV contain ticket category and submitted answers. Real-provider email delivery and hosted access require configured services. The local inbox is for development.
