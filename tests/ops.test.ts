import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addMinutesToDateAndTime,
  checkGateCompatibility,
  computeConnectionRisks,
  findGateConflictsForFlight,
  hasPermission,
  isTaskOverdue,
  toEpochMinutes,
  TURNAROUND_BUFFER_MINUTES,
} from '../shared/ops.ts';
import type { AirportState, Flight, Gate, TurnaroundTask } from '../shared/types.ts';

function makeGate(overrides: Partial<Gate> = {}): Gate {
  return {
    id: 'gate-a1',
    code: 'A1',
    terminal: 'A',
    supportedSizes: ['narrow', 'regional'],
    jetbridge: true,
    internationalCapable: false,
    status: 'Operational',
    ...overrides,
  };
}

function makeFlight(overrides: Partial<Flight> = {}): Flight {
  return {
    id: 'flt-1',
    flightNumber: 'UA100',
    airline: 'United Airlines',
    airlineCode: 'UA',
    direction: 'ARR',
    origin: 'DEN',
    destination: 'SFO',
    flightDate: '2026-12-30',
    scheduledTime: '23:30',
    estimatedTime: '23:30',
    actualTime: null,
    delayMinutes: 0,
    blockMinutes: 60,
    aircraftType: 'A321neo',
    aircraftSize: 'narrow',
    terminal: 'A',
    gateId: 'gate-a1',
    status: 'Scheduled',
    passengers: 150,
    baggageCount: 160,
    isInternational: false,
    notes: '',
    updatedAt: '2026-12-30T23:00:00.000Z',
    ...overrides,
  };
}

describe('Date and time math', () => {
  it('computes epoch minutes monotonically across midnight', () => {
    const before = toEpochMinutes('2026-12-30', '23:50');
    const after = toEpochMinutes('2026-12-31', '00:10');
    assert.equal(after - before, 20);
  });

  it('adds and subtracts minutes across day boundaries', () => {
    assert.deepEqual(addMinutesToDateAndTime('2026-12-30', '23:50', 25), {
      date: '2026-12-31',
      time: '00:15',
    });
    assert.deepEqual(addMinutesToDateAndTime('2026-12-31', '00:10', -20), {
      date: '2026-12-30',
      time: '23:50',
    });
  });
});

describe('Gate conflict detection across midnight', () => {
  const gate = makeGate();

  it('flags overlapping overnight arrivals/departures on the same gate', () => {
    // ARR 23:30 (+60m => occupies 23:30 Dec 30 .. 00:30 Dec 31)
    const arrival = makeFlight({
      id: 'flt-arr',
      direction: 'ARR',
      flightDate: '2026-12-30',
      estimatedTime: '23:30',
      blockMinutes: 60,
    });
    // DEP 01:00 Dec 31 (-60m => occupies 00:00 .. 01:00 Dec 31) -> overlaps 30m + buffer
    const departure = makeFlight({
      id: 'flt-dep',
      flightNumber: 'UA101',
      direction: 'DEP',
      flightDate: '2026-12-31',
      estimatedTime: '01:00',
      blockMinutes: 60,
    });

    const conflicts = findGateConflictsForFlight(arrival, [arrival, departure], [gate]);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].overlapMinutes, 30 + TURNAROUND_BUFFER_MINUTES);
  });

  it('allows back-to-back flights separated by at least the turnaround buffer', () => {
    // ARR occupies 23:30 .. 00:30 Dec 31; with 10m buffer ends 00:40
    const arrival = makeFlight({
      id: 'flt-arr',
      direction: 'ARR',
      flightDate: '2026-12-30',
      estimatedTime: '23:30',
      blockMinutes: 60,
    });
    // DEP 01:40 Dec 31 (-60m => starts 00:40 Dec 31) -> exactly meets 10m buffer
    const departure = makeFlight({
      id: 'flt-dep',
      flightNumber: 'UA101',
      direction: 'DEP',
      flightDate: '2026-12-31',
      estimatedTime: '01:40',
      blockMinutes: 60,
    });

    const conflicts = findGateConflictsForFlight(arrival, [arrival, departure], [gate]);
    assert.equal(conflicts.length, 0);
  });

  it('ignores cancelled flights when checking gate conflicts', () => {
    const arrival = makeFlight({ id: 'flt-arr', estimatedTime: '14:00', blockMinutes: 60 });
    const cancelled = makeFlight({
      id: 'flt-cxl',
      estimatedTime: '14:15',
      blockMinutes: 60,
      status: 'Cancelled',
    });

    const conflicts = findGateConflictsForFlight(arrival, [arrival, cancelled], [gate]);
    assert.equal(conflicts.length, 0);
  });
});

describe('Gate compatibility checks', () => {
  it('rejects wide-body aircraft on narrow/regional gates and maintenance gates', () => {
    const narrowGate = makeGate({ status: 'Operational', supportedSizes: ['narrow', 'regional'] });
    const maintGate = makeGate({ status: 'Maintenance', supportedSizes: ['wide', 'narrow'] });

    const sizeCheck = checkGateCompatibility(
      { aircraftSize: 'wide', terminal: 'A', isInternational: false },
      narrowGate
    );
    assert.equal(sizeCheck.compatible, false);
    assert.ok(sizeCheck.errors.some((e) => e.includes('wide-body')));

    const maintCheck = checkGateCompatibility(
      { aircraftSize: 'narrow', terminal: 'A', isInternational: false },
      maintGate
    );
    assert.equal(maintCheck.compatible, false);
    assert.ok(maintCheck.errors.some((e) => e.includes('maintenance')));
  });

  it('warns on terminal or international capability mismatches', () => {
    const gate = makeGate({ terminal: 'A', internationalCapable: false });
    const res = checkGateCompatibility(
      { aircraftSize: 'narrow', terminal: 'B', isInternational: true },
      gate
    );
    assert.equal(res.compatible, true);
    assert.equal(res.warnings.length, 2);
  });
});

