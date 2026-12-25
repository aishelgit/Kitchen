import {Location, Zmanim, HDate, HebrewCalendar, flags} from '@hebcal/core';
import {DafYomi} from '@hebcal/learning';
import {WORDS} from './words.js';

// ---- settings (edit these if needed) ----
const HOME = {lat: 39.373, lon: -76.668, tz: 'America/New_York', name: 'Baltimore'};
const JLM = {tz: 'Asia/Jerusalem', name: 'Jerusalem'};
const CANDLE_MINS = 18;      // Baltimore candle lighting, minutes before sunset
const HAVDALAH_DEG = 8.5;    // havdalah / tzeit: sun 8.5° below horizon
const ALIYAH = '2027-07-26';  // aliyah date
// Upcoming trips: kept OUT of this public code. Add to the tablet's Start URL, e.g. &trip=Name|YYYY-MM-DDTHH:MM
// (several &trip= allowed). They're remembered on the tablet; each disappears after its departure time.
const TRIPS = (() => {
  let list = new URLSearchParams(location.search).getAll('trip');
  try { if (list.length) localStorage.setItem('kTrips', JSON.stringify(list)); else list = JSON.parse(localStorage.getItem('kTrips') || '[]'); } catch (e) {}
  return list.map(t => t.split('|')).filter(([n, w]) => n && w && !isNaN(new Date(w))).map(([n, w]) => [n, w, '']);
})();
const BINS = {5: 'Trash', 1: 'Recycling'};  // pickup weekday (0=Sun) → what
const CANDLE_WARN = [30, 15, 10, 5, 0];  // spoken reminders, minutes before candle lighting (0 = at candle lighting)
const NO_HIGHLIGHT = [];  // zmanim listed but never highlighted as next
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

function zmanimFor(day) {
  const z = new Zmanim(homeLoc, day, false);
  return [
    ['Misheyakir', 'משיכיר', z.misheyakir()],
    ['Sunrise', 'הנץ החמה', z.sunrise()],
    ['Latest Shema', 'סוף זמן ק״ש גר״א', z.sofZmanShma()],
    ['Tefila (GRA)', 'סוף זמן תפילה', z.sofZmanTfilla()],
    ['Chatzot', 'חצות', z.chatzot()],
    ['Plag hamincha', 'פלג המנחה', z.plagHaMincha()],
    ['Sunset', 'שקיעה', z.sunset()],
    ['Tzeit hakochavim', 'צאת הכוכבים', z.tzeit(HAVDALAH_DEG)],
  ].filter(r => r[2] && !isNaN(r[2]));
}

function computeDay(now) {
  const day = homeNoon(now);
  const z = new Zmanim(homeLoc, day, false);
  const list = zmanimFor(day);
  const start = new Date(+day - 2 * 864e5), end = new Date(+day + 15 * 864e5);
  const events = HebrewCalendar.calendar({start, end, location: homeLoc, candlelighting: true,
    candleLightingMins: CANDLE_MINS, havdalahDeg: HAVDALAH_DEG, sedrot: true, il: false});
  const jlmEv = HebrewCalendar.calendar({start: day, end: new Date(+day + 8 * 864e5), location: jlmLoc,
    candlelighting: true, candleLightingMins: 40, il: true});
  state = {day: ymd(now, HOME.tz), zmanim: list, sunrise: z.sunrise(), sunset: z.sunset(),
    alot: z.alotHaShachar(), tzeit: z.tzeit(HAVDALAH_DEG), events, hd: new HDate(day),
    jlmCandles: jlmEv.find(e => e.getDesc() === 'Candle lighting' && e.eventTime > now)};
  try { $('daf').textContent = new DafYomi(day).render('en'); } catch (e) { $('daf').textContent = ''; }
  renderZmanim(now); renderShabbat(now); renderHeb.last = null; renderHeb(now); renderCountdown(now); renderBins(now); renderWord(day); renderTrips(now);
}

// ---- Hebrew word of the day ----
function wordFor(date) {
  const start = Date.UTC(date.getFullYear(), 0, 0), n = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 864e5);
  return WORDS[(n + date.getFullYear() * 7) % WORDS.length];
}
function renderWord(day) {
  const [he, tr, en] = wordFor(day);
  $('wordHe').textContent = he; $('wordTr').textContent = tr; $('wordEn').textContent = en;
}

// ---- aliyah countdown ----
function renderCountdown(now) {
  const [y, m, d] = ALIYAH.split('-').map(Number);
  const [tm_, td, ty] = ymd(now, HOME.tz).split('/').map(Number);
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm_ - 1, td)) / 864e5);
  $('aliyahN').textContent = days > 0 ? days.toLocaleString('en-US') : '0';
  $('aliyahL').textContent = days > 1 ? 'days until aliyah' : days === 1 ? 'day until aliyah!' : 'Welcome home!';
}

// ---- trip countdown ----
function renderTrips(now) {
  const el = $('trips');
  const [tm_, td, ty] = ymd(now, HOME.tz).split('/').map(Number);
  const items = TRIPS.map(([name, when, note]) => {
    const dep = new Date(when), [y, m, d] = when.slice(0, 10).split('-').map(Number);
    const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm_ - 1, td)) / 864e5);
    if (dep < now) return '';
    const when2 = days > 1 ? fmt(dep, HOME.tz, {weekday: 'short', month: 'short', day: 'numeric'}) : `leaving ${tm(dep)}`;
    const head = days > 1 ? `<b>${days} days</b><span>until ${esc(name)}</span>` : `<b>${esc(name)} ${days === 1 ? 'tomorrow' : 'today'}!</b>`;
    return `<li>${head}<small>${esc([when2, note].filter(Boolean).join(' · '))}</small></li>`;
  }).filter(Boolean);
  el.innerHTML = items.join(''); el.hidden = !items.length;
}

