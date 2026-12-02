import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	createSource,
	deleteSource,
	listSources,
	renameSource,
	rotateSourceToken,
	setSourceMuted
} from '$lib/server/admin/db';
import { deliver } from '$lib/server/admin/notify';

export const load: PageServerLoad = async ({ url, depends }) => {
	depends('admin:data');
	return { sources: listSources(), origin: url.origin };
};

const nameOf = (form: FormData) =>
	String(form.get('name') ?? '')
		.trim()
		.slice(0, 60);
const idOf = (form: FormData) => Number(form.get('id'));

export const actions: Actions = {
	create: async ({ request }) => {
		const name = nameOf(await request.formData());
		if (!name) return fail(400, { error: 'Give it a name.' });
		const s = createSource(name);
		return { created: s.id };
	},
	rename: async ({ request }) => {
		const form = await request.formData();
		const name = nameOf(form);
		if (!name) return fail(400, { error: 'Name cannot be empty.' });
		renameSource(idOf(form), name);
	},
	mute: async ({ request }) => {
		const form = await request.formData();
		setSourceMuted(idOf(form), form.get('muted') === '1');
	},
	rotate: async ({ request }) => {
		rotateSourceToken(idOf(await request.formData()));
	},
	delete: async ({ request }) => {
		deleteSource(idOf(await request.formData()));
	},
	test: async ({ request }) => {
		const id = idOf(await request.formData());
		const s = listSources().find((x) => x.id === id);
		if (!s) return fail(404);
		const { pushed } = await deliver(s, {
			title: 'Test notification',
			body: `Sent from the admin app at ${new Date().toLocaleTimeString('en')}.`,
			url: null,
			priority: 3,
			raw: null
		});
		return { tested: id, delivered: pushed.filter((p) => p.ok).length, devices: pushed.length };
	}
};
