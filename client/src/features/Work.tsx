import {useAuth} from '../auth/AuthContext.jsx';
import {StaffProvision} from './StaffPrivate';
import {useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Badge,Banner,Feedback,Page,State,Table,formValues,nepalDate,post,useAction,useResource} from './ui';
type Person={id:string,name:string,branch:string,role:string};
type Work={id:string,person:string,description:string,due:string,state:string,kind:string,evidence?:string,feedback?:string};
type Leave={id:string,person:string,first_day:string,last_day:string,reason:string,state:string,feedback?:string};
type Plan={person:string,department:string,boss_name?:string,start_at:string,end_at:string,weekdays:string};
type WorkData={people:Person[],work:Work[],leaves:Leave[],plans:Plan[],manager:boolean,me:string,today:string};
export function WorkPage(){
 const [month,setMonth]=useState(nepalDate().slice(0,7)),[view,setView]=useState('tasks');
 const res=useResource<WorkData>('/api/workforce',{action:'list',month}),r=res.data,action=useAction(res.reload);
 const send=(body:unknown)=>action.run(()=>post('/api/workforce',body));
 const person=(id:string)=>r?.people.find(p=>p.id===id)?.name||'Staff member';
 function review(type:string,id:string){const text=window.prompt('Enter evidence, reason or feedback');if(text?.trim())void send({action:type,id,text});}
 return <Page title="Work & leave" subtitle="Assigned work, daily staff reports, approved leave and schedules.">
  <div className="filter-bar"><input type="month" aria-label="Month" value={month} onChange={e=>setMonth(e.target.value)}/><button className="btn btn-outline" onClick={res.reload}>Refresh</button></div>
  <div className="tabs" role="tablist">{[['tasks','Tasks & reports'],['leave','Leave'],['schedule','Schedules']].map(([key,title])=><button key={key} role="tab" aria-selected={view===key} className={view===key?'selected':''} onClick={()=>setView(key)}>{title}</button>)}</div>
  <State {...res} onRetry={res.reload}/><Feedback {...action}/>
  {r&&<><Banner>Work and leave are associated with an existing linked ERP login. Employee fingerprint attendance remains a separate, immutable feed.</Banner>
   {view==='tasks'&&<>
    {r.manager&&<section className="card"><h2>Assign work</h2><form className="form-grid" onSubmit={e=>{e.preventDefault();const data=formValues(e);void send({action:'assign',...data});}}><label>Team member<select required name="person" defaultValue=""><option value="">Select staff</option>{r.people.filter(p=>p.id!==r.me).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Deadline<input type="date" name="due" min={r.today} required/></label><label className="form-span">Task description<textarea name="text" maxLength={2000} required/></label><button className="btn btn-primary" disabled={action.busy}>Assign task</button></form></section>}
    {r.people.some(p=>p.id===r.me)&&<section className="card"><h2>Submit daily report</h2><form onSubmit={e=>{e.preventDefault();void send({action:'report',...formValues(e)});}}><label>Work completed<textarea name="text" required maxLength={2000}/></label><button className="btn btn-primary" disabled={action.busy}>Submit report</button></form></section>}
    <section className="card"><h2>Tasks and submitted work</h2><Table headers={['Employee','Work','Due','Status','Evidence / feedback','Action']} rows={r.work.map(w=>[person(w.person),w.description,w.due,<Badge value={w.state}/>,[w.evidence,w.feedback].filter(Boolean).join(' · ')||'—',<div className="button-row">{w.person===r.me&&['open','returned'].includes(w.state)&&<button className="btn btn-outline" disabled={action.busy} onClick={()=>review('submit',w.id)}>Submit</button>}{r.manager&&w.person!==r.me&&w.state==='submitted'&&<><button className="btn btn-outline" disabled={action.busy} onClick={()=>review('approve',w.id)}>Approve</button><button className="btn btn-outline" disabled={action.busy} onClick={()=>review('return',w.id)}>Return</button></>}</div>])}/></section>
   </>}
   {view==='leave'&&<>
    {r.people.some(p=>p.id===r.me)&&<section className="card"><h2>Request leave</h2><form className="form-grid" onSubmit={e=>{e.preventDefault();void send({action:'leave',...formValues(e)});}}><label>From<input name="first" type="date" min={r.today} required/></label><label>To<input name="last" type="date" min={r.today} required/></label><label className="form-span">Reason<textarea name="text" required maxLength={2000}/></label><button className="btn btn-primary" disabled={action.busy}>Request leave</button></form></section>}
    <section className="card"><h2>Leave requests</h2><Table headers={['Employee','From','To','Reason','Status','Feedback','Action']} rows={r.leaves.map(l=>[person(l.person),l.first_day,l.last_day,l.reason,<Badge value={l.state}/>,l.feedback||'—',r.manager&&l.person!==r.me&&l.state==='pending'?<div className="button-row"><button className="btn btn-outline" disabled={action.busy} onClick={()=>review('grant',l.id)}>Approve</button><button className="btn btn-outline" disabled={action.busy} onClick={()=>review('decline',l.id)}>Decline</button></div>:'—'])}/></section>
   </>}
   {view==='schedule'&&<>
    {r.manager&&<section className="card"><h2>Configure staff work schedule</h2><form className="form-grid" onSubmit={e=>{e.preventDefault();if(window.confirm('Save staff work schedule? Fingerprint calculation rules remain separate.'))void send({action:'plan',...formValues(e)});}}><label>Employee<select required name="person" defaultValue=""><option value="">Select employee login</option>{r.people.filter(p=>p.id!==r.me).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Supervisor<select name="supervisor" defaultValue=""><option value="">None selected</option>{r.people.filter(p=>p.role==='branch_mgr').map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Department<input name="department" maxLength={100} required/></label><label>Start<input type="time" name="start" defaultValue="08:00" required/></label><label>End<input type="time" name="end" defaultValue="17:30" required/></label><label>Workdays (0 Sunday)<input name="days" defaultValue="012345" pattern="[0-6]{1,7}" required/></label><button className="btn btn-primary" disabled={action.busy}>Save schedule</button></form></section>}
    <section className="card"><h2>Schedules</h2><Table headers={['Employee','Department','Supervisor','Start','End','Workdays']} rows={r.plans.map(p=>[person(p.person),p.department,p.boss_name||'—',p.start_at,p.end_at,p.weekdays])}/></section>
   </>}
  </>}
 </Page>;
}
type Access={employees:{id:string,employee_code:string,full_name:string,branch_id:string,status:string,linked:boolean}[],accounts:{id:string,full_name:string,email:string,employee_id:string|null,branch_id:string,status:string,role:string}[]};
export function TeamAccess(){
 const {isOwner,roleName}=useAuth();
 const [params]=useSearchParams();const [employee,setEmployee]=useState(params.get('employee')||''),[account,setAccount]=useState('');
 const result=useResource<Access>('/api/employee-access',{action:'list'}),r=result.data,action=useAction(result.reload);
 const target=r?.employees.find(e=>e.id===employee&&e.status==='active'&&!e.linked);
 return <Page title="Team access" subtitle="Manage employee login invitations, activation status and existing account links.">
  {(isOwner||roleName==='Admin')&&<StaffProvision onChanged={result.reload}/>}<State {...result} onRetry={result.reload}/><Feedback {...action}/>
  {r&&<><section className="card"><h2>Link existing account</h2><form className="form-grid" onSubmit={e=>{e.preventDefault();if(window.confirm('Link this employee to the existing login? This enables access to their own employee attendance.'))void action.run(()=>post('/api/employee-access',{action:'link',employee,account})).then(ok=>{if(ok){setEmployee('');setAccount('');}});}}><label>Active employee<select value={employee} onChange={e=>{setEmployee(e.target.value);setAccount('');}} required><option value="">Select employee</option>{r.employees.filter(e=>e.status==='active'&&!e.linked).map(e=><option key={e.id} value={e.id}>{e.full_name} · {e.employee_code}</option>)}</select></label><label>Unlinked login<select value={account} onChange={e=>setAccount(e.target.value)} required><option value="">Select same-branch login</option>{r.accounts.filter(a=>target&&a.branch_id===target.branch_id&&a.status==='active'&&!a.employee_id).map(a=><option key={a.id} value={a.id}>{a.full_name} · {a.role}</option>)}</select></label><button className="btn btn-primary align-end" disabled={action.busy||!target||!account}>Link account</button></form><Banner>Existing links preserve passwords and roles. Owners and Admins may prepare staff-only accounts and issue temporary passwords above.</Banner><a className="btn btn-outline" href="/">Existing ERP — Team Access</a></section>
  <section className="card"><h2>Employee access status</h2><Table headers={['Employee','Code','Branch','Status','Account']} rows={r.employees.map(e=>[e.full_name,e.employee_code,e.branch_id,<Badge value={e.status}/>,<Badge value={e.linked?'linked':'unlinked'}/>])}/></section>
  <section className="card"><h2>Existing logins</h2><Table headers={['Login','Role','Branch','Status','Linked employee']} rows={r.accounts.map(a=>[<>{a.full_name}<small className="block muted">{a.email}</small></>,a.role,a.branch_id,<Badge value={a.status}/>,r.employees.find(e=>e.id===a.employee_id)?.full_name||'—'])}/></section></>}
 </Page>;
}
