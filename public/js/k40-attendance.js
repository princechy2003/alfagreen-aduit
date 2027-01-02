import {desk} from './workspace.js';
import {escapeHtml as esc} from './utils.js';
desk('Fingerprint attendance','Device synchronization, employee mapping and reporting.','PEOPLE');
const $=s=>document.querySelector(s);const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kathmandu',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const date=today();let current=null,requestId=0;
async function api(body){
 const token=localStorage.getItem('ag_access_token')||sessionStorage.getItem('ag_v2_session');if(!token){location.replace('/');throw Error('Sign in first')}
 const response=await fetch('/api/workforce',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(response.status===401){location.replace('/');throw Error('Sign in again')}
 const data=await response.json();if(!response.ok)throw Error(data.error||'Attendance unavailable');return data;
}
const labels={complete:'Complete',inactive_employee:'Inactive employee — review',unknown_flag:'Unknown direction',multiple_punches:'Multiple distinct punches — review',missing_in:'Missing check-in',missing_out:'Missing check-out',invalid_sequence:'Invalid sequence',shorter_than_break:'Shorter than configured break'};
const hm=v=>v==null?'—':Math.floor(v/60)+'h '+v%60+'m';
const table=(heads,rows)=>'<table><thead><tr>'+heads.map(v=>'<th>'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(String(v??'—'))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const detailCols=['Date','Employee','Staff code','PIN','Check-in','Check-out','Raw punches','Repeats','Gross hours','Net hours','Late (min)','Status'];
const detailRow=r=>[r.date,r.name,r.code,r.pin,r.in_at?.slice(11)||'—',r.out_at?.slice(11)||'—',r.punches,r.repeats,hm(r.gross_minutes),hm(r.net_minutes),r.late_minutes??'—',labels[r.status]||r.status];
const setPeriod=()=>{const mode=$('#mode').value;const input=$('#period');input.type=mode==='year'?'number':mode==='day'?'date':'month';input.min=mode==='year'?'2000':'';input.max=mode==='year'?'2099':'';input.value=date.slice(0,mode==='year'?4:mode==='day'?10:7)};
$('#weekdays').innerHTML=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d,i)=>'<label><input type="checkbox" name="weekday" value="'+i+'">'+d+'</label>').join('');
function selectOptions(el,items){const old=el.value;el.replaceChildren(new Option('Choose…',''));for(const [value,label] of items)el.add(new Option(label,value));if([...el.options].some(o=>o.value===old))el.value=old}
function render(d){
 current=d;$('#export').disabled=!d.rows.length;
 const h=d.heartbeat;$('#heartbeat').textContent=h?(h.state==='online'?'Connector online':h.state==='stale'?'Connector stale — check office laptop':'No heartbeat')+(h.seen?' · Last contact '+new Date(h.seen).toLocaleString('en-GB',{timeZone:'Asia/Kathmandu'}):''):'Personal attendance';
 $('#metrics').innerHTML=[[d.totals.raw,'Mapped raw punches'],[d.totals.complete,'Complete employee-days'],[d.totals.review,'Days to review'],[hm(d.totals.gross_minutes),'Verified gross duration']].map(([v,l])=>'<article><b>'+esc(String(v))+'</b>'+esc(l)+'</article>').join('');
 $('#totals').innerHTML=table(['Employee','Code','Complete days','Review days','Gross','Net (configured days)','Late (evaluated days)'],d.byEmployee.map(r=>[r.name,r.code,r.complete,r.review,hm(r.gross_minutes),r.net_days?hm(r.net_minutes)+' ('+r.net_days+')':'—',r.late_days?r.late_minutes+' min ('+r.late_days+')':'—']));
 $('#detail').innerHTML=d.rows.length?table(detailCols,d.rows.map(detailRow)):'No mapped punches in this period.';
 $('#monthly').hidden=$('#mode').value!=='year';
 $('#monthTotals').innerHTML=table(['Month','Complete days','Review days','Gross','Net (configured days)'],d.byMonth.map(r=>[r.month,r.complete,r.review,hm(r.gross_minutes),r.net_days?hm(r.net_minutes)+' ('+r.net_days+')':'—']));
 $('#raw').hidden=!d.manager;$('#rawTable').innerHTML=table(['Nepal timestamp','PIN','Device flag','Mapping'],(d.rawPreview||[]).map(r=>[r.local_at.replace('T',' '),r.pin,r.flag===0?'0 · in':r.flag===1?'1 · out':String(r.flag),r.mapped?'Mapped':'Unmapped']));
 $('#mapping').hidden=$('#settings').hidden=!d.controls;
 if(d.controls){
 const f=$('#mapForm');selectOptions(f.elements.pin,d.pinOptions.map(p=>[p.pin,p.pin+(p.suggested?' · roster match':'')]));
 selectOptions(f.elements.employee,d.employees.filter(e=>!d.mappings.some(m=>m.employee===e.id)).map(e=>[e.id,e.full_name+' · '+e.employee_code+' · '+e.status]));
 f.elements.first.value||=d.today;
 f.elements.pin.onchange=()=>{const p=d.pinOptions.find(p=>p.pin===f.elements.pin.value);if(p?.suggested)f.elements.employee.value=p.suggested};
 $('#links').innerHTML=table(['PIN','Employee','Effective date'],d.mappings.map(m=>[m.pin,d.employees.find(e=>e.id===m.employee)?.full_name||'Unavailable',m.first_day]));
 $('#unmapped').innerHTML=d.unmapped.length?table(['Unmapped PIN','Punches'],d.unmapped.map(r=>[r.pin,r.count])):'No unmapped events in this period.';
 $('#rulesForm').elements.first.value||=date;
 $('#rules').innerHTML=table(['Effective','Start','End','Grace','Break','Repeat window','Workdays (Sun=0)'],d.rules.map(r=>[r.first_day,r.start_at,r.end_at,r.grace,r.break_minutes,r.repeat_seconds,r.weekdays]));
 }
}
async function refresh(){const id=++requestId;try{const d=await api({action:'att_report',mode:$('#mode').value,value:$('#period').value});if(id===requestId){render(d);$('#message').textContent=''}}catch(e){if(id===requestId){current=null;$('#export').disabled=true;$('#message').textContent=e.message}}}
async function save(e,action){e.preventDefault();const f=e.target,b=Object.fromEntries(new FormData(f));if(action==='att_rules')b.days=new FormData(f).getAll('weekday').join('');if(action==='att_map'&&!confirm('Link this fingerprint PIN to the selected employee from the effective date?'))return;const btn=f.querySelector('button');btn.disabled=true;try{await api({action,...b});f.reset();await refresh()}catch(e){$('#message').textContent=e.message}finally{btn.disabled=false}}
$('#mapForm').onsubmit=e=>save(e,'att_map');$('#rulesForm').onsubmit=e=>save(e,'att_rules');
$('#mode').onchange=()=>{setPeriod();refresh()};$('#period').onchange=refresh;$('#refresh').onclick=refresh;
$('#export').onclick=()=>{if(!current)return;const quote=v=>{let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};const csv=[detailCols,...current.rows.map(detailRow)].map(row=>row.map(quote).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='alfa-attendance-'+current.from+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
setPeriod();refresh();setInterval(()=>{if(!document.hidden&& !document.querySelector('form :focus'))refresh()},60000);
