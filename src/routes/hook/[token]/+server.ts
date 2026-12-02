import { error, json, type RequestHandler } from '@sveltejs/kit';
import { getSourceByToken, touchSource } from '$lib/server/admin/db';
import { deliver, parseIncoming } from '$lib/server/admin/notify';

const MAX_BYTES = 256 * 1024;

/**
 * Public webhook: each source gets its own unguessable URL.
 *   curl -d "Backup finished" https://chris.software/hook/<token>
 *   curl -H "Title: Deploy" -H "Priority: high" -d "api v2 is live" https://chris.software/hook/<token>
 *   curl -H "Content-Type: application/json" -d '{"title":"x","body":"y","url":"https://…"}' …
 */
const handler: RequestHandler = async ({ params, request, url }) => {
	const source = getSourceByToken(params.token ?? '');
	if (!source) error(404, 'Unknown hook');

	const length = Number(request.headers.get('content-length') ?? 0);
	if (length > MAX_BYTES) error(413, 'Payload too large');

	// A bare GET (link preview, crawler, typo in a browser) shouldn't create a notification.
	if (
		request.method === 'GET' &&
		!['title', 'message', 'body'].some((k) => url.searchParams.has(k))
	) {
		return json({ ok: true, source: source.name, hint: 'POST a message, or GET with ?message=' });
	}

	const msg = await parseIncoming(request, url, source.name);
	if (msg.raw && msg.raw.length > MAX_BYTES) error(413, 'Payload too large');
	if (!msg.title && !msg.body) error(400, 'Empty message');

	touchSource(source.id);
	const { id, pushed } = await deliver(source, msg);
	return json({ ok: true, id, delivered: pushed.filter((p) => p.ok).length });
};

export const POST = handler;
export const PUT = handler;
export const GET = handler;
