import { error, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { deleteNotification, getNotification, markRead } from '$lib/server/admin/db';

export const load: PageServerLoad = async ({ params, depends }) => {
	depends('admin:data');
	const n = getNotification(Number(params.id));
	if (!n) error(404, 'Notification not found');
	if (!n.read_at) markRead(n.id);
	let raw = n.raw;
	if (raw) {
		try {
			raw = JSON.stringify(JSON.parse(raw), null, 2);
		} catch {
			/* not JSON, show as-is */
		}
	}
	return { n: { ...n, raw } };
};

export const actions: Actions = {
	delete: async ({ params }) => {
		deleteNotification(Number(params.id));
		redirect(303, '/admin');
	}
};