describe('Connection risk thresholds', () => {
  function buildState(pairs: Array<{ inDate: string; inTime: string; outDate: string; outTime: string; minConnect: number }>): AirportState {
    const flights: Flight[] = [];
    const connections: AirportState['connections'] = [];
    pairs.forEach((p, idx) => {
      const inId = `in-${idx}`;
      const outId = `out-${idx}`;
      flights.push(
        makeFlight({ id: inId, flightNumber: `IN${idx}`, direction: 'ARR', flightDate: p.inDate, estimatedTime: p.inTime }),
        makeFlight({ id: outId, flightNumber: `OUT${idx}`, direction: 'DEP', flightDate: p.outDate, estimatedTime: p.outTime })
      );
      connections.push({
        id: `conn-${idx}`,
        inboundFlightId: inId,
        outboundFlightId: outId,
        passengerCount: 12,
        bagCount: 14,
        minConnectMinutes: p.minConnect,
        priorityLabel: 'High',
        resolvedAction: 'None',
        notes: '',
      });
    });

    return {
      meta: { airportCode: 'SFO', airportName: 'SFO', currentSimDate: '2026-12-30', currentSimTime: '23:00', revision: 1, lastResetAt: '2026-12-30T23:00:00.000Z' },
      weather: { arrivalRunways: '28L', departureRunways: '01L', wind: 'Calm', visibilityKm: 16, ceilingFt: 10000, condition: 'VFR', gdpStatus: 'None', gdpDelayMinutes: 0, notes: '', updatedAt: '' },
      gates: [makeGate()],
      flights,
      turnaroundTasks: [],
      baggageItems: [],
      manifests: [],
      connections,
      crewShifts: [],
      equipment: [],
      incidents: [],
      auditLog: [],
      proposals: [],
    };
  }

  it('classifies Missed, Critical, Tight, and Safe including across midnight', () => {
    const state = buildState([
      { inDate: '2026-12-30', inTime: '23:50', outDate: '2026-12-31', outTime: '00:05', minConnect: 40 }, // 15m -> Missed
      { inDate: '2026-12-30', inTime: '23:30', outDate: '2026-12-31', outTime: '00:05', minConnect: 45 }, // 35m (<45) -> Critical
      { inDate: '2026-12-30', inTime: '23:30', outDate: '2026-12-31', outTime: '00:25', minConnect: 45 }, // 55m (+10m) -> Tight
      { inDate: '2026-12-30', inTime: '23:30', outDate: '2026-12-31', outTime: '01:00', minConnect: 45 }, // 90m (+45m) -> Safe
    ]);

    const risks = computeConnectionRisks(state);
    const byId = new Map(risks.map((r) => [r.link.id, r.riskLevel]));
    assert.equal(byId.get('conn-0'), 'Missed');
    assert.equal(byId.get('conn-1'), 'Critical');
    assert.equal(byId.get('conn-2'), 'Tight');
    assert.equal(byId.get('conn-3'), 'Safe');
  });
});

describe('Turnaround overdue detection & RBAC permissions', () => {
  it('flags incomplete past-due tasks and clears completed tasks', () => {
    const task: TurnaroundTask = {
      id: 't1',
      flightId: 'flt-1',
      taskName: 'Refuel',
      team: 'Fueling',
      dueOffsetMinutes: -20,
      status: 'Pending',
      dueTime: '14:00',
      completedAt: null,
      updatedBy: null,
      sortOrder: 1,
    };
    assert.equal(isTaskOverdue(task, '14:20'), true);
    assert.equal(isTaskOverdue(task, '13:55'), false);
    assert.equal(isTaskOverdue({ ...task, status: 'Completed' }, '14:20'), false);
  });

  it('enforces role permissions accurately', () => {
    assert.equal(hasPermission('supervisor', 'system:reset'), true);
    assert.equal(hasPermission('supervisor', 'incidents:write'), true);
    assert.equal(hasPermission('supervisor', 'manifests:write'), true);

    assert.equal(hasPermission('baggage_agent', 'baggage:write'), true);
    assert.equal(hasPermission('baggage_agent', 'manifests:write'), true);
    assert.equal(hasPermission('baggage_agent', 'flights:write'), false);

    assert.equal(hasPermission('ramp_lead', 'turnarounds:write'), true);
    assert.equal(hasPermission('ramp_lead', 'incidents:write'), true);
    assert.equal(hasPermission('ramp_lead', 'copilot:use'), false);

    assert.equal(hasPermission('viewer', 'flights:write'), false);
    assert.equal(hasPermission('viewer', 'baggage:write'), false);
    assert.equal(hasPermission('viewer', 'incidents:write'), false);
  });
});
