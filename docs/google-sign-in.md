# Set up Google sign-in

This guide supplies `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for Strengths Atlas. Create one OAuth client for this app; each person then signs in with their own Google account. Configuration and code were checked on October 22, 2026. See the [configuration reference](../README.md#configuration) for all environment variables.

## 1. Configure a Google Cloud project

Open [Google Cloud Console](https://console.cloud.google.com/), select a project or create one named **Strengths Atlas**, then open [Google Auth Platform](https://console.cloud.google.com/auth/overview).

If prompted, click **Get started**. In **Branding**, enter the app name, user support email, and developer contact email. In **Audience**, choose **External** for personal Gmail accounts; **Internal** is for an eligible Workspace organization. For initial testing, add your intended users under **Audience → Test users → Add users**. Save the setup. [Google consent-screen instructions](https://developers.google.com/workspace/guides/configure-oauth-consent)

Under **Data Access**, select only the basic identity scopes used by this app: `openid`, `https://www.googleapis.com/auth/userinfo.email`, and `https://www.googleapis.com/auth/userinfo.profile` (the latter two correspond to the app's `email` and `profile` scope aliases). No Gmail permissions are used.

## 2. Create the client and save its credentials

In **Google Auth Platform → Clients → Create client**, choose **Web application**, name it **Strengths Atlas local**, and set **Authorized redirect URIs** to:

```text
http://localhost:3174/auth/google/callback
```

Click **Create**, then copy the **Client ID** and **Client secret** (or download the client JSON) immediately. Google shows new secrets only at creation. Use the `client_id` and `client_secret` values from the same client. This server redirect flow does not require an **Authorized JavaScript origins** entry. [Google client-creation instructions](https://developers.google.com/identity/protocols/oauth2/web-server#creatingcred)

## 3. Update this project's .env

Edit your existing `.env`; preserve its other settings. Only if `.env` does not exist, create it from `.env.example` first.

```dotenv
PORT=3174
APP_ORIGIN=http://localhost:3174
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3174/auth/google/callback
HOST=0.0.0.0
ALLOWED_ORIGINS=http://linux-al-ml-beast.singhs:3174
```

Replace the two credential placeholders with the values you just saved. Put the actual secret only in `.env`, which is gitignored; keep `.env.example` as a template. The downloaded JSON is not loaded by this app. Do not put the secret in `public/` or browser JavaScript.

The app uses `GOOGLE_REDIRECT_URI` for both authorization and token exchange. If omitted, it defaults to `APP_ORIGIN + /auth/google/callback`. The redirect must use the same origin as `APP_ORIGIN` so the OAuth state cookie stays with the sign-in browser. Custom callback paths are supported under `/auth/`, except `/auth/google`; query strings and fragments are not supported. Keep `APP_ORIGIN` free of a trailing slash or path. The registered callback must match exactly, including the port and scheme. [Google redirect matching rules](https://developers.google.com/identity/protocols/oauth2/web-server#redirect-uri)

## 4. Restart and test on the server computer

```sh
npm install
./app.sh restart
./app.sh status
```

If you started the server manually, stop it in its terminal before using `app.sh`. The script loads `.env` automatically. As foreground alternatives, run `node --env-file=.env server.js` or `npm run start:google`. Plain `npm start` does not read `.env`. Existing shell environment variables take precedence over `.env`.

On the computer running the app, open **http://localhost:3174/#account**, click **Continue with Google**, and sign in. Your profile should show your Google name/email. Both assessment modes save independently to that account. Sign out to let another person sign in. Local accounts with matching email addresses remain separate. Google login never grants admin access; the [admin dashboard](../README.md#administrator-profile-browser) requires the separate `ADMIN_TOKEN`.

## LAN and VPN access

The ordinary app works at `http://linux-al-ml-beast.singhs:3174/`, but that address is not a valid Google web callback: it uses HTTP and a private hostname. Adding it to `ALLOWED_ORIGINS` enables app access, not Google OAuth eligibility.

For Google login from another device, use an HTTPS hostname under a real domain you control, such as `https://strengths.your-domain.com`, with a valid certificate and a reverse proxy to the app. The domain may resolve privately for LAN/VPN users. Google requires HTTPS and an eligible domain for non-localhost callbacks, and excludes raw LAN IPs. [Google redirect URI validation](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation)

Then:

1. Set `APP_ORIGIN=https://strengths.your-domain.com` and `GOOGLE_REDIRECT_URI=https://strengths.your-domain.com/auth/google/callback`.
2. Register `https://strengths.your-domain.com/auth/google/callback` on the same Google OAuth client.
3. Preserve that hostname in the reverse proxy's Host header; the configured `APP_ORIGIN` is automatically trusted.
4. Restart the app and open the HTTPS URL on every device.

With `APP_ORIGIN=http://localhost:3174`, Google sign-in is offered only at localhost on the server computer. A localhost callback opened on your phone points to the phone. Local email/password accounts remain available through the LAN hostname.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No Google button | Both credential variables must be set; restart and use the configured `APP_ORIGIN`. |
| `redirect_uri_mismatch` | Check `GOOGLE_REDIRECT_URI` against the exact callback registered on the client, including its configured callback path, scheme, port, and trailing-slash choice. The default path is `/auth/google/callback`; custom `/auth/` callback paths must match exactly. |
| App fails at startup with a redirect configuration error | `GOOGLE_REDIRECT_URI` must use the same origin as `APP_ORIGIN`, a path under `/auth/` other than `/auth/google`, and no query, fragment, or embedded credentials. |
| `invalid_client` or generic callback failure | Check that ID and secret belong to the same Web application client and that the secret has not been disabled; restart after editing `.env`. |
| Audience/access restriction | Review External/Internal selection, test users, and any Workspace organization policy. |
| Google callback cannot connect | Localhost works only on the server computer. Other devices need the shared HTTPS address. |
| `Host not allowed` | Add the full app origin to `ALLOWED_ORIGINS` and restart. This alone does not make it a valid Google callback. |

Startup diagnostics are in `.run/app.log`. Do not share credentials or full OAuth callback URLs when troubleshooting.
