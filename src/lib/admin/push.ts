/** Browser-side helpers for registering this device for Web Push. */

export type PushSupport =
	| 'ok'
	| 'unsupported'
	| 'ios-needs-install' // iOS only allows web push from a Home Screen app
	| 'denied';

export function isStandalone(): boolean {
	return (
		matchMedia('(display-mode: standalone)').matches ||
		(navigator as Navigator & { standalone?: boolean }).standalone === true
	);
}

export function isIOS(): boolean {
	const ua = navigator.userAgent;
	// iPadOS reports itself as a Mac, so also check for a touch screen.
	return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function pushSupport(): PushSupport {
	if (isIOS() && !isStandalone()) return 'ios-needs-install';
	if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
		return 'unsupported';
	if (Notification.permission === 'denied') return 'denied';
	return 'ok';
}

export function registerSW() {
	return navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' });
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
	const b64 =
		b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
	const bin = atob(b64);
	const out = new Uint8Array(new ArrayBuffer(bin.length));
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
	if (!('serviceWorker' in navigator)) return null;
	const reg = await navigator.serviceWorker.getRegistration('/admin/');
	return (await reg?.pushManager.getSubscription()) ?? null;
}

function deviceLabel(): string {
	const ua = navigator.userAgent;
	const os = /iPhone/.test(ua)
		? 'iPhone'
		: /iPad/.test(ua) || isIOS()
			? 'iPad'
			: /Android/.test(ua)
				? 'Android'
				: /Mac OS X/.test(ua)
					? 'Mac'
					: /Windows/.test(ua)
						? 'Windows'
						: /Linux/.test(ua)
							? 'Linux'
							: 'Device';
	const browser = /Edg\//.test(ua)
		? 'Edge'
		: /Firefox\//.test(ua)
			? 'Firefox'
			: /Chrome\//.test(ua)
				? 'Chrome'
				: /Safari\//.test(ua)
					? 'Safari'
					: '';
	return [os, browser, isStandalone() ? 'app' : ''].filter(Boolean).join(' · ');
}

/** Remembers that the user wants push on this device, so the app can repair it. */
const WANTED = 'admin-push-wanted';

function sameKey(sub: PushSubscription, key: Uint8Array): boolean {
	const existing = sub.options.applicationServerKey;
	if (!existing || existing.byteLength !== key.length) return false;
	const a = new Uint8Array(existing);
	return a.every((b, i) => b === key[i]);
}

async function postSubscription(sub: PushSubscription, sync = false) {
	const res = await fetch('/admin/api/push', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ subscription: sub.toJSON(), label: deviceLabel(), sync })
	});
	if (!res.ok) throw new Error(`Server refused the subscription (${res.status}).`);
	return (await res.json()) as { ok: boolean; known: boolean };
}

async function subscribe(reg: ServiceWorkerRegistration, key: Uint8Array<ArrayBuffer>) {
	return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Must be called from a user gesture (tap) — iOS requires it. */
export async function enablePush(vapidPublicKey: string): Promise<PushSubscription> {
	const permission = await Notification.requestPermission();
	if (permission !== 'granted') throw new Error('Notification permission was not granted.');
	const reg = await registerSW();
	await navigator.serviceWorker.ready;
	const key = keyBytes(vapidPublicKey);
	let sub = await reg.pushManager.getSubscription();
	if (sub && !sameKey(sub, key)) {
		// The server's VAPID key changed.
		await sub.unsubscribe();
		sub = null;
	}
	sub ??= await subscribe(reg, key);
	await postSubscription(sub);
	localStorage.setItem(WANTED, '1');
	return sub;
}

export async function disablePush(): Promise<void> {
	localStorage.removeItem(WANTED);
	const sub = await currentSubscription();
	if (!sub) return;
	await fetch('/admin/api/push', {
		method: 'DELETE',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ endpoint: sub.endpoint })
	});
	await sub.unsubscribe();
}

export type SyncResult = 'off' | 'ok' | 'repaired' | 'needs-tap';

/**
 * Run whenever the app opens. If this device should get notifications, makes sure
 * the browser still has a subscription and the server still has it on file,
 * replacing it if the push service dropped or rotated it.
 */
export async function syncPush(vapidPublicKey: string): Promise<SyncResult> {
	if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return 'off';
	const reg = await navigator.serviceWorker.getRegistration('/admin/');
	if (!reg) return 'off';
	let sub = await reg.pushManager.getSubscription();

	// Devices set up before this flag existed: an existing subscription means "wanted".
	if (sub) localStorage.setItem(WANTED, '1');
	if (localStorage.getItem(WANTED) !== '1') return 'off';

	const key = keyBytes(vapidPublicKey);
	if (sub && !sameKey(sub, key)) {
		await sub.unsubscribe();
		sub = null;
	}
	if (sub) {
		const { known } = await postSubscription(sub, true);
		if (known) return 'ok';
		// Server dropped it (push service reported it gone): start over.
		await sub.unsubscribe();
	}
	try {
		await navigator.serviceWorker.ready;
		await postSubscription(await subscribe(reg, key));
		return 'repaired';
	} catch {
		// Some browsers only allow subscribing from a tap.
		return 'needs-tap';
	}
}
