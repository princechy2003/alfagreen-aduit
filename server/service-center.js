'use strict';
const {randomUUID}=require('node:crypto');
const {scope}=require('./v2-operations');
const fail=(ok,msg='Access denied',status=403)=>{if(!ok)throw Object.assign(new Error(msg),{httpStatus:status});};
const allowed=a=>{const branch=scope(a);fail(!a.suspended&&(a.isOwner||a.permissions?.has('service')));return branch;};
const key=v=>typeof v==='string'&&v.length>0&&v.length<=128;
const text=(v,max,required=false)=>{fail(v==null||typeof v==='string','Invalid text',400);const s=(v||'').trim();fail(s.length<=max&&(!required||s),'Required field or invalid length',400);return s||null;};
const qty=v=>{fail(/^\d+$/.test(String(v))&&Number(v)>=1&&Number(v)<=100000,'Enter a positive whole quantity',400);return Number(v);};
const money=v=>{fail(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(String(v)),'Enter a valid nonnegative NPR amount (max two decimals)',400);return Number(v).toFixed(2);};
const cents=v=>Math.round(Number(v)*100);
const request=v=>{fail(typeof v==='string'&&/^[a-f0-9-]{36}$/i.test(v),'Missing request identifier',400);return v;};
const day=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const today=()=>new Date(Date.now()+345*60000).toISOString().slice(0,10);
const open=j=>fail(!['completed','cancelled'].includes(j.status),'Completed or cancelled jobs cannot be changed',409);
async function branchCheck(q,a,requested){const fixed=allowed(a);const branch=fixed||requested;fail(key(branch)&&(!fixed||!requested||requested===fixed),'Select your service branch',403);const [b]=await q("SELECT id FROM branches WHERE id=? AND status='active' AND id<>'central_warehouse'",[branch]);fail(b,'Select an active showroom branch',400);return branch;}
async function job(q,a,id,lock=false){
 const fixed=allowed(a);fail(key(id),'Invalid job',400);
 const [r]=await q('SELECT j.* FROM service_jobs j WHERE j.id=?'+(fixed?' AND j.branch_id=?':'')+(lock?' FOR UPDATE':''),fixed?[id,fixed]:[id]);fail(r,'Job not found',404);return r;
}
async function audit(q,a,id,action,desc){await q('INSERT INTO activity_logs (id,user_id,user_email,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?,?)',[randomUUID(),a.userId,a.email||null,action,'service_jobs',id,desc]);}
async function list(q,a,b={}){
 const fixed=allowed(a);const branch=fixed||b.branch||null;fail(!fixed||!b.branch||b.branch===fixed,'Branch access denied');
 const search=text(b.search,100)||'';const status=b.status||'';fail(!status||['open','in_progress','waiting_parts','completed','cancelled'].includes(status),'Invalid status',400);
 const page=Number(b.page||1);fail(Number.isInteger(page)&&page>=1&&page<=10000,'Invalid page',400);
 const where=['1=1'],args=[];if(branch){where.push('j.branch_id=?');args.push(branch);}if(status){where.push('j.status=?');args.push(status);}if(search){where.push('(j.job_number LIKE ? OR j.vehicle_number_text LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ? OR d.machine_model LIKE ?)');args.push(...Array(5).fill('%'+search+'%'));}
 const from=' FROM service_jobs j LEFT JOIN customers c ON c.id=j.customer_id AND c.branch_id=j.branch_id LEFT JOIN service_job_details d ON d.job_id=j.id LEFT JOIN branches b ON b.id=j.branch_id WHERE '+where.join(' AND ');
 const [count]=await q('SELECT COUNT(*) n'+from,args);
 const rows=await q('SELECT j.id,j.job_number,j.vehicle_number_text,j.technician,j.status,j.labor_cost,j.parts_cost,j.total_cost,j.warranty_covered,j.branch_id,b.name AS branch_name,c.full_name AS customer,c.phone,d.machine_model,CAST(COALESCE(d.received_on,DATE(j.created_at)) AS CHAR) AS received_on'+from+' ORDER BY j.created_at DESC,j.id LIMIT 40 OFFSET '+((page-1)*40),args);
 const branches=await q("SELECT id,name FROM branches WHERE status='active' AND id<>'central_warehouse'"+(fixed?' AND id=?':'')+' ORDER BY name',fixed?[fixed]:[]);
 const employees=await q("SELECT id,full_name,branch_id FROM employees WHERE status='active' AND deleted_at IS NULL"+(fixed?' AND branch_id=?':'')+' ORDER BY full_name',fixed?[fixed]:[]);
 return {rows,total:Number(count.n),page,branches,employees};
}
async function detail(q,a,id){
 const j=await job(q,a,id);
 const [data]=await q('SELECT j.id,j.job_number,j.vehicle_number_text,j.technician,j.status,j.problem_description,j.labor_cost,j.parts_cost,j.total_cost,j.warranty_covered,j.warranty_notes,j.branch_id,b.name AS branch_name,c.full_name AS customer,c.phone,d.machine_model,CAST(COALESCE(d.received_on,DATE(j.created_at)) AS CHAR) AS received_on FROM service_jobs j LEFT JOIN service_job_details d ON d.job_id=j.id LEFT JOIN customers c ON c.id=j.customer_id AND c.branch_id=j.branch_id LEFT JOIN branches b ON b.id=j.branch_id WHERE j.id=?',[id]);
 const stock=await q('SELECT l.id,p.part_name,p.part_number,l.quantity,l.unit_price FROM service_job_parts l JOIN spare_parts p ON p.id=l.spare_part_id WHERE l.job_id=? ORDER BY l.id',[id]);
 const outside=await q('SELECT id,part_name,quantity,supplier,purchase_amount,customer_charge,reference_note FROM service_outside_parts WHERE job_id=? ORDER BY created_at,id',[id]);
 const available=await q("SELECT id,part_name,part_number,quantity_in_stock,selling_price FROM spare_parts WHERE branch_id=? AND status='active' AND deleted_at IS NULL AND quantity_in_stock>0 ORDER BY part_name LIMIT 1000",[j.branch_id]);
 return {job:data,stock,outside,available,outsideCost:(outside.reduce((sum,p)=>sum+cents(p.purchase_amount),0)/100).toFixed(2)};
}
async function mutate(q,a,b){
 allowed(a);const action=b.action;
 if(action==='create'){
  const branch=await branchCheck(q,a,b.branch),id=request(b.request),name=text(b.customer,255,true),phone=text(b.phone,100,true),machine=text(b.machine,150,true),number=text(b.number,100,true),problem=text(b.problem,4000,true);
  fail(day(b.received)&&b.received<=today(),'Use a valid received date, not in the future',400);
  const [tech]=await q("SELECT id,full_name FROM employees WHERE id=? AND branch_id=? AND status='active' AND deleted_at IS NULL",[b.technician,branch]);fail(tech,'Select an active technician in this branch',400);
  const labor=money(b.labor||'0'),warranty=b.warranty===true?1:0;
  const matches=await q('SELECT id FROM customers WHERE branch_id=? AND full_name=? AND phone=? LIMIT 2 FOR UPDATE',[branch,name,phone]);
  fail(matches.length<2,'Duplicate customer records require review',409);
  const customer=matches[0]?.id||randomUUID();
  if(!matches.length)await q('INSERT INTO customers (id,full_name,phone,branch_id) VALUES (?,?,?,?)',[customer,name,phone,branch]);
  await q("INSERT INTO service_jobs (id,vehicle_number_text,customer_id,problem_description,technician,labor_cost,parts_cost,total_cost,warranty_covered,warranty_notes,branch_id,status) VALUES (?,?,?,?,?,?,0,?,?,?,?,'open')",[id,number,customer,problem,tech.full_name,labor,labor,warranty,text(b.warranty_notes,1000),branch]);
  await q('INSERT INTO service_job_details (job_id,machine_model,technician_employee_id,received_on,created_by) VALUES (?,?,?,?,?)',[id,machine,tech.id,b.received,a.userId]);
  await audit(q,a,id,'service_job_created','Service intake recorded');
  return {ok:true,id};
 }
 if(action==='stock_move'){
  fail(key(b.part),'Invalid part',400);const count=qty(b.quantity),type=b.type,price=money(b.unit_price||'0');fail(['purchase','sale','adjustment'].includes(type),'Invalid movement type',400);
  const fixed=allowed(a);const [p]=await q("SELECT id,branch_id,quantity_in_stock FROM spare_parts WHERE id=? AND status='active' AND deleted_at IS NULL FOR UPDATE",[b.part]);fail(p&&(!fixed||p.branch_id===fixed),'Part not found',404);
  const delta=type==='purchase'?count:type==='sale'?-count:b.direction==='in'?count:-count;
  fail(type!=='adjustment'||['in','out'].includes(b.direction),'Choose adjustment direction',400);
  fail(Number(p.quantity_in_stock)+delta>=0,'Insufficient stock',409);
  await q('INSERT INTO spare_part_transactions (id,spare_part_id,type,quantity_change,unit_price,reference_note,performed_by) VALUES (?,?,?,?,?,?,?)',[request(b.request),p.id,type,delta,price,text(b.note,500,true),a.userId]);
  const [updated]=await q('SELECT quantity_in_stock FROM spare_parts WHERE id=?',[p.id]);fail(Number(updated.quantity_in_stock)===Number(p.quantity_in_stock)+delta,'Stock ledger configuration error',409);
  return {ok:true};
 }
 const j=await job(q,a,b.job,true);open(j);
 if(action==='stock_part'){
  const count=qty(b.quantity);fail(key(b.part),'Choose a stock part',400);
  const [p]=await q("SELECT id,quantity_in_stock,selling_price FROM spare_parts WHERE id=? AND branch_id=? AND status='active' AND deleted_at IS NULL FOR UPDATE",[b.part,j.branch_id]);fail(p,'Part not in this job branch',404);fail(Number(p.quantity_in_stock)>=count,'Insufficient stock',409);
  const price=money(p.selling_price);fail(cents(j.labor_cost)+cents(j.parts_cost)+cents(price)*count<=999999999999,'Job total too large',400);
  await q('INSERT INTO service_job_parts (id,job_id,spare_part_id,quantity,unit_price) VALUES (?,?,?,?,?)',[request(b.request),j.id,p.id,count,price]);
  const [updated]=await q('SELECT quantity_in_stock FROM spare_parts WHERE id=?',[p.id]);const [updatedJob]=await q('SELECT parts_cost,total_cost FROM service_jobs WHERE id=?',[j.id]);
  fail(Number(updated.quantity_in_stock)===Number(p.quantity_in_stock)-count&&cents(updatedJob.parts_cost)===cents(j.parts_cost)+cents(price)*count&&cents(updatedJob.total_cost)===cents(j.labor_cost)+cents(updatedJob.parts_cost),'Service stock ledger configuration error',409);
  await audit(q,a,j.id,'service_stock_used','Stock part and quantity recorded');return {ok:true};
 }
 if(action==='outside_part'){
  const count=qty(b.quantity),purchase=money(b.purchase),charge=money(b.charge);fail(cents(j.parts_cost)+cents(charge)+cents(j.labor_cost)<=999999999999,'Job total too large',400);
  await q('INSERT INTO service_outside_parts (id,job_id,part_name,quantity,supplier,purchase_amount,customer_charge,reference_note,created_by) VALUES (?,?,?,?,?,?,?,?,?)',[request(b.request),j.id,text(b.name,255,true),count,text(b.supplier,255,true),purchase,charge,text(b.reference,500),a.userId]);
  await q('UPDATE service_jobs SET parts_cost=parts_cost+? WHERE id=?',[charge,j.id]);
  const [updated]=await q('SELECT parts_cost,total_cost FROM service_jobs WHERE id=?',[j.id]);fail(cents(updated.parts_cost)===cents(j.parts_cost)+cents(charge)&&cents(updated.total_cost)===cents(j.labor_cost)+cents(updated.parts_cost),'Service cost ledger configuration error',409);
  await audit(q,a,j.id,'service_outside_part','External purchase and customer charge recorded separately');return {ok:true};
 }
 if(action==='update'){
  const status=b.status;fail(['open','in_progress','waiting_parts','completed','cancelled'].includes(status),'Invalid status',400);
  if(status==='cancelled'){const [stock]=await q('SELECT COUNT(*) n FROM service_job_parts WHERE job_id=?',[j.id]);const [out]=await q('SELECT COUNT(*) n FROM service_outside_parts WHERE job_id=?',[j.id]);fail(!Number(stock.n)&&!Number(out.n),'Cannot cancel a job with used or purchased parts; contact owner for correction',409);}
  const labor=money(b.labor);fail(cents(labor)+cents(j.parts_cost)<=999999999999,'Job total too large',400);
  await q('UPDATE service_jobs SET labor_cost=?,status=?,warranty_covered=?,warranty_notes=? WHERE id=?',[labor,status,b.warranty===true?1:0,text(b.warranty_notes,1000),j.id]);
  await audit(q,a,j.id,'service_job_updated','Job status and labor updated');return {ok:true};
 }
 fail(false,'Unknown service action',400);
}
function mount(app,auth,active,pool){const route=(fn,write=false)=>async(req,res)=>{res.set('Cache-Control','no-store, private');let conn;try{if(!req.v2Session)return res.status(401).json({error:'Sign in to the current ERP'});if(write){conn=await pool.getConnection();await conn.beginTransaction();}const q=async(s,args)=>(await(conn||pool).execute(s,args))[0];const result=await fn(q,req.access,write?req.body||{}:req.query);if(conn)await conn.commit();res.json(result);}catch(e){if(conn)await conn.rollback().catch(()=>{});if(!e.httpStatus&&e.code!=='ER_DUP_ENTRY')console.error('Service center',e.code);res.status(e.httpStatus||(e.code==='ER_DUP_ENTRY'?409:500)).json({error:e.httpStatus?e.message:e.code==='ER_DUP_ENTRY'?'This request was already recorded. Refresh before retry.':'Service center unavailable'});}finally{conn?.release();}};
 app.get('/api/v2/service',auth,active,route(list));
 app.get('/api/v2/service-job',auth,active,route((q,a,b)=>detail(q,a,b.id)));
 app.post('/api/v2/service',auth,active,route(mutate,true));
}
module.exports={mount,list,detail,mutate,money,qty};
