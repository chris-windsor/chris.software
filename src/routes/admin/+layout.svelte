<script lang="ts">
	import './admin.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { invalidate } from '$app/navigation';
	import { enablePush, registerSW, syncPush, type SyncResult } from '$lib/admin/push';

	let { data, children } = $props();

	const tabs = [
		{ href: '/admin', label: 'Inbox', icon: 'M3 13h4l2 3h6l2-3h4M5 5h14l2 8v6H3v-6z' },
		{ href: '/admin/sources', label: 'Sources', icon: 'M4 7h16M4 12h16M4 17h10' },
		{
			href: '/admin/settings',
			label: 'Settings',
			icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z'
		}
	];

	const active = (href: string) =>
		href === '/admin'
			? page.url.pathname === '/admin' || page.url.pathname.startsWith('/admin/n/')
			: page.url.pathname.startsWith(href);

	// Check this device's push registration on open (and at most hourly after), and
	// repair it if the push service dropped or replaced it.
	let pushState = $state<SyncResult>('off');
	let lastSync = 0;
	async function checkPush() {
		if (!data.authed || !data.vapidPublicKey || Date.now() - lastSync < 3600_000) return;
		lastSync = Date.now();
		pushState = await syncPush(data.vapidPublicKey).catch(() => 'off' as const);
		if (pushState === 'repaired') invalidate('admin:data');
	}
	$effect(() => {
		if (data.authed) checkPush();
	});

	let repairing = $state(false);
	async function repairPush() {
		repairing = true;
		try {
			await enablePush(data.vapidPublicKey);
			pushState = 'ok';
			invalidate('admin:data');
		} catch {
			/* leave the banner up */
		} finally {
			repairing = false;
		}
	}

	onMount(() => {
		if (!data.authed || !('serviceWorker' in navigator)) return;
		registerSW().catch(() => {});
		// A push arrived while the app is open: refresh the inbox.
		const onMessage = (e: MessageEvent) => {
			if (e.data?.type === 'push') invalidate('admin:data');
		};
		const onVisible = () => {
			if (document.visibilityState !== 'visible') return;
			invalidate('admin:data');
			checkPush();
		};
		navigator.serviceWorker.addEventListener('message', onMessage);
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			navigator.serviceWorker.removeEventListener('message', onMessage);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});

	// Keep the home-screen icon badge in sync with the unread count.
	$effect(() => {
		const n = data.unread;
		const nav = navigator as Navigator & {
			setAppBadge?: (n?: number) => Promise<void>;
			clearAppBadge?: () => Promise<void>;
		};
		if (!nav.setAppBadge) return;
		(n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge!()).catch(() => {});
	});
</script>

<svelte:head>
	<title>{data.unread ? `(${data.unread}) ` : ''}admin · chris.software</title>
	<meta name="robots" content="noindex, nofollow" />
	<link rel="manifest" href="/admin/manifest.webmanifest" />
	<link rel="apple-touch-icon" href="/admin/icons/apple-touch-icon.png?v=2" />
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-title" content="Admin" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
	<meta name="theme-color" content="#0a0a0a" />
</svelte:head>

<div class="admin-root min-h-dvh">
	<!-- Solid strip behind the iOS status bar so content never scrolls up under the clock. -->
	<div
		class="pointer-events-none fixed inset-x-0 top-0 z-30 bg-[var(--background)]"
		style="height: env(safe-area-inset-top)"
		aria-hidden="true"
	></div>
	<main
		class="mx-auto max-w-2xl px-4 {data.authed ? 'pb-28' : 'pb-8'}"
		style="padding-top: calc(env(safe-area-inset-top) + 1rem); padding-left: max(env(safe-area-inset-left), 1rem); padding-right: max(env(safe-area-inset-right), 1rem)"
	>
		{#if data.authed && pushState === 'needs-tap'}
			<div
				class="mb-4 flex items-center gap-3 rounded-2xl border border-[#D4537E]/50 bg-card px-4 py-3 text-sm"
			>
				<p class="flex-1">Notifications stopped on this device.</p>
				<button
					onclick={repairPush}
					disabled={repairing}
					class="rounded-lg bg-foreground px-3 py-1.5 font-medium text-background disabled:opacity-50"
				>
					{repairing ? 'Turning on…' : 'Turn back on'}
				</button>
			</div>
		{/if}
		{@render children()}
	</main>

	{#if data.authed}
		<nav
			class="fixed inset-x-0 bottom-0 z-20 border-t bg-[var(--background)]/90 backdrop-blur"
			style="padding-bottom: max(env(safe-area-inset-bottom), 0.25rem)"
		>
			<div class="mx-auto flex max-w-2xl">
				{#each tabs as tab (tab.href)}
					<a
						href={tab.href}
						class="relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium {active(
							tab.href
						)
							? 'text-foreground'
							: 'text-muted-foreground'}"
						aria-current={active(tab.href) ? 'page' : undefined}
					>
						<svg
							viewBox="0 0 24 24"
							class="size-6"
							fill="none"
							stroke="currentColor"
							stroke-width="1.7"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d={tab.icon} />
						</svg>
						{tab.label}
						{#if tab.href === '/admin' && data.unread > 0}
							<span
								class="absolute top-1 left-1/2 ml-2 min-w-4 rounded-full bg-[#D4537E] px-1 text-center text-[10px] leading-4 text-white"
							>
								{data.unread > 99 ? '99+' : data.unread}
							</span>
						{/if}
					</a>
				{/each}
			</div>
		</nav>
	{/if}
</div>
