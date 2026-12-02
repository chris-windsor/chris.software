<script lang="ts">
	import { enhance } from '$app/forms';
	import favicon from '$lib/assets/favicon.svg';

	let { data, form } = $props();
	let busy = $state(false);
</script>

<div class="flex min-h-[80dvh] flex-col items-center justify-center">
	<img src={favicon} alt="" class="mb-6 size-16 rounded-2xl" />
	<h1 class="mb-6 text-xl font-semibold">Admin</h1>

	{#if !data.configured}
		<p class="max-w-xs text-center text-sm text-muted-foreground">
			Set the <code class="rounded bg-secondary px-1">ADMIN_PASSWORD</code> environment variable on the
			server to enable sign-in.
		</p>
	{:else}
		<form
			method="POST"
			class="flex w-full max-w-xs flex-col gap-3"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update();
					busy = false;
				};
			}}
		>
			<input type="text" name="username" value="admin" autocomplete="username" hidden />
			<!-- svelte-ignore a11y_autofocus -->
			<input
				type="password"
				name="password"
				placeholder="Password"
				autocomplete="current-password"
				required
				autofocus
				class="w-full"
			/>
			{#if form?.error}<p class="text-sm text-[#D4537E]">{form.error}</p>{/if}
			<button
				disabled={busy}
				class="rounded-xl bg-foreground py-2.5 font-medium text-background disabled:opacity-50"
			>
				{busy ? 'Signing in…' : 'Sign in'}
			</button>
		</form>
	{/if}
</div>
