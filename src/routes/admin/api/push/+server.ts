import { error, json, type RequestHandler } from '@sveltejs/kit';
import { deleteDeviceByEndpoint, getDeviceByEndpoint, upsertDevice } from '$lib/server/admin/db';

const isPushEndpoint = (s: unknown): s is string => {
	if (typeof s !== 'string' || s.length > 2048) return false;
	try {
		return new URL(s).protocol === 'https:';
	} catch {
		return false;
	}
};

/**
 * Register (or refresh) a device's push subscription.
 *  - `sync: true`: the app checking in on open. Only refreshes a subscription the
 *    server already knows; replies `known: false` if it was dropped (e.g. the push
 *    service said it was gone), so the app makes a fresh one.
 *  - `oldEndpoint`: the service worker replacing a rotated subscription; the new
 *    one takes over the old device's name.
 */
export const POST: RequestHandler = async ({ request }) => {
	const body = await request.json().catch(() => null);
	const sub = body?.subscription;
	if (
		!isPushEndpoint(sub?.endpoint) ||
		typeof sub?.keys?.p256dh !== 'string' ||
		typeof sub?.keys?.auth !== 'string'
	) {
		error(400, 'Invalid subscription');
	}

	let label = String(body.label ?? '').slice(0, 80);
	const existing = getDeviceByEndpoint(sub.endpoint);

	if (body.sync && !existing) return json({ ok: true, known: false });

	if (isPushEndpoint(body.oldEndpoint) && body.oldEndpoint !== sub.endpoint) {
		const old = getDeviceByEndpoint(body.oldEndpoint);
		if (old) {
			label ||= old.label;
			deleteDeviceByEndpoint(old.endpoint);
		}
	}
	label ||= existing?.label ?? '';

	upsertDevice({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, label });
	return json({ ok: true, known: true });
};

export const DELETE: RequestHandler = async ({ request }) => {
	const body = await request.json().catch(() => null);
	if (!isPushEndpoint(body?.endpoint)) error(400, 'Invalid endpoint');
	deleteDeviceByEndpoint(body.endpoint);
	return json({ ok: true });
};
