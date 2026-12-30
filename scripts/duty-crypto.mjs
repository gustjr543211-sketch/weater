// 당직 명단 암호화 (X25519 + AES-256-GCM)
// 공개키(duty/public-key.txt)는 저장소에 공개, 개인키는 GitHub Secret DUTY_KEY 에만 있음.
// 그래서 누구나 명단을 '암호화해서 올릴' 수는 있지만, 풀어 볼 수 있는 건 자동 작업(Actions)뿐이다.
import { createPrivateKey, createPublicKey, generateKeyPairSync, diffieHellman, hkdfSync, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';

const PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex'); // X25519 개인키 앞머리
const SPKI = Buffer.from('302a300506032b656e032100', 'hex');           // X25519 공개키 앞머리
const INFO = Buffer.from('weater-duty-roster-v1');

const priv = b64 => createPrivateKey({ key: Buffer.concat([PKCS8, Buffer.from(b64.trim(), 'base64')]), format: 'der', type: 'pkcs8' });
const pub = b64 => createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(b64.trim(), 'base64')]), format: 'der', type: 'spki' });
const raw = k => k.export({ format: 'der', type: k.type === 'private' ? 'pkcs8' : 'spki' }).subarray(-32).toString('base64');

export function newKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync('x25519');
  return { publicKey: raw(publicKey), privateKey: raw(privateKey) };
}

function aesKey(shared, salt) { return Buffer.from(hkdfSync('sha256', shared, salt, INFO, 32)); }

export function encrypt(text, publicKeyB64) {
  const eph = generateKeyPairSync('x25519');
  const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: pub(publicKeyB64) });
  const salt = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', aesKey(shared, salt), iv);
  const ct = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return { v: 1, epk: raw(eph.publicKey), salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') };
}

export function decrypt(box, privateKeyB64) {
  const shared = diffieHellman({ privateKey: priv(privateKeyB64), publicKey: pub(box.epk) });
  const d = createDecipheriv('aes-256-gcm', aesKey(shared, Buffer.from(box.salt, 'base64')), Buffer.from(box.iv, 'base64'));
  d.setAuthTag(Buffer.from(box.tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(box.ct, 'base64')), d.final()]).toString('utf8');
}
