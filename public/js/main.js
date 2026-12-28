import { renderImports } from "./imports.js";
// ═══════════════════════════════════════════════════════════════════
//  MAIN — application entry point. Wires modules together, loads
//  data once authenticated, and lazily refreshes the active panel.
// ═══════════════════════════════════════════════════════════════════
import { initAuth } from "./auth.js";
import { initNav, onPanelShow, showPanel } from "./nav.js";
import { refreshIcons } from "./utils.js";
import { can, activePanelIsPermitted } from "./rbac.js";

import { loadVehicles, initVehicles, onVehiclesChanged, renderVehicles } from "./vehicles.js";
import { loadCustomers, loadInquiries, initInquiries, onInquiriesChanged, setConvertHandler, renderInquiries } from "./inquiries.js";
import { loadSales, initSales, onSalesChanged, openNewFromInquiry, setVehicleReloader, renderSales } from "./sales.js";
import { loadRc, initRc, onRcChanged, renderRc } from "./rc.js";
import { renderDashboard } from "./dashboard.js";
import { initReports, renderReports } from "./reports.js";

import { loadEmployees, initEmployees, renderEmployees } from "./employees.js";
import { loadTeamAccess, initTeamAccess } from "./teamAccess.js";
import { loadExpenseCategories, loadExpenses, initExpenses, renderExpenses } from "./expenses.js";
import { loadPayments, initPayments, renderPayments } from "./payments.js";
import { loadActivityLog, initActivityLog, renderActivityLog } from "./activityLog.js";
import { loadSettings, initSettings } from "./settings.js";
import { loadSuppliers, initSuppliers, renderSuppliers } from "./suppliers.js";
import { loadPurchases, initPurchases, renderPurchases } from "./purchases.js";
import { initCustomerProfile } from "./customerProfile.js";
import { loadNotifications, initNotifications } from "./notifications.js";
import { initGlobalSearch } from "./globalSearch.js";
import { loadBranches, initBranches, renderBranches, fillBranchSelects, renderBranchSwitcher } from "./branches.js";
import { loadTransfers, initTransfers, renderTransfers, setVehiclesReloader } from "./transfers.js";
import { loadSpareParts, initSpareParts, renderSpareParts } from "./spareParts.js";
import { loadServiceJobs, initServiceCenter, renderServiceJobs, setSparePartsReloader } from "./serviceCenter.js";
import { loadAccounting, initAccounting, renderAccounting } from "./accounting.js";
import { initSessionTimeout } from "./sessionTimeout.js";

async function loadAll() {
  await loadBranches();
  const firstLoads = [];
  if (can("customers")) firstLoads.push(loadCustomers());
  if (can("stock")) firstLoads.push(loadVehicles());
  if (can("expenses")) firstLoads.push(loadExpenseCategories());
  await Promise.all(firstLoads);
  if (can("customers")) await loadInquiries();
  if (can("sales")) await loadSales();
  if (can("rc")) await loadRc();
  if (can("sales")) await loadPayments();
  if (can("stock")) await loadTransfers();
  if (can("employees")) await Promise.all([loadEmployees(), loadTeamAccess()]);
  if (can("expenses")) await loadExpenses();
  if (can("purchasing")) await Promise.all([loadSuppliers(), loadPurchases()]);
  if (can("service")) await Promise.all([loadSpareParts(), loadServiceJobs()]);
  if (can("accounting")) await loadAccounting();
  if (can("settings")) { await loadActivityLog(); await loadSettings(); }
  await loadNotifications();
  renderDashboard();
}

async function onAuthenticated() {
  initVehicles();
  initInquiries();
  initSales();
  initRc();
  initReports();
  initEmployees();
  initTeamAccess();
  initExpenses();
  initPayments();
  initActivityLog();
  initSettings();
  initSuppliers();
  initPurchases();
  initCustomerProfile();
  initNotifications();
  initGlobalSearch();
  initBranches();
  initTransfers();
  initSpareParts();
  initServiceCenter();
  initAccounting();

  // Cross-module wiring
  setConvertHandler((inquiry) => { showPanel("sales"); openNewFromInquiry(inquiry); });
  setVehicleReloader(loadVehicles);
  setVehiclesReloader(loadVehicles);
  setSparePartsReloader(loadSpareParts);

  // Whenever one module's data changes, dependent renders stay fresh.
  onVehiclesChanged(() => { renderDashboard(); renderSales(); });
  onInquiriesChanged(() => { renderDashboard(); });
  onSalesChanged(() => { renderDashboard(); renderRc(); loadPayments(); });
  onRcChanged(() => { renderDashboard(); });

  // Switching the active branch re-renders every branch-aware view in place.
  window.addEventListener("branchChanged", () => {
    renderDashboard(); renderImports(); renderTransfers(); renderVehicles(); renderSales(); renderExpenses();
    renderEmployees(); renderPurchases(); renderReports(); renderInquiries();
    renderSpareParts(); renderServiceJobs(); renderAccounting();
  });

  onPanelShow("dashboard", () => { renderDashboard(); renderImports(); });
  onPanelShow("branches", renderBranches);
  onPanelShow("vehicles", renderVehicles);
  onPanelShow("transfers", loadTransfers);
  onPanelShow("inquiries", renderInquiries);
  onPanelShow("sales", renderSales);
  onPanelShow("rc", renderRc);
  onPanelShow("reports", renderReports);
  onPanelShow("employees", () => { renderEmployees(); });
  onPanelShow("expenses", renderExpenses);
  onPanelShow("payments", renderPayments);
  onPanelShow("activitylog", renderActivityLog);
  onPanelShow("suppliers", renderSuppliers);
  onPanelShow("purchases", renderPurchases);
  onPanelShow("spareparts", renderSpareParts);
  onPanelShow("servicejobs", renderServiceJobs);
  onPanelShow("accounting", renderAccounting);

  await loadAll();
  showPanel(activePanelIsPermitted() ? "dashboard" : "dashboard");
  refreshIcons();
  initSessionTimeout();
}

document.addEventListener("DOMContentLoaded", () => {
  initNav();
  initAuth(onAuthenticated);
});
