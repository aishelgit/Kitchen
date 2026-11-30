# Kitchen dashboard

A kitchen-counter display for a Galaxy Tab running Fully Kiosk Browser:
Baltimore and Jerusalem clocks, Hebrew date, today's zmanim for 21209,
Shabbat and holiday times, weather, and an "Ask Gemini" button.

- Live page: https://aishelgit.github.io/Kitchen/
- Edit `src/app.js` (settings at the top) or `src/template.html`, then run
  `npm install && node build.mjs` to regenerate `index.html`.
- Zmanim are calculated in the page with @hebcal/core; weather comes from Open-Meteo.

## Family calendar (optional)
`apps-script/Code.gs` is a Google Apps Script web app that returns the next week's
events. Deploy it, then add `?cal=<web app URL>?key=<your key>` (URL-encoded) to the
Fully Start URL. The key lives only in Fully's settings, never in this public repo.
