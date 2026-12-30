import { useMemo, useState } from 'react';
import { AlertTriangle, Truck, Users } from 'lucide-react';
import { DEFAULT_SIM_DATE, toEpochMinutes } from '../../shared/ops.ts';
import type { AirportState, EquipmentStatus, GroundEquipment } from '../../shared/types.ts';

interface CrewEquipmentViewProps {
  state: AirportState;
  canEdit: boolean;
  onUpdateEquipment: (
    equipmentId: string,
    payload: { status?: EquipmentStatus; assignedFlightId?: string | null }
  ) => Promise<void>;
}

export function CrewEquipmentView({
  state,
  canEdit,
  onUpdateEquipment,
}: CrewEquipmentViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'ALL' | GroundEquipment['type']>('ALL');

  const activeFlights = useMemo(
    () =>
      state.flights
        .filter((f) => f.status !== 'Arrived' && f.status !== 'Departed' && f.status !== 'Cancelled')
        .sort((a, b) => a.estimatedTime.localeCompare(b.estimatedTime)),
    [state.flights]
  );

  // Detect wide-body bottleneck: 2+ active wide-body flights within 90m of current sim date/time
  const wideBodyPeakCount = useMemo(() => {
    const nowAbs = toEpochMinutes(
      state.meta.currentSimDate || DEFAULT_SIM_DATE,
      state.meta.currentSimTime
    );
    return activeFlights.filter((f) => {
      if (f.aircraftSize !== 'wide') return false;
      const fltAbs = toEpochMinutes(f.flightDate || DEFAULT_SIM_DATE, f.estimatedTime);
      return Math.abs(fltAbs - nowAbs) <= 90;
    }).length;
  }, [activeFlights, state.meta.currentSimDate, state.meta.currentSimTime]);

  const teamStats = useMemo(() => {
    return state.crewShifts.map((shift) => {
      const assigned = state.turnaroundTasks.filter(
        (t) => t.team === shift.team && t.status !== 'Completed'
      );
      const inProgress = assigned.filter((t) => t.status === 'In Progress').length;
      return {
        shift,
        openTasks: assigned.length,
        inProgress,
      };
    });
  }, [state.crewShifts, state.turnaroundTasks]);

  const filteredEquipment = useMemo(
    () =>
      typeFilter === 'ALL'
        ? state.equipment
        : state.equipment.filter((e) => e.type === typeFilter),
    [state.equipment, typeFilter]
  );

  const handleEquipChange = async (
    id: string,
    payload: { status?: EquipmentStatus; assignedFlightId?: string | null }
  ) => {
    setBusyId(id);
    try {
      await onUpdateEquipment(id, payload);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {wideBodyPeakCount >= 2 && (
        <div className="flex items-start gap-2.5 px-4 py-3 text-sm rounded-lg border bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Wide-body turnaround peak: <strong>{wideBodyPeakCount} wide-body flights</strong> active within ±90 minutes of {state.meta.currentSimTime} UTC. Verify pushback tug, fuel tanker, and catering truck allocation below.
          </span>
        </div>
      )}

      {/* Crew shift workload */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E6EC] flex items-center gap-2">
          <Users className="w-4 h-4 text-[#64748B]" />
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">Crew shifts & workload</h2>
            <p className="text-xs text-[#64748B]">
              Active shift leads, headcount, and open turnaround tasks per ground team
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                <th className="py-2.5 pl-6 pr-3">Team</th>
                <th className="py-2.5 px-3">Shift lead</th>
                <th className="py-2.5 px-3">Window</th>
                <th className="py-2.5 px-3">Base</th>
                <th className="py-2.5 px-3 text-right">Headcount</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Open / Active tasks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EC] text-sm">
              {teamStats.map(({ shift, openTasks, inProgress }) => (
                <tr key={shift.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 pl-6 pr-3 font-medium text-[#0F172A]">{shift.team}</td>
                  <td className="py-3 px-3 text-xs text-[#334155]">{shift.lead}</td>
                  <td className="py-3 px-3 font-mono text-xs text-[#64748B] tabular-nums">
                    {shift.shiftWindow}
                  </td>
                  <td className="py-3 px-3 text-xs text-[#475569]">Term {shift.terminal}</td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-[#0F172A] tabular-nums">
                    {shift.headcount}
                  </td>
                  <td className="py-3 pl-3 pr-6 text-right font-mono text-xs tabular-nums">
                    <span className={openTasks >= 5 ? 'text-[#B45309] font-semibold' : 'text-[#0F172A]'}>
                      {openTasks} open
                    </span>
                    <span className="text-[#64748B]"> · {inProgress} active</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* GSE equipment fleet */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#64748B]" />
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Ground support equipment (GSE)</h2>
              <p className="text-xs text-[#64748B]">
                Assign pushback tugs, fuel tankers, catering trucks, and belt loaders to active flights
              </p>
            </div>
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | GroundEquipment['type'])}
            aria-label="Filter equipment type"
            className="px-3 py-1.5 text-xs bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
          >
            <option value="ALL">All equipment types</option>
            <option value="Pushback Tug">Pushback Tug</option>
            <option value="Fuel Tanker">Fuel Tanker</option>
            <option value="Catering Truck">Catering Truck</option>
            <option value="Belt Loader">Belt Loader</option>
            <option value="De-Icing Rig">De-Icing Rig</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                <th className="py-2.5 pl-6 pr-3">Asset</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Terminal</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 pr-6">Assigned flight</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EC] text-sm">
              {filteredEquipment.map((eq) => {
                const isBusy = busyId === eq.id;
                const statusTone =
                  eq.status === 'Available'
                    ? 'text-[#15803D] font-medium'
                    : eq.status === 'Maintenance'
                    ? 'text-[#B91C1C] font-medium'
                    : 'text-[#0B57D0] font-medium';
                return (
                  <tr key={eq.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 pl-6 pr-3 font-mono text-xs font-semibold text-[#0F172A]">
                      {eq.assetCode}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#334155]">{eq.type}</td>
                    <td className="py-3 px-3 text-xs text-[#475569]">Term {eq.terminal}</td>
                    <td className="py-3 px-3 text-xs">
                      {canEdit ? (
                        <select
                          value={eq.status}
                          disabled={isBusy}
                          aria-label={`Status for ${eq.assetCode}`}
                          onChange={(e) =>
                            void handleEquipChange(eq.id, {
                              status: e.target.value as EquipmentStatus,
                            })
                          }
                          className={`bg-transparent border border-transparent hover:border-[#CBD2DC] rounded px-1.5 py-1 text-xs ${statusTone}`}
                        >
                          <option value="Available" className="text-[#0F172A]">Available</option>
                          <option value="Assigned" className="text-[#0F172A]">Assigned</option>
                          <option value="Maintenance" className="text-[#0F172A]">Maintenance</option>
                        </select>
                      ) : (
                        <span className={statusTone}>{eq.status}</span>
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-xs">
                      {canEdit ? (
                        <select
                          value={eq.assignedFlightId ?? ''}
                          disabled={isBusy || eq.status === 'Maintenance'}
                          aria-label={`Assign flight for ${eq.assetCode}`}
                          onChange={(e) =>
                            void handleEquipChange(eq.id, {
                              assignedFlightId: e.target.value ? e.target.value : null,
                            })
                          }
                          className="px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A] disabled:opacity-50"
                        >
                          <option value="">Standby (unassigned)</option>
                          {activeFlights.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.flightNumber} ({f.estimatedTime} · {f.aircraftSize})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-mono text-[#334155]">
                          {eq.assignedFlightId
                            ? state.flights.find((f) => f.id === eq.assignedFlightId)?.flightNumber ??
                              eq.assignedFlightId
                            : 'Standby'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
