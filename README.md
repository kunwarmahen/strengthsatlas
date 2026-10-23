# Strengths Atlas

A local and LAN strengths reflection app inspired by the public 34-theme CliftonStrengths framework. It includes two independent assessment modes, personal profiles, and a token-protected admin dashboard. Questions and scoring are original and unvalidated; this is not Gallup’s official assessment.

Documentation checked against the current implementation on **October 22, 2026**.

## Run locally

Install **Node.js 20.12 or later**. On Linux, run these commands from the project folder:

```sh
npm install
if [ ! -f .env ]; then cp .env.example .env; fi
./app.sh start
```

Preserve any existing `.env`. The template uses **port 3174**; open **http://localhost:3174**, or one of the LAN URLs printed by the script. Local accounts and guest mode need no external credentials. Google sign-in and token-based administration are optional and configured separately below.

For a foreground process that loads `.env`:

```sh
node --env-file=.env server.js
```

Stop a foreground process with `Ctrl+C`. **`npm start` and `npm run dev` do not load `.env`**; without shell-supplied settings they use port **3000**, with Google sign-in and admin access disabled. `npm run start:google` is an alternative foreground command that loads `.env` for all settings, including the admin token, despite its name. Environment variables already set in your shell take precedence over `.env`.

Use the Node server, rather than a static server or opening `index.html` directly: the app needs its session and profile API.

## Configuration

Edit `.env` and restart the process to apply changes. `.env.example` is the supported template; it contains no real credentials. A fresh copy leaves Google credentials and the admin token blank.

| Variable | Default when unset | Purpose |
| --- | --- | --- |
| `PORT` | `3000`; template uses `3174` | HTTP listener port. |
| `HOST` | `0.0.0.0` | All IPv4 interfaces; use `127.0.0.1` to restrict access to this computer. |
| `APP_ORIGIN` | `http://localhost:<PORT>` | Canonical Google sign-in origin; use scheme, hostname, and optional port, without a path. |
| `ALLOWED_ORIGINS` | Empty | Comma-separated additional trusted origins, such as `http://linux-al-ml-beast.singhs:3174`. Localhost, 127.0.0.1, detected LAN IPv4 URLs, and `APP_ORIGIN` are already trusted. |
| `GOOGLE_CLIENT_ID` | Empty | Google Web application OAuth client ID; both Google credential variables are needed to offer Google sign-in. |
| `GOOGLE_CLIENT_SECRET` | Empty | Secret from the same Google client. |
| `GOOGLE_REDIRECT_URI` | `APP_ORIGIN` + `/auth/google/callback` | Exact registered callback. Must have the same origin as `APP_ORIGIN` and a path under `/auth/` other than `/auth/google`, with no query, fragment, or embedded credentials. |
| `ADMIN_TOKEN` | Empty; admin disabled | Separate admin secret, unrelated to account passwords. The generator writes 64 characters; manually chosen tokens should be 32–512 characters. |
| `DATA_DIR` | `./data` | Profile database directory; must be outside `public/`. Relative paths use the server working directory. `app.sh` runs from the project folder. |

Keep `PORT`, `APP_ORIGIN`, and `GOOGLE_REDIRECT_URI` consistent when changing ports. Never copy the actual `.env` into `public/` or commit it.

## Start and stop in the background

From the project folder, use the executable management script:

```sh
./app.sh start
./app.sh status
./app.sh restart
./app.sh stop
```

From another directory, invoke the script using its absolute path, such as `/home/mahen/Documents/ai/strengthsfinder/app.sh start`. It automatically loads `.env` when present, runs the server in the background, and prints the local/LAN URLs. Logs are in `.run/app.log`; each start replaces the previous log. PID tracking and a command lock are in `.run/` (gitignored). Stop/restart affect only the process this script started, and check its process start time to avoid stale-PID mistakes. Existing manually started servers must be stopped in their original terminal first if they occupy the same port. No automatic startup at boot is configured. Requires Bash, Linux `/proc`, `flock` (util-linux), and Node.js 20.12 or later.

## Access from other devices on your LAN

