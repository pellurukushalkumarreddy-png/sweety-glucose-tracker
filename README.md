# Sweety Blood Glucose Tracker

Sweety helps patients log up to four glucose readings a day and compare daily and monthly patterns. Assigned doctors can review reports and charts in a read-only view. The app uses React, Node.js, Express and PostgreSQL.

For a quick walkthrough with sample accounts, start with **Docker Compose** below. To edit the code or run the tests, use [the local API](#run-the-api-locally) and [React app](#run-the-react-app).

## Start the full app with Docker Compose

Use Docker Desktop with Compose or Docker Engine with the Compose plugin. The setup script uses Node.js 26. From the project root, run the following commands.

```powershell
node server/src/scripts/compose-env.js
docker compose config --quiet
docker compose up --build --detach --wait
docker compose ps
```

Open [Sweety on port 8080](http://localhost:8080). Express serves the built React client and the API. Compose starts PostgreSQL 18, Redis 7 and a BullMQ worker on the internal network. Only the web port is published, on loopback. The app initializes its schema on startup.

The first command creates two random passwords in the ignored root `.env` and preserves any existing file. If creating it manually, use the two variables in the root `.env.example`. Keep that file with the local volumes. Docker uses a separate database, independent of `server/.env` and any accounts in your Windows PostgreSQL installation.

For sample accounts and a worker check, run these commands from the project root. Save the generated passwords privately when they first appear.

```powershell
docker compose exec app npm run db:doctor
docker compose exec app npm run reminder:now
docker compose logs --tail 12 worker
```

Use `docker compose stop` to pause the services and `docker compose start` to resume them. After editing the source, run `docker compose up --build --detach --wait` to rebuild the app and worker using the existing data volumes.

## Run the API locally

Tested with Node.js 26 and PostgreSQL 18. In pgAdmin, create a login role named `sweety_app` with a password. Create a database named `sweety_db` owned by that role.

From the project root in PowerShell, install the dependencies and create your local configuration if needed.

```powershell
Set-Location server
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set `PGPASSWORD` in `server/.env` to your local role password. Keep that file private. Confirm the remaining settings against your PostgreSQL installation.

```powershell
npm.cmd run db:check
npm.cmd run db:setup
npm.cmd test
npm.cmd start
```

Open [the health endpoint](http://127.0.0.1:5000/api/health) to verify the connection. Use `npm.cmd run dev` to restart the API when a source file changes. On macOS or Linux use `npm` in place of `npm.cmd`.

The database tests require a local `sweety_db`. They use synthetic accounts and roll back each transaction. To run the authentication tests separately, use `node --test test/auth.test.js` from `server`.

## Run the React app

Leave the API running. In a second PowerShell terminal at the project root, run the following commands.

```powershell
Set-Location client
npm.cmd ci
npm.cmd test
npm.cmd run dev
```

Open [Sweety](http://localhost:5173) to create an account and sign in. Vite forwards `/api` to the Express server on port 5000. In this mode only the server needs an environment file. If you change the server port, also change the proxy target in `client/vite.config.js`.

The React Testing Library tests run without a database. To check the production bundle locally, stop the Vite development server with Ctrl+C, run `npm.cmd run build`, then `npm.cmd run preview` in the client directory.

## Using Sweety

- **Overview** shows the four time slots for the selected day. Pick **Add reading** or **Add** beside a slot. The form marks slots already logged for that date. Use the pencil to correct a reading and the bin to remove it.
- **Logbook** asks the server for 12 readings at a time and lets you filter by date and time slot. You can edit the date, slot and value of a past reading here. **Export CSV** downloads all matching readings across all pages, with the date, time slot and glucose value in mg/dL. Clear the filters to export your full history.
- **Reports** compares the selected day, that month through the selected day, and the previous calendar month. Use the arrows or the calendar to change the day. The daily card counts filled slots. Each monthly card counts days with at least one reading, so logging four readings on one day counts as one day. The trend chart shows daily averages or one time slot. Missing days appear as gaps.

## Try the demo

After database setup, run `npm.cmd run db:seed` from `server`. This optional command creates `demo@sweety.test` and prints a randomly generated password once. Save it privately before closing the terminal. The script skips an existing account with that email and leaves its password and readings unchanged.

The demo includes 138 synthetic readings across 35 days. It leaves the after-lunch and after-dinner slots open on the day you run the script. Pick that date to see populated daily, month-to-date and previous-month reports.

### Try doctor access

Run `npm.cmd run db:doctor` from `server` or use the Compose command above. It creates a separate synthetic pair, `doctor@sweety.test` and `patient@sweety.test`, with independent random passwords. It only links two newly created accounts. An existing email is never promoted or assigned. Use two different browser profiles to view the patient and doctor at once. Tabs in one profile share the session.

Sign in as the patient to edit a reading. As the doctor, choose the assigned patient and date to inspect all three reports and charts. When you return to the doctor tab, Sweety rechecks the session and assignments before refreshing the report. The selected date, chart filters and any still-assigned patient stay selected. The doctor view is read-only. Public registration creates a patient. Doctor roles and assignments are managed on the server through `doctors` and `doctor_patients`.

| Doctor endpoint | Result |
| --- | --- |
| `GET /api/doctor/patients` | Assigned patients' IDs and names |
| `GET /api/doctor/patients/:id/reports?date=2026-10-15&trend=1` | Assigned patient's summaries, daily readings and trend data |

A patient receives HTTP 403 at these endpoints. An unassigned or missing patient returns HTTP 404. The server checks the assignment on every request before accessing the cache.

## Redis cache and reminders

Compose enables both. For a local Node server, leave `REDIS_URL` empty to use PostgreSQL alone, or point it at a dedicated Redis instance such as `redis://127.0.0.1:6379` and restart the API. Use the same URL for the worker and API.

- Redis holds reports by patient and selected date. The patient cache expires after five minutes of inactivity. Each successful create, edit or delete clears that patient's cache. A transactionally updated PostgreSQL revision protects against stale data during outages or delayed cache writes.
- From `server`, run `npm.cmd run worker` in a separate terminal. A BullMQ scheduler runs at 8 pm India time. For an immediate check run `npm.cmd run reminder:now` in another terminal. The worker logs a patient ID and completion count for each patient with fewer than four readings that day. No messages are sent.
- To verify a refresh, load a report twice, edit a reading and reload the report. The count or summary should reflect your change. With Compose, `docker compose exec redis redis-cli --scan --pattern "sweety:reports:v1:*"` lists cache keys without printing readings.

## Authentication

Send JSON to the registration and login endpoints. Keep the login cookie for subsequent requests.

| Method | Path | Request | Success |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | `name`, `email`, `password` | 201 with the user profile |
| POST | `/api/auth/login` | `email`, `password` | 200 with the profile and a session cookie |
| GET | `/api/auth/me` | Session cookie | 200 with the signed-in user's profile |
| POST | `/api/auth/logout` | Session cookie | 204 and the cookie is cleared |

## Glucose readings

All reading endpoints use the signed-in user's session. Send the date, time slot and numeric value in mg/dl as JSON. For example, a reading after lunch looks like this.

```json
{
  "date": "2025-01-15",
  "timeSlot": "after_lunch",
  "value": 128
}
```

| Method | Path | Behaviour |
| --- | --- | --- |
| POST | `/api/readings` | Create a reading and return it with its ID (201) |
| GET | `/api/readings` | List readings by newest date, then in meal order (200) |
| GET | `/api/readings?date=2025-01-15` | List readings for one day, or an empty array (200) |
| GET | `/api/readings?page=1&limit=20` | Page of readings plus `pagination` with `page`, `limit`, `total` and `totalPages` |
| GET | `/api/readings/:id` | Retrieve one reading (200) |
| PUT | `/api/readings/:id` | Replace all three fields (200) |
| PATCH | `/api/readings/:id` | Update only the fields provided (200) |
| DELETE | `/api/readings/:id` | Delete a reading and free its slot (204) |

The API returns one entry under `reading` or an array under `readings`. Errors include an `error` message. Invalid input returns 400, missing sessions return 401, missing or inaccessible IDs return 404 and slot conflicts return 409.

Pages start at 1. Providing either pagination option enables paging with a default limit of 20 and a maximum of 100. Both `date` and `timeSlot` can be used as filters. Counts are calculated after filtering for the signed-in patient. Omitting both paging options preserves the original list response.

Run `node --test test/readings.test.js test/pagination.test.js` from `server` to test the reading endpoints.

## Reports

Use the login cookie and pass `date=YYYY-MM-DD`. When omitted, the date defaults to today in India. The ranges below include both endpoints.

| GET endpoint | Period for 15 October 2026 |
| --- | --- |
| `/api/reports/daily?date=2026-10-15` | 15 October, with individual readings in meal order |
| `/api/reports/month-to-date?date=2026-10-15` | 1–15 October |
| `/api/reports/monthly?date=2026-10-15` | 1–30 September, the entire previous calendar month |

Individual endpoints return a `report` object. To load all three at once, call `GET /api/reports?date=2026-10-15` and read `reports.daily`, `reports.monthToDate` and `reports.monthly`.

Add `&trend=1` to the combined request for the chart points from the previous calendar month through the selected day. The charts can show each day's mean or a single meal slot.

Each summary includes `startDate`, `endDate`, `count`, `lowest`, `highest` and `average`. The average uses every reading in the period and is rounded once to one decimal place. Daily summaries also contain a `readings` array. Empty periods return a count of zero, null statistics and a friendly `message`.

Use `node --test test/reports.test.js test/seed.test.js` from `server` to check the reports and demo setup.

## Notes

- Dates use `YYYY-MM-DD`. The API uses India time (`Asia/Kolkata`) to reject future dates. Values must be whole numbers from 40 through 600 mg/dL.
- Each day allows one entry per slot in this order — `morning_fasting`, `after_breakfast`, `after_lunch`, `after_dinner`. PostgreSQL enforces uniqueness per user, date and slot even when two requests arrive together.
- Email matching is case-insensitive. Passwords require at least 8 characters and at most 72 UTF-8 bytes. The API uses bcrypt with a cost of 12.
- The session expires after 8 hours. The browser gets an HttpOnly cookie and PostgreSQL keeps a digest of the token. Logging out revokes that session.
- The client sends requests to relative API paths so the cookie stays on the same site. The default `CLIENT_ORIGIN` is `http://localhost:5173`.
- Registration and login share a limit of 30 requests per IP address per 15 minutes. The limiter uses process memory. A deployment with multiple API servers would need a shared store.
- The client rechecks the active account when a tab becomes visible. A changed account clears an open form. Each authenticated request checks the displayed account ID against the server's session.
- This is a local exercise using synthetic data. With more time I would add an audited assignment workflow for doctors and run the cross-tab and mobile browser checks in continuous integration.
