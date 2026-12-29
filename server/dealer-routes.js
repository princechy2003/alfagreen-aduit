const jwt = require('jsonwebtoken');
const { authenticate, hashPassword, verifyPassword, JWT_SECRET } = require('./auth');
const { requireRole } = require('./access');
const { pool,query } = require('./db');
const { change, report, today, check } = require('./dealers');
const { HQ } = require('./dispatch');

function route(fn) {
  return async (req,res)=>{
    res.set('Cache-Control','no-store');
    try { res.json(await fn(req)); }
    catch(e) {
      if(e.code==='ER_DUP_ENTRY') return res.status(409).json({error:'Email, vehicle, invoice or receipt already registered'});
      if(!e.httpStatus) console.error('Dealer workflow',e.code);
      res.status(e.httpStatus || 500).json({error:e.httpStatus?e.message:'Dealer service unavailable. Check database setup.'});
    }
  };
}

async function handle(actor,b) {
  if(b.action!=='list') return change(pool,actor,b,hashPassword);
  const owner=!!actor.ownerId;
  const projection='SELECT id,company,location,email,active,(SELECT ceiling FROM dealer_limits WHERE BINARY dealer_id=BINARY dealers.id) AS ceiling FROM dealers';
  const dealers=owner?await query(projection+' ORDER BY company'):await query(projection+' WHERE id=? AND active=1 AND session_version=?',[actor.dealerId,actor.version]);
  check(owner || dealers.length,'Sign in again',401);
  const dealer=owner?b.dealer:actor.dealerId;
  check(!dealer || dealers.some(d=>d.id===dealer),'Unknown dealer');
  const available=owner?await query("SELECT id,model,chassis_number FROM vehicles WHERE branch_id=? AND status='available' ORDER BY chassis_number",[HQ]):[];
  const params=dealer?[dealer]:[];
  const where=dealer?' WHERE u.dealer_id=?':'';
  const start=b.start || today().slice(0,4)+'-01-01';
  const end=b.end || today().slice(0,4)+'-12-31';
  for(const date of [start,end]) check(typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date),'Invalid reporting date');
  check(start<=end,'Check reporting period');
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [units]=await db.execute(`SELECT u.id,u.dealer_id,u.terms,u.price,u.retail_invoice,u.retail_price,
      CAST(u.dispatched AS CHAR) dispatched, CAST(u.received AS CHAR) received, CAST(u.wholesale_on AS CHAR) wholesale_on,
      CAST(u.sold_on AS CHAR) sold_on,CAST(u.due_on AS CHAR) due_on,v.chassis_number,v.model,d.company,x.topic,x.detail
      FROM dealer_units u JOIN vehicles v ON v.id=u.vehicle_id JOIN dealers d ON d.id=u.dealer_id LEFT JOIN dealer_cases x ON BINARY x.unit_id=BINARY u.id AND x.state='pending'`+where+' ORDER BY u.dispatched DESC,u.id',params);
    const [payments]=await db.execute(`SELECT p.unit_id,p.amount,p.receipt,CAST(p.paid_on AS CHAR) paid_on
      FROM dealer_payments p JOIN dealer_units u ON u.id=p.unit_id`+where+' ORDER BY p.paid_on DESC',params);
    await db.commit();
    const summary = [];
    if (owner && !dealer) {
      const groups = new Map(dealers.map(d=>[d.id,{company:d.company,units:[],payments:[]}]));
      const destinations = new Map();
      for (const u of units) {
        const group = groups.get(u.dealer_id);
        if (!group) continue;
        group.units.push(u);
        destinations.set(u.id,group);
      }
      for (const p of payments) destinations.get(p.unit_id)?.payments.push(p);
      for (const group of groups.values()) {
        summary.push({company:group.company,...report(group.units,group.payments,start,end).totals});
      }
    }
    return {today:today(),dealers,available,start,end,summary,...report(units,payments,start,end)};
  } catch(e) { await db.rollback(); throw e; }
  finally { db.release(); }
}

module.exports=app=>{
  app.post('/api/dealer-login',route(async req=>{
    const {email,password}=req.body;
    check(typeof email==='string' && typeof password==='string','Credentials required');
    const [d]=await query('SELECT id,password_hash,session_version FROM dealers WHERE email=? AND active=1',[email.trim()]);
    check(d && await verifyPassword(password,d.password_hash),'Invalid dealer credentials',401);
    return {token:jwt.sign({dealerId:d.id,version:d.session_version},JWT_SECRET,{audience:'dealer',expiresIn:'8h'})};
  }));
  app.post('/api/dealer-portal',route(async req=>{
    let actor;
    try { actor=jwt.verify((req.headers.authorization||'').replace(/^Bearer /,''),JWT_SECRET,{audience:'dealer'}); }
    catch { check(false,'Sign in again',401); }
    check(actor.dealerId && !actor.sub,'Invalid dealer session',401);
    return handle({dealerId:actor.dealerId,version:actor.version},req.body);
  }));
  app.post('/api/dealer-admin',authenticate,requireRole('Owner'),route(req=>handle({ownerId:req.userId},req.body)));
};
