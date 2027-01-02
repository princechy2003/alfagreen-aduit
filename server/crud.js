const { query, run } = require('./db');
const {
  hasPermission, permissionDenied, branchDenied, denyInactiveAccess,
} = require('./access');

// Allowlist of tables/views the generic API may touch.
const ALLOWED = new Set([
  'users', 'user_profiles', 'branches', 'vehicles', 'customers', 'inquiries', 'sales', 'rc_records',
  'employees', 'roles', 'permissions', 'role_permissions', 'suppliers', 'purchases', 'purchase_items',
  'expenses', 'expense_categories', 'payment_history', 'payments', 'activity_logs', 'settings',
  'chart_of_accounts', 'journal_entries', 'journal_entry_lines', 'accounting_closings',
  'inventory_transfers', 'spare_parts', 'spare_part_transactions', 'service_jobs', 'service_job_parts',
  'receipts', 'notifications', 'customer_documents', 'backup_history', 'doc_counters',
  'push_subscriptions',
  'v_ledger', 'v_cash_book', 'v_bank_book', 'v_vehicle_movement', 'v_daily_sales', 'v_monthly_sales',
  'v_stock_summary', 'v_inquiry_summary', 'v_top_models', 'v_salesperson_ranking', 'v_conversion_funnel',
]);

// Foreign-key columns by table. A value is an array because a table can have
// more than one FK to the same target (inventory_transfers -> branches).
const FK = {
  vehicles: { branches: ['branch_id'], customers: ['reserved_for_customer_id'] },
  inquiries: { customers: ['customer_id'], vehicles: ['interested_vehicle_id'], branches: ['branch_id'] },
  sales: { vehicles: ['vehicle_id'], customers: ['customer_id'], branches: ['branch_id'], inquiries: ['inquiry_id'] },
  rc_records: { sales: ['sale_id'], customers: ['customer_id'], vehicles: ['vehicle_id'] },
  payments: { sales: ['sale_id'], customers: ['customer_id'] },
  payment_history: { payments: ['payment_id'] },
  purchases: { suppliers: ['supplier_id'], branches: ['branch_id'] },
  purchase_items: { purchases: ['purchase_id'] },
  expenses: { branches: ['branch_id'], expense_categories: ['category_id'] },
  journal_entries: { branches: ['branch_id'] },
  journal_entry_lines: { journal_entries: ['entry_id'], chart_of_accounts: ['account_id'] },
  accounting_closings: { branches: ['branch_id'] },
  inventory_transfers: { vehicles: ['vehicle_id'], branches: ['from_branch_id', 'to_branch_id'] },
  spare_parts: { suppliers: ['supplier_id'], branches: ['branch_id'] },
  spare_part_transactions: { spare_parts: ['spare_part_id'] },
  service_jobs: { vehicles: ['vehicle_id'], customers: ['customer_id'], branches: ['branch_id'] },
  service_job_parts: { service_jobs: ['job_id'], spare_parts: ['spare_part_id'] },
  receipts: { payments: ['payment_id'] },
  customer_documents: { customers: ['customer_id'] },
  user_profiles: { roles: ['role_id'], branches: ['branch_id'], employees: ['employee_id'] },
  role_permissions: { roles: ['role_id'], permissions: ['permission_id'] },
};

const OWNER_ONLY = '__owner__';

// Tables whose rows belong directly to a branch.
const DIRECT_BRANCH_TABLES = new Set([
  'vehicles', 'customers', 'inquiries', 'sales', 'purchases', 'expenses',
  'service_jobs', 'spare_parts', 'employees', 'journal_entries', 'accounting_closings',
  'v_ledger', 'v_cash_book', 'v_bank_book',
]);

// Child tables that inherit their branch from a parent row.
const CHILD_PARENT = {
  customer_documents: ['customer_id', 'customers'],
  payments: ['sale_id', 'sales'],
  payment_history: ['payment_id', 'payments'],
  rc_records: ['sale_id', 'sales'],
  receipts: ['payment_id', 'payments'],
  purchase_items: ['purchase_id', 'purchases'],
  service_job_parts: ['job_id', 'service_jobs'],
  spare_part_transactions: ['spare_part_id', 'spare_parts'],
  journal_entry_lines: ['entry_id', 'journal_entries'],
};

// Report views that aggregate across all branches.
const GLOBAL_ONLY_BRANCH = new Set([
  'v_daily_sales', 'v_monthly_sales', 'v_stock_summary', 'v_inquiry_summary',
  'v_top_models', 'v_salesperson_ranking', 'v_conversion_funnel',
]);

// Foreign references that must point to a record in the user's branch.
const BRANCH_REFS = {
  vehicles: [['customers', 'reserved_for_customer_id']],
  inquiries: [['customers', 'customer_id'], ['vehicles', 'interested_vehicle_id']],
  sales: [['vehicles', 'vehicle_id'], ['customers', 'customer_id'], ['inquiries', 'inquiry_id']],
  rc_records: [['sales', 'sale_id'], ['customers', 'customer_id'], ['vehicles', 'vehicle_id']],
  payments: [['sales', 'sale_id'], ['customers', 'customer_id']],
  payment_history: [['payments', 'payment_id']],
  receipts: [['payments', 'payment_id']],
  purchase_items: [['purchases', 'purchase_id']],
  journal_entry_lines: [['journal_entries', 'entry_id']],
  inventory_transfers: [['vehicles', 'vehicle_id']],
  service_jobs: [['vehicles', 'vehicle_id'], ['customers', 'customer_id']],
  service_job_parts: [['service_jobs', 'job_id'], ['spare_parts', 'spare_part_id']],
  spare_part_transactions: [['spare_parts', 'spare_part_id']],
  customer_documents: [['customers', 'customer_id']],
  user_profiles: [['employees', 'employee_id']],
};

