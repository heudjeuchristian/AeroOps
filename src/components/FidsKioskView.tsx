import { useEffect, useMemo, useState } from 'react';
import { Minimize2, PlaneLanding, PlaneTakeoff } from 'lucide-react';
import { compareFlightsBySchedule } from '../../shared/ops.ts';
import type { AirportState } from '../../shared/types.ts';
import { getGateCode } from '../lib/format.ts';

interface FidsKioskViewProps {
  open: boolean;
  state: AirportState;
  onExit: () => void;
}

type DisplayFilter = 'ALL' | 'DEP' | 'ARR';

export function FidsKioskView({ open, state, onExit }: FidsKioskViewProps) {
  const [filter, setFilter] = useState<DisplayFilter>('ALL');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onExit]);

  const rows = useMemo(() => {
    return state.flights
      .filter((f) => (filter === 'ALL' ? true : f.direction === filter))
      .sort(compareFlightsBySchedule);
  }, [filter, state.flights]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Flight Information Display"
      className="fixed inset-0 z-50 bg-[#0F172A] text-white flex flex-col overflow-hidden"
    >
      {/* Top Monitor Header */}
      <header className="px-6 py-4 bg-[#111827] border-b border-white/15 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4">
          <div className="text-2xl font-bold tracking-tight font-mono">
            {state.meta.airportCode}
          </div>
          <div className="h-6 w-px bg-white/20" />
          <div>
            <div className="text-sm font-semibold tracking-wide uppercase text-white/95">
              Flight Information Display
            </div>
            <div className="text-xs text-white/65 tabular-nums">
              {state.weather.condition} · ARR {state.weather.arrivalRunways} / DEP{' '}
              {state.weather.departureRunways}
              {state.weather.gdpStatus !== 'None' ? ` · ${state.weather.gdpStatus}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center bg-white/10 rounded-md p-0.5 text-xs font-medium">
            {(['ALL', 'DEP', 'ARR'] as DisplayFilter[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilter(mode)}
                className={`px-3 py-1.5 rounded transition-colors ${
                  filter === mode ? 'bg-[#0B57D0] text-white' : 'text-white/70 hover:text-white'
                }`}
              >
                {mode === 'ALL' ? 'All Movements' : mode === 'DEP' ? 'Departures' : 'Arrivals'}
              </button>
            ))}
          </div>

          <div className="text-right font-mono tabular-nums">
            <div className="text-xl font-semibold leading-none">{state.meta.currentSimTime} UTC</div>
            <div className="text-[11px] text-white/60 mt-1">{state.meta.currentSimDate}</div>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-md transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            Exit display
          </button>
        </div>
      </header>

      {/* Public Display Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-[#1E293B] text-[11px] uppercase tracking-widest text-white/70">
            <tr>
              <th className="px-6 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold">Flight</th>
              <th className="px-4 py-3 font-semibold">Airline</th>
              <th className="px-4 py-3 font-semibold">Route</th>
              <th className="px-4 py-3 font-semibold text-right">Sched.</th>
              <th className="px-4 py-3 font-semibold text-right">Est.</th>
              <th className="px-4 py-3 font-semibold text-center">Term / Gate</th>
              <th className="px-6 py-3 font-semibold text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10 text-base">
            {rows.map((f) => {
              const gateCode = getGateCode(f.gateId, state.gates);
              const delayed = f.status === 'Delayed' || f.delayMinutes >= 15;
              const statusTone =
                f.status === 'Cancelled'
                  ? 'text-[#FCA5A5]'
                  : f.status === 'Boarding'
                  ? 'text-[#93C5FD]'
                  : f.status === 'Arrived' || f.status === 'Departed'
                  ? 'text-[#86EFAC]'
                  : delayed || f.status === 'Hold'
                  ? 'text-[#FCD34D]'
                  : 'text-white/90';

              return (
                <tr key={f.id} className="hover:bg-white/5">
                  <td className="px-6 py-3.5">
                    {f.direction === 'DEP' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[#93C5FD]">
                        <PlaneTakeoff className="w-4 h-4" /> DEP
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-[#86EFAC]">
                        <PlaneLanding className="w-4 h-4" /> ARR
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono font-bold tracking-wide text-white">
                    {f.flightNumber}
                  </td>
                  <td className="px-4 py-3.5 text-white/80 text-sm">{f.airline}</td>
                  <td className="px-4 py-3.5 font-mono text-white/95">
                    {f.origin} → {f.destination}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-white/70">
                    {f.scheduledTime}
                  </td>
                  <td
                    className={`px-4 py-3.5 text-right font-mono font-semibold tabular-nums ${
                      delayed ? 'text-[#FCD34D]' : 'text-white'
                    }`}
                  >
                    {f.estimatedTime}
                    {f.flightDate !== state.meta.currentSimDate && (
                      <span className="block text-[11px] font-normal text-white/55">
                        {f.flightDate}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-center font-mono">
                    <span className="text-white/60 text-sm mr-1.5">T{f.terminal}</span>
                    <span className="font-semibold text-white">{gateCode}</span>
                  </td>
                  <td className={`px-6 py-3.5 text-right font-semibold uppercase tracking-wide text-sm ${statusTone}`}>
                    {f.status}
                    {f.delayMinutes >= 15 && f.status !== 'Cancelled' ? ` (+${f.delayMinutes}m)` : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Subtle Footer Bar */}
      <footer className="px-6 py-2.5 bg-[#111827] border-t border-white/10 flex items-center justify-between text-xs text-white/55 shrink-0">
        <span>
          {rows.length} flight{rows.length === 1 ? '' : 's'} displayed · Press ESC to return to
          operations console
        </span>
        <span>AeroOps Live Board · Rev {state.meta.revision}</span>
      </footer>
    </div>
  );
}
