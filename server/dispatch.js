const { randomUUID } = require('node:crypto');
const HQ = 'central_warehouse';

function check(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), { httpStatus: status });
}

async function move(pool, req) {
  const { action, id, destination, notes } = req.body || {};
  const sending = action === 'dispatch';
  const { branchId, roleId, isOwner } = req.access;
  check(sending || action === 'receive', 'Unknown action', 400);
  check(sending ? isOwner : roleId === 'branch_mgr' && branchId && branchId !== HQ,
    'Only the owner dispatches and only the destination manager receives', 403);
  check(typeof id === 'string' && id.length > 0 && id.length <= 128, 'Invalid record', 400);
  if (sending) {
    check(typeof destination === 'string' && destination && destination !== HQ, 'Choose a branch', 400);
    check(notes == null || typeof notes === 'string' && notes.length <= 1000, 'Invalid notes', 400);
  }
  const db = await pool.getConnection();
  const rows = async (sql, args) => (await db.execute(sql, args))[0];
  try {
    await db.beginTransaction();
    const transferId = sending ? randomUUID() : id;
    const [transfer] = sending ? [] : await rows(
      'SELECT * FROM inventory_transfers WHERE id=? FOR UPDATE', [id]);
    if (!sending) {
      check(transfer && transfer.to_branch_id === branchId && transfer.from_branch_id === HQ,
        'Wrong destination', 403);
      check(transfer.status === 'in_transit', 'Dispatch is no longer open');
    }
    const target = sending ? destination : branchId;
    const vehicle = sending ? id : transfer.vehicle_id;
    const [v] = await rows('SELECT * FROM vehicles WHERE id=? FOR UPDATE', [vehicle]);
    check(v && v.branch_id === HQ && v.status === (sending ? 'available' : 'in_transit'),
      'Central stock changed. Refresh and check the chassis.');
    const branches = await rows("SELECT id FROM branches WHERE id IN (?,?) AND status='active' FOR UPDATE", [HQ,target]);
    check(branches.some(b => b.id === HQ) && branches.some(b => b.id === target), 'Inactive or missing branch');
    const day = new Date(Date.now() + 345 * 60000).toISOString().slice(0,10);
    if (sending) {
      await rows(`INSERT INTO inventory_transfers
        (id,vehicle_id,from_branch_id,to_branch_id,status,requested_date,requested_by_name,notes)
        VALUES (?,?,?,?,'in_transit',?,?,?)`,
        [transferId,v.id,HQ,target,day,req.user.email,notes || null]);
    } else {
      await rows("UPDATE inventory_transfers SET status='received', received_date=? WHERE id=?", [day,id]);
    }
    // The existing triggers maintain vehicle custody. Abort if they are absent.
    const [after] = await rows('SELECT branch_id,status FROM vehicles WHERE id=?', [v.id]);
    check(after.branch_id === (sending ? HQ : target) && after.status === (sending ? 'in_transit' : 'available'),
      'Stock trigger did not update the vehicle');
    await rows(`INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description)
      VALUES (?,?,?,?,'inventory_transfer',?,?)`,
      [randomUUID(),req.userId,req.user.email,action,transferId,JSON.stringify({chassis:v.chassis_number,from:HQ,to:target})]);
    await db.commit();
    return { id: transferId };
  } catch (e) {
    await db.rollback();
    throw e;
  } finally { db.release(); }
}
module.exports = { move, HQ };