// table -> required permission(s), plus special handling.
const TABLE_RULES = {
  user_profiles: {},
  notifications: {},
  push_subscriptions: { readPerm: 'settings', writePerm: 'settings' },
  branches: { readPerm: null, writePerm: 'branches' },
  roles: { readPerm: null, writePerm: OWNER_ONLY, ownerMessage: 'only the Owner can manage roles' },
  permissions: { readPerm: null, writePerm: OWNER_ONLY, ownerMessage: 'only the Owner can manage permissions' },
  role_permissions: { readPerm: null, writePerm: OWNER_ONLY, ownerMessage: 'only the Owner can manage role permissions' },
  vehicles: { perm: 'stock' },
  inventory_transfers: { perm: 'stock' },
  v_vehicle_movement: { perm: 'stock' },
  customers: { perm: 'customers' },
  inquiries: { perm: 'customers' },
  customer_documents: { perm: 'customers' },
  sales: { perm: 'sales' },
  payments: { perm: 'sales' },
  payment_history: { perm: 'sales' },
  receipts: { perm: 'sales' },
  rc_records: { perm: 'rc' },
  suppliers: { perm: 'purchasing' },
  purchases: { perm: 'purchasing' },
  purchase_items: { perm: 'purchasing' },
  service_jobs: { perm: 'service' },
  service_job_parts: { perm: 'service' },
  spare_parts: { perm: 'service' },
  spare_part_transactions: { perm: 'service' },
  employees: { perm: 'employees' },
  expenses: { perm: 'expenses' },
  expense_categories: { perm: 'expenses' },
  chart_of_accounts: { perm: 'accounting' },
  journal_entries: { perm: 'accounting' },
  journal_entry_lines: { perm: 'accounting' },
  accounting_closings: { perm: 'accounting' },
  settings: { perm: 'settings' },
  activity_logs: { perm: 'settings' },
  backup_history: { perm: 'settings' },
  doc_counters: { perm: 'settings' },
  v_ledger: { perm: 'accounting' },
  v_cash_book: { perm: 'accounting' },
  v_bank_book: { perm: 'accounting' },
  v_daily_sales: { perm: 'reports' },
  v_monthly_sales: { perm: 'reports' },
  v_stock_summary: { perm: 'reports' },
  v_inquiry_summary: { perm: 'reports' },
  v_top_models: { perm: 'reports' },
  v_salesperson_ranking: { perm: 'reports' },
  v_conversion_funnel: { perm: 'reports' },
};

const MAX_NESTED_DEPTH = 3;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function branchError(detail) {
  return new HttpError(403, `Forbidden: ${detail || 'you do not have access to this branch'}`);
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj || {}, key);
}

function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

// Only plain column names are accepted. Never return raw client SQL text.
function qcol(c) {
  const name = String(c ?? '').trim();
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new HttpError(400, `Invalid column name: ${name}`);
  }
  return '`' + name + '`';
}

function splitTopLevel(s) {
  const parts = [];
  let depth = 0;
  let buf = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') { depth++; buf += c; }
    else if (c === ')') { depth--; buf += c; }
    else if (c === ',' && depth === 0) { parts.push(buf.trim()); buf = ''; }
    else buf += c;
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

function parseNested(tok) {
  const text = String(tok || '').trim();
  let m = text.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*!\s*([^()\s]+)\s*\(([\s\S]*)\)$/);
  if (m) return { alias: m[1], table: m[2], fk: m[3].trim(), columns: m[4] };
  m = text.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)$/);
  if (m) return { alias: m[1], table: m[2], fk: null, columns: m[3] };
  m = text.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*!\s*([^()\s]+)\s*\(([\s\S]*)\)$/);
  if (m) return { alias: m[1], table: m[1], fk: m[2].trim(), columns: m[3] };
  m = text.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)$/);
  if (m) return { alias: m[1], table: m[1], fk: null, columns: m[2] };
  return null;
}

function resolveRelation(parentTable, nested) {
  const parentCols = asArray(FK[parentTable]?.[nested.table]);
  const childCols = asArray(FK[nested.table]?.[parentTable]);
  let fk = nested.fk || null;

  if (fk && fk.endsWith('_fkey')) {
    let base = fk.slice(0, -5);
    if (base.startsWith(parentTable + '_')) base = base.slice(parentTable.length + 1);
    else if (base.startsWith(nested.table + '_')) base = base.slice(nested.table.length + 1);
    fk = base;
  }

  if (fk) {
    if (parentCols.includes(fk)) return { fkCol: fk, direction: 'parent' };
    if (childCols.includes(fk)) return { fkCol: fk, direction: 'child' };
    return null;
  }
  if (parentCols.length === 1) return { fkCol: parentCols[0], direction: 'parent' };
  if (childCols.length === 1) return { fkCol: childCols[0], direction: 'child' };
  return null;
}

function whereSqlBuilder(filters, alias) {
  const where = [];
  const params = [];
  const prefix = alias ? qcol(alias) + '.' : '';
  for (const f of (filters || [])) {
    if (!f || typeof f !== 'object') throw new HttpError(400, 'Invalid filter');
    const col = prefix + qcol(f.col);
    if (f.op === 'eq') { where.push(`${col} = ?`); params.push(f.val); }
    else if (f.op === 'is') {
      if (f.val === null) where.push(`${col} IS NULL`);
      else { where.push(`${col} = ?`); params.push(f.val); }
    } else if (f.op === 'in') {
      const arr = Array.isArray(f.val) ? f.val : [f.val];
      if (!arr.length) { where.push('1 = 0'); continue; }
      where.push(`${col} IN (${arr.map(() => '?').join(',')})`);
      params.push(...arr);
    } else if (f.op === 'neq') { where.push(`${col} <> ?`); params.push(f.val); }
    else if (f.op === 'gte') { where.push(`${col} >= ?`); params.push(f.val); }
    else if (f.op === 'lte') { where.push(`${col} <= ?`); params.push(f.val); }
    else if (f.op === 'gt') { where.push(`${col} > ?`); params.push(f.val); }
    else if (f.op === 'lt') { where.push(`${col} < ?`); params.push(f.val); }
    else throw new HttpError(400, `Unsupported filter operator: ${f.op}`);
  }
  return { whereSql: where.length ? 'WHERE ' + where.join(' AND ') : '', params };
}

