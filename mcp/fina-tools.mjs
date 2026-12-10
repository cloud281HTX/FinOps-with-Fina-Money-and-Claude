// Fina Money finance tools for the finops-portal MCP server.
// Read tools: accounts, cash position, transactions, P&L, customers, invoices, AR aging, deposit matching.
// Write tools (create_invoice, add_customer, add_transaction) run only when FINA_ALLOW_WRITES=1.
// Env: FINA_API_KEY (required), FINA_PROFILE_ID (Bedrock business profile id), HUDSON_FEE (default 5).

const API = "https://app.fina.money/api/resource";
const KEY = () => (process.env.FINA_API_KEY || "").trim();
const DEFAULT_PROFILE = () => process.env.FINA_PROFILE_ID && process.env.FINA_PROFILE_ID !== "default" ? process.env.FINA_PROFILE_ID : "mF9oNjzaJLbUtm";
export const allowWrites = () => process.env.FINA_ALLOW_WRITES === "1";
const HUDSON_FEE = Number(process.env.HUDSON_FEE || 5);

// ---------- FINA API ----------
async function fina(path, { method = "GET", body } = {}) {
  if (!KEY()) throw new Error("FINA_API_KEY is not set. Put FINA_API_KEY=... in the project .env file (or pass -e FINA_API_KEY=... to claude mcp add)");
  const res = await fetch(API + path, {
    method,
    headers: { "x-api-key": KEY(), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`FINA ${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { return text; }
}
const unwrap = (r) => (r && typeof r === "object" && "data" in r ? r.data : r);

async function getProfiles() { return unwrap(await fina("/account/balance")) || []; }
async function getTransactions(args) {
  const d = unwrap(await fina("/account/filtered_transactions", { method: "POST", body: args }));
  return Array.isArray(d) ? d : [];
}
async function getCategoryTree() { return unwrap(await fina("/categories")) || []; }
async function getInvoices(profile) { const d = unwrap(await fina(`/invoices/${profile}`)); return Array.isArray(d) ? d : (d?.invoices || []); }
async function getCustomers(profile) { const d = unwrap(await fina(`/customers/${profile}`)); return Array.isArray(d) ? d : (d?.customers || []); }

// ---------- helpers ----------
const num = (v) => Number(v ?? 0) || 0;
const r2 = (v) => Math.round(v * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);
const toDate = (v) => {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isNaN(n)) return new Date(n < 1e12 ? n * 1000 : n); // unix seconds or ms
  const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d;
};

// Flatten one plan's category tree into name -> {area, group}
function categoryIndex(tree, plan) {
  const idx = new Map();
  const p = tree.find((x) => x.plan === plan);
  if (!p) return idx;
  for (const [area, groups] of Object.entries(p.categories || {})) {
    const walk = (list, group) => {
      for (const c of list || []) {
        idx.set(String(c.name).toLowerCase(), { area, group: group || c.name, name: c.name });
        walk(c.categories, group || c.name);
      }
    };
    walk(groups, null);
  }
  return idx;
}

// Accounts belonging to a profile (matched by profile name, since balance has no profile id)
async function accountsFor(profileName) {
  const profiles = await getProfiles();
  const p = profiles.find((x) => String(x.name).toLowerCase() === String(profileName).toLowerCase());
  if (!p) throw new Error(`No FINA profile named "${profileName}". Profiles: ${profiles.map((x) => x.name).join(", ")}`);
  return p.accounts || [];
}

function invoiceTotal(inv) {
  if (inv.total != null) return num(inv.total);
  if (inv.amount != null) return num(inv.amount);
  return r2((inv.items || []).reduce((s, it) => s + num(it.quantity || 1) * num(it.unitPrice), 0));
}
function invoiceIsPaid(inv) {
  const s = String(inv.status || "").toLowerCase();
  return s === "paid" || inv.paid === true || num(inv.amountDue ?? inv.balance ?? 1) === 0 && s !== "";
}

// ---------- tools ----------
export const finaTools = {
  list_accounts: {
    description: "List every FINA profile (Bedrock, Personal- Shumit, a5, Fix Pro) with its bank, card and loan accounts and current balances.",
    inputSchema: { type: "object", properties: {} },
    run: async () => getProfiles(),
  },

  cash_position: {
    description: "Cash position for one profile: cash in bank accounts, owed on credit cards, and net. Default profile is Bedrock.",
    inputSchema: { type: "object", properties: { profile_name: { type: "string", default: "Bedrock" } } },
    run: async ({ profile_name = "Bedrock" }) => {
      const accts = await accountsFor(profile_name);
      const cash = accts.filter((a) => a.type === "depository");
      const cards = accts.filter((a) => a.type === "credit");
      const cashTotal = r2(cash.reduce((s, a) => s + num(a.balance), 0));
      const cardTotal = r2(cards.reduce((s, a) => s + num(a.balance), 0));
      return {
        profile: profile_name, as_of: today(),
        cash: cash.map((a) => ({ name: a.name, bank: a.institute, balance: num(a.balance), available: a.available })),
        credit_cards: cards.map((a) => ({ name: a.name, bank: a.institute, owed: num(a.balance) })),
        cash_total: cashTotal, cards_owed_total: cardTotal, net_cash_after_cards: r2(cashTotal - cardTotal),
      };
    },
  },

  transactions: {
    description: "Transactions between two dates (YYYY-MM-DD), optionally for one profile and/or a name search. Hidden ones are skipped.",
    inputSchema: {
      type: "object", required: ["start_date", "end_date"],
      properties: {
        start_date: { type: "string" }, end_date: { type: "string" },
        profile_name: { type: "string", description: "e.g. Bedrock. Leave empty for all profiles." },
        partial_name: { type: "string" }, categories: { type: "array", items: { type: "string" } },
      },
    },
    run: async ({ start_date, end_date, profile_name, partial_name, categories }) => {
      const body = { start_date, end_date };
      if (partial_name) body.partial_name = partial_name;
      if (categories?.length) body.categories = categories;
      let tx = await getTransactions(body);
      if (profile_name) {
        const ids = new Set((await accountsFor(profile_name)).map((a) => a.id));
        tx = tx.filter((t) => ids.has(t.account));
      }
      return tx.filter((t) => String(t.hidden) !== "true");
    },
  },

  profit_and_loss: {
    description: "Cash-basis profit and loss for a profile and date range, built from FINA transactions and that profile's category groups (Revenue, Cost of Goods Sold, Operating Expenses, Payroll...). Transfers and card payments are left out. Replaces the Xero P&L report.",
    inputSchema: {
      type: "object", required: ["start_date", "end_date"],
      properties: {
        start_date: { type: "string" }, end_date: { type: "string" },
        profile_name: { type: "string", default: "Bedrock" },
        profile_id: { type: "string", description: "FINA plan id for the category tree. Default is the Bedrock id." },
      },
    },
    run: async ({ start_date, end_date, profile_name = "Bedrock", profile_id = DEFAULT_PROFILE() }) => {
      const [accts, tree, tx] = await Promise.all([accountsFor(profile_name), getCategoryTree(), getTransactions({ start_date, end_date })]);
      const ids = new Set(accts.map((a) => a.id));
      const idx = categoryIndex(tree, profile_id);
      const lines = {}; const uncategorized = [];
      let income = 0, expense = 0;
      for (const t of tx) {
        if (!ids.has(t.account) || String(t.hidden) === "true" || String(t.pending) === "true") continue;
        const cat = idx.get(String(t.category || "").toLowerCase());
        const amt = num(t.amount);
        if (!cat) { uncategorized.push({ date: t.date?.slice(0, 10), name: t.name, amount: amt, category: t.category }); continue; }
        if (cat.area === "transfers" || ["assets", "liabilities", "equity"].includes(cat.area)) continue;
        const key = `${cat.area}|${cat.group}|${cat.name}`;
        lines[key] = r2((lines[key] || 0) + amt);
        if (cat.area === "income") income += amt; else if (cat.area === "expenses") expense += amt;
      }
      const sections = {};
      for (const [k, v] of Object.entries(lines)) {
        const [area, group, name] = k.split("|");
        ((sections[area] ||= {})[group] ||= {})[name] = v;
      }
      return {
        profile: profile_name, period: { start_date, end_date }, basis: "cash",
        total_income: r2(income), total_expenses: r2(expense), net_profit: r2(income + expense),
        sections, uncategorized_count: uncategorized.length, uncategorized: uncategorized.slice(0, 50),
        note: "Expenses are negative numbers. Uncategorized items need a category in FINA before the P&L is final.",
      };
    },
  },

  list_customers: {
    description: "Customers saved in a FINA business profile (default Bedrock).",
    inputSchema: { type: "object", properties: { profile_id: { type: "string" } } },
    run: async ({ profile_id = DEFAULT_PROFILE() }) => getCustomers(profile_id),
  },

  list_invoices: {
    description: "Invoices saved in a FINA business profile (default Bedrock).",
    inputSchema: { type: "object", properties: { profile_id: { type: "string" } } },
    run: async ({ profile_id = DEFAULT_PROFILE() }) => getInvoices(profile_id),
  },

  ar_aging: {
    description: "Accounts receivable aging from FINA invoices: open invoices bucketed Current, 1-30, 31-60, 61-90, 90+ days past due, with totals per customer.",
    inputSchema: { type: "object", properties: { profile_id: { type: "string" }, as_of: { type: "string" } } },
    run: async ({ profile_id = DEFAULT_PROFILE(), as_of = today() }) => {
      const inv = await getInvoices(profile_id);
      const asOf = new Date(as_of);
      const buckets = { current: 0, "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
      const byCustomer = {}; const open = [];
      for (const i of inv) {
        if (invoiceIsPaid(i)) continue;
        const total = num(i.amountDue ?? i.balance ?? invoiceTotal(i));
        const due = toDate(i.dueDate) || toDate(i.issueDate);
        const days = due ? Math.floor((asOf - due) / 86400000) : 0;
        const b = days <= 0 ? "current" : days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+";
        buckets[b] = r2(buckets[b] + total);
        const c = i.customerName || i.customer || "Unknown";
        byCustomer[c] = r2((byCustomer[c] || 0) + total);
        open.push({ invoice: i.invoiceNumber, customer: c, total, due: due?.toISOString().slice(0, 10), days_past_due: Math.max(days, 0), bucket: b });
      }
      return { as_of, total_open: r2(Object.values(buckets).reduce((s, v) => s + v, 0)), buckets, by_customer: byCustomer, open_invoices: open.sort((a, b) => b.days_past_due - a.days_past_due) };
    },
  },

  match_deposits: {
    description: "Match bank deposits to open invoices by amount (exact, or invoice minus the Hudson $5 management fee). Replaces Xero bank reconciliation suggestions. Read only: it proposes matches, it does not change anything.",
    inputSchema: {
      type: "object", required: ["start_date", "end_date"],
      properties: { start_date: { type: "string" }, end_date: { type: "string" }, profile_name: { type: "string", default: "Bedrock" }, profile_id: { type: "string" } },
    },
    run: async ({ start_date, end_date, profile_name = "Bedrock", profile_id = DEFAULT_PROFILE() }) => {
      const [accts, tx, inv] = await Promise.all([accountsFor(profile_name), getTransactions({ start_date, end_date }), getInvoices(profile_id)]);
      const cashIds = new Set(accts.filter((a) => a.type === "depository").map((a) => a.id));
      const deposits = tx.filter((t) => cashIds.has(t.account) && num(t.amount) > 0 && !/transfer|credit card payment/i.test(t.category || ""));
      const open = inv.filter((i) => !invoiceIsPaid(i)).map((i) => ({ ...i, _total: invoiceTotal(i), _used: false }));
      const matches = [], unmatched = [];
      for (const d of deposits) {
        const amt = r2(num(d.amount));
        const isHudson = /hudson/i.test(d.name || "");
        const hit = open.find((i) => !i._used && (r2(i._total) === amt || (isHudson && r2(i._total - HUDSON_FEE) === amt)));
        if (hit) {
          hit._used = true;
          matches.push({ deposit_date: d.date?.slice(0, 10), deposit: amt, from: d.name, invoice: hit.invoiceNumber, customer: hit.customerName, invoice_total: hit._total, hudson_fee_applied: r2(hit._total - amt) === HUDSON_FEE });
        } else unmatched.push({ date: d.date?.slice(0, 10), amount: amt, name: d.name, category: d.category });
      }
      return { matched: matches, unmatched_deposits: unmatched, still_open_invoices: open.filter((i) => !i._used).map((i) => ({ invoice: i.invoiceNumber, customer: i.customerName, total: i._total })) };
    },
  },

  add_customer: {
    description: "WRITE: add a customer to a FINA business profile. Only works when FINA_ALLOW_WRITES=1. Always show Shumit the details and get a yes first.",
    inputSchema: { type: "object", required: ["name", "email"], properties: { profile_id: { type: "string" }, name: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, address: { type: "string" }, notes: { type: "string" } } },
    write: true,
    run: async ({ profile_id = DEFAULT_PROFILE(), ...c }) => fina(`/customers/add/${profile_id}`, { method: "POST", body: c }),
  },

  create_invoice: {
    description: "WRITE: create an invoice in a FINA business profile. Customer must already exist. Dates as YYYY-MM-DD. Only works when FINA_ALLOW_WRITES=1. Always show Shumit the draft and get a yes first.",
    inputSchema: {
      type: "object", required: ["invoice_number", "customer_name", "issue_date", "due_date", "items"],
      properties: {
        profile_id: { type: "string" }, invoice_number: { type: "string" }, customer_name: { type: "string" },
        issue_date: { type: "string" }, due_date: { type: "string" },
        items: { type: "array", items: { type: "object", required: ["description", "unit_price"], properties: { description: { type: "string" }, quantity: { type: "number" }, unit_price: { type: "number" } } } },
      },
    },
    write: true,
    run: async ({ profile_id = DEFAULT_PROFILE(), invoice_number, customer_name, issue_date, due_date, items }) =>
      fina(`/invoices/add/${profile_id}`, {
        method: "POST",
        body: {
          invoiceNumber: invoice_number, customerName: customer_name,
          issueDate: Math.floor(new Date(issue_date).getTime() / 1000), dueDate: Math.floor(new Date(due_date).getTime() / 1000),
          items: items.map((it, n) => ({ id: String(n + 1), description: it.description, quantity: it.quantity ?? 1, unitPrice: it.unit_price })),
        },
      }),
  },

  add_transaction: {
    description: "WRITE: add a manual transaction (cash, Zelle not in a bank feed, owner loan, adjustment). Only works when FINA_ALLOW_WRITES=1.",
    inputSchema: { type: "object", required: ["account", "date", "name", "category", "amount"], properties: { account: { type: "string" }, date: { type: "string" }, name: { type: "string" }, category: { type: "string" }, amount: { type: "number" }, merchant: { type: "string" }, remark: { type: "string" }, tag: { type: "string" } } },
    write: true,
    run: async (t) => fina("/transactions/add", { method: "POST", body: t }),
  },
};

