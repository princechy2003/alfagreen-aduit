// ═══════════════════════════════════════════════════════════════════
//  CUSTOMER PROFILE — Phase 2, Module 9
//  Pulls together a customer's inquiries, sales, payments and uploaded
//  documents into one view. Opened from the Inquiries kanban card;
//  doesn't need its own sidebar panel or route.
// ═══════════════════════════════════════════════════════════════════
import { sb } from "./supabaseClient.js";
import { toast, openModal, money, escapeHtml, formatDate, refreshIcons, validateFileUpload } from "./utils.js";

const DOC_TYPES = [
  ["citizenship", "Citizenship"], ["license", "License"], ["pan", "PAN"],
  ["invoice", "Invoice"], ["insurance", "Insurance"], ["finance_paper", "Finance paper"],
  ["vehicle_image", "Vehicle image"], ["rc_document", "RC document"], ["other", "Other"],
];

let currentCustomerId = null;
let selectedDocFile = null;

export function initCustomerProfile() {
  document.getElementById("customerDocForm").addEventListener("submit", uploadDocument);
  document.getElementById("customerDocFile").addEventListener("change", (e) => {
    const file = e.target.files[0] || null;
    if (file && !validateFileUpload(file)) { e.target.value = ""; return; }
    selectedDocFile = file;
  });
}

export async function open(customerId) {
  if (!customerId) return toast("This inquiry has no linked customer yet", "err");
  currentCustomerId = customerId;

  const [{ data: customer }, { data: inquiries }, { data: sales }, { data: documents }] = await Promise.all([
    sb.from("customers").select("*").eq("id", customerId).maybeSingle(),
    sb.from("inquiries").select("*, vehicles(model, chassis_number)").eq("customer_id", customerId).order("created_at", { ascending: false }),
    sb.from("sales").select("*, vehicles(model, chassis_number), payments(*)").eq("customer_id", customerId).order("sale_date", { ascending: false }),
    sb.from("customer_documents").select("*").eq("customer_id", customerId).order("created_at", { ascending: false }),
  ]);

  if (!customer) return toast("Customer not found", "err");

  document.getElementById("customerProfileName").textContent = customer.full_name;
  document.getElementById("customerProfileMeta").textContent =
    [customer.phone, customer.email].filter(Boolean).join(" · ") || "No contact details on file";

  renderTimeline(inquiries || [], sales || []);
  renderDocuments(documents || []);

  openModal("modal-customer-profile");
  refreshIcons();
}

function renderTimeline(inquiries, sales) {
  const events = [
    ...inquiries.map((i) => ({
      date: i.created_at, kind: "Inquiry",
      label: `${i.classification.toUpperCase()} lead — ${i.vehicles?.model || i.interested_model || "no preference"}`,
      badge: i.status === "converted" ? "badge-green" : i.status === "closed" ? "badge-gray" : "badge-blue",
      badgeText: i.status,
    })),
    ...sales.map((s) => ({
      date: s.sale_date, kind: "Sale",
      label: `${s.invoice_number} — ${s.vehicles?.model || ""} (${s.vehicles?.chassis_number || ""}) · ${money(s.sale_price)}`,
      badge: "badge-green", badgeText: "sold",
      payment: s.payments?.[0],
    })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  const el = document.getElementById("customerProfileTimeline");
  el.innerHTML = events.length ? events.map((ev) => `
    <div class="permission-row">
      <div>
        <strong>${escapeHtml(ev.kind)}</strong> · ${escapeHtml(ev.label)}
        <div class="text-muted">${formatDate(ev.date)}${ev.payment ? " · " + money(ev.payment.paid_amount) + " paid of " + money(ev.payment.total_amount) : ""}</div>
      </div>
      <span class="badge ${ev.badge}">${escapeHtml(ev.badgeText)}</span>
    </div>`).join("") : `<p class="text-muted" style="padding:8px 0;">No activity recorded yet.</p>`;
}

function renderDocuments(docs) {
  const el = document.getElementById("customerProfileDocs");
  el.innerHTML = docs.length ? docs.map((d) => `
    <div class="permission-row">
      <div><strong>${escapeHtml(labelForDocType(d.doc_type))}</strong><div class="text-muted">${escapeHtml(d.file_name || "")} · ${formatDate(d.created_at)}</div></div>
      <a class="btn btn-outline btn-sm" href="${escapeHtml(d.file_url)}" target="_blank" rel="noopener">View</a>
    </div>`).join("") : `<p class="text-muted" style="padding:8px 0;">No documents uploaded yet.</p>`;
}

function labelForDocType(key) {
  return (DOC_TYPES.find(([k]) => k === key) || [null, key])[1];
}

async function uploadDocument(e) {
  e.preventDefault();
  const btn = document.getElementById("customerDocSaveBtn");
  btn.disabled = true;
  try {
    if (!selectedDocFile) throw new Error("Choose a file to upload");
    const docType = document.getElementById("customerDocType").value;
    const ext = selectedDocFile.name.split(".").pop();
    const path = `${currentCustomerId}/${docType}-${Date.now()}.${ext}`;

    const { error: upErr } = await sb.storage.from("customer-documents").upload(path, selectedDocFile, { upsert: true });
    if (upErr) throw upErr;
    const { data: pub } = sb.storage.from("customer-documents").getPublicUrl(path);

    const { error } = await sb.from("customer_documents").insert({
      customer_id: currentCustomerId,
      doc_type: docType,
      file_url: pub.publicUrl,
      file_name: selectedDocFile.name,
    });
    if (error) throw error;

    toast("Document uploaded");
    document.getElementById("customerDocForm").reset();
    selectedDocFile = null;
    const { data: documents } = await sb.from("customer_documents").select("*").eq("customer_id", currentCustomerId).order("created_at", { ascending: false });
    renderDocuments(documents || []);
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
  }
}

export const docTypeOptions = DOC_TYPES;
window.CustomerProfile = { open };
