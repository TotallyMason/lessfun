// Usage: node scripts/users-to-sql.mjs
import fs from 'node:fs';

function sqlEscape(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object') v = JSON.stringify(v);
  return "'" + String(v).replace(/'/g, "''") + "'";
}

const rows = JSON.parse(fs.readFileSync('users.json', 'utf8'));
if (!rows.length) { console.log('No rows'); process.exit(0); }

const columns = Object.keys(rows[0]);
const colDefs = columns.map((c) => {
  if (c === 'id') return 'id INTEGER PRIMARY KEY';
  return `${c} TEXT`;
}).join(', ');

let sql = `CREATE TABLE IF NOT EXISTS users (${colDefs});\n`;
for (const row of rows) {
  const vals = columns.map((c) => sqlEscape(row[c])).join(', ');
  sql += `INSERT INTO users (${columns.join(', ')}) VALUES (${vals});\n`;
}
fs.writeFileSync('users-import.sql', sql);
console.log(`Wrote ${rows.length} inserts to users-import.sql`);