// ---- trash & recycling: evening before (from 4pm) and the morning of (until noon) ----
function renderBins(now) {
  const wd = new Date(ymd(now, HOME.tz)).getDay(), hr = Number(fmt(now, HOME.tz, {hour: 'numeric', hour12: false}));
  let msg = '';
  if (BINS[(wd + 1) % 7] && hr >= 16) msg = `${BINS[(wd + 1) % 7]} pickup tomorrow — put the bins out tonight`;
  else if (BINS[wd] && hr < 12) msg = `${BINS[wd]} pickup today — bins out by the curb`;
  $('bins').textContent = msg;
}

// Hebrew date rolls over at sunset
function renderHeb(now = new Date()) {
  const eve = state.sunset && now > state.sunset, hd = eve ? state.hd.next() : state.hd;
  if (renderHeb.last === eve) return; renderHeb.last = eve;
  $('hebEn').textContent = hd.render('en') + (eve ? ' (from sunset)' : '');
  $('hebHe').textContent = hd.renderGematriya();
}

function renderZmanim(now) {
  const next = state.zmanim.find(r => r[2] > now && !NO_HIGHLIGHT.includes(r[0]));
  $('zlist').innerHTML = state.zmanim.map(([en, he, t]) => {
    const cls = t <= now ? 'past' : (t === next?.[2] ? 'next' : '');
    return `<li class="${cls}"><span class="zt">${esc(tm(t))}</span><span class="zn">${esc(en)}` +
      (cls === 'next' ? `<em class="zin">in ${esc(dur(t - now))}</em>` : '') + `</span><span class="zh" lang="he" dir="rtl">${esc(he)}</span></li>`;
  }).join('');
  drawArc(now);
}

// Is "now" inside a candle-lighting → havdalah window?
const TEST_UNTIL = new URLSearchParams(location.search).get('test') === 'shabbat' ? Date.now() + 3 * 6e4 : 0;
// pad = minutes of margin on both sides (Shabbat mode runs from 90 min before candles to 90 min after tzeit)
const SAFETY_MIN = 90;
function shabbatWindow(now, pad = 0) {
  if (+now < TEST_UNTIL) return {test: true};
  const ev = state.events.filter(e => e.eventTime), p = pad * 6e4;
  for (const c of ev.filter(e => e.getDesc() === 'Candle lighting' && +e.eventTime - p <= now)) {
    const h = ev.find(e => e.getDesc() === 'Havdalah' && e.eventTime > c.eventTime);
    if (h && +now < +h.eventTime + p) return h;
  }
  return null;
}

