export type Dialect = "postgres" | "mysql" | "sqlite";
export type ColType = "number" | "text" | "date" | "boolean";
export interface Column { name: string; type: ColType; pk?: boolean; fk?: string }
export interface Table { name: string; columns: Column[] }
export interface Join { id: string; table: string; type: "INNER" | "LEFT" | "RIGHT"; left: string; right: string }
export interface Filter { id: string; column: string; op: string; value: string; value2: string; connector: "AND" | "OR" }
export interface Aggregate { id: string; fn: "COUNT" | "SUM" | "AVG" | "MIN" | "MAX"; column: string; alias: string }
export interface Order { id: string; column: string; dir: "ASC" | "DESC" }
export interface QueryState {
  dataset: string; from: string; selected: string[]; joins: Join[]; filters: Filter[];
  groupBy: string[]; aggregates: Aggregate[]; having: string; orders: Order[];
  limit: number; offset: number; distinct: boolean; dialect: Dialect;
}

const c = (name: string, type: ColType, extra?: Partial<Column>): Column => ({ name, type, ...extra });

export const DATASETS: Record<string, { label: string; tables: Table[] }> = {
  ecommerce: {
    label: "🛒 E-commerce",
    tables: [
      { name: "users", columns: [c("id","number",{pk:true}), c("name","text"), c("email","text"), c("country","text"), c("created_at","date")] },
      { name: "categories", columns: [c("id","number",{pk:true}), c("name","text")] },
      { name: "products", columns: [c("id","number",{pk:true}), c("name","text"), c("price","number"), c("stock","number"), c("category_id","number",{fk:"categories.id"})] },
      { name: "orders", columns: [c("id","number",{pk:true}), c("user_id","number",{fk:"users.id"}), c("status","text"), c("total","number"), c("created_at","date")] },
      { name: "order_items", columns: [c("id","number",{pk:true}), c("order_id","number",{fk:"orders.id"}), c("product_id","number",{fk:"products.id"}), c("quantity","number"), c("unit_price","number")] },
    ],
  },
  blog: {
    label: "✍️ Blog / CMS",
    tables: [
      { name: "authors", columns: [c("id","number",{pk:true}), c("name","text"), c("email","text"), c("joined_at","date")] },
      { name: "posts", columns: [c("id","number",{pk:true}), c("author_id","number",{fk:"authors.id"}), c("title","text"), c("status","text"), c("views","number"), c("published_at","date")] },
      { name: "comments", columns: [c("id","number",{pk:true}), c("post_id","number",{fk:"posts.id"}), c("author_name","text"), c("body","text"), c("created_at","date")] },
      { name: "tags", columns: [c("id","number",{pk:true}), c("name","text")] },
      { name: "post_tags", columns: [c("post_id","number",{fk:"posts.id"}), c("tag_id","number",{fk:"tags.id"})] },
    ],
  },
  saas: {
    label: "☁️ SaaS / Billing",
    tables: [
      { name: "organizations", columns: [c("id","number",{pk:true}), c("name","text"), c("plan","text"), c("created_at","date")] },
      { name: "members", columns: [c("id","number",{pk:true}), c("organization_id","number",{fk:"organizations.id"}), c("email","text"), c("role","text"), c("last_active_at","date")] },
      { name: "subscriptions", columns: [c("id","number",{pk:true}), c("organization_id","number",{fk:"organizations.id"}), c("status","text"), c("monthly_price","number"), c("started_at","date")] },
      { name: "invoices", columns: [c("id","number",{pk:true}), c("organization_id","number",{fk:"organizations.id"}), c("amount","number"), c("paid","boolean"), c("due_at","date")] },
    ],
  },
};

export const OPERATORS = ["=","!=" ,">",">=","<","<=","LIKE","ILIKE","IN","NOT IN","BETWEEN","IS NULL","IS NOT NULL"] as const;

let seq = 0;
export const uid = () => `id${Date.now().toString(36)}${(seq++).toString(36)}`;

