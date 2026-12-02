import { error, redirect, type Handle } from '@sveltejs/kit';
import { isValidSession, renewSessionIfStale, SESSION_COOKIE } from '$lib/server/admin/auth';

const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'];

/** Same rule SvelteKit applies by default, minus the public webhook endpoint. */
function isCrossSiteForm(request: Request, url: URL): boolean {
	if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return false;
	const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
	if (!FORM_TYPES.includes(type)) return false;
	return request.headers.get('origin') !== url.origin;
}

export const handle: Handle = async ({ event, resolve }) => {
	const { url, request, cookies } = event;
	const path = url.pathname;

	if (!path.startsWith('/hook/') && isCrossSiteForm(request, url)) {
		error(403, `Cross-site ${request.method} form submissions are forbidden`);
	}

	if (path === '/admin' || path.startsWith('/admin/')) {
		const authed = isValidSession(cookies.get(SESSION_COOKIE));
		event.locals.admin = authed;
		if (authed) renewSessionIfStale(cookies, url.protocol === 'https:');
		const isPublic = path === '/admin/login' || path.startsWith('/admin/login/');
		if (!authed && !isPublic) {
			if (path.startsWith('/admin/api/')) error(401, 'Not signed in');
			redirect(303, `/admin/login?next=${encodeURIComponent(path + url.search)}`);
		}
	}

	const isAdmin = path === '/admin' || path.startsWith('/admin/');
	const response = await resolve(
		event,
		isAdmin
			? {
					// Admin pages theme the whole document and draw under the iOS status bar / home indicator.
					transformPageChunk: ({ html }) =>
						html
							.replace('<html lang="en">', '<html lang="en" class="admin">')
							.replace('initial-scale=1"', 'initial-scale=1, viewport-fit=cover"')
				}
			: undefined
	);
	if (path.startsWith('/admin')) {
		response.headers.set('X-Robots-Tag', 'noindex, nofollow');
		response.headers.set('Cache-Control', 'no-store');
		response.headers.set('X-Frame-Options', 'DENY');
		response.headers.set('Referrer-Policy', 'same-origin');
	}
	return response;
};
