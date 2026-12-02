<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import { ago } from '$lib/admin/time';
	import {
		currentSubscription,
		disablePush,
		enablePush,
		isIOS,
		pushSupport,
		type PushSupport
	} from '$lib/admin/push';

	let { data, form } = $props();

	let support = $state<PushSupport | null>(null);
	let thisEndpoint = $state<string | null>(null);
	let busy = $state(false);
	let message = $state<string | null>(null);

	const thisDeviceRegistered = $derived(
		!!thisEndpoint && data.devices.some((d) => d.endpoint === thisEndpoint)
	);

	onMount(async () => {
		support = pushSupport();
		thisEndpoint = (await currentSubscription())?.endpoint ?? null;
	});

	async function turnOn() {
		busy = true;
		message = null;
		try {
			const sub = await enablePush(data.vapidPublicKey);
			thisEndpoint = sub.endpoint;
			await invalidate('admin:data');
			message = 'This device will now get notifications.';
		} catch (e) {
			message = e instanceof Error ? e.message : String(e);
			support = pushSupport();
		} finally {
			busy = false;
		}
	}

	async function turnOff() {
		busy = true;
		try {
			await disablePush();
			thisEndpoint = null;
			await invalidate('admin:data');
		} finally {
			busy = false;
		}
	}
</script>

<h1 class="mb-4 text-2xl font-semibold tracking-tight">Settings</h1>

<section class="mb-6 rounded-2xl border bg-card p-4">
	<h2 class="font-medium">Notifications on this device</h2>
	{#if support === null}
		<p class="mt-1 text-sm text-muted-foreground">Checking…</p>
	{:else if support === 'ios-needs-install'}
		<p class="mt-1 text-sm text-muted-foreground">
			iOS only allows notifications from Home Screen apps. In Safari, tap <strong>Share</strong> →
			<strong>Add to Home Screen</strong>, open Admin from there, and come back to this page.
		</p>
	{:else if support === 'unsupported'}
		<p class="mt-1 text-sm text-muted-foreground">This browser doesn't support web push.</p>
	{:else if support === 'denied'}
		<p class="mt-1 text-sm text-muted-foreground">
			Notifications are blocked for this site. {isIOS()
				? 'Allow them in iOS Settings → Notifications → Admin.'
				: 'Allow them in your browser’s site settings.'}
		</p>
	{:else if thisDeviceRegistered}
		<p class="mt-1 text-sm text-muted-foreground">
			On. This device gets a push for every new message.
		</p>
		<button
			onclick={turnOff}
			disabled={busy}
			class="mt-3 rounded-xl border px-4 py-2 text-sm disabled:opacity-50">Turn off</button
		>
	{:else}
		<p class="mt-1 text-sm text-muted-foreground">Get a push whenever a source sends something.</p>
		<button
			onclick={turnOn}
			disabled={busy}
			class="mt-3 rounded-xl bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
		>
			{busy ? 'Turning on…' : 'Turn on notifications'}
		</button>
	{/if}
	{#if message}<p class="mt-2 text-sm text-muted-foreground">{message}</p>{/if}
</section>

<section class="mb-6 rounded-2xl border bg-card">
	<div class="flex items-center justify-between px-4 pt-4 pb-2">
		<h2 class="font-medium">Registered devices</h2>
		{#if data.devices.length}
			<form method="POST" action="?/test" use:enhance>
				<button class="rounded-lg border px-3 py-1 text-sm">Test all</button>
			</form>
		{/if}
	</div>
	{#if form?.tested}
		<p class="px-4 pb-2 text-sm text-muted-foreground">
			Delivered to {form.ok} of {form.total}.{#if form.errors.length}&ensp;Errors: {form.errors.join(
					'; '
				)}{/if}
		</p>
	{/if}
	{#if data.devices.length === 0}
		<p class="px-4 pb-4 text-sm text-muted-foreground">None yet.</p>
	{:else}
		<ul class="divide-y border-t">
			{#each data.devices as d (d.id)}
				<li class="flex items-center gap-3 px-4 py-3">
					<div class="min-w-0 flex-1">
						<p class="truncate text-sm font-medium">
							{d.label || 'Unknown device'}
							{#if d.endpoint === thisEndpoint}<span
									class="ml-1 text-xs font-normal text-muted-foreground">(this one)</span
								>{/if}
						</p>
						<p class="truncate text-xs text-muted-foreground">
							{d.service} · added {ago(d.created_at)} · last delivered {ago(d.last_ok_at)}
						</p>
					</div>
					<form method="POST" action="?/removeDevice" use:enhance>
						<input type="hidden" name="id" value={d.id} />
						<button class="text-xs text-[#D4537E]">Remove</button>
					</form>
				</li>
			{/each}
		</ul>
		<p class="border-t px-4 py-3 text-xs text-muted-foreground">
			A removed device signs itself back up the next time it opens the app. To stop one for good,
			use Turn off on that device.
		</p>
	{/if}
</section>

<form method="POST" action="?/logout" class="text-center">
	<button class="text-sm text-muted-foreground underline">Sign out</button>
</form>
