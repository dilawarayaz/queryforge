# QueryForge — Visual SQL Query Builder

Build SQL visually instead of staring at a blank editor. Pick tables, joins, filters and grouping — QueryForge generates clean, production-ready SQL for **PostgreSQL, MySQL and SQLite**, explains it in plain English, and can rewrite it as a **parameterized query** (`$1` / `?` placeholders) so user input can never become SQL injection.

**Live demo:** https://queryforge-dilawars-projects-825d5766.vercel.app/

## Features

- **3 sample schemas** (E-commerce, Blog/CMS, SaaS billing) with real foreign keys — join conditions are suggested automatically from the FK relationships
- **Visual builder** — main table, INNER/LEFT/RIGHT joins, column picker, DISTINCT
- **Filters (WHERE)** — `=`, `!=`, `>`, `>=`, `<`, `<=`, `LIKE`/`ILIKE`, `IN`/`NOT IN`, `BETWEEN`, `IS NULL`, combined with AND/OR; values are typed, quoted and escaped correctly
- **Grouping & aggregates** — GROUP BY chips, COUNT/SUM/AVG/MIN/MAX with aliases, HAVING
- **Sorting & paging** — multi-column ORDER BY (including aggregate aliases), LIMIT/OFFSET
- **3 dialects** — correct identifier quoting (`"table"."col"` vs `` `table`.`col` ``), ILIKE fallback, boolean literals
- **Parameterized mode 🛡️** — one toggle turns literals into `$1, $2…` (Postgres) or `?` (MySQL/SQLite) with the parameter list shown separately
- **Smart warnings** — SELECT *, unjoined columns, aggregates without GROUP BY, selected columns missing from GROUP BY, missing LIMIT, and more
- **Plain-English explanation** of exactly what the query does, step by step
- **5 one-click presets** — Top customers, Low-stock products, Unpaid invoices, Most-viewed posts, Users by country
- Copy SQL, download `.sql`, or copy as a JS snippet; save named queries in localStorage
- 100% client-side — no sign-up, no API keys, nothing uploaded

## Tech stack

- [Next.js 14](https://nextjs.org/) (App Router) + React 18
- TypeScript (strict)
- Tailwind CSS
- Deployed on Vercel

The SQL engine (`lib/query.ts`) is framework-free TypeScript with unit tests in `test-lib.mts` (26 assertions: joins, quoting, injection escaping, parameterized output, dialect differences, validation).

## Run locally

```bash
npm install
npm run dev
# open http://localhost:3000
```

Production build:

```bash
npm run build
npm start
```

## License

MIT — free to use, learn from, and build on.
