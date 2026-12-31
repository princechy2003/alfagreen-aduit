'use strict';
const {randomUUID}=require('node:crypto');
const attendance=require('./k40-attendance');
const fail=(ok,message='Access denied',status=403)=>{if(!ok)throw Object.assign(new Error(message),{httpStatus:status});};
const privileged=a=>!!(a?.isOwner||a?.roleName==='Admin');
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=128;
const day=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const month=v=>typeof v==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const today=now=>new Date(now.getTime()+345*60000).toISOString().slice(0,10);
const cents=v=>{const s=String(v);fail(/^\d{1,10}(?:\.\d{1,2})?$/.test(s),'Enter a valid NPR amount',400);const [a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));};
const decimal=c=>Math.floor(c/100)+'.'+String(c%100).padStart(2,'0');
const text=(value,max)=>{fail(typeof value==='string'&&value.trim().length>0&&value.trim().length<=max,'Enter a valid payment reference',400);return value.trim();};
function authz(a,key,write=false){
 fail(a?.userId&&a.profile?.status==='active'&&!a.suspended);
 const own=key==='me';
 if(own){fail(!write&&validId(a.profile.employee_id)&&validId(a.profile.branch_id),'Your login is not linked to an employee. Contact the owner/admin.');return {id:a.profile.employee_id,branch:a.profile.branch_id,canManage:false};}
 fail(validId(key),'Invalid employee',400);
 if(privileged(a))return {id:key,branch:null,canManage:true};
 fail(!write&&a.profile.employee_id===key&&validId(a.profile.branch_id),'Employee not found',404);
 return {id:key,branch:a.profile.branch_id,canManage:false};
}
async function employee(q,a,key,write=false){
 const s=authz(a,key,write);
 const [e]=await q('SELECT e.id,e.employee_code,e.full_name,e.phone,e.email,e.department,e.designation,CAST(e.joining_date AS CHAR) AS joining_date,e.branch_id,b.name AS branch_name,e.status,e.salary FROM employees e LEFT JOIN branches b ON b.id=e.branch_id WHERE e.deleted_at IS NULL AND e.id=?'+(s.branch?' AND e.branch_id=?':'')+(write?' FOR UPDATE':''),s.branch?[s.id,s.branch]:[s.id]);
 fail(e,'Employee not found',404);
 // Non-head employee must have an active employment record and a current branch-bound link.
 if(!s.canManage)fail(e.status==='active','Staff profile inactive. Contact owner/admin.');
 return {e,s};
}
async function selfAttendance(q,e,mode,value,env,now){
 let bounds;
 try{bounds=attendance.period({mode,value},today(now));}catch(err){fail(false,err.message,400);}
 const [from,to]=bounds;
 const empty={rows:[],totals:attendance.totals([]),from,to,configured:false};
 if(e.branch_id!==env.K40_BRANCH||!env.K40_SERIAL)return empty;
 const serial=env.K40_SERIAL,keys=[e.branch_id,serial];
 // Read only this employee's mapped PINs, never return other employee or raw device data.
 let mappings;
 try{mappings=await q('SELECT pin,first_day FROM k40_employee_map WHERE branch=? AND serial=? AND employee=?',[...keys,e.id]);}
 catch(err){if(err.code==='ER_NO_SUCH_TABLE')return empty;throw err;}
 if(!mappings.length)return {...empty,configured:true,mapped:false};
 const rules=await q('SELECT first_day,start_at,end_at,grace,break_minutes,repeat_seconds,weekdays FROM k40_rules WHERE branch=? AND serial=? ORDER BY first_day DESC',keys);
 const raw=await q('SELECT pin,local_at,flag FROM k40_event WHERE branch=? AND serial=? AND local_at>=? AND local_at<? AND pin IN ('+mappings.map(()=>'?').join(',')+') ORDER BY local_at',[...keys,from,to,...mappings.map(m=>m.pin)]);
 const groups=new Map();
 for(const r of raw){const d=r.local_at.slice(0,10);if(!mappings.some(m=>m.pin===r.pin&&m.first_day<=d))continue;if(!groups.has(d))groups.set(d,[]);groups.get(d).push(r);}
 const rows=[...groups].map(([date,events])=>({date,...attendance.summarize(events,rules.find(r=>r.first_day<=date),e.status==='active')}));
 return {rows,totals:attendance.totals(rows),from,to,configured:true,mapped:true};
}
async function read(q,a,key,params={},env=process.env,now=new Date()){
 const {e,s}=await employee(q,a,key);
 const current=today(now),year=params.year||current.slice(0,4),mode=params.mode||'month',value=params.value||current.slice(0,7);
 fail(typeof year==='string'&&/^20\d\d$/.test(year),'Invalid salary year',400);
 const [term]=await q('SELECT effective_month,amount FROM staff_salary_terms WHERE employee_id=? AND effective_month<=? ORDER BY effective_month DESC LIMIT 1',[e.id,current.slice(0,7)]);
 const terms=s.canManage?await q('SELECT effective_month,amount FROM staff_salary_terms WHERE employee_id=? ORDER BY effective_month DESC',[e.id]):[];
 const periods=await q('SELECT id,salary_month,due FROM staff_salary_periods WHERE employee_id=? AND salary_month>=? AND salary_month<? ORDER BY salary_month DESC',[e.id,year+'-01',(Number(year)+1)+'-01']);
 const payments=await q('SELECT p.id,p.period_id,p.amount,p.paid_on,p.method,p.reference,s.salary_month FROM staff_salary_payments p JOIN staff_salary_periods s ON s.id=p.period_id AND s.employee_id=p.employee_id WHERE p.employee_id=? AND s.salary_month>=? AND s.salary_month<? ORDER BY p.paid_on DESC,p.id',[e.id,year+'-01',(Number(year)+1)+'-01']);
 const monthRows=periods.map(p=>{const paid=payments.filter(x=>x.period_id===p.id).reduce((sum,x)=>sum+cents(x.amount),0),due=cents(p.due);return {...p,paid:decimal(paid),balance:decimal(Math.max(0,due-paid)),status:paid>due?'review':paid===due?'paid':paid?'partial':'unpaid'};});
 const {salary,...profile}=e;
 return {profile,canManage:s.canManage,today:current,attendance:await selfAttendance(q,e,mode,value,env,now),salary:{current:term||null,legacy:!term&&salary!=null&&Number(salary)>0?String(salary):null,terms,periods:monthRows,payments,year}};
}
async function mutate(q,a,key,b,now=new Date()){
 const {e}=await employee(q,a,key,true);
 fail(b&&typeof b==='object'&&!Array.isArray(b),'Invalid salary action',400);
 const current=today(now),who=a.userId;
 let id=randomUUID(),kind,description;
 if(b.action==='salary_term'){
  fail(e.status==='active','Employee is not active',400);
  fail(month(b.month),'Valid effective month required',400);
  const amount=decimal(cents(b.amount));
  const [existing]=await q('SELECT effective_month FROM staff_salary_terms WHERE employee_id=? AND effective_month=?',[e.id,b.month]);fail(!existing,'Salary already configured for that month; use another effective month or request audited correction',409);
  const [laterConfirmed]=await q('SELECT id FROM staff_salary_periods WHERE employee_id=? AND salary_month>=? LIMIT 1',[e.id,b.month]);fail(!laterConfirmed,'A later salary period is already confirmed; choose a future effective month or request audited correction',409);
  await q('INSERT INTO staff_salary_terms (employee_id,effective_month,amount,created_by) VALUES (?,?,?,?)',[e.id,b.month,amount,who]);kind='salary_term_created';description='Salary term recorded for '+b.month;
 }else if(b.action==='salary_due'){
  fail(month(b.month)&&b.month<=current.slice(0,7),'Choose a current or past salary month',400);
  const amount=decimal(cents(b.amount));
  const [existing]=await q('SELECT id FROM staff_salary_periods WHERE employee_id=? AND salary_month=?',[e.id,b.month]);fail(!existing,'Salary due already recorded for this period',409);
  await q('INSERT INTO staff_salary_periods (id,employee_id,salary_month,due,created_by) VALUES (?,?,?,?,?)',[id,e.id,b.month,amount,who]);kind='salary_due_recorded';description='Salary due confirmed for '+b.month;
 }else if(b.action==='salary_payment'){
  fail(validId(b.period)&&typeof b.request==='string'&&/^[a-f0-9-]{36}$/i.test(b.request),'Invalid payment request',400);
  fail(day(b.date)&&b.date<=current&&b.date>='2000-01-01','Payment date must be today or earlier',400);
  fail(['cash','bank','online','cheque'].includes(b.method),'Select payment method',400);
  const amount=cents(b.amount),ref=text(b.reference,100);
  fail(amount>0,'Payment must be positive',400);
  const [p]=await q('SELECT id,due,salary_month FROM staff_salary_periods WHERE id=? AND employee_id=? FOR UPDATE',[b.period,e.id]);fail(p,'Salary period not found',404);
  const [prior]=await q('SELECT id,employee_id,period_id,amount,paid_on,method,reference FROM staff_salary_payments WHERE request_key=?',[b.request]);
  if(prior){fail(prior.employee_id===e.id&&prior.period_id===p.id&&cents(prior.amount)===amount&&prior.paid_on===b.date&&prior.method===b.method&&prior.reference===ref,'Request already used',409);return {ok:true,id:prior.id,replayed:true};}
  const [dup]=await q('SELECT id FROM staff_salary_payments WHERE employee_id=? AND reference=?',[e.id,ref]);fail(!dup,'Payment reference already recorded for this employee',409);
  const history=await q('SELECT amount FROM staff_salary_payments WHERE period_id=? AND employee_id=?',[p.id,e.id]);
  const outstanding=cents(p.due)-history.reduce((sum,x)=>sum+cents(x.amount),0);fail(amount<=outstanding,'Payment exceeds outstanding salary',409);
  await q('INSERT INTO staff_salary_payments (id,period_id,employee_id,amount,paid_on,method,reference,request_key,created_by) VALUES (?,?,?,?,?,?,?,?,?)',[id,p.id,e.id,decimal(amount),b.date,b.method,ref,b.request,who]);kind='salary_payment_recorded';description='Salary payment recorded for '+p.salary_month;
 }else fail(false,'Unknown salary action',400);
 // Do not copy salary amounts, references, or other private information into general activity logs.
 await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),who,a.email||null,kind,'staff_salary',e.id,description]);
 return {ok:true,id};
}
function mount(app,auth,active,pool){
 const route=(write=false)=>async(req,res)=>{
  res.set('Cache-Control','no-store, private');
  if(!req.v2Session)return res.status(401).json({error:'Sign in again using the V2 staff portal.'});
  let conn;
  try{
   if(write){conn=await pool.getConnection();await conn.beginTransaction();}
   const q=async(sql,args)=>(await (conn||pool).execute(sql,args))[0];
   const result=write?await mutate(q,req.access,req.params.employee,req.body):await read(q,req.access,req.params.employee,req.query);
   if(conn)await conn.commit();res.json(result);
  }catch(e){if(conn)await conn.rollback().catch(()=>{});if(!e.httpStatus&&e.code!=='ER_DUP_ENTRY')console.error('Private staff',e.code);res.status(e.httpStatus||(e.code==='ER_DUP_ENTRY'?409:500)).json({error:e.httpStatus?e.message:e.code==='ER_DUP_ENTRY'?'Record already exists':'Private staff service unavailable'});}
  finally{conn?.release();}
 };
 app.get('/api/v2/staff/:employee',auth,active,route());
 app.post('/api/v2/staff/:employee',auth,active,route(true));
}
module.exports={mount,read,mutate,authz,cents,decimal,selfAttendance};
