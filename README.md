# Kitchen dashboard

A kitchen-counter display for a Galaxy Tab running Fully Kiosk Browser:
Baltimore and Jerusalem clocks, Hebrew date, today's zmanim for 21209,
Shabbat and holiday times, weather, and an "Ask Gemini" button.

- Live page: https://aishelgit.github.io/kitchen/
- Edit `src/app.js` (settings at the top) or `src/template.html`, then run
  `npm install && node build.mjs` to regenerate `index.html`.
- Zmanim are calculated in the page with @hebcal/core; weather comes from Open-Meteo.
