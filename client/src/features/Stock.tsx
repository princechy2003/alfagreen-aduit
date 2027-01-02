import {useState,type FormEvent} from 'react';
import {useAuth} from '../auth/AuthContext.jsx';
import {eq,query} from '../db';
import {Badge,Banner,Feedback,Metric,Page,State,Table,formValues,nepalDate,npr,useAction,useQuery} from './ui';
type Vehicle={id:string,chassis_number:string,motor_number:string|null,registration_number:string|null,model:string,variant:string|null,color:string|null,battery_capacity:string|null,motor_power:string|null,manufacture_year:number|null,purchase_price?:string,selling_price:string,branch_id:string,branch_name:string|null,status:string,reserved_for_customer_id:string|null,reserved_until:string|null,notes:string|null};
type Customer={id:string,full_name:string,phone:string|null};
const STATUSES=['available','reserved','sold','returned','in_transit','dealer_stock'];
function VehicleForm({vehicle,customers,onDone,onCancel,isOwner}:{vehicle?:Vehicle,customers:Customer[],onDone:()=>void,onCancel:()=>void,isOwner:boolean}){
 const action=useAction(onDone);
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const f=formValues(e);
  const payload:Record<string,unknown>={motor_number:f.motor_number||null,registration_number:f.registration_number||null,model:String(f.model||'').trim(),variant:f.variant||'',color:f.color||'',battery_capacity:f.battery_capacity||'',motor_power:f.motor_power||'',manufacture_year:Number(f.manufacture_year)||null,selling_price:Number(f.selling_price||0),notes:f.notes||''};
  if(isOwner){payload.chassis_number=String(f.chassis_number||'').trim();payload.purchase_price=Number(f.purchase_price||0);}
  if(!vehicle){payload.chassis_number=String(f.chassis_number||'').trim();payload.purchase_price=Number(f.purchase_price||0);}
  const ok=await action.run(()=>vehicle?query({table:'vehicles',update:payload,filters:[eq('id',vehicle.id)]}):query({table:'vehicles',insert:payload}),vehicle?'Vehicle updated':'Vehicle added');
  if(ok)onDone();
 }
 return <section className="card"><h2>{vehicle?'Edit vehicle':'Add vehicle'}</h2>{!vehicle&&<p className="muted">New vehicles enter central warehouse as available stock. Use Stock transfers to send them to a showroom.</p>}
  <form className="form-grid" onSubmit={save}>
   {(!vehicle||isOwner)&&<label>Chassis number<input name="chassis_number" required maxLength={100} defaultValue={vehicle?.chassis_number||''}/></label>}
   <label>Model<input name="model" required maxLength={100} defaultValue={vehicle?.model||''}/></label>
   <label>Variant<input name="variant" maxLength={100} defaultValue={vehicle?.variant||''}/></label>
   <label>Color<input name="color" maxLength={50} defaultValue={vehicle?.color||''}/></label>
   <label>Motor number<input name="motor_number" maxLength={100} defaultValue={vehicle?.motor_number||''}/></label>
   <label>Registration number<input name="registration_number" maxLength={100} defaultValue={vehicle?.registration_number||''}/></label>
   <label>Battery capacity<input name="battery_capacity" maxLength={50} defaultValue={vehicle?.battery_capacity||''}/></label>
   <label>Motor power<input name="motor_power" maxLength={50} defaultValue={vehicle?.motor_power||''}/></label>
   <label>Manufacture year<input name="manufacture_year" type="number" min="1990" max="2100" defaultValue={vehicle?.manufacture_year||''}/></label>
   {isOwner&&<label>Purchase price (NPR)<input name="purchase_price" type="number" min="0" step="0.01" defaultValue={vehicle?.purchase_price||0}/></label>}
   <label>Selling price (NPR)<input name="selling_price" type="number" min="0" step="0.01" required defaultValue={vehicle?.selling_price||0}/></label>
   <label className="form-span">Notes<textarea name="notes" maxLength={1000} defaultValue={vehicle?.notes||''}/></label>
   <div className="form-span"><Feedback {...action}/><div className="button-row"><button className="btn btn-primary" disabled={action.busy}>{vehicle?'Save vehicle':'Add vehicle'}</button><button type="button" className="btn btn-outline" onClick={onCancel}>Cancel</button></div></div>
  </form>
  {vehicle&&customers.length>0&&<p className="muted">This vehicle is reserved for {customers.find(c=>c.id===vehicle.reserved_for_customer_id)?.full_name||'a customer'}.</p>}
 </section>;
}
export function VehicleStockPage(){
 const {isOwner}=useAuth();
 const [search,setSearch]=useState(''),[status,setStatus]=useState(''),[adding,setAdding]=useState(false),[editing,setEditing]=useState<Vehicle|null>(null);
 const res=useQuery<Vehicle[]>({table:'vehicles',select:'*',order:[{col:'created_at',asc:false}]});
 const customers=useQuery<Customer[]>({table:'customers',select:'id,full_name,phone',order:[{col:'full_name'}]});
 const action=useAction(res.reload);
 const rows=(res.data||[]).filter(v=>(!status||v.status===status)&&(()=>{const q=search.toLowerCase();return !q||[v.model,v.variant,v.chassis_number,v.motor_number,v.registration_number,v.color].some(x=>String(x||'').toLowerCase().includes(q));})());
 const totals=STATUSES.map(s=>({status:s,count:(res.data||[]).filter(v=>v.status===s).length})).filter(x=>x.count>0);
 async function reserve(v:Vehicle,e:FormEvent<HTMLFormElement>){e.preventDefault();const f=formValues(e);if(!window.confirm('Reserve '+v.chassis_number+' for this customer?'))return;void action.run(()=>query({table:'vehicles',update:{status:'reserved',reserved_for_customer_id:f.customer,reserved_until:f.until||null},filters:[eq('id',v.id)]}),'Vehicle reserved');}
 async function release(v:Vehicle){if(!window.confirm('Release the reservation and make '+v.chassis_number+' available?'))return;void action.run(()=>query({table:'vehicles',update:{status:'available',reserved_for_customer_id:null,reserved_until:null},filters:[eq('id',v.id)]}),'Reservation released');}
 return <Page title="Vehicle stock" subtitle="Add, reserve and track every unit. Chassis-level custody lives in Stock transfers." actions={isOwner&&!adding&&!editing&&<button className="btn btn-primary" onClick={()=>setAdding(true)}>+ Add vehicle</button>}>
  <div className="filter-bar"><input aria-label="Search stock" placeholder="Search model, chassis, motor, plate…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Stock status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{STATUSES.map(s=><option key={s} value={s}>{s}</option>)}</select><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  <State {...res} onRetry={res.reload}/><Feedback {...action}/>
  {adding&&<VehicleForm isOwner={isOwner} customers={customers.data||[]} onDone={()=>{setAdding(false);res.reload();}} onCancel={()=>setAdding(false)}/>}
  {editing&&<VehicleForm key={editing.id} isOwner={isOwner} vehicle={editing} customers={customers.data||[]} onDone={()=>{setEditing(null);res.reload();}} onCancel={()=>setEditing(null)}/>}
  {res.data&&<><div className="stat-grid compact">{totals.map(t=><Metric key={t.status} title={t.status.replaceAll('_',' ')} value={t.count}/>)}{!totals.length&&<Metric title="Vehicles" value={0}/>}</div>
   <section className="card"><h2>All vehicles</h2><Table headers={['Model','Chassis / plate','Color','Price','Location','Status','Action']} rows={rows.map(v=>[
    <>{v.model}<small className="block muted">{v.variant||'—'}</small></>,
    <>{v.chassis_number}<small className="block muted">{v.registration_number||v.motor_number||'No plate'}</small></>,
    v.color||'—',npr(v.selling_price),v.branch_name||v.branch_id,<Badge value={v.status}/>,
    <div className="button-row">{['available','reserved','returned'].includes(v.status)&&(v.branch_id!=='central_warehouse'||isOwner)&&<button className="btn btn-outline" onClick={()=>{setEditing(v);setAdding(false);}}>Edit</button>}
     {v.status==='available'&&customers.data?.length?<form className="button-row" onSubmit={e=>reserve(v,e)}><select name="customer" aria-label={'Reserve '+v.chassis_number+' for customer'} required defaultValue=""><option value="">Customer…</option>{customers.data.map(c=><option key={c.id} value={c.id}>{c.full_name}</option>)}</select><input name="until" type="date" aria-label="Reserved until" min={nepalDate()}/><button className="btn btn-outline" disabled={action.busy}>Reserve</button></form>:null}
     {v.status==='reserved'&&<button className="btn btn-outline" disabled={action.busy} onClick={()=>release(v)}>Release</button>}
    </div>
   ])}/><div className="pager"><span>{rows.length} matching vehicles</span></div></section></>}
  <Banner>Purchase price is visible to the Owner only. Sold, returned and in-transit status is changed by sales, transfers and dealer dispatch only.</Banner>
 </Page>;
}
