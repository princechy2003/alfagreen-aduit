export const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", path: "/", permission: null, description: "Overview of stock, sales and inquiries." },
    ],
  },
  {
    label: "Operations",
    items: [
      { label: "Vehicle Stock", path: "/vehicles", permission: "stock", description: "Vehicle stock records." },
      { label: "Stock Transfers", path: "/transfers", permission: "stock", description: "Inter-branch vehicle transfers." },
      { label: "Inquiries", path: "/inquiries", permission: "customers", description: "Leads and customer follow-ups." },
      { label: "Sales", path: "/sales", permission: "sales", description: "Invoices created from available stock." },
      { label: "Payments", path: "/payments", permission: "sales", description: "Advance, paid and remaining balances." },
      { label: "RC Management", path: "/rc", permission: "rc", description: "Registration certificate tracking." },
    ],
  },
  {
    label: "Purchasing",
    items: [
      { label: "Suppliers", path: "/suppliers", permission: "purchasing", description: "Outside vendors." },
      { label: "Purchases", path: "/purchases", permission: "purchasing", description: "Purchase orders and stock intake." },
    ],
  },
  {
    label: "Service",
    items: [
      { label: "Service Center", path: "/service-jobs", permission: "service", description: "Job cards, technicians and warranty." },
      { label: "Spare Parts", path: "/spare-parts", permission: "service", description: "Spare parts inventory." },
    ],
  },
  {
    label: "Team & Finance",
    items: [
      { label: "Employees", path: "/employees", permission: "employees", description: "Employee records and team access." },
      { label: "Expenses", path: "/expenses", permission: "expenses", description: "Daily and monthly operating costs." },
      { label: "Accounting", path: "/accounting", permission: "accounting", description: "Journal, ledger, P&L and balance sheet." },
    ],
  },
  {
    label: "Insights",
    items: [
      { label: "Reports", path: "/reports", permission: "reports", description: "Sales, stock, service and branch reports." },
      { label: "Activity Log", path: "/activity-log", permission: "settings", description: "Who did what, and when." },
    ],
  },
  {
    label: "Company Setup",
    items: [
      { label: "Branches", path: "/branches", permission: "branches", description: "Branch list and settings." },
      { label: "Settings", path: "/settings", permission: "settings", description: "Company information and notification rules." },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Profile", path: "/profile", permission: null, description: "Your account details." },
    ],
  },
];

export const LEGACY_APP_URL = "https://alfa.jagannathconstructionnepal.com";
