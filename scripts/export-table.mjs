// Usage: node scripts/export-table.mjs <table>
import fs from 'node:fs';

const table = process.argv[2];
if (!table) { console.error('Usage: node scripts/export-table.mjs <table>'); process.exit(1); }

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://yuuopbgzfrwcatmhuypr.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_Ev9umZevWcT-AwVHTPQLnw_DHdpDHWR';

async function fetchPage(offset, limit) {
  const url = `${SUPABASE_URL}/rest/v1/${table}?select=*&limit=${limit}&offset=${offset}`;
  const res = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

async function main() {
  const all = [];
  const pageSize = 1000;
  let offset = 0;
  while (true) {
    const rows = await fetchPage(offset, pageSize);
    if (!rows || rows.length === 0) break;
    all.push(...rows);
    offset += rows.length;
    if (rows.length < pageSize) break;
  }
  const file = `${table}.json`;
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
  console.log(`Exported ${all.length} rows to ${file}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
