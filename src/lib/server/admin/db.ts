import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { env } from '$env/dynamic/private';

export type Source = {
	id: number;
	name: string;
	token: string;
	muted: number;
	created_at: number;
	last_seen_at: number | null;
};

export type Notification = {
	id: number;
	source_id: number | null;
	source_name: string | null;
	title: string;
	body: string;
	url: string | null;
	priority: number;
	created_at: number;
	read_at: number | null;
};

export type PushDevice = {
	id: number;
	endpoint: string;
	p256dh: string;
	auth: string;
	label: string;
	created_at: number;
	last_ok_at: number | null;
};

let db: DatabaseSync | undefined;

/** Lazily opened so building/prerendering never touches the disk. */
export function getDb(): DatabaseSync {
	if (db) return db;
	const dir = env.ADMIN_DATA_DIR || join(process.cwd(), 'data');
	mkdirSync(dir, { recursive: true });
	db = new DatabaseSync(join(dir, 'admin.db'));
	db.exec(`
		PRAGMA journal_mode = WAL;
		PRAGMA foreign_keys = ON;
		CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
		CREATE TABLE IF NOT EXISTS sources (
			id INTEGER PRIMARY KEY,
			name TEXT NOT NULL,
			token TEXT NOT NULL UNIQUE,
			muted INTEGER NOT NULL DEFAULT 0,
			created_at INTEGER NOT NULL,
			last_seen_at INTEGER
		);
		CREATE TABLE IF NOT EXISTS notifications (
			id INTEGER PRIMARY KEY,
			source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL,
			title TEXT NOT NULL,
			body TEXT NOT NULL DEFAULT '',
			url TEXT,
			priority INTEGER NOT NULL DEFAULT 3,
			raw TEXT,
			created_at INTEGER NOT NULL,
			read_at INTEGER
		);
		CREATE INDEX IF NOT EXISTS notifications_created ON notifications(created_at DESC);
		CREATE TABLE IF NOT EXISTS push_devices (
			id INTEGER PRIMARY KEY,
			endpoint TEXT NOT NULL UNIQUE,
			p256dh TEXT NOT NULL,
			auth TEXT NOT NULL,
			label TEXT NOT NULL DEFAULT '',
			created_at INTEGER NOT NULL,
			last_ok_at INTEGER
		);
	`);
	return db;
}

export function kvGet(key: string): string | undefined {
	const row = getDb().prepare('SELECT value FROM kv WHERE key = ?').get(key) as
		| { value: string }
		| undefined;
	return row?.value;
}

export function kvSet(key: string, value: string) {
	getDb()
		.prepare(
			'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
		)
		.run(key, value);
}

/** Returns the stored value, creating it with `make` on first use. */
export function kvGetOrCreate(key: string, make: () => string): string {
	const existing = kvGet(key);
	if (existing !== undefined) return existing;
	const value = make();
	kvSet(key, value);
	return value;
}

export const newToken = () => randomBytes(18).toString('base64url');

// ---- sources ----

export function listSources(): (Source & { unread: number; total: number })[] {
	return getDb()
		.prepare(
			`SELECT s.*,
				COUNT(n.id) AS total,
				COALESCE(SUM(n.id IS NOT NULL AND n.read_at IS NULL), 0) AS unread
			FROM sources s LEFT JOIN notifications n ON n.source_id = s.id
			GROUP BY s.id ORDER BY s.name COLLATE NOCASE`
		)
		.all() as (Source & { unread: number; total: number })[];
}

export function getSourceByToken(token: string): Source | undefined {
	return getDb().prepare('SELECT * FROM sources WHERE token = ?').get(token) as Source | undefined;
}

export function createSource(name: string): Source {
	const now = Date.now();
	const token = newToken();
	const { lastInsertRowid } = getDb()
		.prepare('INSERT INTO sources (name, token, created_at) VALUES (?, ?, ?)')
		.run(name, token, now);
	return {
		id: Number(lastInsertRowid),
		name,
		token,
		muted: 0,
		created_at: now,
		last_seen_at: null
	};
}

export function renameSource(id: number, name: string) {
	getDb().prepare('UPDATE sources SET name = ? WHERE id = ?').run(name, id);
}

export function setSourceMuted(id: number, muted: boolean) {
	getDb()
		.prepare('UPDATE sources SET muted = ? WHERE id = ?')
		.run(muted ? 1 : 0, id);
}

export function rotateSourceToken(id: number) {
	getDb().prepare('UPDATE sources SET token = ? WHERE id = ?').run(newToken(), id);
}