export function defaultState(): QueryState {
  return {
    dataset: "ecommerce", from: "orders",
    selected: ["users.name", "users.country"],
    joins: [{ id: "j1", table: "users", type: "INNER", left: "orders.user_id", right: "users.id" }],
    filters: [{ id: "f1", column: "orders.status", op: "=", value: "completed", value2: "", connector: "AND" }],
    groupBy: ["users.name", "users.country"],
    aggregates: [
      { id: "a1", fn: "COUNT", column: "orders.id", alias: "order_count" },
      { id: "a2", fn: "SUM", column: "orders.total", alias: "total_spent" },
    ],
    having: "COUNT(orders.id) >= 3",
    orders: [{ id: "o1", column: "total_spent", dir: "DESC" }],
    limit: 10, offset: 0, distinct: false, dialect: "postgres",
  };
}

export function tablesOf(s: QueryState): Table[] { return DATASETS[s.dataset]?.tables ?? []; }
export function activeTables(s: QueryState): string[] { return [s.from, ...s.joins.map(j => j.table)]; }
export function columnType(s: QueryState, ref: string): ColType {
  const [t, col] = ref.split(".");
  return tablesOf(s).find(x => x.name === t)?.columns.find(x => x.name === col)?.type ?? "text";
}
export function allColumns(s: QueryState, onlyActive = true): string[] {
  const names = onlyActive ? activeTables(s) : tablesOf(s).map(t => t.name);
  return tablesOf(s).filter(t => names.includes(t.name)).flatMap(t => t.columns.map(col => `${t.name}.${col.name}`));
}
/** Suggest a join condition from foreign keys between the new table and active tables. */
export function suggestJoin(s: QueryState, table: string): { left: string; right: string } {
  const tables = tablesOf(s);
  const active = activeTables(s);
  const t = tables.find(x => x.name === table);
  for (const col of t?.columns ?? []) {
    if (col.fk && active.includes(col.fk.split(".")[0])) return { left: `${table}.${col.name}`, right: col.fk };
  }
  for (const at of tables.filter(x => active.includes(x.name))) {
    for (const col of at.columns) {
      if (col.fk && col.fk.split(".")[0] === table) return { left: `${at.name}.${col.name}`, right: col.fk };
    }
  }
  const first = allColumns(s)[0] ?? `${s.from}.id`;
  return { left: first, right: `${table}.id` };
}

const q = (dialect: Dialect, ref: string) => {
  if (!ref.includes(".")) return dialect === "mysql" ? `\`${ref}\`` : `"${ref}"`;
  const [t, col] = ref.split(".");
  return dialect === "mysql" ? `\`${t}\`.\`${col}\`` : `"${t}"."${col}"`;
};
const esc = (v: string) => `'${v.replace(/'/g, "''")}'`;

export function literal(s: QueryState, ref: string, raw: string): string {
  const type = columnType(s, ref);
  const v = raw.trim();
  if (type === "number" && /^-?\d+(\.\d+)?$/.test(v)) return v;
  if (type === "boolean") return /^(true|1|yes)$/i.test(v) ? (s.dialect === "sqlite" ? "1" : "TRUE") : (s.dialect === "sqlite" ? "0" : "FALSE");
  return esc(v);
}

function filterSql(s: QueryState, f: Filter, params?: string[]): string {
  const col = q(s.dialect, f.column);
  const val = (raw: string) => { if (params) { params.push(raw.trim()); return s.dialect === "postgres" ? `$${params.length}` : "?"; } return literal(s, f.column, raw); };
  switch (f.op) {
    case "IS NULL": case "IS NOT NULL": return `${col} ${f.op}`;
    case "IN": case "NOT IN": {
      const items = f.value.split(",").map(x => x.trim()).filter(Boolean);
      return `${col} ${f.op} (${items.map(val).join(", ") || "NULL"})`;
    }
    case "BETWEEN": return `${col} BETWEEN ${val(f.value)} AND ${val(f.value2)}`;
    case "LIKE": case "ILIKE": {
      const op = f.op === "ILIKE" && s.dialect !== "postgres" ? "LIKE" : f.op;
      if (params) { params.push(`%${f.value.trim()}%`); return `${col} ${op} ${s.dialect === "postgres" ? `$${params.length}` : "?"}`; }
      return `${col} ${op} ${esc(`%${f.value.trim()}%`)}`;
    }
    default: return `${col} ${f.op} ${val(f.value)}`;
  }
}

