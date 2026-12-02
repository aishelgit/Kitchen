// Kitchen dashboard calendar feed (Google Apps Script web app).
// Returns the next week's events as JSON for the dashboard. Titles and times only.
const KEY = 'PASTE-YOUR-SECRET-KEY-HERE';   // must match &key=... in the dashboard URL
const CALENDARS = ['primary', 'BERRY FAMILY'];  // 'primary', a calendar name, or a calendar ID
const DAYS = 7;
const ALBUM = 'PASTE-SHARED-ALBUM-LINK-HERE';  // Google Photos shared album link for the slideshow
const SHUL_HOME = 'https://shomreiemunah.org/';  // homepage with the "Today's Minyanim" list
const MINYAN_RE = /mincha|maariv|ma'ariv|arvit|kabbal/i;

function doGet(e) {
  if (!e || !e.parameter || e.parameter.key !== KEY) return json({error: 'bad key'});
  if (e.parameter.photos) return json({photos: photos_()});
  if (e.parameter.minyan) return json(minyan_(e.parameter.debug, e.parameter.all));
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
// Shomrei Emunah mincha/maariv: read from the "Today's Minyanim" list on shomreiemunah.org
function minyan_(debug, all) {
  const tz = 'America/New_York', day = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const cache = CacheService.getScriptCache(), hit = !debug && cache.get('minyan-' + (all ? 'all-' : '') + day);
  if (hit) return JSON.parse(hit);
  const html = UrlFetchApp.fetch(SHUL_HOME, {muteHttpExceptions: true}).getContentText();
  const items = html.match(/<li class="simcal-event[\s\S]*?<\/li>/g) || [];
  const out = [], seen = [];
  items.forEach(li => {
    const ds = (li.match(/data-start="(\d+)"/) || [])[1];
    const name = ((li.match(/<strong>([^<]*)<span/) || [])[1] || '').trim();
    const text = ((li.match(/simcal-event-title[^>]*>([^<]*)</) || [])[1] || '').trim();
    seen.push(name + ' ' + text);
    if (!all && !MINYAN_RE.test(name + ' ' + text)) return;
    if (ds && Utilities.formatDate(new Date(ds * 1000), tz, 'yyyy-MM-dd') !== day) return;   // stale page from another day
    const t = text.match(/(\d{1,2}):(\d{2})\)?\s*(am|pm)/i);
    if (!t) return;
    let h = +t[1] % 12; if (/pm/i.test(t[3])) h += 12;
    const when = Utilities.parseDate(day + ' ' + h + ':' + t[2], tz, 'yyyy-MM-dd H:mm');
    const note = (text.match(/\(([A-Za-z]{1,4})\)\s*$/) || [])[1];
    out.push(note ? {title: name || 'Minyan', start: when.toISOString(), note: note} : {title: name || 'Minyan', start: when.toISOString()});
  });
  out.sort((x, y) => x.start < y.start ? -1 : 1);
  const res = debug ? {minyanim: out, found: seen} : {minyanim: out};
  if (!debug && out.length) cache.put('minyan-' + (all ? 'all-' : '') + day, JSON.stringify(res), 1800);
  return res;
}

// Run this once from the editor to grant the "connect to an external service" permission
function authorize() { photos_(); }

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