export function deleteSource(id: number) {
	const d = getDb();
	d.prepare('DELETE FROM notifications WHERE source_id = ?').run(id);
	d.prepare('DELETE FROM sources WHERE id = ?').run(id);
}

export function touchSource(id: number) {
	getDb().prepare('UPDATE sources SET last_seen_at = ? WHERE id = ?').run(Date.now(), id);
}

// ---- notifications ----

export function insertNotification(n: {
	source_id: number | null;
	title: string;
	body: string;
	url: string | null;
	priority: number;
	raw: string | null;
}): number {
	const { lastInsertRowid } = getDb()
		.prepare(
			'INSERT INTO notifications (source_id, title, body, url, priority, raw, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
		)
		.run(n.source_id, n.title, n.body, n.url, n.priority, n.raw, Date.now());
	return Number(lastInsertRowid);
}

export function listNotifications(opts: {
	sourceId?: number;
	unreadOnly?: boolean;
	limit?: number;
	before?: number;
}): Notification[] {
	const where: string[] = [];
	const args: (number | string)[] = [];
	if (opts.sourceId) {
		where.push('n.source_id = ?');
		args.push(opts.sourceId);
	}
	if (opts.unreadOnly) where.push('n.read_at IS NULL');
	if (opts.before) {
		where.push('n.id < ?');
		args.push(opts.before);
	}
	args.push(opts.limit ?? 50);
	return getDb()
		.prepare(
			`SELECT n.id, n.source_id, s.name AS source_name, n.title, n.body, n.url, n.priority, n.created_at, n.read_at
			FROM notifications n LEFT JOIN sources s ON s.id = n.source_id
			${where.length ? 'WHERE ' + where.join(' AND ') : ''}
			ORDER BY n.id DESC LIMIT ?`
		)
		.all(...args) as Notification[];
}

export function getNotification(id: number): (Notification & { raw: string | null }) | undefined {
	return getDb()
		.prepare(
			`SELECT n.*, s.name AS source_name FROM notifications n
			LEFT JOIN sources s ON s.id = n.source_id WHERE n.id = ?`
		)
		.get(id) as (Notification & { raw: string | null }) | undefined;
}

export function unreadCount(): number {
	const row = getDb()
		.prepare('SELECT COUNT(*) AS c FROM notifications WHERE read_at IS NULL')
		.get() as {
		c: number;
	};
	return row.c;
}

export function markRead(id: number) {
	getDb()
		.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND read_at IS NULL')
		.run(Date.now(), id);
}

export function markAllRead(sourceId?: number) {
	if (sourceId) {
		getDb()
			.prepare('UPDATE notifications SET read_at = ? WHERE read_at IS NULL AND source_id = ?')
			.run(Date.now(), sourceId);
	} else {
		getDb().prepare('UPDATE notifications SET read_at = ? WHERE read_at IS NULL').run(Date.now());
	}
}

export function deleteNotification(id: number) {
	getDb().prepare('DELETE FROM notifications WHERE id = ?').run(id);
}

export function deleteReadNotifications() {
	getDb().prepare('DELETE FROM notifications WHERE read_at IS NOT NULL').run();
}

// ---- push devices ----

export function listDevices(): PushDevice[] {
	return getDb()
		.prepare('SELECT * FROM push_devices ORDER BY created_at DESC')
		.all() as PushDevice[];
}

export function upsertDevice(d: { endpoint: string; p256dh: string; auth: string; label: string }) {
	getDb()
		.prepare(
			`INSERT INTO push_devices (endpoint, p256dh, auth, label, created_at) VALUES (?, ?, ?, ?, ?)
			ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label`
		)
		.run(d.endpoint, d.p256dh, d.auth, d.label, Date.now());
}

export function deleteDevice(id: number) {
	getDb().prepare('DELETE FROM push_devices WHERE id = ?').run(id);
}

export function getDeviceByEndpoint(endpoint: string): PushDevice | undefined {
	return getDb().prepare('SELECT * FROM push_devices WHERE endpoint = ?').get(endpoint) as
		| PushDevice
		| undefined;
}

export function deleteDeviceByEndpoint(endpoint: string) {
	getDb().prepare('DELETE FROM push_devices WHERE endpoint = ?').run(endpoint);
}

export function markDeviceOk(id: number) {
	getDb().prepare('UPDATE push_devices SET last_ok_at = ? WHERE id = ?').run(Date.now(), id);
}
