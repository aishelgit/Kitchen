import {Location, Zmanim, HDate, HebrewCalendar, flags} from '@hebcal/core';

// ---- settings (edit these if needed) ----
const HOME = {lat: 39.373, lon: -76.668, tz: 'America/New_York', name: 'Baltimore'};
const JLM = {tz: 'Asia/Jerusalem', name: 'Jerusalem'};
const CANDLE_MINS = 18;      // Baltimore candle lighting, minutes before sunset
const HAVDALAH_DEG = 8.5;    // havdalah / tzeit: sun 8.5° below horizon
// -----------------------------------------

const homeLoc = new Location(HOME.lat, HOME.lon, false, HOME.tz, HOME.name, 'US');
const jlmLoc = Location.lookup('Jerusalem');
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (d, tz, o = {hour: 'numeric', minute: '2-digit'}) => new Intl.DateTimeFormat('en-US', {timeZone: tz, ...o}).format(d);
const tm = (d, tz = HOME.tz) => fmt(d, tz).replace(' AM', ' am').replace(' PM', ' pm');
const ymd = (d, tz) => fmt(d, tz, {year: 'numeric', month: '2-digit', day: '2-digit'});
const dur = ms => { const m = Math.round(ms / 6e4), h = Math.floor(m / 60); return h ? `${h} hr ${m % 60} min` : `${m} min`; };

let state = {day: '', zmanim: [], sunrise: null, sunset: null, alot: null, tzeit: null, events: [], shabbat: null, jlmCandles: null};

// Hebcal works on the *local* calendar date; build a Date at local noon for HOME's date.
function homeNoon(now) {
  const [m, d, y] = ymd(now, HOME.tz).split('/').map(Number);
  return new Date(y, m - 1, d, 12);
}

function computeDay(now) {
  const day = homeNoon(now);
  const z = new Zmanim(homeLoc, day, false);
  const list = [
    ['Alot hashachar', 'עלות השחר', z.alotHaShachar()],
    ['Misheyakir', 'משיכיר', z.misheyakir()],
    ['Sunrise', 'הנץ החמה', z.sunrise()],
    ['Shema (MGA)', 'סוף זמן ק״ש מג״א', z.sofZmanShmaMGA()],
    ['Shema (GRA)', 'סוף זמן ק״ש גר״א', z.sofZmanShma()],
    ['Tefila (GRA)', 'סוף זמן תפילה', z.sofZmanTfilla()],
    ['Chatzot', 'חצות', z.chatzot()],
    ['Mincha gedola', 'מנחה גדולה', z.minchaGedola()],
    ['Plag hamincha', 'פלג המנחה', z.plagHaMincha()],
    ['Sunset', 'שקיעה', z.sunset()],
    ['Tzeit hakochavim', 'צאת הכוכבים', z.tzeit(HAVDALAH_DEG)],
  ].filter(r => r[2] && !isNaN(r[2]));
  const start = new Date(+day - 2 * 864e5), end = new Date(+day + 15 * 864e5);
  const events = HebrewCalendar.calendar({start, end, location: homeLoc, candlelighting: true,
    candleLightingMins: CANDLE_MINS, havdalahDeg: HAVDALAH_DEG, sedrot: true, il: false});
  const jlmEv = HebrewCalendar.calendar({start: day, end: new Date(+day + 8 * 864e5), location: jlmLoc,
    candlelighting: true, candleLightingMins: 40, il: true});
  state = {day: ymd(now, HOME.tz), zmanim: list, sunrise: z.sunrise(), sunset: z.sunset(),
    alot: z.alotHaShachar(), tzeit: z.tzeit(HAVDALAH_DEG), events, hd: new HDate(day),
    jlmCandles: jlmEv.find(e => e.getDesc() === 'Candle lighting' && e.eventTime > now)};
  renderZmanim(now); renderShabbat(now); renderHeb.last = null; renderHeb(now);
}

