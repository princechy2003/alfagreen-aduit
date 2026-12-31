'use strict';
const {randomUUID}=require('node:crypto');
const check=(ok,message='Access denied')=>{if(!ok)throw Object.assign(new Error(message),{safe:true})};
const privileged=r=>['Owner','Admin'].includes(r);
function authorize(a){check(a?.userId&&a.profile?.status==='active'&&(a.isOwner||a.roleName==='Admin'))}
async function handle(q,a,b){
 authorize(a);
 if(b.action==='list'){
  const employees=await q("SELECT id,employee_code,full_name,branch_id,status FROM employees WHERE deleted_at IS NULL ORDER BY full_name",[]);
  const accounts=await q("SELECT p.id,p.auth_user_id,p.full_name,p.email,p.employee_id,p.branch_id,p.status,r.name AS role FROM user_profiles p JOIN roles r ON r.id=p.role_id WHERE p.auth_user_id IS NOT NULL ORDER BY p.full_name",[]);
  // Include only records eligible for the current administrator to see. A linked
  // privileged account remains reserved even if its details are not visible.
  const visible=accounts.filter(p=>a.isOwner||!privileged(p.role));
  return {employees:employees.map(e=>({...e,linked:accounts.some(p=>p.employee_id===e.id)})),accounts:visible};
 }
 check(b.action==='link','Unknown action');
 check(typeof b.account==='string'&&b.account.length<=128&&typeof b.employee==='string'&&b.employee.length<=128&&b.account&&b.employee,'Select account and employee');
 // Transaction caller holds both rows. Employee-first locking serializes competing links.
 const [employee]=await q('SELECT id,branch_id,status FROM employees WHERE id=? AND deleted_at IS NULL FOR UPDATE',[b.employee]);
 check(employee?.status==='active'&&employee.branch_id,'Select an active employee with a branch');
 const [account]=await q('SELECT p.id,p.auth_user_id,p.employee_id,p.branch_id,p.status,r.name AS role FROM user_profiles p JOIN roles r ON r.id=p.role_id WHERE p.id=? FOR UPDATE',[b.account]);
 check(account?.auth_user_id&&account.status==='active'&&account.branch_id===employee.branch_id,'An active existing account in the same branch is required');
 check(a.isOwner||!privileged(account.role),'Only the owner may link an owner or admin account');
 check(!account.employee_id,'This account already has a linked employee. No reassignment was made.');
 const other=await q('SELECT id FROM user_profiles WHERE employee_id=? LIMIT 1 FOR UPDATE',[employee.id]);
 check(!other.length,'This employee is already linked to an account');
 const result=await q('UPDATE user_profiles SET employee_id=? WHERE id=? AND employee_id IS NULL AND status=? AND branch_id=?',[employee.id,account.id,'active',employee.branch_id]);
 check(result.affectedRows===1,'Account changed; refresh and try again');
 await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),a.userId,a.email||null,'link_employee_account','user_profiles',account.id,'Linked existing employee '+employee.id+'; role and password unchanged']);
 return {ok:true};
}
function mount(app,authenticate,active,pool){
 app.post('/api/employee-access',authenticate,active,async(req,res)=>{
  res.set('Cache-Control','no-store');let conn;
  try{
   authorize(req.access);
   if(req.body?.action==='link'){conn=await pool.getConnection();await conn.beginTransaction()}
   const q=async(sql,args)=>(await (conn||pool).execute(sql,args))[0];
   const result=await handle(q,req.access,req.body||{});if(conn)await conn.commit();res.json(result);
  }catch(e){if(conn)await conn.rollback().catch(()=>{});if(!e.safe)console.error('Employee access error',e.code);res.status(e.safe?400:500).json({error:e.safe?e.message:'Account link unavailable'})}finally{conn?.release()}
 });
}
module.exports={handle,mount};
