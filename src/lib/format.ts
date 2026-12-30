import type {
  AirportState,
  AuditEntry,
  BaggageItem,
  BaggageStatus,
  ConnectionRisk,
  Flight,
  FlightStatus,
  Gate,
  TurnaroundTaskStatus,
} from '../../shared/types.ts';
import { computeConnectionRisks, isTaskOverdue, ROLE_LABELS } from '../../shared/ops.ts';

export function getFlightStatusTone(status: FlightStatus): string {
  switch (status) {
    case 'Arrived':
    case 'Departed':
      return 'text-[#15803D] font-medium';
    case 'Boarding':
      return 'text-[#0B57D0] font-medium';
    case 'Delayed':
    case 'Hold':
      return 'text-[#B45309] font-medium';
    case 'Cancelled':
      return 'text-[#B91C1C] font-medium';
    default:
      return 'text-[#334155] font-medium';
  }
}

export function getTaskStatusTone(status: TurnaroundTaskStatus, overdue: boolean): string {
  if (overdue) return 'text-[#B91C1C] font-medium';
  switch (status) {
    case 'Completed':
      return 'text-[#15803D] font-medium';
    case 'In Progress':
      return 'text-[#0B57D0] font-medium';
    default:
      return 'text-[#475569]';
  }
}

export function getBaggageStatusTone(status: BaggageStatus): string {
  switch (status) {
    case 'Loaded':
    case 'Claim':
      return 'text-[#15803D] font-medium';
    case 'Exception':
    case 'Mishandled':
      return 'text-[#B91C1C] font-medium';
    case 'In Transit':
      return 'text-[#0B57D0] font-medium';
    default:
      return 'text-[#334155] font-medium';
  }
}

export function getGateCode(gateId: string | null, gates: Gate[]): string {
  if (!gateId) return 'Unassigned';
  return gates.find((g) => g.id === gateId)?.code ?? gateId;
}

