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
const { signToken, verifyPassword } = require('./auth');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files
const uploadsDir = process.env.VERCEL ? path.join('/tmp', 'uploads') : path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir));

// Static frontend (the adapted SPA)
const publicDir = path.join(__dirname, '..', 'public');
if (fs.existsSync(publicDir)) app.use(express.static(publicDir));

// Multer for file uploads
const upload = multer({ storage: multer.memoryStorage() });

// ---- Config ----
app.get('/api/health', async (req, res) => {
  try {
    const rows = await query('SELECT DATABASE() AS db_name');
    const tables = await query("SHOW TABLES LIKE 'users'");
    res.json({ ok: true, db: 'connected', database: rows[0].db_name, hasUsers: tables.length > 0, dir: __dirname });
  } catch (err) {
    res.status(500).json({ ok: false, db: 'error', error: err.message, dir: __dirname });
  }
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

// ---- Auth ----
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const rows = await query('SELECT * FROM users WHERE email = ?', [email]);
    if (!rows.length) return res.status(401).json({ error: 'Invalid email or password' });
    const u = rows[0];
    if (!u.is_active) return res.status(401).json({ error: 'Account suspended' });
    const ok = await verifyPassword(password, u.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid email or password' });
    await run('UPDATE users SET last_login = NOW() WHERE id = ?', [u.id]);
    const token = signToken(u.id);
    const access = await loadUserAccess(u);
    const profile = toPublicProfile(access);
    const user = { id: u.id, email: u.email, full_name: u.full_name };
    res.json({
      token,
      user,
      profile,
      // Keep the original response shape for the current frontend.
      data: { session: { access_token: token, user: { id: u.id, email: u.email } }, user },
      error: null,
    });
  } catch (err) {
    console.error('LOGIN ERR:', err);
    res.status(500).json({ error: String(err && err.message ? err.message : err) });
  }
});

app.post('/api/auth/logout', authenticate, async (req, res) => {
  res.json({ ok: true });
});

app.get('/api/auth/user', authenticate, async (req, res) => {
  res.json({ data: { user: { id: req.user.id, email: req.user.email } }, error: null });
});

app.get('/api/auth/me', authenticate, requireActiveAccess, async (req, res) => {
  res.json({
    user: { id: req.user.id, email: req.user.email, full_name: req.user.full_name },
    profile: toPublicProfile(req.access),
  });
});

app.post('/api/auth/reset-password', async (req, res) => {
  // simplified: just return ok
  res.json({ ok: true });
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

// ---- Create sale (atomic) ----
app.post('/api/create-sale', authenticate, requirePermission('sales'), async (req, res) => {
  const conn = await require('./db').pool.getConnection();
  try {
    const { vehicle_id, customer_id, sale_price, payment_mode, payment_method, notes, salesperson, sale_date, branch_id, inquiry_id } = req.body || {};
    const mode = payment_mode || payment_method || 'cash';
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
    if (v.status !== 'available') { await conn.rollback(); return res.status(409).json({ error: `Vehicle not available (${v.status})` }); }
    const [cRows] = await conn.execute('SELECT * FROM customers WHERE id = ?', [customer_id]);
    if (!cRows.length) { await conn.rollback(); return res.status(404).json({ error: 'Customer not found' }); }
    if (req.access.branchId && cRows[0].branch_id !== req.access.branchId) {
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
    const sd = sale_date || new Date().toISOString().slice(0, 10);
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
app.post('/api/create-staff-account', authenticate, requirePermission('employees'), async (req, res) => {
  try {
    const { email, password, full_name, role, role_id, employee_id, branch_id } = req.body || {};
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
app.post('/api/reset-staff-password', authenticate, requirePermission('employees'), async (req, res) => {
  try {
    const { user_id, auth_user_id, new_password } = req.body || {};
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
    await run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, targetId]);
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
    const tables = ['branches','roles','permissions','role_permissions','suppliers','employees','user_profiles','customers','vehicles','purchases','purchase_items','sales','payments','payment_history','expenses','expense_categories','service_jobs','service_job_parts','spare_parts','rc_records','inquiries','customer_documents','inventory_transfers','settings','activity_logs'];
    const backup = {};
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

// SPA fallback
app.get('*', (req, res) => {
  const idx = path.join(publicDir, 'index.html');
  if (fs.existsSync(idx)) res.sendFile(idx);
  else res.status(404).send('Not found');
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Alfa Green server running on port ${PORT}`);
  });
  ensureSchema()
    .then((r) => console.log('Schema check:', JSON.stringify(r)))
    .catch((e) => console.error('Schema check failed:', e && e.message ? e.message : e));
}

module.exports = app;