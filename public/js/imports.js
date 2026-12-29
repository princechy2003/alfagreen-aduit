import { sb } from "./supabaseClient.js";
import { state } from "./state.js";
import { isOwner } from "./rbac.js";
import { money, escapeHtml as esc, toast } from "./utils.js";
import { loadVehicles } from "./vehicles.js";

async function request(body) {
  const { data, error } = await sb.functions.invoke("imports", { body });
  if (error) throw new Error(error.message);
  return data;
}

const input = (label,name,type="text",attrs="") =>
  `<label class="field">${label}<input required type="${type}" name="${name}" ${attrs}></label>`;
const cost = (label,name) => input(label,name,"number",'min="0" step="0.01" value="0"');

export async function renderImports() {
  const panel = document.getElementById("imports");
  if (!isOwner() || state.activeBranchId && state.activeBranchId !== "central_warehouse") {
    panel.replaceChildren();
    return;
  }
  if (!panel.querySelector("form")) init(panel);
  const history = panel.querySelector(".shipment-list");
  const supplier = panel.querySelector('[name=supplier]');
  const previous = supplier.value;
  supplier.replaceChildren(new Option("Select an active supplier",""));
  for (const s of state.suppliers || []) {
    if (s.status === "active") supplier.add(new Option(s.company_name,s.id));
  }
  supplier.value = previous;
  try {
    const { shipments } = await request({action:"list"});
    const groups = new Map();
    for (const row of shipments) {
      if (!groups.has(row.id)) groups.set(row.id,[]);
      groups.get(row.id).push(row);
    }
    history.innerHTML = [...groups.values()].map(rows => {
      const s = rows[0];
      return `<details style="padding:10px 0"><summary>${esc(s.batch)} · ${esc(s.supplier_name)} · ${rows.length} units · ${money(s.landed)}</summary>
        <p>Invoice ${esc(s.invoice)} · ${esc(s.origin)} · 1 ${esc(s.currency)} = NPR ${esc(s.fx)}</p>
        <p>Freight ${money(s.freight)} · Customs ${money(s.customs)} · Other ${money(s.other_cost)}</p>
        ${rows.map(v=>`<p>${esc(v.model)} · ${esc(v.chassis)} · ${esc(v.invoice_value)} ${esc(s.currency)} → ${money(v.unit_cost)} · ${esc(v.branch_name)} / ${esc(v.status)}</p>`).join("")}</details>`;
    }).join("") || "No shipments recorded.";
  } catch(e) { history.textContent = e.message; }
}

function init(panel) {
  panel.innerHTML = `<section class="card">
    <h3>Central warehouse</h3><p>Receive stock and review recent imports.</p>
    <details style="margin:16px 0"><summary>Register shipment</summary>
    <form><h4>Shipment details</h4>
      <div class="field-row">${input("Batch number","batch")}${input("Supplier invoice","invoice")}</div>
      <label class="field">Supplier<select required name="supplier"></select></label>
      <div class="field-row">
        <label class="field">Origin<select name="origin"><option>India</option><option>China</option></select></label>
        <label class="field">Invoice currency<select name="currency"><option>INR</option><option>CNY</option><option>USD</option><option>NPR</option></select></label>
        ${input("NPR per currency unit","fx","number",'min="0.000001" step="0.000001"')}
      </div>
      <h4>Shared costs in NPR</h4><div class="field-row costs">${cost("Freight (NPR)","freight")}${cost("Customs (NPR)","customs")}${cost("Other (NPR)","other_cost")}</div>
      <h4>Vehicles</h4><p>Enter each vehicle in invoice currency. Shared charges are split by invoice value.</p>
      <div class="units"></div>
      <button type="button" class="btn btn-outline add">Add vehicle</button>
      <button class="btn btn-green">Review landed costs</button>
      <div role="status" style="margin-top:12px"></div>
      <button type="button" class="btn btn-green post" style="display:none">Confirm receipt into central stock</button>
    </form></details>
    <h4>Recent shipments</h4><div class="shipment-list"></div></section>`;
  const form = panel.querySelector("form");
  const units = form.querySelector(".units");
  const status = form.querySelector("[role=status]");
  const post = form.querySelector(".post");
  let reviewed;
  const reset = () => { reviewed = null; post.style.display="none"; status.textContent=""; };
  form.oninput = reset;
  function add() {
    reset();
    const row = document.createElement("div");
    row.className = "field-row";
    row.innerHTML = input("Chassis","chassis")+input("Model","model")+input("Invoice value","value","number",'min="0.01" step="0.01"')+
      '<button class="btn btn-outline" type="button">Remove</button>';
    row.querySelector("button").onclick = () => { if (units.childElementCount>1) { row.remove(); reset(); } };
    units.append(row);
  }
  form.querySelector(".add").onclick = add;
  add();
  function payload() {
    const data = new FormData(form);
    const {chassis,model,value,...body} = Object.fromEntries(data);
    body.units = data.getAll("chassis").map((chassis,i)=>({chassis,model:data.getAll("model")[i],value:data.getAll("value")[i]}));
    return body;
  }
  form.onsubmit = async e => {
    e.preventDefault();
    reset();
    const body = payload();
    try {
      const result = await request({...body,action:"preview"});
      if (JSON.stringify(payload()) !== JSON.stringify(body)) return;
      reviewed = body;
      status.textContent = result.vehicles.map(v=>v.chassis+" · "+money(v.landed)).join(" | ")+" — Total "+money(result.total);
      post.style.display="inline-flex";
    } catch(e) { status.textContent=e.message; }
  };
  post.onclick = async () => {
    if (!reviewed || JSON.stringify(payload()) !== JSON.stringify(reviewed)) return reset();
    post.disabled=true;
    try {
      await request({...reviewed,action:"post"});
      form.reset();
      units.replaceChildren();
      add();
      toast("Shipment received into central stock");
      await Promise.all([loadVehicles(),renderImports()]);
    } catch(e) { status.textContent=e.message; }
    finally { post.disabled=false; }
  };
}
