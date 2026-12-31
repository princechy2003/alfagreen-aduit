// Isolated real MariaDB/Express smoke test. Never execute against production.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {ensureSchema}=require('../server/init-schema');
const {pool,query}=require('../server/db');
const {hashPassword,signToken}=require('../server/auth');
async function check(){
 assert.equal(process.env.MARIADB_DATABASE,'alfa_ci');
 assert.equal(process.env.MARIADB_HOST,'127.0.0.1');
 assert.equal(process.env.NODE_ENV,'test');
 const [db]=await query('SELECT DATABASE() AS current_db');assert.equal(db.current_db,'alfa_ci');
 assert.equal((await query('SHOW TABLES')).length,0);
 await ensureSchema();await ensureSchema();
 const [owner]=await query("SELECT u.id,u.email FROM users u JOIN user_profiles p ON p.auth_user_id=u.id WHERE p.role_id='owner' LIMIT 1");
 assert.ok(owner.id);
 const password=randomUUID();await query('UPDATE users SET password_hash=? WHERE id=?',[await hashPassword(password),owner.id]);
 const employee='fixture-private-employee',other='fixture-other-employee';
 await query("INSERT INTO employees(id,employee_code,full_name,branch_id,status) VALUES (?,?,?,'branch_itahari','active'),(?,?,?,'branch_itahari','active')",[employee,'FIXTURE-1','Fixture Private Staff',other,'FIXTURE-2','Fixture Other Staff']);
 const app=require('../server/index'),server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(path,body,token){const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};}
  async function ok(path,body,token){const r=await call(path,body,token);assert.equal(r.status,200,JSON.stringify(r.data));return r.data;}
  assert.equal((await ok('/api/health')).ok,true);
  const login=await ok('/api/auth/login',{email:owner.email,password,client:'v2'});
  assert.equal((await call('/api/v2/staff/'+employee,undefined,signToken(owner.id))).status,401);
  const roster=await ok('/api/v2/staff-provision',undefined,login.token);
  assert.equal(roster.rows.find(r=>r.id===employee).state,'ready');
  const issued=await ok('/api/v2/staff-provision',{employee},login.token);
  const newPassword=randomUUID();
  assert.equal((await call('/api/auth/login',{email:issued.alias,password:newPassword,client:'v2'})).status,401);
  await ok('/api/v2/staff-activate',{email:issued.alias,code:issued.activationCode,password:newPassword});
  const staff=await ok('/api/auth/login',{email:issued.alias,password:newPassword,client:'v2'});
  const now=new Date(Date.now()+345*60000).toISOString().slice(0,10),month=now.slice(0,7);
  const path='/api/v2/staff/'+employee;
  await ok(path,{action:'salary_term',month,amount:'1000.55'},login.token);
  await ok(path,{action:'salary_due',month,amount:'1000.55'},login.token);
  const ownerView=await ok(path,undefined,login.token),period=ownerView.salary.periods[0].id;
  const pay=reference=>({action:'salary_payment',period,amount:'600.00',request:randomUUID(),date:now,method:'cash',reference});
  assert.deepEqual((await Promise.all([call(path,pay('TEST-A'),login.token),call(path,pay('TEST-B'),login.token)])).map(r=>r.status).sort(),[200,409]);
  const own=await ok('/api/v2/staff/me',undefined,staff.token);
  assert.equal(own.profile.id,employee);
  assert.equal(own.salary.periods[0].balance,'400.55');
  assert.equal(own.canManage,false);
  assert.equal((await call('/api/v2/staff/'+other,undefined,staff.token)).status,404);
  assert.equal((await call(path,{action:'salary_due',month,amount:'1'},staff.token)).status,404);
  assert.equal((await call('/api/query',{table:'employees',select:'*'},staff.token)).status,403);
  assert.equal((await call('/api/v2/staff-provision',undefined,staff.token)).status,403);
  await ok('/api/auth/logout',{},staff.token);
  assert.equal((await call('/api/v2/staff/me',undefined,staff.token)).status,401);
  console.log('Real MariaDB migration, locked account activation, V2 authentication, salary isolation, concurrent payment cap and server-side logout verified.');
 }finally{server.close();}
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
