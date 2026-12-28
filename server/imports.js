const { randomUUID } = require('node:crypto');
const { HQ } = require('./dispatch');

function requireInput(valid, message) {
  if (!valid) throw Object.assign(new Error(message), { httpStatus: 400 });
}
function field(value, length, label) {
  requireInput(typeof value === 'string' && value.trim() && value.trim().length <= length, 'Invalid ' + label);
  return value.trim();
}
function decimal(value, digits = 2) {
  requireInput(typeof value === 'string' && /^\d{1,13}(\.\d+)?$/.test(value) && value.length <= 20, 'Invalid amount or exchange rate');
  const [whole, fraction = ''] = value.split('.');
  requireInput(fraction.length <= digits, 'Too many decimal places');
  return BigInt(whole + fraction.padEnd(digits,'0'));
}
const money = n => (n / 100n) + '.' + String(n % 100n).padStart(2,'0');

function calculate(body) {
  const { origin, currency, fx, units } = body;
  requireInput(['India','China'].includes(origin) && ['INR','CNY','USD','NPR'].includes(currency), 'Invalid origin or currency');
  const rate = decimal(fx,6);
  requireInput(rate > 0n && rate < 10n**14n && (currency !== 'NPR' || rate === 1000000n), 'Invalid NPR conversion rate');
  const expenses = [body.freight,body.customs,body.other_cost].map(x => decimal(x));
  requireInput(Array.isArray(units) && units.length && units.length <= 100, 'Enter 1–100 vehicles');
  const seen = new Set();
  const lines = units.map(row => {
    const chassis = field(row?.chassis,100,'chassis').toUpperCase();
    requireInput(!seen.has(chassis), 'Duplicate chassis');
    seen.add(chassis);
    const amount = decimal(row.value);
    requireInput(amount > 0n && amount < 10n**15n, 'Invalid invoice value');
    return { chassis, model:field(row.model,100,'model'), amount };
  });
  const subtotal = lines.reduce((sum,l)=>sum+l.amount,0n);
  const total = (subtotal * rate + 500000n) / 1000000n + expenses.reduce((a,b)=>a+b);
  requireInput(total < 10n**15n, 'Shipment total too large');
  // Round cumulative shares so the final allocation exactly equals the invoice plus charges.
  let weight = 0n, allocated = 0n;
  const vehicles = lines.map(({chassis,model,amount}) => {
    weight += amount;
    const cumulative = (weight * total + subtotal/2n) / subtotal;
    const cost = cumulative - allocated;
    allocated = cumulative;
    requireInput(cost > 0n && cost < 10n**12n, 'Vehicle landed cost outside supported range');
    return { chassis, model, value:money(amount), landed:money(cost) };
  });
  return { total:money(total), vehicles };
}

async function post(pool, userId, body) {
  const result = calculate(body);
  const supplier = field(body.supplier,128,'supplier');
  const batch = field(body.batch,64,'batch');
  const invoice = field(body.invoice,80,'invoice');
  const id = randomUUID();
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const [[s]] = await db.execute("SELECT company_name FROM suppliers WHERE id=? AND status='active' AND deleted_at IS NULL FOR UPDATE",[supplier]);
    const [[hq]] = await db.execute("SELECT id FROM branches WHERE id=? AND status='active' FOR UPDATE",[HQ]);
    requireInput(s && hq, 'Active supplier and central warehouse required');
    await db.execute(`INSERT INTO import_shipments
      (id,batch,supplier_id,supplier_name,invoice,origin,currency,fx,freight,customs,other_cost,landed,created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id,batch,supplier,s.company_name,invoice,body.origin,body.currency,body.fx,body.freight,body.customs,body.other_cost,result.total,userId]);
    for (const v of result.vehicles) {
      const key = randomUUID();
      await db.execute("INSERT INTO vehicles (id,chassis_number,model,purchase_price,branch_id,status) VALUES (?,?,?,?,?,'available')",
        [key,v.chassis,v.model,v.landed,HQ]);
      await db.execute('INSERT INTO import_units (vehicle_id,shipment_id,chassis,invoice_value,landed) VALUES (?,?,?,?,?)',
        [key,id,v.chassis,v.value,v.landed]);
    }
    await db.execute("INSERT INTO activity_logs (id,user_id,action,entity_type,entity_id,description) VALUES (?,?,'import','shipment',?,?)",
      [randomUUID(),userId,id,JSON.stringify({batch,units:result.vehicles.length,total:result.total})]);
    await db.commit();
    return {id,...result};
  } catch(e) {
    await db.rollback();
    throw e;
  } finally { db.release(); }
}
module.exports = { calculate, post };
