import { useMemo, useState } from 'react';
import { Check, Copy, Printer, X } from 'lucide-react';
import { computeConnectionRisks, isTaskOverdue } from '../../shared/ops.ts';
import type { AirportState } from '../../shared/types.ts';
import { buildHandoverMarkdown } from '../lib/format.ts';

interface HandoverModalProps {
  open: boolean;
  state: AirportState;
  onClose: () => void;
}

export function HandoverModal({ open, state, onClose }: HandoverModalProps) {
  const [copied, setCopied] = useState(false);

  const summary = useMemo(() => {
    const delayed = state.flights.filter((f) => f.status === 'Delayed' || f.status === 'Hold');
    const unassigned = state.flights.filter((f) => f.gateId === null && f.status !== 'Cancelled');
    const offlineGates = state.gates.filter((g) => g.status === 'Maintenance');
    const flightMap = new Map(state.flights.map((f) => [f.id, f]));
    const overdueTasks = state.turnaroundTasks.filter((t) =>
      isTaskOverdue(t, state.meta.currentSimTime, state.meta.currentSimDate, flightMap.get(t.flightId))
    );
    const atRisk = computeConnectionRisks(state).filter(
      (r) => r.link.resolvedAction === 'None' && r.riskLevel !== 'Safe'
    );
    const openIncidents = (state.incidents ?? []).filter((i) => i.status !== 'Resolved');
    const bagExceptions = state.baggageItems.filter(
      (b) => b.status === 'Exception' || b.status === 'Mishandled'
    );
    return { delayed, unassigned, offlineGates, overdueTasks, atRisk, openIncidents, bagExceptions };
  }, [state]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildHandoverMarkdown(state));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4 print:p-0 print:bg-white"
      role="dialog"
      aria-modal="true"
      aria-labelledby="handover-title"
    >
      <div className="bg-white border border-[#E2E6EC] rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl print:max-h-none print:border-0 print:shadow-none">
        <div className="px-6 py-4 border-b border-[#E2E6EC] flex items-center justify-between gap-4 print:border-b-2">
          <div>
            <h2 id="handover-title" className="text-base font-semibold text-[#0F172A]">
              {state.meta.airportCode} Shift Handover Brief
            </h2>
            <p className="text-xs text-[#64748B] font-mono tabular-nums mt-0.5">
              {state.meta.currentSimDate} · {state.meta.currentSimTime} UTC · Rev {state.meta.revision}
            </p>
          </div>

          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              Print brief
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close shift handover"
              className="p-1.5 text-[#64748B] hover:text-[#0F172A]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5 text-sm">
          {/* Weather / Runway */}
          <div className="pb-4 border-b border-[#E2E6EC]">
            <h3 className="text-xs font-semibold text-[#64748B] mb-1.5">Runway & weather</h3>
            <p className="text-[#0F172A]">
              <strong>{state.weather.condition}</strong> · ARR {state.weather.arrivalRunways} / DEP{' '}
              {state.weather.departureRunways} · {state.weather.wind} · Vis {state.weather.visibilityKm} km · Ceil {state.weather.ceilingFt} ft
            </p>
            <p className="text-xs text-[#475569] mt-1">
              GDP: {state.weather.gdpStatus}
              {state.weather.gdpDelayMinutes > 0 ? ` (+${state.weather.gdpDelayMinutes}m avg)` : ''}
              {state.weather.notes ? ` — ${state.weather.notes}` : ''}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <h3 className="text-xs font-semibold text-[#64748B] mb-1.5">
                Offline gates ({summary.offlineGates.length})
              </h3>
              {summary.offlineGates.length === 0 ? (
                <p className="text-xs text-[#64748B]">All gates operational.</p>
              ) : (
                <ul className="space-y-1 text-xs text-[#0F172A]">
                  {summary.offlineGates.map((g) => (
                    <li key={g.id}>Gate {g.code} (Terminal {g.terminal})</li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[#64748B] mb-1.5">
                Unassigned flights ({summary.unassigned.length})
              </h3>
              {summary.unassigned.length === 0 ? (
                <p className="text-xs text-[#64748B]">Every active flight has a gate.</p>
              ) : (
                <ul className="space-y-1 text-xs text-[#B91C1C]">
                  {summary.unassigned.map((f) => (
                    <li key={f.id} className="font-mono">
                      {f.flightNumber} ({f.origin}→{f.destination}, {f.estimatedTime})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E2E6EC]">
            <h3 className="text-xs font-semibold text-[#64748B] mb-2">
              Delayed & held flights ({summary.delayed.length})
            </h3>
            {summary.delayed.length === 0 ? (
              <p className="text-xs text-[#64748B]">No delayed flights.</p>
            ) : (
              <ul className="space-y-1.5 text-xs text-[#0F172A]">
                {summary.delayed.map((f) => (
                  <li key={f.id}>
                    <span className="font-mono font-semibold">{f.flightNumber}</span>{' '}
                    <span className="text-[#B45309]">+{f.delayMinutes}m ({f.status})</span> — {f.notes || 'No dispatch note'}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-3 border-t border-[#E2E6EC]">
            <h3 className="text-xs font-semibold text-[#64748B] mb-2">
              Unresolved connection risks ({summary.atRisk.length})
            </h3>
            {summary.atRisk.length === 0 ? (
              <p className="text-xs text-[#64748B]">No unresolved transfer risks.</p>
            ) : (
              <ul className="space-y-1.5 text-xs text-[#0F172A]">
                {summary.atRisk.map((r) => (
                  <li key={r.link.id}>
                    <span className="font-mono font-semibold">
                      {r.inboundFlight.flightNumber} → {r.outboundFlight.flightNumber}
                    </span>{' '}
                    <span className={r.riskLevel === 'Tight' ? 'text-[#B45309]' : 'text-[#B91C1C]'}>
                      ({r.riskLevel})
                    </span>{' '}
                    · {r.availableMinutes}m avail · {r.link.passengerCount} pax / {r.link.bagCount} bags
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-[#E2E6EC]">
            <div>
              <h3 className="text-xs font-semibold text-[#64748B] mb-2">
                Overdue turnaround tasks ({summary.overdueTasks.length})
              </h3>
              {summary.overdueTasks.length === 0 ? (
                <p className="text-xs text-[#64748B]">No overdue tasks.</p>
              ) : (
                <ul className="space-y-1 text-xs text-[#0F172A]">
                  {summary.overdueTasks.slice(0, 8).map((t) => {
                    const fn = state.flights.find((f) => f.id === t.flightId)?.flightNumber ?? t.flightId;
                    return (
                      <li key={t.id}>
                        <span className="font-mono">{fn}</span> · {t.taskName} (due {t.dueTime})
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[#64748B] mb-2">
                Baggage exceptions ({summary.bagExceptions.length})
              </h3>
              {summary.bagExceptions.length === 0 ? (
                <p className="text-xs text-[#64748B]">No open baggage exceptions.</p>
              ) : (
                <ul className="space-y-1 text-xs text-[#0F172A]">
                  {summary.bagExceptions.map((b) => (
                    <li key={b.id}>
                      <span className="font-mono">{b.tagNumber}</span> ({b.status}) — {b.exceptionReason ?? b.carouselOrBay}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E2E6EC]">
            <h3 className="text-xs font-semibold text-[#64748B] mb-2">
              Open operational incidents ({summary.openIncidents.length})
            </h3>
            {summary.openIncidents.length === 0 ? (
              <p className="text-xs text-[#64748B]">No open incidents.</p>
            ) : (
              <ul className="space-y-1.5 text-xs text-[#0F172A]">
                {summary.openIncidents.map((i) => (
                  <li key={i.id}>
                    <strong>[{i.severity}]</strong> {i.title} — {i.location} ({i.status})
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
