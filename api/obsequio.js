import { gifts } from '../public/catalogo.js';
import { credentialTools, sessionCookie } from '../server/credenciales.js';
import { database } from '../server/supabase.js';

const validGifts = new Set(gifts.map(({ id }) => id));
const noSocio = 'Esta cédula no pertenece a ningún socio, si deseas ser parte de la ASO - INEC escribe a este número de teléfono: 0999801395';

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function state(row) {
  return row
    ? { authenticated: true, giftId: row.gift_id, revision: row.revision }
    : { authenticated: false, giftId: null };
}

export function makeHandler({ credentials, db }) {
  async function login(request, input) {
    const ip = request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || 'ip-no-disponible';
    if (!(await db.takeAttempt(credentials.ipHash(ip)))) {
      return json({ message: 'Hay demasiados intentos. Vuelve a intentar en unos minutos.' }, 429, { 'Retry-After': '900' });
    }
    const id = typeof input.cedula === 'string' ? input.cedula.trim() : '';
    if (!/^\d{10}$/.test(id)) return json({ message: 'Ingresa los 10 dígitos de tu cédula.' }, 400);
    const hash = credentials.memberHash(id);
    const row = await db.member(hash);
    if (!row) return json({ message: noSocio }, 404);

    return json(state(row), 200, { 'Set-Cookie': sessionCookie(credentials.createSession(hash), request.url) });
  }

  return async (request) => {
    try {
      const hash = credentials.readSession(request.headers.get('cookie'));
      if (request.method === 'GET') return json(state(hash ? await db.member(hash) : null));
      if (request.method !== 'POST') return json({ message: 'Método no permitido.' }, 405, { Allow: 'GET, POST' });

      const origin = request.headers.get('origin');
      if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
        return json({ message: 'Solicitud no permitida.' }, 403);
      }
      if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) {
        return json({ message: 'Formato no válido.' }, 415);
      }
      const raw = await request.text();
      if (raw.length > 2048) return json({ message: 'Solicitud demasiado extensa.' }, 413);
      let input;
      try {
        input = JSON.parse(raw);
      } catch {
        return json({ message: 'Solicitud no válida.' }, 400);
      }
      if (input?.action === 'login') return await login(request, input);
      if (input?.action === 'logout') return json(state(null), 200, { 'Set-Cookie': sessionCookie('', request.url) });
      if (input?.action !== 'save') return json({ message: 'Acción no válida.' }, 400);
      if (!hash) return json({ message: 'Tu sesión ha terminado. Identifícate nuevamente.' }, 401);
      if (!validGifts.has(input.giftId) || !Number.isInteger(input.revision) || input.revision < 0) {
        return json({ message: 'La elección no es válida.' }, 400);
      }

      const row = await db.saveChoice(hash, input.giftId, input.revision);
      if (!row) return json({ message: 'Tu acceso ya no está disponible.' }, 401);
      if (!row.applied) {
        return json({ ...state(row), message: 'La elección ya cambió. Revisa tu obsequio actual.' }, 409);
      }
      return json(state(row));
    } catch {
      return json({ message: 'El registro no está disponible en este momento. Vuelve a intentar.' }, 503);
    }
  };
}

export default {
  async fetch(request) {
    try {
      const credentials = credentialTools(process.env.ASO_SECRET);
      const db = database({ url: process.env.SUPABASE_URL, secret: process.env.SUPABASE_SECRET_KEY });
      return await makeHandler({ credentials, db })(request);
    } catch {
      return json({ message: 'El registro no está habilitado en este momento.' }, 503);
    }
  },
};
