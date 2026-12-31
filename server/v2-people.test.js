const test=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {list,detail,change,preview}=require('./v2-people');
const {stock,summary}=require('./v2-operations');
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(`
 CREATE TABLE branches(id PRIMARY KEY,name,status);INSERT INTO branches VALUES ('a','Itahari','active'),('b','Other','active'),('central_warehouse','HQ','active');
 CREATE TABLE employees(id PRIMARY KEY,employee_code UNIQUE,full_name,phone,email,department,designation,joining_date,branch_id,status,deleted_at,salary,citizenship_number);
 INSERT INTO employees(id,employee_code,full_name,branch_id,status,salary,citizenship_number) VALUES ('e1','E1','Example One','a','active',50000,'private'),('e2','E2','Example Two','b','active',70000,'private'),('e3','E3','Example Three','a','inactive',20000,'private');
 CREATE TABLE k40_employee_map(employee,branch,pin,first_day);INSERT INTO k40_employee_map VALUES ('e1','a','2','2026-12-31'),('e2','b','7','2026-12-31');
 CREATE TABLE roles(id,name);INSERT INTO roles VALUES ('s','Staff');
 CREATE TABLE user_profiles(id,status,employee_id,branch_id,role_id);INSERT INTO user_profiles VALUES ('p1','active','e1','a','s');
 CREATE TABLE activity_logs(id,user_id,user_email,action,entity_type,entity_id,description);
 CREATE TABLE vehicles(id,chassis_number,model,color,status,branch_id,created_at);
 INSERT INTO vehicles VALUES ('v1','A100','Example','White','available','a','2026-12-31'),('v2','B200','Example','Blue','available','b','2026-12-31');
 CREATE TABLE inventory_transfers(id,vehicle_id,from_branch_id,to_branch_id,status,requested_date);
 INSERT INTO inventory_transfers VALUES ('t1','v1','central_warehouse','a','in_transit','2026-12-31'),('t2','v2','central_warehouse','b','in_transit','2026-12-31');
 CREATE TABLE finance_requests(state,branch_id);INSERT INTO finance_requests VALUES ('pending','a'),('pending','b');
 CREATE TABLE payments(id,sale_id);CREATE TABLE sales(id,branch_id);CREATE TABLE payment_history(payment_id,amount,payment_date);
 `);
 const q=async(sql,args)=>{const stmt=db.prepare(sql.replaceAll(' FOR UPDATE',''));return sql.startsWith('SELECT')?stmt.all(...args):{affectedRows:stmt.run(...args).changes};};
 const base={userId:'u',profile:{status:'active',branch_id:'a',employee_id:'e1'},permissions:new Set(['employees','stock'])};
 const owner={...base,isOwner:true,roleName:'Owner'},admin={...base,roleName:'Admin'},manager={...base,roleId:'branch_mgr'},staff={...base,roleId:'staff'},noBranch={...staff,profile:{status:'active',employee_id:'e1'}};
 return {db,q,owner,admin,manager,staff,noBranch};
}
test('directory respects branch and self scope and omits private fields',async()=>{
 const {q,owner,manager,staff,noBranch}=fixture();
 assert.equal((await list(q,owner,{})).total,3);
 const m=await list(q,manager,{});assert.equal(m.total,2);assert.equal(m.canEdit,false);assert.ok(m.rows.every(e=>e.branch_id==='a'&&!('salary' in e)&&!('citizenship_number' in e)));
 const s=await list(q,staff,{});assert.deepEqual(s.rows.map(e=>e.id),['e1']);
 assert.equal((await list(q,manager,{branch:'b'})).total,0);
 await assert.rejects(list(q,noBranch,{}),/No branch/);
});
test('profile cannot enumerate other staff or another branch; mapping stays scoped',async()=>{
 const {q,manager,staff,owner}=fixture();
 assert.equal((await detail(q,staff,'e1')).mappings[0].pin,'2');
 await assert.rejects(detail(q,staff,'e3'),/not found/);
 await assert.rejects(detail(q,manager,'e2'),/not found/);
 assert.ok(!('salary' in (await detail(q,owner,'e2')).employee));
});
test('validated owner write and audit; duplicate, mass assignment and reassignment blocked',async()=>{
 const {q,db,owner,admin,manager}=fixture();
 const body={employee_code:'E4',full_name:'Example Four',branch_id:'a',email:'four@example.invalid'};
 await assert.rejects(change(q,manager,null,body),/denied/);
 await assert.rejects(change(q,admin,null,{...body,salary:50000}),/Unsupported/);
 const {id}=await change(q,owner,null,body);
 await assert.rejects(change(q,owner,null,body),/already exists/);
 await assert.rejects(change(q,owner,id,{branch_id:'b'}),/reassignment/);
 await change(q,owner,id,{designation:'Technician'});
 assert.equal(db.prepare('SELECT designation FROM employees WHERE id=?').get(id).designation,'Technician');
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM activity_logs').get().n,2);
});
test('import preview is dry run, flags duplicate/invalid rows',async()=>{
 const {q,db,owner}=fixture(),body={employee_code:'E4',full_name:'Example Four',branch_id:'a'};
 const r=await preview(q,owner,{rows:[body,body,{...body,employee_code:'E2'},{...body,employee_code:'E5',branch_id:'missing'}]});
 assert.equal(r.valid,1);assert.equal(r.rows.length,4);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM employees').get().n,3);
});
test('stock and transfer lists scoped to actual branch even when queried for another',async()=>{
 const {q,manager,owner,noBranch}=fixture();
 const r=await stock(q,manager,{branch:'b'});assert.equal(r.total,1);assert.equal(r.rows[0].id,'v1');assert.equal(r.transfers.length,1);assert.equal(r.transfers[0].id,'t1');
 assert.equal((await stock(q,owner,{})).total,2);
 await assert.rejects(stock(q,noBranch,{}),/No branch/);
 const m=await summary(q,manager);assert.equal(m.metrics.financePending,1);
 assert.equal((await summary(q,owner)).metrics.financePending,2);
});
