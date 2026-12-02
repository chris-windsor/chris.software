import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	deleteNotification,
	deleteReadNotifications,
	listNotifications,
	listSources,
	markAllRead,
	markRead
} from '$lib/server/admin/db';

const PAGE = 50;

export const load: PageServerLoad = async ({ url, depends }) => {
	depends('admin:data');
	const sourceId = Number(url.searchParams.get('source')) || undefined;
	const unreadOnly = url.searchParams.get('filter') === 'unread';
	const before = Number(url.searchParams.get('before')) || undefined;
	const items = listNotifications({ sourceId, unreadOnly, before, limit: PAGE + 1 });
	return {
		items: items.slice(0, PAGE),
		more: items.length > PAGE ? items[PAGE - 1].id : null,
		sources: listSources().map((s) => ({ id: s.id, name: s.name, unread: s.unread })),
		sourceId: sourceId ?? null,
		unreadOnly
	};
};

const id = (form: FormData) => Number(form.get('id'));

export const actions: Actions = {
	read: async ({ request }) => {
		const n = id(await request.formData());
		if (!n) return fail(400);
		markRead(n);
	},
	readAll: async ({ request }) => {
		const source = Number((await request.formData()).get('source')) || undefined;
		markAllRead(source);
	},
	delete: async ({ request }) => {
		const n = id(await request.formData());
		if (!n) return fail(400);
		deleteNotification(n);
	},
	clearRead: async () => {
		deleteReadNotifications();
	}
};
