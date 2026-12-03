// Mason proxy: forwards chat requests to Freebuff API, keeping the key server-side.
const UPSTREAM = 'https://freebuff.com/api/v1/paid/chat/completions';

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(request),
      });
    }
    if (request.method !== 'POST') {
      return new Response('method not allowed', { status: 405, headers: corsHeaders(request) });
    }
    const key = env.FREEBUFF_API_KEY;
    if (!key) {
      return new Response(JSON.stringify({ error: 'missing FREEBUFF_API_KEY secret' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(request) },
      });
    }
    const body = await request.text();
    const upstream = await fetch(UPSTREAM, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + key,
      },
      body,
    });
    const headers = new Headers(upstream.headers);
    for (const [k, v] of Object.entries(corsHeaders(request))) headers.set(k, v);
    headers.set('Access-Control-Allow-Origin', request.headers.get('Origin') || '*');
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}
