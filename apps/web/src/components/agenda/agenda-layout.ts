// Shared by the client grid and the server-rendered loading skeleton, so it
// must stay free of client-only code.

const HOUR_COLUMN_WIDTH_PX = 56;
const DAY_COLUMN_MIN_WIDTH_PX = 132;

/** Hours shown by the loading skeleton (the default 8h–18h window). */
export const AGENDA_SKELETON_HOURS = 10;

/** Days shown by the loading skeleton (Monday to Saturday). */
export const AGENDA_SKELETON_DAYS = 6;

export function agendaTimeGridColumns(dayCount: number) {
  return `${HOUR_COLUMN_WIDTH_PX}px repeat(${dayCount}, minmax(${DAY_COLUMN_MIN_WIDTH_PX}px, 1fr))`;
}
