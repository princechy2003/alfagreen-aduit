import {desk} from './workspace.js';
import {escapeHtml as esc} from './utils.js';
desk('Employee access','Link staff records to existing authorized ERP logins.','PEOPLE');
const $=s=>document.querySelector(s),form=$('#linkForm');
let state;
async function api(body){
 const token=localStorage.getItem('ag_access_token');if(!token){location.replace('/legacy.html?desk=staff');throw Error('Sign in first')}
 const r=await fetch('/api/employee-access',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});if(r.status===401){location.replace('/legacy.html?desk=staff');throw Error('Sign in again')}
 const data=await r.json();if(!r.ok)throw Error(data.error||'Employee access unavailable');return data;
}
const table=(heads,rows)=>'<table><thead><tr>'+heads.map(v=>'<th>'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(String(v??'—'))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
function options(el,items){el.replaceChildren(new Option('Choose…',''));for(const [id,name] of items)el.add(new Option(name,id))}
function accounts(){const e=state?.employees.find(x=>x.id===form.elements.employee.value);options(form.elements.account,(state?.accounts||[]).filter(a=>e&&a.status==='active'&&!a.employee_id&&a.branch_id===e.branch_id).map(a=>[a.id,a.full_name+' · '+a.email+' · '+a.role]));}
async function refresh(){
 state=await api({action:'list'});for(const id of ['#linkBox','#roster','#logins'])$(id).hidden=false;
 options(form.elements.employee,state.employees.filter(e=>e.status==='active'&&e.branch_id&&!e.linked).map(e=>[e.id,e.full_name+' · '+e.employee_code+' · '+e.branch_id]));accounts();
 $('#employees').innerHTML=table(['Employee','Code','Branch','Status','ERP login'],state.employees.map(e=>[e.full_name,e.employee_code,e.branch_id,e.status,e.linked?'Linked':'Not linked']));
 $('#accounts').innerHTML=table(['Login','Role','Branch','Status','Employee'],state.accounts.map(a=>[a.full_name+' · '+a.email,a.role,a.branch_id,a.status,a.employee_id?(state.employees.find(e=>e.id===a.employee_id)?.full_name||'Linked record'):'Not linked']));
}
form.elements.employee.onchange=accounts;
form.onsubmit=async e=>{e.preventDefault();if(!confirm('Link this active employee to the selected existing account? The account gains access to its own employee attendance. No role or password changes.'))return;const btn=form.querySelector('button');btn.disabled=true;try{await api({action:'link',...Object.fromEntries(new FormData(form))});$('#status').textContent='Employee linked successfully.';await refresh()}catch(err){$('#status').textContent=err.message}finally{btn.disabled=false}};
refresh().catch(e=>$('#status').textContent=e.message);
