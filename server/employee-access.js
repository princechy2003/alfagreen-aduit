'use strict';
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
 check(false,'Manual account linking is retired. Create or manage an employee login under V2 Employees.');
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
