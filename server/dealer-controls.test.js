const test=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {change}=require('./dealers');
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE dealers(id,active,session_version);INSERT INTO dealers VALUES ('d',1,1);
 CREATE TABLE dealer_limits(dealer_id PRIMARY KEY,ceiling);
 CREATE TABLE vehicles(id,branch_id,status);INSERT INTO vehicles VALUES ('v','central_warehouse','available');
 CREATE TABLE dealer_payments(id,unit_id,amount,receipt,paid_on,recorded_by);
 CREATE TABLE dealer_units(id,dealer_id,vehicle_id,terms,price,due_on,dispatched,received,sold_on,wholesale_on);
 CREATE TABLE dealer_cases(unit_id PRIMARY KEY,topic,detail,filed,state,resolution,resolved,snapshot);
 CREATE TABLE activity_logs(id,user_id,action,entity_type,entity_id,description);`);
 const pool={getConnection:()=>({
   beginTransaction:()=>db.exec('BEGIN'),commit:()=>db.exec('COMMIT'),rollback:()=>db.exec('ROLLBACK'),release(){},
   execute:(sql,params)=>{
     const stmt=db.prepare(sql.replace(' FOR UPDATE',''));
     return [sql.startsWith('SELECT')?stmt.all(...params):{affectedRows:stmt.run(...params).changes}];
   }
 })};
 const call=(action,body={},owner=true)=>change(pool,owner?{ownerId:'o'}:{dealerId:'d',version:1},{dealer:'d',action,...body});
 return {call,db};
}
const unit={vehicle:'v',price:'100',terms:'consignment'};
test('ceiling covers consignment and only owner can alter it',async()=>{
 const {call}=fixture();
 await assert.rejects(call('limit',{limit:'0'},false));
 await call('limit',{limit:'90'});
 await assert.rejects(call('dispatch',unit),/ceiling/);
 await call('limit',{limit:'100'});
 await call('dispatch',unit);
});
test('damage hold prevents receipt and permits inspected unpaid return',async()=>{
 const {call,db}=fixture();
 await call('dispatch',unit);
 const {id}=db.prepare('SELECT id FROM dealer_units').get();
 await call('flag',{id,topic:'damage',detail:'door'},false);
 await assert.rejects(call('receive',{id},false),/Resolve/);
 await call('return',{id,reason:'inspected at warehouse'});
 assert.equal(db.prepare('SELECT status FROM vehicles').get().status,'available');
 assert.ok(db.prepare('SELECT snapshot FROM dealer_cases').get().snapshot);
 await call('dispatch',unit);
});
test('paid stock stays on hold until settlement',async()=>{
 const {call,db}=fixture();
 await call('dispatch',{...unit,terms:'full',paid:'100',receipt:'A'});
 const {id}=db.prepare('SELECT id FROM dealer_units').get();
 await call('flag',{id,topic:'exchange',detail:'colour'},false);
 await assert.rejects(call('return',{id,reason:'inspection'}),/Settle/);
 await call('release',{id,reason:'dealer accepted colour'});
 await call('receive',{id},false);
});
