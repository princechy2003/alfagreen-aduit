import {useState,type FormEvent} from 'react';
import {useAuth} from '../auth/AuthContext.jsx';
import {eq,isNull,query} from '../db';
import {Badge,Banner,Feedback,Metric,Page,State,Table,formValues,post,useAction,useQuery} from './ui';
type Part={id:string,part_name:string,part_number:string|null,barcode:string|null,category:string|null,supplier_id:string|null,unit_cost:string,selling_price:string,quantity_in_stock:number,min_stock_level:number,branch_id:string|null,status:string,notes:string|null,suppliers?:{company_name:string}|null};
type Branch={id:string,name:string};
type Movement={id:string,spare_part_id:string,type:string,quantity_change:number,unit_price:string,reference_note:string|null,created_at:string,spare_parts?:{part_name:string,part_number:string|null}|null};
function PartForm({part,branches,onDone,onCancel,isOwner}:{part?:Part,branches:Branch[],onDone:()=>void,onCancel:()=>void,isOwner:boolean}){
 const action=useAction(onDone);
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const f=formValues(e);
  const payload:Record<string,unknown>={part_name:String(f.part_name||'').trim(),part_number:String(f.part_number||'').trim()||null,barcode:String(f.barcode||'').trim()||null,category:String(f.category||'').trim()||null,unit_cost:Number(f.unit_cost||0),selling_price:Number(f.selling_price||0),min_stock_level:Number(f.min_stock_level||3),status:f.status||'active',notes:String(f.notes||'').trim()||null};
  if(isOwner&&!part)payload.branch_id=f.branch_id||null;
  const ok=await action.run(()=>part?query({table:'spare_parts',update:payload,filters:[eq('id',part.id)]}):query({table:'spare_parts',insert:payload}),part?'Spare part updated':'Spare part added');
  if(ok)onDone();
 }
 return <section className="card"><h2>{part?'Edit spare part':'New spare part'}</h2>
  <form className="form-grid" onSubmit={save}>
   <label>Part name<input name="part_name" required maxLength={255} defaultValue={part?.part_name||''}/></label>
   <label>Part number<input name="part_number" maxLength={100} defaultValue={part?.part_number||''}/></label>
   <label>Barcode<input name="barcode" maxLength={100} defaultValue={part?.barcode||''}/></label>
   <label>Category<input name="category" maxLength={100} defaultValue={part?.category||''}/></label>
   <label>Unit cost (NPR)<input name="unit_cost" type="number" min="0" step="0.01" defaultValue={part?.unit_cost||0}/></label>
   <label>Selling price (NPR)<input name="selling_price" type="number" min="0" step="0.01" defaultValue={part?.selling_price||0}/></label>
   <label>Minimum stock level<input name="min_stock_level" type="number" min="0" defaultValue={part?.min_stock_level??3}/></label>
   <label>Status<select name="status" defaultValue={part?.status||'active'}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
   {isOwner&&!part&&<label>Branch<select required name="branch_id" defaultValue=""><option value="">Choose branch</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
   <label className="form-span">Notes<textarea name="notes" maxLength={1000} defaultValue={part?.notes||''}/></label>
   <div className="form-span"><Feedback {...action}/><div className="button-row"><button className="btn btn-primary" disabled={action.busy}>{part?'Save part':'Add part'}</button><button type="button" className="btn btn-outline" onClick={onCancel}>Cancel</button></div></div>
  </form>
 </section>;
}
export function SparePartsPage(){
 const {isOwner}=useAuth();
 const [search,setSearch]=useState(''),[lowOnly,setLowOnly]=useState(false),[adding,setAdding]=useState(false),[editing,setEditing]=useState<Part|null>(null),[moving,setMoving]=useState<Part|null>(null),[showMovements,setShowMovements]=useState(false);
 const res=useQuery<Part[]>({table:'spare_parts',select:'*, suppliers(company_name)',filters:[isNull('deleted_at')],order:[{col:'part_name'}]});
 const branches=useQuery<Branch[]>({table:'branches',select:'id,name',order:[{col:'name'}]});
 const movements=useQuery<Movement[]>(showMovements?{table:'spare_part_transactions',select:'*, spare_parts(part_name, part_number)',order:[{col:'created_at',asc:false}],limit:100}:null);
 const action=useAction(()=>{res.reload();movements.reload();});
 const rows=(res.data||[]).filter(p=>(!lowOnly||p.quantity_in_stock<=p.min_stock_level)&&(()=>{const q=search.toLowerCase();return !q||[p.part_name,p.part_number,p.barcode,p.category].some(x=>String(x||'').toLowerCase().includes(q));})());
 const low=(res.data||[]).filter(p=>p.quantity_in_stock<=p.min_stock_level).length;
 const value=(res.data||[]).reduce((s,p)=>s+Number(p.quantity_in_stock||0)*Number(p.selling_price||0),0);
 async function remove(p:Part){if(!window.confirm('Delete spare part '+p.part_name+'?'))return;void action.run(()=>query({table:'spare_parts',update:{deleted_at:new Date().toISOString()},filters:[eq('id',p.id)]}),'Spare part deleted');}
 async function move(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!moving)return;const f=formValues(e);const type=String(f.type||'purchase');const qty=Number(f.quantity||0);if(qty<=0){return;}
  const unit_price=String(f.unit_price||'0');
  const ok=await action.run(()=>post('/api/v2/service',{action:'stock_move',request:crypto.randomUUID(),part:moving.id,type,quantity:String(qty),direction:f.direction,unit_price,note:String(f.note||'').trim()}),'Stock updated');
  if(ok)setMoving(null);
 }
 return <Page title="Spare parts" subtitle="Parts inventory, separate from vehicle stock. Every stock change is logged." actions={!adding&&!editing&&<button className="btn btn-primary" onClick={()=>setAdding(true)}>+ New spare part</button>}>
  <div className="filter-bar"><input aria-label="Search spare parts" placeholder="Search name, number, barcode, category…" value={search} onChange={e=>setSearch(e.target.value)}/><label className="check-label"><input type="checkbox" checked={lowOnly} onChange={e=>setLowOnly(e.target.checked)}/> Low stock only</label><button className="btn btn-outline" onClick={()=>setShowMovements(v=>!v)}>{showMovements?'Hide movements':'Stock movements'}</button><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  <State {...res} onRetry={res.reload}/><Feedback {...action}/>
  {adding&&<PartForm isOwner={isOwner} branches={branches.data||[]} onDone={()=>{setAdding(false);res.reload();}} onCancel={()=>setAdding(false)}/>}
  {editing&&<PartForm key={editing.id} isOwner={isOwner} part={editing} branches={branches.data||[]} onDone={()=>{setEditing(null);res.reload();}} onCancel={()=>setEditing(null)}/>}
  {moving&&<section className="card"><h2>Stock movement · {moving.part_name}</h2><p className="muted">Current stock: {moving.quantity_in_stock}. The database updates stock from this entry.</p>
   <form className="form-grid" onSubmit={move}><label>Movement type<select name="type" defaultValue="purchase"><option value="purchase">Purchase (stock in)</option><option value="sale">Sale (stock out)</option><option value="adjustment">Adjustment</option></select></label><label>Direction (adjustment only)<select name="direction" defaultValue="in"><option value="in">Increase</option><option value="out">Decrease</option></select></label><label>Quantity<input name="quantity" type="number" min="1" step="1" required/></label><label>Actual unit price (NPR)<input name="unit_price" type="number" min="0" step="0.01" defaultValue={moving.unit_cost||0} required/></label><label>Reference note<input name="note" maxLength={500} required/></label><div className="form-span"><div className="button-row"><button className="btn btn-primary" disabled={action.busy}>Save movement</button><button type="button" className="btn btn-outline" onClick={()=>setMoving(null)}>Cancel</button></div></div></form>
  </section>}
  {res.data&&<><div className="stat-grid"><Metric title="Parts shown" value={rows.length}/><Metric title="Low stock parts" value={low}/><Metric title="Stock value at selling price" value={'NPR '+value.toLocaleString('en-NP',{maximumFractionDigits:2})}/></div>
   <section className="card"><h2>Parts inventory</h2><Table headers={['Part','Category','Supplier','Cost','Selling price','In stock','Action']} rows={rows.map(p=>[<>{p.part_name}<small className="block muted">{p.part_number||'—'}{p.barcode?' · '+p.barcode:''}</small></>,p.category||'—',p.suppliers?.company_name||'—',isOwner?'NPR '+Number(p.unit_cost).toLocaleString('en-NP'):'—','NPR '+Number(p.selling_price).toLocaleString('en-NP'),<>{p.quantity_in_stock} <Badge value={p.quantity_in_stock<=0?'out of stock':p.quantity_in_stock<=p.min_stock_level?'low stock':'active'}/></>,<div className="button-row"><button className="btn btn-outline" onClick={()=>{setEditing(p);setAdding(false);}}>Edit</button><button className="btn btn-outline" disabled={action.busy} onClick={()=>setMoving(p)}>Stock</button><button className="btn btn-outline" disabled={action.busy} onClick={()=>remove(p)}>Delete</button></div>])}/></section></>}
  {showMovements&&<section className="card"><h2>Recent stock movements</h2><State {...movements} onRetry={movements.reload}/>{movements.data&&<Table headers={['Part','Type','Change','Unit price','Note','When']} rows={movements.data.map(m=>[m.spare_parts?.part_name||m.spare_part_id,<Badge value={m.type}/>,m.quantity_change>0?'+'+m.quantity_change:String(m.quantity_change),'NPR '+Number(m.unit_price).toLocaleString('en-NP'),m.reference_note||'—',String(m.created_at).slice(0,10)])}/>}</section>}
  <Banner>In-stock quantity changes only through stock movements or a service job part.</Banner>
 </Page>;
}
