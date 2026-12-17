import crypto from 'node:crypto';

function b64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function jwt(role, secret) {
  const header = b64url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = b64url(Buffer.from(JSON.stringify({
    role,
    iss: 'supabase-demo',
    iat: 1641769200,
    exp: 1799535600
  })));
  const sig = b64url(crypto.createHmac('sha256', secret).update(header + '.' + payload).digest());
  return header + '.' + payload + '.' + sig;
}

const jwtSecret = crypto.randomBytes(32).toString('hex');
const pgPassword = crypto.randomBytes(18).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);

console.log('POSTGRES_PASSWORD=' + pgPassword);
console.log('JWT_SECRET=' + jwtSecret);
console.log('ANON_KEY=' + jwt('anon', jwtSecret));
console.log('SERVICE_ROLE_KEY=' + jwt('service_role', jwtSecret));
