'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const {createLimiter}=require('./login-guard');
const {operational,primaryFor}=require('./employee-roles');
const fail=(ok,message='Access denied',status=403)=>{if(!ok)throw Object.assign(new Error(message),{httpStatus:status});};
const DOMAIN='gmail.com'; // ERP sign-in aliases only, never verified mailbox addresses.
const role='staff_self';
const MIGRATED_PREFIX='sha256+bcrypt:';
const STAFF_PASSWORD_MIN=8;
const normal=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
// Gmail ignores dots and +tags. Do not reserve a second internal login for a
// canonical Gmail address already present on a user or pre-provisioned profile.
const canonical=v=>{const [local,domain]=normal(v).split('@');return ['gmail.com','googlemail.com'].includes(domain)?local.split('+')[0].replaceAll('.','')+'@gmail.com':normal(v);};
const temporaryPassword=()=>Array.from({length:24},()=>String.fromCharCode(97+randomInt(26))).join('');
function alias(name,code){const local=name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'.').replace(/^\.|\.$/g,'').slice(0,50).replace(/\.$/,'');return local&&local+'@'+DOMAIN;}
const known=name=>name&&/[a-z]/i.test(name)&&!/(^device user\b|^unknown\b|^pending\b|^staff \d|^employee \d)/i.test(name.trim());
// Only existing, recognized roles can be reviewed. Never create or expand access.
const reviewRoles={owner:'Owner',branch_mgr:'Branch Manager',accountant:'Accountant',sales_exec:'Sales Executive',service_advisor:'Service Advisor',purchasing:'Purchasing Officer'};
const validExistingRoles=(link,extras)=>{
 const ids=[link.role_id,...extras.map(x=>x.role_id)];
 return new Set(ids).size===ids.length&&link.role_name===reviewRoles[link.role_id]&&extras.every(x=>x.name===reviewRoles[x.role_id])&&(
  link.role_id==='owner'?extras.length===0:ids.every(id=>operational.includes(id))&&primaryFor(ids)===link.role_id);
};
const matchingIdentity=(e,link,u)=>!!(u&&known(e.full_name)&&normal(e.full_name)===normal(link.full_name)&&normal(e.full_name)===normal(u.full_name)&&link.status==='active'&&link.branch_id===e.branch_id&&normal(u.email)&&normal(u.email)===normal(link.email));
const sameIds=(a,b)=>Array.isArray(b)&&a.length===b.length&&b.every(x=>typeof x==='string')&&JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
const originalAvailable=(activation,backup,now)=>!!(activation&&!backup&&Number(activation.expires_at)>Math.floor(now/1000)&&/^[a-f0-9]{64}$/.test(String(activation.code_hash||'')));
const supportedHash=hash=>/^(?:sha256\+bcrypt:)?\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$/.test(String(hash||''));
function authorized(a){fail(a?.userId&&(a.isOwner||a.roleName==='Admin')&&a.profile?.status==='active'&&!a.suspended);}
async function plan(q,a,now=Date.now()){
 authorized(a);
 const employees=await q("SELECT e.id,e.employee_code,e.full_name,e.branch_id,e.status FROM employees e JOIN branches b ON b.id=e.branch_id WHERE e.deleted_at IS NULL AND b.status='active' ORDER BY e.full_name",[]);
 const users=await q("SELECT u.id,u.email,u.full_name,u.is_active,p.employee_id,p.branch_id FROM users u LEFT JOIN user_profiles p ON p.auth_user_id=u.id",[]);
 const profiles=await q("SELECT p.id,p.employee_id,p.email,p.full_name,p.branch_id,p.auth_user_id,p.role_id,p.status,r.name AS role_name FROM user_profiles p LEFT JOIN roles r ON r.id=p.role_id",[]);
 const activations=await q("SELECT user_id,employee_id,expires_at,code_hash FROM staff_activation",[]);
 const backups=await q("SELECT user_id FROM staff_login_migration_backup",[]);
 const supplemental=await q("SELECT ep.profile_id,ep.role_id,r.name FROM erp_profile_roles ep LEFT JOIN roles r ON r.id=ep.role_id",[]);
 const claimed=new Set([...users,...profiles].map(u=>canonical(u.email)));
 const rows=employees.map(e=>{
  const link=profiles.find(p=>p.employee_id===e.id), proposed=alias(e.full_name,e.employee_code);
  const activation=activations.find(p=>p.employee_id===e.id&&p.user_id===link?.auth_user_id);
  if(link){
   const u=users.find(x=>x.id===link.auth_user_id);
   const visible=a.isOwner||(!['Owner','Admin'].includes(link.role_name)&&!['owner','admin'].includes(link.role_id));
   const extras=supplemental.filter(r=>r.profile_id===link.id);
   const effective=[link.role_id,...extras.map(x=>x.role_id)];
   const uniqueLink=profiles.filter(p=>p.employee_id===e.id).length===1;
   const activeOperational=!!(uniqueLink&&u&&Number(u.is_active)&&link.status==='active'&&link.branch_id===e.branch_id&&normal(u.email)===normal(link.email)&&!activation&&effective.every(id=>operational.includes(id))&&primaryFor(effective)===link.role_id&&link.role_name&&!['Owner','Admin','Staff Self Service'].includes(link.role_name)&&extras.every(x=>x.name&&!['Owner','Admin','Staff Self Service'].includes(x.name)));
   const reviewedIdentity=uniqueLink&&matchingIdentity(e,link,u)&&validExistingRoles(link,extras);
   const reviewable=!!(a.isOwner&&e.status==='active'&&activation&&reviewedIdentity&&u.id!==a.userId);
   const canRestoreOriginal=!!(reviewable&&Number(u.is_active)===0&&originalAvailable(activation,backups.some(x=>x.user_id===u.id),now));
   const activeOwner=!!(reviewedIdentity&&link.role_id==='owner'&&Number(u.is_active)&&!activation);
   const activeStaff=!!(uniqueLink&&!extras.length&&u&&Number(u.is_active)&&link.role_id===role&&link.role_name==='Staff Self Service'&&link.status==='active'&&link.branch_id===e.branch_id&&normal(u.email)===normal(link.email)&&!activation);
   // A prepared profile may have been marked Active independently of users.is_active.
   // The invitation and identity, branch, role, and unique link must still match.
   const prepared=!!(uniqueLink&&!extras.length&&activation&&u&&link.role_id===role&&link.role_name==='Staff Self Service'&&['active','suspended'].includes(link.status)&&link.branch_id===e.branch_id&&normal(u.email)===normal(link.email)&&known(e.full_name)&&known(u.full_name));
   const pending=prepared&&!Number(u.is_active);
   const recovery=prepared&&!!Number(u.is_active);
   const state=e.status!=='active'?'inactive':pending?'pending_activation':recovery?'recovery_required':activeStaff?'active_staff':activeOperational?'active_operational':activeOwner?'active_owner':activation?'linked_review':'already_linked';
   const reason=!activation?undefined:pending?'Prepared login is still disabled; it can be enabled.':recovery?'Unresolved setup record on an enabled login. Explicit password reset required.':!uniqueLink?'Duplicate employee account links.':!u?'Missing login record.':link.role_id!==role?(reviewable?(Number(u.is_active)?'Existing login enabled. Confirm and remove the obsolete setup record without changing credentials.':(canRestoreOriginal?'Login disabled — original assigned password can be retained.':'Login disabled — original setup credential is expired or unavailable; a replacement is required.')):'Role changed after preparation; identity or access requires separate review.'):link.branch_id!==e.branch_id?'Employee and login branches do not match.':normal(u.email)!==normal(link.email)?'Login and profile email do not match.':'Identity or role configuration requires review.';
   return {...e,alias:visible?link.email:null,state,...(visible&&reason?{reason}:{}),...(reviewable?{reviewable:true,reviewDisabled:!Number(u.is_active),reviewOriginalAvailable:canRestoreOriginal}:{}),...(pending?{expiresAt:new Date(Number(activation.expires_at)*1000).toISOString(),expired:Number(activation.expires_at)<=Math.floor(now/1000)}:{})};
  }
  if(e.status!=='active')return {...e,alias:null,state:'inactive'};
  if(!known(e.full_name)||!proposed)return {...e,alias:null,state:'identity_review'};
  if([...users,...profiles].some(u=>normal(u.full_name)===normal(e.full_name)))return {...e,alias:null,state:'existing_account_review'};
  if(employees.filter(x=>normal(x.full_name)===normal(e.full_name)).length!==1||claimed.has(canonical(proposed)))return {...e,alias:proposed,state:'duplicate_review'};
  claimed.add(canonical(proposed));return {...e,alias:proposed,state:'ready'};
 });
 return {rows};
}
async function provision(q,a,employeeId,hashPassword,now=Date.now(),reset=false,ordinaryOnly=false){
 authorized(a);fail(typeof employeeId==='string'&&employeeId.length<=128,'Invalid employee',400);
 const [employee]=await q("SELECT id,employee_code,full_name,branch_id,status FROM employees WHERE id=? AND deleted_at IS NULL FOR UPDATE",[employeeId]);
 fail(employee?.status==='active'&&employee.branch_id,'Active staff and branch required',400);
 const candidate=(await plan(q,a,now)).rows.find(r=>r.id===employeeId);
 if(ordinaryOnly)fail(candidate&&['active_staff','pending_activation','recovery_required'].includes(candidate.state),'Only selected ordinary staff logins can be reset in bulk',409);
 fail(candidate && (['ready','pending_activation'].includes(candidate.state)||reset===true&&['active_staff','active_operational','recovery_required'].includes(candidate.state)),'Existing account or identity requires review',409);
 if(candidate.state!=='active_operational'){
 const [existingRole]=await q('SELECT id,name FROM roles WHERE id=? FOR UPDATE',[role]);
 if(!existingRole){fail(candidate.state==='ready','Staff role missing; review configuration',409);await q('INSERT INTO roles (id,name,description) VALUES (?,?,?)',[role,'Staff Self Service','Own profile, attendance, salary, tasks and leave only']);}
 else fail(existingRole.name==='Staff Self Service','Role configuration requires review',409);
 const [grant]=await q('SELECT role_id FROM role_permissions WHERE role_id=? AND allow=1 LIMIT 1',[role]);fail(!grant,'Staff self-service role has unexpected permissions',409);
 }
 const password=temporaryPassword(),hash=await hashPassword(password);
 let userId;
 if(['pending_activation','recovery_required'].includes(candidate.state)){
  const existing=await pendingRow(q,candidate.alias,true);
  fail(recoverable(existing)&&existing.employee_id===employeeId&&(candidate.state==='recovery_required'?!!Number(existing.is_active):!Number(existing.is_active)),'Only a correctly linked staff account can be enabled',409);
  userId=existing.user_id;
  await q('UPDATE users SET password_hash=?,is_active=1 WHERE id=?',[hash,userId]);
  await q("UPDATE user_profiles SET status='active' WHERE auth_user_id=? AND employee_id=?",[userId,employeeId]);
  await q('DELETE FROM staff_activation WHERE user_id=?',[userId]);
 }else if(['active_staff','active_operational'].includes(candidate.state)){
  const [existing]=await q("SELECT u.id FROM users u JOIN user_profiles p ON p.auth_user_id=u.id WHERE u.email=? AND u.is_active=1 AND p.employee_id=? AND p.role_id IN ("+(candidate.state==='active_staff'?'?':operational.map(()=>'?').join(','))+") AND p.status='active' AND p.branch_id=? FOR UPDATE",[candidate.alias,employeeId,...(candidate.state==='active_staff'?[role]:operational),employee.branch_id]);
  fail(existing,'Account changed; review before resetting',409);userId=existing.id;
  await q('UPDATE users SET password_hash=? WHERE id=?',[hash,userId]);
 }else{
  userId=randomUUID();
  await q('INSERT INTO users (id,email,password_hash,full_name,is_active) VALUES (?,?,?,?,?)',[userId,candidate.alias,hash,employee.full_name,1]);
  await q('INSERT INTO user_profiles (id,auth_user_id,email,full_name,status,role_id,employee_id,branch_id) VALUES (?,?,?,?,?,?,?,?)',[randomUUID(),userId,candidate.alias,employee.full_name,'active',role,employeeId,employee.branch_id]);
 }
 await q('DELETE FROM erp_v2_sessions WHERE user_id=?',[userId]);
 await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),a.userId,a.email||null,'staff_login_issued','employees',employeeId,['active_staff','active_operational','recovery_required'].includes(candidate.state)?'Employee login password reset; sessions revoked':'Staff-only login enabled; assigned password issued']);
 return {employee:employee.full_name,alias:candidate.alias,password};
}
// Lock and revalidate one existing changed-role setup record. This never grants
// a role, changes identity, or creates an account.
async function reviewedTarget(q,a,b){
 authorized(a);fail(a.isOwner,'Only the Owner can confirm changed-role logins');
 fail(typeof b?.employee==='string'&&b.employee.length>0&&b.employee.length<=128,'Select employee',400);
 const [e]=await q("SELECT e.id,e.full_name,e.status,e.branch_id,b.status AS branch_status FROM employees e JOIN branches b ON b.id=e.branch_id WHERE e.id=? AND e.deleted_at IS NULL FOR UPDATE",[b.employee]);
 fail(e?.status==='active'&&e.branch_status==='active','Active employee and branch required',409);
 const links=await q("SELECT p.id,p.auth_user_id,p.full_name,p.email,p.role_id,p.status,p.branch_id,r.name AS role_name FROM user_profiles p LEFT JOIN roles r ON r.id=p.role_id WHERE p.employee_id=? FOR UPDATE",[e.id]);
 fail(links.length===1,'Resolve employee account links first',409);
 const link=links[0];
 fail(link.auth_user_id&&link.auth_user_id!==a.userId,'You cannot review your own account here',403);
 const [u]=await q("SELECT id,email,full_name,is_active,password_hash FROM users WHERE id=? FOR UPDATE",[link.auth_user_id]);
 fail(matchingIdentity(e,link,u),'Employee name, login, branch or active profile does not match; no changes made',409);
 const extras=await q("SELECT ep.role_id,r.name FROM erp_profile_roles ep LEFT JOIN roles r ON r.id=ep.role_id WHERE ep.profile_id=? FOR UPDATE",[link.id]);
 fail(validExistingRoles(link,extras)&&sameIds([link.role_id,...extras.map(x=>x.role_id)],b.expectedRoles),'Existing roles changed or are unsupported; refresh and review',409);
 const [activation]=await q("SELECT user_id,employee_id,code_hash,expires_at FROM staff_activation WHERE user_id=? FOR UPDATE",[u.id]);
 fail(activation?.employee_id===e.id,'No matching setup record to review',409);
 return {e,link,u,extras,activation};
}
// Confirmation remains non-mutating for credentials and refuses disabled accounts.
async function reviewPrepared(q,a,b){
 const {e,link,u,extras,activation}=await reviewedTarget(q,a,b);
 fail(Number(u.is_active)===1,'Existing login is disabled; no changes made',409);
 fail(supportedHash(u.password_hash),'Existing password is not in a supported format. No changes made.',409);
 const [backup]=await q("SELECT user_id FROM staff_login_migration_backup WHERE user_id=? FOR UPDATE",[u.id]);
 if(!backup)await q("INSERT INTO staff_login_migration_backup (user_id,employee_id,prior_password_hash,prior_code_hash,prior_expires_at) VALUES (?,?,?,?,?)",[u.id,e.id,u.password_hash,activation.code_hash,activation.expires_at]);
 await q('DELETE FROM staff_activation WHERE user_id=? AND employee_id=?',[u.id,e.id]);
 await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),a.userId,a.email||null,'employee_login_reviewed','employees',e.id,'Existing '+[link.role_id,...extras.map(x=>x.role_id)].join(', ')+' login confirmed; current password unchanged']);
 return {ok:true,employee:e.full_name,alias:u.email};
}
// Restore one explicitly selected disabled login. Keeping its existing role is
// mandatory; Admins, suspended profiles, changed role sets and existing active
// accounts are rejected. A valid old setup credential must be preserved.
// A replacement can be issued only when the old credential is unavailable, and
// only with an explicit separate mode; neither action ever alters staff records.
async function restoreReviewed(q,a,b,hashPassword,now=Date.now()){
 const {e,link,u,extras,activation}=await reviewedTarget(q,a,b);
 fail(Number(u.is_active)===0,'Login is not disabled; refresh and review',409);
 fail(typeof b.expectedAlias==='string'&&normal(b.expectedAlias)===normal(u.email),'Login ID changed; refresh and review',409);
 fail(b.confirmed===true&&['preserve','replace'].includes(b.credential),'Confirm the selected existing account and password choice',400);
 const [backup]=await q("SELECT user_id FROM staff_login_migration_backup WHERE user_id=? FOR UPDATE",[u.id]);
 const available=originalAvailable(activation,backup,now);
 fail(b.credential==='preserve'?available:!available,b.credential==='preserve'?'Original setup credential is expired or unavailable; no changes made. Explicit replacement is required.':'Original assigned credential is still valid; preserve it instead.',409);
 let password;
 const hash=available?MIGRATED_PREFIX+await hashPassword(activation.code_hash):await hashPassword(password=temporaryPassword());
 if(!backup)await q("INSERT INTO staff_login_migration_backup (user_id,employee_id,prior_password_hash,prior_code_hash,prior_expires_at) VALUES (?,?,?,?,?)",[u.id,e.id,u.password_hash,activation.code_hash,activation.expires_at]);
 await q('UPDATE users SET password_hash=?,is_active=1 WHERE id=? AND is_active=0',[hash,u.id]);
 await q('DELETE FROM staff_activation WHERE user_id=? AND employee_id=?',[u.id,e.id]);
 await q('DELETE FROM erp_v2_sessions WHERE user_id=?',[u.id]);
 await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),a.userId,a.email||null,'employee_login_restored','employees',e.id,'Previously disabled '+[link.role_id,...extras.map(x=>x.role_id)].join(', ')+' login restored; '+(available?'original assigned password retained':'new password issued because original setup credential unavailable')+'; sessions revoked']);
 return {ok:true,employee:e.full_name,alias:u.email,passwordRetained:available,...(password?{password}:{})};
}
// Shared, narrowly scoped lookup for initial sign-in and one-time activation.
async function pendingRow(q,email,lock=false){
 const [row]=await q("SELECT a.user_id,a.employee_id,a.code_hash,a.expires_at,u.is_active,u.password_hash,u.full_name,u.email,p.email AS profile_email,p.role_id,p.status,p.branch_id,e.status AS employment,e.branch_id AS employee_branch,b.status AS branch_status,r.name AS role_name,(SELECT COUNT(*) FROM erp_profile_roles ep WHERE ep.profile_id=p.id) AS extra_count,(SELECT COUNT(*) FROM user_profiles ep WHERE ep.employee_id=a.employee_id) AS profile_count,e.full_name AS employee_name FROM staff_activation a JOIN users u ON u.id=a.user_id JOIN user_profiles p ON p.auth_user_id=u.id AND p.employee_id=a.employee_id JOIN employees e ON e.id=a.employee_id AND e.deleted_at IS NULL JOIN branches b ON b.id=e.branch_id JOIN roles r ON r.id=p.role_id WHERE u.email=?"+(lock?' FOR UPDATE':''),[email.trim().toLowerCase()]);
 return row;
}
const recoverable=r=>!!(r&&Number(r.profile_count)===1&&!Number(r.extra_count)&&['active','suspended'].includes(r.status)&&r.role_id===role&&r.role_name==='Staff Self Service'&&r.employment==='active'&&r.branch_status==='active'&&r.branch_id===r.employee_branch&&normal(r.email)===normal(r.profile_email)&&known(r.employee_name)&&known(r.full_name));
// Never automatically replace a password on a user that is already enabled.
const eligible=r=>recoverable(r)&&!Number(r.is_active);
// Convert previous, valid, locked invitations into usable accounts without
// reading or regenerating any plaintext. Bcrypt wraps the existing high-entropy
// SHA-256 digest; normal login verifies and upgrades it to ordinary bcrypt.
async function enablePrepared(q,hashPassword,now=Date.now()){
 const invited=await q("SELECT u.email FROM staff_activation a JOIN users u ON u.id=a.user_id ORDER BY a.user_id FOR UPDATE",[]);
 const [grant]=await q('SELECT role_id FROM role_permissions WHERE role_id=? AND allow=1 LIMIT 1',[role]);
 let enabled=0,review=0;
 for(const i of invited){
  const row=await pendingRow(q,i.email,true);
  if(grant||!eligible(row)||!known(row.full_name)||Number(row.expires_at)<=Math.floor(now/1000)||!/^[a-f0-9]{64}$/.test(String(row.code_hash||''))){review++;continue;}
  const hash=MIGRATED_PREFIX+await hashPassword(row.code_hash);
  const [backup]=await q("SELECT user_id FROM staff_login_migration_backup WHERE user_id=?",[row.user_id]);
  if(!backup)await q("INSERT INTO staff_login_migration_backup (user_id,employee_id,prior_password_hash,prior_code_hash,prior_expires_at) VALUES (?,?,?,?,?)",[row.user_id,row.employee_id,row.password_hash,row.code_hash,row.expires_at]);
  await q('UPDATE users SET password_hash=?,is_active=1 WHERE id=?',[hash,row.user_id]);
  await q("UPDATE user_profiles SET status='active' WHERE auth_user_id=? AND employee_id=?",[row.user_id,row.employee_id]);
  await q('DELETE FROM staff_activation WHERE user_id=?',[row.user_id]);
  await q('DELETE FROM erp_v2_sessions WHERE user_id=?',[row.user_id]);
  await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),null,null,'staff_login_enabled','employees',row.employee_id,'Prepared staff login enabled; assigned password retained']);
  enabled++;
 }
 return {enabled,review};
}
function validateNewPassword(password,fullName,email,oldPassword){
 fail(typeof password==='string'&&password.length>=STAFF_PASSWORD_MIN&&Buffer.byteLength(password)<=72,'Use at least '+STAFF_PASSWORD_MIN+' characters and at most 72 bytes',400);
 const norm=v=>normal(v).replace(/[^a-z0-9]/g,'');
 fail(!['12345678','123456789','1234567890','password','password1','password123','qwerty123','abcd1234','00000000','11111111','iloveyou'].includes(norm(password)),'Choose a less predictable password',400);
 fail(norm(password)&&norm(password)!==norm(oldPassword)&&norm(password)!==norm(fullName)&&!norm(password).includes(norm(email.split('@')[0])),'Choose a password other than your existing password, name or login',400);
}
async function changeOwnPassword(q,a,b,hashPassword,verifyPassword){
 fail(a?.roleId===role&&a.profile?.status==='active'&&!a.suspended&&a.profile.employee_id);
 fail(typeof b?.currentPassword==='string'&&Buffer.byteLength(b.currentPassword)<=72,'Incorrect password',400);
 const [row]=await q("SELECT u.id,u.email,u.full_name,u.password_hash FROM users u JOIN user_profiles p ON p.auth_user_id=u.id JOIN employees e ON e.id=p.employee_id AND e.deleted_at IS NULL JOIN branches b ON b.id=e.branch_id WHERE u.id=? AND u.is_active=1 AND p.role_id=? AND p.status='active' AND e.id=? AND e.status='active' AND p.branch_id=e.branch_id AND b.status='active' FOR UPDATE",[a.userId,role,a.profile.employee_id]);
 fail(row&&await verifyPassword(b.currentPassword,row.password_hash),'Incorrect password',400);
 validateNewPassword(b.newPassword,row.full_name,row.email,b.currentPassword);
 await q('UPDATE users SET password_hash=? WHERE id=?',[await hashPassword(b.newPassword),row.id]);
 await q('DELETE FROM erp_v2_sessions WHERE user_id=?',[row.id]);
 await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),row.id,row.email,'staff_password_changed','employees',a.profile.employee_id,'Employee changed own password; sessions revoked']);
 return {ok:true};
}
function mount(app,auth,active,pool,hashPassword,verifyPassword){
 const limiter=createLimiter();
 const route=(fn,write)=>async(req,res)=>{
  res.set('Cache-Control','no-store, private');let conn;
  try{if(write){conn=await pool.getConnection();await conn.beginTransaction();}const q=async(sql,args)=>(await (conn||pool).execute(sql,args))[0];const result=await fn(q,req);if(conn)await conn.commit();res.json(result);}
  catch(e){if(conn)await conn.rollback().catch(()=>{});if(!e.httpStatus&&e.code!=='ER_DUP_ENTRY')console.error('Staff provisioning',e.code);res.status(e.httpStatus||(e.code==='ER_DUP_ENTRY'?409:500)).json({error:e.httpStatus?e.message:e.code==='ER_DUP_ENTRY'?'Account already exists; review before retry':'Staff provisioning unavailable'});}
  finally{conn?.release();}
 };
 const v2=(req,res,next)=>req.v2Session?next():res.status(401).json({error:'Sign in using the V2 portal'});
 app.get('/api/v2/staff-provision',auth,active,v2,route((q,r)=>plan(q,r.access),false));
 app.post('/api/v2/staff-provision',auth,active,v2,route(async(q,r)=>{if(Array.isArray(r.body.employees)){authorized(r.access);const ids=[...new Set(r.body.employees)];fail(ids.length>=1&&ids.length<=50&&ids.every(x=>typeof x==='string'&&x.length<=128),'Select 1–50 employees',400);const issued=[];const reset=r.body.reset===true;for(const id of ids.sort())issued.push(await provision(q,r.access,id,hashPassword,Date.now(),reset,reset));return {issued};}return provision(q,r.access,r.body.employee,hashPassword,Date.now(),r.body.reset===true);},true));
 app.post('/api/v2/staff-review',auth,active,v2,route((q,r)=>reviewPrepared(q,r.access,r.body),true));
 app.post('/api/v2/staff-restore',auth,active,v2,route((q,r)=>restoreReviewed(q,r.access,r.body,hashPassword),true));
 app.post('/api/v2/staff-password',auth,active,v2,(req,res,next)=>{
  if(!limiter.attempt(req.ip||'unknown',req.access.email||'invalid'))return res.status(429).json({error:'Too many password-change attempts. Try again later.'});next();
 },route((q,r)=>changeOwnPassword(q,r.access,r.body,hashPassword,verifyPassword),true));
}
module.exports={mount,plan,provision,reviewPrepared,restoreReviewed,enablePrepared,changeOwnPassword,validateNewPassword,alias,known,MIGRATED_PREFIX};