function renderShabbat(now) {
  const ev = state.events.filter(e => e.eventTime ? e.eventTime > new Date(+now - 6 * 36e5) : e.getDate().greg() >= homeNoon(new Date(+now - 864e5)));
  const candles = ev.find(e => e.getDesc() === 'Candle lighting' && e.eventTime > now);
  const havdalah = ev.find(e => e.getDesc() === 'Havdalah' && e.eventTime > now);
  const inShabbat = shabbatWindow(now);
  const satDone = now.getDay() === 6 && !inShabbat && state.sunset && now > state.sunset;   // motzei Shabbat: show next week's parsha
  const parsha = ev.find(e => (e.getFlags() & flags.PARSHA_HASHAVUA) && !(satDone && ymd(e.getDate().greg(), HOME.tz) === state.day));                    // actual Shabbat/Yom Tov: changes what the card says
  const protect = shabbatWindow(now, SAFETY_MIN);          // Shabbat mode: 90 min before candles → 90 min after tzeit
  document.body.classList.toggle('shabbos', !!protect);
  fullyShabbat(!!protect);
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
    if (up.length >= 3) break;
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
// What to wear, from the average daytime (7am–8pm) "feels like" temperature and rain/snow chances
function advice(feels, rain, snowy, early) {
  const coat = feels <= 32 ? 'Winter coat, hat & gloves' : feels <= 42 ? 'Winter coat' : feels <= 62 ? 'Light jacket' : 'No jacket needed';
  const wet = snowy && rain >= 40 ? 'snow likely' : rain >= 50 ? 'bring an umbrella' : rain >= 30 ? 'maybe an umbrella' : '';
  const parts = [coat];
  if (early != null) parts.push(`cold start, feels ${Math.round(early)}° early`);
  if (wet) parts.push(wet);
  return parts.join(' · ');
}
// Summary for forecast day i: high/low, words, rain chance, what to wear
function dayInfo(w, i) {
  const h = w.hourly, d = w.daily, date = d.time[i];
  const idx = h.time.map((t, k) => [t, k]).filter(([t]) => t.startsWith(date) && +t.slice(11, 13) >= 7 && +t.slice(11, 13) <= 20).map(([, k]) => k);
  // Today follows the clock: the advice uses the next 4 hours from now (what you'd need if you walked out the door),
  // and rain/snow look at the rest of today. Other days use 7am–8pm.
  const nowKey = new Date().toLocaleString('sv-SE', {timeZone: HOME.tz}).slice(0, 13).replace(' ', 'T');
  const ahead = h.time.map((t, k) => [t, k]).filter(([t]) => t.startsWith(date) && t.slice(0, 13) >= nowKey).map(([, k]) => k);
  const wearIdx = i === 0 && ahead.length ? ahead.slice(0, 5) : idx;
  const wetIdx = i === 0 && ahead.length ? ahead : idx;
  const feels = wearIdx.reduce((a, k) => a + h.apparent_temperature[k], 0) / (wearIdx.length || 1);
  const rain = Math.max(0, ...wetIdx.map(k => h.precipitation_probability[k] ?? 0));
  const snowy = wetIdx.some(k => [71, 73, 75, 77, 85, 86].includes(h.weather_code[k]));
  // "Cold start": mornings (7–9am) at least 15° colder than the afternoon peak, and actually chilly.
  // Shown for later days, and for today only until 10am.
  const hr = k => +h.time[k].slice(11, 13), at = ks => ks.map(k => h.apparent_temperature[k]);
  const morning = Math.min(...at(idx.filter(k => hr(k) <= 9))), peak = Math.max(...at(idx.filter(k => hr(k) >= 12 && hr(k) <= 17)));
  const nowHr = +fmt(new Date(), HOME.tz, {hour: 'numeric', hour12: false});
  const early = (peak - morning >= 15 && morning <= 45 && (i === 1 || (i === 0 && nowHr < 10))) ? morning : null;
  return {date, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : fmt(new Date(date + 'T12:00'), HOME.tz, {weekday: 'long'}),
          hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]),
          desc: WMO[d.weather_code[i]] || '', rain, tip: advice(feels, rain, snowy, early)};
}
let WX = null;
function renderWeather(w) {
  WX = w;
  const days = [0, 1].map(i => dayInfo(w, i));
  $('wDays').innerHTML = days.map((x, i) => `<li><span class="wl">${x.label}${i === 0 ? ` · now ${Math.round(w.current.temperature_2m)}°` : ''}</span>
    <b>${x.hi}°<i> / ${x.lo}°</i></b><span class="wd">${esc(x.desc)}${x.rain >= 30 ? ` · ${x.rain}% rain` : ''}</span><em>${esc(x.tip)}</em></li>`).join('');
  $('weather').classList.remove('off');
}
async function loadWeather() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${HOME.lat}&longitude=${HOME.lon}&current=temperature_2m&hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=${encodeURIComponent(HOME.tz)}&forecast_days=7`;
  try {
    const w = await (await fetch(url)).json(); renderWeather(w);
    try { localStorage.setItem('kw3', JSON.stringify(w)); } catch (e) {}
  } catch (e) {
    try { const w = JSON.parse(localStorage.getItem('kw3')); if (w) return renderWeather(w); } catch (e2) {}
    $('wNote').textContent = 'Weather shows when this page runs on the tablet';
  }
}

// ---- tap-to-expand panels (closed after 60s untouched; never open on Shabbat) ----
const panel = $('panel');
let panelTimer = 0;
function openPanel(title, html) {
  if (document.body.classList.contains('shabbos')) return;
  $('panelTitle').textContent = title; $('panelBody').innerHTML = html;
  panel.hidden = false; bumpPanel();
}
function closePanel() { panel.hidden = true; clearTimeout(panelTimer); }
function bumpPanel() { clearTimeout(panelTimer); panelTimer = setTimeout(closePanel, 60e3); }
$('panelClose').addEventListener('click', closePanel);
panel.addEventListener('click', e => { if (e.target === panel) closePanel(); else bumpPanel(); });
panel.addEventListener('input', bumpPanel);

function weatherPanel() {
  if (!WX) return;
  const h = WX.hourly, nowIso = new Date().toLocaleString('sv-SE', {timeZone: HOME.tz}).slice(0, 13);
  const hourRows = (date, fromNow) => h.time.map((t, k) => [t, k]).filter(([t]) => {
      const hh = +t.slice(11, 13); return t.startsWith(date) && hh >= 6 && hh <= 22 && hh % 2 === 0 && (!fromNow || t.slice(0, 13) >= nowIso.replace(' ', 'T'));
    }).map(([t, k]) => {
      const r = h.precipitation_probability[k] ?? 0, hh = +t.slice(11, 13);
      return `<tr><td class="ht">${hh % 12 || 12} ${hh < 12 ? 'am' : 'pm'}</td><td><b>${Math.round(h.temperature_2m[k])}°</b></td>
        <td class="soft">feels ${Math.round(h.apparent_temperature[k])}°</td><td class="soft">${esc(WMO[h.weather_code[k]] || '')}</td>
        <td class="rain">${r >= 10 ? `<em>${r}%</em><span><i style="width:${r}%"></i></span>` : ''}</td><td class="soft">${Math.round(h.wind_speed_10m[k])} mph</td></tr>`;
    }).join('');
  const days = WX.daily.time.map((_, i) => dayInfo(WX, i));
  const lo = Math.min(...days.map(d => d.lo)), hi = Math.max(...days.map(d => d.hi)), span = (hi - lo) || 1;
  const week = days.map(d => `<li><span class="dn">${esc(d.label)}</span><span class="soft dd">${esc(d.desc)}${d.rain >= 30 ? ` · ${d.rain}% rain` : ''}</span>
      <span class="rng"><i>${d.lo}°</i><span class="bar"><span style="left:${(d.lo - lo) / span * 100}%;width:${(d.hi - d.lo) / span * 100}%"></span></span><b>${d.hi}°</b></span>
      <em>${esc(d.tip)}</em></li>`).join('');
  const t0 = hourRows(WX.daily.time[0], true);
  openPanel('Weather · Baltimore', `<div class="pgrid">
    <div><h3>${t0 ? 'Rest of today' : 'Tomorrow'}</h3><table class="hours">${t0 || hourRows(WX.daily.time[1])}</table>
    ${t0 ? `<h3>Tomorrow</h3><table class="hours">${hourRows(WX.daily.time[1])}</table>` : ''}</div>
    <div><h3>7 days</h3><ul class="week">${week}</ul></div></div>`);
}
$('weather').addEventListener('click', weatherPanel);

// Shomrei: every minyan today (and tomorrow, when the script provides it), grouped by tefilla
async function minyanPanel() {
  let r = {};
  try { r = await (await fetch(CAL + (CAL.includes('?') ? '&' : '?') + 'minyan=1&all=1')).json(); } catch (e) {}
  const group = list => {
    if (!list || !list.length) return '<p class="soft">No times listed.</p>';
    const by = {};
    list.forEach(m => (by[m.title] = by[m.title] || []).push(m));
    const now = new Date();
    return Object.entries(by).map(([t, ms]) => `<div class="mg"><h4>${esc(t)}</h4><ul class="chips">${ms.map(m => {
      const past = new Date(m.start) < now;
      return `<li class="${past ? 'past' : ''}"><b>${esc(tm(new Date(m.start)))}</b>${m.note ? ` <small>${esc(m.note)}</small>` : ''}</li>`;
    }).join('')}</ul></div>`).join('');
  };
  openPanel('Minyanim · Shomrei Emunah', `<div class="${r.tomorrow ? 'pgrid' : ''}">
    <div><h3>Today</h3>${group(r.minyanim)}</div>
    ${r.tomorrow ? `<div><h3>Tomorrow</h3>${group(r.tomorrow)}</div>` : ''}</div>
    <p class="soft note">From the list on shomreiemunah.org. MS / BM are the shul's own labels for each minyan.</p>`);
}
$('minyan').addEventListener('click', e => { e.stopPropagation(); minyanPanel(); });

