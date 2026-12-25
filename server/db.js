const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const pool = mysql.createPool({
  host: process.env.MARIADB_HOST || process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.MARIADB_PORT || process.env.DB_PORT || '3306', 10),
  user: process.env.MARIADB_USER || process.env.DB_USER || 'root',
  password: process.env.MARIADB_PASSWORD || process.env.DB_PASS || '',
  database: process.env.MARIADB_DATABASE || process.env.DB_NAME || 'jagannat_alfagreen_erp',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  timezone: '+00:00',
});

async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

async function run(sql, params = []) {
  const [result] = await pool.execute(sql, params);
  return result;
}

module.exports = { pool, query, run };