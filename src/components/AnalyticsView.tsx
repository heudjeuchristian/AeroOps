import { useMemo } from 'react';
import {
  computeAbsoluteFlightWindow,
  DEFAULT_SIM_DATE,
  isTaskOverdue,
  toEpochMinutes,
} from '../../shared/ops.ts';
import type { AirportState, Terminal } from '../../shared/types.ts';

interface AnalyticsViewProps {
  state: AirportState;
}

interface AirlineMetric {
  airline: string;
  airlineCode: string;
  flights: number;
  delayed: number;
  onTimeRate: number;
  avgDelay: number;
}

interface TerminalMetric {
  terminal: Terminal;
  flights: number;
  delayed: number;
  onTimeRate: number;
  avgDelay: number;
  totalPax: number;
  gatesOperational: number;
  gatesTotal: number;
}

interface TeamSlaMetric {
  team: string;
  total: number;
  completed: number;
  inProgress: number;
  overdue: number;
  completionRate: number;
}

export function AnalyticsView({ state }: AnalyticsViewProps) {
  const simDate = state.meta.currentSimDate || DEFAULT_SIM_DATE;
  const simTime = state.meta.currentSimTime;

  const activeFlights = useMemo(
    () => state.flights.filter((f) => f.status !== 'Cancelled'),
    [state.flights]
  );

  const summary = useMemo(() => {
    const delayed = activeFlights.filter((f) => f.status === 'Delayed' || f.delayMinutes >= 15);
    const totalDelay = activeFlights.reduce((sum, f) => sum + f.delayMinutes, 0);
    const avgDelay = activeFlights.length === 0 ? 0 : Math.round(totalDelay / activeFlights.length);
    const maxDelay = activeFlights.reduce((max, f) => Math.max(max, f.delayMinutes), 0);
    const totalPax = activeFlights.reduce((sum, f) => sum + f.passengers, 0);
    const onTimeRate =
      activeFlights.length === 0
        ? 100
        : Math.round(((activeFlights.length - delayed.length) / activeFlights.length) * 1000) / 10;

    return {
      flightCount: activeFlights.length,
      delayedCount: delayed.length,
      onTimeRate,
      avgDelay,
      maxDelay,
      totalPax,
    };
  }, [activeFlights]);

  const airlineMetrics = useMemo<AirlineMetric[]>(() => {
    const grouped = new Map<string, { airline: string; airlineCode: string; count: number; delayed: number; delaySum: number }>();
    for (const f of activeFlights) {
      const existing = grouped.get(f.airlineCode) ?? {
        airline: f.airline,
        airlineCode: f.airlineCode,
        count: 0,
        delayed: 0,
        delaySum: 0,
      };
      existing.count += 1;
      existing.delaySum += f.delayMinutes;
      if (f.status === 'Delayed' || f.delayMinutes >= 15) existing.delayed += 1;
      grouped.set(f.airlineCode, existing);
    }

    return Array.from(grouped.values())
      .map((g) => ({
        airline: g.airline,
        airlineCode: g.airlineCode,
        flights: g.count,
        delayed: g.delayed,
        onTimeRate: g.count === 0 ? 100 : Math.round(((g.count - g.delayed) / g.count) * 100),
        avgDelay: g.count === 0 ? 0 : Math.round(g.delaySum / g.count),
      }))
      .sort((a, b) => a.onTimeRate - b.onTimeRate || b.flights - a.flights);
  }, [activeFlights]);

  const terminalMetrics = useMemo<TerminalMetric[]>(() => {
    const terminals: Terminal[] = ['A', 'B', 'C'];
    return terminals.map((terminal) => {
      const flights = activeFlights.filter((f) => f.terminal === terminal);
      const delayed = flights.filter((f) => f.status === 'Delayed' || f.delayMinutes >= 15).length;
      const delaySum = flights.reduce((s, f) => s + f.delayMinutes, 0);
      const gates = state.gates.filter((g) => g.terminal === terminal);
      return {
        terminal,
        flights: flights.length,
        delayed,
        onTimeRate: flights.length === 0 ? 100 : Math.round(((flights.length - delayed) / flights.length) * 100),
        avgDelay: flights.length === 0 ? 0 : Math.round(delaySum / flights.length),
        totalPax: flights.reduce((s, f) => s + f.passengers, 0),
        gatesOperational: gates.filter((g) => g.status === 'Operational').length,
        gatesTotal: gates.length,
      };
    });
  }, [activeFlights, state.gates]);

  const hourlyUtilization = useMemo(() => {
    const opGates = state.gates.filter((g) => g.status === 'Operational');
    const denominator = Math.max(1, opGates.length);
    const opGateIds = new Set(opGates.map((g) => g.id));
    const hours: Array<{ hour: number; label: string; used: number; pct: number }> = [];

    for (let hour = 8; hour <= 22; hour += 1) {
      const slotStart = toEpochMinutes(simDate, `${String(hour).padStart(2, '0')}:00`);
      const slotEnd = slotStart + 60;
      const occupied = new Set<string>();
      for (const f of activeFlights) {
        if (!f.gateId || !opGateIds.has(f.gateId)) continue;
        const win = computeAbsoluteFlightWindow(f);
        if (win.start < slotEnd && win.end > slotStart) {
          occupied.add(f.gateId);
        }
      }
      const pct = Math.min(100, Math.round((occupied.size / denominator) * 100));
      hours.push({
        hour,
        label: `${String(hour).padStart(2, '0')}`,
        used: occupied.size,
        pct,
      });
    }
    return { hours, operationalCount: opGates.length };
  }, [activeFlights, simDate, state.gates]);

  const teamMetrics = useMemo<TeamSlaMetric[]>(() => {
    const flightMap = new Map(state.flights.map((f) => [f.id, f]));
    const grouped = new Map<string, TeamSlaMetric>();

    for (const task of state.turnaroundTasks) {
      const existing = grouped.get(task.team) ?? {
        team: task.team,
        total: 0,
        completed: 0,
        inProgress: 0,
        overdue: 0,
        completionRate: 0,
      };
      existing.total += 1;
      if (task.status === 'Completed') existing.completed += 1;
      if (task.status === 'In Progress') existing.inProgress += 1;
      if (isTaskOverdue(task, simTime, simDate, flightMap.get(task.flightId))) {
        existing.overdue += 1;
      }
      grouped.set(task.team, existing);
    }

    return Array.from(grouped.values())
      .map((item) => ({
        ...item,
        completionRate: item.total === 0 ? 100 : Math.round((item.completed / item.total) * 100),
      }))
      .sort((a, b) => b.overdue - a.overdue || a.completionRate - b.completionRate);
  }, [simDate, simTime, state.flights, state.turnaroundTasks]);

  return (
    <div className="space-y-6">
      {/* Top KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
          <div className="text-xs font-medium text-[#64748B]">Network on-time rate</div>
          <div className="text-3xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
            {summary.onTimeRate.toFixed(1)}%
          </div>
          <div className="text-xs text-[#64748B] tabular-nums">
            {summary.delayedCount} delayed of {summary.flightCount} active flights
          </div>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
          <div className="text-xs font-medium text-[#64748B]">Average schedule delay</div>
          <div className="text-3xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
            {summary.avgDelay}m
          </div>
          <div className="text-xs text-[#64748B] tabular-nums">
            Peak delay: {summary.maxDelay}m
          </div>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
          <div className="text-xs font-medium text-[#64748B]">Scheduled passengers</div>
          <div className="text-3xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
            {summary.totalPax.toLocaleString()}
          </div>
          <div className="text-xs text-[#64748B]">Active non-cancelled movements</div>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
          <div className="text-xs font-medium text-[#64748B]">Active UTC date</div>
          <div className="text-2xl font-semibold tracking-tight text-[#0F172A] font-mono tabular-nums pt-1">
            {simDate}
          </div>
          <div className="text-xs text-[#64748B] tabular-nums">
            Snapshot at {simTime} UTC
          </div>
        </div>
      </section>

      {/* Hourly Gate Utilization Chart */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Hourly gate utilization ({simDate})
            </h2>
            <p className="text-xs text-[#64748B]">
              Percentage of {hourlyUtilization.operationalCount} operational gates occupied per UTC hour (08:00–22:59)
            </p>
          </div>
          <span className="text-xs text-[#64748B] tabular-nums">
            Peak hour:{' '}
            <span className="font-semibold text-[#0F172A]">
              {Math.max(...hourlyUtilization.hours.map((h) => h.pct))}%
            </span>
          </span>
        </div>

        <div className="p-5 overflow-x-auto">
          <div className="min-w-[600px] h-48 flex items-end gap-2 border-b border-[#E2E6EC] pb-2">
            {hourlyUtilization.hours.map((slot) => {
              const barColor =
                slot.pct >= 85
                  ? 'bg-[#B91C1C]'
                  : slot.pct >= 65
                  ? 'bg-[#B45309]'
                  : 'bg-[#0B57D0]';
              return (
                <div
                  key={slot.hour}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-1"
                  title={`${slot.label}:00 UTC — ${slot.used}/${hourlyUtilization.operationalCount} gates (${slot.pct}%)`}
                >
                  <span className="text-[10px] font-mono text-[#64748B] tabular-nums">
                    {slot.pct > 0 ? `${slot.pct}%` : ''}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className={`w-full max-w-[28px] rounded-t-sm transition-all ${barColor}`}
                      style={{ height: `${Math.max(slot.pct > 0 ? 6 : 2, slot.pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="min-w-[600px] flex items-center gap-2 pt-2">
            {hourlyUtilization.hours.map((slot) => (
              <div
                key={slot.hour}
                className="flex-1 text-center text-[11px] font-mono text-[#64748B] tabular-nums"
              >
                {slot.label}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Terminal Breakdown + Turnaround SLA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E6EC]">
            <h2 className="text-sm font-semibold text-[#0F172A]">On-time &amp; volume by terminal</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F6F7F9] text-[11px] uppercase tracking-wider text-[#64748B]">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Terminal</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Flights</th>
                  <th className="px-4 py-2.5 font-semibold text-right">On-time</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Avg delay</th>
                  <th className="px-5 py-2.5 font-semibold text-right">Gates op.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {terminalMetrics.map((t) => (
                  <tr key={t.terminal} className="hover:bg-[#F9FAFB]">
                    <td className="px-5 py-3 font-medium text-[#0F172A]">
                      Terminal {t.terminal}
                      <span className="block text-[11px] font-normal text-[#64748B] tabular-nums">
                        {t.totalPax.toLocaleString()} pax
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#334155]">
                      {t.flights}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        t.onTimeRate >= 85
                          ? 'text-[#15803D]'
                          : t.onTimeRate >= 65
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]'
                      }`}
                    >
                      {t.onTimeRate}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#475569]">
                      {t.avgDelay}m
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-[#475569]">
                      {t.gatesOperational}/{t.gatesTotal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E6EC]">
            <h2 className="text-sm font-semibold text-[#0F172A]">Turnaround SLA by ground team</h2>
          </div>
          {teamMetrics.length === 0 ? (
            <div className="p-6 text-sm text-[#64748B]">No turnaround tasks logged.</div>
          ) : (
            <div className="divide-y divide-[#E2E6EC]">
              {teamMetrics.map((team) => (
                <div key={team.team} className="px-5 py-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-[#0F172A]">{team.team}</span>
                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                      <span className="text-[#475569]">
                        {team.completed}/{team.total} done
                      </span>
                      {team.overdue > 0 ? (
                        <span className="font-semibold text-[#B91C1C]">
                          {team.overdue} overdue
                        </span>
                      ) : (
                        <span className="text-[#15803D]">0 overdue</span>
                      )}
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-[#E2E6EC] rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        team.overdue > 0 ? 'bg-[#B45309]' : 'bg-[#0B57D0]'
                      }`}
                      style={{ width: `${team.completionRate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Airline Reliability Table */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC]">
          <h2 className="text-sm font-semibold text-[#0F172A]">Airline punctuality breakdown</h2>
          <p className="text-xs text-[#64748B]">
            Sorted by on-time rate (flights delayed 15m or more counted as delayed)
          </p>
        </div>
        {airlineMetrics.length === 0 ? (
          <div className="p-6 text-sm text-[#64748B]">No active flights on the schedule.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F6F7F9] text-[11px] uppercase tracking-wider text-[#64748B]">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Airline</th>
                  <th className="px-4 py-2.5 font-semibold">Code</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Flights</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Delayed</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Avg delay</th>
                  <th className="px-5 py-2.5 font-semibold w-48">On-time rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {airlineMetrics.map((row) => (
                  <tr key={row.airlineCode} className="hover:bg-[#F9FAFB]">
                    <td className="px-5 py-3 font-medium text-[#0F172A]">{row.airline}</td>
                    <td className="px-4 py-3 font-mono text-xs text-[#64748B]">
                      {row.airlineCode}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#334155]">
                      {row.flights}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums ${
                        row.delayed > 0 ? 'text-[#B45309] font-semibold' : 'text-[#64748B]'
                      }`}
                    >
                      {row.delayed}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#475569]">
                      {row.avgDelay}m
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex-1 h-1.5 bg-[#E2E6EC] rounded-full overflow-hidden">
                          <div
                            className={`h-full ${
                              row.onTimeRate >= 85
                                ? 'bg-[#15803D]'
                                : row.onTimeRate >= 65
                                ? 'bg-[#B45309]'
                                : 'bg-[#B91C1C]'
                            }`}
                            style={{ width: `${row.onTimeRate}%` }}
                          />
                        </div>
                        <span className="w-10 text-right text-xs font-mono font-semibold tabular-nums text-[#0F172A]">
                          {row.onTimeRate}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