// Zmanim: tomorrow and the coming Shabbat
const zTable = list => `<table class="hours">${list.map(([en, he, t]) => `<tr><td class="ht"><b>${esc(tm(t))}</b></td><td>${esc(en)}</td><td class="soft he" lang="he" dir="rtl">${esc(he)}</td></tr>`).join('')}</table>`;
function zmanimPanel() {
  const base = homeNoon(new Date()), tmrw = new Date(+base + 864e5);
  let sat = new Date(base); while (sat.getDay() !== 6 || +sat === +base) sat = new Date(+sat + 864e5);
  const satIsTmrw = +sat === +tmrw;
  const satLabel = satIsTmrw ? 'Tomorrow · Shabbat' : 'Shabbat · ' + fmt(sat, HOME.tz, {month: 'short', day: 'numeric'});
  openPanel('Zmanim · 21209', `<div class="pgrid">
    <div><h3>${satIsTmrw ? satLabel : 'Tomorrow · ' + esc(fmt(tmrw, HOME.tz, {weekday: 'long'}))}</h3>${zTable(zmanimFor(tmrw))}</div>
    ${satIsTmrw ? '' : `<div><h3>${esc(satLabel)}</h3>${zTable(zmanimFor(sat))}</div>`}</div>`);
}
$('zmanimBox').addEventListener('click', zmanimPanel);

// Shabbat: the full set of times for the coming Shabbat (Friday + Saturday)
function shabbatPanel() {
  const now = new Date(), base = homeNoon(now);
  let fri = new Date(base); while (fri.getDay() !== 5) fri = new Date(+fri + 864e5);
  if (now.getDay() === 6) fri = new Date(+base - 864e5);
  const sat = new Date(+fri + 864e5), zf = new Zmanim(homeLoc, fri, false), zs = new Zmanim(homeLoc, sat, false);
  const candles = new Date(+zf.sunset() - CANDLE_MINS * 6e4);
  const friRows = [['Plag hamincha', 'פלג המנחה', zf.plagHaMincha()], ['Candle lighting', 'הדלקת נרות', candles], ['Sunset', 'שקיעה', zf.sunset()]];
  const satRows = [['Latest Shema (MGA)', 'סוף זמן ק״ש מג״א', zs.sofZmanShmaMGA()], ['Latest Shema (GRA)', 'סוף זמן ק״ש גר״א', zs.sofZmanShma()],
    ['Chatzot', 'חצות', zs.chatzot()], ['Mincha gedola', 'מנחה גדולה', zs.minchaGedola()], ['Sunset', 'שקיעה', zs.sunset()],
    ['Havdalah (8.5°)', 'הבדלה', zs.tzeit(HAVDALAH_DEG)], ['Rabbeinu Tam (72 min)', 'רבנו תם', new Date(+zs.sunset() + 72 * 6e4)]];
  const p = state.events.find(e => e.getFlags() & flags.PARSHA_HASHAVUA);
  openPanel(p ? p.render('en') : 'Shabbat', `<div class="pgrid">
    <div><h3>Friday · ${esc(fmt(fri, HOME.tz, {month: 'short', day: 'numeric'}))}</h3>${zTable(friRows)}</div>
    <div><h3>Shabbat · ${esc(fmt(sat, HOME.tz, {month: 'short', day: 'numeric'}))}</h3>${zTable(satRows)}</div></div>
    <p><button type="button" class="pbtn" id="ttsTest">Test the spoken reminder</button></p>`);
  $('ttsTest').addEventListener('click', () => say('This is a test of the kitchen announcements.'));
}
$('shBox').addEventListener('click', shabbatPanel);

// Word of the day: today's word with an example sentence, plus the surrounding days
$('wordBox').addEventListener('click', () => {
  const base = homeNoon(new Date());
  const [he, tr, en, exHe, exEn] = wordFor(base);
  const others = [-3, -2, -1, 1, 2, 3].map(k => { const d = new Date(+base + k * 864e5), [h2, t2, e2, x2, y2] = wordFor(d);
    return `<li><span class="wday">${esc(fmt(d, HOME.tz, {weekday: 'short'}))}</span><span class="whe" lang="he" dir="rtl">${esc(h2)}</span>
      <span><b>${esc(t2)}</b> · ${esc(e2)}</span><span class="wex" lang="he" dir="rtl">${esc(x2)}</span><span class="wexen">${esc(y2)}</span></li>`; }).join('');
  openPanel('Hebrew word of the day', `<div class="wtoday"><p class="whe big" lang="he" dir="rtl">${esc(he)}</p>
      <p><b>${esc(tr)}</b> · ${esc(en)}</p>
      <p class="wex big" lang="he" dir="rtl">${esc(exHe)}</p><p class="wexen">${esc(exEn)}</p></div>
    <h3>This week</h3><ul class="wweek">${others}</ul>`);
});

