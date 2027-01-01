import { format, isThisYear, isToday } from 'date-fns';

/** "2:05 PM" today, "3 Mar" this year, "3 Mar 2025" before that. */
export function formatShortDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (isToday(date)) return format(date, 'p');
  return format(date, isThisYear(date) ? 'd MMM' : 'd MMM yyyy');
}
