// Local API client that keeps the original frontend working against the
// Express + MariaDB/MySQL backend (no Supabase dependency at runtime).

const TOKEN_KEY = "ag_access_token";
const USER_KEY = "ag_auth_user";

export let APP_CONFIG = {
  companyName: "Alfa Green",
  appName: "EV Showroom ERP",
  lowStockThreshold: 3,
  currency: "NPR",
  currencySymbol: "Rs. ",
};
export const configOk = true;

async function api(path, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(path, { ...options, headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { data: null, error: { message: json.error || json.message || `Request failed (${res.status})` }, raw: json };
    }
    return { data: json, error: null, raw: json };
  } catch (err) {
    return { data: null, error: { message: err.message || "Network error" } };
  }
}

function buildQuery(table) {
  const st = {
    table,
    op: "select",
    selectStr: null,
    filters: [],
    orders: [],
    limit: null,
    single: false,
    maybeSingle: false,
    payload: null,
    onConflict: null,
  };

  const builder = {
    select(cols = "*") { st.selectStr = cols; return builder; },
    insert(rows) { st.op = "insert"; st.payload = rows; return builder; },
    update(obj) { st.op = "update"; st.payload = obj; return builder; },
    delete() { st.op = "delete"; return builder; },
    upsert(rows, opts = {}) { st.op = "upsert"; st.payload = rows; st.onConflict = opts.onConflict || null; return builder; },
    eq(col, val) { st.filters.push({ col, op: "eq", val }); return builder; },
    neq(col, val) { st.filters.push({ col, op: "neq", val }); return builder; },
    is(col, val) { st.filters.push({ col, op: "is", val }); return builder; },
    in(col, arr) { st.filters.push({ col, op: "in", val: arr }); return builder; },
    gte(col, val) { st.filters.push({ col, op: "gte", val }); return builder; },
    lte(col, val) { st.filters.push({ col, op: "lte", val }); return builder; },
    gt(col, val) { st.filters.push({ col, op: "gt", val }); return builder; },
    lt(col, val) { st.filters.push({ col, op: "lt", val }); return builder; },
    order(col, opts = {}) { st.orders.push({ col, asc: opts.ascending !== false }); return builder; },
    limit(n) { st.limit = n; return builder; },
    single() { st.single = true; return builder; },
    maybeSingle() { st.maybeSingle = true; return builder; },

    async execute() {
      const body = { table: st.table, filters: st.filters };
      if (st.op === "select") {
        body.select = st.selectStr || "*";
        body.order = st.orders;
        if (st.limit) body.limit = st.limit;
        if (st.single) body.single = true;
        if (st.maybeSingle) body.maybeSingle = true;
      } else if (st.op === "insert") {
        body.insert = st.payload;
        if (st.selectStr) body.select = st.selectStr;
        if (st.single) body.single = true;
        if (st.maybeSingle) body.maybeSingle = true;
      } else if (st.op === "update") {
        body.update = st.payload;
        if (st.selectStr) body.select = st.selectStr;
        if (st.single) body.single = true;
        if (st.maybeSingle) body.maybeSingle = true;
      } else if (st.op === "delete") {
        body.del = true;
      } else if (st.op === "upsert") {
        body.upsert = st.payload;
        if (st.onConflict) body.onConflict = st.onConflict;
        if (st.single) body.single = true;
      }
      const r = await api("/api/query", { method: "POST", body: JSON.stringify(body) });
      if (r.error) return { data: null, error: r.error };
      const j = r.data;
      return { data: j.data, error: j.error || null };
    },
    then(resolve, reject) { return builder.execute().then(resolve, reject); },
    catch(reject) { return builder.execute().catch(reject); },
  };
  return builder;
}

export const sb = {
  from(table) { return buildQuery(table); },

  auth: {
    async signInWithPassword({ email, password }) {
      const r = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      if (r.error) return { data: { session: null, user: null }, error: r.error };
      const token = r.data?.data?.session?.access_token;
      const user = r.data?.user || r.data?.data?.session?.user;
      if (!token || !user) return { data: { session: null, user: null }, error: { message: "Invalid login response" } };
      const fullUser = {
        ...user,
        user_metadata: { name: user.full_name || user.email },
      };
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(fullUser));
      sessionStorage.setItem("ag_v2_session", token);
      return { data: { session: { access_token: token, user: fullUser }, user: fullUser }, error: null };
    },
    async signOut() {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      sessionStorage.removeItem("ag_v2_session");
      return { error: null };
    },
    async getSession() {
      const token = localStorage.getItem(TOKEN_KEY);
      const raw = localStorage.getItem(USER_KEY);
      if (!token || !raw) return { data: { session: null }, error: null };
      try {
        return { data: { session: { access_token: token, user: JSON.parse(raw) } }, error: null };
      } catch {
        return { data: { session: null }, error: null };
      }
    },
    async getUser() {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) return { data: { user: null }, error: { message: "Not authenticated" } };
      const r = await api("/api/auth/user", { method: "GET" });
      if (r.error) return { data: { user: null }, error: r.error };
      const stored = JSON.parse(localStorage.getItem(USER_KEY) || "{}");
      const user = { ...stored, ...(r.data?.data?.user || {}) };
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      return { data: { user }, error: null };
    },
    async resetPasswordForEmail(email) {
      const r = await api("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ email }) });
      return { data: null, error: r.error };
    },
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
  },

  storage: {
    from(bucket) {
      return {
        async upload(path, file, _opts) {
          const fd = new FormData();
          fd.append("bucket", bucket || "");
          fd.append("path", path);
          fd.append("file", file);
          const r = await api("/api/storage/upload", { method: "POST", body: fd });
          if (r.error) return { data: null, error: r.error };
          return { data: r.data?.data || null, error: null };
        },
        getPublicUrl(path) {
          const safe = String(path || "").replace(/\\/g, "_").replace(/[^a-zA-Z0-9._-]/g, "_");
          return { data: { publicUrl: `/uploads/${safe}` } };
        },
      };
    },
  },

  functions: {
    async invoke(name, opts = {}) {
      const routeMap = {
        "create-staff-account": "/api/create-staff-account",
        "reset-staff-password": "/api/reset-staff-password",
        "create-sale": "/api/create-sale",
        "create-backup": "/api/create-backup",
        "log-activity": "/api/log-activity",
      };
      const path = routeMap[name] || `/api/${name}`;
      const r = await api(path, { method: "POST", body: JSON.stringify(opts.body || {}) });
      if (r.error) return { data: r.raw || null, error: { message: r.error.message } };
      return { data: r.data, error: null };
    },
  },

  async rpc(name, params = {}) {
    const r = await api("/api/rpc", { method: "POST", body: JSON.stringify({ name, params }) });
    if (r.error) return { data: null, error: r.error };
    return { data: r.data?.data ?? null, error: r.data?.error || null };
  },
};

export const clientReady = (async () => {
  try {
    const res = await fetch("/api/config");
    if (res.ok) {
      const cfg = await res.json();
      if (cfg?.appConfig) APP_CONFIG = { ...APP_CONFIG, ...cfg.appConfig };
    }
  } catch { /* keep defaults */ }
  return true;
})();
