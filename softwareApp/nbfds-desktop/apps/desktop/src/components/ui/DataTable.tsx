import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  searchPlaceholder,
  searchPredicate,
  emptyMessage = "No records found.",
  onRowClick,
  selectable = false,
  selectedKeys,
  onToggleSelect,
  onToggleSelectAll,
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  rowKey: (row: T, index: number) => string | number;
  searchPlaceholder?: string;
  searchPredicate?: (row: T, query: string) => boolean;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  selectable?: boolean;
  selectedKeys?: Set<string>;
  onToggleSelect?: (key: string) => void;
  onToggleSelectAll?: (visibleKeys: string[], allCurrentlySelected: boolean) => void;
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    if (!query.trim() || !searchPredicate) return rows;
    const q = query.trim().toLowerCase();
    return rows.filter((r) => searchPredicate(r, q));
  }, [rows, query, searchPredicate]);

  const visibleKeys = useMemo(
    () => filtered.map((r, idx) => String(rowKey(r, idx))),
    [filtered, rowKey]
  );

  const allSelected =
    selectable &&
    visibleKeys.length > 0 &&
    selectedKeys !== undefined &&
    visibleKeys.every((k) => selectedKeys.has(k));

  return (
    <div className="space-y-3">
      {searchPredicate && (
        <div className="relative max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder ?? "Filter records..."}
            className="w-full rounded-lg bg-slate-950 border border-slate-700/80 pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-950/90 border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              {selectable && (
                <th className="w-9 px-3 py-2.5 text-center">
                  <input
                    type="checkbox"
                    checked={Boolean(allSelected)}
                    onChange={() => onToggleSelectAll?.(visibleKeys, Boolean(allSelected))}
                    aria-label="Select all visible rows"
                    className="rounded border-slate-600 cursor-pointer accent-blue-600"
                  />
                </th>
              )}
              {columns.map((c) => (
                <th key={c.key} className={`px-3.5 py-2.5 font-semibold ${c.className ?? ""}`}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={columns.length + (selectable ? 1 : 0)} className="px-4 py-8 text-center text-slate-500">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              filtered.map((row, idx) => {
                const k = String(rowKey(row, idx));
                const isSelected = Boolean(selectable && selectedKeys?.has(k));
                return (
                  <tr
                    key={k}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`transition-colors ${
                      isSelected
                        ? "bg-blue-950/40 hover:bg-blue-950/60"
                        : "bg-slate-900/40 hover:bg-slate-800/60"
                    } ${onRowClick ? "cursor-pointer" : ""}`}
                  >
                    {selectable && (
                      <td
                        className="w-9 px-3 py-2.5 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect?.(k)}
                          aria-label={`Select row ${k}`}
                          className="rounded border-slate-600 cursor-pointer accent-blue-600"
                        />
                      </td>
                    )}
                    {columns.map((c) => (
                      <td key={c.key} className={`px-3.5 py-2.5 text-slate-200 ${c.className ?? ""}`}>
                        {c.render(row)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