The server listens on `0.0.0.0` by default, so phones and other computers on the same network can connect. Restart any already-running app server after updating, then run:

```sh
./app.sh start
```

With `PORT=3174` in `.env`, the terminal prints `LAN: http://<server-ip>:3174` for each network interface. Open the appropriate LAN URL on the other device, for example `http://192.168.1.50:3174`. Use the server computer’s address, not `localhost` (which means the device you are using). Keep the app server running.

Local email/password login, signed-in profiles, and guest mode work over these LAN URLs. Signed-in profiles are shared through the server; guest progress remains tied to the browser and exact URL. Use a DHCP reservation if you want the server’s LAN IP to stay the same. Restart the app if the server’s interface addresses change.

If your computer’s firewall blocks the connection, allow inbound TCP on your chosen port for your private LAN. Devices must be able to communicate; guest Wi-Fi/client isolation can prevent that. No router port forwarding is needed.

Set `HOST=127.0.0.1` to restrict the listener back to this computer. For a custom LAN hostname, explicitly trust its full origin, including the port:

```sh
# In .env; keep any other trusted origins in the comma-separated list:
ALLOWED_ORIGINS=http://linux-al-ml-beast.singhs:3174
```

After editing, run `./app.sh restart`. The custom hostname must resolve to this server on each client.

Address discovery and explicit origins form an allowlist: arbitrary Host headers and cross-origin writes remain blocked. `APP_ORIGIN` remains the canonical Google OAuth address; it does not restrict ordinary LAN profile access. HTTP LAN traffic is unencrypted, so use this on a trusted network or put the app behind HTTPS.

**Google sign-in on other devices:** Google requires HTTPS for non-localhost redirect URLs and does not accept a raw LAN IP as a normal web OAuth callback. A localhost callback on a phone would point at that phone. For Google login across the LAN, use a shared HTTPS domain with a valid certificate/reverse proxy, point `APP_ORIGIN` at that HTTPS origin, update `GOOGLE_REDIRECT_URI` to its matching callback URL, preserve its Host header at the proxy, and register the exact callback in Google Cloud. Google sign-in is offered only on the configured canonical origin. Local accounts remain available on direct LAN IP URLs. See [Google’s redirect URI validation rules](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation).

## Features

| Capability | 102-statement reflection | 200-pair reflection |
| --- | --- | --- |
| Format | Three original 1–5 ratings per theme, across 17 pages | 200 original A/B pairs, five preference positions |
| Timing | Untimed | 20 seconds to confirm each pair; pause preserves remaining time |
| Saved progress | Every selected answer and page change | Every confirmed response, timeout, and pause |
| Review | Answers can be changed | Completed pairs are final; read-only review in the report |
| Retake/reset | Review answers or delete this mode’s data from results | One stored attempt; no retake/reset UI |
| Reports | Top displayed themes, all 34 scores, four domains, exercises | Top displayed themes, all 34 scores, four domains, exercises, timeout/coverage counts |

Both modes support separate reflection notes, guest and account storage, text reports, JSON answer exports, and Print / Save PDF. Their scoring differs, so scores cannot be compared numerically across modes. Additional features include local/Google login, a searchable theme library, explicit copying of original-mode guest progress into an empty profile, and a token-only read-only admin dashboard. Keyboard focus, radio groups, mobile layouts, and print styles are supported.

## Taking a break and resuming

For signed-in users, both modes save independently to the same server’s profile database. Wait for **Saved to profile** before closing the tab or signing out. Sign back into the same local or Google account to resume, including from another device connected to that server. Local and Google accounts with the same email are separate identities. Signing out or restarting the server does not erase saved answers or notes.

In the 102-statement mode, answers save when selected; **Save & exit** returns to home. In paired mode, choose **Pause & save** before leaving, then wait for the saved status. It retains the current pair’s remaining time. Closing/reloading without pausing does not freeze the deadline; the pending pair may time out. Leaving a running assessment visible and unattended can allow further pairs to time out, so explicitly pause for a break.

If saving fails, keep the tab open and follow the error message. Paired mode has **Retry save**. Browser-close warnings are a safeguard, not a substitute for a successful save. Avoid editing the same mode in multiple tabs/devices concurrently: the latest saved snapshot wins; there is no merge/conflict UI.