// Exchange rate: quick $ ⇄ ₪ converter at today's reference rate
$('fx').addEventListener('click', () => {
  if (!FX) return;
  const r = FX.rate, money = (n, d = 2) => n.toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
  const asOf = FX.date === ymdIso(new Date()) ? 'today' : fmt(new Date(FX.date + 'T12:00'), HOME.tz, {weekday: 'short', month: 'short', day: 'numeric'});
  const presets = [['$', 100], ['$', 1000], ['$', 10000], ['₪', 1000], ['₪', 5000], ['₪', 10000], ['₪', 1e6], ['₪', 2e6], ['₪', 3e6], ['₪', 4e6]];
  openPanel('Dollar ⇄ shekel', `<p class="soft">$1 = <b>₪${r.toFixed(3)}</b> · ₪1 = <b>$${(1 / r).toFixed(3)}</b> · official rate of ${esc(asOf)}</p>
    <div class="conv">
      <label><span>Dollars</span><div class="cin"><i>$</i><input id="cUsd" type="text" inputmode="decimal" autocomplete="off" value="1,000"></div></label>
      <span class="ceq" aria-hidden="true">⇄</span>
      <label><span>Shekels</span><div class="cin"><i>₪</i><input id="cIls" type="text" inputmode="decimal" autocomplete="off"></div></label>
    </div>
    <div class="presets">${presets.map(([c, n]) => `<button type="button" class="pbtn" data-c="${c}" data-n="${n}">${c}${n >= 1e6 ? n / 1e6 + ' million' : n.toLocaleString('en-US')}</button>`).join('')}</div>
    <p class="soft note">Banks and transfer services usually give a somewhat worse rate than this official one, so expect a bit less in practice.</p>`);
  const usd = $('cUsd'), ils = $('cIls'), num = v => parseFloat(String(v).replace(/[^0-9.]/g, '')) || 0;
  const fromUsd = () => { ils.value = money(num(usd.value) * r); };
  const fromIls = () => { usd.value = money(num(ils.value) / r); };
  usd.addEventListener('input', fromUsd); ils.addEventListener('input', fromIls);
  [usd, ils].forEach(el => el.addEventListener('focus', () => el.select()));
  document.querySelectorAll('.presets [data-c]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.c === '$') { usd.value = money(+b.dataset.n, 0); fromUsd(); } else { ils.value = money(+b.dataset.n, 0); fromIls(); }
  }));
  fromUsd();
});

// Diagnostics panel
document.querySelector('section h2').addEventListener('click', () => {
  let log = []; try { log = JSON.parse(localStorage.getItem('kLog') || '[]'); } catch (e) {}
  const rows = log.slice().reverse().map(([t, m]) => `<tr><td class="ht"><b>${esc(fmt(new Date(t), HOME.tz, {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}))}</b></td><td>${esc(m)}</td></tr>`).join('');
  openPanel('Dashboard log', rows ? `<table class="hours">${rows}</table>` : '<p class="soft">Nothing logged yet.</p>');
});

// Family calendar: everything in the next 7 days
function calPanel() {
  openPanel('Family calendar · next 7 days', `<ul class="z callist">${calRows(CALLIST, 100) || '<li class="empty">Nothing on the calendar this week</li>'}</ul>`);
}
$('calBox').addEventListener('click', calPanel);

// Coming up: Jewish calendar for the next two months
function comingPanel() {
  const start = homeNoon(new Date()), end = new Date(+start + 61 * 864e5);
  const skip = flags.PARSHA_HASHAVUA | flags.DAF_YOMI | flags.OMER_COUNT | flags.LIGHT_CANDLES | flags.LIGHT_CANDLES_TZEIS | flags.YOM_TOV_ENDS | flags.CHANUKAH_CANDLES;
  const ev = HebrewCalendar.calendar({start, end, location: homeLoc, il: false, shabbatMevarchim: false}).filter(e => (!(e.getFlags() & skip) || e.getDesc() === 'Chanukah: 1 Candle') && e.getDesc() !== 'Chag HaBanot');
  const rows = ev.map(e => `<tr><td class="ht"><b>${esc(fmt(e.getDate().greg(), HOME.tz, {weekday: 'short', month: 'short', day: 'numeric'}))}</b></td><td>${esc(e.getDesc() === 'Chanukah: 1 Candle' ? 'Chanukah begins (1st candle)' : e.render('en'))}</td><td class="soft he" lang="he" dir="rtl">${esc(e.render('he-x-NoNikud'))}</td></tr>`).join('');
  openPanel('Coming up · next 2 months', `<table class="hours">${rows}</table>`);
}
document.querySelector('.up').addEventListener('click', e => { e.stopPropagation(); comingPanel(); });

