import { useMemo, useState } from 'react';
import { Download, History, RotateCcw } from 'lucide-react';
import { ROLE_LABELS } from '../../shared/ops.ts';
import type { AuditCategory, AuditEntry } from '../../shared/types.ts';
import { exportAuditToCsv } from '../lib/format.ts';

interface AuditLogViewProps {
  entries: AuditEntry[];
  canUndo: boolean;
  onUndo: (auditId: string) => Promise<void>;
}

const CATEGORY_OPTIONS: Array<'ALL' | AuditCategory> = [
  'ALL',
  'flight',
  'gate',
  'turnaround',
  'baggage',
  'manifest',
  'incident',
  'irrops',
  'crew',
  'weather',
  'clock',
  'copilot',
  'system',
];

export function AuditLogView({ entries, canUndo, onUndo }: AuditLogViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AuditCategory>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? entries
        : entries.filter((e) => e.category === categoryFilter),
    [entries, categoryFilter]
  );

  const handleUndo = async (id: string) => {
    setBusyId(id);
    try {
      await onUndo(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
      <div className="px-6 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[#64748B]" />
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">Audit log & rollback</h2>
            <p className="text-xs text-[#64748B]">
              Timestamped change history across all desks with one-click undo for recent mutations
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportAuditToCsv(filtered)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | AuditCategory)}
            aria-label="Filter audit category"
            className="px-3 py-1.5 text-xs bg-white border border-[#CBD2DC] rounded-md text-[#0F172A] capitalize"
          >
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c} value={c} className="capitalize">
                {c === 'ALL' ? 'All categories' : c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-12 text-center text-sm text-[#64748B]">
          No audit entries found for this category.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                <th className="py-2.5 pl-6 pr-3">Sim UTC</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Change summary</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Rollback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EC] text-sm">
              {filtered.map((entry) => {
                const isBusy = busyId === entry.id;
                return (
                  <tr
                    key={entry.id}
                    className={entry.undone ? 'opacity-55 bg-[#F8FAFC]' : 'hover:bg-[#F8FAFC]'}
                  >
                    <td className="py-3 pl-6 pr-3 font-mono text-xs text-[#475569] tabular-nums whitespace-nowrap">
                      {entry.simTime}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#334155] whitespace-nowrap">
                      {ROLE_LABELS[entry.actorRole]}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#64748B] capitalize whitespace-nowrap">
                      {entry.category}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#0F172A]">
                      <div className="font-medium">
                        {entry.action}
                        {entry.undone ? ' (Undone)' : ''}
                      </div>
                      <div className="text-[#475569] mt-0.5">{entry.summary}</div>
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                      {entry.reversible && !entry.undone ? (
                        <button
                          type="button"
                          disabled={!canUndo || isBusy}
                          onClick={() => void handleUndo(entry.id)}
                          title={
                            canUndo
                              ? 'Undo this change and restore previous state'
                              : 'Current role cannot undo changes'
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B57D0] hover:bg-[#EBF2FE] rounded disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {isBusy ? 'Undoing...' : 'Undo'}
                        </button>
                      ) : (
                        <span className="text-xs text-[#94A3B8]">
                          {entry.undone ? 'Rolled back' : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
