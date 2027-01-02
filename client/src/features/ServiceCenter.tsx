import {useState,type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {Page,State,Table,Metric,Badge,Feedback,formValues,post,useAction,useResource,nepalDate,npr} from './ui';
type Job={id:string,job_number:string,customer:string,phone:string,machine_model:string|null,vehicle_number_text:string,technician:string,status:string,received_on:string,branch_id:string,branch_name:string,problem_description:string,labor_cost:string,parts_cost:string,total_cost:string,warranty_covered:number,warranty_notes:string|null};
type Directory={rows:Job[],total:number,page:number,branches:{id:string,name:string}[],employees:{id:string,full_name:string,branch_id:string}[]};
type Detail={job:Job,stock:{id:string,part_name:string,quantity:number,unit_price:string}[],outside:{id:string,part_name:string,supplier:string,quantity:number,purchase_amount:string,customer_charge:string,reference_note:string|null}[],available:{id:string,part_name:string,quantity_in_stock:number,selling_price:string}[],outsideCost:string};
const statuses=['open','in_progress','waiting_parts','completed','cancelled'];
function StatusOptions(){return <>{statuses.map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</>}
function Intake({directory,onDone,onCancel}:{directory:Directory,onDone:(id:string)=>void,onCancel:()=>void}){
 const [branch,setBranch]=useState(directory.branches.length===1?directory.branches[0].id:'');
 const action=useAction();const [request]=useState(()=>crypto.randomUUID());
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=formValues(e);let id='';if(await action.run(async()=>{const r=await post<{id:string}>('/api/v2/service',{...f,action:'create',request,warranty:f.warranty==='on'});id=r.id;},'Job created'))onDone(id);}
 return <section className="card"><h2>Receive a machine</h2><form className="form-grid" onSubmit={save}>
 <label>Branch<select name="branch" required value={branch} onChange={e=>setBranch(e.target.value)}><option value="">Choose branch</option>{directory.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
 <label>Received date<input name="received" type="date" required max={nepalDate()} defaultValue={nepalDate()}/></label>
 <label>Customer name<input name="customer" maxLength={255} required/></label><label>Phone number<input name="phone" type="tel" maxLength={100} required/></label>
 <label>Machine / vehicle model<input name="machine" maxLength={150} required/></label><label>Registration / chassis / serial number<input name="number" maxLength={100} required/></label>
 <label>Technician<select key={branch} name="technician" required><option value="">Choose technician</option>{directory.employees.filter(e=>e.branch_id===branch).map(e=><option key={e.id} value={e.id}>{e.full_name}</option>)}</select></label>
 <label>Labour charge (NPR)<input type="number" name="labor" min="0" step="0.01" defaultValue="0" required/></label>
 <label className="form-span">Reported issue / work requested<textarea name="problem" maxLength={4000} required/></label>
 <label className="check-label"><input type="checkbox" name="warranty"/> Warranty covered</label>
 <label>Warranty notes<input name="warranty_notes" maxLength={1000}/></label>
 <div className="form-span"><Feedback {...action}/><div className="button-row"><button className="btn btn-primary" disabled={action.busy}>Create job</button><button type="button" className="btn btn-outline" onClick={onCancel}>Cancel</button></div></div>
 </form></section>;
}
function JobDetail({id,onClose,onChange}:{id:string,onClose:()=>void,onChange:()=>void}){
 const res=useResource<Detail>('/api/v2/service-job?id='+encodeURIComponent(id));
 const action=useAction(()=>{res.reload();onChange();});const [part,setPart]=useState('');const [request,setRequest]=useState(()=>crypto.randomUUID());
 async function submit(e:FormEvent<HTMLFormElement>,kind:string){e.preventDefault();const form=e.currentTarget;const f=formValues(e);if(kind==='update'&&['completed','cancelled'].includes(String(f.status))&&!window.confirm('Finish this job? Completed or cancelled jobs cannot be edited.'))return;
 const ok=await action.run(()=>post('/api/v2/service',{...f,action:kind,job:id,request,warranty:f.warranty==='on'}));if(ok){setRequest(crypto.randomUUID());if(kind!=='update'){form.reset();setPart('');}}}
 const d=res.data,j=d?.job,p=d?.available.find(x=>x.id===part);
 return <section className="card"><div className="page-head"><h2>{j?.job_number||'Service job'}</h2><button className="btn btn-outline" onClick={onClose}>Back to jobs</button></div><State {...res} onRetry={res.reload}/><Feedback {...action}/>
 {d&&j&&<><div className="stat-grid"><Metric title="Status" value={<Badge value={j.status}/>}/><Metric title="Job charge" value={npr(j.total_cost)} note="Internal service record, not a tax invoice"/><Metric title="Outside purchase cost" value={npr(d.outsideCost)}/></div>
 <div className="form-grid"><div><strong>Customer</strong><p>{j.customer||'—'} · {j.phone||'—'}</p></div><div><strong>Machine</strong><p>{j.machine_model||'—'} · {j.vehicle_number_text||'—'}</p></div><div><strong>Technician</strong><p>{j.technician||'—'} · {j.branch_name||'—'}</p></div><div><strong>Received</strong><p>{j.received_on}</p></div><div className="form-span"><strong>Reported issue</strong><p>{j.problem_description}</p></div></div>
 <h3>Parts used from stock</h3><Table headers={['Part','Qty','Unit charge','Total']} rows={d.stock.map(x=>[x.part_name,x.quantity,npr(x.unit_price),npr(x.quantity*Number(x.unit_price))])}/>
 <h3>Parts purchased outside</h3><Table headers={['Part','Qty','Supplier','Purchase cost','Customer charge','Reference']} rows={d.outside.map(x=>[x.part_name,x.quantity,x.supplier,npr(x.purchase_amount),npr(x.customer_charge),x.reference_note||'—'])}/>
 {!['completed','cancelled'].includes(j.status)&&<>
 <details className="card" open><summary><strong>Use a stock part</strong></summary><form className="form-grid" onSubmit={e=>submit(e,'stock_part')}><label>Stock part<select name="part" aria-label="Stock part" required value={part} onChange={e=>setPart(e.target.value)}><option value="">Choose in-stock part</option>{d.available.map(x=><option key={x.id} value={x.id}>{x.part_name} · {x.quantity_in_stock} available</option>)}</select></label><label>Quantity<input name="quantity" type="number" min="1" max={p?.quantity_in_stock||1} required/></label><div>Unit charge: {p?npr(p.selling_price):'—'}</div><button className="btn btn-primary align-end" disabled={action.busy||!p}>Use part</button></form></details>
 <details className="card"><summary><strong>Record a part bought outside</strong></summary><form className="form-grid" onSubmit={e=>submit(e,'outside_part')}><label>Part name<input name="name" required maxLength={255}/></label><label>Supplier / shop<input name="supplier" required maxLength={255}/></label><label>Quantity<input name="quantity" type="number" min="1" required/></label><label>Total actual purchase amount (NPR)<input name="purchase" type="number" min="0" step="0.01" required/></label><label>Total customer charge (NPR)<input name="charge" type="number" min="0" step="0.01" required/></label><label>Purchase receipt / reference<input name="reference" maxLength={500}/></label><div className="form-span"><p className="muted">Outside purchases do not deduct showroom stock. Purchase cost and customer charge are recorded separately.</p><button className="btn btn-primary" disabled={action.busy}>Record outside purchase</button></div></form></details>
 <h3>Job status and labour</h3><form className="form-grid" key={j.status+':'+j.labor_cost} onSubmit={e=>submit(e,'update')}><label>Status<select name="status" defaultValue={j.status}><StatusOptions/></select></label><label>Labour charge (NPR)<input name="labor" type="number" min="0" step="0.01" defaultValue={j.labor_cost} required/></label><label className="check-label"><input type="checkbox" name="warranty" defaultChecked={!!j.warranty_covered}/> Warranty covered</label><label>Warranty notes<input name="warranty_notes" defaultValue={j.warranty_notes||''} maxLength={1000}/></label><button className="btn btn-primary" disabled={action.busy}>Save job</button></form></>}
 </>}
 </section>;
}
export function ServiceCenterPage(){
 const [search,setSearch]=useState(''),[status,setStatus]=useState(''),[branch,setBranch]=useState(''),[page,setPage]=useState(1),[adding,setAdding]=useState(false),[selected,setSelected]=useState('');
 const res=useResource<Directory>('/api/v2/service?'+new URLSearchParams({search,status,branch,page:String(page)}).toString());
 return <Page title="Service center" subtitle="Receive machines, track repairs and record parts used." actions={<><Link className="btn btn-outline" to="/spare-parts">Spare parts stock</Link>{!adding&&!selected&&<button className="btn btn-primary" onClick={()=>setAdding(true)}>+ Receive machine</button>}</>}>
 {selected?<JobDetail key={selected} id={selected} onClose={()=>setSelected('')} onChange={res.reload}/>:<>
 <div className="filter-bar"><input aria-label="Search jobs" placeholder="Job, customer, phone or machine" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/><select aria-label="Job status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All statuses</option><StatusOptions/></select><select aria-label="Branch" value={branch} onChange={e=>{setBranch(e.target.value);setPage(1);}}><option value="">All branches</option>{res.data?.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
 <State {...res} onRetry={res.reload}/>
 {res.data&&<>{adding&&<Intake directory={res.data} onCancel={()=>setAdding(false)} onDone={id=>{setAdding(false);setSelected(id);res.reload();}}/>}<section className="card"><h2>Service jobs · {res.data.total}</h2><Table headers={['Job','Customer','Machine','Technician','Status','Charge','Action']} rows={res.data.rows.map(j=>[<>{j.job_number}<small className="block muted">{j.received_on} · {j.branch_name}</small></>,<>{j.customer}<small className="block muted">{j.phone}</small></>,<>{j.machine_model||'—'}<small className="block muted">{j.vehicle_number_text}</small></>,j.technician,<Badge value={j.status}/>,npr(j.total_cost),<button className="btn btn-outline" onClick={()=>setSelected(j.id)}>Open job</button>])}/><div className="button-row"><button className="btn btn-outline" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page}</span><button className="btn btn-outline" disabled={page*40>=res.data.total} onClick={()=>setPage(page+1)}>Next</button></div></section></>}
 </>}
 </Page>;
}
