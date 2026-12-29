const {randomUUID}=require('node:crypto');
function ensure(condition,message='Access denied'){
  if(!condition)throw Object.assign(new Error(message),{safe:true});
}
function money(v){
  ensure(['string','number'].includes(typeof v)&&/^\d{1,10}(\.\d{1,2})?$/.test(String(v)),'Invalid NPR amount');
  return Math.round(Number(v)*100);
}
const npr=n=>(n/100).toFixed(2);
const date=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d);
function note(s){
  ensure(typeof s==='string'&&s.trim()&&s.length<=255,'Provide a reference or reason (up to 255 characters)');
  return s.trim();
}
async function post(q,a,b,now=new Date()){
  const stamp=now.toISOString(),today=new Date(+now+345*60000).toISOString().slice(0,10);
  const me=a.userId,owner=a.isOwner,manager=owner||a.roleId==='branch_mgr';
  const finance=manager||a.roleId==='accountant';
  const can=k=>owner||a.permissions.has(k);
  const name=a.profile.full_name||a.profile.email||me;
  const action=b.action,branch=a.branchId||b.branch;
  ensure(me && (a.branchId||owner||a.roleName==='Admin'||a.roleId==='accountant'));
  if(action==='branches'){
    ensure(finance||can('sales')||can('expenses'));
    return {today,finance,branches:await q('SELECT id,name FROM branches'+(a.branchId?' WHERE id=?':''),a.branchId?[a.branchId]:[])};
  }
  if(action==='insights'){
    ensure(owner);
    const where=branch?' AND s.branch_id=?':'',tail=branch?[branch]:[];
    const [payments]=await q("SELECT COALESCE(SUM(h.amount),0) AS collected FROM payment_history h JOIN payments p ON p.id=h.payment_id JOIN sales s ON s.id=p.sale_id WHERE h.payment_date=?"+where,[today,...tail]);
    const [due]=await q("SELECT COALESCE(SUM(p.remaining_amount),0) AS outstanding FROM payments p JOIN sales s ON s.id=p.sale_id WHERE p.status<>'cancelled'"+where,tail);
    const [sales]=await q('SELECT COALESCE(SUM(s.sale_price),0) AS revenue,COALESCE(SUM(v.purchase_price),0) AS costs,COUNT(CASE WHEN v.purchase_price IS NULL OR v.purchase_price<=0 THEN 1 END) AS unknown FROM sales s JOIN vehicles v ON v.id=s.vehicle_id WHERE s.sale_date BETWEEN ? AND ?'+where,[today.slice(0,7)+'-01',today,...tail]);
    const [expense]=await q('SELECT COALESCE(SUM(s.amount),0) AS expenses FROM expenses s WHERE s.deleted_at IS NULL AND s.expense_date BETWEEN ? AND ?'+where,[today.slice(0,7)+'-01',today,...tail]);
    return {...payments,...due,...sales,...expense};
  }
  if(action==='report'){
    ensure(finance && date(b.start)&&date(b.end)&&b.start<=b.end && Date.parse(b.end)-Date.parse(b.start)<=370*86400000,'Select a range of up to 371 days or check reporting access');
    const where=branch?' AND s.branch_id=?':'',tail=branch?[branch]:[],args=[b.start,b.end,...tail];
    const sales=await q('SELECT s.branch_id,s.invoice_number,s.sale_price,CAST(s.sale_date AS CHAR) AS sale_date,v.model FROM sales s JOIN vehicles v ON v.id=s.vehicle_id WHERE s.sale_date BETWEEN ? AND ?'+where,args);
    const dues=await q("SELECT s.branch_id,s.invoice_number,p.remaining_amount FROM payments p JOIN sales s ON s.id=p.sale_id WHERE p.status<>'cancelled' AND p.remaining_amount>0"+where,tail);
    const receipts=await q('SELECT s.branch_id,s.invoice_number,c.full_name,h.id,h.amount,h.payment_type,CAST(h.payment_date AS CHAR) AS payment_date,h.created_by_name,h.created_by,r.number,r.bank_ref,r.checked_by,r.proof,r.original_id FROM payment_history h JOIN payments p ON p.id=h.payment_id JOIN sales s ON s.id=p.sale_id LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN finance_receipts r ON BINARY r.entry_id=BINARY h.id WHERE h.payment_date BETWEEN ? AND ?'+where+' ORDER BY h.payment_date DESC,r.number DESC',args);
    const expenses=await q('SELECT s.branch_id,CAST(s.expense_date AS CHAR) AS expense_date,s.description,s.amount FROM expenses s WHERE s.deleted_at IS NULL AND s.expense_date BETWEEN ? AND ?'+where,args);
    const days=await q('SELECT s.* FROM finance_days s WHERE s.workday BETWEEN ? AND ?'+where+' ORDER BY workday DESC',args);
    const requests=await q("SELECT s.* FROM finance_requests s WHERE (s.state='pending' OR s.submitted BETWEEN ? AND ?)"+where+' ORDER BY submitted DESC',args);
    const stock=await q("SELECT s.branch_id,s.model,s.chassis_number,s.status,s.created_at FROM vehicles s WHERE s.status IN ('available','reserved','in_transit')"+where,tail);
    return {today,me,owner,manager,sales,dues,receipts,expenses,days,requests,stock};
  }
  if(action==='collect'||action==='correct'){
    ensure(can('sales'));
    const collecting=action==='collect';
    const [p]=await q('SELECT p.id,p.remaining_amount,p.status,s.branch_id,s.invoice_number,s.sale_date FROM payments p JOIN sales s ON s.id=p.sale_id '+(collecting?'WHERE p.id=?':'JOIN payment_history h ON h.payment_id=p.id WHERE h.id=?')+' FOR UPDATE',[b.id]);
    ensure(p && p.branch_id && (!a.branchId||a.branchId===p.branch_id)&&p.status!=='cancelled');
    if(!collecting){
      const [h]=await q('SELECT amount FROM payment_history WHERE id=?',[b.id]);
      ensure(Number(h.amount)>0 && !(await q("SELECT id FROM finance_requests WHERE kind='reverse' AND item=? AND state<>'rejected'",[b.id])).length,'Invalid or duplicate correction');
      await q("INSERT INTO finance_requests (id,branch_id,kind,item,amount,reason,requester,requester_name,state,submitted) VALUES (?,?,'reverse',?,?,?,?,?,'pending',?)",[randomUUID(),p.branch_id,b.id,h.amount,note(b.reason),me,name,today]);
      return {ok:true};
    }
    const cents=money(b.amount);
    ensure(cents>0&&cents<=money(p.remaining_amount),'Payment exceeds outstanding balance or is zero');
    ensure(['cash','bank','online','cheque','finance'].includes(b.method),'Invalid payment method');
    ensure(b.day===today,'Use today’s Nepal date');
    const sold=p.sale_date instanceof Date?p.sale_date.toISOString().slice(0,10):p.sale_date;
    ensure(sold<=today,'Verify the invoice date before collecting');
    const ref=b.method==='cash'?null:note(b.reference);
    ensure(!ref||ref.length<=120,'Reference too long');
    ensure(typeof b.request==='string'&&/^[a-f0-9-]{36}$/.test(b.request),'Invalid request ID');
    await requireOpen(q,p.branch_id,today);
    const id=randomUUID();
    const result=await q('INSERT INTO finance_receipts (entry_id,request_id,bank_ref) VALUES (?,?,?)',[id,b.request,ref]);
    await q('INSERT INTO payment_history (id,payment_id,amount,payment_type,payment_date,notes,created_by,created_by_name) VALUES (?,?,?,?,?,?,?,?)',[id,p.id,npr(cents),b.method,today,String(b.notes||'').slice(0,500),me,name]);
    return {number:result.insertId,invoice:p.invoice_number,day:today,collector:name,amount:npr(cents),method:b.method};
  }
  if(action==='expense'){
    ensure(can('expenses')&&branch);
    const id=randomUUID().replaceAll('-','');
    ensure(money(b.amount)>0 && b.day===today,'Enter a positive expense for today');
    ensure((await q('SELECT id FROM branches WHERE id=?',[branch])).length && (await q('SELECT id FROM expense_categories WHERE id=?',[b.category])).length,'Choose a valid branch and category');
    await q("INSERT INTO finance_requests (id,branch_id,kind,item,amount,reason,requester,requester_name,state,submitted) VALUES (?,?,'expense',?,?,?,?,?,'pending',?)",[id,branch,b.category,b.amount,note(b.reason),me,name,today]);
    if(b.document){
      ensure(typeof b.document==='string' && b.document.length<2000100 && /^data:(image[/](jpeg|png)|application[/]pdf);base64,[a-zA-Z0-9+/]+=*$/.test(b.document),'Invalid attachment');
      await q('INSERT INTO finance_files (request_id,attachment) VALUES (?,?)',[id,b.document]);
      await q("UPDATE finance_requests SET document_path='private' WHERE id=?",[id]);
    }
    return {id};
  }
  ensure(finance);
  if(action==='attachment'){
    const [row]=await q('SELECT r.branch_id,f.attachment FROM finance_files f JOIN finance_requests r ON r.id=f.request_id WHERE r.id=?',[b.id]);
    ensure(row && (!a.branchId||a.branchId===row.branch_id));
    return {attachment:row.attachment};
  }
  if(action==='review'){
    const [r]=await q("SELECT * FROM finance_requests WHERE id=? AND state='pending' FOR UPDATE",[b.id]);
    ensure(r&&r.requester!==me&&(!a.branchId||a.branchId===r.branch_id)&&(r.kind==='reverse'?owner:manager),'Independent approval required');
    ensure(typeof b.approve==='boolean');
    if(b.approve && r.kind==='expense'){
      await q('INSERT INTO expenses (id,branch_id,expense_date,category_id,description,amount,receipt_url,created_by,created_by_name) VALUES (?,?,?,?,?,?,?,?,?)',[r.id,r.branch_id,r.submitted,r.item,r.reason,r.amount,null,r.requester,r.requester_name]);
    }else if(b.approve){
      const [h]=await q('SELECT h.*,p.paid_amount FROM payment_history h JOIN payments p ON p.id=h.payment_id WHERE h.id=? FOR UPDATE',[r.item]);
      ensure(h&&Number(h.amount)>0&&money(h.paid_amount)>=money(h.amount),'Check receipt balance');
      await requireOpen(q,r.branch_id,today);
      const id=randomUUID();
      await q('INSERT INTO finance_receipts (entry_id,original_id,request_id) VALUES (?,?,?)',[id,h.id,r.id]);
      await q('INSERT INTO payment_history (id,payment_id,amount,payment_type,payment_date,notes,created_by,created_by_name) VALUES (?,?,?,?,?,?,?,?)',[id,h.payment_id,'-'+h.amount,h.payment_type,today,'Reversal of '+h.id,me,name]);
    }
    await q('UPDATE finance_requests SET state=?,reviewer=?,decision=?,decided=? WHERE id=?',[b.approve?'approved':'rejected',me,note(b.reason),stamp,r.id]);
    return {ok:true};
  }
  if(action==='verify'){
    const [h]=await q('SELECT h.created_by,s.branch_id FROM payment_history h JOIN payments p ON p.id=h.payment_id JOIN sales s ON s.id=p.sale_id WHERE h.id=? FOR UPDATE',[b.id]);
    ensure(h&&h.created_by!==me&&(!a.branchId||a.branchId===h.branch_id),'Another person must verify');
    const r=await q('UPDATE finance_receipts SET checked_by=?,proof=?,checked_at=? WHERE entry_id=? AND checked_by IS NULL',[me,note(b.reason),stamp,b.id]);
    ensure(r.affectedRows===1,'Already verified or legacy entry');
    return {ok:true};
  }
  ensure(branch&&(await q('SELECT id FROM branches WHERE id=? FOR UPDATE',[branch])).length,'Select one branch');
  if(action==='open'){
    ensure(!(await q('SELECT workday FROM finance_days WHERE branch_id=? AND counted IS NULL',[branch])).length,'Close the previous register first');
    await q('INSERT INTO finance_days (branch_id,workday,opening,opened_by) VALUES (?,?,?,?)',[branch,today,npr(money(b.opening)),me]);
  }else if(action==='close'){
    ensure(date(b.day)&&b.day<=today);
    const d=await requireOpen(q,branch,b.day);
    const [row]=await q("SELECT COALESCE(SUM(h.amount),0) AS cash FROM payment_history h JOIN payments p ON p.id=h.payment_id JOIN sales s ON s.id=p.sale_id WHERE s.branch_id=? AND h.payment_date=? AND h.payment_type='cash'",[branch,b.day]);
    const expected=money(d.opening)+Math.round(Number(row.cash)*100)-money(b.deposited)-money(b.withdrawn);
    await q('UPDATE finance_days SET counted=?,deposited=?,withdrawn=?,expected=?,evidence=?,closed_by=? WHERE branch_id=? AND workday=?',[npr(money(b.counted)),b.deposited,b.withdrawn,npr(expected),note(b.reason),me,branch,b.day]);
    return {expected:npr(expected),difference:npr(money(b.counted)-expected)};
  }else if(action==='sign'){
    ensure(manager && date(b.day));
    const r=await q('UPDATE finance_days SET verified_by=?,review=? WHERE branch_id=? AND workday=? AND closed_by<>? AND verified_by IS NULL',[me,note(b.reason),branch,b.day,me]);
    ensure(r.affectedRows===1,'Requires independent review of a closed register');
  }else ensure(false);
  return {ok:true};
}
async function requireOpen(q,branch,day){
  const [d]=await q('SELECT opening,counted FROM finance_days WHERE branch_id=? AND workday=? FOR UPDATE',[branch,day]);
  ensure(d && d.counted==null,'Ask the accountant to open today’s branch register first');
  return d;
}
function mount(app,auth,active,pool){
  app.post('/api/finance',auth,active,async(req,res)=>{
    let db;
    res.set('Cache-Control','no-store');
    try{
      db=await pool.getConnection();
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await db.beginTransaction();
      const result=await post(async(s,args)=>(await db.execute(s,args))[0],req.access,req.body);
      await db.commit();
      res.json(result);
    }catch(e){
      if(db)await db.rollback();
      if(process.env.NODE_ENV==='test')console.error(e.code,e.message);
      res.status(e.safe?400:e.code==='ER_DUP_ENTRY'?409:500).json({error:e.safe?e.message:e.code==='ER_DUP_ENTRY'?'Duplicate reference or already recorded':'Financial transaction failed'});
    }finally{db?.release()}
  });
}
module.exports={post,mount};