/* ── Branch scope helpers ─────────────────────────────────────────── */

// SQL condition that limits rows of `table` (alias `alias`) to the user's
// branch. Returns { deny: true } for views that cannot be split by branch.
function scopeSqlFor(table, alias, access, depth = 0) {
  if (!access || !access.branchId) return { sql: null, params: [] };

  if (DIRECT_BRANCH_TABLES.has(table)) {
    return { sql: `${alias}.\`branch_id\` = ?`, params: [access.branchId] };
  }
  if (table === 'inventory_transfers') {
    return {
      sql: `(${alias}.\`from_branch_id\` = ? OR ${alias}.\`to_branch_id\` = ?)`,
      params: [access.branchId, access.branchId],
    };
  }
  if (table === 'user_profiles') {
    return {
      sql: `(${alias}.\`branch_id\` = ? OR ${alias}.\`auth_user_id\` = ?)`,
      params: [access.branchId, access.userId],
    };
  }
  if (table === 'activity_logs') {
    return { sql: `${alias}.\`user_id\` = ?`, params: [access.userId] };
  }
  if (table === 'notifications') {
    return {
      sql: `(${alias}.\`user_id\` IS NULL OR ${alias}.\`user_id\` = ? OR ${alias}.\`user_id\` IN (SELECT auth_user_id FROM user_profiles WHERE branch_id = ?))`,
      params: [access.userId, access.branchId],
    };
  }
  if (table === 'v_vehicle_movement') {
    return {
      sql: `(${alias}.\`vehicle_id\` IN (SELECT id FROM vehicles WHERE branch_id = ?) OR ${alias}.\`vehicle_id\` IN (SELECT vehicle_id FROM inventory_transfers WHERE from_branch_id = ? OR to_branch_id = ?))`,
      params: [access.branchId, access.branchId, access.branchId],
    };
  }
  if (table === 'branches') {
    return { sql: `${alias}.\`id\` = ?`, params: [access.branchId] };
  }
  if (GLOBAL_ONLY_BRANCH.has(table)) return { deny: true };

  const child = CHILD_PARENT[table];
  if (child) {
    const [fkCol, parentTable] = child;
    const parentAlias = `sp${depth + 1}`;
    const p = scopeSqlFor(parentTable, parentAlias, access, depth + 1);
    if (p.deny) return p;
    if (!p.sql) return { sql: null, params: [] };
    return {
      sql: `EXISTS (SELECT 1 FROM \`${parentTable}\` ${parentAlias} WHERE ${parentAlias}.\`id\` = ${alias}.\`${fkCol}\` AND ${p.sql})`,
      params: p.params,
    };
  }
  return { sql: null, params: [] };
}

function andScope(a, b) {
  if (!a || !a.sql) return b && b.sql ? b : null;
  if (!b || !b.sql) return a;
  return { sql: `(${a.sql}) AND (${b.sql})`, params: [...(a.params || []), ...(b.params || [])] };
}

function resolveTableScope(req, table, op) {
  const access = req.access;
  let scope = null;

  if (access?.branchId) {
    if (!(table === 'branches' && op === 'select')) {
      const s = scopeSqlFor(table, table, access, 0);
      if (s.deny) throw branchError('this report includes data from all branches');
      scope = s.sql ? s : null;
    }
  }
  // Non-settings users may only read or mark their own notifications and
  // global (user_id IS NULL) notifications.
  if (table === 'notifications' && !hasPermission(req, 'settings')) {
    scope = andScope(scope, {
      sql: `(\`notifications\`.\`user_id\` IS NULL OR \`notifications\`.\`user_id\` = ?)`,
      params: [access.userId],
    });
  }
  return scope;
}

function checkExplicitBranchFilters(filters, access) {
  if (!access || !access.branchId) return;
  for (const f of (filters || [])) {
    if (f.col !== 'branch_id') continue;
    if (f.op === 'eq' && f.val && f.val !== access.branchId) throw branchError();
    if (f.op === 'in') {
      const arr = Array.isArray(f.val) ? f.val : [f.val];
      if (arr.some((v) => v && v !== access.branchId)) throw branchError();
    }
  }
}

function targetsSpecificRows(table, filters) {
  const cols = new Set(['id', 'branch_id']);
  if (CHILD_PARENT[table]) cols.add(CHILD_PARENT[table][0]);
  return (filters || []).some((f) => cols.has(f.col) && (f.op === 'eq' || f.op === 'in'));
}

async function assertParentAccessible(parentTable, parentId, access) {
  if (!access || !access.branchId || parentId === null || parentId === undefined) return;
  const scope = scopeSqlFor(parentTable, 'p', access, 0);
  if (scope.deny) throw branchError();
  if (!scope.sql) return;
  const ok = await query(
    `SELECT 1 FROM \`${parentTable}\` p WHERE p.\`id\` = ? AND (${scope.sql}) LIMIT 1`,
    [parentId, ...scope.params]
  );
  if (ok.length) return;
  const exists = await query(`SELECT 1 FROM \`${parentTable}\` WHERE \`id\` = ? LIMIT 1`, [parentId]);
  if (exists.length) throw branchError();
}

