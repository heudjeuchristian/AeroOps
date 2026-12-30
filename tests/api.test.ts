import assert from 'node:assert/strict';
import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../server/app.ts';
import { AeroOpsStore } from '../server/store.ts';
import type { AirportState } from '../shared/types.ts';

let server: http.Server;
let baseUrl: string;
let tmpDir: string;

async function apiJson<T = unknown>(
  urlPath: string,
  options?: { method?: string; role?: string; body?: unknown }
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options?.role) headers['X-AeroOps-Role'] = options.role;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aeroops-api-test-'));
  const storePath = path.join(tmpDir, 'store.json');
  const store = new AeroOpsStore(storePath);
  const app = createApiApp(store);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('AeroOps API integration', () => {
  it('serves /api/health and seeded /api/state', async () => {
    const health = await apiJson<{ status: string }>('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    const stateRes = await apiJson<AirportState>('/api/state');
    assert.equal(stateRes.status, 200);
    assert.ok(stateRes.data.flights.length >= 20);
    assert.equal(stateRes.data.gates.length, 14);
    assert.ok(stateRes.data.incidents.some((i) => Boolean(i.linkedGateId)));
  });

  it('enforces RBAC permissions via X-AeroOps-Role header', async () => {
    const stateRes = await apiJson<AirportState>('/api/state');
    const firstFlight = stateRes.data.flights[0];
    const firstTask = stateRes.data.turnaroundTasks[0];

    const blockedFlight = await apiJson(`/api/flights/${firstFlight.id}`, {
      method: 'PATCH',
      role: 'viewer',
      body: { notes: 'should fail' },
    });
    assert.equal(blockedFlight.status, 403);

    const blockedTask = await apiJson(`/api/turnarounds/${firstTask.id}`, {
      method: 'PATCH',
      role: 'viewer',
      body: { status: 'Completed' },
    });
    assert.equal(blockedTask.status, 403);

    const blockedIncident = await apiJson('/api/incidents', {
      method: 'POST',
      role: 'viewer',
      body: {
        title: 'Unauthorized report',
        category: 'Terminal',
        severity: 'Low',
        location: 'Gate A1',
        description: 'Should be forbidden for viewer.',
      },
    });
    assert.equal(blockedIncident.status, 403);

    const bagAgentBlockedFlight = await apiJson(`/api/flights/${firstFlight.id}`, {
      method: 'PATCH',
      role: 'baggage_agent',
      body: { status: 'Delayed' },
    });
    assert.equal(bagAgentBlockedFlight.status, 403);

    const bagAgentAllowed = await apiJson('/api/baggage', {
      method: 'POST',
      role: 'baggage_agent',
      body: {
        tagNumber: 'AO998877',
        flightId: firstFlight.id,
        passengerName: 'Jordan Test',
        seatNumber: '12A',
        weightKg: 18.5,
        type: 'Standard',
        carouselOrBay: 'Belt A1',
      },
    });
    assert.equal(bagAgentAllowed.status, 201);

    // Duplicate tag rejected with 409
    const dupBag = await apiJson('/api/baggage', {
      method: 'POST',
      role: 'baggage_agent',
      body: {
        tagNumber: 'AO998877',
        flightId: firstFlight.id,
        passengerName: 'Dup User',
        seatNumber: '12B',
        weightKg: 14,
        type: 'Standard',
        carouselOrBay: 'Belt A1',
      },
    });
    assert.equal(dupBag.status, 409);
  });

  it('rejects overlapping gate assignments including midnight crossings', async () => {
    const f1 = await apiJson<{ flight: { id: string } }>('/api/flights', {
      method: 'POST',
      role: 'supervisor',
      body: {
        flightNumber: 'TST101',
        airline: 'Test Air',
        airlineCode: 'TA',
        direction: 'ARR',
        origin: 'LAX',
        destination: 'JFK',
        flightDate: '2026-12-30',
        scheduledTime: '23:30',
        estimatedTime: '23:30',
        blockMinutes: 90,
        aircraftType: 'A320neo',
        aircraftSize: 'narrow',
        terminal: 'A',
        gateId: 'G-A1',
      },
    });
    assert.equal(f1.status, 201);

    const f2Overlap = await apiJson<{ code: string }>('/api/flights', {
      method: 'POST',
      role: 'supervisor',
      body: {
        flightNumber: 'TST102',
        airline: 'Test Air',
        airlineCode: 'TA',
        direction: 'ARR',
        origin: 'SFO',
        destination: 'JFK',
        flightDate: '2026-12-31',
        scheduledTime: '00:30',
        estimatedTime: '00:30',
        blockMinutes: 60,
        aircraftType: 'A320neo',
        aircraftSize: 'narrow',
        terminal: 'A',
        gateId: 'G-A1',
      },
    });
    assert.equal(f2Overlap.status, 409);
    assert.equal(f2Overlap.data.code, 'GATE_CONFLICT');
  });

  it('cascades only incomplete turnaround tasks and supports bulk delay across midnight', async () => {
    const created = await apiJson<{ flight: { id: string }; state: AirportState }>('/api/flights', {
      method: 'POST',
      role: 'supervisor',
      body: {
        flightNumber: 'BLK200',
        airline: 'Bulk Air',
        airlineCode: 'BA',
        direction: 'DEP',
        origin: 'JFK',
        destination: 'BOS',
        flightDate: '2026-12-30',
        scheduledTime: '23:40',
        estimatedTime: '23:40',
        blockMinutes: 60,
        aircraftType: 'A320neo',
        aircraftSize: 'narrow',
        terminal: 'A',
        gateId: null,
        status: 'Scheduled',
      },
    });
    assert.equal(created.status, 201);
    const flightId = created.data.flight.id;

    const flightTasks = created.data.state.turnaroundTasks.filter((t) => t.flightId === flightId);
    const firstTask = flightTasks[0];
    const secondTask = flightTasks[1];
    const originalFirstDue = firstTask.dueTime;

    await apiJson(`/api/turnarounds/${firstTask.id}`, {
      method: 'PATCH',
      role: 'supervisor',
      body: { status: 'Completed' },
    });

    const bulk = await apiJson<{
      updatedCount: number;
      state: AirportState;
    }>('/api/flights/bulk-delay', {
      method: 'POST',
      role: 'supervisor',
      body: {
        flightIds: [flightId],
        deltaMinutes: 40,
        reason: 'ATC Ground Delay Program',
      },
    });
    assert.equal(bulk.status, 200);
    assert.equal(bulk.data.updatedCount, 1);

    const updatedFlight = bulk.data.state.flights.find((f) => f.id === flightId)!;
    assert.equal(updatedFlight.flightDate, '2026-12-31');
    assert.equal(updatedFlight.estimatedTime, '00:20');
    assert.equal(updatedFlight.delayMinutes, 40);
    assert.equal(updatedFlight.status, 'Delayed');

    const updatedFirst = bulk.data.state.turnaroundTasks.find((t) => t.id === firstTask.id)!;
    const updatedSecond = bulk.data.state.turnaroundTasks.find((t) => t.id === secondTask.id)!;
    assert.equal(updatedFirst.dueTime, originalFirstDue);
    assert.notEqual(updatedSecond.dueTime, secondTask.dueTime);
  });

  it('guards GSE maintenance/overlap and validates manifest counts', async () => {
    const stateRes = await apiJson<AirportState>('/api/state');
    const eq = stateRes.data.equipment[0];
    const activeFlights = stateRes.data.flights.filter(
      (f) => f.status !== 'Cancelled' && f.status !== 'Arrived' && f.status !== 'Departed'
    );

    // Move equipment to Maintenance then try to assign
    const toMaint = await apiJson(`/api/equipment/${eq.id}`, {
      method: 'PATCH',
      role: 'supervisor',
      body: { status: 'Maintenance' },
    });
    assert.equal(toMaint.status, 200);

    const assignMaint = await apiJson<{ code: string }>(`/api/equipment/${eq.id}`, {
      method: 'PATCH',
      role: 'supervisor',
      body: { assignedFlightId: activeFlights[0].id },
    });
    assert.equal(assignMaint.status, 400);
    assert.equal(assignMaint.data.code, 'EQUIPMENT_MAINTENANCE');

    // Return to Available, assign to two overlapping flights
    await apiJson(`/api/equipment/${eq.id}`, {
      method: 'PATCH',
      role: 'supervisor',
      body: { status: 'Available' },
    });

    const fA = await apiJson<{ flight: { id: string } }>('/api/flights', {
      method: 'POST',
      role: 'supervisor',
      body: {
        flightNumber: 'GSE101',
        airline: 'Ramp Air',
        airlineCode: 'RA',
        direction: 'ARR',
        origin: 'ORD',
        destination: 'JFK',
        flightDate: '2026-12-30',
        scheduledTime: '14:00',
        estimatedTime: '14:00',
        blockMinutes: 90,
        aircraftType: 'B737-800',
        aircraftSize: 'narrow',
        terminal: 'B',
        gateId: null,
      },
    });
    const fB = await apiJson<{ flight: { id: string } }>('/api/flights', {
      method: 'POST',
      role: 'supervisor',
      body: {
        flightNumber: 'GSE102',
        airline: 'Ramp Air',
        airlineCode: 'RA',
        direction: 'ARR',
        origin: 'MIA',
        destination: 'JFK',
        flightDate: '2026-12-30',
        scheduledTime: '14:30',
        estimatedTime: '14:30',
        blockMinutes: 90,
        aircraftType: 'B737-800',
        aircraftSize: 'narrow',
        terminal: 'B',
        gateId: null,
      },
    });

    const assignA = await apiJson(`/api/equipment/${eq.id}`, {
      method: 'PATCH',
      role: 'supervisor',
      body: { assignedFlightId: fA.data.flight.id },
    });
    assert.equal(assignA.status, 200);

    const assignB = await apiJson<{ code: string }>(`/api/equipment/${eq.id}`, {
      method: 'PATCH',
      role: 'supervisor',
      body: { assignedFlightId: fB.data.flight.id },
    });
    assert.equal(assignB.status, 409);
    assert.equal(assignB.data.code, 'EQUIPMENT_CONFLICT');

    // Manifest validation: boarded > checkedIn -> 400
    const manifest = stateRes.data.manifests[0];
    const invalidManifest = await apiJson<{ code: string }>(
      `/api/manifests/${manifest.flightId}`,
      {
        method: 'PATCH',
        role: 'baggage_agent',
        body: { checkedIn: 10, boarded: 20 },
      }
    );
    assert.equal(invalidManifest.status, 400);
    assert.equal(invalidManifest.data.code, 'INVALID_MANIFEST_COUNTS');
  });

  it('rolls back mutations via POST /api/audit/:id/undo', async () => {
    const beforeRes = await apiJson<AirportState>('/api/state');
    const prevCondition = beforeRes.data.weather.condition;
    const targetCondition = prevCondition === 'IFR' ? 'VFR' : 'IFR';

    const patchRes = await apiJson<{ state: AirportState }>('/api/weather', {
      method: 'PATCH',
      role: 'supervisor',
      body: { condition: targetCondition },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.state.weather.condition, targetCondition);

    const latestAudit = patchRes.data.state.auditLog[0];
    assert.equal(latestAudit.reversible, true);

    const undoRes = await apiJson<{ state: AirportState }>(`/api/audit/${latestAudit.id}/undo`, {
      method: 'POST',
      role: 'supervisor',
    });
    assert.equal(undoRes.status, 200);
    assert.equal(undoRes.data.state.weather.condition, prevCondition);
  });
});