export function buildSql(s: QueryState, parameterized = false): { sql: string; params: string[] } {
  const params: string[] = [];
  const cols = s.selected.map(r => `  ${q(s.dialect, r)}`);
  const aggs = s.aggregates.map(a => `  ${a.fn}(${a.column === "*" ? "*" : q(s.dialect, a.column)}) AS ${q(s.dialect, a.alias || a.fn.toLowerCase())}`);
  const selectList = [...cols, ...aggs];
  const lines: string[] = [];
  lines.push(`SELECT${s.distinct ? " DISTINCT" : ""}`);
  lines.push(selectList.length ? selectList.join(",\n") : "  *");
  lines.push(`FROM ${q(s.dialect, s.from)}`);
  for (const j of s.joins) lines.push(`${j.type} JOIN ${q(s.dialect, j.table)} ON ${q(s.dialect, j.left)} = ${q(s.dialect, j.right)}`);
  const usable = s.filters.filter(f => f.column && (f.op.startsWith("IS") || f.value.trim() !== ""));
  if (usable.length) {
    lines.push("WHERE " + usable.map((f, i) => (i === 0 ? "" : `${f.connector} `) + filterSql(s, f, parameterized ? params : undefined)).join("\n  "));
  }
  if (s.groupBy.length) lines.push(`GROUP BY ${s.groupBy.map(r => q(s.dialect, r)).join(", ")}`);
  if (s.having.trim()) lines.push(`HAVING ${s.having.trim()}`);
  if (s.orders.length) lines.push(`ORDER BY ${s.orders.map(o => `${o.column.includes(".") ? q(s.dialect, o.column) : q(s.dialect, o.column)} ${o.dir}`).join(", ")}`);
  if (s.limit > 0) lines.push(`LIMIT ${Math.floor(s.limit)}`);
  if (s.offset > 0) lines.push(`OFFSET ${Math.floor(s.offset)}`);
  return { sql: lines.join("\n") + ";", params };
}

export function validate(s: QueryState): string[] {
  const w: string[] = [];
  const active = activeTables(s);
  if (!s.selected.length && !s.aggregates.length) w.push("No columns selected — the query uses SELECT *, which is slow and brittle in production.");
  for (const ref of [...s.selected, ...s.groupBy]) if (!active.includes(ref.split(".")[0])) w.push(`“${ref}” belongs to a table that is not joined — add a JOIN or remove it.`);
  for (const f of s.filters) {
    if (!f.op.startsWith("IS") && !f.value.trim()) w.push(`Filter on ${f.column} has no value, so it is left out of the SQL.`);
    if (f.op === "BETWEEN" && !f.value2.trim()) w.push(`BETWEEN filter on ${f.column} needs a second value.`);
    if (columnType(s, f.column) === "number" && f.value.trim() && !["IN","NOT IN"].includes(f.op) && !/^-?\d+(\.\d+)?$/.test(f.value.trim()))
      w.push(`“${f.value}” is not a number but ${f.column} is numeric — it will be quoted as text.`);
  }
  if (s.aggregates.length && !s.groupBy.length && s.selected.length)
    w.push("You mix plain columns with aggregates but have no GROUP BY — most databases will reject this.");
  if (s.groupBy.length) {
    const missing = s.selected.filter(r => !s.groupBy.includes(r));
    if (missing.length) w.push(`Selected column(s) ${missing.join(", ")} are not in GROUP BY — add them or aggregate them.`);
  }
  if (s.having.trim() && !s.groupBy.length && !s.aggregates.length) w.push("HAVING without GROUP BY/aggregates usually belongs in WHERE instead.");
  if (s.limit <= 0) w.push("No LIMIT — on a big table this can return millions of rows. Consider adding one.");
  if (s.joins.some(j => j.type === "RIGHT")) w.push("RIGHT JOINs are hard to read — most teams rewrite them as LEFT JOINs by swapping table order.");
  return [...new Set(w)];
}