async function validateBranchRefs(table, payload, access) {
  if (!access || !access.branchId) return;
  for (const [parentTable, field] of (BRANCH_REFS[table] || [])) {
    if (payload[field] !== undefined && payload[field] !== null && payload[field] !== '') {
      await assertParentAccessible(parentTable, payload[field], access);
    }
  }
}

async function assertBranchExists(branchId) {
  const rows = await query('SELECT 1 FROM branches WHERE id = ? LIMIT 1', [branchId]);
  if (!rows.length) throw new HttpError(400, 'Branch not found');
}

async function assertNotificationTarget(payload, access) {
  if (!access?.branchId || !hasOwn(payload, 'user_id') || !payload.user_id) return;
  if (payload.user_id === access.userId) return;
  const rows = await query('SELECT branch_id FROM user_profiles WHERE auth_user_id = ? LIMIT 1', [payload.user_id]);
  if (!rows.length) throw new HttpError(400, 'Notification user not found');
  if (rows[0].branch_id !== access.branchId) throw branchError();
}

async function prepareInsertPayload(table, payload, access) {
  if (!access || !access.branchId) return;

  if (table === 'branches') {
    throw branchError('you cannot create a new branch while assigned to one branch');
  }
  if (DIRECT_BRANCH_TABLES.has(table)) {
    if (payload.branch_id && payload.branch_id !== access.branchId) throw branchError();
    if (!payload.branch_id) payload.branch_id = access.branchId;
  }
  if (table === 'inventory_transfers') {
    if (payload.from_branch_id && payload.from_branch_id !== access.branchId) throw branchError();
    payload.from_branch_id = access.branchId;
    if (!payload.to_branch_id) throw new HttpError(400, 'Destination branch is required');
    if (payload.to_branch_id === access.branchId) throw new HttpError(400, 'Destination branch must be different from your branch');
    await assertBranchExists(payload.to_branch_id);
  }
  if (table === 'notifications') await assertNotificationTarget(payload, access);
  await validateBranchRefs(table, payload, access);
}

async function prepareUpdatePayload(table, payload, access) {
  if (!access || !access.branchId) return;

  if (DIRECT_BRANCH_TABLES.has(table) && hasOwn(payload, 'branch_id') && payload.branch_id !== access.branchId) {
    throw branchError();
  }
  if (table === 'inventory_transfers' && (hasOwn(payload, 'from_branch_id') || hasOwn(payload, 'to_branch_id'))) {
    throw branchError('you cannot change transfer branches');
  }
  if (table === 'notifications') await assertNotificationTarget(payload, access);
  await validateBranchRefs(table, payload, access);
}

/* ── Permission helpers ───────────────────────────────────────────── */

function permissionError(req, table, op, payload, filters, selfProfileSelect = false) {
  const access = req.access;

  if (table === 'employees' && !access.isOwner && access.roleName!=='Admin' && access.roleId!=='branch_mgr')
    return {status:403,error:'Use your own staff profile'};
  if (table === 'employees' && op!=='select' && !access.isOwner && access.roleName!=='Admin')
    return {status:403,error:'Only Owner or Admin can modify employee records'};
  if (table === 'user_profiles') {
    if (op!=='select' && !access.isOwner && access.roleName!=='Admin')
      return {status:403,error:'Only Owner or Admin can manage account links'};
    if (op === 'select') {
      if (selfProfileSelect) return null;
      if(!access.isOwner&&access.roleName!=='Admin'&&access.roleId!=='branch_mgr')return {status:403,error:'Only your own account is accessible'};
      return hasPermission(req, 'employees')
        ? null
        : { status: 403, error: 'Forbidden: missing "employees" permission' };
    }
    if (op === 'delete') {
      return access.isOwner
        ? null
        : { status: 403, error: 'Forbidden: only the Owner can delete team profiles' };
    }
    return hasPermission(req, 'employees')
      ? null
      : { status: 403, error: 'Forbidden: missing "employees" permission' };
  }

  if (table === 'activity_logs' && op !== 'select') {
    return { status: 403, error: 'Forbidden: activity logs can only be written by the server' };
  }

  if (table === 'notifications') {
    if (op === 'select') return null;
    if (op === 'update') {
      const keys = Object.keys(payload || {});
      if (keys.some((k) => k !== 'is_read')) {
        return hasPermission(req, 'settings')
          ? null
          : { status: 403, error: 'Forbidden: missing "settings" permission' };
      }
      return null;
    }
    return hasPermission(req, 'settings')
      ? null
      : { status: 403, error: 'Forbidden: missing "settings" permission' };
  }

  const rule = TABLE_RULES[table];
  const perm = op === 'select'
    ? (rule.readPerm !== undefined ? rule.readPerm : rule.perm)
    : (rule.writePerm !== undefined ? rule.writePerm : rule.perm);
  if (perm === OWNER_ONLY) {
    return access.isOwner
      ? null
      : { status: 403, error: `Forbidden: ${rule.ownerMessage || 'only the Owner can perform this action'}` };
  }
  if (perm && !hasPermission(req, perm)) {
    return { status: 403, error: `Forbidden: missing "${perm}" permission` };
  }
  return null;
}

function canReadTable(req, table) {
  if (table === 'users' || !TABLE_RULES[table]) return false;
  if (table === 'user_profiles') return hasPermission(req, 'employees');
  return permissionError(req, table, 'select', null, null, false) === null;
}

/* ── Special table validation ─────────────────────────────────────── */

function isSelfProfileSelect(req, filters) {
  if (!req.access) return false;
  const email = String(req.access.email || '').toLowerCase();
  return (filters || []).some((f) =>
    f.op === 'eq' && (
      (f.col === 'auth_user_id' && f.val === req.access.userId) ||
      (f.col === 'email' && String(f.val || '').toLowerCase() === email)
    )
  );
}

