import { escapeHtml as esc, money } from "./utils.js";
const owner = new URLSearchParams(location.search).get("owner")==="1";
const app=document.querySelector("#app"), notice=document.querySelector("#notice");
const logout=document.querySelector("#logout");
const token=()=>owner?localStorage.getItem("ag_access_token"):sessionStorage.getItem("dealerToken");
let dealer="", start="", end="";
function signOut() {
  sessionStorage.removeItem("dealerToken");
  location.replace("/dealers.html");
}
logout.onclick=signOut;
async function api(body) {
  const login=body.action==="login";
  const path=login?"dealer-login":owner?"dealer-admin":"dealer-portal";
  const headers={"Content-Type":"application/json"};
  if(!login) headers.Authorization="Bearer "+token();
  const response=await fetch("/api/"+path,{method:"POST",headers,body:JSON.stringify(body)});
  const result=await response.json();
  if(response.status===401 && !owner && !login) signOut();
  if(!response.ok) throw new Error(result.error || "Request failed");
  return result;
}
const input=(label,name,type="text",attrs="required")=>
  `<label>${label}<input type="${type}" name="${name}" ${attrs}></label>`;
const price=(label,name)=>input(label,name,"number",'required min="0.01" step="0.01"');
const table=(head,rows)=>`<div class="scroll"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join("")}</tr></thead>
  <tbody>${rows.join("") || `<tr><td colspan="${head.length}">No records</td></tr>`}</tbody></table></div>`;
