// Isolated real MariaDB/Express smoke test. Never execute against production.
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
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
 const other='fixture-other-employee',adminId='fixture-admin',adminEmail='qa-admin@example.invalid',adminPassword=randomUUID();
 await query("INSERT INTO employees(id,employee_code,full_name,branch_id,status) VALUES (?,?,?,'branch_itahari','active')",[other,'FIXTURE-2','Fixture Other Staff']);
 await query('INSERT INTO users(id,email,password_hash,full_name) VALUES (?,?,?,?)',[adminId,adminEmail,await hashPassword(adminPassword),'Fixture Admin']);
 await query("INSERT INTO user_profiles(id,auth_user_id,email,full_name,role_id,branch_id,status) VALUES (?,?,?,?,?,'branch_itahari','active')",['fixture-admin-profile',adminId,adminEmail,'Fixture Admin','admin']);
 process.env.K40_BRANCH='branch_itahari';process.env.K40_SERIAL='CI-K40-TEST';process.env.K40_TOKEN=randomBytes(32).toString('hex');process.env.STAFF_CAMERA='0';
 const app=require('../server/index'),server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 try{
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(path,body,token){const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};}
  async function ok(path,body,token){const r=await call(path,body,token);assert.equal(r.status,200,JSON.stringify(r.data));return r.data;}
  const health=await ok('/api/health');assert.equal(health.ok,true);assert.equal(health.staffOnboarding,2);
  const login=await ok('/api/auth/login',{email:owner.email,password,client:'v2'});
  const admin=await ok('/api/auth/login',{email:adminEmail,password:adminPassword,client:'v2'});
  assert.equal(admin.profile.role.name,'Admin');
  const {id:employee}=await ok('/api/v2/employees',{employee_code:'FIXTURE-1',full_name:'Fixture Private Staff',branch_id:'branch_itahari',status:'active'},admin.token);
  assert.equal((await call('/api/v2/staff/'+employee,undefined,signToken(owner.id))).status,401);
  const roster=await ok('/api/v2/staff-provision',undefined,admin.token);
  assert.equal(roster.rows.find(r=>r.id===employee).state,'ready');
  const issued=await ok('/api/v2/staff-provision',{employee},admin.token);
  const newPassword=randomBytes(6).toString('base64url'); // 8-character test fixture only
  assert.equal((await call('/api/auth/login',{email:issued.alias,password:newPassword,client:'v2'})).status,401);
  const initial=await call('/api/auth/login',{email:issued.alias,password:issued.activationCode,client:'v2'});
  assert.equal(initial.status,428);assert.equal(initial.data.setupRequired,true);assert.ok(!initial.data.token);
  assert.equal((await call('/api/auth/login',{email:issued.alias,password:issued.activationCode})).status,401);
  const replacement=await ok('/api/v2/staff-provision',{employee},admin.token);
  assert.notEqual(issued.activationCode,replacement.activationCode);
  assert.equal((await call('/api/auth/login',{email:issued.alias,password:issued.activationCode,client:'v2'})).status,401);
  const next=await call('/api/auth/login',{email:replacement.alias,password:replacement.activationCode,client:'v2'});assert.equal(next.status,428);assert.ok(!next.data.token);
  assert.equal((await call('/api/v2/staff-activate',{email:replacement.alias,code:replacement.activationCode,password:'seven77'})).status,400);
  await ok('/api/v2/staff-activate',{email:replacement.alias,code:replacement.activationCode,password:newPassword});
  const staff=await ok('/api/auth/login',{email:issued.alias,password:newPassword,client:'v2'});
  assert.equal(staff.profile.role_id,'staff_self');assert.equal(staff.profile.employee_id,employee);assert.deepEqual(staff.profile.permissions,[]);
  assert.equal((await call('/api/auth/login',{email:issued.alias,password:newPassword})).status,403);
  assert.equal((await call('/api/v2/staff-activate',{email:issued.alias,code:replacement.activationCode,password:newPassword})).status,400);
  assert.equal((await call('/api/v2/staff-provision',{employee},admin.token)).status,409);
  const now=new Date(Date.now()+345*60000).toISOString().slice(0,10),month=now.slice(0,7);
  const past=new Date(Date.now()+345*60000-2*86400000).toISOString().slice(0,10);
  const punches=[{pin:'100',local:past+'T08:00:00',flag:0},{pin:'100',local:past+'T08:00:08',flag:0},{pin:'100',local:past+'T17:30:00',flag:1},{pin:'101',local:past+'T09:00:00',flag:0},{pin:'101',local:past+'T17:30:00',flag:1}];
  const packet={serial:process.env.K40_SERIAL,events:punches};
  assert.equal((await call('/api/k40/sync',packet,'invalid')).status,401);
  await ok('/api/k40/sync',packet,process.env.K40_TOKEN);await ok('/api/k40/sync',packet,process.env.K40_TOKEN);
  assert.equal(Number((await query('SELECT COUNT(*) n FROM k40_event'))[0].n),5);
  await ok('/api/workforce',{action:'att_map',pin:'100',employee,first:past},admin.token);
  await ok('/api/workforce',{action:'att_map',pin:'101',employee:other,first:past},admin.token);
  await ok('/api/workforce',{action:'att_rules',first:now,start:'08:00',end:'17:30',grace:75,break:60,repeat:60,days:'012345'},admin.token);
  // Historical fixture required to validate a completed day regardless of CI run time.
  await query('INSERT INTO k40_rules (branch,serial,first_day,start_at,end_at,grace,break_minutes,repeat_seconds,weekdays,actor,changed) VALUES (?,?,?,?,?,?,?,?,?,?,?)',[process.env.K40_BRANCH,process.env.K40_SERIAL,past,'08:00','17:30',75,60,60,'012345',adminId,new Date().toISOString()]);
  const attendance=await ok('/api/v2/staff/me?mode=day&value='+past,undefined,staff.token);
  assert.equal(attendance.attendance.rows.length,1);assert.equal(attendance.attendance.rows[0].net_minutes,510);assert.equal(attendance.attendance.rows[0].repeats,1);
  const report=await ok('/api/workforce',{action:'att_report',mode:'year',value:past.slice(0,4)},admin.token);assert.equal(report.totals.complete,2);assert.equal(report.heartbeat.state,'online');
  await ok('/api/workforce',{action:'assign',person:staff.user.id,due:now,text:'Fixture task'},login.token);
  const tasks=await ok('/api/workforce',{action:'list',month},staff.token);
  assert.equal(tasks.work.length,1);assert.equal(tasks.work[0].person,staff.user.id);
  await ok('/api/workforce',{action:'submit',id:tasks.work[0].id,text:'Fixture completed'},staff.token);
  await ok('/api/workforce',{action:'approve',id:tasks.work[0].id,text:'Fixture approved'},login.token);
  await ok('/api/workforce',{action:'leave',first:now,last:now,text:'Fixture leave'},staff.token);
  const leaves=await ok('/api/workforce',{action:'list',month},staff.token);assert.equal(leaves.leaves.length,1);
  await ok('/api/workforce',{action:'grant',id:leaves.leaves[0].id,text:'Fixture approved'},login.token);
  const path='/api/v2/staff/'+employee;
  await ok(path,{action:'salary_term',month,amount:'1000.55'},admin.token);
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
  assert.equal((await call('/api/v2/stock',undefined,staff.token)).status,403);
  await query("UPDATE employees SET status='inactive' WHERE id=?",[employee]);
  assert.equal((await call('/api/v2/staff/me',undefined,staff.token)).status,403);
  await query("UPDATE employees SET status='active' WHERE id=?",[employee]);
  await ok('/api/auth/logout',{},staff.token);
  assert.equal((await call('/api/v2/staff/me',undefined,staff.token)).status,401);
  console.log('Real MariaDB workflow verified: Admin employee creation and password issuance/reissuance, password-gated activation and login, K40 token and idempotent punches, duplicate handling and scoped reports, tasks/leave, salary isolation, concurrent payment cap, inactive staff denial and server-side logout.');
 }finally{server.close();}
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
