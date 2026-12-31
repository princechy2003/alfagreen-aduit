'use strict';
const fail=(ok,message='Access denied',status=403)=>{if(!ok)throw Object.assign(new Error(message),{httpStatus:status});};
const has=(a,key)=>a.isOwner||!!a.permissions?.has(key);
function scope(a){
 fail(a?.userId&&a.profile?.status==='active');
 if(a.isOwner||a.roleName==='Admin')return null;
 fail(a.profile.branch_id,'No branch assigned');
 return a.profile.branch_id;
}
const HQ='central_warehouse';
async function stock(q,a,params={}){
 const branch=scope(a);fail(has(a,'stock'));
 const args=[],clauses=[];
 if(branch){clauses.push('v.branch_id=?');args.push(branch);}
 else if(params.branch){fail(typeof params.branch==='string'&&params.branch.length<=128,'Invalid branch',400);clauses.push('v.branch_id=?');args.push(params.branch);}
 if(params.search){fail(typeof params.search==='string','Invalid search',400);clauses.push('(v.model LIKE ? OR v.chassis_number LIKE ?)');args.push(...Array(2).fill('%'+params.search.slice(0,100)+'%'));}
 const where=clauses.length?' WHERE '+clauses.join(' AND '):'';
 const page=Number(params.page||1);fail(Number.isInteger(page)&&page>=1&&page<=10000,'Invalid page',400);
 const [count]=await q('SELECT COUNT(*) AS total FROM vehicles v'+where,args);
 const rows=await q('SELECT v.id,v.chassis_number,v.model,v.color,v.status,v.branch_id,b.name AS branch_name FROM vehicles v LEFT JOIN branches b ON v.branch_id=b.id'+where+' ORDER BY v.created_at DESC,v.id LIMIT 50 OFFSET '+((page-1)*50),args);
 const counts=await q('SELECT v.status,COUNT(*) AS count FROM vehicles v'+where+' GROUP BY v.status',args);
 const branches=await q("SELECT id,name FROM branches WHERE status='active'"+(branch?' AND id=?':'')+' ORDER BY name',branch?[branch]:[]);
 const transfers=await q("SELECT t.id,v.model,v.chassis_number,t.from_branch_id,t.to_branch_id,b.name AS destination,t.status,CAST(t.requested_date AS CHAR) AS requested_date FROM inventory_transfers t JOIN vehicles v ON v.id=t.vehicle_id LEFT JOIN branches b ON b.id=t.to_branch_id WHERE t.status='in_transit' AND t.from_branch_id=?"+(branch?' AND t.to_branch_id=?':'')+' ORDER BY t.requested_date DESC LIMIT 100',branch?[HQ,branch]:[HQ]);
 return {rows,counts,branches,transfers,total:Number(count.total),page,canDispatch:!!a.isOwner,canReceive:a.roleId==='branch_mgr'};
}
async function summary(q,a){
 const branch=scope(a),metrics={};
 if(has(a,'stock')){
  const counts=await q('SELECT status,COUNT(*) AS count FROM vehicles'+(branch?' WHERE branch_id=?':'')+' GROUP BY status',branch?[branch]:[]);
  metrics.stock=counts;
 }
 if(a.isOwner||a.roleName==='Admin'||a.roleId==='branch_mgr'&&has(a,'employees')){
  const rows=await q('SELECT status,COUNT(*) AS count FROM employees WHERE deleted_at IS NULL'+(branch?' AND branch_id=?':'')+' GROUP BY status',branch?[branch]:[]);
  metrics.people=rows;
 }
 if(a.isOwner||a.roleId==='branch_mgr'||a.roleId==='accountant'&&branch){
  const today=new Date(Date.now()+345*60000).toISOString().slice(0,10);
  const [row]=await q('SELECT COUNT(*) AS count FROM finance_requests WHERE state=\'pending\''+(branch?' AND branch_id=?':''),branch?[branch]:[]);
  metrics.financePending=Number(row.count);
  const [receipts]=await q('SELECT COALESCE(SUM(h.amount),0) AS amount FROM payment_history h JOIN payments p ON p.id=h.payment_id JOIN sales s ON s.id=p.sale_id WHERE h.payment_date=?'+(branch?' AND s.branch_id=?':''),[today,...(branch?[branch]:[])]);
  metrics.reportedToday=receipts.amount;
 }
 return {metrics,scope:branch||'all',asOf:new Date().toISOString()};
}
function mount(app,auth,active,pool){
 const route=fn=>async(req,res)=>{
  res.set('Cache-Control','no-store');
  try{res.json(await fn(async(s,args)=>(await pool.execute(s,args))[0],req.access,req.query));}
  catch(e){if(!e.httpStatus)console.error('V2 operations',e.code);res.status(e.httpStatus||500).json({error:e.httpStatus?e.message:'Operations service unavailable'});}
 };
 app.get('/api/v2/stock',auth,active,route(stock));
 app.get('/api/v2/import-suppliers',auth,active,route(async(q,a)=>{scope(a);fail(a.isOwner);return {rows:await q("SELECT id,company_name FROM suppliers WHERE status='active' AND deleted_at IS NULL ORDER BY company_name",[])};}));
 app.get('/api/v2/summary',auth,active,route(summary));
 app.get('/api/v2/collectable',auth,active,route(async(q,a,params)=>{
  const scoped=scope(a);fail(has(a,'sales'));
  const branch=scoped||params.branch||null;
  fail(branch===null||(typeof branch==='string'&&branch.length<=128),'Invalid branch',400);
  return {rows:await q("SELECT p.id,s.invoice_number,s.branch_id,c.full_name,p.remaining_amount FROM payments p JOIN sales s ON s.id=p.sale_id LEFT JOIN customers c ON c.id=s.customer_id WHERE p.status<>'cancelled' AND p.remaining_amount>0"+(branch?' AND s.branch_id=?':'')+' ORDER BY s.sale_date DESC LIMIT 200',branch?[branch]:[])};
 }));
}
module.exports={scope,stock,summary,mount};