// Hebrew date rolls over at sunset
function renderHeb(now = new Date()) {
  const eve = state.sunset && now > state.sunset, hd = eve ? state.hd.next() : state.hd;
  if (renderHeb.last === eve) return; renderHeb.last = eve;
  $('hebEn').textContent = hd.render('en') + (eve ? ' (from sunset)' : '');
  $('hebHe').textContent = hd.renderGematriya();
}

function renderZmanim(now) {
  const next = state.zmanim.find(r => r[2] > now);
  $('zlist').innerHTML = state.zmanim.map(([en, he, t]) => {
    const cls = t <= now ? 'past' : (t === next?.[2] ? 'next' : '');
    return `<li class="${cls}"><span class="zt">${esc(tm(t))}</span><span class="zn">${esc(en)}` +
      (cls === 'next' ? `<em class="zin">in ${esc(dur(t - now))}</em>` : '') + `</span><span class="zh" lang="he" dir="rtl">${esc(he)}</span></li>`;
  }).join('');
  drawArc(now);
}

// Is "now" inside a candle-lighting → havdalah window?
function shabbatWindow(now) {
  const ev = state.events.filter(e => e.eventTime);
  for (const c of ev.filter(e => e.getDesc() === 'Candle lighting' && e.eventTime <= now)) {
    const h = ev.find(e => e.getDesc() === 'Havdalah' && e.eventTime > c.eventTime);
    if (h && now < h.eventTime) return h;
  }
  return null;
}

function renderShabbat(now) {
  const ev = state.events.filter(e => e.eventTime ? e.eventTime > new Date(+now - 6 * 36e5) : e.getDate().greg() >= homeNoon(new Date(+now - 864e5)));
  const candles = ev.find(e => e.getDesc() === 'Candle lighting' && e.eventTime > now);
  const havdalah = ev.find(e => e.getDesc() === 'Havdalah' && e.eventTime > now);
  const parsha = ev.find(e => e.getFlags() & flags.PARSHA_HASHAVUA);
  const inShabbat = shabbatWindow(now);
  document.body.classList.toggle('shabbos', !!inShabbat);
  $('shTitle').textContent = inShabbat ? 'Shabbat Shalom' : (parsha ? parsha.render('en') : 'This Shabbat');
  const rows = [];
  $('shSub').textContent = inShabbat && parsha ? parsha.render('en') : '';
  if (candles && !inShabbat) rows.push([fmt(candles.eventTime, HOME.tz, {weekday: 'short'}) + ' ' + tm(candles.eventTime), 'Candle lighting']);
  if (havdalah) rows.push([fmt(havdalah.eventTime, HOME.tz, {weekday: 'short'}) + ' ' + tm(havdalah.eventTime), 'Havdalah']);
  if (state.jlmCandles && !inShabbat) rows.push([fmt(state.jlmCandles.eventTime, JLM.tz, {weekday: 'short'}) + ' ' + tm(state.jlmCandles.eventTime, JLM.tz), 'Jerusalem candles']);
  $('shRows').innerHTML = rows.map(([t, l]) => `<li><span class="zt">${esc(t)}</span><span class="zn">${esc(l)}</span></li>`).join('');

  // Coming up: holidays, Rosh Chodesh, Chanukah candles (next 8 days, skip minor/modern days)
  const skip = flags.MODERN_HOLIDAY | flags.PARSHA_HASHAVUA | flags.DAF_YOMI | flags.OMER_COUNT;
  const seen = new Set(), up = [];
  for (const e of ev) {
    const d = e.getDesc();
    if (e.getFlags() & skip || ['Candle lighting', 'Havdalah', 'Chag HaBanot'].includes(d)) continue;
    let key = e.render('en');
    if (e.getFlags() & flags.CHANUKAH_CANDLES) {  // show only the next night of Chanukah
      if (seen.has('chanukah')) continue;
      const n = parseInt(d.split(': ')[1]); key = `Chanukah, ${n} candle${n > 1 ? 's' : ''}`;
    }
    if (seen.has(key)) continue; seen.add(key);
    if (e.getFlags() & flags.CHANUKAH_CANDLES) seen.add('chanukah');
    const when = e.eventTime || e.getDate().greg();
    const isToday = ymd(when, HOME.tz) === state.day;
    if (!e.eventTime && when < homeNoon(now) && !isToday) continue;
    up.push([isToday ? (e.eventTime ? 'Tonight ' + tm(when) : 'Today') : fmt(when, HOME.tz, {weekday: 'short', month: 'short', day: 'numeric'}), key]);
    if (up.length >= 4) break;
  }
  $('upList').innerHTML = up.length ? up.map(([t, l]) => `<li><span class="zt">${esc(t)}</span><span class="zn">${esc(l)}</span></li>`).join('') : '<li class="empty">Nothing special this week</li>';
}

