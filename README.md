# EventFlow

EventFlow gives an organization one workspace to create events, design a public landing page, collect registrations and export participant data. The public page and organizer preview use the same renderer.

See [Development notes](docs/development.md) for the architecture, API, and recorded project milestones.

## Run locally

Requires Node.js 22.12 or newer and PostgreSQL.

```sh
npm ci
cp .env.example .env
openssl rand -hex 32
```

Using a running PostgreSQL server, create an empty development database. Set `DATABASE_URL` in `.env` to that database and `JWT_SECRET` to the generated value. The defaults in [`.env.example`](.env.example) target local PostgreSQL and the Vite-to-Express proxy. Keep `.env` out of Git.

```sh
npm run db:generate
npm run db:migrate
npm run dev
```

Open [EventFlow locally](http://localhost:5173). Vite proxies `/api` to the Express API on port 4000. If Vite uses a different origin, update `CLIENT_URL` to match it.

### Demo workspace

After migrating the development database, run `npm run db:seed` on that database. The seed creates the Assembly Studio workspace, a published conference, a workshop draft and a past event with sample attendees. Its dates are relative to the day the seed first runs. Running it again preserves the existing demo workspace.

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

## Verify

```sh
npm run lint
npm run build

# Create an empty PostgreSQL test database, then set its connection URL.
export TEST_DATABASE_URL='postgresql://postgres:postgres@localhost:5432/eventflow_test?schema=public'
DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate
npm test

# With npm run dev running in another terminal.
npx playwright install chromium
npm run test:browser
```

The build includes the TypeScript check. The integration suite exercises authentication, tenant isolation, draft and published state, custom field validation, CSV export, email failure, lifecycle transitions and concurrent category and event capacity limits. The browser smoke test covers signup through attendee registration and organizer export. It creates a new workspace on the local database. Set `SCREENSHOTS_DIR` to include the seeded workspace, responsive layout checks and screenshots.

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

## Scope and reviewer handoff

The app supports one editable event-page template, free reservations, and organizer participant management. The guest success page displays a registration reference and event title. Organizers can inspect the stored ticket category and answers in Participants and CSV. Paid tickets, QR tickets, additional templates and platform administration are outside the MVP.

The 3:23 captioned rehearsal is a separate private artifact. A hosted deployment is optional and currently unverified. Local email capture was verified with synthetic addresses. Delivery to a real inbox has yet to be verified. See the [deployment and provider notes](docs/development.md#deployment-and-providers) for configuration.
