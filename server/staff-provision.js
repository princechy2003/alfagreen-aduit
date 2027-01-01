'use strict';
const {randomUUID,randomBytes,randomInt,createHash,timingSafeEqual}=require('node:crypto');
const {createLimiter}=require('./login-guard');
const fail=(ok,message='Access denied',status=403)=>{if(!ok)throw Object.assign(new Error(message),{httpStatus:status});};
const DOMAIN='gmail.com'; // ERP sign-in aliases only, never verified mailbox addresses.
const role='staff_self';
const STAFF_PASSWORD_MIN=8;
const normal=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
// Gmail ignores dots and +tags. Do not reserve a second internal login for a
// canonical Gmail address already present on a user or pre-provisioned profile.
const canonical=v=>{const [local,domain]=normal(v).split('@');return ['gmail.com','googlemail.com'].includes(domain)?local.split('+')[0].replaceAll('.','')+'@gmail.com':normal(v);};
const temporaryPassword=()=>Array.from({length:24},()=>String.fromCharCode(97+randomInt(26))).join('');
const digest=c=>createHash('sha256').update(c).digest('hex');
const validCode=c=>typeof c==='string'&&/^(?:[a-z]{24}|[a-f0-9]{48})$/.test(c);
const matchesCode=(row,code)=>validCode(code)&&/^[a-f0-9]{64}$/.test(String(row?.code_hash||''))&&timingSafeEqual(Buffer.from(row.code_hash,'hex'),Buffer.from(digest(code),'hex'));
function alias(name,code){const local=name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'.').replace(/^\.|\.$/g,'').slice(0,50).replace(/\.$/,'');return local&&local+'@'+DOMAIN;}
const known=name=>name&&/[a-z]/i.test(name)&&!/(^device user\b|^unknown\b|^pending\b|^staff \d|^employee \d)/i.test(name.trim());
function authorized(a){fail(a?.userId&&(a.isOwner||a.roleName==='Admin')&&a.profile?.status==='active'&&!a.suspended);}
async function plan(q,a,now=Date.now()){
 authorized(a);
 const employees=await q("SELECT e.id,e.employee_code,e.full_name,e.branch_id,e.status FROM employees e JOIN branches b ON b.id=e.branch_id WHERE e.deleted_at IS NULL AND b.status='active' ORDER BY e.full_name",[]);
 const users=await q("SELECT u.id,u.email,u.full_name,u.is_active,p.employee_id,p.branch_id FROM users u LEFT JOIN user_profiles p ON p.auth_user_id=u.id",[]);
 const profiles=await q("SELECT p.id,p.employee_id,p.email,p.full_name,p.branch_id,p.auth_user_id,p.role_id,p.status,r.name AS role_name FROM user_profiles p LEFT JOIN roles r ON r.id=p.role_id",[]);
 const activations=await q("SELECT user_id,employee_id,expires_at FROM staff_activation",[]);
 const claimed=new Set([...users,...profiles].map(u=>canonical(u.email)));
 const rows=employees.map(e=>{
  const link=profiles.find(p=>p.employee_id===e.id), proposed=alias(e.full_name,e.employee_code);
  const activation=activations.find(p=>p.employee_id===e.id&&p.user_id===link?.auth_user_id);
  if(link){
   const u=users.find(x=>x.id===link.auth_user_id);
   const visible=a.isOwner||(!['Owner','Admin'].includes(link.role_name)&&!['owner','admin'].includes(link.role_id));
   const pending=!!(activation&&u&&!Number(u.is_active)&&link.role_id===role&&link.status==='suspended'&&link.branch_id===e.branch_id&&normal(u.email)===normal(link.email));
   return {...e,alias:visible?link.email:null,state:e.status!=='active'?'inactive':pending?'pending_activation':activation?'linked_review':'already_linked',...(pending?{expiresAt:new Date(Number(activation.expires_at)*1000).toISOString(),expired:Number(activation.expires_at)<=Math.floor(now/1000)}:{})};
  }
  if(e.status!=='active')return {...e,alias:null,state:'inactive'};
  if(!known(e.full_name)||!proposed)return {...e,alias:null,state:'identity_review'};
  if([...users,...profiles].some(u=>normal(u.full_name)===normal(e.full_name)))return {...e,alias:null,state:'existing_account_review'};
  if(employees.filter(x=>normal(x.full_name)===normal(e.full_name)).length!==1||claimed.has(canonical(proposed)))return {...e,alias:proposed,state:'duplicate_review'};
  claimed.add(canonical(proposed));return {...e,alias:proposed,state:'ready'};
 });
 return {rows};
}
async function provision(q,a,employeeId,hashPassword,now=Date.now()){
 authorized(a);fail(typeof employeeId==='string'&&employeeId.length<=128,'Invalid employee',400);
 const [employee]=await q("SELECT id,employee_code,full_name,branch_id,status FROM employees WHERE id=? AND deleted_at IS NULL FOR UPDATE",[employeeId]);
 fail(employee?.status==='active'&&employee.branch_id,'Active staff and branch required',400);
 // Re-run live roster/account checks while the employee is locked.
 const candidate=(await plan(q,a,now)).rows.find(r=>r.id===employeeId);
 fail(candidate&&['ready','pending_activation'].includes(candidate.state),'Existing account or identity requires review',409);
 let userId;
 const code=temporaryPassword(),expires=Math.floor(now/1000)+48*60*60;
 // The same role invariant applies to creating, reissuing and activating.
 const [existingRole]=await q('SELECT id,name FROM roles WHERE id=? FOR UPDATE',[role]);
 if(!existingRole){fail(candidate.state==='ready','Staff role missing; review configuration',409);await q('INSERT INTO roles (id,name,description) VALUES (?,?,?)',[role,'Staff Self Service','Own profile, attendance, salary, tasks and leave only']);}
 else fail(existingRole.name==='Staff Self Service','Role configuration requires review',409);
 const [grant]=await q('SELECT role_id FROM role_permissions WHERE role_id=? AND allow=1 LIMIT 1',[role]);fail(!grant,'Staff self-service role has unexpected permissions',409);
 if(candidate.state==='pending_activation'){
  const existing=await pendingRow(q,candidate.alias,true);
  fail(eligible(existing)&&existing.employee_id===employeeId,'Only a locked staff-only account can be reissued',409);
  userId=existing.user_id;
  await q('UPDATE staff_activation SET code_hash=?,expires_at=? WHERE user_id=?',[digest(code),expires,userId]);
 }else{
  userId=randomUUID();
  const lockedHash=await hashPassword(randomBytes(32).toString('hex'));
  await q('INSERT INTO users (id,email,password_hash,full_name,is_active) VALUES (?,?,?,?,?)',[userId,candidate.alias,lockedHash,employee.full_name,0]);
  await q('INSERT INTO user_profiles (id,auth_user_id,email,full_name,status,role_id,employee_id,branch_id) VALUES (?,?,?,?,?,?,?,?)',[randomUUID(),userId,candidate.alias,employee.full_name,'suspended',role,employeeId,employee.branch_id]);
  await q('INSERT INTO staff_activation (user_id,employee_id,code_hash,expires_at) VALUES (?,?,?,?)',[userId,employeeId,digest(code),expires]);
 }
 await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),a.userId,a.email||null,'staff_activation_issued','employees',employeeId,'Locked staff login activation issued; existing passwords unchanged']);
 return {employee:employee.full_name,alias:candidate.alias,activationCode:code,expiresAt:new Date(expires*1000).toISOString()};
}
// Shared, narrowly scoped lookup for initial sign-in and one-time activation.
async function pendingRow(q,email,lock=false){
 const [row]=await q("SELECT a.user_id,a.employee_id,a.code_hash,a.expires_at,u.is_active,u.full_name,u.email,p.email AS profile_email,p.role_id,p.status,p.branch_id,e.status AS employment,e.branch_id AS employee_branch,b.status AS branch_status,r.name AS role_name FROM staff_activation a JOIN users u ON u.id=a.user_id JOIN user_profiles p ON p.auth_user_id=u.id AND p.employee_id=a.employee_id JOIN employees e ON e.id=a.employee_id AND e.deleted_at IS NULL JOIN branches b ON b.id=e.branch_id JOIN roles r ON r.id=p.role_id WHERE u.email=?"+(lock?' FOR UPDATE':''),[email.trim().toLowerCase()]);
 return row;
}
const eligible=r=>!!(r&&!Number(r.is_active)&&r.status==='suspended'&&r.role_id===role&&r.role_name==='Staff Self Service'&&r.employment==='active'&&r.branch_status==='active'&&r.branch_id===r.employee_branch&&normal(r.email)===normal(r.profile_email));
async function temporaryLogin(q,email,code,now=Date.now()){
 if(typeof email!=='string'||!validCode(code))return false;
 const row=await pendingRow(q,email);
 if(!eligible(row)||Number(row.expires_at)<=Math.floor(now/1000)||!matchesCode(row,code))return false;
 const [grant]=await q('SELECT role_id FROM role_permissions WHERE role_id=? AND allow=1 LIMIT 1',[role]);
 return !grant;
}
async function activate(q,b,hashPassword,now=Date.now()){
 fail(b&&typeof b.email==='string'&&b.email.length<=255&&validCode(b.code)&&typeof b.password==='string'&&b.password.length>=STAFF_PASSWORD_MIN&&Buffer.byteLength(b.password)<=72,'Invalid activation or password (minimum '+STAFF_PASSWORD_MIN+' characters)',400);
 const row=await pendingRow(q,b.email,true);
 fail(eligible(row)&&Number(row.expires_at)>Math.floor(now/1000)&&matchesCode(row,b.code),'Activation unavailable or expired',400);
 const [grant]=await q('SELECT role_id FROM role_permissions WHERE role_id=? AND allow=1 LIMIT 1',[role]);fail(!grant,'Staff role configuration requires review',409);
 const norm=v=>normal(v).replace(/[^a-z0-9]/g,'');
 fail(!['12345678','123456789','1234567890','password','password1','password123','qwerty123','abcd1234','00000000','11111111','iloveyou'].includes(norm(b.password)),'Choose a less predictable password',400);
 fail(norm(b.password)!==norm(b.code)&&norm(b.password)!==norm(row.full_name)&&!norm(b.password).includes(norm(b.email.split('@')[0])),'Choose a password other than your temporary password, name or login',400);
 const hash=await hashPassword(b.password);
 await q('UPDATE users SET password_hash=?,is_active=1 WHERE id=?',[hash,row.user_id]);
 await q("UPDATE user_profiles SET status='active' WHERE auth_user_id=? AND employee_id=?",[row.user_id,row.employee_id]);
 await q('DELETE FROM staff_activation WHERE user_id=?',[row.user_id]);
 await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),row.user_id,b.email,'staff_activation_completed','employees',row.employee_id,'Employee activated own account']);
 return {ok:true};
}
function mount(app,auth,active,pool,hashPassword){
 const limiter=createLimiter();
 const route=(fn,write)=>async(req,res)=>{
  res.set('Cache-Control','no-store, private');let conn;
  try{if(write){conn=await pool.getConnection();await conn.beginTransaction();}const q=async(sql,args)=>(await (conn||pool).execute(sql,args))[0];const result=await fn(q,req);if(conn)await conn.commit();res.json(result);}
  catch(e){if(conn)await conn.rollback().catch(()=>{});if(!e.httpStatus&&e.code!=='ER_DUP_ENTRY')console.error('Staff provisioning',e.code);res.status(e.httpStatus||(e.code==='ER_DUP_ENTRY'?409:500)).json({error:e.httpStatus?e.message:e.code==='ER_DUP_ENTRY'?'Account already exists; review before retry':'Staff provisioning unavailable'});}
  finally{conn?.release();}
 };
 const v2=(req,res,next)=>req.v2Session?next():res.status(401).json({error:'Sign in using the V2 portal'});
 app.get('/api/v2/staff-provision',auth,active,v2,route((q,r)=>plan(q,r.access),false));
 app.post('/api/v2/staff-provision',auth,active,v2,route(async(q,r)=>{if(Array.isArray(r.body.employees)){authorized(r.access);const ids=[...new Set(r.body.employees)];fail(ids.length>=1&&ids.length<=50&&ids.every(x=>typeof x==='string'&&x.length<=128),'Select 1–50 employees',400);const issued=[];for(const id of ids.sort())issued.push(await provision(q,r.access,id,hashPassword));return {issued};}return provision(q,r.access,r.body.employee,hashPassword);},true));
 app.post('/api/v2/staff-activate',(req,res,next)=>{
  const email=typeof req.body?.email==='string'?req.body.email.trim().slice(0,255):'invalid';
  if(!limiter.attempt(req.ip||'unknown',email))return res.status(429).json({error:'Too many activation attempts. Try again later.'});next();
 },route((q,r)=>activate(q,r.body,hashPassword),true));
}
module.exports={mount,plan,provision,activate,temporaryLogin,alias,known};