// ---- sun arc: the day from sunrise to sunset ----
const arc = $('arc');
function drawArc(now = new Date()) {
  const W = arc.clientWidth, H = arc.clientHeight; if (!W || !H) return;
  const {sunrise: sr, sunset: ss} = state; if (!sr || !ss) return;
  const pad = 22, cx = W / 2, r = Math.min(W / 2 - pad, H - 30), base = H - 14;
  const pt = f => [cx - r * Math.cos(Math.PI * f), base - r * Math.sin(Math.PI * f)];
  const frac = t => Math.min(1, Math.max(0, (t - sr) / (ss - sr)));
  const f = frac(now), up = now > sr && now < ss;
  const [sx, sy] = pt(f);
  const ticks = state.zmanim.filter(z => z[2] > sr && z[2] < ss).map(z => { const [x, y] = pt(frac(z[2])); return `<circle cx="${x}" cy="${y}" r="3" class="tick${z[2] <= now ? ' done' : ''}"/>`; }).join('');
  const arcPath = `M${cx - r},${base} A${r},${r} 0 0 1 ${cx + r},${base}`;
  const doneLen = Math.PI * r * f;
  arc.innerHTML = `<line x1="${pad / 2}" y1="${base}" x2="${W - pad / 2}" y2="${base}" class="horizon"/>
    <path d="${arcPath}" class="track"/>
    <path d="${arcPath}" class="done" stroke-dasharray="${doneLen} 99999"/>${ticks}
    ${up ? `<circle cx="${sx}" cy="${sy}" r="16" class="glow"/><circle cx="${sx}" cy="${sy}" r="9" class="sun"/>` : ''}
    <text x="${cx - r}" y="${base + 13}" class="lab" text-anchor="start">${esc(tm(sr))}</text>
    <text x="${cx + r}" y="${base + 13}" class="lab" text-anchor="end">${esc(tm(ss))}</text>`;
  $('arcNote').textContent = up ? `${dur(ss - now)} until sunset` : (now < sr ? `Sunrise in ${dur(sr - now)}` : 'After sunset');
}
const ro = new ResizeObserver(() => drawArc()); ro.observe(arc);

