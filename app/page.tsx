"use client";
import { useEffect, useMemo, useState } from "react";
import {
  DATASETS, OPERATORS, PRESETS, QueryState, Dialect, defaultState, tablesOf, activeTables,
  allColumns, suggestJoin, buildSql, validate, explain, uid,
} from "../lib/query";

const LS_KEY = "queryforge-state-v1";
const LS_SAVED = "queryforge-saved-v1";
interface Saved { name: string; state: QueryState }

const inputCls = "rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-cyan-400";
const btnCls = "rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-sm font-medium transition";
const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-1 text-xs font-mono transition ${on ? "bg-cyan-500/20 border-cyan-400 text-cyan-200" : "bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500"}`;

function Section({ title, hint, children, action }: { title: string; hint?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-slate-100">{title}</h2>
          {hint && <p className="text-xs text-slate-400">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function highlight(sql: string) {
  const parts = sql.split(/(\bSELECT\b|\bDISTINCT\b|\bFROM\b|\bINNER JOIN\b|\bLEFT JOIN\b|\bRIGHT JOIN\b|\bON\b|\bWHERE\b|\bAND\b|\bOR\b|\bGROUP BY\b|\bHAVING\b|\bORDER BY\b|\bLIMIT\b|\bOFFSET\b|\bAS\b|\bCOUNT\b|\bSUM\b|\bAVG\b|\bMIN\b|\bMAX\b|\bIN\b|\bNOT IN\b|\bBETWEEN\b|\bIS NULL\b|\bIS NOT NULL\b|\bLIKE\b|\bILIKE\b|\bASC\b|\bDESC\b|'[^']*'|\$\d+|\?)/g);
  return parts.map((p, i) => {
    if (/^'/.test(p)) return <span key={i} className="text-amber-300">{p}</span>;
    if (/^\$\d+$|^\?$/.test(p)) return <span key={i} className="text-fuchsia-300 font-bold">{p}</span>;
    if (/^[A-Z][A-Z ]+$/.test(p)) return <span key={i} className="text-cyan-300 font-semibold">{p}</span>;
    return <span key={i}>{p}</span>;
  });
}

export default function Home() {
  const [s, setS] = useState<QueryState>(defaultState);
  const [loaded, setLoaded] = useState(false);
  const [parameterized, setParameterized] = useState(false);
  const [copied, setCopied] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const [saveName, setSaveName] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) setS({ ...defaultState(), ...JSON.parse(raw) });
      const sv = localStorage.getItem(LS_SAVED);
      if (sv) setSaved(JSON.parse(sv));
    } catch { /* fresh start */ }
    setLoaded(true);
  }, []);
  useEffect(() => { if (loaded) localStorage.setItem(LS_KEY, JSON.stringify(s)); }, [s, loaded]);

  const upd = (patch: Partial<QueryState>) => setS(prev => ({ ...prev, ...patch }));
  const { sql, params } = useMemo(() => buildSql(s, parameterized), [s, parameterized]);
  const warnings = useMemo(() => validate(s), [s]);
  const steps = useMemo(() => explain(s), [s]);
  const tables = tablesOf(s);
  const active = activeTables(s);
  const cols = allColumns(s);
  const orderOptions = [...cols, ...s.aggregates.map(a => a.alias).filter(Boolean)];

  const toggleIn = (key: "selected" | "groupBy", ref: string) =>
    upd({ [key]: s[key].includes(ref) ? s[key].filter(x => x !== ref) : [...s[key], ref] } as Partial<QueryState>);

  const copy = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(""), 1800); }
    catch { setCopied("Copy failed — select the SQL manually"); }
  };
  const download = () => {
    const blob = new Blob([sql + "\n"], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "query.sql"; a.click();
    URL.revokeObjectURL(a.href);
  };
  const saveQuery = () => {
    const name = saveName.trim() || `Query ${saved.length + 1}`;
    const next = [...saved.filter(x => x.name !== name), { name, state: s }];
    setSaved(next); localStorage.setItem(LS_SAVED, JSON.stringify(next)); setSaveName("");
  };

  const switchDataset = (dataset: string) => {
    const first = DATASETS[dataset].tables[0].name;
    setS({ ...defaultState(), dataset, from: first, selected: [`${first}.id`], joins: [], filters: [], groupBy: [], aggregates: [], having: "", orders: [], dialect: s.dialect });
  };
  const switchFrom = (from: string) => {
    const keep = (refs: string[]) => refs.filter(r => r.startsWith(from + ".") || s.joins.some(j => j.table === r.split(".")[0]));
    upd({ from, selected: keep(s.selected), groupBy: keep(s.groupBy) });
  };
  const addJoin = (table: string) => {
    if (!table || active.includes(table)) return;
    const { left, right } = suggestJoin(s, table);
    upd({ joins: [...s.joins, { id: uid(), table, type: "INNER", left, right }] });
  };
  const removeJoin = (id: string) => {
    const j = s.joins.find(x => x.id === id);
    if (!j) return;
    const gone = (r: string) => r.startsWith(j.table + ".");
    upd({
      joins: s.joins.filter(x => x.id !== id),
      selected: s.selected.filter(r => !gone(r)), groupBy: s.groupBy.filter(r => !gone(r)),
      filters: s.filters.filter(f => !gone(f.column)), orders: s.orders.filter(o => !gone(o.column)),
      aggregates: s.aggregates.filter(a => !gone(a.column)),
    });
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <header className="mb-6 text-center">
        <div className="text-5xl">🧩</div>
        <h1 className="mt-2 text-4xl font-extrabold tracking-tight">Query<span className="text-cyan-400">Forge</span></h1>
        <p className="mx-auto mt-2 max-w-2xl text-slate-300">
          Build SQL visually — pick tables, joins, filters and grouping, and get clean,
          production-ready SQL for PostgreSQL, MySQL or SQLite. Plus a plain-English
          explanation and a parameterized version that is safe from SQL injection.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {PRESETS.map(p => (
            <button key={p.name} className={btnCls} title={p.blurb} onClick={() => setS({ ...p.make(), dialect: s.dialect })}>{p.name}</button>
          ))}
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_460px]">
        <div className="space-y-5">
          <Section title="1 · Schema & main table" hint="Sample schemas with real foreign keys — joins are suggested automatically.">
            <div className="flex flex-wrap items-center gap-2">
              {Object.entries(DATASETS).map(([key, d]) => (
                <button key={key} onClick={() => switchDataset(key)} className={chip(s.dataset === key)}>{d.label}</button>
              ))}
              <span className="mx-1 text-slate-500">FROM</span>
              <select aria-label="Main table" className={inputCls} value={s.from} onChange={e => switchFrom(e.target.value)}>
                {tables.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
              </select>
              <label className="ml-2 flex items-center gap-1.5 text-sm text-slate-300">
                <input type="checkbox" checked={s.distinct} onChange={e => upd({ distinct: e.target.checked })} className="accent-cyan-400" />
                DISTINCT
              </label>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {tables.map(t => (
                <div key={t.name} className={`rounded-xl border p-3 ${active.includes(t.name) ? "border-cyan-500/50 bg-cyan-500/5" : "border-slate-800 bg-slate-900"}`}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-mono text-sm font-bold text-slate-100">{t.name}</span>
                    {t.name === s.from
                      ? <span className="text-[11px] font-semibold text-cyan-300">FROM</span>
                      : active.includes(t.name)
                        ? <span className="text-[11px] font-semibold text-emerald-300">JOINED</span>
                        : <button className="text-[11px] font-semibold text-cyan-300 hover:underline" onClick={() => addJoin(t.name)}>+ JOIN</button>}
                  </div>
                  <ul className="space-y-0.5 font-mono text-xs text-slate-400">
                    {t.columns.map(col => (
                      <li key={col.name}>{col.pk ? "🔑 " : col.fk ? "🔗 " : "· "}{col.name} <span className="text-slate-600">{col.type}{col.fk ? ` → ${col.fk}` : ""}</span></li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Section>

          {s.joins.length > 0 && (
            <Section title="2 · Joins" hint="INNER keeps matches only · LEFT keeps every row from the left side.">
              <div className="space-y-2">
                {s.joins.map(j => (
                  <div key={j.id} className="flex flex-wrap items-center gap-2">
                    <select aria-label="Join type" className={inputCls} value={j.type}
                      onChange={e => upd({ joins: s.joins.map(x => x.id === j.id ? { ...x, type: e.target.value as typeof j.type } : x) })}>
                      <option>INNER</option><option>LEFT</option><option>RIGHT</option>
                    </select>
                    <span className="font-mono text-sm font-bold">{j.table}</span>
                    <span className="text-slate-500">ON</span>
                    <select aria-label="Join left column" className={`${inputCls} font-mono`} value={j.left}
                      onChange={e => upd({ joins: s.joins.map(x => x.id === j.id ? { ...x, left: e.target.value } : x) })}>
                      {allColumns(s, false).map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                    <span className="text-slate-500">=</span>
                    <select aria-label="Join right column" className={`${inputCls} font-mono`} value={j.right}
                      onChange={e => upd({ joins: s.joins.map(x => x.id === j.id ? { ...x, right: e.target.value } : x) })}>
                      {allColumns(s, false).map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                    <button className="text-sm text-rose-300 hover:underline" onClick={() => removeJoin(j.id)}>remove</button>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section title="3 · Columns to show" hint="Click to toggle. Nothing selected = SELECT *.">
            <div className="flex flex-wrap gap-1.5">
              {cols.map(r => <button key={r} className={chip(s.selected.includes(r))} onClick={() => toggleIn("selected", r)}>{r}</button>)}
            </div>
          </Section>

          <Section title="4 · Filters (WHERE)" hint="Values are quoted/escaped for you. IN takes a comma list."
            action={<button className={btnCls} onClick={() => upd({ filters: [...s.filters, { id: uid(), column: cols[0] ?? `${s.from}.id`, op: "=", value: "", value2: "", connector: "AND" }] })}>+ Add filter</button>}>
            {s.filters.length === 0 && <p className="text-sm text-slate-500">No filters — every row matches.</p>}
            <div className="space-y-2">
              {s.filters.map((f, i) => (
                <div key={f.id} className="flex flex-wrap items-center gap-2">
                  {i > 0 ? (
                    <select aria-label="Connector" className={inputCls} value={f.connector}
                      onChange={e => upd({ filters: s.filters.map(x => x.id === f.id ? { ...x, connector: e.target.value as "AND" | "OR" } : x) })}>
                      <option>AND</option><option>OR</option>
                    </select>
                  ) : <span className="w-[68px] text-center text-xs font-bold text-slate-500">WHERE</span>}
                  <select aria-label="Filter column" className={`${inputCls} font-mono`} value={f.column}
                    onChange={e => upd({ filters: s.filters.map(x => x.id === f.id ? { ...x, column: e.target.value } : x) })}>
                    {cols.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <select aria-label="Operator" className={inputCls} value={f.op}
                    onChange={e => upd({ filters: s.filters.map(x => x.id === f.id ? { ...x, op: e.target.value } : x) })}>
                    {OPERATORS.map(op => <option key={op} value={op}>{op}</option>)}
                  </select>
                  {!f.op.startsWith("IS") && (
                    <input aria-label="Filter value" className={`${inputCls} w-36`} placeholder={f.op.includes("IN") ? "a, b, c" : "value"} value={f.value}
                      onChange={e => upd({ filters: s.filters.map(x => x.id === f.id ? { ...x, value: e.target.value } : x) })} />
                  )}
                  {f.op === "BETWEEN" && (
                    <>
                      <span className="text-slate-500">and</span>
                      <input aria-label="Second value" className={`${inputCls} w-28`} placeholder="value 2" value={f.value2}
                        onChange={e => upd({ filters: s.filters.map(x => x.id === f.id ? { ...x, value2: e.target.value } : x) })} />
                    </>
                  )}
                  <button className="text-sm text-rose-300 hover:underline" onClick={() => upd({ filters: s.filters.filter(x => x.id !== f.id) })}>remove</button>
                </div>
              ))}
            </div>
          </Section>

          <Section title="5 · Grouping & aggregates" hint="COUNT / SUM / AVG / MIN / MAX per group, with an optional HAVING.">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Group by</p>
            <div className="flex flex-wrap gap-1.5">
              {cols.map(r => <button key={r} className={chip(s.groupBy.includes(r))} onClick={() => toggleIn("groupBy", r)}>{r}</button>)}
            </div>
            <div className="mt-3 space-y-2">
              {s.aggregates.map(a => (
                <div key={a.id} className="flex flex-wrap items-center gap-2">
                  <select aria-label="Aggregate function" className={inputCls} value={a.fn}
                    onChange={e => upd({ aggregates: s.aggregates.map(x => x.id === a.id ? { ...x, fn: e.target.value as typeof a.fn } : x) })}>
                    {["COUNT","SUM","AVG","MIN","MAX"].map(fn => <option key={fn}>{fn}</option>)}
                  </select>
                  <select aria-label="Aggregate column" className={`${inputCls} font-mono`} value={a.column}
                    onChange={e => upd({ aggregates: s.aggregates.map(x => x.id === a.id ? { ...x, column: e.target.value } : x) })}>
                    <option value="*">*</option>
                    {cols.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <span className="text-slate-500">AS</span>
                  <input aria-label="Alias" className={`${inputCls} w-36 font-mono`} value={a.alias}
                    onChange={e => upd({ aggregates: s.aggregates.map(x => x.id === a.id ? { ...x, alias: e.target.value.replace(/[^a-zA-Z0-9_]/g, "_") } : x) })} />
                  <button className="text-sm text-rose-300 hover:underline" onClick={() => upd({ aggregates: s.aggregates.filter(x => x.id !== a.id) })}>remove</button>
                </div>
              ))}
              <button className={btnCls} onClick={() => upd({ aggregates: [...s.aggregates, { id: uid(), fn: "COUNT", column: "*", alias: `count_${s.aggregates.length + 1}` }] })}>+ Add aggregate</button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-300">HAVING</span>
              <input aria-label="Having condition" className={`${inputCls} min-w-[260px] flex-1 font-mono`} placeholder="e.g. COUNT(orders.id) >= 3" value={s.having}
                onChange={e => upd({ having: e.target.value })} />
            </div>
          </Section>

          <Section title="6 · Sorting & paging"
            action={<button className={btnCls} onClick={() => upd({ orders: [...s.orders, { id: uid(), column: orderOptions[0] ?? `${s.from}.id`, dir: "ASC" }] })}>+ Add sort</button>}>
            <div className="space-y-2">
              {s.orders.map(o => (
                <div key={o.id} className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-slate-400">ORDER BY</span>
                  <select aria-label="Sort column" className={`${inputCls} font-mono`} value={o.column}
                    onChange={e => upd({ orders: s.orders.map(x => x.id === o.id ? { ...x, column: e.target.value } : x) })}>
                    {orderOptions.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <select aria-label="Sort direction" className={inputCls} value={o.dir}
                    onChange={e => upd({ orders: s.orders.map(x => x.id === o.id ? { ...x, dir: e.target.value as "ASC" | "DESC" } : x) })}>
                    <option value="ASC">ASC ↑</option><option value="DESC">DESC ↓</option>
                  </select>
                  <button className="text-sm text-rose-300 hover:underline" onClick={() => upd({ orders: s.orders.filter(x => x.id !== o.id) })}>remove</button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-300">
              <label className="flex items-center gap-2">LIMIT
                <input aria-label="Limit" type="number" min={0} className={`${inputCls} w-24`} value={s.limit}
                  onChange={e => upd({ limit: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
              <label className="flex items-center gap-2">OFFSET
                <input aria-label="Offset" type="number" min={0} className={`${inputCls} w-24`} value={s.offset}
                  onChange={e => upd({ offset: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
              <span className="text-xs text-slate-500">0 = no limit / no offset</span>
            </div>
          </Section>
        </div>

        <div className="space-y-5 lg:sticky lg:top-4 lg:self-start">
          <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/80 px-4 py-3">
              {(["postgres","mysql","sqlite"] as Dialect[]).map(d => (
                <button key={d} onClick={() => upd({ dialect: d })} className={chip(s.dialect === d)}>
                  {d === "postgres" ? "PostgreSQL" : d === "mysql" ? "MySQL" : "SQLite"}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-300" title="Replace values with $1 / ? placeholders — the safe way to run user input">
                <input type="checkbox" checked={parameterized} onChange={e => setParameterized(e.target.checked)} className="accent-fuchsia-400" />
                Parameterized 🛡️
              </label>
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-slate-200">{highlight(sql)}</pre>
            {parameterized && (
              <div className="border-t border-slate-800 px-4 py-3 text-xs text-slate-300">
                <span className="font-semibold text-fuchsia-300">Parameters:</span>{" "}
                {params.length ? params.map((p, i) => <code key={i} className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono">{s.dialect === "postgres" ? `$${i + 1}` : `#${i + 1}`} = {JSON.stringify(p)}</code>) : "none — no filter values to bind."}
                <p className="mt-1 text-slate-500">Pass these separately to your driver (pg, mysql2, better-sqlite3…) — never string-interpolate user input into SQL.</p>
              </div>
            )}
            <div className="flex flex-wrap gap-2 border-t border-slate-800 px-4 py-3">
              <button className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-cyan-400" onClick={() => copy(sql, "SQL")}>
                {copied === "SQL" ? "✓ Copied!" : "Copy SQL"}
              </button>
              <button className={btnCls} onClick={download}>Download .sql</button>
              <button className={btnCls} onClick={() => copy(`const query = \`\n${sql}\n\`;${parameterized && params.length ? `\nconst params = ${JSON.stringify(params)};` : ""}`, "JS")}>
                {copied === "JS" ? "✓ Copied!" : "Copy as JS"}
              </button>
            </div>
          </section>

          {warnings.length > 0 && (
            <section className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
              <h2 className="mb-2 font-semibold text-amber-200">⚠️ Worth a second look</h2>
              <ul className="list-disc space-y-1 pl-5 text-sm text-amber-100/90">
                {warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </section>
          )}

          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h2 className="mb-2 font-semibold">🗣️ In plain English</h2>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-300">
              {steps.map((t, i) => <li key={i}>{t}</li>)}
            </ol>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h2 className="mb-2 font-semibold">💾 Saved queries</h2>
            <div className="flex gap-2">
              <input aria-label="Save name" className={`${inputCls} flex-1`} placeholder="Name this query…" value={saveName} onChange={e => setSaveName(e.target.value)} />
              <button className={btnCls} onClick={saveQuery}>Save</button>
            </div>
            {saved.length === 0
              ? <p className="mt-2 text-sm text-slate-500">Saved queries live in your browser (localStorage).</p>
              : <ul className="mt-2 space-y-1.5">
                  {saved.map(q => (
                    <li key={q.name} className="flex items-center justify-between gap-2 rounded-lg bg-slate-800/70 px-3 py-1.5 text-sm">
                      <button className="font-medium text-cyan-200 hover:underline" onClick={() => setS(q.state)}>{q.name}</button>
                      <button className="text-rose-300 hover:underline" onClick={() => { const next = saved.filter(x => x.name !== q.name); setSaved(next); localStorage.setItem(LS_SAVED, JSON.stringify(next)); }}>delete</button>
                    </li>
                  ))}
                </ul>}
          </section>
        </div>
      </div>

      <footer className="mt-10 border-t border-slate-800 pt-4 text-center text-sm text-slate-500">
        QueryForge — free, no sign-up, 100% client-side. Your queries never leave your browser.
        Built with Next.js, TypeScript &amp; Tailwind CSS.
      </footer>
    </main>
  );
}
