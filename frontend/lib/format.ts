/** When a temporary upload gets deleted, e.g. "Oct 17, 2026, 5:21 PM" in the viewer's time zone. */
export const formatExpiry = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
