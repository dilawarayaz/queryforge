import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "QueryForge — Visual SQL Query Builder",
  description: "Build SQL visually: pick tables, joins, filters and grouping, and generate clean PostgreSQL, MySQL or SQLite queries with a plain-English explanation and injection-safe parameterized version. Free, no sign-up, 100% client-side.",
  keywords: ["sql query builder", "visual sql builder", "sql generator", "join builder", "parameterized query", "postgres mysql sqlite"],
  openGraph: { title: "QueryForge — Visual SQL Query Builder", description: "Build SQL visually, get clean PostgreSQL / MySQL / SQLite instantly. Free and instant.", type: "website" },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body className="bg-slate-950 text-slate-100 antialiased">{children}</body></html>);
}