function escapeCsvCell(value: string | number | boolean | null): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | boolean | null>>) {
  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportFlightsToCsv(flights: Flight[], gates: Gate[]): void {
  const headers = [
    'Date UTC',
    'Flight Number',
    'Airline',
    'Direction',
    'Origin',
    'Destination',
    'Scheduled UTC',
    'Estimated UTC',
    'Delay (min)',
    'Status',
    'Terminal',
    'Gate',
    'Aircraft',
    'Body Size',
    'Passengers',
    'Bags',
    'International',
    'Notes',
  ];

  const rows = flights.map((f) => [
    f.flightDate,
    f.flightNumber,
    f.airline,
    f.direction,
    f.origin,
    f.destination,
    f.scheduledTime,
    f.estimatedTime,
    f.delayMinutes,
    f.status,
    f.terminal,
    getGateCode(f.gateId, gates),
    f.aircraftType,
    f.aircraftSize,
    f.passengers,
    f.baggageCount,
    f.isInternational ? 'Yes' : 'No',
    f.notes,
  ]);

  downloadCsv(`aeroops-flights-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportBaggageToCsv(bags: BaggageItem[], flights: Flight[]): void {
  const headers = [
    'Tag Number',
    'Flight',
    'Passenger',
    'Seat',
    'Weight (kg)',
    'Type',
    'Status',
    'Location',
    'Exception Reason',
    'Scan Events',
  ];
  const rows = bags.map((b) => [
    b.tagNumber,
    flights.find((f) => f.id === b.flightId)?.flightNumber ?? b.flightId,
    b.passengerName,
    b.seatNumber,
    b.weightKg,
    b.type,
    b.status,
    b.carouselOrBay,
    b.exceptionReason ?? '',
    b.routingHistory.length,
  ]);
  downloadCsv(`aeroops-baggage-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportIrropsToCsv(risks: ConnectionRisk[], gates: Gate[]): void {
  const headers = [
    'Inbound',
    'Inbound Est.',
    'Inbound Gate',
    'Outbound',
    'Outbound Est.',
    'Outbound Gate',
    'Passengers',
    'Bags',
    'Available (min)',
    'Min Connect (min)',
    'Margin (min)',
    'Risk Level',
    'Priority',
    'Resolution',
    'Notes',
  ];
  const rows = risks.map((r) => [
    r.inboundFlight.flightNumber,
    r.inboundFlight.estimatedTime,
    getGateCode(r.inboundFlight.gateId, gates),
    r.outboundFlight.flightNumber,
    r.outboundFlight.estimatedTime,
    getGateCode(r.outboundFlight.gateId, gates),
    r.link.passengerCount,
    r.link.bagCount,
    r.availableMinutes,
    r.link.minConnectMinutes,
    r.marginMinutes,
    r.riskLevel,
    r.link.priorityLabel,
    r.link.resolvedAction,
    r.link.notes,
  ]);
  downloadCsv(`aeroops-connections-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function exportAuditToCsv(entries: AuditEntry[]): void {
  const headers = ['Sim UTC', 'Timestamp ISO', 'Role', 'Category', 'Action', 'Summary', 'Undone'];
  const rows = entries.map((e) => [
    e.simTime,
    e.timestamp,
    ROLE_LABELS[e.actorRole],
    e.category,
    e.action,
    e.summary,
    e.undone ? 'Yes' : 'No',
  ]);
  downloadCsv(`aeroops-audit-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

export function buildHandoverMarkdown(state: AirportState): string {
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

  const lines: string[] = [
    `# ${state.meta.airportCode} Shift Handover Brief`,
    `Date/Time: ${state.meta.currentSimDate} ${state.meta.currentSimTime} UTC (Revision ${state.meta.revision})`,
    '',
    `## Runway & Weather`,
    `- Condition: ${state.weather.condition} | Wind: ${state.weather.wind}`,
    `- Runways: ARR ${state.weather.arrivalRunways} / DEP ${state.weather.departureRunways}`,
    `- Visibility: ${state.weather.visibilityKm} km | Ceiling: ${state.weather.ceilingFt} ft`,
    `- GDP: ${state.weather.gdpStatus}${state.weather.gdpDelayMinutes > 0 ? ` (+${state.weather.gdpDelayMinutes}m avg)` : ''}`,
    '',
    `## Gates Offline (${offlineGates.length})`,
    ...(offlineGates.length > 0
      ? offlineGates.map((g) => `- Gate ${g.code} (Terminal ${g.terminal})`)
      : ['- None']),
    '',
    `## Unassigned Flights (${unassigned.length})`,
    ...(unassigned.length > 0
      ? unassigned.map((f) => `- ${f.flightNumber} (${f.origin}->${f.destination}, est. ${f.estimatedTime} UTC)`)
      : ['- None']),
    '',
    `## Delayed / Held Flights (${delayed.length})`,
    ...(delayed.length > 0
      ? delayed.map((f) => `- ${f.flightNumber}: +${f.delayMinutes}m (${f.status}) — ${f.notes || 'No note'}`)
      : ['- None']),
    '',
    `## Unresolved Connection Risks (${atRisk.length})`,
    ...(atRisk.length > 0
      ? atRisk.map(
          (r) =>
            `- ${r.inboundFlight.flightNumber} -> ${r.outboundFlight.flightNumber}: ${r.riskLevel} (${r.availableMinutes}m avail, ${r.link.passengerCount} pax)`
        )
      : ['- None']),
    '',
    `## Overdue Turnaround Tasks (${overdueTasks.length})`,
    ...(overdueTasks.length > 0
      ? overdueTasks.map((t) => {
          const fn = state.flights.find((f) => f.id === t.flightId)?.flightNumber ?? t.flightId;
          return `- ${fn}: ${t.taskName} (Due ${t.dueTime} UTC, ${t.team})`;
        })
      : ['- None']),
    '',
    `## Baggage Exceptions (${bagExceptions.length})`,
    ...(bagExceptions.length > 0
      ? bagExceptions.map((b) => `- ${b.tagNumber} (${b.status}): ${b.exceptionReason ?? b.carouselOrBay}`)
      : ['- None']),
    '',
    `## Open Operational Incidents (${openIncidents.length})`,
    ...(openIncidents.length > 0
      ? openIncidents.map((i) => `- [${i.severity}] ${i.title} (${i.location}) — ${i.status}`)
      : ['- None']),
  ];

  return lines.join('\n');
}