export function explain(s: QueryState): string[] {
  const out: string[] = [];
  const what = [...s.selected, ...s.aggregates.map(a => `${a.fn.toLowerCase()} of ${a.column} as “${a.alias}”`)];
  out.push(`Read ${what.length ? what.join(", ") : "every column"} from the ${s.from} table${s.distinct ? ", removing duplicate rows" : ""}.`);
  for (const j of s.joins) out.push(`${j.type === "INNER" ? "Keep only rows that also match" : j.type === "LEFT" ? "Attach matching rows from" : "Attach rows from"} ${j.table} where ${j.left} equals ${j.right}${j.type === "LEFT" ? " (rows without a match are kept, with NULLs)" : ""}.`);
  const usable = s.filters.filter(f => f.op.startsWith("IS") || f.value.trim());
  if (usable.length) out.push(`Keep only rows where ${usable.map((f, i) => `${i ? f.connector.toLowerCase() + " " : ""}${f.column} ${f.op.toLowerCase()} ${f.op.startsWith("IS") ? "" : f.value}${f.op === "BETWEEN" ? " and " + f.value2 : ""}`).join(" ")}.`);
  if (s.groupBy.length) out.push(`Group the remaining rows by ${s.groupBy.join(", ")} so aggregates are calculated per group.`);
  if (s.having.trim()) out.push(`After grouping, keep only groups where ${s.having.trim()}.`);
  if (s.orders.length) out.push(`Sort by ${s.orders.map(o => `${o.column} ${o.dir === "DESC" ? "highest first" : "lowest first"}`).join(", then ")}.`);
  if (s.limit > 0) out.push(`Return at most ${s.limit} row${s.limit === 1 ? "" : "s"}${s.offset > 0 ? `, skipping the first ${s.offset}` : ""}.`);
  return out;
}

export interface Preset { name: string; blurb: string; make: () => QueryState }
export const PRESETS: Preset[] = [
  { name: "🏆 Top customers", blurb: "Who spends the most?", make: () => defaultState() },
  {
    name: "📦 Low-stock products", blurb: "What needs reordering?",
    make: () => ({ ...defaultState(), from: "products", selected: ["products.name", "products.stock", "categories.name"],
      joins: [{ id: uid(), table: "categories", type: "LEFT", left: "products.category_id", right: "categories.id" }],
      filters: [{ id: uid(), column: "products.stock", op: "<", value: "10", value2: "", connector: "AND" }],
      groupBy: [], aggregates: [], having: "", orders: [{ id: uid(), column: "products.stock", dir: "ASC" }], limit: 50 }),
  },
  {
    name: "💸 Unpaid invoices", blurb: "Who owes us money?",
    make: () => ({ ...defaultState(), dataset: "saas", from: "invoices", selected: ["organizations.name", "invoices.amount", "invoices.due_at"],
      joins: [{ id: uid(), table: "organizations", type: "INNER", left: "invoices.organization_id", right: "organizations.id" }],
      filters: [{ id: uid(), column: "invoices.paid", op: "=", value: "false", value2: "", connector: "AND" }],
      groupBy: [], aggregates: [], having: "", orders: [{ id: uid(), column: "invoices.due_at", dir: "ASC" }], limit: 100 }),
  },
  {
    name: "🔥 Most-viewed posts", blurb: "Published hits only",
    make: () => ({ ...defaultState(), dataset: "blog", from: "posts", selected: ["posts.title", "authors.name", "posts.views"],
      joins: [{ id: uid(), table: "authors", type: "INNER", left: "posts.author_id", right: "authors.id" }],
      filters: [{ id: uid(), column: "posts.status", op: "=", value: "published", value2: "", connector: "AND" }],
      groupBy: [], aggregates: [], having: "", orders: [{ id: uid(), column: "posts.views", dir: "DESC" }], limit: 10 }),
  },
  {
    name: "🌍 Users by country", blurb: "Simple GROUP BY",
    make: () => ({ ...defaultState(), from: "users", selected: ["users.country"], joins: [], filters: [],
      groupBy: ["users.country"], aggregates: [{ id: uid(), fn: "COUNT", column: "*", alias: "user_count" }],
      having: "", orders: [{ id: uid(), column: "user_count", dir: "DESC" }], limit: 20 }),
  },
];
