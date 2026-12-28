const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { query } = require('./db');
const { loadUserAccess } = require('./access');

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'alfagreen-dev-only-secret');
if (!JWT_SECRET) throw new Error('JWT_SECRET must be set in production');
const JWT_EXPIRES = '7d';

async function hashPassword(plain) { return bcrypt.hash(plain, 12); }
async function verifyPassword(plain, hash) { return bcrypt.compare(plain, hash); }

function signToken(userId) { return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES }); }
function verifyToken(token) { try { return jwt.verify(token, JWT_SECRET); } catch (e) { return null; } }

async function authenticate(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  const payload = verifyToken(token);
  if (!payload || !payload.sub || payload.aud) return res.status(401).json({ error: 'Invalid token' });
  req.userId = payload.sub;
  // load user
  const rows = await query('SELECT * FROM users WHERE id = ?', [req.userId]);
  if (!rows.length || !rows[0].is_active) return res.status(401).json({ error: 'User not found or suspended' });
  req.user = rows[0];
  req.access = await loadUserAccess(req.user);
  next();
}

module.exports = { hashPassword, verifyPassword, signToken, verifyToken, authenticate, JWT_SECRET };