Guest progress stays in that browser and exact origin, not in a server profile. The original-mode guest-copy button keeps the guest original; the paired mode has no guest-to-account copy action.

## What the scores mean

Each response is 1–5. For each theme, sum its three responses and calculate `(sum - 3) / 12 * 100`, rounded to a whole number. Domain scores average the unrounded theme scores, so larger domains receive no extra weight. Sort by total descending; equal totals share a competition rank and are displayed alphabetically. If fifth place is tied with later themes, the report explicitly flags that the five displayed are not uniquely higher than the other tied themes.

Scores describe self-reported tendencies, not ability or population percentiles. With only three statements per theme, ties and measurement uncertainty are substantial. This questionnaire is **not scientifically validated**, does not reproduce Gallup's questions or scoring, and does not predict official CliftonStrengths results. It is intended for personal reflection, not hiring, selection, or diagnosis.

## Separate 200-pair assessment mode

Open **Explore 200-pair mode** on the home page or **Open paired assessment** from your profile. The original 102-statement reflection remains available, with its existing answers, results, and note unchanged.

The new mode uses 200 original pairs (400 distinct statement appearances), a five-point preference scale from “Much more like A” to “Much more like B,” and a 20-second confirmation window per pair. Each theme appears 11 or 12 times, equally balanced between left and right to within one appearance, with no duplicate theme pairing. These prompts and their scoring are independently created and **not scientifically validated**. They do not reproduce Gallup’s official assessment or predict its results.

Select a preference and press **Confirm & next** within 20 seconds. Unconfirmed pairs become timeouts, even if a radio option was selected. A timeout is excluded from scoring, not treated as neutral. **Pause & save** keeps the remaining time on the current pair; resuming does not reset that budget. Reloading counts time elapsed since the pair started. If a browser returns after a deadline, only that pending pair times out; unseen pairs do not expire in bulk. Completed responses and timeouts cannot be edited during the attempt. A read-only response review appears in the final report.

Allow around 30–45 minutes depending on your pace. Taking all 20 seconds on all 200 pairs takes about 67 minutes, plus breaks. Progress and notes are saved separately: guests use `strengths-atlas-paired-v1` in browser local storage, and signed-in accounts use their `pairedProfile` field in the server database. The `/api/paired-profile` endpoint enforces the same session, ownership, and origin checks as the original profile endpoint. This mode currently stores one attempt per person and has no retake/reset UI. Clearing the original assessment does not clear the paired assessment.

Scoring gives the left theme 1, 0.75, 0.5, 0.25, or 0 credits for positions 1–5, and gives the right theme the remainder. Each theme’s score is its credit sum divided by its answered appearances × 100, rounded. Normalizing by answered appearances accounts for unequal exposure and timeouts. Themes with zero answered appearances are unranked; an entirely timed-out attempt produces no ranked profile. Domain scores average unrounded scores of measured themes. Ties share ranks based on unrounded values and display alphabetically; a tie at the fifth displayed theme is flagged. Reports show coverage for every theme. These are relative preferences affected by the particular opponents presented, not percentiles, absolute ability scores, or scores comparable to the original mode.

Both text reports and JSON answer exports are available, along with Print / Save PDF. The note is excluded from downloads. The report labels this as an independent reflection and includes its scoring method and timeout count.

## Profiles and Google sign-in

Choose **Sign in / Profiles** in the header. Local accounts work immediately: create a name, email, and a unique password of 12–128 characters. Local email addresses are not verified and are just account identifiers. There is no password reset service. Never enter a Gmail password in the local account form.

Each account has one current assessment and reflection note per mode. Reviewing and changing the original assessment updates that assessment; the paired mode remains separate. Signing out switches back to the separate guest session. Another person can then sign in to their own account. Guest progress is never automatically assigned to an account; an empty profile offers a copy button. The guest original is retained. The copy action applies only to the original 102-statement mode.

For detailed instructions to obtain **GOOGLE_CLIENT_ID** and **GOOGLE_CLIENT_SECRET**, see [Google sign-in setup](docs/google-sign-in.md).

