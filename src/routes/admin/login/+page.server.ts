import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	checkPassword,
	createSession,
	loginBlocked,
	passwordConfigured,
	recordLoginFailure
} from '$lib/server/admin/auth';

const safeNext = (n: string | null) =>
	n && n.startsWith('/admin') && !n.startsWith('//') ? n : '/admin';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.admin) redirect(303, safeNext(url.searchParams.get('next')));
	return { configured: passwordConfigured() };
};

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		const ip = getClientAddress();
		if (loginBlocked(ip))
			return fail(429, { error: 'Too many attempts. Try again in a few minutes.' });
		const form = await request.formData();
		if (!checkPassword(String(form.get('password') ?? ''))) {
			recordLoginFailure(ip);
			return fail(401, { error: 'Wrong password.' });
		}
		createSession(cookies, url.protocol === 'https:');
		redirect(303, safeNext(url.searchParams.get('next')));
	}
};
