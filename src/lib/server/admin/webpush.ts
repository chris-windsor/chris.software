/**
 * Minimal Web Push sender (RFC 8030 + RFC 8291 aes128gcm + RFC 8292 VAPID)
 * using only node:crypto, so the server needs no extra runtime dependencies.
 */
import {
	createECDH,
	createCipheriv,
	createHmac,
	generateKeyPairSync,
	createPrivateKey,
	randomBytes,
	sign,
	type JsonWebKey
} from 'node:crypto';
import { env } from '$env/dynamic/private';
import { kvGetOrCreate } from './db';

const b64u = (buf: Buffer | Uint8Array) => Buffer.from(buf).toString('base64url');
const unb64u = (s: string) => Buffer.from(s, 'base64url');

function hkdf(salt: Buffer, ikm: Buffer, info: Buffer, length: number): Buffer {
	const prk = createHmac('sha256', salt).update(ikm).digest();
	return createHmac('sha256', prk)
		.update(info)
		.update(Buffer.from([1]))
		.digest()
		.subarray(0, length);
}

/** Encrypts a push message body per RFC 8291 (single record). */
export function encryptPayload(
	plaintext: Buffer,
	uaPublicB64: string,
	authSecretB64: string,
	/** test hooks */
	opts: { asPrivate?: Buffer; salt?: Buffer; recordSize?: number } = {}
): Buffer {
	const uaPublic = unb64u(uaPublicB64);
	const authSecret = unb64u(authSecretB64);
	const ecdh = createECDH('prime256v1');
	if (opts.asPrivate) ecdh.setPrivateKey(opts.asPrivate);
	else ecdh.generateKeys();
	const asPublic = ecdh.getPublicKey();
	const ecdhSecret = ecdh.computeSecret(uaPublic);

	const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
	const ikm = hkdf(authSecret, ecdhSecret, keyInfo, 32);

	const salt = opts.salt ?? randomBytes(16);
	const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
	const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);

	const rs = opts.recordSize ?? 4096;
	const cipher = createCipheriv('aes-128-gcm', cek, nonce);
	const ciphertext = Buffer.concat([
		cipher.update(Buffer.concat([plaintext, Buffer.from([2])])),
		cipher.final(),
		cipher.getAuthTag()
	]);

	const header = Buffer.alloc(21);
	salt.copy(header, 0);
	header.writeUInt32BE(rs, 16);
	header.writeUInt8(asPublic.length, 20);
	return Buffer.concat([header, asPublic, ciphertext]);
}

type Vapid = { publicKey: string; privateJwk: JsonWebKey };

let vapid: Vapid | undefined;

/** VAPID keys come from env if set, otherwise are generated once and kept in the DB. */
export function getVapid(): Vapid {
	if (vapid) return vapid;
	if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
		const pub = unb64u(env.VAPID_PUBLIC_KEY);
		vapid = {
			publicKey: env.VAPID_PUBLIC_KEY,
			privateJwk: {
				kty: 'EC',
				crv: 'P-256',
				x: b64u(pub.subarray(1, 33)),
				y: b64u(pub.subarray(33, 65)),
				d: env.VAPID_PRIVATE_KEY
			}
		};
		return vapid;
	}
	const stored = kvGetOrCreate('vapid', () => {
		const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
		const jwk = privateKey.export({ format: 'jwk' });
		const publicKey = b64u(Buffer.concat([Buffer.from([4]), unb64u(jwk.x!), unb64u(jwk.y!)]));
		return JSON.stringify({ publicKey, privateJwk: jwk });
	});
	vapid = JSON.parse(stored) as Vapid;
	return vapid;
}

function vapidAuthHeader(endpoint: string): string {
	const { publicKey, privateJwk } = getVapid();
	const header = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
	const claims = b64u(
		Buffer.from(
			JSON.stringify({
				aud: new URL(endpoint).origin,
				exp: Math.floor(Date.now() / 1000) + 12 * 3600,
				sub: env.VAPID_SUBJECT || 'mailto:hey@chris.software'
			})
		)
	);
	const key = createPrivateKey({ key: privateJwk, format: 'jwk' });
	const sig = sign('sha256', Buffer.from(`${header}.${claims}`), {
		key,
		dsaEncoding: 'ieee-p1363'
	});
	return `vapid t=${header}.${claims}.${b64u(sig)}, k=${publicKey}`;
}

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

export type PushResult = { ok: boolean; status: number; gone: boolean; error?: string };

export async function sendPush(
	target: PushTarget,
	payload: unknown,
	opts: { ttl?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string } = {}
): Promise<PushResult> {
	const body = encryptPayload(Buffer.from(JSON.stringify(payload)), target.p256dh, target.auth);
	const headers: Record<string, string> = {
		'Content-Encoding': 'aes128gcm',
		'Content-Type': 'application/octet-stream',
		TTL: String(opts.ttl ?? 24 * 3600),
		Urgency: opts.urgency ?? 'normal',
		Authorization: vapidAuthHeader(target.endpoint)
	};
	if (opts.topic) headers.Topic = opts.topic;
	try {
		const res = await fetch(target.endpoint, {
			method: 'POST',
			headers,
			body: new Uint8Array(body),
			signal: AbortSignal.timeout(10_000)
		});
		const gone = res.status === 404 || res.status === 410;
		return {
			ok: res.ok,
			status: res.status,
			gone,
			error: res.ok ? undefined : (await res.text().catch(() => '')).slice(0, 300)
		};
	} catch (e) {
		return { ok: false, status: 0, gone: false, error: String(e) };
	}
}