Quick setup:

1. Create/select a project in [Google Cloud Console](https://console.cloud.google.com/) and configure **Google Auth Platform → Branding, Audience, and Data Access**. Use External for personal Gmail accounts and add intended test users when applicable.
2. Under **Clients → Create client**, select **Web application**. Register `http://localhost:3174/auth/google/callback` as an **Authorized redirect URI**.
3. Copy the **Client ID** and **Client secret** shown on creation. Edit the existing `.env` and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; keep `APP_ORIGIN=http://localhost:3174` and set `GOOGLE_REDIRECT_URI=http://localhost:3174/auth/google/callback`. The redirect must match the Google client configuration and use the same origin as `APP_ORIGIN`; when omitted, it defaults to `APP_ORIGIN + /auth/google/callback`. Do not overwrite your other settings or put actual credentials in `.env.example`.
4. Run `./app.sh restart`, then open **http://localhost:3174/#account** on the server computer and choose **Continue with Google**.

Your `http://linux-al-ml-beast.singhs:3174/` address still supports local accounts. Google login from other LAN/VPN devices needs a shared HTTPS domain and matching callback; see the guide's [LAN and VPN instructions](docs/google-sign-in.md#lan-and-vpn-access). Google callback rules do not permit a private HTTP hostname. [Official Google OAuth documentation](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation)

The Google integration requests only `openid email profile` (basic identity), not Gmail access. It uses Google's official `google-auth-library` to exchange the authorization code and validate ID tokens, with state, nonce, PKCE, audience/issuer/signature validation, and a browser-bound callback cookie. Google and local accounts are deliberately separate, even when the email address matches; accounts are not auto-linked by email. Google accounts are identified by their stable Google subject ID.

Google requires your own OAuth credentials; real Google login cannot be completed until those are configured. See [Google's server OAuth setup](https://developers.google.com/identity/protocols/oauth2/web-server) and [OpenID Connect documentation](https://developers.google.com/identity/openid-connect/openid-connect).

## Administrator profile browser

The admin dashboard is protected **only by `ADMIN_TOKEN` in the server’s `.env`**. Ordinary local or Google account logins do not grant admin access. The previous `ADMIN_USER_IDS` setting and account grant/revoke commands no longer authorize anyone.

Admin access is disabled in a fresh installation until a token is configured. If your existing `.env` already contains a generated token, keep using it. To create or rotate it:

```sh
node scripts/admin-token.js rotate
./app.sh restart
```

The helper writes a cryptographically random 64-character token to `.env`, keeps other settings, removes the obsolete admin-ID setting, and restricts `.env` permissions to its owner. It does not print the token or read profiles. Open `.env` locally and copy the value after `ADMIN_TOKEN=`.

Visit **http://linux-al-ml-beast.singhs:3174/#admin**, enter the token in the password field, and choose **Unlock admin**. You do not need a regular user account. Never put the token in the URL. The app sends it in the login request body, compares it on the server, clears the form, and issues an independent random HttpOnly/SameSite cookie valid for one hour. The actual token is not put in URLs, API responses, cookies, or browser local/session storage. Use HTTPS or a trusted encrypted VPN when sending the token across a network; ordinary HTTP does not encrypt it.

The dashboard is read-only. It supports search, pagination, account details, progress in both modes, saved answers, completed results, reflection notes, and per-profile JSON downloads. Password hashes, salts, Google subject IDs, OAuth credentials, and session data are excluded. Browser-only guest data cannot be reviewed.

Choose **Lock admin dashboard** when finished. This invalidates the admin session while preserving any regular user login. Signing out of a regular account in the same browser at the same app address also locks admin access. A server restart invalidates all sessions; rotate the token and restart to replace the shared secret. A blank token or one shorter than 32 characters disables admin access. Failed token attempts are rate limited independently of user login attempts. Protected admin endpoints enforce the token-session check on every request; showing or changing client UI cannot bypass it.

## Privacy and storage

Guest answers and notes stay in browser local storage for the exact origin. Signed-in answers and notes are stored in `data/profiles.json` on the computer running the server. Ordinary accounts can access only their own profiles through the API; holders of the admin token can review all server-stored accounts, assessment responses, results, and reflection notes. Passwords use salted scrypt hashes. User sessions use random, HttpOnly, SameSite cookies and expire after seven days; separate admin sessions expire after one hour. Sign-out invalidates the applicable sessions. Sessions are held in memory, so restarting the server signs everyone out while retaining saved profiles.

The app has no analytics, external fonts, or third-party browser scripts. Google sign-in communicates with Google and needs internet access; local account login works offline. Google tokens are not persisted. The computer operator can read local data files; this is not encrypted storage or a hosted multi-user service. The server binds to all IPv4 interfaces by default for LAN access; set `HOST=127.0.0.1` for this computer only. Run only one server process against a data directory. `DATA_DIR` can select another private directory outside `public/`. Back it up to retain accounts and results; it and `.env` are gitignored.

Assessment profile writes require an allowlisted `Origin` and the signed-in account's ID. Admin unlock/lock requests require an allowlisted `Origin` and use a separate token session. Stale tabs cannot save another person's profile after account switching. Registration/login have a per-IP attempt limit. There is no email verification or recovery flow. This app remains intended for local or trusted LAN use; public deployment requires additional operational security and recovery design.

Use **Delete data & start over** on the original 102-statement results to clear only that mode’s answers and note for the active profile (or the guest data if signed out). The paired mode has no reset/delete action in the current UI. It does not delete the account or other people's profiles. On shared devices, sign out when finished. Anyone using an active signed-in browser session can access that profile. Clearing browser storage does not delete server profiles.

Download a text report, export answers as JSON, or use Print / Save PDF. Personal text/PDF reports and answer-only JSON exports do not include reflection notes. Admin per-profile JSON downloads do include both notes and saved assessment data; authentication secrets are excluded. There is no JSON import feature.

## Backups and persistence

`DATA_DIR/profiles.json` holds accounts, password hashes, and both assessment modes. Keep it when updating the source. Stop the server before copying the database for a consistent backup; restore to the same configured data directory with the server stopped. Keep backups private. Back up `.env` separately if you need to preserve Google credentials and the admin token. Guest browser storage is not part of a server backup. Running multiple app processes against the same data directory is unsupported.

## Troubleshooting LAN/VPN and startup

| Symptom | Check |
| --- | --- |
| Port already in use | Stop the existing manual server in its terminal, or stop its managed instance. `app.sh` deliberately does not kill unrelated processes. |
| Config changes have no effect | Restart using `app.sh` or the foreground `--env-file` command. Plain `npm start` does not load `.env`; also check shell overrides. |
| `app.sh status` reports not running but the website responds | The running server was started manually or from a different checkout. The script tracks only its own instance. |
| IP URL works, hostname fails over VPN | Check client DNS; `linux-al-ml-beast.singhs` must resolve to the reachable server address on that device. |
| Both IP and hostname time out | Check VPN routes to the server’s LAN/subnet, client isolation, and the server firewall. If client/server LAN subnets overlap, VPN routing may need adjustment. |
| `Host not allowed` or origin check fails | Add the exact scheme, hostname, and port to `ALLOWED_ORIGINS`, then restart. Do not add `/#account` or other paths. |
| Google button is unavailable on the LAN hostname | Google sign-in is offered only on its configured eligible origin. See [Google setup](docs/google-sign-in.md#lan-and-vpn-access). |
| Admin asks for a token even after account login | Expected: account credentials never unlock admin. Read `ADMIN_TOKEN` locally from `.env`. |
| Saved progress seems missing | Check the account provider, server/`DATA_DIR`, and mode. Guest storage is also specific to browser and origin. |

On a server using UFW, this permits TCP port 3174 from any source that can reach it:

```sh
sudo ufw allow 3174/tcp
sudo ufw status
```

To restrict access instead, choose a source-subnet rule using your actual LAN/VPN subnet. A firewall rule does not configure VPN routing or DNS. [Ubuntu UFW documentation](https://ubuntu.com/server/docs/how-to/security/firewalls/)

## Push the project to GitHub

Create an **empty repository** on [GitHub](https://github.com/new), choosing its visibility yourself. Do not initialize it with a README or license when publishing this existing project. Install Git and configure your Git name/email, then authenticate through your SSH key or Git credential manager. Never embed an access token in the repository URL.

From this project folder:

```sh
./push-github.sh --repo git@github.com:YOUR_USERNAME/YOUR_REPOSITORY.git --message "Initial project"
```

An HTTPS URL such as `https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git` is also supported. For later updates:

```sh
./push-github.sh --message "Update assessments"
```

The script initializes Git on `main` when needed; existing repositories keep their current branch. `--branch NAME` selects the initial branch or requires that branch already be checked out. It runs the publication guard, stages **all non-ignored changes**, commits if needed, and pushes to `origin`. It does not create a GitHub repository, change an existing remote, force-push, or resolve merge conflicts. If a remote already has commits, reconcile them manually before retrying. A failed push leaves the local commit intact.

`.env` and extra `.env` copies, profile databases, `data/`, `.run/`, machine-local credential/agent directories (`.aws/`, `.ssh/`, `.codex/`, `.agents/`), and dependencies are excluded. Only `.env.example` is eligible as an environment template. The guard also refuses sensitive paths already tracked or present in local Git history, checks staged content against locally configured admin/Google secrets, and flags common private-key/token patterns. It reports paths, never secret values. These are targeted checks, not a complete secret audit: review your diff before running the script, and do not add private files under other names. The script does not rewrite history or rotate credentials.

You can run the guard separately inside an initialized repository:

```sh
node scripts/github-preflight.js
```

Publishing source does not upload saved profiles or configure GitHub hosting/deployment. The included `.env.example` keeps real credentials blank.

## Verify

```sh
npm test
```

Tests cover both question banks and scoring methods, timer deadlines and pause/resume state, separate-mode persistence, account isolation, password hashing, origin checks, OAuth redirects/state/cancellation, admin token generation and rotation, denied admin access, secret-free admin responses, attempt limits, and session expiry. Real Google sign-in requires a configured Google client and is not exercised by automated tests.

## Files

- `public/data.js`: independently authored questions, descriptions, exercises, and domain membership.
- `public/scoring.js`: original reflection validation, scoring, ranking, and reports.
- `public/paired-data.js`: 200 original pairs and stable item IDs.
- `public/paired-scoring.js`: preference scoring, coverage, timer state, and report generation.
- `public/paired-app.js`: timed paired assessment UI and separate persistence.
- `public/app.js`: browser UI and local persistence.
- `public/styles.css`: responsive and print styles.
- `server.js`: local static server and authentication API routing.
- `auth.js`: local account authentication, Google OAuth, sessions, and profile persistence.
- `network.js`: listener configuration and trusted LAN origins.
- `public/admin-app.js`: read-only admin dashboard.
- `public/admin-data.js`: explicit safe admin response projections.
- `scripts/admin-token.js`: generates/rotates the server-local admin token without printing it.
- `scripts/admin-users.js`: migration notice for the removed account-based admin mechanism.
- `app.sh`: Linux background start/stop/restart/status helper.
- `push-github.sh`: source commit/push helper for an existing GitHub remote.
- `scripts/github-preflight.js`: targeted credential and private-file publication checks.
- `.env.example`: application, network, Google OAuth, storage, and admin-token configuration template.
- `docs/google-sign-in.md`: Google client setup and callback troubleshooting.

## Attribution

Theme names and domain membership reference [Gallup's public theme directory](https://www.gallup.com/cliftonstrengths/en/253715/34-cliftonstrengths-themes.aspx) and [four domains](https://www.gallup.com/cliftonstrengths/en/253736/cliftonstrengths-domains.aspx). All questionnaire items, summaries, and exercises in this project are original. This is an independent project, not affiliated with or endorsed by Gallup. CliftonStrengths® and StrengthsFinder® are Gallup trademarks.

For an official assessment and report, visit [Gallup](https://www.gallup.com/cliftonstrengths/en/254033/strengthsfinder.aspx).
