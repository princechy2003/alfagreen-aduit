import {useState,type FormEvent} from 'react';
import {useAuth} from '../auth/AuthContext.jsx';
import {eq,query,rpc} from '../db';
import {Badge,Banner,Feedback,Metric,Page,State,Table,formValues,nepalDate,npr,useAction,useQuery} from './ui';
type Account={id:string,code:string,name:string,type:string,status:string};
type Entry={id:string,entry_number:string,entry_date:string,description:string|null,source_type:string,branch_id:string|null,journal_entry_lines?:{debit:string,credit:string}[]};
type LedgerRow={entry_id:string,entry_date:string,entry_number:string,entry_description:string|null,source_type:string,account_code:string,account_name:string,debit:string,credit:string,running_balance:string};
type PnLRow={account_name:string,account_type:string,total:string};
type BsRow={account_code:string,account_name:string,account_type:string,balance:string};
type Closing={id:string,period_type:string,period_start:string,period_end:string,total_income:string,total_expense:string,net_profit:string,cash_balance:string,bank_balance:string,branch_id:string|null,closed_by:string|null,closed_at:string};
type Branch={id:string,name:string};
type Line={account_id:string,debit:string,credit:string};
const TABS=[['overview','Overview'],['journal','Journal'],['ledger','Ledger'],['cash','Cash & bank'],['pnl','Profit & loss'],['bs','Balance sheet'],['closings','Closings']] as const;
function monthStart(){return nepalDate().slice(0,7)+'-01';}
function Overview(){
 const [start,setStart]=useState(monthStart()),[end,setEnd]=useState(nepalDate()),[asOf,setAsOf]=useState(nepalDate());
 const [data,setData]=useState<{pnl:PnLRow[],bs:BsRow[],error:string,loaded:boolean}>({pnl:[],bs:[],error:'',loaded:false});
 const [rev,setRev]=useState(0);
 const action=useAction(()=>{});
 async function load(){
  setData(d=>({...d,error:''}));
  try{
   const [pnl,bs]=await Promise.all([rpc<PnLRow[]>('fn_profit_and_loss',{p_start:start,p_end:end,p_branch_id:null}),rpc<BsRow[]>('fn_balance_sheet',{p_as_of:asOf,p_branch_id:null})]);
   setData({pnl,bs,error:'',loaded:true});setRev(r=>r+1);
  }catch(e){setData({pnl:[],bs:[],error:(e as Error).message,loaded:true});}
 }
 const income=(data.pnl||[]).filter(r=>r.account_type==='income').reduce((s,r)=>s+Number(r.total||0),0);
 const expense=(data.pnl||[]).filter(r=>r.account_type==='expense').reduce((s,r)=>s+Number(r.total||0),0);
 const assets=(data.bs||[]).filter(r=>r.account_type==='asset').reduce((s,r)=>s+Number(r.balance||0),0);
 const liab=(data.bs||[]).filter(r=>r.account_type==='liability').reduce((s,r)=>s+Number(r.balance||0),0);
 const equity=(data.bs||[]).filter(r=>r.account_type==='equity').reduce((s,r)=>s+Number(r.balance||0),0);
 return <><section className="card"><h2>Profit & loss and balance sheet</h2>
  <div className="form-grid"><label>P&L from<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>P&L to<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><label>Balance sheet as of<input type="date" value={asOf} onChange={e=>setAsOf(e.target.value)}/></label><div className="form-span"><button className="btn btn-primary" onClick={()=>void load()} disabled={action.busy}>Run report</button></div></div>
  <Feedback {...action}/>{data.error&&<Banner>{data.error}</Banner>}
  {data.loaded&&<><div className="stat-grid"><Metric title="Income" value={npr(income)}/><Metric title="Expenses" value={npr(expense)}/><Metric title="Net profit" value={npr(income-expense)}/><Metric title="Assets" value={npr(assets)}/></div>
   <div className="two-col"><div><h3>Profit & loss ({start} to {end})</h3><Table headers={['Account','Type','Amount']} rows={(data.pnl||[]).map(r=>[r.account_name,<Badge value={r.account_type}/>,npr(r.total)])}/></div>
   <div><h3>Balance sheet as of {asOf}</h3><Table headers={['Code','Account','Type','Balance']} rows={(data.bs||[]).map(r=>[r.account_code,r.account_name,<Badge value={r.account_type}/>,npr(r.balance)])}/><p className="muted">Assets {npr(assets)} = Liabilities {npr(liab)} + Equity {npr(equity)}</p></div></div></>}
 </section></>;
}
function Journal(){
 const [creating,setCreating]=useState(false),[lines,setLines]=useState<Line[]>([{account_id:'',debit:'',credit:''},{account_id:'',debit:'',credit:''}]),[view,setView]=useState<Entry|null>(null);
 const res=useQuery<Entry[]>({table:'journal_entries',select:'*, journal_entry_lines(debit, credit)',order:[{col:'entry_date',asc:false},{col:'created_at',asc:false}],limit:100});
 const accounts=useQuery<Account[]>({table:'chart_of_accounts',select:'*',filters:[eq('status','active')],order:[{col:'code'}]});
 const detail=useQuery<{account_id:string,debit:string,credit:string,description:string|null,chart_of_accounts?:{code:string,name:string}}[]>(view?{table:'journal_entry_lines',select:'*, chart_of_accounts(code, name)',filters:[eq('entry_id',view.id)]}:null);
 const action=useAction(()=>{res.reload();detail.reload();});
 const debitTotal=lines.reduce((s,l)=>s+Number(l.debit||0),0),creditTotal=lines.reduce((s,l)=>s+Number(l.credit||0),0);
 const balanced=Math.abs(debitTotal-creditTotal)<0.005&&debitTotal>0&&lines.length>=2&&lines.every(l=>l.account_id&&(Number(l.debit||0)>0||Number(l.credit||0)>0));
 function setLine(i:number,patch:Partial<Line>){setLines(ls=>ls.map((l,idx)=>idx===i?{...l,...patch}:l));}
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const f=formValues(e);
  if(!balanced){return;}
  if(!window.confirm('Post this journal entry to the books?'))return;
  const ok=await action.run(async()=>{
   const rows=await query<{id:string}[]>({table:'journal_entries',insert:{entry_date:f.entry_date,description:String(f.description||'').trim()||null,source_type:'journal'},select:'id'});
   const entryId=rows?.[0]?.id;if(!entryId)throw new Error('Could not create journal entry');
   const payload=lines.map(l=>({entry_id:entryId,account_id:l.account_id,debit:Number(l.debit||0),credit:Number(l.credit||0),description:String(f.description||'').trim()||null}));
   try{await query({table:'journal_entry_lines',insert:payload});}catch(err){throw new Error('Entry header saved but lines failed. Check the entry and add lines: '+(err as Error).message);}
  },'Journal entry posted');
  if(ok){setCreating(false);setLines([{account_id:'',debit:'',credit:''},{account_id:'',debit:'',credit:''}]);}
 }
 return <><Feedback {...action}/>
  <div className="filter-bar"><button className="btn btn-primary" onClick={()=>setCreating(v=>!v)}>{creating?'Close form':'+ New journal entry'}</button><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  {creating&&<section className="card"><h2>New journal entry</h2>
   <form onSubmit={save}>
    <div className="form-grid"><label>Entry date<input name="entry_date" type="date" required defaultValue={nepalDate()}/></label><label className="form-span">Description<input name="description" required maxLength={255}/></label></div>
    <Table headers={['Account','Debit (NPR)','Credit (NPR)','']} rows={lines.map((l,i)=>[
     <select aria-label={'Account line '+(i+1)} value={l.account_id} onChange={e=>setLine(i,{account_id:e.target.value})}><option value="">Select account</option>{(accounts.data||[]).map(a=><option key={a.id} value={a.id}>{a.code} · {a.name} ({a.type})</option>)}</select>,
     <input aria-label={'Debit line '+(i+1)} type="number" min="0" step="0.01" value={l.debit} onChange={e=>setLine(i,{debit:e.target.value,credit:e.target.value?l.credit:''})}/>,
     <input aria-label={'Credit line '+(i+1)} type="number" min="0" step="0.01" value={l.credit} onChange={e=>setLine(i,{credit:e.target.value,debit:e.target.value?l.debit:''})}/>,
     <button type="button" className="btn btn-outline" disabled={lines.length<=2} onClick={()=>setLines(ls=>ls.filter((_,idx)=>idx!==i))}>Remove</button>
    ])}/>
    <div className="button-row"><button type="button" className="btn btn-outline" onClick={()=>setLines(ls=>[...ls,{account_id:'',debit:'',credit:''}])}>+ Add line</button><span className="muted">Debit {npr(debitTotal)} · Credit {npr(creditTotal)}</span><button className="btn btn-primary" disabled={action.busy||!balanced}>Post entry</button></div>
   </form>
   <Banner>Lines must balance. Posted entries cannot be edited in this screen.</Banner>
  </section>}
  {view&&<section className="card"><h2>Entry {view.entry_number}</h2><p className="muted">{view.entry_date} · {view.description||'—'} · source {view.source_type}</p><State {...detail} onRetry={detail.reload}/>{detail.data&&<Table headers={['Code','Account','Debit','Credit']} rows={detail.data.map(l=>[l.chart_of_accounts?.code||'—',l.chart_of_accounts?.name||l.account_id,npr(l.debit),npr(l.credit)])}/>}<div className="button-row"><button className="btn btn-outline" onClick={()=>setView(null)}>Close</button></div></section>}
  <State {...res} onRetry={res.reload}/>
  {res.data&&<section className="card"><h2>Journal entries</h2><Table headers={['Entry','Date','Description','Source','Debit','Credit','Action']} rows={res.data.map(e=>{const d=(e.journal_entry_lines||[]).reduce((s,l)=>s+Number(l.debit||0),0);const c=(e.journal_entry_lines||[]).reduce((s,l)=>s+Number(l.credit||0),0);return [<strong>{e.entry_number}</strong>,e.entry_date,e.description||'—',<Badge value={e.source_type}/>,npr(d),npr(c),<button className="btn btn-outline" onClick={()=>setView(e)}>View lines</button>];})}/></section>}
 </>;
}
function Ledger(){
 const accounts=useQuery<Account[]>({table:'chart_of_accounts',select:'*',order:[{col:'code'}]});
 const [code,setCode]=useState('');
 const rows=useQuery<LedgerRow[]>(code?{table:'v_ledger',select:'*',filters:[eq('account_code',code)],order:[{col:'entry_date',asc:false}],limit:200}:null);
 const debit=(rows.data||[]).reduce((s,r)=>s+Number(r.debit||0),0),credit=(rows.data||[]).reduce((s,r)=>s+Number(r.credit||0),0);
 return <section className="card"><h2>General ledger</h2><div className="filter-bar"><select aria-label="Ledger account" value={code} onChange={e=>setCode(e.target.value)}><option value="">Select account</option>{(accounts.data||[]).map(a=><option key={a.id} value={a.code}>{a.code} · {a.name}</option>)}</select><button className="btn btn-outline" onClick={rows.reload} disabled={!code}>Refresh</button></div>
  {!code&&<p className="muted">Choose an account to see its postings and running balance.</p>}
  <State {...rows} onRetry={rows.reload}/>{rows.data&&<><div className="stat-grid compact"><Metric title="Debit" value={npr(debit)}/><Metric title="Credit" value={npr(credit)}/><Metric title="Balance" value={npr(debit-credit)}/></div><Table headers={['Date','Entry','Description','Source','Debit','Credit','Running balance']} rows={rows.data.map(r=>[r.entry_date,r.entry_number,r.entry_description||'—',<Badge value={r.source_type}/>,npr(r.debit),npr(r.credit),npr(r.running_balance)])}/></>}
 </section>;
}
function CashBank(){
 const cash=useQuery<LedgerRow[]>({table:'v_cash_book',select:'*',order:[{col:'entry_date',asc:false}],limit:100});
 const bank=useQuery<LedgerRow[]>({table:'v_bank_book',select:'*',order:[{col:'entry_date',asc:false}],limit:100});
 const latest=(rows:LedgerRow[]|null)=>rows&&rows.length?npr(rows[0].running_balance):'NPR 0.00';
 const book=(title:string,r:ReturnType<typeof useQuery<LedgerRow[]>>)=> <section className="card"><h2>{title}</h2><State {...r} onRetry={r.reload}/>{r.data&&<Table headers={['Date','Entry','Description','Debit','Credit','Balance']} rows={r.data.map(x=>[x.entry_date,x.entry_number,x.entry_description||'—',npr(x.debit),npr(x.credit),npr(x.running_balance)])}/>}</section>;
 return <><div className="stat-grid"><Metric title="Cash in hand" value={latest(cash.data)}/><Metric title="Bank balance" value={latest(bank.data)}/></div>{book('Cash book (account 1000)',cash)}{book('Bank book (account 1010)',bank)}</>;
}
function PnL(){
 const [start,setStart]=useState(monthStart()),[end,setEnd]=useState(nepalDate());
 const [data,setData]=useState<PnLRow[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function run(){setBusy(true);setError('');try{setData(await rpc<PnLRow[]>('fn_profit_and_loss',{p_start:start,p_end:end,p_branch_id:null}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const income=(data||[]).filter(r=>r.account_type==='income').reduce((s,r)=>s+Number(r.total||0),0),expense=(data||[]).filter(r=>r.account_type==='expense').reduce((s,r)=>s+Number(r.total||0),0);
 return <section className="card"><h2>Profit & loss</h2><div className="form-grid"><label>From<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>To<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><div className="form-span"><button className="btn btn-primary" onClick={()=>void run()} disabled={busy||start>end}>Run profit & loss</button></div></div>{error&&<Banner>{error}</Banner>}{data&&<><div className="stat-grid"><Metric title="Income" value={npr(income)}/><Metric title="Expenses" value={npr(expense)}/><Metric title="Net profit" value={npr(income-expense)}/></div><Table headers={['Account','Type','Amount']} rows={data.map(r=>[r.account_name,<Badge value={r.account_type}/>,npr(r.total)])}/></>}</section>;
}
function BalanceSheet(){
 const [asOf,setAsOf]=useState(nepalDate());
 const [data,setData]=useState<BsRow[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function run(){setBusy(true);setError('');try{setData(await rpc<BsRow[]>('fn_balance_sheet',{p_as_of:asOf,p_branch_id:null}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const sum=(t:string)=>(data||[]).filter(r=>r.account_type===t).reduce((s,r)=>s+Number(r.balance||0),0);
 return <section className="card"><h2>Balance sheet</h2><div className="form-grid"><label>As of<input type="date" value={asOf} onChange={e=>setAsOf(e.target.value)}/></label><div className="form-span"><button className="btn btn-primary" onClick={()=>void run()} disabled={busy}>Run balance sheet</button></div></div>{error&&<Banner>{error}</Banner>}{data&&<><div className="stat-grid"><Metric title="Assets" value={npr(sum('asset'))}/><Metric title="Liabilities" value={npr(sum('liability'))}/><Metric title="Equity" value={npr(sum('equity'))}/></div><Table headers={['Code','Account','Type','Balance']} rows={data.map(r=>[r.account_code,r.account_name,<Badge value={r.account_type}/>,npr(r.balance)])}/></>}</section>;
}
function Closings(){
 const [type,setType]=useState('monthly'),[day,setDay]=useState(nepalDate());
 const res=useQuery<Closing[]>({table:'accounting_closings',select:'*',order:[{col:'period_start',asc:false}]});
 const action=useAction(res.reload);
 const start=type==='monthly'?day.slice(0,7)+'-01':day;
 async function closePeriod(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!window.confirm('Close this accounting period? This saves a snapshot of income, expense and balances.'))return;
  await action.run(async()=>{
   const [pnl,bs,cash,bank]=await Promise.all([rpc<PnLRow[]>('fn_profit_and_loss',{p_start:start,p_end:day,p_branch_id:null}),rpc<BsRow[]>('fn_balance_sheet',{p_as_of:day,p_branch_id:null}),query<{running_balance:string}[]>({table:'v_cash_book',select:'running_balance',order:[{col:'entry_date',asc:false}],limit:1}),query<{running_balance:string}[]>({table:'v_bank_book',select:'running_balance',order:[{col:'entry_date',asc:false}],limit:1})]);
   const income=pnl.filter(r=>r.account_type==='income').reduce((s,r)=>s+Number(r.total||0),0);
   const expense=pnl.filter(r=>r.account_type==='expense').reduce((s,r)=>s+Number(r.total||0),0);
   await query({table:'accounting_closings',insert:{period_type:type,period_start:start,period_end:day,total_income:income,total_expense:expense,net_profit:income-expense,cash_balance:Number(cash?.[0]?.running_balance||0),bank_balance:Number(bank?.[0]?.running_balance||0)}});
  },'Accounting period closed');
 }
 return <><section className="card"><h2>Close an accounting period</h2><form className="form-grid" onSubmit={closePeriod}><label>Period type<select value={type} onChange={e=>setType(e.target.value)}><option value="monthly">Monthly</option><option value="daily">Daily</option></select></label><label>{type==='monthly'?'Month end date':'Date'}<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label><div className="form-span"><button className="btn btn-primary" disabled={action.busy}>Save closing snapshot</button></div></form></section>
  <Feedback {...action}/><State {...res} onRetry={res.reload}/>{res.data&&<section className="card"><h2>Closing history</h2><Table headers={['Type','Period','Income','Expense','Net profit','Cash','Bank','Closed']} rows={res.data.map(c=>[<Badge value={c.period_type}/>,c.period_start+' → '+c.period_end,npr(c.total_income),npr(c.total_expense),npr(c.net_profit),npr(c.cash_balance),npr(c.bank_balance),String(c.closed_at).slice(0,10)])}/></section>}</>;
}
export function AccountingPage(){
 const [tab,setTab]=useState<typeof TABS[number][0]>('overview');
 const {profile}=useAuth();
 return <Page title="Accounting" subtitle="Double-entry books fed by sales, collections, expenses and manual journal entries. " actions={undefined}>
  <div className="tabs" role="tablist">{TABS.map(([k,label])=><button key={k} type="button" role="tab" aria-selected={tab===k} className={tab===k?'selected':''} onClick={()=>setTab(k)}>{label}</button>)}</div>
  {tab==='overview'&&<Overview/>}
  {tab==='journal'&&<Journal/>}
  {tab==='ledger'&&<Ledger/>}
  {tab==='cash'&&<CashBank/>}
  {tab==='pnl'&&<PnL/>}
  {tab==='bs'&&<BalanceSheet/>}
  {tab==='closings'&&<Closings/>}
  <Banner>{profile?.branch_restricted?'Reports are limited to your branch.':'Reports cover all branches.'} Owner and accountant review the books; branch staff record source documents.</Banner>
 </Page>;
}
