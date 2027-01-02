const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { authenticate } = require('./auth');
const { handleQuery, handleRpc } = require('./crud');
const { query, run } = require('./db');
const { ensureSchema } = require('./init-schema');
const {
  requireActiveAccess, requirePermission, requireRole, hasPermission,
  permissionDenied, branchDenied, loadUserAccess, toPublicProfile,
} = require('./access');
const { signToken, signV2Token, revokeV2Session, verifyPassword, hashPassword } = require('./auth');
const loginLimiter=require('./login-guard').createLimiter();
const {MIGRATED_PREFIX}=require('./staff-provision');
const bcrypt = require('bcryptjs');
const webpush = require('web-push');

const app = express();
const PORT = process.env.PORT || 4000;

// ---- Web Push (VAPID) config ----
try {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'mailto:admin@alfagreen.com',
      process.env.VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY
    );
  }
} catch (e) { console.error('VAPID config error:', e && e.message); }

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files
const uploadsDir = process.env.VERCEL ? path.join('/tmp', 'uploads') : path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir));

// Static frontend (the adapted SPA)
const publicDir = path.join(__dirname, '..', 'public');
if (fs.existsSync(publicDir)) app.use(express.static(publicDir, { index: false }));

// Multer for file uploads
const upload = multer({ storage: multer.memoryStorage() });

// ---- Config ----
// Passenger may require the Express export without invoking the CLI entry point.
let failureStage = 'schema';
const migration = ensureSchema().then(() => true).catch(e => {
  console.error('Schema check failed:', e.code || e.message);
  if (/^ER_[A-Z_]+$/.test(e.code || '')) failureStage = e.code;
  else if (/Unexpected vehicle status/.test(e.message)) failureStage = 'vehicle-status';
  else if (/Resolve legacy/.test(e.message)) failureStage = 'legacy-transfers';
  else if (/Warehouse ID/.test(e.message)) failureStage = 'warehouse-id';
  return false;
});
app.get('/api/health', async (req,res) => {
  res.set('Cache-Control','no-store');
  try {
    if (!await migration) return res.status(503).json({ok:false,stage:failureStage});
    await query('SELECT f.entry_id FROM finance_receipts f JOIN finance_requests r ON r.id=f.request_id JOIN finance_days d ON d.branch_id=r.branch_id LIMIT 0');
    await query('SELECT v.id FROM vehicles v JOIN import_units i ON i.vehicle_id=v.id JOIN dealer_units d ON d.vehicle_id=v.id LIMIT 0');
    await query('SELECT user_id,employee_id,code_hash,expires_at FROM staff_activation LIMIT 0');
    await query('SELECT profile_id,role_id FROM erp_profile_roles LIMIT 0');
    await query('SELECT job_id FROM service_job_details LIMIT 0');
    await query('SELECT job_id,purchase_amount FROM service_outside_parts LIMIT 0');
    res.json({ok:true,release:'operations-3',staffOnboarding:4,employeeRoles:1,serviceCenter:1});
  } catch { res.status(503).json({ok:false,stage:'database'}); }
});

app.get('/api/config', (req, res) => {
  res.json({
    supabaseUrl: null,
    supabaseAnonKey: null,
    appConfig: {
      companyName: process.env.COMPANY_NAME || 'Alfa Green',
      appName: 'EV Showroom ERP',
      lowStockThreshold: 3,
      currency: 'NPR',
      currencySymbol: 'Rs. ',
    },
  });
});

app.use('/api', async (req,res,next) => {
  if (!await migration) return res.status(503).json({error:'Database upgrade pending. Contact the administrator.'});
  next();
});

