import {desk,tabs,filterTable} from './workspace.js';
desk('Finance desk','Showroom transactions in NPR · Nepal business dates','ACCOUNTS');
if(!localStorage.getItem('ag_access_token'))location.replace('/legacy.html?desk=finance');
import {finance,printReceipt} from './finance.js';
import {escapeHtml as esc} from './utils.js';
const $=s=>document.querySelector(s);
let meta,report,selected;
const cash=v=>Number(v).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const total=(rows,key)=>rows.reduce((s,r)=>s+Math.round(Number(r[key])*100),0)/100;
const name=id=>esc(meta.branches.find(b=>b.id===id)?.name||id||'Unassigned');
const btn=(task,id,label)=>'<button data-act="'+task+'" data-id="'+esc(id)+'">'+label+'</button>';
const cell=(s)=>'<td>'+s+'</td>';
function table(title,headers,rows){
  return '<section data-report="'+title+'"><h2>'+title+'</h2>'+(rows.length?btn('csv','', 'Export CSV')+'<div class="scroll"><table><thead><tr>'+headers.split('|').map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell).join('')+'</tr>').join('')+'</tbody></table></div>':'<div class="empty">No records for this selection.</div>')+'</section>';
}
function download(url,file){
  const a=document.createElement('a');a.href=url;a.download=file;a.click();
}
function csv(section){
  const rows=Array.from(section.querySelectorAll('tr:not([hidden])'),tr=>Array.from(tr.cells,c=>{
    const node=c.cloneNode(true);node.querySelectorAll('button').forEach(b=>b.remove());
    const t=node.textContent.replace(/"/g,'""');return '"'+(/^[\s]*[=+@-]/.test(t)?"'":'')+t+'"';
  }).join(','));
  const url=URL.createObjectURL(new Blob(['\ufeff'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  download(url,section.querySelector('h2').textContent+'.csv');setTimeout(()=>URL.revokeObjectURL(url),5000);
}
function render(){
 const {sales,dues,receipts,expenses,requests,days,stock,today,manager,owner,me}=report;
 const stats=[['Vehicle sales',total(sales,'sale_price')],['Net collections',total(receipts,'amount')],['Approved expenses',total(expenses,'amount')],['Current dues',total(dues,'remaining_amount')]];
 const pending=requests.filter(r=>r.state==='pending').length;
 const unchecked=receipts.filter(r=>r.number&&!r.checked_by).length;
 const mismatches=days.filter(d=>d.counted!=null&&Number(d.expected)!==Number(d.counted)).length;
 const controls=selected?'<section id="registerTools"><h2>Cash register · '+name(selected)+'</h2><p>Open before recording payments. Enter actual cash paid out separately from expense approvals. Close using the row for that date.</p>'+(days.some(d=>d.workday===today)?'<b>Today’s register is listed below.</b>':btn('open',today,'Open today’s register'))+'</section>':'';
 const identifiers=new Set([...sales,...dues,...receipts,...expenses].map(r=>r.branch_id));
 const group=(rows,k)=>[...new Set(rows.map(r=>r[k]))].map(value=>[esc(value||'Unknown'),cash(total(rows.filter(r=>r[k]===value),'amount'))]);
 $('main').innerHTML='<div id="stats">'+stats.map(([s,v])=>'<article>'+s+'<b>'+cash(v)+'</b></article>').join('')+'</div>'+
 '<div class="attention">'+[[pending,'Pending decisions','Reviews'],[unchecked,'Unverified receipts','Receipts'],[mismatches,'Cash discrepancies','Cash register']].map(([n,label,view])=>'<button data-view-link="'+view+'" class="'+(n?'attention-needed':'')+'"><b>'+n+'</b> '+label+' →</button>').join('')+'</div>'+controls+
 table('Branch comparison','Branch|Sold|Collected|Expenses|Due now',[...identifiers].map(id=>[name(id),...[sales,receipts,expenses,dues].map((rows,i)=>cash(total(rows.filter(r=>r.branch_id===id),['sale_price','amount','amount','remaining_amount'][i])))]))+
 table('Registers','Branch|Day|Opening|Deposits|Cash paid out|Expected|Counted|Difference|Evidence|Review',days.map(d=>[name(d.branch_id),d.workday,cash(d.opening),...[d.deposited,d.withdrawn,d.expected,d.counted].map(v=>v==null?'—':cash(v)),d.counted==null?'Open':cash(d.counted-d.expected),esc(d.evidence),d.verified_by?esc(d.review):!selected?'Select branch':d.counted==null?btn('close',d.workday,'Close'):manager&&me!==d.closed_by?btn('sign',d.workday,'Review'):'Awaiting review']))+
 table('Requests including older pending items','Branch|Day|Type|Requester|NPR|Reason|Item|State|Decision',requests.map(r=>[name(r.branch_id),r.submitted,r.kind,esc(r.requester_name),cash(r.amount),esc(r.reason)+(r.document_path?btn('attachment',r.id,'Receipt'):''),esc(r.item),r.state,r.state==='pending'&&r.requester!==me&&(r.kind==='reverse'?owner:manager)?btn('approve',r.id,'Approve')+btn('reject',r.id,'Reject'):esc(r.decision)]))+
 table('Collections by employee','Employee|NPR',group(receipts,'created_by_name'))+
 table('Collections by method','Method|NPR',group(receipts,'payment_type'))+
 table('Receipt register','Date|Branch|Receipt|Invoice|Customer|Amount|Method|Collector|Reference|Evidence|Actions',receipts.map(r=>[r.payment_date,name(r.branch_id),r.number?'AG-'+r.number:'Legacy',esc(r.invoice_number),esc(r.full_name),cash(r.amount),esc(r.payment_type),esc(r.created_by_name),esc(r.bank_ref),esc(r.proof), (r.number?btn('receipt',r.id,'Print'):'')+(r.number&&!r.checked_by&&r.created_by!==me?btn('verify',r.id,'Verify'):'')+(r.amount>0?btn('correct',r.id,'Request reversal'):'')]))+
 table('Outstanding now','Branch|Invoice|NPR',dues.map(r=>[name(r.branch_id),esc(r.invoice_number),cash(r.remaining_amount)]))+
 table('Approved expenses','Branch|Date|Description|NPR',expenses.map(r=>[name(r.branch_id),r.expense_date,esc(r.description),cash(r.amount)]))+
 table('Vehicle sales','Branch|Day|Invoice|Model|NPR',sales.map(r=>[name(r.branch_id),r.sale_date,esc(r.invoice_number),esc(r.model),cash(r.sale_price)]))+
 table('Current stock age','Branch|Chassis|Model|Status|Days since registration',stock.map(r=>[name(r.branch_id),esc(r.chassis_number),esc(r.model),esc(r.status),Math.max(0,Math.floor((Date.now()-Date.parse(r.created_at))/86400000))]));
 const groups=[
   ['Overview','Branch comparison|Collections by employee|Collections by method'],
   ['Receipts','Receipt register'],
   ['Cash register','Registers'],
   ['Reviews','Requests including older pending items'],
   ['Balances','Outstanding now|Approved expenses'],
   ['Vehicles','Vehicle sales|Current stock age']
 ];
 const sections=Array.from(document.querySelectorAll('main [data-report]'));
 groups.forEach(([label,titles],i)=>{
   for(const el of sections.filter(n=>titles.split('|').includes(n.dataset.report))){
     el.classList.add('group'+i);
     if(i!==0 || el.querySelectorAll('tbody tr').length>6)filterTable(el,'Search '+el.dataset.report.toLowerCase());
   }
 });
 const pair=document.createElement('div');
 pair.className='pair';
 const summaries=sections.filter(el=>el.dataset.report.startsWith('Collections by'));
 summaries[0].before(pair);
 pair.append(...summaries);
 const target=$('#registerTools')||sections[0];
 tabs(target,groups.map(([label],i)=>[label,'.group'+i+(i===2?',#registerTools':'')]),'financeView');
 if(!selected)document.querySelector('[data-report="Registers"]').insertAdjacentHTML('afterbegin','<p>Select one branch above and apply the dates to open or close a register.</p>');

}
async function refresh(){
 const branch=$('#branch').value;
 const data=await finance({action:'report',branch,start:$('#start').value,end:$('#end').value});
 selected=branch;report=data;render();
}
let busy=false;
async function run(fn){
 if(busy)return;
 busy=true;
 try{$('#msg').textContent='';await fn()}catch(e){
   if(e.message==='Sign in through the ERP first.'){
     localStorage.removeItem('ag_access_token');
     location.replace('/legacy.html?desk=finance');
   }
   $('#msg').textContent=e.message;
 }finally{busy=false}
}
$('#filter').onsubmit=e=>{e.preventDefault();run(refresh)};
$('#today').onclick=()=>run(async()=>{$('#start').value=$('#end').value=meta.today;await refresh()});
$('#print').onclick=()=>print();
$('#filter').onchange=()=>{
  $('main').innerHTML='<div class="empty">Choose View period to load your selection.</div>';
};
function decision(act,id){
 const d=$('#decision'),f=d.querySelector('form');
 const label={open:'Open cash register',close:'Close cash register',sign:'Review cash count',approve:'Approve request',reject:'Reject request',correct:'Request a reversal',verify:'Verify collection'}[act];
 const row=['approve','reject'].includes(act)?report.requests.find(r=>r.id===id):report.receipts.find(r=>r.id===id);
 const branch=meta.branches.find(b=>b.id===(row?.branch_id||selected));
 $('#dialogTitle').textContent=label;
 $('#context').textContent=(branch?.name||'Showroom')+' · '+(row?(row.invoice_number||row.reason)+' · NPR '+cash(row.amount):id);
 const amount=(key,text)=>'<label>'+text+' (NPR)<input name="'+key+'" min="0" step="0.01" type="number" inputmode="decimal" required></label>';
 $('#fields').innerHTML=(act==='open'?amount('opening','Opening balance'):act==='close'?amount('deposited','Bank deposits')+amount('withdrawn','Other cash paid out')+amount('counted','Physical cash count'):'')+
  (act==='open'?'':'<label>'+(act==='verify'?'Independent verification reference':'Reason or supporting evidence')+'<textarea name="reason" required maxlength="255"></textarea></label>');
 d.querySelector('[type=submit]').textContent=label;
 d.querySelector('.soft').onclick=()=>d.close('cancel');
 d.returnValue='';
 d.showModal();
 return new Promise(resolve=>{d.onclose=()=>resolve(d.returnValue==='apply'?Object.fromEntries(new FormData(f)):null)});
}
$('main').onclick=e=>run(async()=>{
 const jump=e.target.closest('[data-view-link]');
 if(jump){
   Array.from(document.querySelectorAll('main .views button')).find(btn=>btn.textContent===jump.dataset.viewLink)?.click();
   return;
 }
 const {act,id}=e.target.dataset;
 if(!act)return;
 if(act==='csv')return csv(e.target.closest('section'));
 if(act==='receipt'){
   const r=report.receipts.find(r=>r.id===id),el=document.createElement('div');
   el.innerHTML='<h2>Alfa Green · '+(r.amount<0?'Reversal ':'Receipt ')+'AG-'+r.number+'</h2><p>'+name(r.branch_id)+' · '+r.payment_date+' · Invoice '+esc(r.invoice_number)+'</p><p>'+esc(r.full_name)+'</p><h3>NPR '+cash(r.amount)+' · '+esc(r.payment_type)+'</h3><p>Recorded by '+esc(r.created_by_name)+'</p>';
   return printReceipt(el);
 }
 const body={action:act,id,branch:selected,day:id};
 if(act==='attachment'){
   const {attachment}=await finance(body);
   return download(attachment,'expense-'+id+'.'+(attachment.startsWith('data:application/pdf')?'pdf':attachment.startsWith('data:image/png')?'png':'jpg'));
 }
 const fields=await decision(act,id);
 if(!fields)return;
 Object.assign(body,fields);
 if(['approve','reject'].includes(act)){body.action='review';body.approve=act==='approve'}
 const result=await finance(body);
 $('#msg').textContent=result.difference?'Saved · Cash difference NPR '+result.difference:'Saved';
 await refresh();
});
run(async()=>{
 meta=await finance({action:'branches'});
 if(!meta.finance){$('main').textContent='Use Payments to issue receipts or Expenses to submit a request. Financial review is available to the owner, managers and accountants.';return}
 $('#filters').hidden=false;
 $('#branch').innerHTML=(meta.branches.length>1?'<option value="">All accessible branches</option>':'')+meta.branches.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.name)+'</option>').join('');
 $('#start').value=$('#end').value=meta.today;await refresh();
});
