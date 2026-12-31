import {useState,type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../auth/AuthContext.jsx';
import {Badge,Banner,Page,State,Table,Metric,Feedback,minutes,nepalDate,npr,post,formValues,useAction,useResource} from './ui';
type Employee={id:string,employee_code:string,full_name:string,phone:string|null,email:string|null,department:string|null,designation:string|null,joining_date:string|null,branch_name:string,branch_id:string,status:string};
type Period={id:string,salary_month:string,due:string,paid:string,balance:string,status:string};
type Salary={current:{effective_month:string,amount:string}|null,legacy:string|null,terms:{effective_month:string,amount:string}[],periods:Period[],payments:{id:string,salary_month:string,amount:string,paid_on:string,method:string,reference:string}[],year:string};
type Report={rows:{date:string,in_at:string|null,out_at:string|null,status:string,net_minutes:number|null,late_minutes:number|null,repeats:number}[],totals:{days:number,complete:number,review:number,net_minutes:number,net_days:number},configured:boolean,mapped?:boolean};
type Data={profile:Employee,canManage:boolean,today:string,attendance:Report,salary:Salary};
const time=(v:string|null)=>v?v.slice(11,19):'—';
const initials=(v:string)=>v.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
export function MyStaffProfile(){
 const {profile}=useAuth();
 return <Page title="My staff profile" subtitle="Your private employment, attendance and salary records." actions={<Link to="/work" className="btn btn-outline">My tasks & leave</Link>}>
  {!profile?.employee_id?<Banner>Your login is not linked to an employee. Ask the owner or admin to link your existing account.</Banner>:<PrivateStaffPanel key={profile.employee_id} employee="me" showProfile/>}
 </Page>;
}
export function PrivateStaffPanel({employee,showProfile=false}:{employee:string,showProfile?:boolean}){
 const today=nepalDate();
 const [tab,setTab]=useState(showProfile?'Overview':'Salary'),[mode,setMode]=useState('month'),[value,setValue]=useState(today.slice(0,7)),[year,setYear]=useState(today.slice(0,4));
 const path='/api/v2/staff/'+encodeURIComponent(employee);
 const result=useResource<Data>(path+'?'+new URLSearchParams({mode,value,year})),r=result.data;
 return <>
  <State {...result} onRetry={result.reload}/>
  {r&&<>
   {showProfile&&<><section className="card profile-heading"><span className="employee-avatar large">{initials(r.profile.full_name)}</span><div><h2>{r.profile.full_name}</h2><p className="muted">{r.profile.employee_code} · {r.profile.branch_name||r.profile.branch_id}</p><Badge value={r.profile.status}/></div></section>
   <div className="tabs" role="tablist">{['Overview','Check-in & out','Salary','Payment history'].map(t=><button type="button" role="tab" aria-selected={tab===t} key={t} className={tab===t?'selected':''} onClick={()=>setTab(t)}>{t}</button>)}</div></>}
   {tab==='Overview'&&<><div className="stat-grid"><Metric title="Monthly salary" value={r.salary.current?npr(r.salary.current.amount):'Not confirmed'}/><Metric title="Complete days this month" value={r.attendance.totals.complete}/><Metric title="Recorded work hours" value={r.attendance.totals.net_days?minutes(r.attendance.totals.net_minutes):'—'}/></div><section className="card"><h2>My details</h2><dl className="detail-grid">{[['Employee code',r.profile.employee_code],['Name',r.profile.full_name],['Department',r.profile.department],['Designation',r.profile.designation],['Branch',r.profile.branch_name||r.profile.branch_id],['Work email',r.profile.email],['Phone',r.profile.phone],['Joining date',r.profile.joining_date]].map(([name,val])=><div key={name}><dt>{name}</dt><dd>{val||'Not configured'}</dd></div>)}</dl></section></>}
   {tab==='Check-in & out'&&<>
    <div className="filter-bar"><select aria-label="Attendance period" value={mode} onChange={e=>{setMode(e.target.value);setValue(today.slice(0,e.target.value==='day'?10:e.target.value==='month'?7:4));}}><option value="day">Daily</option><option value="month">Monthly</option><option value="year">Annual</option></select><input aria-label="Attendance date" type={mode==='day'?'date':mode==='month'?'month':'number'} value={value} onChange={e=>setValue(e.target.value)}/><button className="btn btn-outline" onClick={result.reload}>Refresh</button></div>
    <div className="stat-grid"><Metric title="Complete days" value={r.attendance.totals.complete}/><Metric title="Needs review" value={r.attendance.totals.review}/><Metric title="Net working hours" value={r.attendance.totals.net_days?minutes(r.attendance.totals.net_minutes):'—'}/></div>
    <section className="card"><h2>Fingerprint attendance — Nepal time</h2><Table headers={['Date','Check-in','Check-out','Status','Net time','Late','Repeats']} rows={r.attendance.rows.map(x=>[x.date,time(x.in_at),time(x.out_at),<Badge value={x.status}/>,minutes(x.net_minutes),minutes(x.late_minutes),x.repeats])} empty={!r.attendance.configured?'Fingerprint not configured for your branch':!r.attendance.mapped?'Your fingerprint PIN is not linked':'No fingerprint records for this period'}/><p className="muted">Missing or ambiguous scans require review; absence and salary deductions are not inferred.</p></section>
   </>}
   {(tab==='Salary'||tab==='Payment history')&&<><div className="filter-bar"><label>Salary year (AD)<select aria-label="Salary year" value={year} onChange={e=>setYear(e.target.value)}>{Array.from({length:100},(_,i)=>String(2099-i)).map(y=><option key={y} value={y}>{y}</option>)}</select></label><button className="btn btn-outline" onClick={result.reload}>Refresh</button></div><SalaryLedger salary={r.salary} today={r.today} path={path} canManage={r.canManage} refresh={result.reload} paymentsOnly={tab==='Payment history'}/></>}
  </>}
 </>;
}
function SalaryLedger({salary:s,today,path,canManage,refresh,paymentsOnly}:{salary:Salary,today:string,path:string,canManage:boolean,refresh:()=>void,paymentsOnly:boolean}){
 const action=useAction(refresh),[request,setRequest]=useState(()=>crypto.randomUUID());
 const total=(key:'due'|'paid'|'balance')=>s.periods.reduce((acc,p)=>acc+Number(p[key]),0);
 function save(e:FormEvent<HTMLFormElement>,actionName:string){
  e.preventDefault();const body=formValues(e);
  if(!window.confirm(actionName==='salary_payment'?'Confirm this salary was actually paid? This records a payment; no money is transferred.':'Confirm this salary record? Existing confirmed periods will not be overwritten.'))return;
  void action.run(()=>post(path,{action:actionName,...body,...(actionName==='salary_payment'?{request}:{})}),'Salary record saved').then(ok=>{if(ok&&actionName==='salary_payment')setRequest(crypto.randomUUID());});
 }
 return <>
  {!paymentsOnly&&<><div className="stat-grid"><Metric title="Confirmed monthly salary" value={s.current?npr(s.current.amount):'Not configured'} note={s.current?'Effective '+s.current.effective_month:undefined}/><Metric title="Confirmed due in year" value={npr(total('due'))}/><Metric title="Recorded paid" value={npr(total('paid'))}/><Metric title="Remaining confirmed" value={npr(total('balance'))}/></div>
  {s.legacy&&<Banner>Existing basic salary field: {npr(s.legacy)}. It has not been confirmed in the new salary ledger.</Banner>}
  <section className="card"><h2>Monthly salary statements</h2><Table headers={['Salary month','Confirmed due','Paid','Remaining','Status']} rows={s.periods.map(p=>[p.salary_month,npr(p.due),npr(p.paid),npr(p.balance),<Badge value={p.status}/>])} empty="No confirmed salary periods. This does not mean salary is zero."/></section></>}
  {canManage&&!paymentsOnly&&<>
   <section className="card"><h2>Set monthly salary</h2><form className="form-grid" onSubmit={e=>save(e,'salary_term')}><label>Effective month<input name="month" type="month" required defaultValue={today.slice(0,7)}/></label><label>Monthly salary (NPR)<input name="amount" type="number" min="0" max="9999999999.99" step=".01" required/></label><button className="btn btn-primary align-end" disabled={action.busy}>Confirm salary agreement</button></form><Table headers={['Effective month','Monthly salary']} rows={s.terms.map(p=>[p.effective_month,npr(p.amount)])}/></section>
   <section className="card"><h2>Confirm actual monthly salary due</h2><form className="form-grid" onSubmit={e=>save(e,'salary_due')}><label>Salary month<input name="month" type="month" max={today.slice(0,7)} defaultValue={today.slice(0,7)} required/></label><label>Confirmed amount due (NPR)<input name="amount" type="number" min="0" max="9999999999.99" step=".01" required defaultValue={s.current?.amount}/></label><button className="btn btn-primary align-end" disabled={action.busy}>Confirm amount due</button></form></section>
   <section className="card"><h2>Record salary paid</h2><form className="form-grid" onSubmit={e=>save(e,'salary_payment')}><label>Confirmed outstanding month<select name="period" required defaultValue=""><option value="">Select salary month</option>{s.periods.filter(p=>Number(p.balance)>0).map(p=><option key={p.id} value={p.id}>{p.salary_month} · {npr(p.balance)}</option>)}</select></label><label>Actual payment (NPR)<input name="amount" type="number" step=".01" min=".01" required/></label><label>Paid date<input name="date" type="date" required max={today} defaultValue={today}/></label><label>Method<select name="method"><option value="cash">Cash</option><option value="bank">Bank</option><option value="online">Online</option><option value="cheque">Cheque</option></select></label><label>Payment reference<input name="reference" maxLength={100} required/></label><button className="btn btn-primary align-end" disabled={action.busy}>Record paid salary</button></form><Feedback {...action}/></section>
  </>}
  <section className="card"><h2>Paid salary history</h2><Table headers={['Salary month','Paid date','Method','Reference','Amount']} rows={s.payments.map(p=>[p.salary_month,p.paid_on,p.method,p.reference,npr(p.amount)])} empty="No recorded salary payments for these salary periods."/></section>
  <Banner>Amounts and payments are manually confirmed by authorized staff. Nothing is automatically deducted from attendance or transferred by the ERP. For corrections contact the owner/admin.</Banner>
 </>;
}
type ProvisionRow={id:string,full_name:string,employee_code:string,alias:string|null,state:string};
type Issued={employee:string,alias:string,activationCode:string,expiresAt:string};
export function StaffProvision(){
 const {isOwner}=useAuth();
 const result=useResource<{rows:ProvisionRow[]}>('/api/v2/staff-provision');
 const [issued,setIssued]=useState<Issued[]>([]);
 const action=useAction(result.reload);
 if(!isOwner)return null;
 return <section className="card"><h2>Prepare employee logins</h2><p className="muted">Create locked staff-only accounts with lowercase name-based @gmail.com ERP login aliases. These are not verified Gmail inboxes; never send email or recovery messages to them. Existing accounts and passwords stay unchanged. Verify each identity before issuing a private one-time temporary password.</p><State {...result} onRetry={result.reload}/><Feedback {...action}/>
 {issued.length>0&&<div className="notice good"><h3>Private temporary login details</h3><p>Temporary passwords expire after 48 hours. Use “First-time staff setup” to choose a permanent password; these cannot unlock the ERP by themselves. Share each only with its employee.</p>{issued.map(i=><div key={i.alias}><strong>{i.employee} — {i.alias}</strong><input readOnly aria-label={'Activation code for '+i.employee} value={i.activationCode} onFocus={e=>e.target.select()}/></div>)}<div className="button-row"><button className="btn btn-outline" onClick={()=>{void navigator.clipboard.writeText(issued.map(i=>i.employee+'\t'+i.alias+'\t'+i.activationCode).join('\n')).catch(()=>{});}}>Copy login ID and temporary password list</button><button className="btn btn-outline" onClick={()=>setIssued([])}>Hide codes</button></div></div>}
 {result.data&&result.data.rows.some(r=>r.state==='ready')&&<button className="btn btn-primary" disabled={action.busy} onClick={()=>{const ids=result.data!.rows.filter(r=>r.state==='ready').map(r=>r.id);if(ids.length<=50&&window.confirm('Create '+ids.length+' locked staff accounts after reviewing this list? Existing and unresolved accounts are skipped.')){setIssued([]);void action.run(async()=>{const x=await post<{issued:Issued[]}>('/api/v2/staff-provision',{employees:ids});setIssued(x.issued);},'Locked accounts created');}}}>Create all ready logins</button>}
 {result.data&&<Table headers={['Employee','Proposed ERP login','Status','Action']} rows={result.data.rows.map(r=>[<>{r.full_name}<small className="block muted">{r.employee_code}</small></>,r.alias||'Review required',<Badge value={r.state}/>,['ready','pending_activation'].includes(r.state)?<button className="btn btn-outline" disabled={action.busy} onClick={()=>{if(window.confirm('Issue a private activation code for '+r.full_name+'? Existing active accounts will not be changed.')){setIssued([]);void action.run(async()=>setIssued([await post<Issued>('/api/v2/staff-provision',{employee:r.id})]),'Activation code issued');}}}>{r.state==='ready'?'Create locked login':'Reissue code'}</button>:'—'])}/>}
 </section>;
}
