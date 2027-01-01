const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { query } = require('./db');
const { loadUserAccess } = require('./access');

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'alfagreen-dev-only-secret');
if (!JWT_SECRET) throw new Error('JWT_SECRET must be set in production');
const JWT_EXPIRES = '7d';
const V2_SECONDS=8*60*60;
const {randomUUID,createHash}=require('node:crypto');
const {MIGRATED_PREFIX}=require('./staff-provision');

async function hashPassword(plain) { return bcrypt.hash(plain, 12); }
async function verifyPassword(plain, hash) {
  if(typeof hash==='string'&&hash.startsWith(MIGRATED_PREFIX)){
    if(typeof plain!=='string'||! /^(?:[a-z]{24}|[a-f0-9]{48})$/.test(plain))return false;
    return bcrypt.compare(createHash('sha256').update(plain).digest('hex'),hash.slice(MIGRATED_PREFIX.length));
  }
  return bcrypt.compare(plain, hash);
}

function signToken(userId) { return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES }); }
async function signV2Token(userId) {
  const id=randomUUID(), expires=Math.floor(Date.now()/1000)+V2_SECONDS;
  await query('DELETE FROM erp_v2_sessions WHERE expires_at<=?',[Math.floor(Date.now()/1000)]);
  await query('INSERT INTO erp_v2_sessions (id,user_id,expires_at) VALUES (?,?,?)',[id,userId,expires]);
  return jwt.sign({sub:userId,jti:id,v2:true},JWT_SECRET,{expiresIn:V2_SECONDS,algorithm:'HS256'});
}
async function revokeV2Session(id,userId){await query('DELETE FROM erp_v2_sessions WHERE id=? AND user_id=?',[id,userId]);}
function verifyToken(token) { try { return jwt.verify(token, JWT_SECRET,{algorithms:['HS256']}); } catch (e) { return null; } }

async function authenticate(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  const payload = verifyToken(token);
  if (!payload || !payload.sub || payload.aud) return res.status(401).json({ error: 'Invalid token' });
  req.userId = payload.sub;
  try {
    if(payload.v2===true){
      if(typeof payload.jti!=='string')return res.status(401).json({error:'Invalid session'});
      const session=await query('SELECT id FROM erp_v2_sessions WHERE id=? AND user_id=? AND expires_at>?',[payload.jti,payload.sub,Math.floor(Date.now()/1000)]);
      if(!session.length)return res.status(401).json({error:'Session expired. Sign in again.'});
      req.v2Session=payload.jti;
    }
  // load user
  const rows = await query('SELECT * FROM users WHERE id = ?', [req.userId]);
  if (!rows.length || !rows[0].is_active) return res.status(401).json({ error: 'User not found or suspended' });
  req.user = rows[0];
  req.access = await loadUserAccess(req.user);
  next();
  }catch(e){console.error('Authentication service',e.code);res.status(503).json({error:'Authentication service unavailable'});}
}

module.exports = { hashPassword, verifyPassword, signToken, signV2Token, revokeV2Session, verifyToken, authenticate, JWT_SECRET };