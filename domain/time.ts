/** Minutes as hours and minutes, the way a work plan writes them: 135 → "2h15". */
export const formatMinutes = (m: number) => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, "0")}`;