// ---- clocks ----
function tickClocks(now) {
  const hm = fmt(now, HOME.tz, {hour: 'numeric', minute: '2-digit'}).split(' ');
  $('homeT').textContent = hm[0]; $('homeAp').textContent = hm[1].toLowerCase();
  $('homeD').textContent = fmt(now, HOME.tz, {weekday: 'long', month: 'long', day: 'numeric'});
  const jm = fmt(now, JLM.tz, {hour: 'numeric', minute: '2-digit'}).split(' ');
  $('jlmT').textContent = jm[0]; $('jlmAp').textContent = jm[1].toLowerCase();
  const jDay = fmt(now, JLM.tz, {weekday: 'long'}), hDay = fmt(now, HOME.tz, {weekday: 'long'});
  const diff = Math.round((new Date(now.toLocaleString('en-US', {timeZone: JLM.tz})) - new Date(now.toLocaleString('en-US', {timeZone: HOME.tz}))) / 36e5);
  $('jlmD').textContent = `${jDay === hDay ? 'Today' : jDay} · ${diff >= 0 ? '+' : ''}${diff} hrs`;
  const jh = Number(fmt(now, JLM.tz, {hour: 'numeric', hour12: false}));
  $('jlmIcon').className = 'dot ' + (jh >= 6 && jh < 18 ? 'day' : 'night');
  // night look between tzeit and alot (unless the viewer forces a theme)
  const root = document.documentElement;
  if (!root.dataset.theme || root.dataset.auto) {
    const night = state.tzeit && state.alot && (now > state.tzeit || now < state.alot);
    root.dataset.auto = '1'; root.dataset.theme = night ? 'dark' : 'light';
  }
}

// ---- weather (Open-Meteo, no key needed) ----
const WMO = {0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
  56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers',
  95: 'Thunderstorms', 96: 'Thunderstorms', 99: 'Thunderstorms'};
function renderWeather(w) {
  const c = w.current, d = w.daily;
  $('wNow').textContent = Math.round(c.temperature_2m) + '°';
  $('wDesc').textContent = WMO[c.weather_code] || '';
  $('wHiLo').textContent = `High ${Math.round(d.temperature_2m_max[0])}° · Low ${Math.round(d.temperature_2m_min[0])}° · Rain ${d.precipitation_probability_max[0] ?? 0}%`;
  $('wDays').innerHTML = d.time.slice(1, 4).map((t, i) => `<li><span>${esc(fmt(new Date(t + 'T12:00'), HOME.tz, {weekday: 'short'}))}</span><b>${Math.round(d.temperature_2m_max[i + 1])}°</b><i>${Math.round(d.temperature_2m_min[i + 1])}°</i></li>`).join('');
  $('weather').classList.remove('off');
}
async function loadWeather() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${HOME.lat}&longitude=${HOME.lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&temperature_unit=fahrenheit&timezone=${encodeURIComponent(HOME.tz)}&forecast_days=4`;
  try {
    const w = await (await fetch(url)).json(); renderWeather(w);
    try { localStorage.setItem('kw', JSON.stringify(w)); } catch (e) {}
  } catch (e) {
    try { const w = JSON.parse(localStorage.getItem('kw')); if (w) return renderWeather(w); } catch (e2) {}
    $('wDesc').textContent = 'Weather shows when this page runs on the tablet';
  }
}

// ---- Ask Gemini (needs Fully's "Enable JavaScript Interface" setting) ----
$('gemini').addEventListener('click', ev => {
  ev.preventDefault();
  const hint = $('gemHint');
  if (!window.fully) { hint.textContent = 'To use this button, turn on Fully Settings → Advanced Web Settings → Enable JavaScript Interface.'; return; }
  try { fully.startApplication('com.google.android.apps.bard'); hint.textContent = ''; }
  catch (e) { try { fully.startIntent('intent:#Intent;action=android.intent.action.VOICE_COMMAND;end'); } catch (e2) { hint.textContent = 'Could not open Gemini: ' + e; } }
});

// ---- main loop ----
function loop() {
  const now = new Date();
  if (ymd(now, HOME.tz) !== state.day) computeDay(now);
  tickClocks(now);
  if (now.getSeconds() === 0 || !loop.ran) { renderZmanim(now); renderShabbat(now); renderHeb(now); loop.ran = true; }
}
loop(); setInterval(loop, 1000);
loadWeather(); setInterval(loadWeather, 15 * 6e4);
// reload once a day at ~3am so the page never goes stale
setInterval(() => { if (fmt(new Date(), HOME.tz, {hour: 'numeric', minute: '2-digit', hour12: false}) === '03:00') location.reload(); }, 6e4);
