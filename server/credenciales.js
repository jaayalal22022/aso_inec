import { createHmac, timingSafeEqual } from 'node:crypto';

const cookieName = 'aso_sesion';
const lifetime = 8 * 60 * 60;

function mac(secret, purpose, text) {
  return createHmac('sha256', Buffer.from(secret, 'hex')).update(`${purpose}:${text}`).digest('hex');
}

export function credentialTools(secret) {
  if (!/^[0-9a-f]{64}$/i.test(secret || '')) throw new Error('Falta configurar ASO_SECRET.');
  const sign = (purpose, text) => mac(secret, purpose, text);

  return {
    memberHash: (id) => sign('member', id),
    ipHash: (ip) => sign('ip', ip),
    createSession(memberHash, now = Date.now()) {
      const payload = `${memberHash}.${Math.floor(now / 1000) + lifetime}`;
      return `${payload}.${sign('session', payload)}`;
    },
    readSession(cookie, now = Date.now()) {
      const value = cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
      if (!/^[a-f0-9]{64}\.\d{1,12}\.[a-f0-9]{64}$/.test(value || '')) return null;
      const [hash, expires, signature] = value.split('.');
      if (Number(expires) <= Math.floor(now / 1000)) return null;
      return equalText(signature, sign('session', `${hash}.${expires}`)) ? hash : null;
    },
  };
}

function equalText(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sessionCookie(value, url) {
  const secure = new URL(url).protocol === 'https:' ? '; Secure' : '';
  return `${cookieName}=${value}; Max-Age=${value ? lifetime : 0}; Path=/; HttpOnly; SameSite=Strict${secure}`;
}
