/* Date and time formatting for the watch. Supply an instant to keep the face,
   accessible time, comparison and copied timestamp on the same clock. */
export const comparisonZones = Object.freeze({
  'UTC': 'UTC', 'America/Detroit': 'Detroit', 'America/Los_Angeles': 'Los Angeles',
  'Europe/London': 'London', 'Europe/Berlin': 'Berlin', 'Asia/Tokyo': 'Tokyo',
  'Asia/Kolkata': 'Kolkata', 'Australia/Sydney': 'Sydney',
});

export function offsetText(minutesEast) {
  const abs = Math.abs(minutesEast);
  const two = value => String(value).padStart(2, '0');
  return (minutesEast < 0 ? '-' : '+') + two(Math.floor(abs / 60)) + ':' + two(abs % 60);
}

export function localTimestamp(date) {
  const two = value => String(value).padStart(2, '0');
  const day = [date.getFullYear(), two(date.getMonth()+1), two(date.getDate())].join('-');
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join(':');
  return day + 'T' + time + offsetText(-date.getTimezoneOffset());
}

export function makeWatchClock({ locale, hour24 = null, seconds = true, timeZone } = {}) {
  const zone = timeZone ? { timeZone } : {};
  function formatter(options) {
    try { return new Intl.DateTimeFormat(locale, { ...zone, ...options }); }
    catch { return null; }
  }
  const base = formatter({ hour: 'numeric' });
  const use24 = typeof hour24 === 'boolean' ? hour24 : /h2[34]/.test(base?.resolvedOptions().hourCycle || '');
  const time = formatter({ hour: 'numeric', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hourCycle: use24 ? 'h23' : 'h12' });
  const short = formatter({ month: 'short', day: 'numeric', weekday: 'short' });
  const full = formatter({ dateStyle: 'full' });
  const zoneName = formatter({ timeZoneName: 'short', hour: 'numeric' });
  let dateKey = '', dates;
  let clockSecond = NaN, reading;
  function at(date) {
    const second = Math.floor(date.valueOf() / 1000);
    if (second === clockSecond && reading) return reading;
    clockSecond = second;
    const two = value => String(value).padStart(2, '0');
    let main, period, zoneLabel;
    try {
      const parts = time.formatToParts(date);
      main = parts.filter(part => part.type !== 'dayPeriod').map(part => part.value).join('').trim();
      period = parts.find(part => part.type === 'dayPeriod')?.value || '';
      zoneLabel = zoneName.formatToParts(date).find(part => part.type === 'timeZoneName')?.value;
    } catch {
      main = [use24 ? two(date.getHours()) : String(date.getHours()%12 || 12), two(date.getMinutes()), ...(seconds ? [two(date.getSeconds())] : [])].join(':');
      period = use24 ? '' : date.getHours() < 12 ? 'AM' : 'PM';
    }
    // A foreign zone may enter its next calendar day before the local device.
    const key = timeZone ? (full?.format(date) || date.toDateString()) : date.toDateString();
    if (dateKey !== key) {
      dateKey = key;
      dates = { short: short?.format(date) || key, full: full?.format(date) || key };
    }
    reading = { main, period, ...dates, zone: zoneLabel || ('UTC'+offsetText(-date.getTimezoneOffset())) };
    return reading;
  }
  return { use24, at };
}
