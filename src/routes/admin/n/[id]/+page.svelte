<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { fullTime } from '$lib/admin/time';

	let { data } = $props();
	const n = $derived(data.n);
	const label = ['', 'min', 'low', 'default', 'high', 'urgent'];

	// The layout counted unread before this page marked the message read; refresh the badge.
	onMount(() => {
		invalidate('admin:unread');
	});
</script>

<a href="/admin" class="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground">
	<svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2"
		><path d="M15 18l-6-6 6-6" /></svg
	>
	Inbox
</a>

<article class="rounded-2xl border bg-card p-4">
	<p class="text-xs text-muted-foreground">
		{n.source_name ?? 'Deleted source'} · {fullTime(n.created_at)}
		{#if n.priority !== 3}· {label[n.priority]} priority{/if}
	</p>
	<h1 class="mt-1 text-xl font-semibold break-words">{n.title}</h1>
	{#if n.body && n.body !== n.title}
		<p class="mt-3 break-words whitespace-pre-wrap">{n.body}</p>
	{/if}
	{#if n.url}
		<a
			href={n.url}
			target="_blank"
			rel="noopener noreferrer"
			class="mt-4 inline-flex items-center gap-1 rounded-xl bg-foreground px-3 py-2 text-sm font-medium text-background"
		>
			Open link ↗
		</a>
	{/if}
</article>

{#if n.raw && n.raw !== n.body}
	<details class="mt-4 rounded-2xl border bg-card">
		<summary class="cursor-pointer px-4 py-3 text-sm text-muted-foreground">Raw payload</summary>
		<pre class="overflow-x-auto border-t px-4 py-3 text-xs">{n.raw}</pre>
	</details>
{/if}

<form method="POST" action="?/delete" class="mt-6 text-center">
	<button class="text-sm text-[#D4537E]">Delete notification</button>
</form>
