import {finance,printReceipt} from './finance.js';
import {escapeHtml as esc} from './utils.js';
const $=s=>document.querySelector(s);
let meta,report,selected,activeTab='overview';
const cash=v=>Number(v).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const npr=v=>'Rs. '+cash(v);
const total=(rows,key)=>rows.reduce((s,r)=>s+Math.round(Number(r[key])*100),0)/100;
const name=id=>esc(meta.branches.find(b=>b.id===id)?.name||id||'Unassigned');
const btn=(task,id,label,cls='small')=>'<button type="button" class="'+cls+'" data-act="'+task+'" data-id="'+esc(id)+'">'+label+'</button>';
const cell=(s)=>'<td>'+s+'</td>';
const empty=(text)=>'<section class="card"><p class="empty">'+esc(text)+'</p></section>';
function table(title,headers,rows){
  if(!rows.length)return '';
  return '<section class="card"><div class="card-head"><h2>'+title+'</h2>'+btn('csv','','Export CSV','export')+'</div>'
    +'<div class="table-wrap"><table><thead><tr>'+headers.split('|').map(s=>'<th>'+s+'</th>').join('')+'</tr></thead>'
    +'<tbody>'+rows.map(row=>'<tr>'+row.map(cell).join('')+'</tr>').join('')+'</tbody></table></div></section>';
}
function download(url,file){
  const a=document.createElement('a');a.href=url;a.download=file;a.click();
}
function csv(section){
  const rows=Array.from(section.querySelectorAll('tr'),tr=>Array.from(tr.cells,c=>{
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

 const statsHtml='<div id="stats">'+stats.map(([s,v])=>'<article>'+s+'<b>'+npr(v)+'</b></article>').join('')+'</div>';
 const chip=(tab,n,label)=>'<button type="button" class="chipbtn'+(n?' warn':'')+'" data-goto-tab="'+tab+'">'+n+' '+label+'</button>';
 const chips='<div class="chips">'+chip('requests',pending,pending===1?'pending decision':'pending decisions')+chip('receipts',unchecked,unchecked===1?'unverified receipt':'unverified receipts')+chip('registers',mismatches,mismatches===1?'cash discrepancy':'cash discrepancies')+'</div>';

 const controls=selected
   ? '<section class="card control"><div><h2>Cash register · '+name(selected)+'</h2><p class="hint" style="margin:0;">Record payments and close the day for this branch. Enter cash paid out separately from approved expenses.</p></div>'+btn('open',today,'Open today’s register','')+'</section>'
   : (meta.branches.length>1?'<section class="card"><p class="hint" style="margin:0;">Choose one branch in the filter above to open, close or review a cash register.</p></section>':'');

 const identifiers=new Set([...sales,...dues,...receipts,...expenses].map(r=>r.branch_id));
 const group=(rows,k)=>[...new Set(rows.map(r=>r[k]))].map(value=>[esc(value||'Unknown'),cash(total(rows.filter(r=>r[k]===value),'amount'))]);

 // Overview
 const overviewCards=[
   table('Branch comparison','Branch|Sold (NPR)|Collected (NPR)|Expenses (NPR)|Due now (NPR)',[...identifiers].map(id=>[name(id),...[sales,receipts,expenses,dues].map((rows,i)=>cash(total(rows.filter(r=>r.branch_id===id),['sale_price','amount','amount','remaining_amount'][i])))])) ,
   table('Collections by employee','Employee|Collected (NPR)',group(receipts,'created_by_name')),
   table('Collections by method','Method|Collected (NPR)',group(receipts,'payment_type'))
 ].join('');
 const overviewHtml=statsHtml+chips+controls+(overviewCards||empty('No branch activity for this period yet.'));

 // Cash registers
 const registerRows=days.map(d=>[name(d.branch_id),d.workday,cash(d.opening),...[d.deposited,d.withdrawn,d.expected,d.counted].map(v=>v==null?'—':cash(v)),d.counted==null?'Open':cash(d.counted-d.expected),esc(d.evidence),d.verified_by?esc(d.review):!selected?'Select branch':d.counted==null?btn('close',d.workday,'Close'):manager&&me!==d.closed_by?btn('sign',d.workday,'Review'):'Awaiting review']);
 const registersHtml=(!selected&&days.length?'<p class="hint">Select one branch in the filter above to open, close or review a register.</p>':'')
   +(table('Registers','Branch|Day|Opening|Deposits|Cash paid out|Expected|Counted|Difference|Evidence|Review',registerRows)||empty('No cash register days for this period yet.'));

 // Approval requests
 const requestRows=requests.map(r=>[name(r.branch_id),r.submitted,r.kind,esc(r.requester_name),cash(r.amount),esc(r.reason)+(r.document_path?btn('attachment',r.id,'Receipt'):''),esc(r.item),r.state,r.state==='pending'&&r.requester!==me&&(r.kind==='reverse'?owner:manager)?btn('approve',r.id,'Approve')+btn('reject',r.id,'Reject','small soft'):esc(r.decision)]);
 const requestsHtml=table('Approval requests','Branch|Day|Type|Requester|NPR|Reason|Item|State|Decision',requestRows)||empty('No approval requests yet.');

 // Receipts and dues
 const receiptsCards=[
   table('Receipt register','Date|Branch|Receipt|Invoice|Customer|Amount|Method|Collector|Reference|Evidence|Actions',receipts.map(r=>[r.payment_date,name(r.branch_id),r.number?'AG-'+r.number:'Legacy',esc(r.invoice_number),esc(r.full_name),cash(r.amount),esc(r.payment_type),esc(r.created_by_name),esc(r.bank_ref),esc(r.proof),(r.number?btn('receipt',r.id,'Print'):'')+(r.number&&!r.checked_by&&r.created_by!==me?btn('verify',r.id,'Verify'):'')+(r.amount>0?btn('correct',r.id,'Request reversal'):'')])),
   table('Outstanding now','Branch|Invoice|NPR',dues.map(r=>[name(r.branch_id),esc(r.invoice_number),cash(r.remaining_amount)]))
 ].join('');
 const receiptsHtml=receiptsCards||empty('No receipts or dues for this selection yet.');

 // Sales and expenses
 const salesCards=[
   table('Vehicle sales','Branch|Day|Invoice|Model|NPR',sales.map(r=>[name(r.branch_id),r.sale_date,esc(r.invoice_number),esc(r.model),cash(r.sale_price)])),
   table('Approved expenses','Branch|Date|Description|NPR',expenses.map(r=>[name(r.branch_id),r.expense_date,esc(r.description),cash(r.amount)]))
 ].join('');
 const salesHtml=salesCards||empty('No vehicle sales or approved expenses in this period.');

 // Stock age
 const stockHtml=table('Current stock age','Branch|Chassis|Model|Status|Days since registration',stock.map(r=>[name(r.branch_id),esc(r.chassis_number),esc(r.model),esc(r.status),Math.max(0,Math.floor((Date.now()-Date.parse(r.created_at))/86400000))]))||empty('No vehicles in stock yet.');

 const tabs=[
   ['overview','Overview',0],['registers','Cash registers',mismatches],['requests','Approvals',pending],
   ['receipts','Receipts & dues',unchecked],['sales','Sales & expenses',0],['stock','Stock age',0]
 ];
 if(!tabs.some(t=>t[0]===activeTab))activeTab='overview';
 const tabBar='<nav class="tabs" aria-label="Finance sections">'+tabs.map(([id,label,count])=>'<button type="button" class="tab'+(activeTab===id?' active':'')+'" data-tab="'+id+'">'+label+(count?' <span class="count">'+count+'</span>':'')+'</button>').join('')+'</nav>';
 const panel=(id,html)=>'<div class="tab-panel'+(activeTab===id?' active':'')+'" data-panel="'+id+'">'+html+'</div>';
 $('#report').innerHTML=tabBar+panel('overview',overviewHtml)+panel('registers',registersHtml)+panel('requests',requestsHtml)+panel('receipts',receiptsHtml)+panel('sales',salesHtml)+panel('stock',stockHtml);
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
 try{$('#msg').textContent='';await fn()}catch(e){$('#msg').textContent=e.message}finally{busy=false}
}
$('#filter').onsubmit=e=>{e.preventDefault();run(refresh)};
$('#today').onclick=()=>run(async()=>{$('#start').value=$('#end').value=meta.today;await refresh()});
$('#print').onclick=()=>print();
function ask(question){
 const v=prompt(question);if(!v?.trim())throw Error('Cancelled');return v.trim();
}
$('main').onclick=e=>{
 const tabBtn=e.target.closest('[data-tab]');
 if(tabBtn){activeTab=tabBtn.dataset.tab;render();return;}
 const goto=e.target.closest('[data-goto-tab]');
 if(goto){activeTab=goto.dataset.gotoTab;render();return;}
 return run(async()=>{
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
 if(act==='open')body.opening=ask('Opening cash in NPR');
 else{
   if(act==='close'){
     body.deposited=ask('Cash deposited in bank (NPR, enter 0 if none)');
     body.withdrawn=ask('Actual cash paid out other than bank deposits (NPR)');
     body.counted=ask('Cash physically counted (NPR)');
   }
   if(['approve','reject'].includes(act)){body.action='review';body.approve=act==='approve'}
   body.reason=ask(act==='verify'?'Independent bank, cheque, QR or cash verification reference':'Reason, deposit slips or review evidence');
 }
 if(!confirm('Confirm '+act+' for '+(id||'this record')+'?'))return;
 const result=await finance(body);
 $('#msg').textContent=result.difference?'Saved · Cash difference NPR '+result.difference:'Saved';
 await refresh();
 });
};
run(async()=>{
 meta=await finance({action:'branches'});
 if(!meta.finance){$('#report').innerHTML='<section class="card"><p class="empty">Use Payments to issue receipts or Expenses to submit a request. Financial review is available to the owner, managers and accountants.</p></section>';return}
 $('#filters').hidden=false;
 $('#branch').innerHTML=(meta.branches.length>1?'<option value="">All accessible branches</option>':'')+meta.branches.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.name)+'</option>').join('');
 $('#start').value=$('#end').value=meta.today;await refresh();
});
