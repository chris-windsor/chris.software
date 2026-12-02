const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'short' });

export function ago(ts: number | null | undefined, now = Date.now()): string {
	if (!ts) return 'never';
	const s = Math.round((ts - now) / 1000);
	const abs = Math.abs(s);
	if (abs < 45) return 'just now';
	if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute');
	if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour');
	if (abs < 86400 * 7) return rtf.format(Math.round(s / 86400), 'day');
	return new Date(ts).toLocaleDateString('en', {
		month: 'short',
		day: 'numeric',
		year: abs > 86400 * 300 ? 'numeric' : undefined
	});
}

export function fullTime(ts: number): string {
	return new Date(ts).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
}
