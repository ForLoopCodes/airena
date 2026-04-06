/**
 * Computes the next weekly payout timestamp based on the month-based week system.
 * Weeks: days 1-7, 8-14, 15-21, 22-28, 29+.
 * Payout fires at midnight UTC on the first day of the next week period.
 */
export function getNextPayoutTimestamp(now: Date): Date {
	const year = now.getUTCFullYear();
	const monthIndex = now.getUTCMonth();
	const day = now.getUTCDate();
	const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

	const weekNumber = Math.floor((day - 1) / 7) + 1;
	const nextWeekStartDay = weekNumber * 7 + 1;

	if (nextWeekStartDay <= daysInMonth) {
		return new Date(Date.UTC(year, monthIndex, nextWeekStartDay, 0, 0, 0, 0));
	}
	// Last week of the month — next payout is day 1 of next month
	return new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));
}
