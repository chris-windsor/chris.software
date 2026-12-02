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

/** Must be called from a user gesture (tap) — iOS requires it. */
export async function enablePush(vapidPublicKey: string): Promise<PushSubscription> {
	const permission = await Notification.requestPermission();
	if (permission !== 'granted') throw new Error('Notification permission was not granted.');
	const reg = await registerSW();
	await navigator.serviceWorker.ready;
	const key = keyBytes(vapidPublicKey);
	let sub = await reg.pushManager.getSubscription();
	if (sub) {
		// Re-subscribe if the server's VAPID key changed.
		const existing = sub.options.applicationServerKey;
		const same = existing && new Uint8Array(existing).every((b, i) => b === key[i]);
		if (!same) {
			await sub.unsubscribe();
			sub = null;
		}
	}
	sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
	const res = await fetch('/admin/api/push', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ subscription: sub.toJSON(), label: deviceLabel() })
	});
	if (!res.ok) throw new Error(`Server refused the subscription (${res.status}).`);
	return sub;
}

export async function disablePush(): Promise<void> {
	const sub = await currentSubscription();
	if (!sub) return;
	await fetch('/admin/api/push', {
		method: 'DELETE',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ endpoint: sub.endpoint })
	});
	await sub.unsubscribe();
}
