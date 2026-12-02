<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { ago } from '$lib/admin/time';

	let { data } = $props();

	// Re-render relative times every minute.
	let now = $state(Date.now());
	$effect(() => {
		const t = setInterval(() => (now = Date.now()), 60_000);
		return () => clearInterval(t);
	});

	function filterHref(changes: Record<string, string | null>) {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- throwaway copy
		const p = new URLSearchParams(page.url.searchParams);
		p.delete('before');
		for (const [k, v] of Object.entries(changes)) {
			if (v === null) p.delete(k);
			else p.set(k, v);
		}
		const s = p.toString();
		return s ? `/admin?${s}` : '/admin';
	}

	const moreHref = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- throwaway copy
		const p = new URLSearchParams(page.url.searchParams);
		p.set('before', String(data.more));
		return `/admin?${p}`;
	});

	const priorityDot = (p: number) => (p >= 5 ? 'bg-red-500' : p === 4 ? 'bg-amber-500' : '');
</script>

<header class="mb-3 flex items-center justify-between gap-2">
	<h1 class="text-2xl font-semibold tracking-tight">Inbox</h1>
	<div class="flex items-center gap-1">
		{#if data.unread > 0}
			<form method="POST" action="?/readAll" use:enhance>
				<input type="hidden" name="source" value={data.sourceId ?? ''} />
				<button class="rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-accent"
					>Mark all read</button
				>
			</form>
		{/if}
		<form
			method="POST"
			action="?/clearRead"
			use:enhance={({ cancel }) => {
				if (!confirm('Delete every read notification?')) cancel();
			}}
		>
			<button class="rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-accent"
				>Clear read</button
			>
		</form>
	</div>
</header>

<div class="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 text-sm whitespace-nowrap">
	<a
		href={filterHref({ filter: data.unreadOnly ? null : 'unread' })}
		class="rounded-full border px-3 py-1 {data.unreadOnly
			? 'border-foreground bg-foreground text-background'
			: ''}"
	>
		Unread
	</a>
	<a
		href={filterHref({ source: null })}
		class="rounded-full border px-3 py-1 {data.sourceId === null
			? 'border-foreground bg-foreground text-background'
			: ''}"
	>
		All sources
	</a>
	{#each data.sources as s (s.id)}
		<a
			href={filterHref({ source: String(s.id) })}
			class="rounded-full border px-3 py-1 {data.sourceId === s.id
				? 'border-foreground bg-foreground text-background'
				: ''}"
		>
			{s.name}{#if s.unread}<span class="ml-1 opacity-60">{s.unread}</span>{/if}
		</a>
	{/each}
</div>

{#if data.items.length === 0}
	<div class="mt-16 text-center text-muted-foreground">
		<p class="text-lg">Nothing here.</p>
		{#if data.sources.length === 0}
			<p class="mt-2 text-sm">
				<a href="/admin/sources" class="underline">Create a source</a> to get a webhook URL, then point
				a service at it.
			</p>
		{/if}
	</div>
{:else}
	<ul class="divide-y overflow-hidden rounded-2xl border bg-card">
		{#each data.items as n (n.id)}
			<li class="group relative flex gap-3 px-4 py-3 {n.read_at ? 'opacity-60' : ''}">
				<span
					class="mt-2 size-2 shrink-0 rounded-full {n.read_at
						? 'bg-transparent'
						: priorityDot(n.priority) || 'bg-[#7F77DD]'}"
					aria-label={n.read_at ? undefined : 'unread'}
				></span>
				<a href="/admin/n/{n.id}" class="min-w-0 flex-1">
					<div class="flex items-baseline justify-between gap-2">
						<p class="truncate font-medium">{n.title}</p>
						<time class="shrink-0 text-xs text-muted-foreground">{ago(n.created_at, now)}</time>
					</div>
					{#if n.source_name}<p class="text-xs text-muted-foreground">{n.source_name}</p>{/if}
					{#if n.body && n.body !== n.title}
						<p
							class="mt-0.5 line-clamp-2 text-sm break-words whitespace-pre-line text-muted-foreground"
						>
							{n.body}
						</p>
					{/if}
				</a>
				<div class="flex shrink-0 flex-col items-end gap-1">
					{#if !n.read_at}
						<form method="POST" action="?/read" use:enhance>
							<input type="hidden" name="id" value={n.id} />
							<button
								class="rounded-md p-1 text-muted-foreground hover:bg-accent"
								title="Mark read"
								aria-label="Mark read"
							>
								<svg
									viewBox="0 0 24 24"
									class="size-4"
									fill="none"
									stroke="currentColor"
									stroke-width="2"><path d="M5 12l5 5L20 7" /></svg
								>
							</button>
						</form>
					{/if}
					<form method="POST" action="?/delete" use:enhance>
						<input type="hidden" name="id" value={n.id} />
						<button
							class="rounded-md p-1 text-muted-foreground hover:bg-accent"
							title="Delete"
							aria-label="Delete"
						>
							<svg
								viewBox="0 0 24 24"
								class="size-4"
								fill="none"
								stroke="currentColor"
								stroke-width="2"><path d="M6 6l12 12M18 6L6 18" /></svg
							>
						</button>
					</form>
				</div>
			</li>
		{/each}
	</ul>
	{#if data.more}
		<a href={moreHref} class="mt-4 block text-center text-sm text-muted-foreground underline"
			>Older</a
		>
	{/if}
{/if}
