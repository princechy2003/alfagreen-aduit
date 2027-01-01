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
test('legacy manual link action is retired while existing records remain unchanged',async()=>{
 const {call,db}=fixture();
 await assert.rejects(call('owner',{action:'link',account:'p1',employee:'e1'}),/retired/);
 await assert.rejects(call('admin',{action:'link',account:'p1',employee:'e1'}),/retired/);
 assert.equal(db.prepare("SELECT employee_id FROM user_profiles WHERE id='p1'").get().employee_id,null);
 const list=await call('admin',{action:'list'});assert.equal(list.accounts.some(p=>p.role==='Owner'),false);
 await assert.rejects(call('manager',{action:'list'}));await assert.rejects(call('inactive',{action:'list'}));
});
