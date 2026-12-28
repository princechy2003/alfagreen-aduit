const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.join(__dirname, '.env') });

function dbSettings(withDatabase) {
  const host = process.env.MARIADB_HOST || process.env.DB_HOST || 'localhost';
  const port = parseInt(process.env.MARIADB_PORT || process.env.DB_PORT || '3306', 10);
  const user = process.env.MARIADB_USER || process.env.DB_USER || 'root';
  const password = process.env.MARIADB_PASSWORD || process.env.DB_PASS || '';
  const database = process.env.MARIADB_DATABASE || process.env.DB_NAME || 'jagannat_alfagreen_erp';
  const cfg = { host, port, user, password, connectTimeout: 15000 };
  if (withDatabase) cfg.database = database;
  return cfg;
}

function splitSql(text) {
  const statements = [];
  let delimiter = ';';
  let buffer = '';
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    const dm = trimmed.match(/^DELIMITER\s+(\S+)$/i);
    if (dm) {
      if (buffer.trim()) statements.push(buffer.trim());
      buffer = '';
      delimiter = dm[1];
      continue;
    }
    if (trimmed.startsWith('--')) continue;
    buffer += line + '\n';
    const end = buffer.replace(/\s+$/, '');
    if (end.endsWith(delimiter)) {
      const stmt = end.slice(0, end.length - delimiter.length).trim();
      if (stmt) statements.push(stmt);
      buffer = '';
    }
  }
  if (buffer.trim()) statements.push(buffer.trim());
  return statements;
}

async function ensureSchema() {
  const database = dbSettings(true).database;
  if (process.env.NODE_ENV === 'production') {
    const production = await mysql.createConnection(dbSettings(true));
    try {
      await require('./upgrade').upgrade(production,splitSql);
      return { upgraded:true };
    } finally { await production.end(); }
  }
  let conn;
  try {
    conn = await mysql.createConnection(dbSettings(true));
  } catch (err) {
    if (err && err.code === 'ER_BAD_DB_ERROR') {
      const admin = await mysql.createConnection(dbSettings(false));
      await admin.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await admin.end();
      conn = await mysql.createConnection(dbSettings(true));
    } else {
      throw err;
    }
  }

  try {
    const [existing] = await conn.query("SHOW TABLES LIKE 'users'");
    if (existing.length) {
      await require('./upgrade').upgrade(conn,splitSql);
      return { upgraded:true };
    }

    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    const statements = splitSql(sql);
    let ran = 0;
    for (const stmt of statements) {
      if (/^(DROP\s+DATABASE|CREATE\s+DATABASE\b|USE\s+|SET\s+FOREIGN_KEY_CHECKS\b)/i.test(stmt)) continue;
      await conn.query(stmt);
      ran += 1;
    }
    await require('./upgrade').upgrade(conn,splitSql);
    return { imported: true, database, statements: ran };
  } finally {
    if (conn) await conn.end();
  }
}

module.exports = { ensureSchema, dbSettings, splitSql };
