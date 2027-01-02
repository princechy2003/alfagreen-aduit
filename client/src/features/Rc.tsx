import {useState,type FormEvent} from 'react';
import {eq,query} from '../db';
import {Badge,Banner,Feedback,Metric,Page,State,Table,formValues,useAction,useQuery} from './ui';
type Rc={id:string,sale_id:string,vehicle_id:string|null,registration_number:string|null,bluebook_number:string|null,pass_type:string,rc_status:string,rc_fee:string|null,transferred_to_name:string|null,tax_paid_until:string|null,insurance_expiry:string|null,completed_date:string|null,notes:string|null,sales?:{invoice_number:string,sale_date:string,customers?:{full_name:string,phone:string|null}|null,vehicles?:{model:string,chassis_number:string,motor_number:string|null,registration_number:string|null}|null}|null};
const PASS:Record<string,string>={required:'Pass required',completed:'Pass completed',not_required:'Pass not required'};
function statusFor(passType:string){return passType==='required'?'pending':'completed';}
export function RcPage(){
 const [search,setSearch]=useState(''),[tab,setTab]=useState('pending'),[editing,setEditing]=useState<Rc|null>(null);
 const res=useQuery<Rc[]>({table:'rc_records',select:'*, sales(invoice_number, sale_date, customers(full_name, phone), vehicles(model, chassis_number, motor_number, registration_number))',order:[{col:'created_at',asc:false}]});
 const action=useAction(res.reload);
 const rows=(res.data||[]).filter(r=>(tab==='all'||r.rc_status===tab)&&(()=>{const q=search.toLowerCase();return !q||[r.sales?.invoice_number,r.sales?.customers?.full_name,r.registration_number,r.bluebook_number,r.sales?.vehicles?.chassis_number].some(x=>String(x||'').toLowerCase().includes(q));})());
 const totals={pending:(res.data||[]).filter(r=>r.rc_status==='pending').length,completed:(res.data||[]).filter(r=>r.rc_status==='completed').length};
 async function updatePass(r:Rc,pass_type:string){
  const rc_status=statusFor(pass_type);
  void action.run(()=>query({table:'rc_records',update:{pass_type,rc_status,completed_date:rc_status==='completed'?(r.completed_date||new Date().toISOString().slice(0,10)):null},filters:[eq('id',r.id)]}),'RC status updated');
 }
 async function saveDetail(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!editing)return;const f=formValues(e);
  const pass_type=String(f.pass_type||'required'),rc_status=statusFor(pass_type);
  const registration_number=String(f.registration_number||'').trim()||null;
  await action.run(async()=>{
   await query({table:'rc_records',update:{registration_number,bluebook_number:String(f.bluebook_number||'').trim()||null,rc_fee:f.rc_fee?Number(f.rc_fee):null,transferred_to_name:String(f.transferred_to_name||'').trim()||null,tax_paid_until:f.tax_paid_until||null,insurance_expiry:f.insurance_expiry||null,pass_type,rc_status,completed_date:rc_status==='completed'?(editing.completed_date||new Date().toISOString().slice(0,10)):null,notes:String(f.notes||'').trim()||null},filters:[eq('id',editing.id)]});
   if(registration_number&&editing.vehicle_id&&editing.sales?.vehicles&&!editing.sales.vehicles.registration_number){
    try{await query({table:'vehicles',update:{registration_number},filters:[eq('id',editing.vehicle_id)]});}catch{/* sold vehicle plate stays optional here */}
   }
   setEditing(null);
  },'RC record saved');
 }
 return <Page title="RC management" subtitle="Registration certificate and bluebook tracking for every sale.">
  <div className="filter-bar"><input aria-label="Search RC records" placeholder="Search invoice, customer, chassis, plate, bluebook…" value={search} onChange={e=>setSearch(e.target.value)}/><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  <div className="tabs" role="tablist">{[['pending','Pending'],['completed','Completed'],['all','All']].map(([k,t])=><button key={k} type="button" role="tab" aria-selected={tab===k} className={tab===k?'selected':''} onClick={()=>setTab(k)}>{t}</button>)}</div>
  <State {...res} onRetry={res.reload}/><Feedback {...action}/>
  {editing&&<section className="card"><h2>RC details · {editing.sales?.invoice_number}</h2>
   <p className="muted">{editing.sales?.vehicles?.model} · Chassis {editing.sales?.vehicles?.chassis_number} · Motor {editing.sales?.vehicles?.motor_number||'—'}</p>
   <form className="form-grid" onSubmit={saveDetail}>
    <label>Registration number (plate)<input name="registration_number" maxLength={100} defaultValue={editing.registration_number||editing.sales?.vehicles?.registration_number||''}/></label>
    <label>Bluebook number<input name="bluebook_number" maxLength={100} defaultValue={editing.bluebook_number||''}/></label>
    <label>RC transfer fee (NPR)<input name="rc_fee" type="number" min="0" step="0.01" defaultValue={editing.rc_fee||''}/></label>
    <label>Transferred to name<input name="transferred_to_name" maxLength={255} defaultValue={editing.transferred_to_name||editing.sales?.customers?.full_name||''}/></label>
    <label>Tax paid until<input name="tax_paid_until" type="date" defaultValue={editing.tax_paid_until||''}/></label>
    <label>Insurance expiry<input name="insurance_expiry" type="date" defaultValue={editing.insurance_expiry||''}/></label>
    <label>Pass status<select name="pass_type" defaultValue={editing.pass_type}>{Object.entries(PASS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label className="form-span">Notes<textarea name="notes" maxLength={1000} defaultValue={editing.notes||''}/></label>
    <div className="form-span"><div className="button-row"><button className="btn btn-primary" disabled={action.busy}>Save RC record</button><button type="button" className="btn btn-outline" onClick={()=>setEditing(null)}>Cancel</button></div></div>
   </form>
  </section>}
  {res.data&&<><div className="stat-grid"><Metric title="RC pending" value={totals.pending}/><Metric title="RC completed" value={totals.completed}/><Metric title="Records shown" value={rows.length}/></div>
   <section className="card"><h2>RC records</h2><Table headers={['Invoice','Customer','Vehicle','Plate','Pass status','RC status','Completed','Action']} rows={rows.map(r=>[<strong>{r.sales?.invoice_number||'—'}</strong>,r.sales?.customers?.full_name||'—',<>{r.sales?.vehicles?.model||'—'}<small className="block muted">{r.sales?.vehicles?.chassis_number||''}</small></>,r.registration_number||r.sales?.vehicles?.registration_number||'—',<select aria-label={'Pass status for '+(r.sales?.invoice_number||'record')} value={r.pass_type} onChange={e=>void updatePass(r,e.target.value)} disabled={action.busy}>{Object.entries(PASS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>,<Badge value={r.rc_status}/>,r.completed_date||'—',<button className="btn btn-outline" onClick={()=>setEditing(r)}>Details</button>])}/></section></>}
  <Banner>A sales invoice creates the RC record automatically. Pass completed or pass not required marks the record complete. Old sales without an RC record stay unchanged.</Banner>
 </Page>;
}
