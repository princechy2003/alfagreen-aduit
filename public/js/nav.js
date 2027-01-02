// ═══════════════════════════════════════════════════════════════════
//  NAV — panel switching, sidebar/mobile-dock wiring, theme toggle
// ═══════════════════════════════════════════════════════════════════
import { refreshIcons } from "./utils.js";

const panelMeta = {
  dashboard: ["Dashboard", "Overview of stock, sales & inquiries"],
  branches: ["Branches", "Your own locations, not outside vendors"],
  vehicles: ["Vehicle Stock", "Add, edit and track every unit"],
  transfers: ["Stock Transfers", "Move vehicles between branches"],
  servicejobs: ["Service Center", "Job cards, technicians and warranty tracking"],
  spareparts: ["Spare Parts", "Parts inventory, separate from vehicle stock"],
  accounting: ["Accounting", "Journal, ledger, cash/bank books, P&L and balance sheet"],
  inquiries: ["Customer Inquiries", "Leads, follow-ups & classification"],
  sales: ["Sales", "Invoices generated from available stock"],
  payments: ["Payments", "Track advance, remaining and paid balances"],
  rc: ["RC Management", "Registration certificate / bluebook tracking"],
  employees: ["Employees", "Team records, roles and access"],
  expenses: ["Expenses", "Daily and monthly operating costs"],
  suppliers: ["Suppliers", "Outside vendors you buy from, not your branches"],
  purchases: ["Purchase Management", "Purchase orders, approvals and stock intake"],
  reports: ["Reports", "Daily, monthly, summary reports and analytics"],
  activitylog: ["Activity Log", "A record of who did what, and when"],
  settings: ["Settings", "Company information and preferences"],
  profile: ["Profile", "Your account details"],
};

const panelListeners = {};

/** Register a callback to run every time a panel becomes active (lazy render). */
export function onPanelShow(panel, fn) {
  panelListeners[panel] = fn;
}

export function showPanel(name) {
  document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
  document.getElementById("panel-" + name)?.classList.add("active");
  document.querySelectorAll(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.panel === name));
  document.querySelectorAll(".mobile-nav-item").forEach((n) => n.classList.toggle("active", n.dataset.panel === name));
  if (panelMeta[name]) {
    document.getElementById("topbarTitle").textContent = panelMeta[name][0];
    document.getElementById("topbarSub").textContent = panelMeta[name][1];
  }
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebarOverlay").classList.remove("open");
  if (typeof panelListeners[name] === "function") panelListeners[name]();
}

export function initNav() {
  document.querySelectorAll(".nav-item[data-panel], .mobile-nav-item[data-panel]").forEach((el) => {
    el.addEventListener("click", () => showPanel(el.dataset.panel));
  });

  document.getElementById("mobileMenuBtn").onclick = () => {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebarOverlay").classList.add("open");
  };
  document.getElementById("sidebarOverlay").onclick = () => {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarOverlay").classList.remove("open");
  };

  // Theme
  const applyTheme = (t) => {
    document.documentElement.setAttribute("data-theme", t);
    localStorage.setItem("theme", t);
  };
  const toggleTheme = () => {
    const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(cur);
  };
  applyTheme(
    localStorage.getItem("theme") ||
    (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
  );
  document.getElementById("themeToggle").onclick = toggleTheme;
  document.getElementById("mobileThemeToggle").onclick = toggleTheme;

  refreshIcons();
}
