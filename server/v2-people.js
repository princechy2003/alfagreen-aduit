'use strict';
const { randomUUID } = require('node:crypto');
const fail = (ok, message = 'Access denied', status = 403) => {
  if (!ok) throw Object.assign(new Error(message), { httpStatus: status });
};
const isAdmin = a => a.isOwner || a.roleName === 'Admin';
const has = (a, key) => a.isOwner || !!a.permissions?.has(key);
function scope(a) {
  fail(a?.userId && a.profile?.status === 'active');
  if (isAdmin(a)) return {sql:'1=1',args:[],write:true};
  fail(a.profile.branch_id, 'No branch assigned to this account');
  if (a.roleId === 'branch_mgr' && has(a,'employees')) {
    return {sql:'e.branch_id=?',args:[a.profile.branch_id],write:false};
  }
  fail(a.profile.employee_id, 'No linked employee profile');
  return {sql:'e.branch_id=? AND e.id=?',args:[a.profile.branch_id,a.profile.employee_id],write:false};
}
const fields = 'e.id,e.employee_code,e.full_name,e.phone,e.email,e.department,e.designation,CAST(e.joining_date AS CHAR) AS joining_date,e.branch_id,b.name AS branch_name,e.status';
const base = ' FROM employees e LEFT JOIN branches b ON b.id=e.branch_id WHERE e.deleted_at IS NULL AND ';
const id = s => typeof s==='string' && s.length>0 && s.length<=128;
const validDay = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const limits={full_name:255,phone:100,email:255,department:100,designation:100,joining_date:10};
function validate(body, creating) {
  const allowed = new Set([...Object.keys(limits),'employee_code','branch_id','status']);
  fail(body && typeof body==='object' && !Array.isArray(body) && Object.keys(body).every(k=>allowed.has(k)), 'Unsupported employee field',400);
  const clean={};
  for (const [k,max] of Object.entries(limits)) {
    if (!(k in body)) continue;
    const v=body[k];
    fail(v===null || typeof v==='string' && v.trim().length<=max, 'Invalid '+k,400);
    clean[k]=v?.trim()||null;
  }
  if (creating || 'full_name' in clean) fail(clean.full_name,'Full name is required',400);
  if (clean.email) fail(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email),'Invalid email',400);
  if (clean.joining_date) fail(validDay(clean.joining_date),'Use YYYY-MM-DD joining date',400);
  if ('status' in body) {fail(['active','inactive','resigned'].includes(body.status),'Invalid status',400);clean.status=body.status;}
  if (creating) {
    fail(typeof body.employee_code==='string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,49}$/.test(body.employee_code),'Enter a unique employee code (letters, numbers, hyphens or underscores)',400);
    fail(id(body.branch_id),'Select a branch',400);
    clean.employee_code=body.employee_code.toUpperCase();
    clean.branch_id=body.branch_id;
    clean.status=clean.status||'active';
  } else fail(!('employee_code' in body)&&!('branch_id' in body),'Code and branch changes require an audited reassignment workflow',400);
  fail(Object.keys(clean).length,'No changes supplied',400);
  return clean;
}
function searchFilter(query={}) {
  const search=typeof query.search==='string'?query.search.trim().slice(0,100):'';
  const status=query.status||'';
  fail(!status||['active','inactive','resigned'].includes(status),'Invalid status filter',400);
  const page=Number(query.page||1);
  fail(Number.isSafeInteger(page)&&page>=1&&page<=10000,'Invalid page',400);
  const clauses=[],args=[];
  if(search){clauses.push("(e.full_name LIKE ? OR e.employee_code LIKE ? OR e.department LIKE ?)");args.push(...Array(3).fill('%'+search+'%'));}
  if(status){clauses.push('e.status=?');args.push(status);}
  if(query.branch){fail(id(query.branch),'Invalid branch',400);clauses.push('e.branch_id=?');args.push(query.branch);}
  return {sql:clauses.length?' AND '+clauses.join(' AND '):'',args,page};
}
async function list(q,a,query){
  const s=scope(a),f=searchFilter(query);
  const where=base+s.sql+f.sql,args=[...s.args,...f.args];
  const [count]=await q('SELECT COUNT(*) AS total'+where,args);
  const rows=await q('SELECT '+fields+', EXISTS(SELECT 1 FROM user_profiles p WHERE p.employee_id=e.id AND p.status=\'active\' AND p.branch_id=e.branch_id) AS login_linked'+where+' ORDER BY e.full_name,e.id LIMIT 25 OFFSET '+((f.page-1)*25),args);
  const branches=await q("SELECT id,name FROM branches WHERE status='active'"+(s.write?'':' AND id=?')+' ORDER BY name',s.write?[]:[a.profile.branch_id]);
  return {rows,total:Number(count.total),page:f.page,branches,canEdit:s.write};
}
async function detail(q,a,key){
  const s=scope(a);fail(id(key),'Invalid record',400);
  const [employee]=await q('SELECT '+fields+base+s.sql+' AND e.id=?',[...s.args,key]);
  fail(employee,'Employee not found',404);
  let mappings=[];let mappingAvailable=true;
  try{mappings=await q('SELECT pin,first_day FROM k40_employee_map WHERE employee=? AND branch=? ORDER BY first_day',[key,employee.branch_id]);}catch(e){if(e.code!=='ER_NO_SUCH_TABLE')throw e;mappingAvailable=false;}
  const [account]=await q("SELECT p.status,r.name AS role FROM user_profiles p LEFT JOIN roles r ON r.id=p.role_id WHERE p.employee_id=? AND p.branch_id=? LIMIT 1",[key,employee.branch_id]);
  return {employee,mappings,mappingAvailable,account:account||null,canEdit:s.write};
}
async function change(q,a,key,body){
  const s=scope(a);fail(s.write);
  if(key)fail(id(key),'Invalid employee ID',400);
  const clean=validate(body,!key);
  const creating=!key;key=key||randomUUID();
  if(creating){
    const [branch]=await q("SELECT id FROM branches WHERE id=? AND status='active' FOR UPDATE",[clean.branch_id]);fail(branch,'Branch is not active',400);
    const [duplicate]=await q('SELECT id FROM employees WHERE employee_code=? LIMIT 1',[clean.employee_code]);fail(!duplicate,'Employee code already exists',409);
    await q('INSERT INTO employees (id,'+Object.keys(clean).join(',')+') VALUES ('+Array(Object.keys(clean).length+1).fill('?').join(',')+')',[key,...Object.values(clean)]);
  }else{
    const [old]=await q('SELECT id FROM employees WHERE id=? AND deleted_at IS NULL FOR UPDATE',[key]);fail(old,'Employee not found',404);
    await q('UPDATE employees SET '+Object.keys(clean).map(k=>k+'=?').join(',')+' WHERE id=?',[...Object.values(clean),key]);
  }
  await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),a.userId,a.email||null,creating?'employee_created_v2':'employee_updated_v2','employees',key,'Fields: '+Object.keys(clean).join(', ')]);
  return {id:key};
}
async function preview(q,a,body){
  fail(scope(a).write);
  fail(Array.isArray(body?.rows)&&body.rows.length>0&&body.rows.length<=100,'Preview supports 1–100 employees',400);
  const seen=new Set(),results=[];
  for(const [index,row] of body.rows.entries()){
    try{
      const clean=validate(row,true);
      fail(!seen.has(clean.employee_code),'Duplicate code in file',409);seen.add(clean.employee_code);
      const [branch]=await q("SELECT id FROM branches WHERE id=? AND status='active'",[clean.branch_id]);
      fail(branch,'Branch is not active',400);
      const [existing]=await q('SELECT id FROM employees WHERE employee_code=? LIMIT 1',[clean.employee_code]);
      fail(!existing,'Employee code already exists',409);
      results.push({row:index+1,code:clean.employee_code,valid:true});
    }catch(e){if(!e.httpStatus)throw e;results.push({row:index+1,valid:false,error:e.message});}
  }
  return {rows:results,valid:results.filter(r=>r.valid).length,total:results.length,previewOnly:true};
}
// Create a new employee and link an observed device PIN in the same transaction.
async function enrollFingerprint(q,a,b,env=process.env){
 fail(scope(a).write);
 const branch=env.K40_BRANCH,serial=env.K40_SERIAL;
 fail(branch&&serial,'Attendance device has not been configured',409);
 fail(typeof b.pin==='string'&&/^\d{1,12}$/.test(b.pin),'Select a valid PIN',400);
 const today=new Date(Date.now()+345*60000).toISOString().slice(0,10);
 fail(validDay(b.first)&&b.first<=today&&b.first>='2000-01-01','Select the correct effective date',400);
 const [lock]=await q("SELECT id FROM branches WHERE id=? AND status='active' FOR UPDATE",[branch]);fail(lock,'Attendance branch is unavailable',409);
 const [mapped]=await q('SELECT employee FROM k40_employee_map WHERE branch=? AND serial=? AND pin=?',[branch,serial,b.pin]);fail(!mapped,'PIN already linked; use the mapping history',409);
 const [seen]=await q('SELECT pin FROM k40_event WHERE branch=? AND serial=? AND pin=? LIMIT 1',[branch,serial,b.pin]);fail(seen,'No punch received yet. Scan the device and refresh after synchronization.',409);
 const code='ITH-K40-'+b.pin.padStart(4,'0');
 const [duplicate]=await q('SELECT id FROM employees WHERE (employee_code=? OR (branch_id=? AND LOWER(full_name)=LOWER(?))) AND deleted_at IS NULL LIMIT 1',[code,branch,typeof b.name==='string'?b.name.trim():'']);
 fail(!duplicate,'Employee already exists. Use Assign existing employee instead.',409);
 const {id}=await change(q,a,null,{employee_code:code,full_name:b.name,branch_id:branch,status:'active'});
 await q('INSERT INTO k40_employee_map (branch,serial,pin,employee,first_day,actor,changed) VALUES (?,?,?,?,?,?,?)',[branch,serial,b.pin,id,b.first,a.userId,new Date().toISOString()]);
 return {id,pin:b.pin};
}
function mount(app,auth,active,pool){
  const route=(fn,write=false)=>async(req,res)=>{
    res.set('Cache-Control','no-store');let db;
    try{
      if(write){db=await pool.getConnection();await db.beginTransaction();}
      const q=async(sql,args)=>(await (db||pool).execute(sql,args))[0];
      const result=await fn(q,req.access,req);
      if(db)await db.commit();res.json(result);
    }catch(e){if(db)await db.rollback().catch(()=>{});if(!e.httpStatus&&e.code!=='ER_DUP_ENTRY')console.error('V2 people',e.code);res.status(e.httpStatus||(e.code==='ER_DUP_ENTRY'?409:500)).json({error:e.httpStatus?e.message:e.code==='ER_DUP_ENTRY'?'Employee code already exists':'Employee service unavailable'});}
    finally{db?.release();}
  };
  app.post('/api/v2/fingerprint-enroll',auth,active,route((q,a,r)=>enrollFingerprint(q,a,r.body),true));
  app.get('/api/v2/employees',auth,active,route((q,a,r)=>list(q,a,r.query)));
  app.get('/api/v2/employees/:id',auth,active,route((q,a,r)=>detail(q,a,r.params.id)));
  app.post('/api/v2/employees',auth,active,route((q,a,r)=>change(q,a,null,r.body),true));
  app.patch('/api/v2/employees/:id',auth,active,route((q,a,r)=>change(q,a,r.params.id,r.body),true));
  app.post('/api/v2/employee-import-preview',auth,active,route((q,a,r)=>preview(q,a,r.body)));
}
module.exports={mount,scope,list,detail,change,preview,validate,enrollFingerprint};
