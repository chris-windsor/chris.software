import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

/**
 * Date of the last commit, stamped into the page at build time.
 * Railway builds may not include .git, so fall back to looking up the deployed
 * commit on GitHub, then to the build time (Railway deploys on every push).
 */
async function lastCommitDate(): Promise<string> {
	try {
		const iso = execSync('git log -1 --format=%cI', { stdio: ['ignore', 'pipe', 'ignore'] })
			.toString()
			.trim();
		if (iso) return iso;
	} catch {
		// no git history in this build
	}
	const sha = process.env.RAILWAY_GIT_COMMIT_SHA;
	if (sha) {
		try {
			const res = await fetch(
				`https://api.github.com/repos/chris-windsor/chris.software/commits/${sha}`,
				{ headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(5000) }
			);
			if (res.ok) {
				const body = (await res.json()) as { commit?: { committer?: { date?: string } } };
				if (body.commit?.committer?.date) return body.commit.committer.date;
			}
		} catch {
			// offline or rate limited
		}
	}
	return new Date().toISOString();
}

export default defineConfig(async () => ({
	plugins: [tailwindcss(), sveltekit()],
	define: { __LAST_COMMIT__: JSON.stringify(await lastCommitDate()) }
}));
