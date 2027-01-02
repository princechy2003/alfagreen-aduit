const { query } = require('./db');
const {operational,primaryFor}=require('./employee-roles');

async function loadUserAccess(user) {
  let rows = await query(
    `SELECT up.*, r.name AS role_name
       FROM user_profiles up
       LEFT JOIN roles r ON r.id = up.role_id
      WHERE up.auth_user_id = ? LIMIT 1`,
    [user.id]
  );
  let profile = rows[0] || null;

  // First login for a pre-provisioned profile: claim it by email.
  if (!profile && user.email) {
    const pending = await query(
      `SELECT up.*, r.name AS role_name
         FROM user_profiles up
         LEFT JOIN roles r ON r.id = up.role_id
        WHERE LOWER(up.email) = LOWER(?) AND up.auth_user_id IS NULL LIMIT 1`,
      [user.email]
    );
    if (pending.length) {
      await query('UPDATE user_profiles SET auth_user_id = ? WHERE id = ? AND auth_user_id IS NULL', [user.id, pending[0].id]);
      rows = await query(
        `SELECT up.*, r.name AS role_name
           FROM user_profiles up
           LEFT JOIN roles r ON r.id = up.role_id
          WHERE up.auth_user_id = ? LIMIT 1`,
        [user.id]
      );
      profile = rows[0] || null;
    }
  }

  const access = {
    userId: user.id,
    email: user.email,
    profile,
    roleId: profile?.role_id || null,
    roleName: profile?.role_name || null,
    roles: profile?.role_id ? [{id:profile.role_id,name:profile.role_name}] : [],
    isOwner: profile?.role_name === 'Owner',
    permissions: new Set(),
    branchId: null,
    unrestrictedBranch: true,
    suspended: profile?.status === 'suspended',
  };

  if (!profile) return access;

  if(profile.role_id){
    const extras=await query("SELECT ep.role_id AS id,r.name FROM erp_profile_roles ep LEFT JOIN roles r ON r.id=ep.role_id WHERE ep.profile_id=?",[profile.id]);
    if(extras.length){
      const ids=[profile.role_id,...extras.map(r=>r.id)];
      if(new Set(ids).size!==ids.length||!ids.every(id=>operational.includes(id))||primaryFor(ids)!==profile.role_id||!profile.role_name||['Owner','Admin'].includes(profile.role_name)||extras.some(r=>!r.name||['Owner','Admin','Staff Self Service'].includes(r.name)))access.suspended=true;
      else access.roles.push(...extras);
    }
    const ids=access.roles.map(r=>r.id);
    const perms=await query("SELECT DISTINCT p.\`key\` FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id WHERE rp.role_id IN ("+ids.map(()=>"?").join(",")+") AND rp.allow=1",ids);
    perms.forEach(p=>access.permissions.add(p.key));
  }
  // Owner/Admin retain the central scope. Every other role must have an explicit branch;
  // a missing branch must never become global access.
  const unrestrictedRole = access.roleName === 'Owner' || access.roleName === 'Admin';
  access.unrestrictedBranch = unrestrictedRole;
  access.branchId = unrestrictedRole ? null : profile.branch_id || null;
  if (!access.roleId || (!unrestrictedRole && !access.branchId)) access.suspended = true;
  if(!unrestrictedRole&&profile.employee_id&&access.roleId!=='staff_self'){
    const [employee]=await query("SELECT e.id FROM employees e JOIN branches b ON b.id=e.branch_id WHERE e.id=? AND e.branch_id=? AND e.status='active' AND e.deleted_at IS NULL AND b.status='active'",[profile.employee_id,profile.branch_id]);
    if(!employee)access.suspended=true;
  }
  if (access.roleId === 'staff_self') {
    // Staff-only credentials cannot inherit business permissions, and employment
    // deactivation or branch mismatch immediately invalidates their access.
    if (access.roleName !== 'Staff Self Service' || access.permissions.size || !profile.employee_id || !access.branchId || access.roles.length !== 1) access.suspended = true;
    else {
      const [employee] = await query("SELECT e.id FROM employees e JOIN branches b ON b.id=e.branch_id WHERE e.id=? AND e.branch_id=? AND e.status='active' AND e.deleted_at IS NULL AND b.status='active'",[profile.employee_id,profile.branch_id]);
      if(!employee) access.suspended=true;
    }
    access.permissions.clear();
  }
  return access;
}

function hasPermission(req, key) {
  const a = req.access;
  if (!a || a.suspended || !a.profile) return false;
  if (a.isOwner) return true;
  return a.permissions.has(key);
}

function permissionDenied(res, key) {
  return res.status(403).json({ error: `Forbidden: missing "${key}" permission` });
}

function branchDenied(res, detail) {
  return res.status(403).json({
    error: `Forbidden: ${detail || 'you do not have access to this branch'}`,
  });
}

function ownerDenied(res, detail) {
  return res.status(403).json({
    error: `Forbidden: ${detail || 'only the Owner can perform this action'}`,
  });
}

function denyInactiveAccess(req, res) {
  const a = req.access;
  if (!a || !a.profile) {
    res.status(403).json({ error: 'Forbidden: no role profile is assigned to this account' });
    return true;
  }
  if (a.suspended) {
    res.status(403).json({ error: 'Forbidden: your account is suspended' });
    return true;
  }
  return false;
}

function requireActiveAccess(req, res, next) {
  if (denyInactiveAccess(req, res)) return;
  next();
}

function requirePermission(key) {
  return (req, res, next) => {
    if (denyInactiveAccess(req, res)) return;
    if (!hasPermission(req, key)) return permissionDenied(res, key);
    next();
  };
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (denyInactiveAccess(req, res)) return;
    const role = req.access?.roleName;
    if (!role || !roles.includes(role)) {
      return res.status(403).json({
        error: `Forbidden: one of these roles is required: ${roles.join(', ')}`,
      });
    }
    next();
  };
}

function toPublicProfile(access) {
  if (!access || !access.profile) return null;
  const p = access.profile;
  return {
    id: p.id,
    auth_user_id: p.auth_user_id,
    email: p.email,
    full_name: p.full_name,
    role_id: p.role_id,
    branch_id: p.branch_id,
    branch_restricted: !access.unrestrictedBranch,
    employee_id: p.employee_id,
    status: p.status,
    created_at: p.created_at,
    updated_at: p.updated_at,
    role: access.roleId ? { id: access.roleId, name: access.roleName } : null,
    roles: access.roles||[],
    permissions: [...access.permissions],
  };
}

module.exports = {
  loadUserAccess,
  hasPermission,
  permissionDenied,
  branchDenied,
  ownerDenied,
  denyInactiveAccess,
  requireActiveAccess,
  requirePermission,
  requireRole,
  toPublicProfile,
};
