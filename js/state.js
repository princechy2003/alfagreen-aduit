// ═══════════════════════════════════════════════════════════════════
//  STATE — single shared in-memory cache for the whole app.
//  Every module reads/writes through this object so panels always
//  render from the same source of truth after a reload().
// ═══════════════════════════════════════════════════════════════════
export const state = {
  user: null,
  vehicles: [],
  customers: [],
  inquiries: [],
  sales: [],
  rcRecords: [],
  employees: [],
  expenses: [],
  payments: [],
  activityLogs: [],
  suppliers: [],
  purchases: [],
  branches: [],
  transfers: [],
  spareParts: [],
  serviceJobs: [],
  activeBranchId: localStorage.getItem("activeBranchId") || "",
};

/** Set (or clear, with "") the branch every branch-aware view filters by. */
export function setActiveBranch(id) {
  state.activeBranchId = id || "";
  if (id) localStorage.setItem("activeBranchId", id);
  else localStorage.removeItem("activeBranchId");
}

export function setCache(key, rows) {
  state[key] = rows || [];
}
