import {useState,type FormEvent} from 'react';
import {useAuth} from '../auth/AuthContext.jsx';
import {eq,query} from '../db';
import {Badge,Banner,Feedback,Metric,Page,State,Table,formValues,nepalDate,npr,useAction,useQuery} from './ui';
declare global { interface Window { XLSX?: any; } }
type Vehicle={id:string,chassis_number:string,motor_number:string|null,registration_number:string|null,model:string,variant:string|null,color:string|null,battery_capacity:string|null,motor_power:string|null,manufacture_year:number|null,purchase_price?:string,selling_price:string,branch_id:string,branch_name:string|null,status:string,reserved_for_customer_id:string|null,reserved_until:string|null,notes:string|null};
type Customer={id:string,full_name:string,phone:string|null};
const STATUSES=['available','reserved','sold','returned','in_transit','dealer_stock'];
const IMPORT_STATUSES=['available','reserved','sold','returned'];
const HEADER_ALIASES:Record<string,string[]>={chassis_number:['chassis_number','chassis no','chassis_no','chassis','chassisnumber'],registration_number:['registration_number','registration no','registration_no','reg_number','reg_no','reg number','number plate','plate number','registration'],model:['model'],variant:['variant'],color:['color','colour'],battery_capacity:['battery_capacity','battery capacity','battery'],motor_power:['motor_power','motor power','motor'],manufacture_year:['manufacture_year','year','manufacture year'],purchase_price:['purchase_price','purchase price','cost price'],selling_price:['selling_price','selling price','price'],branch_name:['branch_name','branch','branch name','location'],status:['status'],notes:['notes','remarks']};
type ImportRow={rowNum:number,data:Record<string,unknown>,errors:string[]};
function normalizeHeader(h:unknown){return String(h||'').trim().toLowerCase().replace(/\s+/g,' ');}
function mapRowKeys(rawRow:Record<string,unknown>){const mapped:Record<string,unknown>={};const rawKeys=Object.keys(rawRow);for(const [field,aliases] of Object.entries(HEADER_ALIASES)){const key=rawKeys.find(k=>aliases.includes(normalizeHeader(k)));if(key!==undefined)mapped[field]=rawRow[key];}return mapped;}
function VehicleForm({vehicle,customers,onDone,onCancel,isOwner}:{vehicle?:Vehicle,customers:Customer[],onDone:()=>void,onCancel:()=>void,isOwner:boolean}){
 const action=useAction(onDone);
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const f=formValues(e);
  const payload:Record<string,unknown>={motor_number:f.motor_number||null,registration_number:f.registration_number||null,model:String(f.model||'').trim(),variant:f.variant||'',color:f.color||'',battery_capacity:f.battery_capacity||'',motor_power:f.motor_power||'',manufacture_year:Number(f.manufacture_year)||null,selling_price:Number(f.selling_price||0),notes:f.notes||''};
  if(!vehicle||isOwner){payload.chassis_number=String(f.chassis_number||'').trim();payload.purchase_price=Number(f.purchase_price||0);}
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
 const [importing,setImporting]=useState(false),[importRows,setImportRows]=useState<ImportRow[]>([]),[importBusy,setImportBusy]=useState(false),[importError,setImportError]=useState(''),[importMessage,setImportMessage]=useState(''),[dragOver,setDragOver]=useState(false);
 const res=useQuery<Vehicle[]>({table:'vehicles',select:'*',order:[{col:'created_at',asc:false}]});
 const customers=useQuery<Customer[]>({table:'customers',select:'id,full_name,phone',order:[{col:'full_name'}]});
 const action=useAction(res.reload);
 const rows=(res.data||[]).filter(v=>(!status||v.status===status)&&(()=>{const q=search.toLowerCase();return !q||[v.model,v.variant,v.chassis_number,v.motor_number,v.registration_number,v.color].some(x=>String(x||'').toLowerCase().includes(q));})());
 const totals=STATUSES.map(s=>({status:s,count:(res.data||[]).filter(v=>v.status===s).length})).filter(x=>x.count>0);
 function validateImportRow(row:Record<string,unknown>,rowNum:number,seen:Set<string>){
  const errors:string[]=[];
  const chassis_number=String(row.chassis_number??'').trim();
  const model=String(row.model??'').trim();
  if(!chassis_number)errors.push('missing chassis number');
  if(!model)errors.push('missing model');
  const chassisLower=chassis_number.toLowerCase();
  if(chassis_number){
   if((res.data||[]).some(v=>v.chassis_number.toLowerCase()===chassisLower))errors.push('already exists in stock');
   else if(seen.has(chassisLower))errors.push('duplicate within file');
  }
  let statusValue=String(row.status??'available').trim().toLowerCase();
  if(!IMPORT_STATUSES.includes(statusValue))statusValue='available';
  const parsed:Record<string,unknown>={chassis_number,model,registration_number:String(row.registration_number??'').trim()||null,variant:String(row.variant??'').trim(),color:String(row.color??'').trim(),battery_capacity:String(row.battery_capacity??'').trim(),motor_power:String(row.motor_power??'').trim(),manufacture_year:Number(row.manufacture_year)||null,purchase_price:Number(row.purchase_price)||0,selling_price:Number(row.selling_price)||0,status:statusValue,notes:String(row.notes??'').trim()};
  if(chassis_number&&!errors.length)seen.add(chassisLower);
  return {rowNum,data:parsed,errors};
 }
 function parseWorkbookFile(file:File){
  setImportError('');setImportMessage('');
  if(!window.XLSX){setImportError('Excel import library failed to load. Check your connection.');return;}
  const reader=new FileReader();
  reader.onload=e=>{
   try{
    const wb=window.XLSX.read(e.target?.result,{type:'array'});
    const sheet=wb.Sheets[wb.SheetNames[0]];
    const rawRows=window.XLSX.utils.sheet_to_json(sheet,{defval:''});
    if(!rawRows.length)throw new Error('The file has no data rows.');
    const seen=new Set<string>();
    setImportRows(rawRows.map((raw:Record<string,unknown>,i:number)=>validateImportRow(mapRowKeys(raw),i+2,seen)));
   }catch(err){setImportError(err instanceof Error?err.message:'Could not read file');}
  };
  reader.onerror=()=>setImportError('Could not read file.');
  reader.readAsArrayBuffer(file);
 }
 async function confirmImport(){
  const validRows=importRows.filter(r=>!r.errors.length).map(r=>r.data);
  if(!validRows.length)return;
  setImportBusy(true);setImportError('');setImportMessage('');
  try{
   const BATCH=100;let inserted=0;
   for(let i=0;i<validRows.length;i+=BATCH){
    const batch=validRows.slice(i,i+BATCH);
    await query({table:'vehicles',insert:batch});
    inserted+=batch.length;
   }
   setImportMessage(`Imported ${inserted} vehicle${inserted===1?'':'s'} successfully.`);
   setImportRows([]);setImporting(false);res.reload();
  }catch(err){setImportError(err instanceof Error?err.message:'Import failed');}
  finally{setImportBusy(false);}
 }
 function resetImport(){setImportRows([]);setImportError('');setImportMessage('');}
 function downloadTemplate(){
  const headers=['chassis_number','registration_number','model','variant','color','battery_capacity','motor_power','manufacture_year'];
  const demoRow=['CH-DEMO-001','Ko 01 Pa 1234','Alfa Green X2','Deluxe','White','3.2 kWh','1500W','2025'];
  if(isOwner){headers.push('purchase_price');demoRow.push('180000');}
  headers.push('selling_price','status','notes');demoRow.push('215000','available','');
  const csv=[headers.join(','),demoRow.join(',')].join('\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
  const a=document.createElement('a');a.href=url;a.download='vehicle-import-template.csv';a.click();URL.revokeObjectURL(url);
 }
 async function reserve(v:Vehicle,e:FormEvent<HTMLFormElement>){e.preventDefault();const f=formValues(e);if(!window.confirm('Reserve '+v.chassis_number+' for this customer?'))return;void action.run(()=>query({table:'vehicles',update:{status:'reserved',reserved_for_customer_id:f.customer,reserved_until:f.until||null},filters:[eq('id',v.id)]}),'Vehicle reserved');}
 async function release(v:Vehicle){if(!window.confirm('Release the reservation and make '+v.chassis_number+' available?'))return;void action.run(()=>query({table:'vehicles',update:{status:'available',reserved_for_customer_id:null,reserved_until:null},filters:[eq('id',v.id)]}),'Reservation released');}
 const validCount=importRows.filter(r=>!r.errors.length).length;
 return <Page title="Vehicle stock" subtitle="Add, reserve and track every unit. Chassis-level custody lives in Stock transfers." actions={isOwner&&!adding&&!editing&&<div className="button-row"><button className="btn btn-primary" onClick={()=>setAdding(true)}>+ Add vehicle</button><button className="btn btn-outline" onClick={()=>{resetImport();setImporting(v=>!v);}}>Import vehicles</button></div>}>
  <div className="filter-bar"><input aria-label="Search stock" placeholder="Search model, chassis, motor, plate…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Stock status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{STATUSES.map(s=><option key={s} value={s}>{s}</option>)}</select><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  <State {...res} onRetry={res.reload}/><Feedback {...action}/>{importMessage&&<div role="status" className="notice good">{importMessage}</div>}{importError&&<div role="alert" className="notice bad">{importError}</div>}
  {adding&&<VehicleForm isOwner={isOwner} customers={customers.data||[]} onDone={()=>{setAdding(false);res.reload();}} onCancel={()=>setAdding(false)}/>}
  {editing&&<VehicleForm key={editing.id} isOwner={isOwner} vehicle={editing} customers={customers.data||[]} onDone={()=>{setEditing(null);res.reload();}} onCancel={()=>setEditing(null)}/>}
  {importing&&<section className="card">
   <h2>Import vehicles from Excel or CSV</h2>
   <p className="muted">Imported vehicles enter central warehouse as available stock. Drop a file or browse.</p>
   <div className={'import-dropzone'+(dragOver?' dragover':'')} style={{border:'2px dashed var(--border,#ccc)',borderRadius:8,padding:16,textAlign:'center',cursor:'pointer'}} onClick={()=>document.getElementById('importFileInput')?.click()} onDragEnter={e=>{e.preventDefault();setDragOver(true);}} onDragOver={e=>{e.preventDefault();setDragOver(true);}} onDragLeave={e=>{e.preventDefault();setDragOver(false);}} onDrop={e=>{e.preventDefault();setDragOver(false);const file=e.dataTransfer.files?.[0];if(file)parseWorkbookFile(file);}}>
    <p><strong>Drag &amp; drop</strong> an .xlsx / .xls / .csv file here</p>
    <p className="muted">or click to browse</p>
    <input id="importFileInput" type="file" accept=".xlsx,.xls,.csv" hidden onChange={e=>{const file=e.target.files?.[0];if(file)parseWorkbookFile(file);}}/>
   </div>
   <p className="muted" style={{marginTop:8}}>Expected columns (any order, case-insensitive): <code>chassis_number*</code>, <code>model*</code>, registration_number, variant, color, battery_capacity, motor_power, manufacture_year{isOwner?', purchase_price':''}, selling_price, status, notes. <a href="#" onClick={e=>{e.preventDefault();downloadTemplate();}}>Download a template</a>.</p>
   {importRows.length>0&&<div style={{marginTop:12}}>
    <div className="button-row" style={{marginBottom:10}}><span className="v2-badge good">{validCount} ready to import</span>{importRows.length-validCount>0&&<span className="v2-badge warn">{importRows.length-validCount} skipped (errors)</span>}<span className="v2-badge neutral">{importRows.length} rows read</span></div>
    <div className="table-scroll" style={{maxHeight:320,overflow:'auto'}}><table className="v2-table"><thead><tr><th>Row</th><th>Chassis</th><th>Reg. number</th><th>Model</th><th>Price</th><th>Status</th></tr></thead><tbody>{importRows.map(r=><tr key={r.rowNum} className={r.errors.length?'import-row-error':''}><td>{r.rowNum}</td><td>{String(r.data.chassis_number||'—')}</td><td>{String(r.data.registration_number||'—')}</td><td>{String(r.data.model||'—')}</td><td>{npr(r.data.selling_price)}</td><td>{r.errors.length?<span className="v2-badge warn">{r.errors.join(', ')}</span>:<span className="v2-badge good">OK</span>}</td></tr>)}</tbody></table></div>
    <div className="button-row" style={{marginTop:10}}><button className="btn btn-outline" onClick={resetImport}>Clear</button><button className="btn btn-primary" disabled={validCount===0||importBusy} onClick={confirmImport}>{importBusy?'Importing…':(validCount?`Import ${validCount} vehicle${validCount===1?'':'s'}`:'Import vehicles')}</button></div>
   </div>}
  </section>}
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