// ---- USD → ILS (Frankfurter / European Central Bank, updated each business day) ----
let FX = null;
const ymdIso = d => d.toLocaleDateString('en-CA', {timeZone: HOME.tz});
async function loadFx() {
  const end = new Date(), start = new Date(+end - 35 * 864e5), iso = d => d.toISOString().slice(0, 10);
  try {
    const r = await (await fetch(`https://api.frankfurter.dev/v1/${iso(start)}..?base=USD&symbols=ILS`, {cache: 'no-store'})).json();
    const pts = Object.entries(r.rates).map(([d, v]) => [d, v.ILS]);
    if (!pts.length) throw 0;
    const [lastD, last] = pts[pts.length - 1], first = pts[0][1], ch = (last - first) / first * 100;
    FX = {rate: last, date: lastD};
    $('fxRate').textContent = '₪' + last.toFixed(3);
    const asOf = lastD === ymdIso(new Date()) ? 'today' : fmt(new Date(lastD + 'T12:00'), HOME.tz, {weekday: 'short', month: 'short', day: 'numeric'});
    $('fxCh').textContent = `${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}% in 30 days · rate of ${asOf}`;
    const vals = pts.map(p => p[1]), lo = Math.min(...vals), hi = Math.max(...vals), sp = $('fxSpark');
    const W = 120, H = 34, xy = vals.map((v, i) => `${(i / (vals.length - 1 || 1) * W).toFixed(1)},${(H - 3 - (v - lo) / ((hi - lo) || 1) * (H - 6)).toFixed(1)}`);
    sp.innerHTML = `<polyline points="${xy.join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`;
    $('fx').classList.remove('off');
  } catch (e) { $('fxCh').textContent = 'Rate unavailable right now'; }
}

// ---- Family calendar (optional): Start URL ?cal=<Apps Script web app URL incl. &key=…> ----
const CAL = (() => {
  let u = new URLSearchParams(location.search).get('cal');
  try { if (u) localStorage.setItem('kcal', u); else u = localStorage.getItem('kcal'); } catch (e) {}
  return u;
})();
let CALLIST = [];
// Show as many upcoming events as fit in the space left in the right column (at least 3)
function fitCal() {
  const ul = $('calList'), main = document.querySelector('main');
  requestAnimationFrame(() => {
    if (innerWidth < 1000) return;                      // phones scroll normally
    main.style.zoom = '';
    let rows = [...ul.children].filter(li => !li.classList.contains('day'));
    while (rows.length > 3 && main.scrollHeight > innerHeight) {
      const last = rows.pop(), prev = last.previousElementSibling; last.remove();
      if (prev && prev.classList.contains('day') && !prev.nextElementSibling) prev.remove();
    }
    fit();
  });
}
function calRows(list, max) {
  const now = new Date(), today = ymd(now, HOME.tz), tmrw = ymd(new Date(+now + 864e5), HOME.tz);
  const todayIso = new Date(now.toLocaleString('en-US', {timeZone: HOME.tz})).toLocaleDateString('en-CA');
  let lastDay = '';
  return list.slice(0, max).map(e => {
    const d = e.allDay ? new Date((e.start < todayIso ? todayIso : e.start) + 'T12:00') : new Date(e.start), key = ymd(d, HOME.tz);
    const day = key === today ? 'Today' : key === tmrw ? 'Tomorrow' : fmt(d, HOME.tz, {weekday: 'long', month: 'short', day: 'numeric'});
    const head = day !== lastDay ? `<li class="day">${esc(day)}</li>` : ''; lastDay = day;
    return head + `<li><span class="zt">${e.allDay ? 'All day' : esc(tm(d))}</span><span class="zn">${esc(e.title)}</span></li>`;
  }).join('');
}
async function loadCal() {
  if (!CAL) return;
  try {
    const r = await (await fetch(CAL)).json();
    if (r.error) throw new Error(r.error);
    const now = new Date(), today = ymd(now, HOME.tz), tmrw = ymd(new Date(+now + 864e5), HOME.tz);
    const seen = new Set(), dayN = s => Date.parse(s + 'T12:00Z') / 864e5;
    const todayIso = new Date(now.toLocaleString('en-US', {timeZone: HOME.tz})).toLocaleDateString('en-CA');
    const list = r.events.filter(e => {
      if (e.allDay) {
        if (e.end <= todayIso) return false;                       // already over
        if (dayN(e.end) - dayN(e.start) > 4) return false;         // skip long background "windows"
      } else if (new Date(e.end) <= now) return false;
      const k = e.start + '|' + e.title.toLowerCase().split(/[^a-z0-9]+/)[0];  // same time + same first word = duplicate
      if (seen.has(k)) return false; seen.add(k); return true;
    });
    CALLIST = list;
    let lastDay = '';
    const items = list.slice(0, 10).map(e => {
      const d = e.allDay ? new Date((e.start < todayIso ? todayIso : e.start) + 'T12:00') : new Date(e.start), key = ymd(d, HOME.tz);
      const day = key === today ? 'Today' : key === tmrw ? 'Tomorrow' : fmt(d, HOME.tz, {weekday: 'long', month: 'short', day: 'numeric'});
      const head = day !== lastDay ? `<li class="day">${esc(day)}</li>` : ''; lastDay = day;
      return head + `<li><span class="zt">${e.allDay ? 'All day' : esc(tm(d))}</span><span class="zn">${esc(e.title)}</span></li>`;
    });
    $('calList').innerHTML = items.length ? items.join('') : '<li class="empty">Nothing on the calendar this week</li>';
    $('calBox').hidden = false;
    fitCal();
  } catch (e) { $('calList').innerHTML = '<li class="empty">Calendar unavailable</li>'; $('calBox').hidden = false; }
}

