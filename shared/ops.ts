import type {
  AirportState,
  ConnectionRisk,
  Flight,
  Gate,
  GateConflict,
  OpsKpis,
  TurnaroundTask,
  UserRole,
} from './types.ts';

export const TURNAROUND_BUFFER_MINUTES = 10;

export const ROLE_LABELS: Record<UserRole, string> = {
  supervisor: 'Duty Supervisor',
  gate_controller: 'Gate Controller',
  ramp_lead: 'Ramp Lead',
  baggage_agent: 'Baggage Agent',
  viewer: 'Viewer (Read-Only)',
};

export type OpsPermission =
  | 'flights:write'
  | 'gates:write'
  | 'turnarounds:write'
  | 'baggage:write'
  | 'manifests:write'
  | 'weather:write'
  | 'clock:write'
  | 'crew:write'
  | 'irrops:write'
  | 'incidents:write'
  | 'copilot:use'
  | 'audit:undo'
  | 'system:reset';

export const ROLE_PERMISSIONS: Record<UserRole, OpsPermission[]> = {
  supervisor: [
    'flights:write',
    'gates:write',
    'turnarounds:write',
    'baggage:write',
    'manifests:write',
    'weather:write',
    'clock:write',
    'crew:write',
    'irrops:write',
    'incidents:write',
    'copilot:use',
    'audit:undo',
    'system:reset',
  ],
  gate_controller: [
    'flights:write',
    'gates:write',
    'weather:write',
    'irrops:write',
    'incidents:write',
    'copilot:use',
    'audit:undo',
  ],
  ramp_lead: ['turnarounds:write', 'crew:write', 'gates:write', 'incidents:write'],
  baggage_agent: ['baggage:write', 'manifests:write', 'irrops:write'],
  viewer: [],
};

