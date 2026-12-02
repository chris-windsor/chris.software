// Service worker for the /admin PWA: shows pushes and opens them on tap.
// Deliberately no page caching — admin data should always be live.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
	let data = {};
	try {
		data = event.data ? event.data.json() : {};
	} catch {
		data = { body: event.data ? event.data.text() : '' };
	}

	const show = self.registration.showNotification(data.title || 'chris.software', {
		body: data.body || '',
		tag: data.id ? `n-${data.id}` : undefined,
		icon: '/admin/icons/icon-192.png',
		badge: '/admin/icons/badge-96.png',
		timestamp: Date.now(),
		data: { url: data.url || '/admin' }
	});

	const badge =
		typeof data.badge === 'number' && 'setAppBadge' in self.navigator
			? self.navigator.setAppBadge(data.badge).catch(() => {})
			: Promise.resolve();

	const tellPages = self.clients
		.matchAll({ type: 'window', includeUncontrolled: true })
		.then((clients) => clients.forEach((c) => c.postMessage({ type: 'push', id: data.id })));

	event.waitUntil(Promise.all([show, badge, tellPages]));
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const target = new URL(event.notification.data?.url || '/admin', self.location.origin).href;

	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
			const client = clients.find((c) => new URL(c.url).pathname.startsWith('/admin'));
			if (client) {
				await client.focus();
				if ('navigate' in client) return client.navigate(target).catch(() => self.clients.openWindow(target));
				return;
			}
			return self.clients.openWindow(target);
		})
	);
});

// The push service replaced or expired this device's subscription (Firefox fires
// this; Safari and Chrome mostly don't, so the app also re-checks on every open).
self.addEventListener('pushsubscriptionchange', (event) => {
	event.waitUntil(
		(async () => {
			let sub = event.newSubscription;
			if (!sub) {
				const key = event.oldSubscription?.options?.applicationServerKey;
				if (!key) return;
				sub = await self.registration.pushManager.subscribe({
					userVisibleOnly: true,
					applicationServerKey: key
				});
			}
			await fetch('/admin/api/push', {
				method: 'POST',
				credentials: 'same-origin',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					subscription: sub.toJSON(),
					oldEndpoint: event.oldSubscription?.endpoint
				})
			});
		})().catch(() => {})
	);
});
