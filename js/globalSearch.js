// ═══════════════════════════════════════════════════════════════════
//  GLOBAL SEARCH — Phase 2, Module 17
//  Searches the already-loaded in-memory cache (state.js) across
//  customers, vehicles, sales and employees — no extra DB round-trip,
//  results appear as fast as the person can type.
// ═══════════════════════════════════════════════════════════════════
import { state } from "./state.js";
import { escapeHtml, debounce, refreshIcons } from "./utils.js";
import { showPanel } from "./nav.js";
import { can } from "./rbac.js";

function search(q) {
  q = q.toLowerCase().trim();
  if (!q) return [];
  const results = [];

  if (can("customers")) {
    (state.customers || []).forEach((c) => {
      if ((c.full_name || "").toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q)) {
        results.push({ group: "Customers", label: c.full_name, sub: c.phone || "", panel: "inquiries", icon: "user" });
      }
    });
  }
  if (can("stock")) {
    (state.vehicles || []).forEach((v) => {
      if ((v.model || "").toLowerCase().includes(q) || (v.chassis_number || "").toLowerCase().includes(q) || (v.motor_number || "").toLowerCase().includes(q)) {
        results.push({ group: "Vehicles", label: v.model, sub: v.motor_number ? `${v.chassis_number} · Motor ${v.motor_number}` : v.chassis_number, panel: "vehicles", icon: "car" });
      }
    });
  }
  if (can("purchasing")) {
    (state.suppliers || []).forEach((s) => {
      if ((s.company_name || "").toLowerCase().includes(q) || (s.contact_person || "").toLowerCase().includes(q) || (s.phone || "").toLowerCase().includes(q)) {
        results.push({ group: "Suppliers", label: s.company_name, sub: s.contact_person || "", panel: "suppliers", icon: "truck" });
      }
    });
  }
  if (can("sales")) {
    (state.sales || []).forEach((s) => {
      if ((s.invoice_number || "").toLowerCase().includes(q)) {
        results.push({ group: "Sales", label: s.invoice_number, sub: s.vehicles?.model || "", panel: "sales", icon: "receipt" });
      }
    });
  }
  if (can("employees")) {
    (state.employees || []).forEach((e) => {
      if ((e.full_name || "").toLowerCase().includes(q) || (e.employee_code || "").toLowerCase().includes(q)) {
        results.push({ group: "Employees", label: e.full_name, sub: e.employee_code, panel: "employees", icon: "id-card" });
      }
    });
  }

  return results.slice(0, 20);
}

function render(results, query) {
  const dropdown = document.getElementById("globalSearchDropdown");
  if (!dropdown) return;
  if (!query.trim()) { dropdown.classList.remove("open"); return; }

  dropdown.innerHTML = results.length ? results.map((r) => `
    <div class="permission-row" style="cursor:pointer;" onclick="GlobalSearch.goTo('${r.panel}')">
      <div><span data-lucide="${r.icon}" style="width:16px;height:16px;vertical-align:-3px;margin-right:6px;"></span>
        <strong>${escapeHtml(r.label)}</strong><div class="text-muted" style="margin-left:22px;">${escapeHtml(r.group)} · ${escapeHtml(r.sub || "")}</div>
      </div>
    </div>`).join("") : `<p class="text-muted" style="padding:12px;">No matches for "${escapeHtml(query)}"</p>`;
  dropdown.classList.add("open");
  refreshIcons();
}

function goTo(panel) {
  document.getElementById("globalSearchDropdown")?.classList.remove("open");
  document.getElementById("globalSearchInput").value = "";
  showPanel(panel);
}

export function initGlobalSearch() {
  const input = document.getElementById("globalSearchInput");
  const dropdown = document.getElementById("globalSearchDropdown");
  if (!input) return;
  input.addEventListener("input", debounce((e) => render(search(e.target.value), e.target.value), 150));
  document.addEventListener("click", (e) => {
    if (!dropdown.contains(e.target) && e.target !== input) dropdown.classList.remove("open");
  });
}

window.GlobalSearch = { goTo };
