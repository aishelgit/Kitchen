// Kitchen dashboard calendar feed (Google Apps Script web app).
// Returns the next week's events as JSON for the dashboard. Titles and times only.
const KEY = 'PASTE-YOUR-SECRET-KEY-HERE';   // must match &key=... in the dashboard URL
const CALENDARS = ['primary', 'BERRY FAMILY'];  // 'primary', a calendar name, or a calendar ID
const DAYS = 7;
const ALBUM = 'PASTE-SHARED-ALBUM-LINK-HERE';  // Google Photos shared album link for the slideshow
const SHUL_PAGE = 'https://shomreiemunah.org/daven/';  // page that embeds the shul's Google Calendar
const MINYAN_RE = /mincha|maariv|ma'ariv|arvit|kabbal/i;

function doGet(e) {
  if (!e || !e.parameter || e.parameter.key !== KEY) return json({error: 'bad key'});
  if (e.parameter.photos) return json({photos: photos_()});
  if (e.parameter.minyan) return json(minyan_(e.parameter.debug));
  const tz = Session.getScriptTimeZone(), now = new Date(), end = new Date(now.getTime() + DAYS * 864e5);
  const events = [];
  CALENDARS.forEach(id => {
    const cal = id === 'primary' ? CalendarApp.getDefaultCalendar()
      : id.includes('@') ? CalendarApp.getCalendarById(id)
      : CalendarApp.getCalendarsByName(id)[0];
    if (!cal) return;
    cal.getEvents(now, end).forEach(ev => {
      const allDay = ev.isAllDayEvent();
      events.push({
        title: ev.getTitle() || '(busy)',
        allDay: allDay,
        start: allDay ? Utilities.formatDate(ev.getAllDayStartDate(), tz, 'yyyy-MM-dd') : ev.getStartTime().toISOString(),
        end: allDay ? Utilities.formatDate(ev.getAllDayEndDate(), tz, 'yyyy-MM-dd') : ev.getEndTime().toISOString(),
      });
    });
  });
  events.sort((a, b) => (a.allDay ? a.start + 'T00' : a.start) < (b.allDay ? b.start + 'T00' : b.start) ? -1 : 1);
  return json({events: events});
}

// Photo URLs from the shared album (cached for an hour)
function photos_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('photos');
  if (hit) return JSON.parse(hit);
  const html = UrlFetchApp.fetch(ALBUM, {followRedirects: true, muteHttpExceptions: true}).getContentText();
  const urls = [...new Set(html.match(/https:\/\/lh3\.googleusercontent\.com\/pw\/[A-Za-z0-9_\-]+/g) || [])];
  try { cache.put('photos', JSON.stringify(urls), 3600); } catch (err) {}
  return urls;
}
// Calendar IDs embedded in the shul's davening page (cached for a day)
function shulCalendarIds_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('shulcals');
  if (hit) return JSON.parse(hit);
  const html = UrlFetchApp.fetch(SHUL_PAGE, {muteHttpExceptions: true}).getContentText();
  const ids = new Set();
  (html.match(/src=([^&"'\s<>]+)/g) || []).forEach(m => {
    let v = m.slice(4);
    try { v = decodeURIComponent(v); } catch (err) {}
    if (v.includes('@')) { ids.add(v); return; }
    try {
      const b = v.replace(/-/g, '+').replace(/_/g, '/');
      const d = Utilities.newBlob(Utilities.base64Decode(b + '==='.slice((b.length + 3) % 4))).getDataAsString();
      if (/@/.test(d)) ids.add(d.trim());
    } catch (err) {}
  });
  const list = [...ids].filter(id => /calendar\.google\.com$|@gmail\.com$/.test(id));
  cache.put('shulcals', JSON.stringify(list), 6 * 3600);
  return list;
}

// Today's mincha/maariv at the shul. Public calendars are subscribed once, hidden, so their events can be read.
function minyan_(debug) {
  const tz = Session.getScriptTimeZone(), day = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const cache = CacheService.getScriptCache(), hit = !debug && cache.get('minyan-' + day);
  if (hit) return JSON.parse(hit);
  const start = new Date(), end = new Date();
  start.setHours(0, 0, 0, 0); end.setHours(23, 59, 59, 999);
  const out = [], seen = {}, info = [];
  shulCalendarIds_().forEach(id => {
    let cal = CalendarApp.getCalendarById(id);
    if (!cal) { try { cal = CalendarApp.subscribeToCalendar(id, {hidden: true, selected: false}); } catch (err) { info.push(id + ': ' + err); return; } }
    if (!cal) return;
    const evs = cal.getEvents(start, end);
    info.push(cal.getName() + ': ' + evs.slice(0, 12).map(ev => ev.getTitle()).join(' | '));
    evs.forEach(ev => {
      const t = ev.getTitle();
      if (!MINYAN_RE.test(t) || ev.isAllDayEvent()) return;
      const k = ev.getStartTime().getTime() + t;
      if (seen[k]) return; seen[k] = 1;
      out.push({title: t.replace(/\s*\(.*?\)\s*$/, '').trim(), start: ev.getStartTime().toISOString()});
    });
  });
  out.sort((a, b) => a.start < b.start ? -1 : 1);
  const res = debug ? {minyanim: out, calendars: info} : {minyanim: out};
  if (!debug) cache.put('minyan-' + day, JSON.stringify(res), 1800);
  return res;
}

// Run this once from the editor to grant the "connect to an external service" permission
function authorize() { photos_(); }

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