async function validateProfileWrite(req, payload, isInsert, filters) {
  const access = req.access;
  if (!access) return;
  if (!isInsert && (hasOwn(payload,'role_id')||hasOwn(payload,'employee_id')))throw new HttpError(403,'Manage actual employee roles in the V2 Employees workspace');

  if (hasOwn(payload, 'role_id') && payload.role_id) {
    const roles = await query('SELECT name FROM roles WHERE id = ? LIMIT 1', [payload.role_id]);
    if (!roles.length) throw new HttpError(400, 'Invalid role_id');
    if (['Owner', 'Admin'].includes(roles[0].name) && !access.isOwner) {
      throw new HttpError(403, 'Forbidden: only the Owner can assign the Owner or Admin role');
    }
  }
  if (!access.isOwner && hasOwn(payload, 'employee_id')) throw new HttpError(403,'Use the dedicated employee linking workflow');
  if (!access.isOwner && hasOwn(payload, 'auth_user_id')) {
    throw new HttpError(403, 'Forbidden: only the Owner can change the login binding');
  }

  if (!isInsert && !access.isOwner) {
    const { whereSql, params } = whereSqlBuilder(filters || [], 'up');
    const targets = await query(
      `SELECT up.id, up.auth_user_id, r.name AS role_name
         FROM user_profiles up
         LEFT JOIN roles r ON r.id = up.role_id
         ${whereSql}`,
      params
    );
    if (targets.some((t) => ['Owner', 'Admin'].includes(t.role_name))) {
      throw new HttpError(403, 'Forbidden: only the Owner can modify an Owner or Admin account');
    }
    const changesOwnAccess = ['role_id', 'branch_id', 'status'].some((k) => hasOwn(payload, k));
    if (changesOwnAccess && targets.some((t) => t.auth_user_id === access.userId)) {
      throw new HttpError(403, 'Forbidden: only the Owner can change roles, branch access, or account status');
    }
  }

  if (access.branchId) {
    if (isInsert) {
      if (payload.branch_id && payload.branch_id !== access.branchId) throw branchError();
      payload.branch_id = access.branchId;
    } else if (hasOwn(payload, 'branch_id') && payload.branch_id !== access.branchId) {
      throw branchError();
    }
  }
  await validateBranchRefs('user_profiles', payload, access);
}

/* ── Query execution ──────────────────────────────────────────────── */

async function fetchRows(req, table, selectStr, filters, order, limit, depth = 0, scopeOverride) {
  if (!ALLOWED.has(table) || table === 'users') {
    throw new HttpError(400, 'Table not allowed: ' + table);
  }

  const selfProfileSelect = table === 'user_profiles' && isSelfProfileSelect(req, filters);
  const permErr = permissionError(req, table, 'select', null, filters, selfProfileSelect);
  if (permErr) throw new HttpError(permErr.status, permErr.error);

  const scope = scopeOverride !== undefined ? scopeOverride : resolveTableScope(req, table, 'select');
  const cols = splitTopLevel(selectStr || '*');
  const simpleCols = [];
  const nested = [];

  for (const c of cols) {
    const n = parseNested(c);
    if (n) {
      if (!n.columns || !n.columns.trim()) throw new HttpError(400, `Invalid relation selection: ${c}`);
      if (['__proto__', 'prototype', 'constructor'].includes(n.alias)) {
        throw new HttpError(400, 'Invalid relation alias');
      }
      nested.push(n);
    } else {
      simpleCols.push(c);
    }
  }
  // Validate even when nested relations replace simple columns in the SELECT.
  for (const c of simpleCols) {
    if (c !== '*') qcol(c);
  }

  // Prevent salary and identity leakage via wildcard, explicit columns, filters, sort and nested relations.
  const privateEmployee=table==='employees'&&!req.access.isOwner&&req.access.roleName!=='Admin';
  const hidden=new Set(['salary','citizenship_number','pan_number','date_of_birth','address','notes','photo_url']);
  const isHidden=c=>hidden.has(String(c??'').trim().toLowerCase());
  if(privateEmployee&&[...simpleCols,...(filters||[]).map(f=>f.col),...(order||[]).map(o=>o.col)].some(isHidden))
    throw new HttpError(403,'Private employee fields are not available');
  let selectCols;
  if (nested.length || simpleCols.includes('*')) selectCols = '*';
  else if (simpleCols.length) selectCols = simpleCols.map(qcol).join(', ');
  else selectCols = '*';

  const { whereSql: baseWhere, params: baseParams } = whereSqlBuilder(filters);
  const params = [...baseParams];
  let whereSql = baseWhere;
  if (scope && scope.sql) {
    whereSql = (whereSql ? whereSql + ' AND ' : 'WHERE ') + `(${scope.sql})`;
    params.push(...(scope.params || []));
  }
  const orderParts = (order || []).map((o) => `${qcol(o.col)} ${o.asc === false ? 'DESC' : 'ASC'}`);
  const orderSql = orderParts.length ? 'ORDER BY ' + orderParts.join(', ') : '';
  const parsedLimit = Number.parseInt(limit, 10);
  const limitSql = Number.isInteger(parsedLimit) && parsedLimit > 0 ? `LIMIT ${parsedLimit}` : '';
  const sql = `SELECT ${selectCols} FROM \`${table}\` ${whereSql} ${orderSql} ${limitSql}`.trim();
  const rows = await query(sql, params);

  for (const n of nested) {
    if (depth >= MAX_NESTED_DEPTH) throw new HttpError(400, 'Nested relation depth is too high');
    if (!ALLOWED.has(n.table) || n.table === 'users' || !TABLE_RULES[n.table]) {
      throw new HttpError(400, `Relation not allowed: ${n.table}`);
    }
    const relation = resolveRelation(table, n);
    if (!relation) throw new HttpError(400, `Unknown relation: ${n.table}`);

    const { fkCol, direction } = relation;
    if (!canReadTable(req, n.table)) {
      for (const r of rows) r[n.alias] = direction === 'parent' ? null : [];
      continue;
    }

    if (direction === 'parent') {
      const values = [...new Set(rows.map((r) => r[fkCol]).filter((v) => v !== null && v !== undefined))];
      if (!values.length) {
        for (const r of rows) r[n.alias] = null;
        continue;
      }
      const childSelect = n.columns.trim() === '*' ? '*' : `${n.columns}, id`;
      // An incoming/outgoing transfer is visible to either branch, so its
      // related vehicle is visible through the already-scoped transfer row.
      const vehicleViaTransfer = table === 'inventory_transfers' && n.table === 'vehicles';
      const related = await fetchRows(
        req, n.table, childSelect, [{ col: 'id', op: 'in', val: values }], [], null, depth + 1,
        vehicleViaTransfer ? null : undefined
      );
      const byId = new Map(related.map((c) => [c.id, c]));
      for (const r of rows) r[n.alias] = byId.get(r[fkCol]) || null;
    } else {
      const parentIds = [...new Set(rows.map((r) => r.id).filter(Boolean))];
      if (!parentIds.length) {
        for (const r of rows) r[n.alias] = [];
        continue;
      }
      const childSelect = n.columns.trim() === '*' ? '*' : `${n.columns}, ${fkCol}`;
      const related = await fetchRows(
        req, n.table, childSelect, [{ col: fkCol, op: 'in', val: parentIds }], [], null, depth + 1
      );
      const groups = new Map();
      for (const c of related) {
        const k = c[fkCol];
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(c);
      }
      for (const r of rows) r[n.alias] = groups.get(r.id) || [];
    }
  }
  if(privateEmployee){for(const row of rows)for(const key of hidden)delete row[key];}
  if (table === 'vehicles' && !req.access.isOwner) {
    for (const row of rows) delete row.purchase_price;
  }
  return rows;
}

