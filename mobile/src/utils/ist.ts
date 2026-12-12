const IST = 'Asia/Kolkata';

/** Format any Date / ISO string in Indian Standard Time for UI display. */
export function formatIst(
  value: Date | string | number | null | undefined,
  options?: Intl.DateTimeFormatOptions,
): string {
  if (value == null || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    ...options,
  }).format(date);
}

export function formatIstDate(value: Date | string | number | null | undefined): string {
  return formatIst(value, { hour: undefined, minute: undefined, hour12: undefined });
}

export function formatIstTime(value: Date | string | number | null | undefined): string {
  return formatIst(value, {
    day: undefined,
    month: undefined,
    year: undefined,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}
