export function database({ url, secret, fetcher = fetch }) {
  if (!url || !secret?.startsWith('sb_secret_')) throw new Error('Falta configurar Supabase.');
  const base = new URL('/rest/v1/', url);
  if (base.protocol !== 'https:') throw new Error('La URL de Supabase debe usar HTTPS.');

  async function call(path, input) {
    const response = await fetcher(new URL(path, base), {
      method: input === undefined ? 'GET' : 'POST',
      headers: { apikey: secret, 'Content-Type': 'application/json' },
      body: input === undefined ? undefined : JSON.stringify(input),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Error de base de datos.');
    return response.json();
  }

  return {
    async member(hash) {
      const rows = await call(`aso_socios?select=gift_id,revision&member_hash=eq.${hash}&limit=1`);
      return rows[0];
    },
    takeAttempt: (hash) => call('rpc/aso_rate_limit', { p_ip_hash: hash }),
    saveChoice: (hash, gift, revision) => call('rpc/aso_save_choice', {
      p_member_hash: hash,
      p_gift_id: gift,
      p_revision: revision,
    }),
  };
}