function genId() {
  return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

async function insertOne(table, obj) {
  if (!obj.id) obj.id = genId();
  const cols = Object.keys(obj);
  const placeholders = cols.map(() => '?').join(', ');
  const sql = `INSERT INTO \`${table}\` (${cols.map(qcol).join(', ')}) VALUES (${placeholders})`;
  await run(sql, cols.map((c) => obj[c]));
  return obj;
}

async function countRows(table, whereSql, params) {
  const rows = await query(`SELECT COUNT(*) AS n FROM \`${table}\` ${whereSql}`, params);
  return Number(rows[0]?.n || 0);
}

async function scopeCountsOrThrow(table, base, scope) {
  if (!scope || !scope.sql) return null;
  const total = await countRows(table, base.whereSql, base.params);
  const accWhere = base.whereSql
    ? `${base.whereSql} AND (${scope.sql})`
    : `WHERE (${scope.sql})`;
  const accParams = [...base.params, ...(scope.params || [])];
  const accessible = await countRows(table, accWhere, accParams);
  if (total > accessible) throw branchError();
  if (total === 0) return { empty: true };
  return { empty: false, whereSql: accWhere, params: accParams };
}

async function handleQuery(req, res) {
  try {
    const { table, select, filters, order, limit, single, maybeSingle, upsert, onConflict, insert, update, del } = req.body || {};
    if (!table) return res.status(400).json({ error: 'table required' });
    if (table === 'users') {
      return res.status(403).json({ error: 'Forbidden: user account records are not available through this API' });
    }
    if (!ALLOWED.has(table)) return res.status(400).json({ error: 'Table not allowed: ' + table });
    if (!TABLE_RULES[table]) return res.status(403).json({ error: `Forbidden: no access rule is defined for ${table}` });

    const op = insert !== undefined ? 'insert'
      : upsert !== undefined ? 'upsert'
      : update ? 'update'
      : del ? 'delete'
      : 'select';

    const access = req.access;
    if(op!=='select' && ['payment_history','payments','expenses','sales'].includes(table))
      return res.status(403).json({error:'Use the sale form, collection form or finance review workflow.'});
    const selfProfileSelect = table === 'user_profiles' && op === 'select' && isSelfProfileSelect(req, filters);
    // A staff-only account can read only its own profile. It has no business permissions.
    if (access?.roleId === 'staff_self' && table !== 'user_profiles') {
      return res.status(403).json({ error: 'Use your own staff profile' });
    }
    if (access?.roleId === 'staff_self' && op === 'select' && !selfProfileSelect) {
      const own = await query('SELECT auth_user_id FROM user_profiles WHERE id = ? LIMIT 1', [req.access.profile.id]);
      const ownId = own[0]?.auth_user_id;
      const onlyOwn = ownId && (filters || []).some((f) => f.op === 'eq' && f.col === 'auth_user_id' && f.val === ownId);
      if (!onlyOwn) return res.status(403).json({ error: 'Only your own account is accessible' });
    }

    if (!access || !access.profile) {
      if (selfProfileSelect) {
        return res.json({ data: (single || maybeSingle) ? null : [], error: null });
      }
      denyInactiveAccess(req, res);
      return;
    }
    if (access.suspended && !selfProfileSelect) {
      denyInactiveAccess(req, res);
      return;
    }

    const permErr = permissionError(req, table, op, update || insert || upsert || null, filters, selfProfileSelect);
    if (permErr) return res.status(permErr.status).json({ error: permErr.error });

    if (op !== 'select') {
      if (['service_jobs','service_job_parts','spare_part_transactions'].includes(table)) throw new HttpError(403,'Use the current ERP Service Center or Spare Parts stock form');
      if(table==='spare_parts'){const rows=op==='insert'?asArray(insert):op==='update'?[update]:[];if(op==='delete'||op==='upsert'||rows.some(r=>Object.keys(r||{}).some(k=>k.trim().toLowerCase()==='quantity_in_stock'||op==='update'&&k.trim().toLowerCase()==='branch_id')))throw new HttpError(403,'Use stock movements to change quantities');}
      if (['inventory_transfers','v_vehicle_movement','sales'].includes(table)) {
        throw new HttpError(403, 'Use the dedicated stock or sale workflow');
      }
      if (table === 'vehicles') {
        if (op === 'insert') {
          if (!access.isOwner) throw new HttpError(403, 'Only the owner can register imported stock');
          for (const row of asArray(insert)) {
            if (!row || (row.status && row.status !== 'available')) throw new HttpError(400, 'Invalid new vehicle');
            row.branch_id = require('./dispatch').HQ;
            row.branch_name = null;
            row.status = 'available';
          }
        } else if (op === 'update') {
          if (!access.isOwner && Object.keys(update).some(k => ['purchase_price','chassis_number'].includes(k.trim().toLowerCase()))) {
            throw new HttpError(403, 'Only the owner can change chassis or acquisition cost');
          }
          if (Object.keys(update).some(k => ['id','branch_id','branch_name'].includes(k.trim().toLowerCase()))
              || (update.status && !['available','reserved','returned'].includes(update.status))) {
            throw new HttpError(403, 'Use stock dispatch to move vehicles');
          }
          if (!filters?.some(f => f.col === 'id' && f.op === 'eq')) throw new HttpError(400, 'Select one vehicle');
          if (Object.keys(update).some(k => k.trim().toLowerCase() === 'status' && k !== 'status')) {
            throw new HttpError(400, 'Invalid status field');
          }
          filters.push({ col:'status', op:'in', val:['available','reserved','returned'] });
        } else throw new HttpError(403, 'Vehicle deletion and upsert are disabled');
      }
    }

    let scope = null;
    if (op !== 'insert') scope = resolveTableScope(req, table, op);
    checkExplicitBranchFilters(filters, access);

    /* ── INSERT ── */
    if (insert !== undefined) {
      const rawItems = Array.isArray(insert) ? insert : [insert];
      const items = [];
      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          throw new HttpError(400, 'Invalid insert payload');
        }
        const obj = { ...raw };
        if (table === 'user_profiles') await validateProfileWrite(req, obj, true, null);
        else await prepareInsertPayload(table, obj, access);
        items.push(obj);
      }

      const inserted = [];
      for (const obj of items) {
        await insertOne(table, obj);
        inserted.push(obj);
      }
      let rows = [];
      if (inserted.length) {
        const ids = inserted.map((o) => o.id);
        const readScope = resolveTableScope(req, table, 'select');
        rows = await fetchRows(req, table, select || '*', [{ col: 'id', op: 'in', val: ids }], [], null, 0, readScope);
        const byId = new Map(rows.map((r) => [r.id, r]));
        rows = ids.map((id) => byId.get(id)).filter(Boolean);
      }
      const data = (single || maybeSingle) ? (rows[0] || null) : rows;
      return res.json({ data, error: null });
    }

    /* ── UPDATE ── */
    if (update) {
      if (typeof update !== 'object' || Array.isArray(update) || !Object.keys(update).length) {
        throw new HttpError(400, 'Invalid update payload');
      }
      const obj = update;
      if (table === 'user_profiles') {
        await validateProfileWrite(req, obj, false, filters || []);
      } else {
        await prepareUpdatePayload(table, obj, access);
      }

      const base = whereSqlBuilder(filters || []);
      const scoped = await scopeCountsOrThrow(table, base, scope);
      if (scoped?.empty) {
        return res.json({ data: (single || maybeSingle) ? null : [], error: null });
      }
      const whereSql = scoped?.whereSql ?? base.whereSql;
      const whereParams = scoped?.params ?? [...base.params];

      const keys = Object.keys(obj);
      const sets = keys.map((c) => `${qcol(c)} = ?`).join(', ');
      const changed = await run(`UPDATE \`${table}\` SET ${sets} ${whereSql}`, [...keys.map((c) => obj[c]), ...whereParams]);
      const readScope = resolveTableScope(req, table, 'select');
      if (table === 'vehicles' && !changed.affectedRows) throw new HttpError(409, 'Vehicle unavailable for editing');
      const rows = await fetchRows(req, table, select || '*', filters || [], [], null, 0, readScope);
      const data = (single || maybeSingle) ? (rows[0] || null) : rows;
      return res.json({ data, error: null });
    }

    /* ── DELETE ── */
    if (del) {
      const base = whereSqlBuilder(filters || []);
      const scoped = await scopeCountsOrThrow(table, base, scope);
      if (scoped?.empty) return res.json({ data: null, error: null });
      const whereSql = scoped?.whereSql ?? base.whereSql;
      const whereParams = scoped?.params ?? [...base.params];
      await run(`DELETE FROM \`${table}\` ${whereSql}`, whereParams);
      return res.json({ data: null, error: null });
    }

    /* ── UPSERT ── */
    if (upsert !== undefined) {
      const rawItems = Array.isArray(upsert) ? upsert : [upsert];
      const conflict = onConflict || 'id';
      const conflictCol = qcol(conflict);
      const planned = [];

      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          throw new HttpError(400, 'Invalid upsert payload');
        }
        const obj = { ...raw };
        if (!obj[conflict]) obj[conflict] = genId();
        const existing = await query(`SELECT * FROM \`${table}\` WHERE ${conflictCol} = ? LIMIT 1`, [obj[conflict]]);
        if (existing.length) {
          if (scope && scope.sql) {
            const ok = await query(
              `SELECT 1 FROM \`${table}\` WHERE ${conflictCol} = ? AND (${scope.sql}) LIMIT 1`,
              [obj[conflict], ...(scope.params || [])]
            );
            if (!ok.length) throw branchError();
          }
          if (table === 'user_profiles') {
            await validateProfileWrite(req, obj, false, [{ col: conflict, op: 'eq', val: obj[conflict] }]);
          } else {
            await prepareUpdatePayload(table, obj, access);
          }
        } else if (table === 'user_profiles') {
          await validateProfileWrite(req, obj, true, null);
        } else {
          await prepareInsertPayload(table, obj, access);
        }
        planned.push({ obj, exists: existing.length > 0 });
      }

      const conflictValues = [];
      for (const { obj, exists } of planned) {
        conflictValues.push(obj[conflict]);
        if (exists) {
          const keys = Object.keys(obj).filter((k) => k !== conflict);
          if (keys.length) {
            const sets = keys.map((c) => `${qcol(c)} = ?`).join(', ');
            await run(
              `UPDATE \`${table}\` SET ${sets} WHERE ${conflictCol} = ?`,
              [...keys.map((c) => obj[c]), obj[conflict]]
            );
          }
        } else {
          await insertOne(table, obj);
        }
      }

      let rows = [];
      if (conflictValues.length) {
        const readScope = resolveTableScope(req, table, 'select');
        rows = await fetchRows(
          req, table, select || '*', [{ col: conflict, op: 'in', val: conflictValues }], [], null, 0, readScope
        );
      }
      const data = (single || maybeSingle) ? (rows[0] || null) : rows;
      return res.json({ data, error: null });
    }

    /* ── SELECT ── */
    if (scope && scope.sql && targetsSpecificRows(table, filters)) {
      const base = whereSqlBuilder(filters || []);
      await scopeCountsOrThrow(table, base, scope);
    }
    const rows = await fetchRows(req, table, select || '*', filters || [], order || [], limit, 0, scope);
    const data = (single || maybeSingle) ? (rows[0] || null) : rows;
    return res.json({ data, error: null });
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('query err', err);
    return res.status(400).json({ data: null, error: { message: err.message } });
  }
}

