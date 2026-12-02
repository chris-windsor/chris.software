<script lang="ts">
	import { enhance } from '$app/forms';
	import { ago } from '$lib/admin/time';

	let { data, form } = $props();

	let open = $state<number | null>(null);
	let copied = $state<string | null>(null);

	$effect(() => {
		if (form && 'created' in form && form.created) open = form.created;
	});

	const hookUrl = (token: string) => `${data.origin}/hook/${token}`;

	async function copy(text: string, key: string) {
		await navigator.clipboard.writeText(text);
		copied = key;
		setTimeout(() => (copied === key ? (copied = null) : null), 1500);
	}
</script>

<h1 class="mb-1 text-2xl font-semibold tracking-tight">Sources</h1>
<p class="mb-4 text-sm text-muted-foreground">
	Each source gets its own secret webhook URL. Anything posted to it lands in your inbox and pings
	your devices.
</p>

<form method="POST" action="?/create" use:enhance class="mb-6 flex gap-2">
	<input
		name="name"
		placeholder="New source, e.g. Home server"
		required
		maxlength="60"
		class="min-w-0 flex-1"
	/>
	<button class="rounded-xl bg-foreground px-4 font-medium text-background">Add</button>
</form>
{#if form && 'error' in form && form.error}<p class="-mt-4 mb-4 text-sm text-[#D4537E]">
		{form.error}
	</p>{/if}

{#if data.sources.length === 0}
	<p class="mt-10 text-center text-muted-foreground">No sources yet.</p>
{:else}
	<ul class="space-y-3">
		{#each data.sources as s (s.id)}
			{@const url = hookUrl(s.token)}
			<li class="rounded-2xl border bg-card">
				<button
					class="flex w-full items-center gap-3 px-4 py-3 text-left"
					onclick={() => (open = open === s.id ? null : s.id)}
					aria-expanded={open === s.id}
				>
					<div class="min-w-0 flex-1">
						<p class="truncate font-medium">
							{s.name}
							{#if s.muted}<span
									class="ml-1 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground uppercase"
									>muted</span
								>{/if}
						</p>
						<p class="text-xs text-muted-foreground">
							{s.total} message{s.total === 1 ? '' : 's'}{#if s.unread}, {s.unread} unread{/if} · last
							{ago(s.last_seen_at)}
						</p>
					</div>
					<svg
						viewBox="0 0 24 24"
						class="size-4 shrink-0 text-muted-foreground transition {open === s.id
							? 'rotate-90'
							: ''}"
						fill="none"
						stroke="currentColor"
						stroke-width="2"><path d="M9 6l6 6-6 6" /></svg
					>
				</button>

				{#if open === s.id}
					<div class="space-y-4 border-t px-4 py-4 text-sm">
						<div>
							<p class="mb-1 text-xs font-medium text-muted-foreground uppercase">Webhook URL</p>
							<div class="flex items-center gap-2">
								<code class="min-w-0 flex-1 truncate rounded-lg bg-secondary px-2 py-1.5 text-xs"
									>{url}</code
								>
								<button
									class="shrink-0 rounded-lg border px-2.5 py-1 text-xs"
									onclick={() => copy(url, `u${s.id}`)}
								>
									{copied === `u${s.id}` ? 'Copied' : 'Copy'}
								</button>
							</div>
						</div>

						<div>
							<p class="mb-1 text-xs font-medium text-muted-foreground uppercase">
								Send from anywhere
							</p>
							<pre
								class="overflow-x-auto rounded-lg bg-secondary px-2 py-1.5 text-xs">curl -d "Backup finished" {url}

curl -H "Title: Deploy" -H "Priority: high" \
  -H "Click: https://example.com" \
  -d "api v2 is live" {url}

curl -H "Content-Type: application/json" \
  -d '&#123;"title":"Hi","body":"…","url":"https://…"&#125;' \
  {url}</pre>
							<p class="mt-1 text-xs text-muted-foreground">
								Priority: 1 min (silent) · 2 low · 3 default · 4 high · 5 urgent. Unknown JSON
								shapes are kept and shown raw.
							</p>
						</div>

						<div class="flex flex-wrap gap-2">
							<form method="POST" action="?/test" use:enhance>
								<input type="hidden" name="id" value={s.id} />
								<button class="rounded-lg border px-3 py-1.5">Send test</button>
							</form>
							<form method="POST" action="?/mute" use:enhance>
								<input type="hidden" name="id" value={s.id} />
								<input type="hidden" name="muted" value={s.muted ? '0' : '1'} />
								<button class="rounded-lg border px-3 py-1.5"
									>{s.muted ? 'Unmute' : 'Mute push'}</button
								>
							</form>
							<a href="/admin?source={s.id}" class="rounded-lg border px-3 py-1.5">View messages</a>
						</div>
						{#if form && 'tested' in form && form.tested === s.id}
							<p class="text-xs text-muted-foreground">
								{form.devices === 0
									? 'Saved to the inbox. No devices are registered for push yet; turn it on in Settings.'
									: `Pushed to ${form.delivered} of ${form.devices} device${form.devices === 1 ? '' : 's'}.`}
							</p>
						{/if}

						<form method="POST" action="?/rename" use:enhance class="flex gap-2">
							<input type="hidden" name="id" value={s.id} />
							<input
								name="name"
								value={s.name}
								required
								maxlength="60"
								class="min-w-0 flex-1 py-1.5 text-sm"
							/>
							<button class="rounded-lg border px-3">Rename</button>
						</form>

						<div class="flex flex-wrap gap-4 border-t pt-3 text-xs">
							<form
								method="POST"
								action="?/rotate"
								use:enhance={({ cancel }) => {
									if (
										!confirm(
											`Issue a new URL for “${s.name}”? The old one stops working immediately.`
										)
									)
										cancel();
								}}
							>
								<input type="hidden" name="id" value={s.id} />
								<button class="text-muted-foreground underline">New URL</button>
							</form>
							<form
								method="POST"
								action="?/delete"
								use:enhance={({ cancel }) => {
									if (!confirm(`Delete “${s.name}” and its ${s.total} messages?`)) cancel();
								}}
							>
								<input type="hidden" name="id" value={s.id} />
								<button class="text-[#D4537E] underline">Delete source</button>
							</form>
						</div>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
{/if}
