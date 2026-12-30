import { useMemo, useState } from 'react';
import { CheckCircle2, Circle, Clock, Loader2 } from 'lucide-react';
import { isTaskOverdue } from '../../shared/ops.ts';
import type { Flight, Gate, TurnaroundTask, TurnaroundTaskStatus } from '../../shared/types.ts';
import { getGateCode, getTaskStatusTone } from '../lib/format.ts';

interface TurnaroundViewProps {
  flights: Flight[];
  gates: Gate[];
  tasks: TurnaroundTask[];
  currentSimDate: string;
  currentSimTime: string;
  canEdit: boolean;
  onToggleTask: (taskId: string, status: TurnaroundTaskStatus) => Promise<void>;
}

function nextTaskStatus(current: TurnaroundTaskStatus): TurnaroundTaskStatus {
  if (current === 'Pending') return 'In Progress';
  if (current === 'In Progress') return 'Completed';
  return 'Pending';
}

export function TurnaroundView({
  flights,
  gates,
  tasks,
  currentSimDate,
  currentSimTime,
  canEdit,
  onToggleTask,
}: TurnaroundViewProps) {
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const groupedFlights = useMemo(() => {
    const flightIds = Array.from(new Set(tasks.map((t) => t.flightId)));
    return flightIds
      .map((id) => {
        const flight = flights.find((f) => f.id === id);
        if (!flight) return null;
        const flightTasks = tasks
          .filter((t) => t.flightId === id)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const completed = flightTasks.filter((t) => t.status === 'Completed').length;
        const overdue = flightTasks.filter((t) =>
          isTaskOverdue(t, currentSimTime, currentSimDate, flight)
        ).length;
        return {
          flight,
          tasks: flightTasks,
          completed,
          total: flightTasks.length,
          overdue,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .filter((x) => (!onlyOverdue ? true : x.overdue > 0))
      .sort((a, b) => b.overdue - a.overdue || a.flight.estimatedTime.localeCompare(b.flight.estimatedTime));
  }, [flights, tasks, currentSimDate, currentSimTime, onlyOverdue]);

  const [selectedFlightId, setSelectedFlightId] = useState<string | null>(null);
  const activeGroup =
    groupedFlights.find((g) => g.flight.id === selectedFlightId) ?? groupedFlights[0] ?? null;

  const handleStatusToggle = async (taskId: string, nextStatus: TurnaroundTaskStatus) => {
    setBusyTaskId(taskId);
    try {
      await onToggleTask(taskId, nextStatus);
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">Turnaround checklists</h2>
          <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
            Reference UTC {currentSimTime} ·{' '}
            {canEdit
              ? 'Click a task to cycle Pending → In Progress → Completed'
              : 'Read-only role (view checklists only)'}
          </p>
        </div>

        <div className="inline-flex items-center bg-[#F1F3F6] p-1 rounded-md">
          <button
            type="button"
            onClick={() => setOnlyOverdue(false)}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
              !onlyOverdue ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            All turnarounds
          </button>
          <button
            type="button"
            onClick={() => setOnlyOverdue(true)}
            className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
              onlyOverdue ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Overdue only
          </button>
        </div>
      </div>

      {groupedFlights.length === 0 ? (
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-12 text-center space-y-2">
          <p className="text-sm font-medium text-[#0F172A]">No matching turnaround checklists</p>
          <p className="text-xs text-[#64748B]">
            {onlyOverdue
              ? 'All scheduled ground tasks are currently on time.'
              : 'Turnaround tasks will appear automatically when flights are scheduled.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Flight turnaround list */}
          <aside className="lg:col-span-4 bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC] overflow-hidden">
            {groupedFlights.map((group) => {
              const isSelected = activeGroup?.flight.id === group.flight.id;
              const pct = group.total > 0 ? Math.round((group.completed / group.total) * 100) : 0;
              return (
                <button
                  key={group.flight.id}
                  type="button"
                  onClick={() => setSelectedFlightId(group.flight.id)}
                  className={`w-full text-left px-5 py-3.5 transition-colors space-y-2 ${
                    isSelected ? 'bg-[#EBF2FE]/70' : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-sm font-semibold text-[#0F172A]">
                        {group.flight.flightNumber}
                      </span>
                      <span className="text-xs text-[#64748B] truncate">
                        Gate {getGateCode(group.flight.gateId, gates)}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-[#475569] tabular-nums shrink-0">
                      {group.completed}/{group.total}
                    </span>
                  </div>

                  <div className="h-1.5 w-full bg-[#E2E6EC] rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        group.overdue > 0
                          ? 'bg-[#B91C1C]'
                          : pct === 100
                          ? 'bg-[#15803D]'
                          : 'bg-[#0B57D0]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#64748B] font-mono tabular-nums">
                      Est. {group.flight.estimatedTime} UTC · {group.flight.origin}→{group.flight.destination}
                    </span>
                    {group.overdue > 0 && (
                      <span className="text-[#B91C1C] font-medium tabular-nums">
                        {group.overdue} overdue
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Active Flight Checklist */}
          {activeGroup && (
            <section className="lg:col-span-8 bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-base font-semibold font-mono text-[#0F172A]">
                      {activeGroup.flight.flightNumber}
                    </h3>
                    <span className="text-sm text-[#475569]">
                      {activeGroup.flight.airline} · {activeGroup.flight.aircraftType}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                    Gate {getGateCode(activeGroup.flight.gateId, gates)} / Terminal {activeGroup.flight.terminal} · Est. {activeGroup.flight.estimatedTime} UTC · {activeGroup.completed} of {activeGroup.total} complete
                  </p>
                </div>
                {activeGroup.overdue > 0 && (
                  <span className="text-xs font-medium text-[#B91C1C] tabular-nums">
                    {activeGroup.overdue} task{activeGroup.overdue === 1 ? '' : 's'} past due
                  </span>
                )}
              </div>

              <div className="divide-y divide-[#E2E6EC]">
                {activeGroup.tasks.map((task) => {
                  const overdue = isTaskOverdue(task, currentSimTime, currentSimDate, activeGroup.flight);
                  const isBusy = busyTaskId === task.id;
                  return (
                    <div
                      key={task.id}
                      className={`px-6 py-4 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                        overdue ? 'bg-[#FEF2F2]/60' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!canEdit || isBusy}
                        onClick={() => handleStatusToggle(task.id, nextTaskStatus(task.status))}
                        className="flex items-start gap-3 text-left flex-1 min-w-[220px] disabled:cursor-default"
                      >
                        {isBusy ? (
                          <Loader2 className="w-5 h-5 text-[#0B57D0] animate-spin shrink-0 mt-0.5" />
                        ) : task.status === 'Completed' ? (
                          <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
                        ) : task.status === 'In Progress' ? (
                          <Clock className="w-5 h-5 text-[#0B57D0] shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="w-5 h-5 text-[#94A3B8] shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-0.5">
                          <div
                            className={`text-sm font-medium ${
                              task.status === 'Completed'
                                ? 'text-[#475569] line-through'
                                : 'text-[#0F172A]'
                            }`}
                          >
                            {task.taskName}
                          </div>
                          <div className="text-xs text-[#64748B] tabular-nums">
                            {task.team} · Due {task.dueTime} UTC
                            {task.completedAt ? ` · Completed ${task.completedAt} UTC` : ''}
                            {task.updatedBy ? ` · ${task.updatedBy}` : ''}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className={`text-xs ${getTaskStatusTone(task.status, overdue)}`}>
                          {overdue ? 'Overdue' : task.status}
                        </span>
                        {canEdit && (
                          <select
                            aria-label={`Set status for ${task.taskName}`}
                            value={task.status}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleStatusToggle(task.id, e.target.value as TurnaroundTaskStatus)
                            }
                            className="text-xs bg-white border border-[#CBD2DC] rounded-md px-2.5 py-1.5 text-[#0F172A]"
                          >
                            <option value="Pending">Pending</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
