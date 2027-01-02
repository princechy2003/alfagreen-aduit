'use strict';
const {randomUUID}=require('node:crypto');
// Defined operational roles only. Manager/accountant precedence retains the
// legacy primary-role checks; the other roles add their ordinary permissions.
const operational=['branch_mgr','accountant','sales_exec','service_advisor','purchasing'];
const primaryFor=ids=>[...operational,'staff_self','admin'].find(id=>ids.includes(id));
const fail=(ok,msg='Access denied',status=403)=>{if(!ok)throw Object.assign(new Error(msg),{httpStatus:status});};
const privileged=r=>['Owner','Admin'].includes(r?.name)||['owner','admin'].includes(r?.id);
const admin=a=>a?.userId&&a.profile?.status==='active'&&!a.suspended&&(a.isOwner||a.roleName==='Admin');
const key=v=>typeof v==='string'&&v.length>0&&v.length<=128;
function checkRoles(ids,owner=false){
 fail(Array.isArray(ids)&&ids.length>0&&ids.length<=operational.length&&ids.every(key)&&new Set(ids).size===ids.length,'Select one or more valid roles',400);
 fail(ids.every(id=>operational.includes(id)||id==='staff_self'||(owner&&id==='admin')),'Role is unavailable or requires owner authority',403);
 fail(!ids.some(id=>id==='staff_self'||id==='admin')||ids.length===1,'Staff Self Service and Admin must be assigned alone',400);
 return primaryFor(ids);
}
async function list(q,a,employee){
 fail(admin(a));if(employee!==undefined)fail(key(employee),'Invalid employee',400);
 const roles=await q('SELECT id,name,description FROM roles ORDER BY name',[]);
 const choices=roles.filter(r=>operational.includes(r.id)&&!privileged(r)||r.id==='staff_self'&&r.name==='Staff Self Service'||a.isOwner&&r.id==='admin'&&r.name==='Admin');
 const profiles=await q("SELECT p.id,p.auth_user_id,p.employee_id,p.full_name,p.email,p.role_id,p.branch_id,p.status,u.is_active,e.status AS employment,e.branch_id AS employee_branch,b.status AS branch_status,r.name AS role_name FROM user_profiles p JOIN users u ON u.id=p.auth_user_id JOIN employees e ON e.id=p.employee_id AND e.deleted_at IS NULL JOIN branches b ON b.id=e.branch_id LEFT JOIN roles r ON r.id=p.role_id"+(employee?' WHERE e.id=?':'')+' ORDER BY p.full_name',employee?[employee]:[]);
 const extra=await q('SELECT profile_id,role_id FROM erp_profile_roles',[]);
 const pending=await q('SELECT user_id FROM staff_activation',[]);
 return {roles:choices,accounts:profiles.filter(p=>a.isOwner||!privileged({id:p.role_id,name:p.role_name})).map(p=>{
  const roleIds=[p.role_id,...extra.filter(r=>r.profile_id===p.id).map(r=>r.role_id)].filter(Boolean);
  const canEdit=!pending.some(x=>x.user_id===p.auth_user_id)&&profiles.filter(x=>x.employee_id===p.employee_id).length===1&&p.auth_user_id!==a.userId&&p.role_id!=='owner'&&p.role_name!=='Owner'&&p.status==='active'&&!!Number(p.is_active)&&p.employment==='active'&&p.branch_status==='active'&&p.branch_id===p.employee_branch&&roleIds.every(id=>choices.some(r=>r.id===id));
  return {employee:p.employee_id,roleIds,roles:roleIds.map(id=>roles.find(r=>r.id===id)?.name||'Review required'),canEdit,status:p.status};
 })};
}
async function change(q,a,b){
 fail(admin(a));fail(key(b?.employee),'Select employee',400);
 const primary=checkRoles(b.roles,a.isOwner);fail(Array.isArray(b.expected)&&b.expected.every(key),'Refresh account roles before saving',400);
 const [e]=await q("SELECT e.id,e.status,e.branch_id,b.status AS branch_status FROM employees e JOIN branches b ON b.id=e.branch_id WHERE e.id=? AND e.deleted_at IS NULL FOR UPDATE",[b.employee]);
 fail(e?.status==='active'&&e.branch_status==='active','An active employee and branch are required',409);
 const accounts=await q('SELECT p.id,p.auth_user_id,p.role_id,p.status,p.branch_id,r.name AS role_name,u.is_active FROM user_profiles p JOIN users u ON u.id=p.auth_user_id LEFT JOIN roles r ON r.id=p.role_id WHERE p.employee_id=? FOR UPDATE',[e.id]);
 fail(accounts.length===1,'Create the employee login first or resolve duplicate account records',409);
 const p=accounts[0];fail(p.auth_user_id!==a.userId,'You cannot change your own access',403);
 fail(p.role_id!=='owner'&&p.role_name!=='Owner','Owner access cannot be edited here',403);
 fail(a.isOwner||!privileged({id:p.role_id,name:p.role_name}),'Only the Owner may change Admin access',403);
 fail(p.status==='active'&&Number(p.is_active)===1&&p.branch_id===e.branch_id,'Only a correctly configured active login can be changed',409);
 const [pending]=await q('SELECT user_id FROM staff_activation WHERE user_id=? FOR UPDATE',[p.auth_user_id]);
 fail(!pending,'Resolve the prepared login before editing roles',409);
 const extra=await q('SELECT role_id FROM erp_profile_roles WHERE profile_id=? FOR UPDATE',[p.id]);
 const current=[p.role_id,...extra.map(r=>r.role_id)];
 fail(JSON.stringify([...current].sort())===JSON.stringify([...b.expected].sort()),'Roles changed since opening this form. Refresh and retry.',409);
 const selected=await q('SELECT id,name FROM roles WHERE id IN ('+b.roles.map(()=>'?').join(',')+') FOR UPDATE',b.roles);
 fail(selected.length===b.roles.length&&selected.every(r=>r.id==='admin'?r.name==='Admin':r.id==='staff_self'?r.name==='Staff Self Service':!privileged(r)),'Role configuration changed; review required',409);
 if(primary==='staff_self'){const [grant]=await q('SELECT role_id FROM role_permissions WHERE role_id=? AND allow=1 LIMIT 1',['staff_self']);fail(!grant,'Staff-only role is misconfigured',409);}
 await q('UPDATE user_profiles SET role_id=? WHERE id=?',[primary,p.id]);
 await q('DELETE FROM erp_profile_roles WHERE profile_id=?',[p.id]);
 for(const id of b.roles.filter(r=>r!==primary))await q('INSERT INTO erp_profile_roles (profile_id,role_id) VALUES (?,?)',[p.id,id]);
 await q('DELETE FROM erp_v2_sessions WHERE user_id=?',[p.auth_user_id]);
 await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),a.userId,a.email||null,'employee_roles_changed','user_profiles',p.id,'Roles: '+current.join(', ')+' → '+b.roles.join(', ')+'; V2 sessions revoked']);
 return {ok:true,roles:b.roles,primary};
}
function mount(app,auth,active,pool){
 const route=write=>async(req,res)=>{res.set('Cache-Control','no-store, private');let conn;try{
  if(write){conn=await pool.getConnection();await conn.beginTransaction();}
  const q=async(sql,args)=>(await(conn||pool).execute(sql,args))[0];
  const r=write?await change(q,req.access,req.body):await list(q,req.access,req.query.employee);
  if(conn)await conn.commit();res.json(r);
 }catch(e){if(conn)await conn.rollback().catch(()=>{});if(!e.httpStatus)console.error('Employee roles',e.code);res.status(e.httpStatus||500).json({error:e.httpStatus?e.message:'Role management service unavailable'});}finally{conn?.release();}};
 const v2=(req,res,next)=>req.v2Session?next():res.status(401).json({error:'Sign in using ERP V2'});
 app.get('/api/v2/employee-roles',auth,active,v2,route(false));
 app.post('/api/v2/employee-roles',auth,active,v2,route(true));
}
module.exports={mount,list,change,checkRoles,primaryFor,operational};
