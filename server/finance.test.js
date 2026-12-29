const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {post}=require('./finance');
const day='2026-12-29';
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(require('fs').readFileSync(__dirname+'/finance.sql','utf8')
   .replace('BIGINT AUTO_INCREMENT PRIMARY KEY','INTEGER PRIMARY KEY AUTOINCREMENT')
   .replaceAll(' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci','').replace(/,\s*INDEX \(branch_id,state\)/,''));
 db.exec(`
 CREATE TABLE branches(id,name); INSERT INTO branches VALUES ('A','Itahari'),('B','Branch B');
 CREATE TABLE customers(id,full_name); INSERT INTO customers VALUES ('c','Test');
 CREATE TABLE vehicles(id,model,branch_id,status,created_at,chassis_number,purchase_price); INSERT INTO vehicles VALUES ('v','test','A','sold',NULL,'C1',350);
 CREATE TABLE sales(id,branch_id,invoice_number,sale_date,sale_price,customer_id,vehicle_id);
 INSERT INTO sales VALUES ('s','A','INV-1','2026-12-29',500,'c','v');
 CREATE TABLE payments(id,sale_id,paid_amount,remaining_amount,status);
 INSERT INTO payments VALUES ('p','s',0,500,'remaining');
 CREATE TABLE payment_history(id,payment_id,amount NUMERIC,payment_type,payment_date,notes,created_by,created_by_name);
 CREATE TRIGGER post AFTER INSERT ON payment_history BEGIN
 UPDATE payments SET paid_amount=ROUND(paid_amount+NEW.amount,2),remaining_amount=ROUND(remaining_amount-NEW.amount,2) WHERE id=NEW.payment_id; END;
 CREATE TABLE expenses(id,branch_id,expense_date,category_id,description,amount,receipt_url,created_by,created_by_name,deleted_at);
 CREATE TABLE expense_categories(id); INSERT INTO expense_categories VALUES ('fuel');`);
 const q=(sql,args=[])=>{
   const st=db.prepare(sql.replaceAll('BINARY ','').replace(' FOR UPDATE',''));
   if(sql.startsWith('SELECT'))return st.all(...args);
   const r=st.run(...args);
   return {affectedRows:r.changes,insertId:r.lastInsertRowid};
 };
 return async(role,action,args={},branchId='A')=>{
   db.exec('BEGIN');
   try{
     const result=await post(q,{userId:role,profile:{full_name:role},permissions:new Set(['sales','expenses']),branchId:role==='owner'?null:branchId,isOwner:role==='owner',roleId:role},{action,day,...args},new Date(day+'T09:00:00Z'));
     db.exec('COMMIT');return result;
   }catch(e){db.exec('ROLLBACK');throw e}
 };
}
const pay={method:'cash',amount:'123.45',id:'p',request:require('crypto').randomUUID()};
const report={start:day,end:day};
test('closed register, branch, amount, replay and independent verification',async()=>{
 const call=fixture();
 await assert.rejects(call('staff','collect',pay),/open/);
 await call('accountant','open',{opening:50});
 await assert.rejects(call('staff','collect',pay,'B'));
 await assert.rejects(call('staff','collect',{...pay,amount:'501'}));
 await assert.rejects(call('staff','collect',{...pay,amount:'1.005'}));
 assert.equal((await call('staff','collect',pay)).number,1);
 await assert.rejects(call('staff','collect',pay),/UNIQUE/);
 const data=await call('owner','report',report);
 assert.equal(data.receipts.length,1);
 const kpi=await call('owner','insights');
 assert.equal(kpi.collected,123.45);
 assert.equal(kpi.costs,350);
 assert.equal(kpi.revenue,500);
 await assert.rejects(call('branch_mgr','insights'));
 assert.equal(data.dues[0].remaining_amount,376.55);
 const id=data.receipts[0].id;
 await assert.rejects(call('staff','verify',{id,reason:'counted'}));
 await call('accountant','verify',{id,reason:'counted'});
 await assert.rejects(call('owner','verify',{id,reason:'again'}));
 assert.equal((await call('branch_mgr','report',report,'B')).receipts.length,0);
});
test('closing cash excludes QR, discrepancy survives and closer cannot sign',async()=>{
 const call=fixture();await call('accountant','open',{opening:'100'});
 await call('staff','collect',pay);
 await call('staff','collect',{...pay,request:require('crypto').randomUUID(),method:'online',reference:'QR-1'});
 const result=await call('accountant','close',{counted:'200',deposited:'10',withdrawn:'8.45',reason:'slip'});
 assert.deepEqual(result,{expected:'205.00',difference:'-5.00'});
 await assert.rejects(call('staff','collect',pay),/open/);
 await assert.rejects(call('accountant','sign',{reason:'self'}));
 await call('owner','sign',{branch:'A',reason:'Investigate missing five'});
});
test('owner reversal preserves original receipt and restores balance',async()=>{
 const call=fixture();await call('accountant','open',{opening:'0'});
 await call('staff','collect',pay);
 const {receipts}=await call('owner','report',report);
 await call('staff','correct',{id:receipts[0].id,reason:'entered twice'});
 const {requests}=await call('owner','report',report);
 const body={id:requests[0].id,approve:true,reason:'reviewed'};
 await assert.rejects(call('branch_mgr','review',body));
 await call('owner','review',body);
 await assert.rejects(call('owner','review',body));
 const after=await call('owner','report',report);
 assert.equal(after.receipts.length,2);assert.equal(after.dues[0].remaining_amount,500);
});
test('pending expenses excluded until independent branch approval',async()=>{
 const call=fixture();
 const {id}=await call('branch_mgr','expense',{category:'fuel',reason:'delivery',amount:30});
 assert.equal((await call('owner','report',report)).expenses.length,0);
 const body={id,approve:true,reason:'approved'};
 await assert.rejects(call('branch_mgr','review',body));
 await call('owner','review',body);
 assert.equal((await call('owner','report',report)).expenses.length,1);
});
