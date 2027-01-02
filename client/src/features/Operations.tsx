import {useState,useEffect,useRef,type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../auth/AuthContext.jsx';
import {canOpen} from '../navigation.js';
import {Badge,Banner,Feedback,LegacyLink,Metric,Page,State,Table,formValues,nepalDate,npr,post,useAction,useResource,useQuery} from './ui';
type Stock={rows:{id:string,model:string,chassis_number:string,branch_id:string,branch_name:string,color:string,status:string}[],branches:{id:string,name:string}[],counts:{status:string,count:number}[],transfers:{id:string,model:string,chassis_number:string,destination:string,to_branch_id:string,status:string,requested_date:string}[],total:number,page:number,canDispatch:boolean,canReceive:boolean};
export function StockPage(){
 const {isOwner}=useAuth();
 const [search,setSearch]=useState(''),[branch,setBranch]=useState(''),[page,setPage]=useState(1),[vehicle,setVehicle]=useState(''),[destination,setDestination]=useState('');
 const res=useResource<Stock>('/api/v2/stock?'+new URLSearchParams({search,branch,page:String(page)})),r=res.data,action=useAction(res.reload);
 const dispatch=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(window.confirm('Dispatch selected vehicle from central warehouse to the selected branch?'))void action.run(()=>post('/api/stock-move',{action:'dispatch',id:vehicle,destination,...formValues(e)})).then(ok=>{if(ok){setVehicle('');setDestination('');}});};
 return <Page title="Inventory & transfers" subtitle="Chassis-level custody from central warehouse to showroom branches." actions={isOwner&&<Link className="btn btn-outline" to="/imports">Importer shipments</Link>}>
  <div className="filter-bar"><input aria-label="Find vehicle" placeholder="Search chassis or model" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/><select aria-label="Stock branch" value={branch} onChange={e=>{setBranch(e.target.value);setPage(1);}}><option value="">All permitted branches</option>{r?.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  <State {...res} onRetry={res.reload}/><Feedback {...action}/>
  {r&&<><div className="stat-grid compact">{r.counts.map(x=><Metric key={x.status} title={x.status.replaceAll('_',' ')} value={x.count}/>)}{!r.counts.length&&<Metric title="Vehicles" value={0}/>}</div>
  {r.canDispatch&&<section className="card"><h2>Dispatch to branch</h2><form className="form-grid" onSubmit={dispatch}><label>Available central vehicle (current page)<select value={vehicle} onChange={e=>setVehicle(e.target.value)} required><option value="">Select chassis</option>{r.rows.filter(v=>v.status==='available'&&v.branch_id==='central_warehouse').map(v=><option key={v.id} value={v.id}>{v.model} · {v.chassis_number}</option>)}</select></label><label>Destination<select value={destination} onChange={e=>setDestination(e.target.value)} required><option value="">Select branch</option>{r.branches.filter(b=>b.id!=='central_warehouse').map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Notes<input name="notes" maxLength={1000}/></label><button className="btn btn-primary align-end" disabled={action.busy||!vehicle||!destination}>Dispatch</button></form></section>}
  <section className="card"><h2>Vehicles</h2><Table headers={['Model','Chassis','Color','Stock location','Status']} rows={r.rows.map(v=>[v.model,v.chassis_number,v.color||'—',v.branch_name||v.branch_id,<Badge value={v.status}/>])}/><div className="pager"><span>{r.total} matching vehicles · Page {page}</span><button className="btn btn-outline" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="btn btn-outline" disabled={page*50>=r.total} onClick={()=>setPage(p=>p+1)}>Next</button></div></section>
  <section className="card"><h2>Incoming branch transfers</h2><Table headers={['Model','Chassis','Destination','Dispatched','Action']} rows={r.transfers.map(t=>[t.model,t.chassis_number,t.destination||t.to_branch_id,t.requested_date,r.canReceive?<button className="btn btn-outline" disabled={action.busy} onClick={()=>{if(window.confirm('Confirm physical receipt of '+t.chassis_number+'?'))void action.run(()=>post('/api/stock-move',{action:'receive',id:t.id}));}}>Receive</button>:<Badge value={t.status}/>])}/></section>
  </>}
 </Page>;
}
type Dealer={id:string,company:string,location:string,email:string,active:number,ceiling:string|null};
type DealerData={dealers:Dealer[],available:{id:string,model:string,chassis_number:string}[],totals:Record<string,string|number>,summary:({company:string}&Record<string,string|number>)[],units:{id:string,dealer_id:string,company:string,model:string,chassis_number:string,terms:string,received:string|null,sold_on:string|null,wholesale_on:string|null,due_on:string|null,price:string,paid:string,balance:string}[],payments:{unit_id:string,amount:string,receipt:string,paid_on:string}[],today:string};
export function DealersPage(){
 const year=nepalDate().slice(0,4),[start,setStart]=useState(year+'-01-01'),[end,setEnd]=useState(year+'-12-31'),[dealer,setDealer]=useState('');
 const res=useResource<DealerData>('/api/dealer-admin',{action:'list',dealer:dealer||undefined,start,end}),r=res.data,action=useAction(res.reload);
 const payout=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(window.confirm('Record this actual dealer payment? Confirm amount and receipt reference.'))void action.run(()=>post('/api/dealer-admin',{action:'payment',dealer,...formValues(e)}));};
 return <Page title="Independent dealers" subtitle="Wholesale stock, dealer retail sales, collections and balances." actions={<LegacyLink href="/dealers.html">Existing dealer workflow</LegacyLink>}>
  <div className="filter-bar"><label>From<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>To<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><select aria-label="Dealer" value={dealer} onChange={e=>setDealer(e.target.value)}><option value="">All dealers</option>{r?.dealers.map(d=><option key={d.id} value={d.id}>{d.company}</option>)}</select><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  <State {...res} onRetry={res.reload}/><Feedback {...action}/>
  {r&&<><div className="stat-grid"><Metric title="Wholesale in period" value={npr(r.totals.wholesale)}/><Metric title="Dealer retail in period" value={npr(r.totals.retail)}/><Metric title="Outstanding (current)" value={npr(r.totals.due)}/><Metric title="Overdue (current)" value={npr(r.totals.overdue)}/></div>
  <Banner>Wholesale and retail are separate reporting measures, not additive revenue. Current outstanding and stock are not historical closing balances.</Banner>
  <section className="card"><h2>Dealer directory</h2><Table headers={['Dealer','Location','Access','Credit ceiling','Action']} rows={r.dealers.map(d=>[d.company,d.location,<Badge value={Number(d.active)?'active':'inactive'}/>,d.ceiling==null?'Not set':npr(d.ceiling),<button className="btn btn-outline" onClick={()=>setDealer(d.id)}>Statement</button>])}/></section>
  {!dealer&&<section className="card"><h2>Dealer annual/period summary</h2><Table headers={['Dealer','Wholesale','Retail','Collections','Due','Stock','Transit']} rows={r.summary.map(d=>[d.company,npr(d.wholesale),npr(d.retail),npr(d.collections),npr(d.due),d.stock,d.transit])}/></section>}
  {dealer&&<section className="card"><h2>Allocate vehicle to dealer</h2><form className="form-grid" onSubmit={e=>{e.preventDefault();if(window.confirm('Dispatch this central vehicle under the selected dealer agreement?'))void action.run(()=>post('/api/dealer-admin',{action:'dispatch',dealer,...formValues(e)}));}}><label>Central available vehicle<select name="vehicle" required defaultValue=""><option value="">Select chassis</option>{r.available.map(v=><option key={v.id} value={v.id}>{v.model} · {v.chassis_number}</option>)}</select></label><label>Terms<select name="terms" defaultValue="credit"><option value="full">Fully paid</option><option value="credit">Credit</option><option value="partial">Partial payment</option><option value="consignment">Consignment</option></select></label><label>Agreed price (NPR)<input name="price" type="number" min="0.01" step="0.01" required/></label><label>Actual upfront payment (NPR)<input name="paid" type="number" min="0" step="0.01" defaultValue="0" required/></label><label>Due date (credit / partial)<input name="due" type="date" min={r.today}/></label><label>Receipt reference (if paid)<input name="receipt" maxLength={80}/></label><button className="btn btn-primary" disabled={action.busy}>Confirm dealer dispatch</button></form></section>}
  {dealer&&<section className="card"><h2>Record dealer payment</h2><form className="form-grid" onSubmit={payout}><label>Outstanding vehicle<select name="id" required defaultValue=""><option value="">Select vehicle</option>{r.units.filter(u=>u.dealer_id===dealer&&Number(u.balance)>0).map(u=><option key={u.id} value={u.id}>{u.chassis_number} · {npr(u.balance)}</option>)}</select></label><label>Actual payment (NPR)<input name="payment" type="number" min="0.01" step="0.01" required/></label><label>Receipt reference<input name="receipt" required maxLength={80}/></label><button className="btn btn-primary align-end" disabled={action.busy}>Record payment</button></form></section>}
  <section className="card"><h2>Dealer inventory and agreements</h2><Table headers={['Dealer','Model / chassis','Terms','Custody','Agreed price','Collected','Outstanding','Due date']} rows={r.units.map(u=>[u.company,<>{u.model}<small className="block muted">{u.chassis_number}</small></>,u.terms,<Badge value={u.sold_on?'sold':u.received?'received':'in_transit'}/>,npr(u.price),npr(u.paid),npr(u.balance),u.due_on||'—'])}/></section>
  <section className="card"><h2>Collection history</h2><Table headers={['Receipt','Date','Amount']} rows={r.payments.map(p=>[p.receipt,p.paid_on,npr(p.amount)])}/></section>
  </>}
 </Page>;
}
type Finance={today:string,me:string,owner:boolean,manager:boolean,sales:{sale_price:string,invoice_number:string,sale_date:string}[],dues:{remaining_amount:string,invoice_number:string}[],receipts:{id:string,number:string|null,invoice_number:string,full_name:string,amount:string,payment_type:string,payment_date:string,created_by:string,checked_by:string|null}[],expenses:{description:string,amount:string,expense_date:string}[],days:{branch_id:string,workday:string,opening:string,counted:string|null,expected:string|null,verified_by:string|null,closed_by?:string|null}[],requests:{id:string,kind:string,amount:string,reason:string,requester:string,state:string}[]};
export function FinancePage(){
 const {isOwner,profile}=useAuth();
 const today=nepalDate(),[start,setStart]=useState(today.slice(0,7)+'-01'),[end,setEnd]=useState(today),[branch,setBranch]=useState('');
 const choices=useResource<{branches:{id:string,name:string}[]}>('/api/finance',{action:'branches'});
 const res=useResource<Finance>('/api/finance',{action:'report',start,end,branch:branch||undefined}),r=res.data,action=useAction(res.reload);
 const sum=(rows:unknown[],key:string)=>rows.reduce<number>((total,row)=>total+Number((row as Record<string,unknown>)[key]||0),0);
 const verify=(id:string)=>{const reason=window.prompt('Independent verification reference or evidence');if(reason?.trim())void action.run(()=>post('/api/finance',{action:'verify',id,reason}));};
 function review(id:string,approve:boolean){const reason=window.prompt(approve?'Reason for approval':'Reason for rejection');if(reason?.trim()&&window.confirm('Confirm finance request decision?'))void action.run(()=>post('/api/finance',{action:'review',id,approve,reason}));}
 return <Page title="Finance & collections" subtitle="Internal collections, receipt verification and reconciliation. Official billing remains external." actions={<LegacyLink href="/finance.html">Existing finance workflows</LegacyLink>}>
  <div className="filter-bar"><label>From<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>To<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><select aria-label="Finance branch" value={branch} onChange={e=>setBranch(e.target.value)}><option value="">All permitted branches</option>{choices.data?.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  <State {...res} onRetry={res.reload}/><Feedback {...action}/>
  {r&&<><div className="stat-grid"><Metric title="Sales in period" value={npr(sum(r.sales,'sale_price'))}/><Metric title="Recorded collections" value={npr(sum(r.receipts,'amount'))}/><Metric title="Verified collections" value={npr(sum(r.receipts.filter(x=>x.checked_by),'amount'))}/><Metric title="Current customer dues" value={npr(sum(r.dues,'remaining_amount'))}/></div>
  {(isOwner||profile?.permissions?.includes('sales'))&&<Collections branch={branch} onSaved={res.reload}/>}
  <CashRegister selected={branch||(isOwner?'':profile?.branch_id||'')} days={r.days} today={r.today} me={r.me} manager={r.manager} refresh={res.reload}/>
  <section className="card"><h2>Internal receipts</h2><Table headers={['Receipt','External/reference bill','Customer','Date','Method','Amount','Verification','Action']} rows={r.receipts.map(x=>[x.number||'Legacy',x.invoice_number,x.full_name||'—',x.payment_date,x.payment_type,npr(x.amount),<Badge value={x.checked_by?'verified':'pending'}/>,!x.checked_by&&x.number&&x.created_by!==r.me?<button className="btn btn-outline" disabled={action.busy} onClick={()=>verify(x.id)}>Verify</button>:'—'])}/></section>
  <section className="card"><h2>Pending approvals</h2><Table headers={['Kind','Amount','Reason','Status','Action']} rows={r.requests.map(x=>[x.kind,npr(x.amount),x.reason,<Badge value={x.state}/>,x.state==='pending'&&x.requester!==r.me&&(x.kind==='reverse'?r.owner:r.manager)?<div className="button-row"><button className="btn btn-outline" onClick={()=>review(x.id,true)} disabled={action.busy}>Approve</button><button className="btn btn-outline" onClick={()=>review(x.id,false)} disabled={action.busy}>Reject</button></div>:'—'])}/></section>
  <section className="card"><h2>Daily cash reconciliation</h2><Table headers={['Branch','Date','Opening','Expected','Counted','Status']} rows={r.days.map(x=>[x.branch_id,x.workday,npr(x.opening),npr(x.expected),npr(x.counted),<Badge value={x.verified_by?'verified':x.counted==null?'open':'pending'}/>])}/></section>
  <section className="card"><h2>Expenses</h2><Table headers={['Date','Description','Amount']} rows={r.expenses.map(x=>[x.expense_date,x.description,npr(x.amount)])}/></section>
  <Banner>Payment reversal initiation and expense filing continue in the existing finance desk until their React forms are validated. No statutory invoice generation is added.</Banner>
  </>}
 </Page>;
}

function Collections({branch,onSaved}:{branch:string,onSaved:()=>void}){
 const result=useResource<{rows:{id:string,invoice_number:string,branch_id:string,full_name:string,remaining_amount:string}[]}>('/api/v2/collectable?'+new URLSearchParams({branch}));
 const [request,setRequest]=useState(()=>crypto.randomUUID()),[receipt,setReceipt]=useState<{number:string,invoice:string,amount:string,method:string}|null>(null);
 const action=useAction(()=>{result.reload();onSaved();});
 function record(e:FormEvent<HTMLFormElement>){e.preventDefault();const body=formValues(e);if(!window.confirm('Record the actual customer collection? Verify the amount and reference; the ERP will issue an internal receipt.'))return;
  setReceipt(null);void action.run(async()=>{const r=await post<{number:string,invoice:string,amount:string,method:string}>('/api/finance',{action:'collect',day:nepalDate(),request,...body});setReceipt(r);setRequest(crypto.randomUUID());},'Collection recorded.').then(()=>{});}
 return <section className="card"><h2>Record collection</h2><State {...result} onRetry={result.reload}/>{result.data&&<form className="form-grid" onSubmit={record}><label>Outstanding payment (latest 200)<select name="id" defaultValue="" required><option value="">Select reference</option>{result.data.rows.map(p=><option value={p.id} key={p.id}>{p.invoice_number} · {p.full_name} · {p.branch_id} · {npr(p.remaining_amount)}</option>)}</select></label><label>Amount (NPR)<input name="amount" type="number" min=".01" step=".01" required/></label><label>Method<select name="method"><option value="cash">Cash</option><option value="bank">Bank</option><option value="online">QR / online</option><option value="cheque">Cheque</option><option value="finance">Finance</option></select></label><label>Non-cash reference<input name="reference" maxLength={120}/></label><label>Notes<input name="notes" maxLength={500}/></label><button className="btn btn-primary align-end" disabled={action.busy}>Issue internal receipt</button></form>}<Feedback {...action}/>{receipt&&<Banner>Internal receipt AG-{receipt.number} · {receipt.invoice} · {npr(receipt.amount)} · {receipt.method}. Verification must be done by another authorized user.</Banner>}</section>
}
function CashRegister({selected,days,today,me,manager,refresh}:{selected:string,days:Finance['days'],today:string,me:string,manager:boolean,refresh:()=>void}){
 const action=useAction(refresh),day=days.find(d=>d.branch_id===selected&&d.workday===today);
 const close=days.filter(d=>d.branch_id===selected&&d.counted==null);
 const sign=days.filter(d=>d.branch_id===selected&&d.counted!=null&&!d.verified_by&&d.closed_by!==me);
 return <section className="card"><h2>Cash register</h2>{!selected?<Banner>Select one branch to open, close or independently review a cash register.</Banner>:<>
 {!day&&<form className="form-grid" onSubmit={e=>{e.preventDefault();if(window.confirm('Confirm actual opening cash for this branch?'))void action.run(()=>post('/api/finance',{action:'open',branch:selected,...formValues(e)}));}}><label>Opening cash (NPR)<input name="opening" type="number" min="0" step=".01" required/></label><button className="btn btn-primary align-end" disabled={action.busy}>Open today</button></form>}
 {close.length>0&&<form className="form-grid" onSubmit={e=>{e.preventDefault();if(window.confirm('Close register with the actual physical count?'))void action.run(()=>post('/api/finance',{action:'close',branch:selected,...formValues(e)}));}}><label>Open register date<select name="day" required>{close.map(d=><option key={d.workday} value={d.workday}>{d.workday}</option>)}</select></label>{[['deposited','Bank deposits'],['withdrawn','Other cash paid out'],['counted','Physical cash count']].map(([key,title])=><label key={key}>{title} (NPR)<input name={key} type="number" min="0" step=".01" required/></label>)}<label>Count evidence / explanation<input name="reason" maxLength={255} required/></label><button className="btn btn-primary align-end" disabled={action.busy}>Close register</button></form>}
 {manager&&sign.length>0&&<form className="form-grid" onSubmit={e=>{e.preventDefault();if(window.confirm('Sign independent cash register review?'))void action.run(()=>post('/api/finance',{action:'sign',branch:selected,...formValues(e)}));}}><label>Closed register date<select name="day" required>{sign.map(d=><option key={d.workday} value={d.workday}>{d.workday}</option>)}</select></label><label>Review evidence<input name="reason" required maxLength={255}/></label><button className="btn btn-primary align-end" disabled={action.busy}>Sign review</button></form>}
 </>}<Feedback {...action}/></section>;
}

type SaleRow={id:string,invoice_number:string,sale_price:string,salesperson:string|null,sale_date:string,created_at:string,vehicles?:{model:string,chassis_number:string}|null,customers?:{full_name:string}|null};
type VehicleRow={id:string,model:string,status:string,branch_id:string};
type InquiryRow={id:string,created_at:string,status:string,classification:string|null,follow_up_date:string|null,follow_up_done:number|boolean,customers?:{full_name:string}|null,vehicles?:{model:string}|null};
type RcRow={id:string,rc_status:string};
type ExpenseRow={id:string,amount:string,expense_date:string};
export function Dashboard(){
 const {profile,user,isOwner,roleName,hasPermission}=useAuth();
 const canSeeMoney=isOwner||roleName==='Admin'||hasPermission('finance')||hasPermission('accounting');
 const salesQ=useQuery<SaleRow[]>({table:'sales',select:'*, vehicles(model, chassis_number), customers(full_name)',order:[{col:'created_at',asc:false}]});
 const vehiclesQ=useQuery<VehicleRow[]>({table:'vehicles',select:'id,model,status,branch_id',order:[{col:'created_at',asc:false}]});
 const inquiriesQ=useQuery<InquiryRow[]>({table:'inquiries',select:'*, customers(full_name), vehicles(model)',order:[{col:'created_at',asc:false}]});
 const rcQ=useQuery<RcRow[]>({table:'rc_records',select:'id,rc_status',order:[{col:'created_at',asc:false}]});
 const expensesQ=useQuery<ExpenseRow[]>({table:'expenses',select:'id,amount,expense_date',filters:[{col:'deleted_at',op:'is',val:null}],order:[{col:'expense_date',asc:false}]});
 const summaryQ=useResource<{metrics:{stock?:{status:string,count:number}[],people?:{status:string,count:number}[],financePending?:number,reportedToday?:string},scope:string,asOf:string}>('/api/v2/summary');
 const sales:SaleRow[]=(salesQ.data||[]) as SaleRow[];
 const vehicles:VehicleRow[]=(vehiclesQ.data||[]) as VehicleRow[];
 const inquiries:InquiryRow[]=(inquiriesQ.data||[]) as InquiryRow[];
 const rcRecords:RcRow[]=(rcQ.data||[]) as RcRow[];
 const expenses:ExpenseRow[]=(expensesQ.data||[]) as ExpenseRow[];
 const m=summaryQ.data?.metrics;
 const loading=salesQ.loading||vehiclesQ.loading||inquiriesQ.loading||rcQ.loading||expensesQ.loading||summaryQ.loading;
 const error=salesQ.error||vehiclesQ.error||inquiriesQ.error||rcQ.error||expensesQ.error||summaryQ.error;
 const today=nepalDate();
 const isToday=(d:string)=>!!d&&d===today;
 const isThisMonth=(d:string)=>!!d&&d.slice(0,7)===today.slice(0,7);
 const todaySales=sales.filter(s=>isToday(s.sale_date));
 const monthSales=sales.filter(s=>isThisMonth(s.sale_date));
 const availableStock=vehicles.filter(v=>v.status==='available').length;
 const pendingRc=rcRecords.filter(r=>r.rc_status==='pending').length;
 const todayInquiries=inquiries.filter(i=>isToday(String(i.created_at||'').slice(0,10)));
 const todayRevenue=todaySales.reduce((s,x)=>s+Number(x.sale_price||0),0);
 const monthRevenue=monthSales.reduce((s,x)=>s+Number(x.sale_price||0),0);
 const monthExpenses=expenses.filter(e=>isThisMonth(e.expense_date)).reduce((s,e)=>s+Number(e.amount||0),0);
 const monthProfit=monthRevenue-monthExpenses;

 // charts refs
 const salesCanvas=useRef<HTMLCanvasElement|null>(null);
 const stockCanvas=useRef<HTMLCanvasElement|null>(null);
 const salesChartRef=useRef<any>(null);
 const stockChartRef=useRef<any>(null);
 useEffect(()=>{
   if(!salesCanvas.current||!(window as any).Chart)return;
   const days:string[]=[];
   for(let i=29;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);days.push(d.toISOString().slice(0,10));}
   const totals=days.map(d=>sales.filter(s=>s.sale_date===d).reduce((sum,s)=>sum+Number(s.sale_price||0),0));
   if(salesChartRef.current)salesChartRef.current.destroy();
   salesChartRef.current=new (window as any).Chart(salesCanvas.current,{type:'line',data:{labels:days.map(d=>new Date(d).toLocaleDateString(undefined,{month:'short',day:'numeric'})),datasets:[{label:'Revenue',data:totals,borderColor:'#44784f',backgroundColor:'rgba(68,120,79,0.12)',tension:0.35,fill:true,pointRadius:0,borderWidth:2}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{display:false},ticks:{maxTicksLimit:6,font:{size:10}}},y:{grid:{color:'rgba(0,0,0,0.05)'},ticks:{font:{size:10},callback:(v:any)=>'NPR '+v}}}}});
   return()=>{if(salesChartRef.current){salesChartRef.current.destroy();salesChartRef.current=null;}};
 },[sales]);
 useEffect(()=>{
   if(!stockCanvas.current||!(window as any).Chart)return;
   const statuses=['available','reserved','sold','returned'];
   const counts=statuses.map(s=>vehicles.filter(v=>v.status===s).length);
   if(stockChartRef.current)stockChartRef.current.destroy();
   stockChartRef.current=new (window as any).Chart(stockCanvas.current,{type:'doughnut',data:{labels:statuses.map(s=>s[0].toUpperCase()+s.slice(1)),datasets:[{data:counts,backgroundColor:['#44784f','#c97b08','#2563b8','#c03a2b'],borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:11}}}},cutout:'68%'}});
   return()=>{if(stockChartRef.current){stockChartRef.current.destroy();stockChartRef.current=null;}};
 },[vehicles]);

 const topModels=(Array.from(sales.reduce((m:Map<string,number>,s:SaleRow)=>{const model=s.vehicles?.model||'Unknown';m.set(model,(m.get(model)||0)+1);return m;},new Map<string,number>()).entries()) as [string,number][]).sort((a,b)=>b[1]-a[1]).slice(0,5);
 const salesperson=(Array.from(sales.reduce((m:Map<string,number>,s:SaleRow)=>{const sp=s.salesperson||'Unassigned';m.set(sp,(m.get(sp)||0)+1);return m;},new Map<string,number>()).entries()) as [string,number][]).sort((a,b)=>b[1]-a[1]).slice(0,5);
 const followups=inquiries.filter(i=>!i.follow_up_done&&i.follow_up_date&&i.follow_up_date>=today).sort((a,b)=>String(a.follow_up_date).localeCompare(String(b.follow_up_date))).slice(0,5);
 const lowThreshold=3;
 const lowStock=(Array.from(vehicles.filter(v=>v.status==='available').reduce((m:Map<string,number>,v:VehicleRow)=>{m.set(v.model,(m.get(v.model)||0)+1);return m;},new Map<string,number>()).entries()) as [string,number][]).filter(([,c])=>c<=lowThreshold).sort((a,b)=>a[1]-b[1]);
 const recentEvents=[...sales.slice(0,6).map(s=>({ts:s.created_at,text:`Sale ${s.invoice_number} — ${s.vehicles?.model||''} to ${s.customers?.full_name||'customer'}`,badge:'badge-green',badgeText:canSeeMoney?npr(s.sale_price):'—'})),...inquiries.slice(0,6).map(i=>({ts:i.created_at,text:`Inquiry from ${i.customers?.full_name||'a customer'}`,badge:'badge-amber',badgeText:i.classification||''}))].sort((a,b)=>new Date(b.ts).getTime()-new Date(a.ts).getTime()).slice(0,8);

 return <Page title={'Welcome, '+(profile?.full_name||user?.full_name||'team')} subtitle="Your Alfa Green operational overview." actions={<button className="btn btn-outline" onClick={()=>{salesQ.reload();vehiclesQ.reload();inquiriesQ.reload();rcQ.reload();expensesQ.reload();summaryQ.reload();}}>Refresh overview</button>}>
  <State loading={loading} error={error} onRetry={()=>{salesQ.reload();vehiclesQ.reload();inquiriesQ.reload();rcQ.reload();expensesQ.reload();summaryQ.reload();}}/>
  <div className="stat-grid">
   <Metric title="Today's sales" value={canSeeMoney?npr(todayRevenue):'Hidden'} note={canSeeMoney?undefined:'Money details hidden for your role'}/>
   <Metric title="Monthly sales (units)" value={monthSales.length}/>
   <Metric title="Available stock" value={availableStock}/>
   <Metric title="Pending RC" value={pendingRc}/>
   <Metric title="Today's inquiries" value={todayInquiries.length}/>
  </div>
  {canSeeMoney&&<div className="stat-grid">
   <Metric title="Monthly revenue" value={npr(monthRevenue)}/>
   <Metric title="Monthly expenses" value={npr(monthExpenses)}/>
   <Metric title="Estimated margin" value={npr(monthProfit)}/>
   {m?.financePending!==undefined&&<Metric title="Pending finance approvals" value={m.financePending}/>}
   {m?.reportedToday!==undefined&&<Metric title="Reported collections today" value={npr(m.reportedToday)} note="Not necessarily verified"/>}
  </div>}
  {m?.people&&<div className="stat-grid"><Metric title="Active employees" value={m.people.find(r=>r.status==='active')?.count||0}/>{m.stock&&<Metric title="Available vehicles (summary)" value={m.stock.find(r=>r.status==='available')?.count||0}/>}</div>}
  <section className="card"><h2>People and operations</h2><div className="quick-grid">{canOpen(profile,'people')&&<Link to="/employees">Employee directory <span>→</span></Link>}{(isOwner||profile?.role?.name==='Admin')&&<Link to="/employees?tab=access">Employee access <span>→</span></Link>}<Link to="/my-profile">My profile <span>→</span></Link>{canOpen(profile,'attendance')&&<Link to="/attendance">Attendance <span>→</span></Link>}<Link to="/work">Tasks & leave <span>→</span></Link>{canOpen(profile,'stock')&&<Link to="/stock">Vehicle stock <span>→</span></Link>}{canOpen(profile,'stock')&&<Link to="/inventory">Transfers <span>→</span></Link>}{canOpen(profile,'sales')&&<Link to="/sales">Sales <span>→</span></Link>}{canOpen(profile,'sales')&&<Link to="/payments">Payments <span>→</span></Link>}{canOpen(profile,'rc')&&<Link to="/rc">RC management <span>→</span></Link>}{canOpen(profile,'service')&&<Link to="/spare-parts">Spare parts <span>→</span></Link>}{canOpen(profile,'expenses')&&<Link to="/expenses">Expenses <span>→</span></Link>}{canOpen(profile,'accounting')&&<Link to="/accounting">Accounting <span>→</span></Link>}{canOpen(profile,'finance')&&<Link to="/finance">Finance &amp; collections <span>→</span></Link>}{isOwner&&<Link to="/dealers">Dealer statements <span>→</span></Link>}{isOwner&&<Link to="/imports">Importer shipments <span>→</span></Link>}</div></section>
  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
   <section className="card" style={{marginBottom:0}}><div className="card-title">Sales — last 30 days</div><div style={{position:'relative',height:220}}><canvas ref={salesCanvas}/></div></section>
   <section className="card" style={{marginBottom:0}}><div className="card-title">Stock by status</div><div style={{position:'relative',height:220}}><canvas ref={stockCanvas}/></div></section>
  </div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:16,marginTop:16}}>
   <section className="card" style={{marginBottom:0}}><div className="card-title">Top selling models</div>{topModels.length?topModels.map(([model,count])=><div className="permission-row" key={model}><div>{model}</div><span className="badge badge-green">{count} sold</span></div>):<p className="muted" style={{padding:'8px 0'}}>No sales yet.</p>}</section>
   <section className="card" style={{marginBottom:0}}><div className="card-title">Salesperson ranking</div>{salesperson.length?salesperson.map(([sp,count],idx)=><div className="permission-row" key={sp}><div>#{idx+1} {sp}</div><span className="badge badge-blue">{count} units</span></div>):<p className="muted" style={{padding:'8px 0'}}>No sales yet.</p>}</section>
   <section className="card" style={{marginBottom:0}}><div className="card-title">Upcoming follow-ups</div>{followups.length?followups.map(i=><div className="permission-row" key={i.id}><div>{i.customers?.full_name||'Unknown'}</div><span className="badge badge-amber">{i.follow_up_date}</span></div>):<p className="muted" style={{padding:'8px 0'}}>No upcoming follow-ups.</p>}</section>
   <section className="card" style={{marginBottom:0}}><div className="card-title">Low stock</div>{lowStock.length?lowStock.map(([model,count])=><div className="permission-row" key={model}><div>{model}</div><span className="badge badge-red">{count} left</span></div>):<p className="muted" style={{padding:'8px 0'}}>All models are well stocked.</p>}</section>
  </div>
  <section className="card" style={{marginTop:16}}><div className="card-title">Recent activity</div>{recentEvents.length?recentEvents.map((e,idx)=><div className="permission-row" key={idx}><div><strong>{e.text}</strong><div className="text-muted">{e.ts}</div></div><span className={`badge ${e.badge}`}>{e.badgeText}</span></div>):<div className="empty-state"><div className="ei">Empty</div><p>No recent activity yet.</p></div>}</section>
  <Banner>This is the main Alfa Green ERP. The old V1 ERP is kept as a read-only reference backup at /legacy. Data is loaded from authorized server APIs, not demo values.</Banner>
 </Page>;
}
