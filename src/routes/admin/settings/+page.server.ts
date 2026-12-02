import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { deleteDevice, listDevices } from '$lib/server/admin/db';
import { clearSession } from '$lib/server/admin/auth';
import { pushToAll } from '$lib/server/admin/notify';

export const load: PageServerLoad = async ({ depends }) => {
	depends('admin:data');
	return {
		devices: listDevices().map(({ id, endpoint, label, created_at, last_ok_at }) => ({
			id,
			endpoint,
			label,
			created_at,
			last_ok_at,
			service: new URL(endpoint).hostname
		}))
	};
};

export const actions: Actions = {
	test: async () => {
		const results = await pushToAll({
			title: 'chris.software',
			body: 'Push notifications are working.',
			url: '/admin/settings'
		});
		return {
			tested: true,
			ok: results.filter((r) => r.ok).length,
			total: results.length,
			errors: results.filter((r) => !r.ok).map((r) => `${r.status} ${r.error ?? ''}`.trim())
		};
	},
	removeDevice: async ({ request }) => {
		deleteDevice(Number((await request.formData()).get('id')));
	},
	logout: async ({ cookies }) => {
		clearSession(cookies);
		redirect(303, '/admin/login');
	}
};
