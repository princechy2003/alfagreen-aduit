const fs = require('node:fs');
const path = require('node:path');

async function upgrade(db,splitSql) {
  const [[lock]]=await db.query("SELECT GET_LOCK(CONCAT('alfa-',LEFT(DATABASE(),50)),20) AS acquired");
  if(!lock.acquired) throw new Error('Migration busy');
  try {
    const [columns]=await db.query("SHOW COLUMNS FROM vehicles LIKE 'status'");
    const col=columns[0];
    const original="enum('available','reserved','sold','returned','in_transit')";
    const extended=original.slice(0,-1)+",'dealer_stock')";
    if(!col || ![original,extended].includes(col.Type) || col.Null!=='NO' || col.Default!=='available') {
      throw new Error('Unexpected vehicle status schema. Manual review required.');
    }
    const [pending]=await db.query("SELECT id FROM inventory_transfers WHERE status IN ('pending','approved') OR (status='in_transit' AND from_branch_id<>'central_warehouse') LIMIT 1");
    if(pending.length) throw new Error('Resolve legacy transfers before migration');
    const [existing]=await db.query("SELECT name FROM branches WHERE id='central_warehouse'");
    if(existing.length && existing[0].name!=='Central warehouse') throw new Error('Warehouse ID conflict');
    for(const file of ['warehouse.sql','imports.sql','dealers.sql','finance.sql','staff-private.sql']) {
      const statements=splitSql(fs.readFileSync(path.join(__dirname,file),'utf8'));
      for(const stmt of statements) {
        if(stmt.startsWith('ALTER TABLE vehicles MODIFY status ')) {
          if(col.Type===original) await db.query(stmt+', ALGORITHM=INPLACE, LOCK=NONE');
        } else if(stmt.startsWith('CREATE TABLE IF NOT EXISTS ') || file==='warehouse.sql' && stmt.startsWith('INSERT INTO branches')) {
          await db.query(stmt);
        } else throw new Error('Unexpected migration statement');
      }
    }
  } finally {
    await db.query("SELECT RELEASE_LOCK(CONCAT('alfa-',LEFT(DATABASE(),50)))");
  }
}
module.exports={upgrade};
