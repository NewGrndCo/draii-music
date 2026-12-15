// Event dates are calendar dates in the artist site's New York timezone.
const siteCalendar = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function siteDateKey(date = new Date()): string {
  const parts = Object.fromEntries(siteCalendar.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
