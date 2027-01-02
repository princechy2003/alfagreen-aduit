import {useState,type FormEvent} from 'react';
import {Link,useNavigate,useParams,useSearchParams} from 'react-router-dom';
import {useAuth} from '../auth/AuthContext.jsx';
import {PrivateStaffPanel,StaffProvision} from './StaffPrivate';
import {api} from '../api.js';
import {Badge,Banner,Feedback,Metric,Page,State,Table,formValues,useAction,useResource,post} from './ui';
type Employee={id:string,employee_code:string,full_name:string,phone:string|null,email:string|null,department:string|null,designation:string|null,joining_date:string|null,branch_id:string,branch_name:string,status:string,login_linked?:number};
type Branch={id:string,name:string};
type Directory={rows:Employee[],total:number,page:number,branches:Branch[],canEdit:boolean};
type Detail={employee:Employee,mappingAvailable?:boolean,mappings:{pin:string,first_day:string}[],account:{role:string,status:string}|null,canEdit:boolean};
const initials=(name:string)=>name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const param=(v:Record<string,string|number>)=>new URLSearchParams(Object.entries(v).map(([k,val])=>[k,String(val)])).toString();
function Editor({employee,branches,onSaved,onCancel}:{employee?:Employee,branches:Branch[],onSaved:(id:string)=>void,onCancel:()=>void}){
 const action=useAction();
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const values=formValues(e);
  if(employee&&values.status!==employee.status&&!window.confirm('Change the employment status? Existing login access and raw fingerprint history are not changed.'))return;
  let id=employee?.id||'';
  if(await action.run(async()=>{const result=await api(employee?'/api/v2/employees/'+encodeURIComponent(employee.id):'/api/v2/employees',{method:employee?'PATCH':'POST',body:values});id=result.id;},'Employee saved'))onSaved(id);
 }
 return <section className="card"><h2>{employee?'Edit staff details':'Add employee'}</h2><form onSubmit={save} className="form-grid">
  {!employee&&<><label>Employee code<input name="employee_code" required maxLength={50} placeholder="ITH-0100" pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,49}"/></label><label>Branch<select name="branch_id" required defaultValue=""><option value="">Select branch</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label></>}
  <label>Full name<input name="full_name" required maxLength={255} defaultValue={employee?.full_name}/></label>
  <label>Department<input name="department" maxLength={100} defaultValue={employee?.department||''}/></label>
  <label>Designation<input name="designation" maxLength={100} defaultValue={employee?.designation||''}/></label>
  <label>Work email<input name="email" type="email" maxLength={255} defaultValue={employee?.email||''}/></label>
  <label>Phone<input name="phone" maxLength={100} defaultValue={employee?.phone||''}/></label>
  <label>Joining date<input name="joining_date" type="date" defaultValue={employee?.joining_date||''}/></label>
  <label>Employment status<select name="status" defaultValue={employee?.status||'active'}><option value="active">Active</option><option value="inactive">Inactive</option><option value="resigned">Resigned</option></select></label>
  <div className="form-span"><Feedback {...action}/><div className="button-row"><button className="btn btn-primary" disabled={action.busy}>{action.busy?'Saving…':'Save employee'}</button><button type="button" className="btn btn-outline" onClick={onCancel}>Cancel</button></div></div>
 </form></section>;
}
export function People(){
 const [search,setSearch]=useState(''),[status,setStatus]=useState(''),[branch,setBranch]=useState(''),[page,setPage]=useState(1),[adding,setAdding]=useState(false);
 const [importing,setImporting]=useState(false);
 const [params,setParams]=useSearchParams();const accessTab=params.get('tab')==='access';
 const navigate=useNavigate();
 const result=useResource<Directory>('/api/v2/employees?'+param({search,status,branch,page}));
 const data=result.data;
 return <Page title="Employees" subtitle="Staff directory, employment details, logins and assigned access roles." actions={data?.canEdit&&!accessTab&&<><button className="btn btn-outline" onClick={()=>setImporting(b=>!b)}>Import preview</button><button className="btn btn-primary" onClick={()=>setAdding(b=>!b)}>+ Add employee</button></>}>
  {data?.canEdit&&<div className="tabs" role="tablist"><button role="tab" aria-selected={!accessTab} className={!accessTab?'selected':''} onClick={()=>setParams({})}>Employee directory</button><button role="tab" aria-selected={accessTab} className={accessTab?'selected':''} onClick={()=>setParams({tab:'access'})}>Access control</button></div>}
  {accessTab&&data?.canEdit?<StaffProvision/>:<>
  <div className="filter-bar">
   <input aria-label="Search employees" placeholder="Search name, code, department…" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/>
   <select aria-label="Employee status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="resigned">Resigned</option></select>
   <select aria-label="Branch" value={branch} onChange={e=>{setBranch(e.target.value);setPage(1);}}><option value="">All permitted branches</option>{data?.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
  </div>
  <State {...result} onRetry={result.reload}/>
  {data&&<>
   {adding&&data.canEdit&&<Editor branches={data.branches} onCancel={()=>setAdding(false)} onSaved={id=>navigate('/employees/'+encodeURIComponent(id))}/>}
   {importing&&data.canEdit&&<ImportPreview/>}
   <div className="stat-grid compact"><Metric title="Matching employees" value={data.total}/><Metric title="Active on this page" value={data.rows.filter(r=>r.status==='active').length}/><Metric title="Linked logins on this page" value={data.rows.filter(r=>Number(r.login_linked)>0).length}/></div>
   <section className="card"><Table headers={['Employee','Branch','Department / role','Phone','Employment','ERP login']} rows={data.rows.map(r=>[<Link className="employee-cell" to={'/employees/'+encodeURIComponent(r.id)}><span className="employee-avatar">{initials(r.full_name)}</span><span><strong>{r.full_name}</strong><small>{r.employee_code}</small></span></Link>,r.branch_name||r.branch_id,<>{r.department||'Not configured'}<small className="block muted">{r.designation||'—'}</small></>,r.phone||'—',<Badge value={r.status}/>,Number(r.login_linked)>0?<Badge value="linked"/>:<Badge value="unlinked"/>])}/>
    <div className="pager"><span>Page {page} of {Math.max(1,Math.ceil(data.total/25))}</span><button className="btn btn-outline" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="btn btn-outline" disabled={page*25>=data.total} onClick={()=>setPage(p=>p+1)}>Next</button></div>
   </section>
  </>}
  </>}
 </Page>;
}
function ImportPreview(){
 const [text,setText]=useState(''),[report,setReport]=useState<{rows:{row:number,code?:string,valid:boolean,error?:string}[],total:number,valid:number}|null>(null);
 const action=useAction();
 return <section className="card"><h2>Employee import validation</h2><p className="muted">Paste a JSON array of staff records with employee_code, full_name and branch_id. Optional fields: work email, phone, department, designation, joining_date, status. Preview only — no employee records are written.</p>
  <form onSubmit={e=>{e.preventDefault();setReport(null);void action.run(async()=>setReport(await post('/api/v2/employee-import-preview',{rows:JSON.parse(text)})),'Validation complete');}}>
   <textarea rows={5} aria-label="Employee records JSON" value={text} onChange={e=>{setText(e.target.value);setReport(null);}} required placeholder={'[{"employee_code":"ITH-0100","full_name":"Employee name","branch_id":"branch_itahari"}]'}/>
   <div className="button-row"><button className="btn btn-primary" disabled={action.busy}>Validate rows</button></div>
  </form><Feedback {...action}/>{report&&<><p>{report.valid} of {report.total} rows valid.</p><Table headers={['Row','Code','Validation']} rows={report.rows.map(r=>[r.row,r.code||'—',r.valid?'Valid':r.error])}/></>}
 </section>;
}
export function EmployeeProfile({own=false}:{own?:boolean}){
 const {id}=useParams(),{profile}=useAuth();
 const key=own?profile?.employee_id:id;
 if(!key)return <Page title="My staff profile"><Banner>Your account has no employee link. Ask the owner or admin to review your employee record.</Banner></Page>;
 return <EmployeeDetail key={key} id={key}/>;
}
function EmployeeDetail({id}:{id:string}){
 const result=useResource<Detail>('/api/v2/employees/'+encodeURIComponent(id));
 const [tab,setTab]=useState('Overview'),[editing,setEditing]=useState(false);
 const data=result.data,e=data?.employee;
 return <Page title="Staff profile" actions={<Link className="btn btn-outline" to="/employees">All employees</Link>}>
  <State {...result} onRetry={result.reload}/>
  {data&&e&&<>
   <section className="card profile-heading"><span className="employee-avatar large">{initials(e.full_name)}</span><div><h2>{e.full_name}</h2><p className="muted">{e.employee_code} · {e.branch_name||e.branch_id}</p><Badge value={e.status}/></div>{data.canEdit&&<button className="btn btn-primary" onClick={()=>setEditing(v=>!v)}>Edit details</button>}</section>
   {editing&&<Editor employee={e} branches={[]} onCancel={()=>setEditing(false)} onSaved={()=>{setEditing(false);result.reload();}}/>}
   <div className="tabs" role="tablist">{['Overview','Employment','Attendance',...(data.canEdit?['Salary']:[]),'Work & leave','Access'].map(t=><button key={t} type="button" role="tab" aria-selected={tab===t} className={tab===t?'selected':''} onClick={()=>setTab(t)}>{t}</button>)}</div>
   {tab==='Overview'&&<section className="card"><h2>Contact and identity</h2><dl className="detail-grid"><div><dt>Employee code</dt><dd>{e.employee_code}</dd></div><div><dt>Full name</dt><dd>{e.full_name}</dd></div><div><dt>Work email</dt><dd>{e.email||'Not configured'}</dd></div><div><dt>Phone</dt><dd>{e.phone||'Not configured'}</dd></div><div><dt>Branch</dt><dd>{e.branch_name||e.branch_id}</dd></div></dl></section>}
   {tab==='Employment'&&<section className="card"><h2>Employment details</h2><dl className="detail-grid"><div><dt>Department</dt><dd>{e.department||'Not configured'}</dd></div><div><dt>Designation</dt><dd>{e.designation||'Not configured'}</dd></div><div><dt>Joining date</dt><dd>{e.joining_date||'Not configured'}</dd></div><div><dt>Employment status</dt><dd><Badge value={e.status}/></dd></div><div><dt>Branch</dt><dd>{e.branch_name||e.branch_id}</dd></div></dl><Banner>Private identity documents and effective-dated branch reassignment remain deferred. Salary is managed separately. Existing records are unchanged.</Banner></section>}
   {tab==='Attendance'&&<section className="card"><h2>Fingerprint mapping</h2><Table headers={['Device PIN','Effective from']} rows={data.mappings.map(m=>[m.pin,m.first_day])} empty={data.mappingAvailable===false?"Device mapping service not initialized":"No fingerprint mapping"}/><div className="button-row"><Link className="btn btn-primary" to={'/attendance?employee='+encodeURIComponent(e.id)}>View attendance report</Link></div></section>}
   {tab==='Salary'&&data.canEdit&&<PrivateStaffPanel key={e.id} employee={e.id}/>}
   {tab==='Work & leave'&&<section className="card"><h2>Work and leave</h2><p>{data.account?'Tasks and leave use the existing linked ERP login.':'Create an employee login before assigning work through the authenticated staff workflow.'}</p><Link className="btn btn-outline" to="/work">Open work and leave</Link></section>}
   {tab==='Access'&&<><section className="card"><h2>Employee account</h2><dl className="detail-grid"><div><dt>Login</dt><dd>{data.account?'Linked':'Not linked'}</dd></div><div><dt>Role</dt><dd>{data.account?.role||'—'}</dd></div><div><dt>ERP profile status</dt><dd>{data.account?<Badge value={data.account.status}/>:'—'}</dd></div></dl></section>{data.canEdit&&<StaffProvision employee={id} onChanged={result.reload}/>}</>}
  </>}
 </Page>;
}
