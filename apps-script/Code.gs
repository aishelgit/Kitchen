// Kitchen dashboard calendar feed (Google Apps Script web app).
// Returns the next week's events as JSON for the dashboard. Titles and times only.
const KEY = 'PASTE-YOUR-SECRET-KEY-HERE';   // must match &key=... in the dashboard URL
const CALENDARS = ['primary', 'BERRY FAMILY'];  // 'primary', a calendar name, or a calendar ID
const DAYS = 7;

function doGet(e) {
  if (!e || !e.parameter || e.parameter.key !== KEY) return json({error: 'bad key'});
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

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
