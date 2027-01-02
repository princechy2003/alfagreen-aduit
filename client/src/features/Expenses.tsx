import {useState,type FormEvent} from 'react';
import {useAuth} from '../auth/AuthContext.jsx';
import {eq,isNull} from '../db';
import {Banner,Feedback,Metric,Page,State,Table,formValues,nepalDate,npr,post,useAction,useQuery} from './ui';
type Expense={id:string,expense_date:string,category_id:string|null,description:string|null,amount:string,branch_id:string|null,created_by_name:string|null,expense_categories?:{name:string}|null};
type Category={id:string,name:string,sort_order:number};
type Branch={id:string,name:string};
export function ExpensesPage(){
 const {profile,isOwner}=useAuth();
 const [search,setSearch]=useState(''),[adding,setAdding]=useState(false),[receipt,setReceipt]=useState('');
 const res=useQuery<Expense[]>({table:'expenses',select:'*, expense_categories(name)',filters:[isNull('deleted_at')],order:[{col:'expense_date',asc:false},{col:'created_at',asc:false}]});
 const categories=useQuery<Category[]>({table:'expense_categories',select:'*',order:[{col:'sort_order'}]});
 const branches=useQuery<Branch[]>({table:'branches',select:'id,name',order:[{col:'name'}]});
 const action=useAction(res.reload);
 const rows=(res.data||[]).filter(e=>{const q=search.toLowerCase();return !q||[e.description,e.expense_categories?.name,e.created_by_name].some(x=>String(x||'').toLowerCase().includes(q));});
 const total=(res.data||[]).reduce((s,e)=>s+Number(e.amount||0),0);
 const month=nepalDate().slice(0,7);
 const monthTotal=(res.data||[]).filter(e=>String(e.expense_date).startsWith(month)).reduce((s,e)=>s+Number(e.amount||0),0);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const f=formValues(e);
  if(!window.confirm('Submit this expense for approval? It is booked only after an independent reviewer approves it.'))return;
  setReceipt('');
  const ok=await action.run(async()=>{const r=await post<{id:string}>('/api/finance',{action:'expense',category:f.category,amount:String(f.amount),day:nepalDate(),reason:String(f.description||'').trim(),branch:String(f.branch||profile?.branch_id||'')});setReceipt(r.id);},'Expense submitted for approval. A second authorised user must approve it.');
  if(ok)setAdding(false);
 }
 return <Page title="Expenses" subtitle="Approved branch expenses and new expense requests for finance approval." actions={<button className="btn btn-primary" onClick={()=>setAdding(v=>!v)}>{adding?'Close form':'+ New expense'}</button>}>
  <State {...res} onRetry={res.reload}/><Feedback {...action}/>
  {receipt&&<Banner>Request {receipt.slice(0,8)}… submitted. Track and approve it in Finance & collections.</Banner>}
  {adding&&<section className="card"><h2>New expense request</h2>
   <form className="form-grid" onSubmit={submit}>
    <label>Date<input type="date" value={nepalDate()} readOnly disabled/></label>
    {isOwner&&<label>Branch<select name="branch" required defaultValue={profile?.branch_id||''}><option value="">Select branch</option>{(branches.data||[]).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
    <label>Category<select name="category" required defaultValue=""><option value="">Select category</option>{(categories.data||[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Amount (NPR)<input name="amount" type="number" min="0.01" step="0.01" required/></label>
    <label className="form-span">Description / reason<input name="description" required maxLength={255}/></label>
    <div className="form-span"><div className="button-row"><button className="btn btn-primary" disabled={action.busy}>Submit for approval</button><button type="button" className="btn btn-outline" onClick={()=>setAdding(false)}>Cancel</button></div></div>
   </form>
   <p className="muted">Use today’s Nepal date only. The submitter cannot approve their own expense.</p>
  </section>}
  <div className="filter-bar"><input aria-label="Search expenses" placeholder="Search description, category or user…" value={search} onChange={e=>setSearch(e.target.value)}/><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  {res.data&&<><div className="stat-grid"><Metric title="Approved expenses shown" value={rows.length}/><Metric title="This month (Nepal)" value={npr(monthTotal)}/><Metric title="Total listed" value={npr(total)}/></div>
   <section className="card"><h2>Approved expenses</h2><Table headers={['Date','Category','Description','Branch','Amount','Recorded by']} rows={rows.map(e=>[e.expense_date,e.expense_categories?.name||'—',e.description||'—',e.branch_id||'—',npr(e.amount),e.created_by_name||'—'])}/></section></>}
  <Banner>Only approved expense requests appear in this list and in the accounting books. Pending requests are handled in Finance & collections.</Banner>
 </Page>;
}
