import { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, GripVertical, Wrench } from 'lucide-react';
import {
  checkGateCompatibility,
  computeFlightWindow,
  findAllGateConflicts,
  parseTimeToMinutes,
} from '../../shared/ops.ts';
import type { Flight, Gate, Terminal } from '../../shared/types.ts';

interface GateMatrixViewProps {
  flights: Flight[];
  gates: Gate[];
  currentSimTime: string;
  canEdit: boolean;
  onAssignGate: (flightId: string, gateId: string | null) => Promise<string[]>;
  onToggleGateMaintenance: (gateId: string, status: Gate['status']) => Promise<Flight[]>;
  onEditFlight: (flight: Flight) => void;
}

const TIMELINE_START_MIN = 12 * 60; // 12:00 UTC
const TIMELINE_END_MIN = 18 * 60; // 18:00 UTC
const TIMELINE_SPAN = TIMELINE_END_MIN - TIMELINE_START_MIN;
const HOUR_TICKS = ['12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'];

export function GateMatrixView({
  flights,
  gates,
  currentSimTime,
  canEdit,
  onAssignGate,
  onToggleGateMaintenance,
  onEditFlight,
}: GateMatrixViewProps) {
  const [terminalFilter, setTerminalFilter] = useState<'ALL' | Terminal>('ALL');
  const [draggingFlightId, setDraggingFlightId] = useState<string | null>(null);
  const [hoverGateId, setHoverGateId] = useState<string | null>(null);
  const [selectedFlightId, setSelectedFlightId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'error' | 'warning' | 'success';
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const visibleGates = useMemo(
    () => (terminalFilter === 'ALL' ? gates : gates.filter((g) => g.terminal === terminalFilter)),
    [gates, terminalFilter]
  );

  const unassignedFlights = useMemo(
    () => flights.filter((f) => f.gateId === null && f.status !== 'Cancelled'),
    [flights]
  );

  const activeConflicts = useMemo(() => findAllGateConflicts(flights, gates), [flights, gates]);
  const selectedFlight = useMemo(
    () => (selectedFlightId ? flights.find((f) => f.id === selectedFlightId) ?? null : null),
    [flights, selectedFlightId]
  );

  const currentLinePct = Math.max(
    0,
    Math.min(100, ((parseTimeToMinutes(currentSimTime) - TIMELINE_START_MIN) / TIMELINE_SPAN) * 100)
  );

  const executeAssign = async (flightId: string, gateId: string | null) => {
    const flight = flights.find((f) => f.id === flightId);
    if (!flight) return;
    if (flight.gateId === gateId) return;

    setBusy(true);
    setFeedback(null);
    try {
      const warnings = await onAssignGate(flightId, gateId);
      const targetGate = gateId ? gates.find((g) => g.id === gateId) : null;
      if (warnings.length > 0) {
        setFeedback({
          type: 'warning',
          message: `Assigned ${flight.flightNumber} to ${
            targetGate ? `Gate ${targetGate.code}` : 'Unassigned'
          }. Note: ${warnings.join(' ')}`,
        });
      } else {
        setFeedback({
          type: 'success',
          message: `${flight.flightNumber} assigned to ${
            targetGate ? `Gate ${targetGate.code} (Terminal ${targetGate.terminal})` : 'Unassigned dock'
          }.`,
        });
      }
      setSelectedFlightId(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gate assignment rejected by server.',
      });
    } finally {
      setBusy(false);
      setDraggingFlightId(null);
      setHoverGateId(null);
    }
  };

  const getBlockStyle = (flight: Flight) => {
    const w = computeFlightWindow(flight);
    const startClamped = Math.max(TIMELINE_START_MIN, w.start);
    const endClamped = Math.min(TIMELINE_END_MIN, w.end);
    const left = ((startClamped - TIMELINE_START_MIN) / TIMELINE_SPAN) * 100;
    const width = Math.max(4, ((endClamped - startClamped) / TIMELINE_SPAN) * 100);
    return { left: `${left}%`, width: `${width}%` };
  };

  const getBlockColors = (flight: Flight) => {
    if (selectedFlightId === flight.id) {
      return 'bg-[#0B57D0] text-white border-[#0846AD]';
    }
    if (flight.status === 'Delayed' || flight.status === 'Hold') {
      return 'bg-[#FFFBEB] text-[#92400E] border-[#F59E0B]';
    }
    if (flight.status === 'Boarding') {
      return 'bg-[#EBF2FE] text-[#0846AD] border-[#0B57D0]';
    }
    if (flight.status === 'Arrived' || flight.status === 'Departed') {
      return 'bg-[#F0FDF4] text-[#166534] border-[#86EFAC]';
    }
    return 'bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]';
  };

  return (
    <div className="space-y-5">
      {/* Feedback banner */}
      {feedback && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-3 px-4 py-3 text-sm rounded-lg border ${
            feedback.type === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : feedback.type === 'warning'
              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
              : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : feedback.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeConflicts.length > 0 && (
        <div className="flex items-center gap-2.5 px-4 py-3 text-sm rounded-lg border bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {activeConflicts.length} active gate overlap{activeConflicts.length === 1 ? '' : 's'} detected in the schedule.
          </span>
        </div>
      )}

      {/* Unassigned / quick-assign dock */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg px-6 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Gate allocation matrix
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Drag any flight block onto a gate row, or select a flight and click a target gate. Server enforces overlap and body-size checks.
            </p>
          </div>
          <div
            className="inline-flex items-center bg-[#F1F3F6] p-1 rounded-md"
            role="group"
            aria-label="Filter gates by terminal"
          >
            {(['ALL', 'A', 'B', 'C'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTerminalFilter(t)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  terminalFilter === t
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {t === 'ALL' ? 'All terminals' : `Terminal ${t}`}
              </button>
            ))}
          </div>
        </div>

        {/* Unassigned holding strip */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const id = e.dataTransfer.getData('text/plain') || draggingFlightId;
            if (id) void executeAssign(id, null);
          }}
          className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#E2E6EC]"
        >
          <span className="text-xs font-medium text-[#475569] mr-1">
            Unassigned ({unassignedFlights.length}):
          </span>
          {unassignedFlights.length === 0 ? (
            <span className="text-xs text-[#64748B]">Every active flight has a gate assigned.</span>
          ) : (
            unassignedFlights.map((flight) => (
              <button
                key={flight.id}
                type="button"
                draggable
                onDragStart={(e) => {
                  setDraggingFlightId(flight.id);
                  e.dataTransfer.setData('text/plain', flight.id);
                }}
                onDragEnd={() => {
                  setDraggingFlightId(null);
                  setHoverGateId(null);
                }}
                onClick={() =>
                  setSelectedFlightId((prev) => (prev === flight.id ? null : flight.id))
                }
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs border rounded-md transition-colors cursor-grab active:cursor-grabbing ${
                  selectedFlightId === flight.id
                    ? 'bg-[#0B57D0] text-white border-[#0846AD]'
                    : 'bg-[#FFFBEB] text-[#92400E] border-[#F59E0B] hover:bg-[#FEF3C7]'
                }`}
              >
                <GripVertical className="w-3.5 h-3.5 opacity-70" />
                <span className="font-mono font-semibold">{flight.flightNumber}</span>
                <span>{flight.estimatedTime}</span>
                <span className="capitalize opacity-80">{flight.aircraftSize}</span>
              </button>
            ))
          )}

          {selectedFlight && (
            <div className="ml-auto flex items-center gap-2 text-xs text-[#0B57D0] font-medium">
              <span>
                Selected: <span className="font-mono">{selectedFlight.flightNumber}</span> — click a gate row to assign
              </span>
              <button
                type="button"
                onClick={() => setSelectedFlightId(null)}
                className="underline text-[#475569]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Matrix Grid */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[900px]">
            {/* Time Header */}
            <div className="grid grid-cols-[190px_1fr] border-b border-[#E2E6EC] bg-[#F8FAFC]">
              <div className="px-4 py-2.5 text-xs font-medium text-[#64748B] border-r border-[#E2E6EC]">
                Gate · Capabilities
              </div>
              <div className="relative h-9 flex items-center px-3">
                {HOUR_TICKS.map((tick, idx) => (
                  <span
                    key={tick}
                    style={{ left: `${(idx / (HOUR_TICKS.length - 1)) * 100}%` }}
                    className="absolute text-[11px] font-mono text-[#64748B] tabular-nums -translate-x-1/2 first:translate-x-0 last:-translate-x-full px-1"
                  >
                    {tick}
                  </span>
                ))}
              </div>
            </div>

            {/* Gate Rows */}
            <div className="divide-y divide-[#E2E6EC]">
              {visibleGates.map((gate) => {
                const gateFlights = flights.filter(
                  (f) => f.gateId === gate.id && f.status !== 'Cancelled'
                );
                const compatForSelected = selectedFlight
                  ? checkGateCompatibility(selectedFlight, gate)
                  : null;
                const compatForDragged =
                  draggingFlightId
                    ? (() => {
                        const df = flights.find((f) => f.id === draggingFlightId);
                        return df ? checkGateCompatibility(df, gate) : null;
                      })()
                    : null;
                const activeCompat = compatForDragged ?? compatForSelected;
                const isDropTarget = hoverGateId === gate.id;

                return (
                  <div
                    key={gate.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (hoverGateId !== gate.id) setHoverGateId(gate.id);
                    }}
                    onDragLeave={() => {
                      if (hoverGateId === gate.id) setHoverGateId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData('text/plain') || draggingFlightId;
                      if (id) void executeAssign(id, gate.id);
                    }}
                    onClick={() => {
                      if (selectedFlight && !busy) {
                        void executeAssign(selectedFlight.id, gate.id);
                      }
                    }}
                    className={`grid grid-cols-[190px_1fr] min-h-[54px] transition-colors ${
                      gate.status === 'Maintenance'
                        ? 'bg-[#F8FAFC]'
                        : isDropTarget
                        ? activeCompat?.compatible === false
                          ? 'bg-[#FEF2F2]'
                          : 'bg-[#EBF2FE]'
                        : selectedFlight
                        ? activeCompat?.compatible
                          ? 'hover:bg-[#EBF2FE]/60 cursor-pointer'
                          : 'opacity-75 cursor-not-allowed'
                        : ''
                    }`}
                  >
                    {/* Gate Label */}
                    <div className="px-4 py-2 border-r border-[#E2E6EC] flex flex-col justify-center">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-[#0F172A]">
                          {gate.code}
                        </span>
                        <span className="text-[11px] text-[#64748B]">
                          T{gate.terminal}
                          {gate.internationalCapable ? ' · INTL' : ''}
                        </span>
                        {canEdit ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async (e) => {
                              e.stopPropagation();
                              const nextStatus =
                                gate.status === 'Maintenance' ? 'Operational' : 'Maintenance';
                              setBusy(true);
                              setFeedback(null);
                              try {
                                const affected = await onToggleGateMaintenance(gate.id, nextStatus);
                                if (nextStatus === 'Maintenance' && affected.length > 0) {
                                  setFeedback({
                                    type: 'warning',
                                    message: `Gate ${gate.code} set to maintenance. Affected active flights: ${affected
                                      .map((f) => f.flightNumber)
                                      .join(', ')}. Reassign them to avoid dispatch delays.`,
                                  });
                                } else {
                                  setFeedback({
                                    type: 'success',
                                    message:
                                      nextStatus === 'Maintenance'
                                        ? `Gate ${gate.code} taken offline for maintenance.`
                                        : `Gate ${gate.code} returned to operational status.`,
                                  });
                                }
                              } catch (err) {
                                setFeedback({
                                  type: 'error',
                                  message:
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to update gate status.',
                                });
                              } finally {
                                setBusy(false);
                              }
                            }}
                            title={
                              gate.status === 'Maintenance'
                                ? `Reopen Gate ${gate.code}`
                                : `Set Gate ${gate.code} offline for maintenance`
                            }
                            aria-label={
                              gate.status === 'Maintenance'
                                ? `Reopen Gate ${gate.code}`
                                : `Toggle maintenance for Gate ${gate.code}`
                            }
                            className={`ml-auto p-1 rounded transition-colors ${
                              gate.status === 'Maintenance'
                                ? 'text-[#B45309] bg-[#FEF3C7] hover:bg-[#FDE68A]'
                                : 'text-[#94A3B8] hover:text-[#B45309] hover:bg-[#FEF3C7]/60'
                            }`}
                          >
                            <Wrench className="w-3.5 h-3.5" />
                          </button>
                        ) : gate.status === 'Maintenance' ? (
                          <Wrench className="w-3.5 h-3.5 text-[#B45309] ml-auto" aria-label="Maintenance" />
                        ) : null}
                      </div>
                      <div className="text-[11px] text-[#64748B] capitalize">
                        {gate.status === 'Maintenance'
                          ? 'Offline — maintenance'
                          : gate.supportedSizes.join(', ')}
                      </div>
                    </div>

                    {/* Timeline Track */}
                    <div className="relative h-[54px] px-2">
                      {/* Hour gridlines */}
                      {HOUR_TICKS.slice(1, -1).map((_, idx) => (
                        <div
                          key={idx}
                          style={{ left: `${((idx + 1) / (HOUR_TICKS.length - 1)) * 100}%` }}
                          className="absolute top-0 bottom-0 w-px bg-[#F1F3F6] pointer-events-none"
                        />
                      ))}
                      {/* Current time indicator */}
                      <div
                        style={{ left: `${currentLinePct}%` }}
                        className="absolute top-0 bottom-0 w-px bg-[#0B57D0]/60 pointer-events-none z-10"
                        title={`Reference UTC ${currentSimTime}`}
                      />

                      {gateFlights.map((flight) => {
                        const style = getBlockStyle(flight);
                        return (
                          <button
                            key={flight.id}
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              setDraggingFlightId(flight.id);
                              e.dataTransfer.setData('text/plain', flight.id);
                            }}
                            onDragEnd={() => {
                              setDraggingFlightId(null);
                              setHoverGateId(null);
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (selectedFlightId === flight.id) {
                                setSelectedFlightId(null);
                              } else {
                                setSelectedFlightId(flight.id);
                              }
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              onEditFlight(flight);
                            }}
                            style={style}
                            title={`${flight.flightNumber} (${flight.origin}→${flight.destination}) · ${flight.estimatedTime} UTC · ${flight.aircraftType} · Double-click to edit`}
                            className={`absolute top-2 bottom-2 border rounded px-2 text-left flex flex-col justify-center overflow-hidden cursor-grab active:cursor-grabbing z-20 transition-shadow hover:shadow-xs ${getBlockColors(
                              flight
                            )}`}
                          >
                            <div className="flex items-center gap-1.5 leading-none">
                              <span className="font-mono text-xs font-semibold truncate">
                                {flight.flightNumber}
                              </span>
                              <span className="text-[10px] font-mono opacity-80 shrink-0">
                                {flight.direction}
                              </span>
                            </div>
                            <div className="text-[10px] opacity-80 truncate mt-0.5 font-mono tabular-nums">
                              {flight.estimatedTime} · {flight.aircraftSize}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Clean legend footer */}
        <div className="px-6 py-3 border-t border-[#E2E6EC] bg-[#F8FAFC] flex flex-wrap items-center gap-5 text-xs text-[#475569]">
          <span className="font-medium text-[#0F172A]">Legend:</span>
          <span>Scheduled — slate</span>
          <span className="text-[#0846AD]">Boarding — blue</span>
          <span className="text-[#92400E]">Delayed / Hold — amber</span>
          <span className="text-[#166534]">Arrived / Departed — green</span>
          <span className="ml-auto font-mono tabular-nums text-[#0B57D0]">
            Blue vertical rule: {currentSimTime} UTC
          </span>
        </div>
      </section>
    </div>
  );
}
