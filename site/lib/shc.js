// SMART Health Card signing. Web-platform APIs only (browser + Node >= 22).
export const SHC_MIME = 'application/smart-health-card';

const enc = new TextEncoder();

const b64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

async function deflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// RFC 7638: SHA-256 over required EC members in lexicographic order.
export async function jwkThumbprint(jwk) {
  const json = `{"crv":"${jwk.crv}","kty":"${jwk.kty}","x":"${jwk.x}","y":"${jwk.y}"}`;
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(json))));
}

export function cardFileText(jws) {
  return JSON.stringify({ verifiableCredential: [jws] });
}

export async function signCard({ bundle, iss, nbf }) {
  if (!/^https:\/\/.+/.test(iss) || iss.endsWith('/')) {
    throw new Error('iss must be an https URL with no trailing slash');
  }
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const publicJwk = await crypto.subtle.exportKey('jwk', publicKey);
  delete publicJwk.key_ops; delete publicJwk.ext;
  const kid = await jwkThumbprint(publicJwk);

  const payload = {
    iss, nbf,
    vc: {
      type: ['https://smarthealth.cards#health-card', 'https://smarthealth.cards#laboratory'],
      credentialSubject: { fhirVersion: '4.0.1', fhirBundle: bundle },
    },
  };
  const head = b64url(enc.encode(JSON.stringify({ zip: 'DEF', alg: 'ES256', kid })));
  const body = b64url(await deflateRaw(enc.encode(JSON.stringify(payload))));
  const sig = new Uint8Array(await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, privateKey, enc.encode(`${head}.${body}`)));
  return { jws: `${head}.${body}.${b64url(sig)}`, publicJwk, kid };
}
