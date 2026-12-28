const { DatabaseSync } = require('node:sqlite');
const test = require('node:test');
const assert = require('node:assert/strict');
const { calculate, post } = require('./imports');
const sample = {supplier:'s', batch:'B', invoice:'I', origin:'China',currency:'CNY',fx:'18.125',
  freight:'20',customs:'10',other_cost:'0',units:[
    {chassis:'EV1',model:'City',value:'100'},{chassis:'EV2',model:'City',value:'200'}]};

test('convert to NPR and allocate charges in proportion to invoice values',()=>{
  const result = calculate(sample);
  assert.equal(result.total,'5467.50');
  assert.deepEqual(result.vehicles.map(x=>x.landed),['1822.50','3645.00']);
});
test('fractional paisa rounds only once at shipment level',()=>{
  const result = calculate({...sample,units:[1,2,3].map(n=>({chassis:String(n),model:'A',value:'1'}))});
  assert.equal(result.total,'84.38');
  assert.deepEqual(result.vehicles.map(x=>x.landed),['28.13','28.12','28.13']);
});
test('reject bad exchange rates, negative charges and duplicate chassis',()=>{
  for (const change of [{fx:'0'},{currency:'NPR'},{fx:'0.0000001'},{customs:'-1'},{units:[]},
    {units:[sample.units[0],{...sample.units[1],chassis:' ev1 '}]}]) {
    assert.throws(()=>calculate({...sample,...change}),{httpStatus:400});
  }
});
test('post once, rollback entire duplicate batch and preserve custody and actor',async()=>{
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE suppliers(id PRIMARY KEY,company_name,status,deleted_at);
    INSERT INTO suppliers VALUES ('s','Manufacturer','active',NULL);
    CREATE TABLE branches(id PRIMARY KEY,status);
    INSERT INTO branches VALUES ('central_warehouse','active');
    CREATE TABLE vehicles(id PRIMARY KEY,chassis_number UNIQUE,model,purchase_price,branch_id,status);
    CREATE TABLE activity_logs(id PRIMARY KEY,user_id,action,entity_type,entity_id,description);
  `);
  db.exec(require('node:fs').readFileSync(__dirname+'/imports.sql','utf8')
    .replaceAll(/ ENGINE=InnoDB[^;]+;/g,';').replace('UNIQUE KEY supplier_invoice','UNIQUE'));
  const pool={getConnection:()=>({
    beginTransaction:()=>db.exec('BEGIN'),commit:()=>db.exec('COMMIT'),rollback:()=>db.exec('ROLLBACK'),release(){},
    execute:(sql,args)=>[db.prepare(sql.replace(' FOR UPDATE','')).all(...args)]
  })};
  await post(pool,'owner',sample);
  await assert.rejects(post(pool,'owner',{...sample,batch:'B2'}),/UNIQUE/);
  await assert.rejects(post(pool,'owner',{...sample,batch:'B2',invoice:'I2',units:[
    {...sample.units[0],chassis:'EV3'},sample.units[1]]}),/UNIQUE/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM import_shipments').get().n,1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM vehicles WHERE branch_id='central_warehouse' AND status='available'").get().n,2);
  assert.equal(db.prepare('SELECT SUM(landed) cost FROM import_units').get().cost,5467.5);
  assert.deepEqual(db.prepare('SELECT user_id FROM activity_logs').all().map(r=>r.user_id),['owner']);
});
