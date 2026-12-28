// Node 22.13+. SQLite exercises the workflow, not MySQL row locking.
const { DatabaseSync } = require('node:sqlite');
const test = require('node:test');
const assert = require('node:assert/strict');
const { move, HQ } = require('./dispatch');
const owner = {isOwner:true};
const manager = {roleId:'branch_mgr',branchId:'itahari'};
const dispatch = {action:'dispatch',id:'ev',destination:'itahari'};

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE branches(id PRIMARY KEY,name,code,status);
    INSERT INTO branches VALUES ('itahari','Itahari','IT','active');
    CREATE TABLE vehicles(id PRIMARY KEY,branch_id,status,chassis_number);
    INSERT INTO vehicles VALUES ('ev','central_warehouse','available','EV1');
    CREATE TABLE inventory_transfers(id PRIMARY KEY,vehicle_id,from_branch_id,to_branch_id,status,requested_date,requested_by_name,notes,received_date);
    CREATE TABLE activity_logs(id PRIMARY KEY,user_id,user_email,action,entity_type,entity_id,description);
    CREATE TRIGGER send AFTER INSERT ON inventory_transfers BEGIN
      UPDATE vehicles SET status='in_transit' WHERE id=new.vehicle_id; END;
    CREATE TRIGGER receive AFTER UPDATE ON inventory_transfers BEGIN
      UPDATE vehicles SET status='available',branch_id=new.to_branch_id WHERE id=new.vehicle_id; END;
  `);
  const migration = require('node:fs').readFileSync(__dirname+'/warehouse.sql','utf8');
  db.exec(migration);
  db.exec(migration);
  const pool = {getConnection:()=>({
    beginTransaction:()=>db.exec('BEGIN'),commit:()=>db.exec('COMMIT'),
    rollback:()=>db.exec('ROLLBACK'),release(){},
    execute:(sql,args)=>[db.prepare(sql.replace(' FOR UPDATE','')).all(...args)]
  })};
  return {db,run:(access,body)=>move(pool,{access,body,userId:'u',user:{email:'test@example.org'}})};
}

test('dispatch, isolate receipt, receive once and preserve one vehicle',async()=>{
  const {db,run}=fixture();
  const {id}=await run(owner,dispatch);
  const receipt={action:'receive',id};
  await assert.rejects(run(owner,dispatch),{httpStatus:409});
  await assert.rejects(run(owner,receipt),{httpStatus:403});
  await assert.rejects(run({...manager,branchId:'other'},receipt),{httpStatus:403});
  assert.equal(db.prepare('SELECT status FROM vehicles').get().status,'in_transit');
  await run(manager,receipt);
  await assert.rejects(run(manager,receipt),{httpStatus:409});
  await assert.rejects(run(owner,dispatch),{httpStatus:409});
  assert.deepEqual(db.prepare('SELECT * FROM vehicles').all().map(v=>[v.branch_id,v.status]),[['itahari','available']]);
  assert.deepEqual(db.prepare('SELECT action FROM activity_logs ORDER BY rowid').all().map(r=>r.action),['dispatch','receive']);
});
test('deny non-owner dispatch, self transfer and inactive branches',async()=>{
  const {run,db}=fixture();
  await assert.rejects(run(manager,dispatch),{httpStatus:403});
  await assert.rejects(run(owner,{...dispatch,destination:HQ}),{httpStatus:400});
  db.exec("UPDATE branches SET status='inactive' WHERE id='itahari'");
  await assert.rejects(run(owner,dispatch),{httpStatus:409});
});
for (const fault of ['DROP TRIGGER send','DROP TABLE activity_logs']) {
  test('rollback on '+fault,async()=>{
    const {db,run}=fixture();
    db.exec(fault);
    await assert.rejects(run(owner,dispatch));
    assert.equal(db.prepare('SELECT status FROM vehicles').get().status,'available');
    assert.equal(db.prepare('SELECT * FROM inventory_transfers').all().length,0);
  });
}
