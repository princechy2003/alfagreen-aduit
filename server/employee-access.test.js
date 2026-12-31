const test=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {handle}=require('./employee-access');
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE employees(id,employee_code,full_name,branch_id,status,deleted_at);
 INSERT INTO employees VALUES ('e1','E1','One','A','active',NULL),('e2','E2','Two','A','active',NULL),('e3','E3','Other','B','active',NULL),('e4','E4','Inactive','A','inactive',NULL);
 CREATE TABLE roles(id,name);INSERT INTO roles VALUES ('s','Staff'),('o','Owner');
 CREATE TABLE user_profiles(id,auth_user_id,full_name,email,employee_id,branch_id,status,role_id);
 INSERT INTO user_profiles VALUES ('p1','u1','One','one@example.invalid',NULL,'A','active','s'),('p2','u2','Two','two@example.invalid',NULL,'A','active','s'),('p3','u3','Owner','owner@example.invalid',NULL,'A','active','o'),('p4','u4','Other','other@example.invalid',NULL,'B','active','s'),('p5','u5','Suspended','s@example.invalid',NULL,'A','suspended','s');
 CREATE TABLE activity_logs(id,user_id,user_email,action,entity_type,entity_id,description);`);
 const q=(sql,args)=>{const s=db.prepare(sql.replaceAll(' FOR UPDATE',''));return sql.startsWith('SELECT')?s.all(...args):{affectedRows:s.run(...args).changes}};
 const users={owner:{isOwner:true,roleName:'Owner'},admin:{roleName:'Admin'},manager:{roleName:'Manager'},inactive:{roleName:'Admin',profile:{status:'suspended'}}};
 const call=(user,body)=>handle(q,{profile:{status:'active'},userId:user,...users[user]},body);
 return {call,db};
}
test('owner can link existing account without changing password, role, branch; audit recorded',async()=>{
 const {call,db}=fixture();await call('owner',{action:'link',account:'p1',employee:'e1'});
 const p=db.prepare('SELECT employee_id,role_id,branch_id FROM user_profiles WHERE id=?').get('p1');assert.equal(p.employee_id,'e1');assert.equal(p.role_id,'s');assert.equal(p.branch_id,'A');
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM activity_logs').get().n,1);
 const list=await call('admin',{action:'list'});assert.equal(list.accounts.some(p=>p.role==='Owner'),false);assert.equal(list.employees.find(e=>e.id==='e1').linked,true);
});
test('reject unauthorized, cross-branch, inactive, suspended, privileged and duplicate links',async()=>{
 const {call}=fixture();const b={action:'link',account:'p1',employee:'e1'};
 await assert.rejects(call('manager',b));await assert.rejects(call('inactive',b));await assert.rejects(call('admin',{...b,employee:'e3'}));await assert.rejects(call('owner',{...b,employee:'e4'}));await assert.rejects(call('owner',{...b,account:'p5'}));await assert.rejects(call('admin',{...b,account:'p3'}));
 await call('admin',b);await assert.rejects(call('owner',{...b,account:'p2'}));await assert.rejects(call('owner',{...b,employee:'e2'}));
});
