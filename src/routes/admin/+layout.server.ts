import type { LayoutServerLoad } from './$types';
import { unreadCount } from '$lib/server/admin/db';
import { getVapid } from '$lib/server/admin/webpush';

export const prerender = false;

export const load: LayoutServerLoad = async ({ locals, depends }) => {
	depends('admin:data', 'admin:unread');
	if (!locals.admin) return { authed: false as const, unread: 0, vapidPublicKey: '' };
	return { authed: true as const, unread: unreadCount(), vapidPublicKey: getVapid().publicKey };
};
