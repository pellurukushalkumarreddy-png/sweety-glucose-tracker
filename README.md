# Sweety Blood Glucose Tracker

Sweety is a blood glucose tracker built with Node.js, Express and PostgreSQL. Sign in to log up to four readings a day and review or edit your own history.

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
| GET | `/api/readings/:id` | Retrieve one reading (200) |
| PUT | `/api/readings/:id` | Replace all three fields (200) |
| PATCH | `/api/readings/:id` | Update only the fields provided (200) |
| DELETE | `/api/readings/:id` | Delete a reading and free its slot (204) |

The API returns one entry under `reading` or an array under `readings`. Errors include an `error` message. Invalid input returns 400, missing sessions return 401, missing or inaccessible IDs return 404 and slot conflicts return 409.

Run `node --test test/readings.test.js` from `server` to test the reading endpoints.

## Notes

- Dates use `YYYY-MM-DD`. The API uses India time (`Asia/Kolkata`) to reject future dates. Values must be whole numbers from 40 through 600 mg/dl.
- Each day allows one entry per slot in this order — `morning_fasting`, `after_breakfast`, `after_lunch`, `after_dinner`. PostgreSQL enforces uniqueness per user, date and slot even when two requests arrive together.
- Email matching is case-insensitive. Passwords require at least 8 characters and at most 72 UTF-8 bytes. The API uses bcrypt with a cost of 12.
- The session expires after 8 hours. The browser gets an HttpOnly cookie and PostgreSQL keeps a digest of the token. Logging out revokes that session.
- For local browser development, proxy `/api` to `http://127.0.0.1:5000` and use relative API paths so the cookie stays on the same site. Set `CLIENT_ORIGIN` to the frontend origin, which defaults to `http://localhost:5173`.
- Registration and login share a limit of 30 requests per IP address per 15 minutes. The limiter uses process memory. A deployment with multiple API servers would need a shared store.
