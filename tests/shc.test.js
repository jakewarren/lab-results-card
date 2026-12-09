import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { signCard, cardFileText, jwkThumbprint, SHC_MIME } from '../site/lib/shc.js';

const bundle = { resourceType: 'Bundle', type: 'collection', entry: [{ a: 1 }, { b: 'two' }] };
const iss = 'https://example.org/card';
const nbf = 1764950400;
const b64u = (s) => Buffer.from(s, 'base64url');
const sign = () => signCard({ bundle, iss, nbf });

test('header has alg, zip, kid', async () => {
  const { jws, publicJwk, kid } = await sign();
  const header = JSON.parse(b64u(jws.split('.')[0]).toString());
  assert.deepEqual(header, { zip: 'DEF', alg: 'ES256', kid });
  assert.equal(kid, await jwkThumbprint(publicJwk));
});

test('payload is raw-deflated minified JSON', async () => {
  const { jws } = await sign();
  const text = zlib.inflateRawSync(b64u(jws.split('.')[1])).toString();
  const p = JSON.parse(text);
  assert.equal(text, JSON.stringify(p));
  assert.equal(p.iss, iss);
  assert.equal(p.nbf, nbf);
  assert.deepEqual(p.vc.type, ['https://smarthealth.cards#health-card', 'https://smarthealth.cards#laboratory']);
  assert.equal(p.vc.credentialSubject.fhirVersion, '4.0.1');
  assert.deepEqual(p.vc.credentialSubject.fhirBundle, bundle);
});

test('signature verifies', async () => {
  const { jws, publicJwk } = await sign();
  const [h, p, s] = jws.split('.');
  const key = await crypto.subtle.importKey('jwk', publicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const sig = b64u(s);
  assert.equal(sig.length, 64);
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, new TextEncoder().encode(`${h}.${p}`)), true);
});

test('thumbprint is RFC 7638', async () => {
  const { publicJwk } = await sign();
  const json = `{"crv":"P-256","kty":"EC","x":"${publicJwk.x}","y":"${publicJwk.y}"}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  assert.equal(await jwkThumbprint(publicJwk), Buffer.from(digest).toString('base64url'));
});

test('publicJwk has no private part', async () => {
  assert.equal((await sign()).publicJwk.d, undefined);
});

test('cardFileText wraps the jws', () => {
  assert.deepEqual(JSON.parse(cardFileText('a.b.c')), { verifiableCredential: ['a.b.c'] });
  assert.equal(SHC_MIME, 'application/smart-health-card');
});

test('rejects bad iss', async () => {
  await assert.rejects(signCard({ bundle, iss: 'http://x', nbf }));
  await assert.rejects(signCard({ bundle, iss: 'https://x/', nbf }));
});