/* ── RPCs ─────────────────────────────────────────────────────────── */

function rpcBranch(req, requested) {
  const own = req.access.branchId;
  if (!own) return { branch: requested || null };
  if (requested && requested !== own) return { denied: true };
  return { branch: own };
}

async function handleRpc(req, res) {
  try {
    if (denyInactiveAccess(req, res)) return;

    const { name } = req.body || {};
    const params = req.body?.params && typeof req.body.params === 'object' ? req.body.params : {};

    if (name === 'auth_has_permission') {
      return res.json({ data: hasPermission(req, params.p_key), error: null });
    }

    if (name === 'fn_profit_and_loss') {
      if (!hasPermission(req, 'accounting')) return permissionDenied(res, 'accounting');
      const chosen = rpcBranch(req, params.p_branch_id);
      if (chosen.denied) return branchDenied(res);
      const rows = await query(
        `SELECT coa.name AS account_name, coa.type AS account_type,
                SUM(CASE WHEN coa.type = 'income' THEN jl.credit - jl.debit ELSE jl.debit - jl.credit END) AS total
         FROM journal_entry_lines jl
         JOIN journal_entries je ON je.id = jl.entry_id
         JOIN chart_of_accounts coa ON coa.id = jl.account_id
         WHERE coa.type IN ('income','expense')
           AND je.entry_date >= ? AND je.entry_date <= ?
           AND (? IS NULL OR je.branch_id = ?)
         GROUP BY coa.id, coa.name, coa.type
         ORDER BY coa.type, coa.name`,
        [params.p_start, params.p_end, chosen.branch, chosen.branch]
      );
      return res.json({ data: rows, error: null });
    }

    if (name === 'fn_balance_sheet') {
      if (!hasPermission(req, 'accounting')) return permissionDenied(res, 'accounting');
      const chosen = rpcBranch(req, params.p_branch_id);
      if (chosen.denied) return branchDenied(res);
      const rows = await query(
        `SELECT coa.code AS account_code, coa.name AS account_name, coa.type AS account_type,
                SUM(CASE WHEN coa.type IN ('asset','expense') THEN jl.debit - jl.credit ELSE jl.credit - jl.debit END) AS balance
         FROM journal_entry_lines jl
         JOIN journal_entries je ON je.id = jl.entry_id
         JOIN chart_of_accounts coa ON coa.id = jl.account_id
         WHERE coa.type IN ('asset','liability','equity')
           AND je.entry_date <= ?
           AND (? IS NULL OR je.branch_id = ?)
         GROUP BY coa.id, coa.code, coa.name, coa.type
         ORDER BY coa.type, coa.code`,
        [params.p_as_of, chosen.branch, chosen.branch]
      );
      return res.json({ data: rows, error: null });
    }

    if (name === 'fn_log_activity' || name === 'fn_log_activity_edge') {
      const id = genId();
      await run(
        'INSERT INTO activity_logs (id, user_id, user_email, action, entity_type, entity_id, description, ip_address) VALUES (?,?,?,?,?,?,?,?)',
        [
          id, req.userId, req.user?.email || null,
          params.p_action || 'unknown', params.p_entity_type || 'unknown',
          params.p_entity_id ?? null, params.p_description ?? null, params.p_ip ?? null,
        ]
      );
      return res.json({ data: null, error: null });
    }

    return res.status(400).json({ error: 'Unknown RPC: ' + String(name || '') });
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    console.error('rpc err', err);
    return res.status(400).json({ data: null, error: { message: err.message } });
  }
}

module.exports = { handleQuery, handleRpc, genId };