const tile=(label,value)=>`<div class="tile"><small>${label}</small><strong>${esc(value)}</strong></div>`;
function tools(selected,available) {
  return `<details><summary>Register an independent dealer</summary>
    <form data-task="create">${input("Business","company")}${input("Location","location")}${input("Login email","email","email")}
    ${input("Initial password","password","password",'required minlength="12" autocomplete="new-password"')}<button>Register dealer</button></form></details>
    ${selected?`<section><h2>${esc(selected.company)}</h2><p>${esc(selected.location)} · ${esc(selected.email)}</p>
      <form data-task="toggle"><button>${selected.active?"Suspend":"Restore"} access</button><input type="hidden" name="active" value="${selected.active?0:1}"></form></section>`:""}
    ${selected?.active?`<details><summary>Dispatch a central vehicle</summary>
      <form data-task="dispatch"><label>Available chassis<select name="vehicle" required><option value="">Choose vehicle</option>
        ${available.map(v=>`<option value="${esc(v.id)}">${esc(v.model)} · ${esc(v.chassis_number)}</option>`).join("")}</select></label>
        <label>Agreement<select name="terms"><option value="credit">Credit</option><option value="full">Full payment</option><option value="partial">Partial payment</option><option value="consignment">Consignment</option></select></label>
        ${price("Wholesale NPR","price")}${input("Paid now NPR","paid","number",'value="0" min="0" step="0.01"')}
        ${input("Receipt if paid","receipt","text","")}${input("Due for credit or partial","due","date","")}<button>Dispatch</button>
      </form><small>Full payment requires the entire price. Consignment is due upon retail sale. Each payment needs a unique receipt.</small></details>`:""}`;
}
function action(u) {
  const form=(task,fields,button)=>`<form data-task="${task}"><input type="hidden" name="id" value="${esc(u.id)}">
    <input type="hidden" name="dealer" value="${esc(u.dealer_id)}">${fields}<button>${button}</button></form>`;
  if(owner) return Number(u.balance)>0?form("payment",price("NPR","payment")+input("Receipt","receipt"),"Record payment"):"";
  if(!u.received) return form("receive","","Confirm receipt");
  return u.sold_on?"":form("sale",price("Retail NPR","retail")+input("Invoice","invoice"),"Record sale");
}
async function render() {
  if(!owner && !token()) {
    app.innerHTML=`<section><h1>Dealer sign in</h1><form data-task="login">${input("Email","email","email")}${input("Password","password","password")}<button>Sign in</button></form></section>`;
    return;
  }
  const data=await api({action:"list",dealer,start,end});
  const {dealers,units,totals:t,payments,available}=data;
  start=data.start; end=data.end;
  const selected=owner?dealers.find(d=>d.id===dealer):dealers[0];
  logout.hidden=owner;
  const byId=new Map(units.map(u=>[u.id,u]));
  const within=date=>date && date>=start && date<=end;
  app.innerHTML=`<h1>${esc(selected?.company || "All independent dealers")}</h1>
    <section><form data-task="filter">
      ${owner?`<label>Dealer<select name="dealer"><option value="">All dealers</option>${dealers.map(d=>`<option value="${esc(d.id)}" ${d.id===dealer?"selected":""}>${esc(d.company)}</option>`).join("")}</select></label>`:""}
      ${input("From","start","date",`required value="${start}"`)}${input("Through","end","date",`required value="${end}"`)}
      <button>Apply</button><button type="button" id="print">Print report</button>
    </form></section>
    ${owner?tools(selected,available):""}
    <h2>Sales and collections · ${start} – ${end}</h2>
    <div class="row">${tile("Wholesale · "+t.wholesaleUnits+" units",money(t.wholesale))}${tile("Dealer retail · "+t.retailUnits+" units",money(t.retail))}${tile("Importer collections",money(t.collections))}</div>
    ${data.summary?.length ? `<section><h2>Dealer comparison</h2>${table(["Dealer","Wholesale units","Wholesale","Retail units","Retail","Collected","Due now"],data.summary.map(d=>
      `<tr><td>${esc(d.company)}</td><td>${d.wholesaleUnits}</td><td>${money(d.wholesale)}</td><td>${d.retailUnits}</td><td>${money(d.retail)}</td><td>${money(d.collections)}</td><td>${money(d.due)}</td></tr>`))}</section>` : ""}
    <section><p>Wholesale and retail are separate stages. Consignment enters wholesale on resale.</p>
    ${table(["Dealer","Chassis","Wholesale date","Wholesale","Retail date","Retail","Invoice"],units.filter(u=>within(u.wholesale_on)||within(u.sold_on)).map(u=>
      `<tr><td>${esc(u.company)}</td><td>${esc(u.chassis_number)}</td><td>${within(u.wholesale_on)?u.wholesale_on:"—"}</td><td>${within(u.wholesale_on)?money(u.price):"—"}</td><td>${within(u.sold_on)?u.sold_on:"—"}</td><td>${within(u.sold_on)?money(u.retail_price):"—"}</td><td>${within(u.sold_on)?esc(u.retail_invoice):"—"}</td></tr>`))}</section>
    <h2>Current inventory and balances · all dates</h2>
    <div class="row">${tile("In transit",t.transit)}${tile("In stock",t.stock)}${tile("Outstanding",money(t.due))}${tile("Overdue",money(t.overdue))}</div>
    <section>${table(["Dealer / dispatch","Vehicle","Stage","Agreement","Price","Paid","Due","Due date","Action"],units.map(u=>
      `<tr><td>${esc(u.company)}<br>${u.dispatched}</td><td>${esc(u.model)}<br>${esc(u.chassis_number)}</td>
      <td>${u.sold_on?"Sold":u.received?"In stock":"In transit"}</td><td>${esc(u.terms)}</td><td>${money(u.price)}</td>
      <td>${money(u.paid)}</td><td>${u.wholesale_on?money(u.balance):"Pending"}</td><td>${u.due_on||"—"}</td><td>${action(u)}</td></tr>`))}</section>
    <section><h2>Receipts in selected period</h2>${table(["Date","Dealer","Chassis","Receipt","Amount"],payments.filter(p=>within(p.paid_on)).map(p=>
      `<tr><td>${p.paid_on}</td><td>${esc(byId.get(p.unit_id)?.company)}</td><td>${esc(byId.get(p.unit_id)?.chassis_number)}</td><td>${esc(p.receipt)}</td><td>${money(p.amount)}</td></tr>`))}</section>`;
  document.querySelector("#print").onclick=()=>window.print();
}
app.onsubmit=async e=>{
  e.preventDefault();
  const form=e.target, action=form.dataset.task;
  const body={dealer,...Object.fromEntries(new FormData(form)),action};
  if(action==="toggle") body.active=Number(body.active);
  if(!["filter","login"].includes(action) && !confirm("Confirm "+form.querySelector("button").textContent+"?")) return;
  const button=form.querySelector("button");
  button.disabled=true;
  notice.textContent="";
  try {
    if(action==="filter") { dealer=body.dealer; start=body.start; end=body.end; }
    else if(action==="login") sessionStorage.setItem("dealerToken",(await api(body)).token);
    else {
      const result=await api(body);
      if(action==="create") dealer=result.dealer;
      notice.textContent="Saved";
    }
    await render();
  } catch(e) { notice.textContent=notice.textContent? "Saved. Refresh to update the report.":e.message; }
  finally { button.disabled=false; }
};
render().catch(e=>notice.textContent=e.message);