export function hasPermission(role: UserRole, permission: OpsPermission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const DEFAULT_SIM_DATE = '2026-12-30';

export function parseTimeToMinutes(time: string): number {
  const [hStr, mStr] = time.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function formatMinutesToTime(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function toEpochMinutes(dateStr: string, timeStr: string): number {
  const [y, mo, d] = (dateStr || DEFAULT_SIM_DATE).split('-').map(Number);
  const [h, m] = timeStr.split(':').map(Number);
  if ([y, mo, d, h, m].some((n) => Number.isNaN(n))) return 0;
  return Math.floor(Date.UTC(y, mo - 1, d, h, m) / 60000);
}

export function addMinutesToDateAndTime(
  dateStr: string,
  timeStr: string,
  deltaMinutes: number
): { date: string; time: string } {
  const nextEpochMin = toEpochMinutes(dateStr, timeStr) + Math.round(deltaMinutes);
  const dt = new Date(nextEpochMin * 60000);
  const date = dt.toISOString().slice(0, 10);
  const time = dt.toISOString().slice(11, 16);
  return { date, time };
}

export function computeFlightWindow(flight: Flight): { start: number; end: number } {
  const est = parseTimeToMinutes(flight.estimatedTime);
  if (flight.direction === 'ARR') {
    return {
      start: est,
      end: est + flight.blockMinutes,
    };
  }
  return {
    start: Math.max(0, est - flight.blockMinutes),
    end: est,
  };
}

export function computeAbsoluteFlightWindow(flight: Flight): { start: number; end: number } {
  const estAbs = toEpochMinutes(flight.flightDate || DEFAULT_SIM_DATE, flight.estimatedTime);
  if (flight.direction === 'ARR') {
    return { start: estAbs, end: estAbs + flight.blockMinutes };
  }
  return { start: estAbs - flight.blockMinutes, end: estAbs };
}

export function computeDelayMinutes(scheduledTime: string, estimatedTime: string): number {
  const sched = parseTimeToMinutes(scheduledTime);
  const est = parseTimeToMinutes(estimatedTime);
  const diff = est - sched;
  return diff > 0 ? diff : 0;
}

export function compareFlightsBySchedule(a: Flight, b: Flight): number {
  const aAbs = toEpochMinutes(a.flightDate || DEFAULT_SIM_DATE, a.estimatedTime);
  const bAbs = toEpochMinutes(b.flightDate || DEFAULT_SIM_DATE, b.estimatedTime);
  return aAbs - bAbs || a.flightNumber.localeCompare(b.flightNumber);
}

export function computeTaskDueEpochMinutes(
  task: TurnaroundTask,
  flight?: Pick<Flight, 'flightDate' | 'estimatedTime'>
): number {
  if (flight) {
    const flightAbs = toEpochMinutes(flight.flightDate || DEFAULT_SIM_DATE, flight.estimatedTime);
    return flightAbs + task.dueOffsetMinutes;
  }
  return toEpochMinutes(DEFAULT_SIM_DATE, task.dueTime);
}

export function isFlightOccupyingGate(flight: Flight): boolean {
  return flight.gateId !== null && flight.status !== 'Cancelled';
}

export function findGateConflictsForFlight(
  candidate: Flight,
  allFlights: Flight[],
  gates: Gate[],
  bufferMinutes = TURNAROUND_BUFFER_MINUTES
): GateConflict[] {
  if (!isFlightOccupyingGate(candidate)) return [];
  const gate = gates.find((g) => g.id === candidate.gateId);
  if (!gate) return [];

  const windowA = computeAbsoluteFlightWindow(candidate);
  const conflicts: GateConflict[] = [];

  for (const other of allFlights) {
    if (other.id === candidate.id) continue;
    if (!isFlightOccupyingGate(other)) continue;
    if (other.gateId !== candidate.gateId) continue;

    const windowB = computeAbsoluteFlightWindow(other);
    const startMax = Math.max(windowA.start, windowB.start);
    const endMin = Math.min(windowA.end + bufferMinutes, windowB.end + bufferMinutes);

    if (startMax < endMin) {
      conflicts.push({
        gateId: gate.id,
        gateCode: gate.code,
        flightA: candidate,
        flightB: other,
        overlapMinutes: endMin - startMax,
        windowA,
        windowB,
      });
    }
  }

  return conflicts;
}

export function findAllGateConflicts(flights: Flight[], gates: Gate[]): GateConflict[] {
  const seen = new Set<string>();
  const conflicts: GateConflict[] = [];

  for (const flight of flights) {
    if (!isFlightOccupyingGate(flight)) continue;
    const found = findGateConflictsForFlight(flight, flights, gates);
    for (const conflict of found) {
      const pairKey = [conflict.flightA.id, conflict.flightB.id].sort().join('::');
      if (!seen.has(pairKey)) {
        seen.add(pairKey);
        conflicts.push(conflict);
      }
    }
  }

  return conflicts;
}

export function checkGateCompatibility(
  flight: Pick<Flight, 'aircraftSize' | 'terminal' | 'isInternational'>,
  gate: Gate
): { compatible: boolean; warnings: string[]; errors: string[] } {
  const warnings: string[] = [];
  const errors: string[] = [];

  if (gate.status === 'Maintenance') {
    errors.push(`Gate ${gate.code} is currently under maintenance.`);
  }
  if (!gate.supportedSizes.includes(flight.aircraftSize)) {
    errors.push(
      `Gate ${gate.code} (${gate.supportedSizes.join('/')}) cannot accommodate ${flight.aircraftSize}-body aircraft.`
    );
  }
  if (flight.isInternational && !gate.internationalCapable) {
    warnings.push(
      `Gate ${gate.code} is domestic-only; international arrivals/departures require CBP/border clearance routing.`
    );
  }
  if (flight.terminal !== gate.terminal) {
    warnings.push(
      `Terminal mismatch: flight is scheduled for Terminal ${flight.terminal}, gate ${gate.code} is in Terminal ${gate.terminal}.`
    );
  }

  return {
    compatible: errors.length === 0,
    warnings,
    errors,
  };
}

export function isTaskOverdue(
  task: TurnaroundTask,
  currentSimTime: string,
  currentSimDate?: string,
  flight?: Pick<Flight, 'flightDate' | 'estimatedTime'>
): boolean {
  if (task.status === 'Completed') return false;
  if (currentSimDate && flight) {
    const simAbs = toEpochMinutes(currentSimDate, currentSimTime);
    const dueAbs = computeTaskDueEpochMinutes(task, flight);
    return dueAbs < simAbs;
  }
  return parseTimeToMinutes(task.dueTime) < parseTimeToMinutes(currentSimTime);
}

export function computeConnectionRisks(state: AirportState): ConnectionRisk[] {
  const risks: ConnectionRisk[] = [];
  for (const link of state.connections) {
    const inbound = state.flights.find((f) => f.id === link.inboundFlightId);
    const outbound = state.flights.find((f) => f.id === link.outboundFlightId);
    if (!inbound || !outbound) continue;

    const inboundMin = toEpochMinutes(
      inbound.flightDate || DEFAULT_SIM_DATE,
      inbound.estimatedTime
    );
    const outboundMin = toEpochMinutes(
      outbound.flightDate || DEFAULT_SIM_DATE,
      outbound.estimatedTime
    );
    const availableMinutes = outboundMin - inboundMin;
    const marginMinutes = availableMinutes - link.minConnectMinutes;

    let riskLevel: ConnectionRisk['riskLevel'] = 'Safe';
    if (availableMinutes < 20) {
      riskLevel = 'Missed';
    } else if (marginMinutes < 0) {
      riskLevel = 'Critical';
    } else if (marginMinutes < 20) {
      riskLevel = 'Tight';
    }

    risks.push({
      link,
      inboundFlight: inbound,
      outboundFlight: outbound,
      availableMinutes,
      marginMinutes,
      riskLevel,
    });
  }
  return risks.sort((a, b) => a.marginMinutes - b.marginMinutes);
}

export function computeKpis(state: AirportState): OpsKpis {
  const activeFlights = state.flights.filter((f) => f.status !== 'Cancelled');
  const delayedCount = activeFlights.filter(
    (f) => f.status === 'Delayed' || f.delayMinutes >= 15
  ).length;
  const onTimeRate =
    activeFlights.length === 0
      ? 100
      : Math.round(((activeFlights.length - delayedCount) / activeFlights.length) * 1000) / 10;

  const operationalGates = state.gates.filter((g) => g.status === 'Operational').length;
  const currentAbsMin = toEpochMinutes(
    state.meta.currentSimDate || DEFAULT_SIM_DATE,
    state.meta.currentSimTime
  );
  const activeGateIds = new Set(
    activeFlights
      .filter((f) => {
        if (!f.gateId) return false;
        const w = computeAbsoluteFlightWindow(f);
        return w.start <= currentAbsMin + 30 && w.end >= currentAbsMin - 15;
      })
      .map((f) => f.gateId!)
  );

  const completedTasks = state.turnaroundTasks.filter((t) => t.status === 'Completed').length;
  const totalTasks = state.turnaroundTasks.length;
  const turnaroundCompletionRate =
    totalTasks === 0 ? 100 : Math.round((completedTasks / totalTasks) * 1000) / 10;
  const flightMap = new Map(state.flights.map((f) => [f.id, f]));
  const overdueTasks = state.turnaroundTasks.filter((t) =>
    isTaskOverdue(
      t,
      state.meta.currentSimTime,
      state.meta.currentSimDate,
      flightMap.get(t.flightId)
    )
  ).length;

  const totalBags = state.baggageItems.length;
  const exceptionBags = state.baggageItems.filter(
    (b) => b.status === 'Exception' || b.status === 'Mishandled'
  ).length;
  const baggageExceptionRate =
    totalBags === 0 ? 0 : Math.round((exceptionBags / totalBags) * 1000) / 10;

  const activeConflicts = findAllGateConflicts(state.flights, state.gates).length;
  const atRiskConnections = computeConnectionRisks(state).filter(
    (r) =>
      r.link.resolvedAction === 'None' &&
      (r.riskLevel === 'Missed' || r.riskLevel === 'Critical' || r.riskLevel === 'Tight')
  ).length;
  const openIncidents = (state.incidents ?? []).filter((i) => i.status !== 'Resolved').length;

  return {
    totalFlights: activeFlights.length,
    onTimeRate,
    delayedCount,
    activeGates: activeGateIds.size,
    operationalGates,
    totalGates: state.gates.length,
    turnaroundCompletionRate,
    completedTasks,
    totalTasks,
    overdueTasks,
    baggageExceptionRate,
    exceptionBags,
    totalBags,
    activeConflicts,
    atRiskConnections,
    openIncidents,
  };
}