// ---- Shomrei Emunah mincha/maariv (from the shul's Google Calendar, via the Apps Script) ----
async function loadMinyan() {
  if (!CAL) return;
  try {
    const r = await (await fetch(CAL + (CAL.includes('?') ? '&' : '?') + 'minyan=1')).json();
    const now = new Date(), list = (r.minyanim || []).filter(m => /mincha|maariv|ma'ariv|arvit|kabbal/i.test(m.title) && new Date(m.start) > new Date(+now - 10 * 6e4));
    if (!list.length) { $('minyan').hidden = true; return; }
    let last = '';
    $('minyanList').innerHTML = list.map((m, i) => {
      const label = m.title !== last ? `<li class="lbl">${esc(m.title)}</li>` : ''; last = m.title;
      return label + `<li class="${i === 0 ? 'next' : ''}">${esc(tm(new Date(m.start)))}</li>`;
    }).join('');
    $('minyan').hidden = false;
  } catch (e) { $('minyan').hidden = true; }
}


// ---- always fit one screen on wide displays (shrink a little if needed) ----
const mainEl = document.querySelector('main');
function fit() {
  mainEl.style.zoom = '';
  if (innerWidth < 1000) return;                       // phones/narrow: normal scrolling
  const h = mainEl.scrollHeight;
  if (h > innerHeight) mainEl.style.zoom = Math.floor(innerHeight / h * 100) / 100;
}
const fitRo = new ResizeObserver(() => requestAnimationFrame(fit)); fitRo.observe(document.body); document.querySelectorAll('section').forEach(sec => fitRo.observe(sec));
addEventListener('resize', fit);
document.fonts && document.fonts.ready.then(fit);

// ---- pick up new versions automatically (GitHub Pages caches for ~10 min) ----
const BUILD = document.querySelector('meta[name=build]')?.content;
async function checkUpdate() {
  try {
    const t = await (await fetch(location.pathname + '?v=' + Date.now(), {cache: 'no-store'})).text();
    const m = t.match(/<meta name="build" content="([^"]+)"/);
    if (m && BUILD && m[1] !== BUILD && !document.body.classList.contains('shabbos')) location.reload();
  } catch (e) {}
}
setInterval(checkUpdate, 10 * 6e4);

// ---- Shabbat: pause Fully's motion detection and photo screensaver, restore after havdalah ----
const asBool = v => v === true || v === 'true';
function fullyShabbat(on) {
  if (!window.fully || !fully.setBooleanSetting || fullyShabbat.last === on) return;
  fullyShabbat.last = on;
  try {
    if (on) {
      if (!localStorage.getItem('kPrev')) {               // remember what to restore after Shabbat
        localStorage.setItem('kPrev', JSON.stringify({motion: asBool(fully.getBooleanSetting('motionDetection')),
                                                      saver: String(fully.getStringSetting('timeToScreensaverV2') || '0')}));
      }
      fully.setBooleanSetting('motionDetection', false);
      fully.setStringSetting('timeToScreensaverV2', '0');
    } else {
      const prev = JSON.parse(localStorage.getItem('kPrev') || 'null');
      if (prev) {
        fully.setStringSetting('timeToScreensaverV2', prev.saver);
        fully.setBooleanSetting('motionDetection', prev.motion);
        localStorage.removeItem('kPrev'); fullyShabbat.restored = true;
      }
    }
  } catch (e) { fullyShabbat.err = String(e); }
  if (on || fullyShabbat.restored) logEvent((on ? 'Shabbat mode ON' : 'Shabbat mode OFF') + (PHOTO_MODE ? ' (from slideshow page)' : ''));
}
// Read Fully's real settings back, so the screen can show whether the switch actually happened
function fullyState() {
  try {
    const raw = fully.getBooleanSetting('motionDetection');
    return {motion: asBool(raw), raw: `${JSON.stringify(raw)} (${typeof raw})`, saver: String(fully.getStringSetting('timeToScreensaverV2'))};
  } catch (e) { return null; }
}
function renderSys(now) {
  const el = $('sys'); let msg = '', bad = false;
  const st = window.fully && fully.getBooleanSetting ? fullyState() : null;
  if (TEST_UNTIL) {
    const left = TEST_UNTIL - now;
    if (!st) { msg = 'Shabbat test: can\'t reach Fully\'s settings — check Enable JavaScript Interface.'; bad = true; }
    else if (left > 0) {
      const ok = !st.motion && st.saver === '0'; bad = !ok;
      msg = `Shabbat test ${ok ? 'PASSED' : 'FAILED'} — motion detection ${st.motion ? 'ON' : 'OFF'} [Fully says ${st.raw}], screensaver timer ${st.saver}s.` +
            (fullyShabbat.err ? ` Error: ${fullyShabbat.err}.` : '') + ` Restores in ${Math.ceil(left / 1000)}s.`;
    } else {
      const ok = st.motion; bad = !ok;
      msg = `After Shabbat ${ok ? 'PASSED' : 'FAILED'} — motion detection ${st.motion ? 'ON' : 'OFF'} [Fully says ${st.raw}], screensaver timer ${st.saver}s. Remove "test=shabbat" from the Start URL.`;
    }
  } else if (!shabbatWindow(now, SAFETY_MIN)) {
    // In the 3 hours before Shabbat mode starts, warn if the automatic switch can't work
    const c = state.events.find(e => e.getDesc() === 'Candle lighting' && e.eventTime > now);
    if (c && c.eventTime - now < (3 * 60 + SAFETY_MIN) * 6e4 && !st) {
      msg = 'Heads up: the automatic Shabbat motion-off isn\'t available. Turn off Motion Detection in Fully before Shabbat.'; bad = true;
    }
  }
  el.textContent = msg; el.classList.toggle('bad', bad);
}

