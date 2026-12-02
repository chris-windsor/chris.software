import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { kvGetOrCreate } from './db';

export const SESSION_COOKIE = 'admin_session';
const SESSION_DAYS = 365;

function secret(): string {
	return (
		env.ADMIN_SECRET || kvGetOrCreate('session_secret', () => randomBytes(32).toString('base64url'))
	);
}

/** Changing the password (or ADMIN_SECRET) invalidates every existing session. */
function sign(payload: string): string {
	return createHmac('sha256', secret())
		.update(payload)
		.update('\0')
		.update(env.ADMIN_PASSWORD ?? '')
		.digest('base64url');
}

export function passwordConfigured(): boolean {
	return Boolean(env.ADMIN_PASSWORD);
}

export function checkPassword(attempt: string): boolean {
	const expected = env.ADMIN_PASSWORD;
	if (!expected) return false;
	const a = createHash('sha256').update(attempt).digest();
	const b = createHash('sha256').update(expected).digest();
	return timingSafeEqual(a, b);
}

export function createSession(cookies: Cookies, secure: boolean) {
	const expires = Date.now() + SESSION_DAYS * 864e5;
	const payload = `${expires}.${randomBytes(9).toString('base64url')}`;
	cookies.set(SESSION_COOKIE, `${payload}.${sign(payload)}`, {
		path: '/admin',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: SESSION_DAYS * 86400
	});
}

export function clearSession(cookies: Cookies) {
	cookies.delete(SESSION_COOKIE, { path: '/admin' });
}

export function isValidSession(value: string | undefined): boolean {
	if (!value || !passwordConfigured()) return false;
	const i = value.lastIndexOf('.');
	if (i < 0) return false;
	const payload = value.slice(0, i);
	const given = Buffer.from(value.slice(i + 1));
	const expected = Buffer.from(sign(payload));
	if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
	const expires = Number(payload.split('.')[0]);
	return Number.isFinite(expires) && expires > Date.now();
}

/**
 * Sliding session: once a valid session is more than a day old, issue a fresh
 * one-year cookie, so the app only signs you out after a year of not opening it.
 */
export function renewSessionIfStale(cookies: Cookies, secure: boolean) {
	const value = cookies.get(SESSION_COOKIE);
	const expires = Number(value?.split('.')[0]);
	if (Number.isFinite(expires) && expires - Date.now() < (SESSION_DAYS - 1) * 864e5) {
		createSession(cookies, secure);
	}
}

// Tiny in-memory throttle: 10 failed logins per IP per 15 minutes.
const failures = new Map<string, { count: number; until: number }>();

export function loginBlocked(ip: string): boolean {
	const f = failures.get(ip);
	if (!f) return false;
	if (f.until < Date.now()) {
		failures.delete(ip);
		return false;
	}
	return f.count >= 10;
}

export function recordLoginFailure(ip: string) {
	const f = failures.get(ip);
	if (!f || f.until < Date.now()) failures.set(ip, { count: 1, until: Date.now() + 15 * 6e4 });
	else f.count++;
}
