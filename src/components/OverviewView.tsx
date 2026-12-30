import { ArrowRight, AlertTriangle, Clock, GitCompareArrows, Luggage, PlaneLanding, PlaneTakeoff } from 'lucide-react';
import { computeConnectionRisks, computeKpis, isTaskOverdue } from '../../shared/ops.ts';
import type { AirportState, Flight } from '../../shared/types.ts';
import { getFlightStatusTone, getGateCode } from '../lib/format.ts';

export type NavSection =
  | 'overview'
  | 'flights'
  | 'gates'
  | 'turnarounds'
  | 'baggage'
  | 'irrops'
  | 'incidents'
  | 'crew'
  | 'analytics'
  | 'audit';

interface OverviewViewProps {
  state: AirportState;
  onNavigate: (section: NavSection) => void;
  onEditFlight: (flight: Flight) => void;
  onOpenCopilot: (initialPrompt?: string) => void;
}

export function OverviewView({
  state,
  onNavigate,
  onEditFlight,
  onOpenCopilot,
}: OverviewViewProps) {
  const kpis = computeKpis(state);
  const criticalConnections = computeConnectionRisks(state).filter(
    (r) =>
      r.link.resolvedAction === 'None' &&
      (r.riskLevel === 'Missed' || r.riskLevel === 'Critical' || r.riskLevel === 'Tight')
  );

  const unassignedFlights = state.flights.filter(
    (f) => f.gateId === null && f.status !== 'Cancelled'
  );
  const openIncidents = (state.incidents ?? []).filter((i) => i.status !== 'Resolved');

  const flightMap = new Map(state.flights.map((f) => [f.id, f]));
  const overdueTasks = state.turnaroundTasks.filter((t) =>
    isTaskOverdue(t, state.meta.currentSimTime, state.meta.currentSimDate, flightMap.get(t.flightId))
  );
  const exceptionBags = state.baggageItems.filter(
    (b) => b.status === 'Exception' || b.status === 'Mishandled'
  );

  const nextFlights = [...state.flights]
    .filter((f) => f.status !== 'Arrived' && f.status !== 'Departed' && f.status !== 'Cancelled')
    .sort((a, b) => a.estimatedTime.localeCompare(b.estimatedTime))
    .slice(0, 8);

  const attentionCount =
    unassignedFlights.length +
    openIncidents.length +
    overdueTasks.length +
    criticalConnections.length +
    exceptionBags.length;

  return (
    <div className="space-y-6">
      {/* KPI strip - single hairline-divided flat bar */}
      <section
        aria-label="Key operational metrics"
        className="bg-white border border-[#E2E6EC] rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E6EC]"
      >
        <div className="p-6 space-y-2">
          <div className="text-xs font-medium text-[#64748B]">On-time performance</div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tracking-tight font-mono tabular-nums text-[#0F172A]">
              {kpis.onTimeRate.toFixed(1)}%
            </span>
          </div>
          <div className="text-xs text-[#475569] tabular-nums">
            {kpis.delayedCount} delayed of {kpis.totalFlights} active flights
          </div>
        </div>

        <div className="p-6 space-y-2">
          <div className="text-xs font-medium text-[#64748B]">Active gates</div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tracking-tight font-mono tabular-nums text-[#0F172A]">
              {kpis.activeGates}
              <span className="text-lg font-normal text-[#64748B]">/{kpis.operationalGates}</span>
            </span>
          </div>
          <div className="text-xs text-[#475569] tabular-nums">
            {kpis.totalGates - kpis.operationalGates} in maintenance · {kpis.activeConflicts} conflicts
          </div>
        </div>

        <div className="p-6 space-y-2">
          <div className="text-xs font-medium text-[#64748B]">Turnaround completion</div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tracking-tight font-mono tabular-nums text-[#0F172A]">
              {kpis.turnaroundCompletionRate.toFixed(1)}%
            </span>
          </div>
          <div className="text-xs text-[#475569] tabular-nums">
            {kpis.completedTasks}/{kpis.totalTasks} tasks done ·{' '}
            <span className={kpis.overdueTasks > 0 ? 'text-[#B91C1C] font-medium' : ''}>
              {kpis.overdueTasks} overdue
            </span>
          </div>
        </div>

        <div className="p-6 space-y-2">
          <div className="text-xs font-medium text-[#64748B]">Baggage exception rate</div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tracking-tight font-mono tabular-nums text-[#0F172A]">
              {kpis.baggageExceptionRate.toFixed(1)}%
            </span>
          </div>
          <div className="text-xs text-[#475569] tabular-nums">
            <span className={kpis.exceptionBags > 0 ? 'text-[#B91C1C] font-medium' : ''}>
              {kpis.exceptionBags} exceptions
            </span>{' '}
            of {kpis.totalBags} tracked tags
          </div>
        </div>
      </section>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Upcoming Movements */}
        <section className="lg:col-span-7 bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#E2E6EC]">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Next scheduled movements</h2>
              <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                Reference clock {state.meta.currentSimTime} UTC · {state.meta.airportCode}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('flights')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B57D0] hover:text-[#0846AD] whitespace-nowrap shrink-0"
            >
              Open flight board
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {nextFlights.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              No active upcoming movements in the current schedule.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                    <th className="py-2.5 pl-6 pr-3">Flight</th>
                    <th className="py-2.5 px-3">Route</th>
                    <th className="py-2.5 px-3 text-right">Est. UTC</th>
                    <th className="py-2.5 px-3">Gate</th>
                    <th className="py-2.5 pl-3 pr-6">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC] text-sm">
                  {nextFlights.map((flight) => (
                    <tr
                      key={flight.id}
                      onClick={() => onEditFlight(flight)}
                      className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                    >
                      <td className="py-3 pl-6 pr-3">
                        <div className="flex items-center gap-2">
                          {flight.direction === 'ARR' ? (
                            <PlaneLanding className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                          ) : (
                            <PlaneTakeoff className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                          )}
                          <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                            {flight.flightNumber}
                          </span>
                        </div>
                        <div className="text-xs text-[#64748B] pl-5.5 truncate max-w-[160px]">
                          {flight.airline} · {flight.aircraftType}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[#334155] whitespace-nowrap">
                        {flight.origin} → {flight.destination}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="text-[#0F172A] font-medium">{flight.estimatedTime}</span>
                        {flight.delayMinutes > 0 && (
                          <div className="text-xs text-[#B45309]">+{flight.delayMinutes}m</div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs whitespace-nowrap">
                        <span
                          className={
                            flight.gateId ? 'text-[#0F172A] font-medium' : 'text-[#B91C1C] font-medium'
                          }
                        >
                          {getGateCode(flight.gateId, state.gates)}
                        </span>
                        <span className="text-[#64748B]"> · T{flight.terminal}</span>
                      </td>
                      <td className={`py-3 pl-3 pr-6 text-xs whitespace-nowrap ${getFlightStatusTone(flight.status)}`}>
                        {flight.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Attention Queue */}
        <section className="lg:col-span-5 bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#E2E6EC]">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Attention queue</h2>
              <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                {attentionCount} items requiring dispatch review
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenCopilot(
                  'Assign an available compatible gate for unassigned flight DL2210 and propose a recovery plan to reduce delays without creating gate overlaps.'
                )
              }
              className="text-xs font-medium text-[#0B57D0] hover:text-[#0846AD] whitespace-nowrap shrink-0"
            >
              Draft recovery plan
            </button>
          </div>

          <div className="divide-y divide-[#E2E6EC]">
            {openIncidents.slice(0, 3).map((inc) => (
              <div key={inc.id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#0F172A]">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        inc.severity === 'High' ? 'text-[#B91C1C]' : 'text-[#B45309]'
                      }`}
                    />
                    <span className="truncate">{inc.title}</span>
                  </div>
                  <p className="text-xs text-[#64748B] truncate">
                    {inc.severity} · {inc.category} · {inc.location}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('incidents')}
                  className="text-xs font-medium text-[#0B57D0] hover:underline whitespace-nowrap shrink-0 pt-0.5"
                >
                  Open log
                </button>
              </div>
            ))}

            {unassignedFlights.map((f) => (
              <div key={f.id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#0F172A]">
                    <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
                    <span className="font-mono">{f.flightNumber}</span>
                    <span className="font-normal text-[#475569]">needs gate</span>
                  </div>
                  <p className="text-xs text-[#64748B] truncate">
                    {f.origin} → {f.destination} · {f.estimatedTime} UTC · {f.aircraftSize}-body
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('gates')}
                  className="text-xs font-medium text-[#0B57D0] hover:underline whitespace-nowrap shrink-0 pt-0.5"
                >
                  Assign gate
                </button>
              </div>
            ))}

            {overdueTasks.slice(0, 3).map((task) => {
              const flight = state.flights.find((f) => f.id === task.flightId);
              return (
                <div key={task.id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#0F172A]">
                      <Clock className="w-4 h-4 text-[#B45309] shrink-0" />
                      <span className="truncate">{task.taskName}</span>
                    </div>
                    <p className="text-xs text-[#64748B] tabular-nums">
                      {flight?.flightNumber ?? task.flightId} · Due {task.dueTime} UTC · {task.team}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('turnarounds')}
                    className="text-xs font-medium text-[#0B57D0] hover:underline whitespace-nowrap shrink-0 pt-0.5"
                  >
                    Review
                  </button>
                </div>
              );
            })}

            {criticalConnections.slice(0, 3).map((risk) => (
              <div key={risk.link.id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#0F172A]">
                    <GitCompareArrows className="w-4 h-4 text-[#B91C1C] shrink-0" />
                    <span className="font-mono text-xs">
                      {risk.inboundFlight.flightNumber} → {risk.outboundFlight.flightNumber}
                    </span>
                    <span className="text-xs text-[#B91C1C]">{risk.riskLevel}</span>
                  </div>
                  <p className="text-xs text-[#64748B] tabular-nums truncate">
                    {risk.link.passengerCount} pax · {risk.availableMinutes}m avail (min {risk.link.minConnectMinutes}m)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('irrops')}
                  className="text-xs font-medium text-[#0B57D0] hover:underline whitespace-nowrap shrink-0 pt-0.5"
                >
                  Resolve
                </button>
              </div>
            ))}

            {exceptionBags.slice(0, 3).map((bag) => {
              const flight = state.flights.find((f) => f.id === bag.flightId);
              return (
                <div key={bag.id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#0F172A]">
                      <Luggage className="w-4 h-4 text-[#B91C1C] shrink-0" />
                      <span className="font-mono text-xs">{bag.tagNumber}</span>
                      <span className="text-xs text-[#B91C1C]">{bag.status}</span>
                    </div>
                    <p className="text-xs text-[#64748B] line-clamp-1">
                      {flight?.flightNumber ?? bag.flightId} · {bag.exceptionReason ?? bag.carouselOrBay}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('baggage')}
                    className="text-xs font-medium text-[#0B57D0] hover:underline whitespace-nowrap shrink-0 pt-0.5"
                  >
                    Inspect
                  </button>
                </div>
              );
            })}

            {unassignedFlights.length === 0 &&
              openIncidents.length === 0 &&
              overdueTasks.length === 0 &&
              criticalConnections.length === 0 &&
              exceptionBags.length === 0 && (
              <div className="px-6 py-10 text-center text-sm text-[#64748B]">
                All flights, turnarounds, connections, incidents, and baggage routes are operating normally.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