// ---- diagnostics: notice when this page was asleep, and when Shabbat mode switched (tap "Baltimore" to see) ----
function logEvent(msg) {
  try {
    const log = JSON.parse(localStorage.getItem('kLog') || '[]');
    log.push([new Date().toISOString(), msg]); localStorage.setItem('kLog', JSON.stringify(log.slice(-40)));
  } catch (e) {}
}
function heartbeat() {
  try {
    const key = PHOTO_MODE ? 'kBeatP' : 'kBeat', last = +localStorage.getItem(key) || 0, now = Date.now();
    if (last && now - last > 5 * 6e4) logEvent(`${PHOTO_MODE ? 'Slideshow' : 'Dashboard'} page was asleep for ${Math.round((now - last) / 6e4)} min`);
    localStorage.setItem(key, String(now));
  } catch (e) {}
}
setInterval(heartbeat, 6e4); setTimeout(heartbeat, 0);

// ---- spoken reminders (Fully text-to-speech; plays through the paired Kitchen Speaker) ----
function say(text) {
  try {
    if (window.fully && fully.textToSpeech) return fully.textToSpeech(text), true;
    if (window.speechSynthesis) { speechSynthesis.speak(new SpeechSynthesisUtterance(text)); return true; }
  } catch (e) {}
  return false;
}
function announce(now) {
  if (shabbatWindow(new Date(+now - 90e3))) return;            // never during Shabbat / Yom Tov (the 'now' reminder gets its 90 seconds)
  const candles = state.events.filter(e => e.getDesc() === 'Candle lighting' && +e.eventTime + 90e3 > now);
  for (const c of candles) {
    for (const m of CANDLE_WARN) {
      const at = +c.eventTime - m * 6e4;
      if (now >= at && now - at < 90e3) {                      // within 90 seconds after the reminder time
        const key = 'said-' + at;
        let done = false; try { done = !!localStorage.getItem(key); } catch (e) {}
        if (done || announce[key]) continue;
        announce[key] = 1; try { localStorage.setItem(key, '1'); } catch (e) {}
        const chanukah = state.events.some(e => (e.getFlags() & flags.CHANUKAH_CANDLES) && ymd(e.getDate().greg(), HOME.tz) === ymd(c.eventTime, HOME.tz));
        const isShabbat = c.eventTime.getDay() === 5, greet = isShabbat ? 'Shabbat shalom!' : 'Chag sameach!';
        say(m === 0 ? `It's candle lighting time. ${greet}`
          : `Candle lighting is in ${m} minutes, at ${tm(c.eventTime).replace(' pm', ' P M').replace(' am', ' A M')}.` +
            (chanukah ? ' Remember to light the Chanukah candles first.' : ''));
      }
    }
  }
}
// Tap the Shabbat heading to hear a test announcement (not on Shabbat)

// ---- photo slideshow (Fully screensaver URL = start URL + &mode=photos) ----
const PHOTO_MODE = new URLSearchParams(location.search).get('mode') === 'photos';
async function startSlides() {
  document.body.classList.add('photos');
  let urls = [];
  try {
    const r = await (await fetch(CAL + (CAL.includes('?') ? '&' : '?') + 'photos=1')).json();
    urls = r.photos || [];
    try { localStorage.setItem('kPhotos', JSON.stringify(urls)); } catch (e) {}
  } catch (e) { try { urls = JSON.parse(localStorage.getItem('kPhotos')) || []; } catch (e2) {} }
  if (!urls.length) { document.body.classList.remove('photos'); return; }
  for (let i = urls.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [urls[i], urls[j]] = [urls[j], urls[i]]; }
  const W = Math.round(innerWidth * devicePixelRatio), H = Math.round(innerHeight * devicePixelRatio);
  const layers = [$('slideA'), $('slideB')]; let i = 0, front = 0;
  const show = () => {
    if (document.body.classList.contains('shabbos')) { document.body.classList.remove('photos'); return; }
    document.body.classList.add('photos');
    const img = layers[1 - front];
    img.onload = () => { img.classList.add('on'); layers[front].classList.remove('on'); front = 1 - front; };
    img.src = `${urls[i++ % urls.length]}=w${W}-h${H}`;
  };
  show(); setInterval(show, 15000);
}
function tickSlideInfo(now) {
  if (!document.body.classList.contains('photos')) return;
  $('slideTime').textContent = fmt(now, HOME.tz, {hour: 'numeric', minute: '2-digit'}).toLowerCase();
  const next = state.zmanim.find(r => r[2] > now && !NO_HIGHLIGHT.includes(r[0]));
  $('slideZman').textContent = next ? `${next[0]} ${tm(next[2])}` : '';
}

// ---- main loop ----
function loop() {
  const now = new Date();
  if (ymd(now, HOME.tz) !== state.day) computeDay(now);
  tickClocks(now); tickSlideInfo(now);
  if (now.getSeconds() === 0 || !loop.ran) { renderZmanim(now); renderShabbat(now); renderHeb(now); renderBins(now); renderTrips(now); loop.ran = true; }
  if (TEST_UNTIL || now.getSeconds() === 0) { if (TEST_UNTIL) renderShabbat(now); renderSys(now); }
  if (now.getSeconds() % 15 === 0) announce(now);
  if (now.getMinutes() === 1 && now.getSeconds() === 0 && WX) renderWeather(WX);
}
loop(); setInterval(loop, 1000);
if (PHOTO_MODE && CAL) startSlides();
loadWeather(); setInterval(loadWeather, 15 * 6e4);
loadFx(); setInterval(loadFx, 36e5);
loadCal(); setInterval(loadCal, 10 * 6e4);
loadMinyan(); setInterval(loadMinyan, 10 * 6e4);
// reload once a day at ~3am so the page never goes stale
setInterval(() => { if (fmt(new Date(), HOME.tz, {hour: 'numeric', minute: '2-digit', hour12: false}) === '03:00' && !document.body.classList.contains('shabbos')) location.reload(); }, 6e4);
