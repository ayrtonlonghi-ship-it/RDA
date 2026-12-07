const base64 = bytes => {
  let binary = '';
  for (let offset=0; offset<bytes.length; offset+=8192) binary += String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return btoa(binary);
};
const fromBase64 = source => Uint8Array.from(atob(source), char => char.charCodeAt(0));
const PASSWORD_ITERATIONS = 100000;
const encoder = new TextEncoder();

export function randomSecret() {
  return base64(crypto.getRandomValues(new Uint8Array(32))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

async function derivePassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name:'PBKDF2', hash:'SHA-256', salt, iterations:PASSWORD_ITERATIONS
  }, key, 256);
  return base64(new Uint8Array(bits));
}

function validPassword(password) {
  return typeof password === 'string' && [...password].length >= 15 && encoder.encode(password).length <= 512;
}

export async function passwordHash(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return ['pbkdf2-sha256', PASSWORD_ITERATIONS, base64(salt), await derivePassword(password, salt)].join('$');
}

async function matchesPassword(password, hash) {
  const candidate = typeof password === 'string' && encoder.encode(password).length <= 512 ? password : '';
  const parts = hash?.split('$');
  const valid = parts?.[0] === 'pbkdf2-sha256' && Number(parts[1]) === PASSWORD_ITERATIONS &&
    parts[2]?.length === 24 && parts[3]?.length === 44;
  const actual = await derivePassword(candidate, valid ? fromBase64(parts[2]) : new Uint8Array(16));
  const expected = valid ? parts[3] : '0'.repeat(actual.length);
  let difference = 0;
  for (let i=0; i<actual.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return Boolean(valid && difference === 0 && candidate);
}
