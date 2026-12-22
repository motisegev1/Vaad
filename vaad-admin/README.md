# vaad-admin: Bildi system administration

A separate React app for system admins, served at **`https://vaad-ai.co.il/admin/`**.
It uses the same API and the same login as the client app (`vaad-app`) and the same design system (Tailwind + `src/components/ui`).

## Who can access it
The **server** decides. The API issues the `isAdmin="true"` claim in the JWT only for emails listed in `Admin:Emails`,
and every admin endpoint is protected by the `AdminOnly` policy (`Vaad_Api/Program.cs`).

Configure it on the server only (do not commit real emails):

```jsonc
// appsettings.Production.json on the server, next to Vaad_Api.dll
{ "Admin": { "Emails": [ "admin@example.com" ] } }
```
Or as an environment variable (IIS → `web.config` → `<environmentVariables>`, or the App Pool):
`Admin__Emails__0=admin@example.com`

After adding an email, that user must **log out and log in again** to get a token with the claim.

## Local development
```bash
cd vaad-admin
npm install
npm start          # http://localhost:3001/admin  (PORT is set in .env)
```
`.env` points to the API (`REACT_APP_API_URL`); for a local API use `https://localhost:7204`.
`localhost:3001` is in the API's CORS origin list (`Vaad_Api/Program.cs`).

## Build and deploy (IIS, sub-path)
1. `npm run build` → the `build/` folder (built for `/admin/`, see `"homepage"` in package.json).
2. Copy the **contents** of `build/` to a folder on the server, e.g. `C:\inetpub\bildi-admin`.
3. **First time only:** IIS Manager → Sites → the client site (bildiapp.com) → right-click → **Add Application**
   - Alias: `admin`
   - Physical path: `C:\inetpub\bildi-admin`
   - Application pool: a pool with **No Managed Code** (static files only)
4. Purge the Cloudflare cache for `/admin/*`.

No DNS record, no CORS change, and no URL rewrite are needed: it's the same domain, and routing is hash-based (`/admin/#/buildings`).

Updating later: steps 1, 2 and 4 only.

## Structure
```
src/
  api/http.js        fetch + token + refresh + errors (ApiError)
  api/index.js       all endpoints
  auth/              session (shared with vaad-app), login screen, "no permission" screen
  layout/            sidebar / mobile drawer, nav
  components/ui/     copy of vaad-app/src/components/ui (keep in sync)
  components/        Field, StatusPill, BuildingPaymentDialog
  lib/               format.js, validation.js
  pages/<Section>/   one folder per section
```