// ---- Auth ----
app.post('/api/auth/login', async (req, res) => {
  res.set('Cache-Control','no-store');
  try {
    const { email, password } = req.body || {};
    if(typeof email!=='string'||email.length>255||typeof password!=='string'||!password.length||Buffer.byteLength(password)>256)return res.status(400).json({error:'Invalid email or password'});
    if(!loginLimiter.attempt(req.ip||'unknown',email.trim()))return res.status(429).json({error:'Too many login attempts. Try again in 15 minutes.'});
    const rows = await query('SELECT * FROM users WHERE email = ?', [email.trim()]);
    if (!rows.length) return res.status(401).json({ error: 'Invalid email or password' });
    const u = rows[0];
    if (!u.is_active) {
      return res.status(401).json({ error:'Invalid email or password, or account unavailable. Contact your account manager.' });
    }
    const ok = await verifyPassword(password, u.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid email or password' });
    await run('UPDATE users SET last_login = NOW() WHERE id = ?', [u.id]);
    const access = await loadUserAccess(u);
    if (access.suspended || access.profile?.status!=='active') return res.status(403).json({ error: 'Account inactive or missing role/branch configuration. Contact the owner.' });
    if(u.password_hash.startsWith(MIGRATED_PREFIX)){
      const result=await run('UPDATE users SET password_hash=? WHERE id=? AND password_hash=? AND is_active=1',[await hashPassword(password),u.id,u.password_hash]);
      if(result.affectedRows!==1)return res.status(401).json({error:'Credentials changed. Sign in again.'});
    }
    const token = await signV2Token(u.id);
    loginLimiter.success(email.trim());
    const profile = toPublicProfile(access);
    const user = { id: u.id, email: u.email, full_name: u.full_name };
    const landing = access.roleId === 'staff_self' ? '/my-profile' : '/';
    res.json({
      token,
      user,
      profile,
      landing,
      // Keep the original response shape for the current frontend.
      data: { session: { access_token: token, user: { id: u.id, email: u.email } }, user },
      error: null,
    });
  } catch (err) {
    console.error('LOGIN ERR:', err.code);
    res.status(500).json({ error:'Sign-in service unavailable' });
  }
});

app.post('/api/auth/logout', authenticate, async (req, res) => {
  res.set('Cache-Control','no-store');
  try {if(req.v2Session)await revokeV2Session(req.v2Session,req.userId);res.json({ok:true});}
  catch{res.status(503).json({error:'Sign-out service unavailable'});}
});

app.get('/api/auth/user', authenticate, async (req, res) => {
  res.json({ data: { user: { id: req.user.id, email: req.user.email } }, error: null });
});

app.get('/api/auth/me', authenticate, requireActiveAccess, async (req, res) => {
  res.set('Cache-Control','no-store');
  res.json({
    user: { id: req.user.id, email: req.user.email, full_name: req.user.full_name },
    profile: toPublicProfile(req.access),
  });
});

app.post('/api/auth/reset-password', async (req, res) => {
  res.status(409).json({error:'Contact your authorised account manager for an identity-verified password reset.'});
});

// ---- Generic query (replaces supabase .from()) ----
app.post('/api/query', authenticate, async (req, res) => {
  // attach userId for rpc/auth_has_permission
  req.userId = req.userId;
  await handleQuery(req, res);
});

// ---- RPC ----
app.post('/api/rpc', authenticate, async (req, res) => {
  await handleRpc(req, res);
});

// ---- Storage upload ----
const BUCKET_PERMISSIONS = {
  'employee-photos': 'employees',
  'customer-documents': 'customers',
  'receipts': 'expenses',
};

app.post('/api/storage/upload', authenticate, requireActiveAccess, upload.single('file'), async (req, res) => {
  try {
    const bucket = String(req.body.bucket || '');
    const perm = BUCKET_PERMISSIONS[bucket];
    if (!perm) return res.status(403).json({ error: 'Forbidden: uploads are not allowed for this bucket' });
    if (!hasPermission(req, perm)) return permissionDenied(res, perm);
    if (!req.file) return res.status(400).json({ error: 'file required' });

    const requested = (req.body.path || req.file.originalname).replace(/\\/g, '_');

    if (req.access.branchId) {
      let targetId = null;
      let targetTable = null;
      if (bucket === 'employee-photos') { targetId = requested.split('-')[0]; targetTable = 'employees'; }
      if (bucket === 'receipts') { targetId = requested.split('-')[0]; targetTable = 'expenses'; }
      if (bucket === 'customer-documents') { targetId = requested.split('/')[0]; targetTable = 'customers'; }
      const owned = await query(`SELECT 1 FROM \`${targetTable}\` WHERE id = ? AND branch_id = ? LIMIT 1`, [targetId, req.access.branchId]);
      if (!owned.length) return branchDenied(res);
    }

    const safe = requested.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fullPath = path.join(uploadsDir, safe);
    fs.writeFileSync(fullPath, req.file.buffer);
    res.json({ data: { path: safe, publicUrl: `/uploads/${safe}` }, error: null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/storage/public-url', authenticate, requireActiveAccess, (req, res) => {
  const { path: p } = req.query;
  res.json({ data: { publicUrl: `/uploads/${p}` }, error: null });
});

const { move, HQ } = require('./dispatch');
require('./dealer-routes')(app);
require('./finance').mount(app,authenticate,requireActiveAccess,require('./db').pool);
require('./workforce').mount(app,authenticate,requireActiveAccess,query);
require('./employee-access').mount(app,authenticate,requireActiveAccess,require('./db').pool);
require('./employee-roles').mount(app,authenticate,requireActiveAccess,require('./db').pool);
require('./v2-people').mount(app,authenticate,requireActiveAccess,require('./db').pool);
require('./service-center').mount(app,authenticate,requireActiveAccess,require('./db').pool);
require('./v2-operations').mount(app,authenticate,requireActiveAccess,require('./db').pool);
require('./staff-private').mount(app,authenticate,requireActiveAccess,require('./db').pool);
require('./staff-provision').mount(app,authenticate,requireActiveAccess,require('./db').pool,hashPassword,verifyPassword);
const imports = require('./imports');
app.post('/api/imports', authenticate, requireRole('Owner'), async (req, res) => {
  try {
    const body = req.body || {};
    if (body.action === 'preview') return res.json(imports.calculate(body));
    if (body.action === 'post') return res.json(await imports.post(require('./db').pool,req.userId,body));
    if (body.action !== 'list') return res.status(400).json({error:'Unknown import action'});
    const shipments = await query(`SELECT s.*, u.chassis, u.invoice_value, u.landed AS unit_cost, v.model, v.status, v.branch_name
      FROM (SELECT * FROM import_shipments ORDER BY created_at DESC,id DESC LIMIT 20) s
      JOIN import_units u ON u.shipment_id=s.id JOIN vehicles v ON v.id=u.vehicle_id
      ORDER BY s.created_at DESC,s.id DESC,u.chassis`);
    res.json({shipments});
  } catch(e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({error:'Duplicate batch, supplier invoice or chassis. Check shipment history.'});
    if (!e.httpStatus) console.error('Import error',e.code);
    res.status(e.httpStatus || 500).json({error:e.httpStatus ? e.message : 'Imports unavailable. Check database setup.'});
  }
});
app.post('/api/stock-move', authenticate, requirePermission('stock'), async (req, res) => {
  try {
    res.json(await move(require('./db').pool, req));
  } catch (e) {
    if (!e.httpStatus) console.error('Stock movement failed', e);
    res.status(e.httpStatus || 500).json({ error: e.httpStatus ? e.message : 'Stock movement failed' });
  }
});

// ---- Create sale (atomic) ----
app.post('/api/create-sale', authenticate, requirePermission('sales'), async (req, res) => {
  const conn = await require('./db').pool.getConnection();
  try {
    const { vehicle_id, customer_id, sale_price, payment_mode, payment_method, notes, salesperson, sale_date, branch_id, inquiry_id } = req.body || {};
    const mode = payment_mode || payment_method || 'cash';
    const amount=String(sale_price??''),date=sale_date||new Date(Date.now()+345*60000).toISOString().slice(0,10);
    if(!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(amount)||Number(amount)<=0||!['cash','bank_transfer','emi','cheque','other'].includes(mode)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return res.status(400).json({error:'Enter valid price, payment method and date'});
    await conn.beginTransaction();
    // validate vehicle
    const [vRows] = await conn.execute('SELECT * FROM vehicles WHERE id = ? FOR UPDATE', [vehicle_id]);
    if (!vRows.length) { await conn.rollback(); return res.status(404).json({ error: 'Vehicle not found' }); }
    const v = vRows[0];
    if (req.access.branchId && v.branch_id !== req.access.branchId) {
      await conn.rollback();
      return branchDenied(res);
    }
    if (branch_id && req.access.branchId && branch_id !== req.access.branchId) {
      await conn.rollback();
      return branchDenied(res);
    }
    if (!v.branch_id || v.branch_id === HQ || (branch_id && branch_id !== v.branch_id)) {
      await conn.rollback();
      return branchDenied(res, 'Sell only from the vehicle showroom');
    }
    if (v.status !== 'available') { await conn.rollback(); return res.status(409).json({ error: `Vehicle not available (${v.status})` }); }
    const [cRows] = await conn.execute('SELECT * FROM customers WHERE id = ?', [customer_id]);
    if (!cRows.length) { await conn.rollback(); return res.status(404).json({ error: 'Customer not found' }); }
    if (cRows[0].branch_id !== v.branch_id) {
      await conn.rollback();
      return branchDenied(res);
    }
    if (inquiry_id) {
      const [iRows] = await conn.execute('SELECT id, branch_id FROM inquiries WHERE id = ?', [inquiry_id]);
      if (!iRows.length) { await conn.rollback(); return res.status(404).json({ error: 'Inquiry not found' }); }
      if (req.access.branchId && iRows[0].branch_id !== req.access.branchId) {
        await conn.rollback();
        return branchDenied(res);
      }
    }
    // invoice number
    const [invRows] = await conn.execute('SELECT COUNT(*) AS n FROM sales');
    const invNum = `AG-${String((invRows[0].n || 0) + 1).padStart(4, '0')}`;
    const id = 'sale_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    const sd = date;
    const bid = req.access.branchId || branch_id || v.branch_id;
    await conn.execute('INSERT INTO sales (id, vehicle_id, customer_id, inquiry_id, sale_price, payment_method, notes, salesperson, branch_id, created_by, sale_date) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      [id, vehicle_id, customer_id, inquiry_id || null, sale_price, mode, notes || null, salesperson || null, bid, req.userId, sd]);
    // Vehicle status, payments header, RC record and notification are created by DB triggers.
    const [sRows] = await conn.execute('SELECT invoice_number FROM sales WHERE id = ?', [id]);
    const invoiceNumber = sRows[0]?.invoice_number || invNum;
    await conn.commit();
    res.json({ success: true, id, invoice_number: invoiceNumber, sale_price, sale_date: sd });
  } catch (err) {
    try { await conn.rollback(); } catch {}
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

// ---- Create staff account ----
app.post('/api/create-staff-account', authenticate, requireRole('Owner','Admin'), requirePermission('employees'), async (req, res) => {
  try {
    const { email, password, full_name, role, role_id, employee_id, branch_id } = req.body || {};
    if(typeof password!=='string'||password.length<12||Buffer.byteLength(password)>72)return res.status(400).json({error:'Use at least 12 characters and at most 72 bytes'});
    const id = 'user_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    const profileId = 'profile_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    const hash = await bcrypt.hash(password, 12);
    let roleId = role_id || null;
    let roleName = null;
    if (!roleId) {
      const roleRows = await query('SELECT id, name FROM roles WHERE name = ?', [role || 'Staff']);
      if (!roleRows.length) return res.status(400).json({ error: 'Role not found' });
      roleId = roleRows[0].id;
      roleName = roleRows[0].name;
    } else {
      const roleRows = await query('SELECT name FROM roles WHERE id = ?', [roleId]);
      if (!roleRows.length) return res.status(400).json({ error: 'Role not found' });
      roleName = roleRows[0].name;
    }
    if (['Owner', 'Admin'].includes(roleName) && !req.access.isOwner) {
      return res.status(403).json({ error: 'Forbidden: only the Owner can create an Owner or Admin account' });
    }
    if (req.access.branchId) {
      if (branch_id && branch_id !== req.access.branchId) return branchDenied(res);
    } else if (branch_id) {
      const branchRows = await query('SELECT 1 FROM branches WHERE id = ? LIMIT 1', [branch_id]);
      if (!branchRows.length) return res.status(400).json({ error: 'Branch not found' });
    }
    if (employee_id) {
      const empRows = await query('SELECT branch_id FROM employees WHERE id = ? LIMIT 1', [employee_id]);
      if (!empRows.length) return res.status(400).json({ error: 'Employee not found' });
      if (req.access.branchId && empRows[0].branch_id !== req.access.branchId) return branchDenied(res);
    }
    const profileBranch = req.access.branchId || branch_id || null;
    await run('INSERT INTO users (id, email, password_hash, full_name) VALUES (?,?,?,?)', [id, email, hash, full_name]);
    await run('INSERT INTO user_profiles (id, auth_user_id, email, full_name, status, role_id, employee_id, branch_id) VALUES (?,?,?,?,?,?,?,?)', [profileId, id, email, full_name, 'active', roleId, employee_id || null, profileBranch]);
    res.json({ success: true, id, email });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Reset staff password ----
app.post('/api/reset-staff-password', authenticate, requireRole('Owner','Admin'), requirePermission('employees'), async (req, res) => {
  try {
    const { user_id, auth_user_id, new_password } = req.body || {};
    if(typeof new_password!=='string'||new_password.length<12||Buffer.byteLength(new_password)>72)
      return res.status(400).json({error:'Use at least 12 characters and at most 72 bytes'});
    const targetId = auth_user_id || user_id;
    const targetRows = await query(
      `SELECT up.*, r.name AS role_name
         FROM user_profiles up
         LEFT JOIN roles r ON r.id = up.role_id
        WHERE up.auth_user_id = ? LIMIT 1`,
      [targetId]
    );
    if (!targetRows.length) return res.status(404).json({ error: 'Staff account not found' });
    const target = targetRows[0];
    if (['Owner', 'Admin'].includes(target.role_name) && !req.access.isOwner) {
      return res.status(403).json({ error: 'Forbidden: only the Owner can reset this account password' });
    }
    if (req.access.branchId && target.branch_id !== req.access.branchId) {
      return branchDenied(res);
    }
    const hash = await bcrypt.hash(new_password, 12);
    const tx=await require('./db').pool.getConnection();
    try{await tx.beginTransaction();await tx.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash,targetId]);await tx.execute('DELETE FROM erp_v2_sessions WHERE user_id=?',[targetId]);await tx.commit();}
    catch(e){await tx.rollback();throw e;}finally{tx.release();}
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Create backup ----
app.post('/api/create-backup', authenticate, requireRole('Owner', 'Admin'), requirePermission('settings'), async (req, res) => {
  try {
    if (req.access.branchId) {
      return branchDenied(res, 'full backup is only available to users with access to all branches');
    }
    const tables = ['branches','roles','permissions','role_permissions','suppliers','employees','user_profiles','customers','vehicles','purchases','purchase_items','sales','payments','payment_history','expenses','expense_categories','service_jobs','service_job_parts','service_job_details','service_outside_parts','spare_parts','spare_part_transactions','rc_records','inquiries','customer_documents','inventory_transfers','settings','activity_logs','staff_salary_terms','staff_salary_periods','staff_salary_payments'];
    if (req.access.isOwner) tables.push('import_shipments','import_units','dealer_units','dealer_payments');
    const backup = {};
    if (req.access.isOwner) backup.dealers = await query('SELECT id,company,location,email,active FROM dealers');
    for (const t of tables) {
      backup[t] = await query(`SELECT * FROM ${t}`);
    }
    res.json({ data: backup, error: null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Log activity (edge) ----
app.post('/api/log-activity', authenticate, requireActiveAccess, async (req, res) => {
  try {
    const { action, entity_type, entity_id, description } = req.body || {};
    const id = 'log_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    const ip = req.headers['x-forwarded-for'] || req.ip;
    await run('INSERT INTO activity_logs (id, user_id, user_email, action, entity_type, entity_id, description, ip_address) VALUES (?,?,?,?,?,?,?,?)',
      [id, req.userId, req.user?.email || null, action || 'unknown', entity_type || 'unknown', entity_id ?? null, description ?? null, ip ?? null]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Push notifications (Web Push) ----
app.get('/api/push/vapid-public-key', (req, res) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || null });
});

app.post('/api/push/subscribe', authenticate, requireActiveAccess, async (req, res) => {
  try {
    const { endpoint, keys, userAgent } = req.body || {};
    const p256dh = keys?.p256dh || req.body?.p256dh;
    const auth = keys?.auth || req.body?.auth;
    if (!endpoint || !p256dh || !auth) {
      return res.status(400).json({ error: 'endpoint and keys (p256dh, auth) are required' });
    }
    const id = 'push_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    // Upsert by endpoint
    const existing = await query('SELECT id FROM push_subscriptions WHERE endpoint = ? LIMIT 1', [endpoint]);
    if (existing.length) {
      await run('UPDATE push_subscriptions SET user_id = ?, p256dh = ?, auth = ?, user_agent = ?, updated_at = NOW() WHERE endpoint = ?',
        [req.userId, p256dh, auth, userAgent || null, endpoint]);
    } else {
      await run('INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent) VALUES (?,?,?,?,?,?)',
        [id, req.userId, endpoint, p256dh, auth, userAgent || null]);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('push subscribe err', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/push/unsubscribe', authenticate, requireActiveAccess, async (req, res) => {
  try {
    const { endpoint } = req.body || {};
    if (!endpoint) return res.status(400).json({ error: 'endpoint required' });
    await run('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', [endpoint, req.userId]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function sendPushToSubscriptions(subs, payload) {
  let sent = 0, failed = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload)
      );
      sent++;
    } catch (err) {
      failed++;
      if (err && (err.statusCode === 404 || err.statusCode === 410)) {
        try { await run('DELETE FROM push_subscriptions WHERE id = ?', [s.id]); } catch {}
      }
    }
  }
  return { sent, failed };
}

app.post('/api/push/send', authenticate, requirePermission('settings'), async (req, res) => {
  try {
    const { title, message, url, type } = req.body || {};
    const subs = await query('SELECT * FROM push_subscriptions');
    const result = await sendPushToSubscriptions(subs, {
      title: title || 'Alfa Green',
      body: message || '',
      url: url || '/',
      type: type || 'general',
    });
    res.json({ ok: true, ...result, total: subs.length });
  } catch (err) {
    console.error('push send err', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/push/send-alerts', authenticate, requirePermission('settings'), async (req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const allSubs = await query('SELECT * FROM push_subscriptions');
    const results = [];

    // Follow-ups due (today or overdue)
    const followups = await query(
      "SELECT i.id, c.full_name FROM inquiries i LEFT JOIN customers c ON c.id = i.customer_id WHERE i.status = 'open' AND i.follow_up_done = 0 AND i.follow_up_date IS NOT NULL AND i.follow_up_date <= ?",
      [today]
    );
    if (followups.length) {
      const r = await sendPushToSubscriptions(allSubs, {
        title: 'Follow-ups due',
        body: `${followups.length} follow-up(s) due today or overdue`,
        url: '/', type: 'follow_up',
      });
      results.push({ type: 'follow_up', count: followups.length, ...r });
    }

    // Low stock — available units per model below threshold
    const thresholdRow = await query("SELECT value FROM settings WHERE `key` = 'low_stock_threshold' LIMIT 1");
    const threshold = Number((thresholdRow[0] && thresholdRow[0].value) || 3);
    const vehicles = await query("SELECT model FROM vehicles WHERE status = 'available'");
    const counts = {};
    vehicles.forEach((v) => { counts[v.model] = (counts[v.model] || 0) + 1; });
    const lowModels = Object.keys(counts).filter((m) => counts[m] <= threshold);
    if (lowModels.length) {
      const r = await sendPushToSubscriptions(allSubs, {
        title: 'Low stock',
        body: `${lowModels.length} model(s) at or below stock threshold`,
        url: '/', type: 'low_stock',
      });
      results.push({ type: 'low_stock', count: lowModels.length, ...r });
    }

    // Pending RC older than 14 days
    const pendingRc = await query(
      "SELECT rc.id FROM rc_records rc WHERE rc.rc_status = 'pending' AND rc.created_at < ?",
      [cutoff + ' 00:00:00']
    );
    if (pendingRc.length) {
      const r = await sendPushToSubscriptions(allSubs, {
        title: 'Pending RC',
        body: `${pendingRc.length} RC registration(s) pending too long`,
        url: '/', type: 'rc_pending',
      });
      results.push({ type: 'rc_pending', count: pendingRc.length, ...r });
    }

    res.json({ ok: true, results });
  } catch (err) {
    console.error('push send-alerts err', err);
    res.status(500).json({ error: err.message });
  }
});

// React ERP is the main site. Old /v2 links move to the root paths.
app.get(['/v2','/v2/*'], (req,res,next) => {
  // Built asset files stay under /v2/assets/ so the staged build is served from /.
  if(req.path.startsWith('/v2/assets/')) return next();
  const q=req.url.includes('?')?req.url.slice(req.url.indexOf('?')):'';
  const p=req.url.split('?')[0].replace(/^\/v2/,'')||'/';
  res.redirect(302,p+q);
});
app.get('/legacy', (req,res) => {
  const file=path.join(publicDir,'legacy.html');
  if(!fs.existsSync(file)) return res.status(404).send('Legacy backup not found');
  res.set('Cache-Control','no-store').sendFile(file);
});
// SPA fallback: the React ERP (V2) is the main site. V1 lives at /legacy.html.
app.get('*', (req, res) => {
  const staged = path.join(publicDir, 'v2', 'index.html');
  const idx = fs.existsSync(staged) ? staged : path.join(publicDir, 'index.html');
  if (fs.existsSync(idx)) res.sendFile(idx);
  else res.status(404).send('Not found');
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => console.log('Alfa Green listening'));
}

module.exports = app;

