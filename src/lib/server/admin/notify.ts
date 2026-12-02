import {
	deleteDeviceByEndpoint,
	insertNotification,
	listDevices,
	markDeviceOk,
	unreadCount,
	type Source
} from './db';
import { sendPush, type PushResult } from './webpush';

export type Incoming = {
	title: string;
	body: string;
	url: string | null;
	/** 1 (min) … 5 (max), ntfy-style */
	priority: number;
	raw: string | null;
	tags?: string;
};

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Stores a notification and fans it out to every registered push device. */
export async function deliver(source: Source | null, msg: Incoming) {
	const id = insertNotification({
		source_id: source?.id ?? null,
		title: clip(msg.title, 200),
		body: clip(msg.body, 20_000),
		url: msg.url,
		priority: msg.priority,
		raw: msg.raw ? clip(msg.raw, 100_000) : null
	});

	if (source?.muted || msg.priority <= 1) return { id, pushed: [] as PushResult[] };
	const pushed = await pushToAll({
		id,
		title: source ? `${source.name}: ${clip(msg.title, 120)}` : clip(msg.title, 140),
		body: clip(msg.body, 600),
		url: `/admin/n/${id}`,
		tag: source ? `src-${source.id}` : undefined,
		urgency: msg.priority >= 5 ? 'high' : msg.priority <= 2 ? 'low' : 'normal'
	});
	return { id, pushed };
}

export async function pushToAll(p: {
	id?: number;
	title: string;
	body: string;
	url: string;
	tag?: string;
	urgency?: 'low' | 'normal' | 'high';
}): Promise<PushResult[]> {
	const devices = listDevices();
	const badge = unreadCount();
	return Promise.all(
		devices.map(async (d) => {
			const r = await sendPush(
				d,
				{ title: p.title, body: p.body, url: p.url, tag: p.tag, id: p.id, badge },
				{ urgency: p.urgency }
			);
			if (r.gone) deleteDeviceByEndpoint(d.endpoint);
			else if (r.ok) markDeviceOk(d.id);
			else console.warn(`[admin] push to device ${d.id} failed: ${r.status} ${r.error}`);
			return r;
		})
	);
}

const PRIORITY_WORDS: Record<string, number> = {
	min: 1,
	low: 2,
	default: 3,
	high: 4,
	urgent: 5,
	max: 5
};

export function parsePriority(v: unknown): number {
	if (v === undefined || v === null || v === '') return 3;
	const s = String(v).toLowerCase().trim();
	if (s in PRIORITY_WORDS) return PRIORITY_WORDS[s];
	const n = Number(s);
	return Number.isFinite(n) ? Math.min(5, Math.max(1, Math.round(n))) : 3;
}

const str = (v: unknown) =>
	typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined;

function pick(obj: Record<string, unknown>, ...keys: string[]): string | undefined {
	for (const k of keys) {
		const parts = k.split('.');
		let cur: unknown = obj;
		for (const p of parts)
			cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[p] : undefined;
		const s = str(cur);
		if (s) return s;
	}
}

function safeUrl(v: string | undefined | null): string | null {
	if (!v) return null;
	try {
		const u = new URL(v);
		return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
	} catch {
		return null;
	}
}

/**
 * Turns an arbitrary webhook request into a notification. Understands:
 *  - plain text bodies (curl -d "disk full")
 *  - JSON with title/body/message/text/url/priority (+ common Slack/Discord/GitHub-ish shapes)
 *  - form posts and ?title=&message=&url=&priority= query params
 *  - ntfy-style headers: Title, Priority, Click, Tags
 */
export async function parseIncoming(
	request: Request,
	url: URL,
	fallbackTitle: string
): Promise<Incoming> {
	const q = url.searchParams;
	const h = request.headers;
	let fields: Record<string, unknown> = {};
	let raw: string | null = null;
	let plain: string | undefined;

	if (request.method !== 'GET') {
		const type = h.get('content-type') ?? '';
		const text = await request.text();
		raw = text || null;
		const form = type.includes('application/x-www-form-urlencoded')
			? Object.fromEntries(new URLSearchParams(text))
			: null;
		// `curl -d "load=3.2"` is also form-encoded; only treat it as fields if it looks intentional.
		if (form && ['title', 'message', 'body', 'text'].some((k) => k in form)) {
			fields = form;
		} else if (text.trim().startsWith('{')) {
			try {
				fields = JSON.parse(text);
			} catch {
				plain = text;
			}
		} else if (text.trim().startsWith('[')) {
			plain = text;
		} else {
			plain = text;
		}
	}

	const title =
		q.get('title') ??
		h.get('title') ??
		h.get('x-title') ??
		pick(fields, 'title', 'subject', 'name', 'embeds.0.title', 'alert.title', 'event') ??
		(h.get('x-github-event') ? `GitHub ${h.get('x-github-event')}` : undefined);

	let body =
		q.get('message') ??
		q.get('body') ??
		plain?.trim() ??
		pick(
			fields,
			'body',
			'message',
			'text',
			'content',
			'description',
			'summary',
			'embeds.0.description',
			'alert.body'
		);

	const isStructured = Object.keys(fields).length > 0;
	if (!body && isStructured) {
		// Unknown JSON shape: show a compact version so it's still readable.
		body = JSON.stringify(fields, null, 2);
		if (body.length > 1200) body = body.slice(0, 1199) + '…';
	}

	return {
		title: title?.trim() || (body ? body.split('\n')[0].slice(0, 80) : fallbackTitle),
		body: body ?? '',
		url: safeUrl(
			q.get('url') ??
				q.get('click') ??
				h.get('click') ??
				h.get('x-click') ??
				pick(
					fields,
					'url',
					'link',
					'click',
					'html_url',
					'pull_request.html_url',
					'issue.html_url',
					'repository.html_url'
				)
		),
		priority: parsePriority(
			q.get('priority') ?? h.get('priority') ?? h.get('x-priority') ?? pick(fields, 'priority')
		),
		raw
	};
}
