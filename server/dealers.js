const { randomUUID } = require('node:crypto');
const { HQ } = require('./dispatch');
const today = () => new Date(Date.now()+345*60000).toISOString().slice(0,10);
function check(ok,message,status=400) {
  if (!ok) throw Object.assign(new Error(message),{httpStatus:status});
}
function field(s,max=80) {
  check(typeof s==='string' && s.trim() && s.trim().length<=max,'Missing or oversized field');
  return s.trim();
}
function cents(s) {
  check(typeof s==='string' && /^\d{1,10}(\.\d{1,2})?$/.test(s),'Enter NPR with up to two decimals');
  const [a,b='']=s.split('.');
  return Number(a)*100+Number(b.padEnd(2,'0'));
}
const amount = n => (n/100).toFixed(2);
function agreement(b,day) {
  const price=cents(b.price), paid=cents(b.paid || '0');
  const deferred=['credit','partial'].includes(b.terms);
  check(price>0 && ({full:paid===price,credit:paid===0,partial:paid>0 && paid<price,consignment:paid===0})[b.terms]===true,
    'Payment must match the selected terms');
  if (deferred) {
    check(typeof b.due==='string' && /^\d{4}-\d\d-\d\d$/.test(b.due) && b.due>=day &&
      Number.isFinite(Date.parse(b.due)) && new Date(b.due).toISOString().startsWith(b.due),'Choose a valid due date today or later');
  }
  return {paid,due:deferred?b.due:null};
}

async function change(pool,actor,b,hashPassword) {
  const {action}=b;
  const owner=!!actor.ownerId;
  check((owner?['create','toggle','dispatch','payment']:['receive','sale']).includes(action),'Action unavailable',403);
  const day=today();
  let hash;
  if(action==='create') {
    check(typeof b.password==='string' && b.password.length>=12 && Buffer.byteLength(b.password)<=72,'Use 12–72 bytes for the password');
    check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(field(b.email,190)),'Check email');
    hash=await hashPassword(b.password);
  }
  const db=await pool.getConnection();
  const sql=async(q,...params)=>(await db.execute(q,params))[0];
  const dealer=action==='create'?randomUUID():field(owner?b.dealer:actor.dealerId,36);
  const id=action==='dispatch'?randomUUID():b.id;
  const pay=async n=>sql('INSERT INTO dealer_payments (id,unit_id,amount,receipt,paid_on,recorded_by) VALUES (?,?,?,?,?,?)',
    randomUUID(),id,amount(n),field(b.receipt),day,actor.ownerId);
  try {
    await db.beginTransaction();
    if(action==='create') {
      await sql('INSERT INTO dealers (id,company,location,email,password_hash) VALUES (?,?,?,?,?)',
        dealer,field(b.company,150),field(b.location,150),b.email.trim().toLowerCase(),hash);
    } else {
      const [d]=await sql('SELECT active,session_version FROM dealers WHERE id=? FOR UPDATE',dealer);
      check(d && (owner || d.active && d.session_version===actor.version),'Dealer access unavailable',403);
      if(action==='toggle') {
        check([0,1].includes(b.active),'Invalid status');
        await sql('UPDATE dealers SET active=?,session_version=session_version+1 WHERE id=?',b.active,dealer);
      } else if(action==='dispatch') {
        check(d.active,'Dealer suspended');
        const {paid,due}=agreement(b,day);
        const vehicle=field(b.vehicle,128);
        const result=await sql("UPDATE vehicles SET status='in_transit' WHERE id=? AND branch_id=? AND status='available'",vehicle,HQ);
        check(result.affectedRows===1,'Vehicle no longer available at central warehouse',409);
        await sql('INSERT INTO dealer_units (id,dealer_id,vehicle_id,terms,price,due_on,dispatched) VALUES (?,?,?,?,?,?,?)',
          id,dealer,vehicle,b.terms,b.price,due,day);
        if(paid) await pay(paid);
      } else {
        const [u]=await sql('SELECT * FROM dealer_units WHERE id=? AND dealer_id=? FOR UPDATE',field(id,36),dealer);
        check(u,'Vehicle unavailable',404);
        const consigned=u.terms==='consignment';
        if(action==='payment') {
          check(!consigned || u.sold_on,'Consignment not yet sold');
          const [p]=await sql('SELECT COALESCE(SUM(amount),0) AS paid FROM dealer_payments WHERE unit_id=?',id);
          const n=cents(b.payment);
          check(n>0 && n<=cents(String(u.price))-cents(String(p.paid)),'Payment exceeds balance or is zero');
          await pay(n);
        } else {
          const receive=action==='receive';
          check(receive?!u.received:u.received && !u.sold_on,'Vehicle already processed or awaiting receipt',409);
          const moved=await sql('UPDATE vehicles SET status=? WHERE id=? AND branch_id=? AND status=?',
            receive?'dealer_stock':'sold',u.vehicle_id,HQ,receive?'in_transit':'dealer_stock');
          check(moved.affectedRows===1,'Vehicle custody changed',409);
          if(receive) await sql('UPDATE dealer_units SET received=?,wholesale_on=? WHERE id=?',day,consigned?null:day,id);
          else {
            check(cents(b.retail)>0,'Enter retail amount');
            await sql('UPDATE dealer_units SET sold_on=?,retail_invoice=?,retail_price=?,wholesale_on=COALESCE(wholesale_on,?),due_on=COALESCE(due_on,?) WHERE id=?',
              day,field(b.invoice),b.retail,day,consigned?day:null,id);
          }
        }
      }
    }
    await sql('INSERT INTO activity_logs (id,user_id,action,entity_type,entity_id,description) VALUES (?,?,?,?,?,?)',
      randomUUID(),actor.ownerId || 'dealer_'+dealer,'dealer_'+action,'dealer',dealer,
      JSON.stringify({unit:['create','toggle'].includes(action)?null:id,day}));
    await db.commit();
    return {dealer};
  } catch(e) { await db.rollback(); throw e; }
  finally { db.release(); }
}

function report(units,payments,start,end,day=today()) {
  const within=date=>date && date>=start && date<=end;
  const totals={wholesale:0,retail:0,collections:0,due:0,overdue:0,stock:0,transit:0,wholesaleUnits:0,retailUnits:0};
  const paid=new Map();
  for(const p of payments) {
    const n=cents(String(p.amount));
    paid.set(p.unit_id,(paid.get(p.unit_id)||0)+n);
    if(within(p.paid_on)) totals.collections+=n;
  }
  const rows=units.map(u=>{
    const price=cents(String(u.price)), received=paid.get(u.id)||0;
    const balance=u.wholesale_on?price-received:0;
    totals.due+=balance;
    if(u.due_on && u.due_on<day) totals.overdue+=balance;
    if(!u.received) totals.transit++;
    else if(!u.sold_on) totals.stock++;
    if(within(u.wholesale_on)) { totals.wholesale+=price; totals.wholesaleUnits++; }
    if(within(u.sold_on)) { totals.retail+=cents(String(u.retail_price)); totals.retailUnits++; }
    return {...u,paid:amount(received),balance:amount(balance)};
  });
  for(const k of ['wholesale','retail','collections','due','overdue']) totals[k]=amount(totals[k]);
  return {totals,units:rows,payments};
}
module.exports={change,report,today,check};
