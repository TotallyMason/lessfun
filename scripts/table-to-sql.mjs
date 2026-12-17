// Usage: node scripts/table-to-sql.mjs <table>
import fs from 'node:fs';

const table = process.argv[2];
if (!table) { console.error('Usage: node scripts/table-to-sql.mjs <table>'); process.exit(1); }

function sqlEscape(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object') v = JSON.stringify(v);
  return "'" + String(v).replace(/'/g, "''") + "'";
}

const rows = JSON.parse(fs.readFileSync(`${table}.json`, 'utf8'));
if (!rows.length) { console.log('No rows'); process.exit(0); }

const columns = Object.keys(rows[0]);
const colDefs = columns.map((c) => {
  if (c === 'id') return 'id INTEGER PRIMARY KEY';
  return `${c} TEXT`;
}).join(', ');

let sql = `CREATE TABLE IF NOT EXISTS ${table} (${colDefs});\n`;
for (const row of rows) {
  const vals = columns.map((c) => sqlEscape(row[c])).join(', ');
  sql += `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${vals});\n`;
}
const file = `${table}-import.sql`;
fs.writeFileSync(file, sql);
console.log(`Wrote ${rows.length} inserts to ${file}`);
