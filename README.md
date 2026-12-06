# FullYear Web (prototype)

See your whole year on one screen: Year, Month, Week and Day views for Google Calendar.
A static, installable PWA with no backend. Google Calendar is accessed directly from the
browser with OAuth; events go only between your browser and Google.

Without a Google client ID the app runs in demo mode with sample events stored on the device.

## Google setup (once)

1. Create a project at https://console.cloud.google.com/.
2. APIs & Services → Library → enable **Google Calendar API**.
3. OAuth consent screen → User type **External**, publishing status **Testing**,
   add your own Google account under **Test users**.
   Scopes: `calendar.calendarlist.readonly` and `calendar.events`.
4. Credentials → Create credentials → **OAuth client ID** → **Web application**.
   - Authorized JavaScript origins: `https://claritytoolslab.github.io`, `http://localhost:8765`
   - Authorized redirect URIs: `https://claritytoolslab.github.io/fullyear-web/`, `http://localhost:8765/`
5. Put the client ID in `js/config.js`.

While the project is in Testing, only listed test users (max 100) can sign in and no Google
verification is needed. Access tokens last about an hour; the app then asks you to reconnect.

## Run locally

```bash
python3 -m http.server 8765
```

Open http://localhost:8765/.

## Keyboard

⌘K or / quick add · ← → previous/next · T today · Y M W D switch view ·
drag across days to create a multi-day event.
