const {DatabaseSync}=require('node:sqlite');
const test=require('node:test');
const assert=require('node:assert/strict');
const {change,report,today}=require('./dealers');
const owner={ownerId:'owner'};
async function setup() {
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE vehicles(id PRIMARY KEY,branch_id,status);
    CREATE TABLE activity_logs(id PRIMARY KEY,user_id,action,entity_type,entity_id,description);
    INSERT INTO vehicles VALUES ('ev','central_warehouse','available'),('local','itahari','available');`);
  db.exec(require('node:fs').readFileSync(__dirname+'/dealers.sql','utf8')
    .replace(/ALTER TABLE.*;/,'').replaceAll(/ ENGINE=InnoDB[^;]+;/g,';').replace('UNIQUE KEY dealer_invoice','UNIQUE'));
  const pool={getConnection:()=>({
    beginTransaction:()=>db.exec('BEGIN'),commit:()=>db.exec('COMMIT'),rollback:()=>db.exec('ROLLBACK'),release(){},
    execute:(sql,args)=>{
      const stmt=db.prepare(sql.replace(' FOR UPDATE',''));
      return [sql.startsWith('SELECT')?stmt.all(...args):{affectedRows:stmt.run(...args).changes}];
    }
  })};
  const run=(actor,b)=>change(pool,actor,b,async()=>'mock');
  const create=async email=>(await run(owner,{action:'create',email,company:'Test',location:'Nepal',password:'mock-password'})).dealer;
  const dealer=await create('one@example.org'), other=await create('two@example.org');
  const send={action:'dispatch',dealer,terms:'partial',paid:'20.25',receipt:'A',due:today(),price:'100',vehicle:'ev'};
  const read=()=>report(db.prepare('SELECT * FROM dealer_units').all(),db.prepare('SELECT * FROM dealer_payments').all(),today(),today());
  return {db,run,send,read,user:{dealerId:dealer,version:1},other:{dealerId:other,version:1}};
}
for(const [terms,paid,due] of [['full','100',0],['partial','20.25',79.75],['credit','0',100],['consignment','0',0]]) {
  test(terms+' dispatch, delivery, resale and settlement',async()=>{
    const {run,send,read,user,other}=await setup();
    await run(owner,{...send,terms,paid});
    assert.equal(read().totals.transit,1);
    const {id}=read().units[0];
    const receive={action:'receive',id};
    await assert.rejects(run(other,receive),{httpStatus:404});
    await run(user,receive);
    await assert.rejects(run(user,receive),{httpStatus:409});
    assert.equal(read().totals.stock,1);
    assert.equal(Number(read().totals.due),due);
    assert.equal(read().totals.wholesaleUnits,terms==='consignment'?0:1);
    await run(user,{action:'sale',id,retail:'125',invoice:'S1'});
    const payment={action:'payment',dealer:send.dealer,id,payment:String(100-Number(paid)),receipt:'B'};
    await assert.rejects(run(user,payment),{httpStatus:403});
    await assert.rejects(run(owner,{...payment,payment:'101'}));
    if(terms!=='full') await run(owner,payment);
    assert.deepEqual(read().totals,{wholesale:'100.00',retail:'125.00',collections:'100.00',due:'0.00',overdue:'0.00',stock:0,transit:0,wholesaleUnits:1,retailUnits:1});
  });
}
test('block dealer dispatch, invalid terms, branch stock and suspended sessions',async()=>{
  const {run,send,user,read}=await setup();
  await assert.rejects(run(user,send),{httpStatus:403});
  for(const change of [{paid:'110'},{due:'2026-02-31'},{vehicle:'local'},{terms:'full'}]) await assert.rejects(run(owner,{...send,...change}));
  await run(owner,send);
  await assert.rejects(run(owner,send));
  await run(owner,{action:'toggle',dealer:send.dealer,active:0});
  await assert.rejects(run(user,{action:'receive',id:read().units[0].id}),{httpStatus:403});
});
test('prior-year wholesale stays separate from new-year retail and overdue balance',()=>{
  const data=report([{id:'u',price:'200',received:'2025-12-31',wholesale_on:'2025-12-31',sold_on:'2026-01-01',retail_price:'250',due_on:'2026-01-01'}],
    [{unit_id:'u',paid_on:'2025-12-31',amount:'50'}],'2026-01-01','2026-12-31','2026-01-02');
  assert.deepEqual([data.totals.wholesale,data.totals.retail,data.totals.collections,data.totals.overdue],['0.00','250.00','0.00','150.00']);
});
