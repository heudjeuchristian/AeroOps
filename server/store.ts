import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  addMinutesToDateAndTime,
  checkGateCompatibility,
  computeAbsoluteFlightWindow,
  computeDelayMinutes,
  DEFAULT_SIM_DATE,
  findGateConflictsForFlight,
  formatMinutesToTime,
  parseTimeToMinutes,
  toEpochMinutes,
} from '../shared/ops.ts';
import {
  AirportStateSchema,
  type AirportState,
  type AssignGateInput,
  type AuditCategory,
  type AuditEntry,
  type BaggageItem,
  type BulkDelayInput,
  type ConnectionLink,
  type CreateBaggageInput,
  type CreateFlightInput,
  type CreateIncidentInput,
  type Flight,
  type Gate,
  type GateConflict,
  type GateStatus,
  type GroundEquipment,
  type Incident,
  type OpsChangeProposal,
  type PassengerManifest,
  type RunwayWeather,
  type TurnaroundTask,
  type ToggleTurnaroundInput,
  type UpdateBaggageStatusInput,
  type UpdateClockInput,
  type UpdateConnectionActionInput,
  type UpdateEquipmentInput,
  type UpdateFlightInput,
  type UpdateIncidentInput,
  type UpdateManifestInput,
  type UpdateWeatherInput,
  type UserRole,
} from '../shared/types.ts';
import { createSeedState } from './seed.ts';

const IS_VERCEL = Boolean(process.env.VERCEL);
const DATA_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), 'aeroops-data')
  : path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'aeroops-store.json');
const MAX_AUDIT_ENTRIES = 60;
const MAX_UNDO_SNAPSHOTS = 20;

interface UndoSnapshot {
  kind:
    | 'flights'
    | 'gates'
    | 'turnarounds'
    | 'baggage'
    | 'manifests'
    | 'incidents'
    | 'weather'
    | 'clock'
    | 'connections'
    | 'equipment'
    | 'full_flight_gate';
  simDate?: string;
  simTime?: string;
  flights?: Flight[];
  gates?: Gate[];
  turnaroundTasks?: TurnaroundTask[];
  baggageItems?: BaggageItem[];
  manifests?: PassengerManifest[];
  incidents?: Incident[];
  weather?: RunwayWeather;
  connections?: ConnectionLink[];
  equipment?: GroundEquipment[];
  proposalId?: string;
}

export class DomainError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function formatConflictMessage(conflicts: GateConflict[]): string {
  const first = conflicts[0];
  return `Gate ${first.gateCode} conflict: overlaps with ${first.flightB.flightNumber} (${first.flightB.estimatedTime}, ${first.overlapMinutes} min overlap including turnaround buffer).`;
}

type StateListener = (payload: { revision: number; category: string; summary: string }) => void;

export class AeroOpsStore {
  private state: AirportState;
  private readonly storePath: string;
  private listeners = new Set<StateListener>();

  constructor(storePath: string = STORE_PATH) {
    this.storePath = storePath;
    this.state = this.loadFromDisk();
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(revision: number, category: string, summary: string) {
    for (const listener of this.listeners) {
      try {
        listener({ revision, category, summary });
      } catch {
        // Ignore listener errors
      }
    }
  }

  private loadFromDisk(): AirportState {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = fs.readFileSync(this.storePath, 'utf8');
        const parsed = JSON.parse(raw);
        const validated = AirportStateSchema.safeParse(parsed);
        if (validated.success) {
          return validated.data;
        }
      }
    } catch {
      // Regenerate clean seed data when file is missing or from an older schema
    }
    const seed = createSeedState();
    this.persistToDisk(seed);
    return seed;
  }

  private persistToDisk(next: AirportState): void {
    try {
      const dir = path.dirname(this.storePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.storePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.storePath);
    } catch (err) {
      console.warn('Unable to persist AeroOps store to disk; continuing in memory.', err);
    }
  }

  private appendAudit(
    next: AirportState,
    params: {
      actorRole: UserRole;
      category: AuditCategory;
      action: string;
      summary: string;
      snapshot?: UndoSnapshot;
    }
  ): void {
    const entry: AuditEntry = {
      id: `AUD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      timestamp: new Date().toISOString(),
      simTime: next.meta.currentSimTime,
      actorRole: params.actorRole,
      category: params.category,
      action: params.action,
      summary: params.summary,
      reversible: Boolean(params.snapshot),
      undone: false,
      undoSnapshot: params.snapshot ? JSON.stringify(params.snapshot) : null,
    };

    next.auditLog.unshift(entry);
    if (next.auditLog.length > MAX_AUDIT_ENTRIES) {
      next.auditLog = next.auditLog.slice(0, MAX_AUDIT_ENTRIES);
    }

    // Prune older undo snapshots to keep persisted JSON compact
    let kept = 0;
    for (const item of next.auditLog) {
      if (item.undoSnapshot && !item.undone) {
        kept += 1;
        if (kept > MAX_UNDO_SNAPSHOTS) {
          item.undoSnapshot = null;
          item.reversible = false;
        }
      }
    }
  }

  private commit(next: AirportState, category = 'system', summary = 'State updated'): AirportState {
    next.meta.revision += 1;
    this.state = next;
    this.persistToDisk(next);
    this.emit(next.meta.revision, category, summary);
    return this.getState();
  }

  public getState(): AirportState {
    return structuredClone(this.state);
  }

  public resetState(actorRole: UserRole = 'supervisor'): AirportState {
    const fresh = createSeedState();
    fresh.auditLog[0].actorRole = actorRole;
    fresh.meta.revision = this.state.meta.revision + 1;
    this.state = fresh;
    this.persistToDisk(fresh);
    this.emit(fresh.meta.revision, 'system', 'Demo dataset restored.');
    return this.getState();
  }

  private validateGateForFlight(
    candidate: Flight,
    allFlights: Flight[],
    gates: Gate[]
  ): string[] {
    if (!candidate.gateId) return [];

    const gate = gates.find((g) => g.id === candidate.gateId);
    if (!gate) {
      throw new DomainError(400, 'INVALID_GATE', `Gate ${candidate.gateId} does not exist.`);
    }

    const compat = checkGateCompatibility(candidate, gate);
    if (!compat.compatible) {
      throw new DomainError(409, 'GATE_INCOMPATIBLE', compat.errors.join(' '), {
        errors: compat.errors,
        warnings: compat.warnings,
      });
    }

    const conflicts = findGateConflictsForFlight(candidate, allFlights, gates);
    if (conflicts.length > 0) {
      throw new DomainError(409, 'GATE_CONFLICT', formatConflictMessage(conflicts), {
        conflicts: conflicts.map((c) => ({
          gateCode: c.gateCode,
          conflictingFlightId: c.flightB.id,
          conflictingFlightNumber: c.flightB.flightNumber,
          conflictingTime: c.flightB.estimatedTime,
          overlapMinutes: c.overlapMinutes,
        })),
      });
    }

    return compat.warnings;
  }

  public createFlight(
    input: CreateFlightInput,
    actorRole: UserRole = 'supervisor'
  ): { flight: Flight; warnings: string[]; state: AirportState } {
    const next = structuredClone(this.state);
    const snapshot: UndoSnapshot = {
      kind: 'full_flight_gate',
      flights: structuredClone(next.flights),
      turnaroundTasks: structuredClone(next.turnaroundTasks),
    };

    const duplicate = next.flights.find(
      (f) => f.flightNumber.toUpperCase() === input.flightNumber.toUpperCase()
    );
    if (duplicate) {
      throw new DomainError(
        409,
        'DUPLICATE_FLIGHT',
        `Flight ${input.flightNumber} already exists on the active board.`
      );
    }

    const estimatedTime = input.estimatedTime ?? input.scheduledTime;
    const nowIso = new Date().toISOString();
    const newFlight: Flight = {
      id: `FL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      flightNumber: input.flightNumber,
      airline: input.airline,
      airlineCode: input.airlineCode,
      direction: input.direction,
      origin: input.origin,
      destination: input.destination,
      flightDate: input.flightDate ?? next.meta.currentSimDate ?? DEFAULT_SIM_DATE,
      scheduledTime: input.scheduledTime,
      estimatedTime,
      actualTime: null,
      blockMinutes: input.blockMinutes,
      aircraftType: input.aircraftType,
      aircraftSize: input.aircraftSize,
      terminal: input.terminal,
      gateId: input.gateId ?? null,
      status: input.status,
      delayMinutes: computeDelayMinutes(input.scheduledTime, estimatedTime),
      passengers: input.passengers,
      baggageCount: input.baggageCount,
      isInternational: input.isInternational,
      notes: input.notes,
      updatedAt: nowIso,
    };

    const warnings = this.validateGateForFlight(newFlight, next.flights, next.gates);
    next.flights.push(newFlight);

    const baseMin = parseTimeToMinutes(newFlight.estimatedTime);
    const defaultSteps = [
      { taskName: 'Arrival & Bridge Connect', team: 'Gate Ops', offset: -50 },
      { taskName: 'Cabin Cleaning', team: 'Cabin Services', offset: -38 },
      { taskName: 'Refueling Complete', team: 'Fuel Ops', offset: -25 },
      { taskName: 'Baggage Load & Seal', team: 'Ramp Crew', offset: -15 },
      { taskName: 'Pushback Clearance', team: 'Flight Deck', offset: -5 },
    ];
    defaultSteps.forEach((step, idx) => {
      next.turnaroundTasks.push({
        id: `TT-${newFlight.id}-${idx + 1}`,
        flightId: newFlight.id,
        taskName: step.taskName,
        team: step.team,
        dueOffsetMinutes: step.offset,
        dueTime: formatMinutesToTime(baseMin + step.offset),
        status: 'Pending',
        completedAt: null,
        updatedBy: null,
        sortOrder: idx,
      });
    });

    next.manifests.push({
      flightId: newFlight.id,
      totalBooked: newFlight.passengers,
      checkedIn: Math.round(newFlight.passengers * 0.85),
      boarded: 0,
      standby: 2,
      wheelchairAssist: 1,
      vipCount: newFlight.isInternational ? 5 : 2,
      connectingCount: newFlight.isInternational ? 30 : 12,
      manifestClosed: false,
      updatedAt: nowIso,
      notablePassengers: [],
    });

    const summary = `Created flight ${newFlight.flightNumber} (${newFlight.origin}→${newFlight.destination}, ${newFlight.estimatedTime} UTC).`;
    this.appendAudit(next, {
      actorRole,
      category: 'flight',
      action: 'Flight created',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'flight', summary);
    return { flight: newFlight, warnings, state: committed };
  }

  public updateFlight(
    flightId: string,
    input: UpdateFlightInput,
    actorRole: UserRole = 'supervisor'
  ): { flight: Flight; warnings: string[]; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.flights.findIndex((f) => f.id === flightId);
    if (idx === -1) {
      throw new DomainError(404, 'FLIGHT_NOT_FOUND', `Flight ${flightId} not found.`);
    }

    const snapshot: UndoSnapshot = {
      kind: 'full_flight_gate',
      flights: structuredClone(next.flights),
      turnaroundTasks: structuredClone(next.turnaroundTasks),
    };

    const existing = next.flights[idx];
    if (
      input.flightNumber &&
      input.flightNumber.toUpperCase() !== existing.flightNumber.toUpperCase()
    ) {
      const dup = next.flights.find(
        (f) => f.id !== flightId && f.flightNumber.toUpperCase() === input.flightNumber!.toUpperCase()
      );
      if (dup) {
        throw new DomainError(
          409,
          'DUPLICATE_FLIGHT',
          `Flight number ${input.flightNumber} is already in use.`
        );
      }
    }

    const scheduledTime = input.scheduledTime ?? existing.scheduledTime;
    const estimatedTime = input.estimatedTime ?? existing.estimatedTime;
    const computedDelay =
      input.delayMinutes !== undefined
        ? input.delayMinutes
        : computeDelayMinutes(scheduledTime, estimatedTime);

    const updated: Flight = {
      ...existing,
      flightNumber: input.flightNumber ?? existing.flightNumber,
      airline: input.airline ?? existing.airline,
      airlineCode: input.airlineCode ?? existing.airlineCode,
      direction: input.direction ?? existing.direction,
      origin: input.origin ?? existing.origin,
      destination: input.destination ?? existing.destination,
      flightDate: input.flightDate ?? existing.flightDate ?? next.meta.currentSimDate ?? DEFAULT_SIM_DATE,
      scheduledTime,
      estimatedTime,
      actualTime:
        input.actualTime !== undefined
          ? input.actualTime
          : input.status === 'Arrived' || input.status === 'Departed'
          ? existing.actualTime ?? next.meta.currentSimTime
          : existing.actualTime,
      blockMinutes: input.blockMinutes ?? existing.blockMinutes,
      aircraftType: input.aircraftType ?? existing.aircraftType,
      aircraftSize: input.aircraftSize ?? existing.aircraftSize,
      terminal: input.terminal ?? existing.terminal,
      gateId: input.gateId !== undefined ? input.gateId : existing.gateId,
      status: input.status ?? existing.status,
      delayMinutes: computedDelay,
      passengers: input.passengers ?? existing.passengers,
      baggageCount: input.baggageCount ?? existing.baggageCount,
      isInternational: input.isInternational ?? existing.isInternational,
      notes: input.notes ?? existing.notes,
      updatedAt: new Date().toISOString(),
    };

    const warnings = this.validateGateForFlight(updated, next.flights, next.gates);
    next.flights[idx] = updated;

    if (estimatedTime !== existing.estimatedTime || updated.flightDate !== existing.flightDate) {
      const baseMin = parseTimeToMinutes(estimatedTime);
      for (const task of next.turnaroundTasks) {
        if (task.flightId === flightId && task.status !== 'Completed') {
          task.dueTime = formatMinutesToTime(baseMin + task.dueOffsetMinutes);
        }
      }
    }

    const summary = `Updated ${updated.flightNumber}: status ${updated.status}, est. ${updated.flightDate} ${updated.estimatedTime} UTC.`;
    this.appendAudit(next, {
      actorRole,
      category: 'flight',
      action: 'Flight updated',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'flight', summary);
    return { flight: updated, warnings, state: committed };
  }

  public bulkDelayFlights(
    input: BulkDelayInput,
    actorRole: UserRole = 'supervisor'
  ): { updatedCount: number; skippedIds: string[]; warnings: string[]; state: AirportState } {
    const next = structuredClone(this.state);
    const snapshot: UndoSnapshot = {
      kind: 'full_flight_gate',
      flights: structuredClone(next.flights),
      turnaroundTasks: structuredClone(next.turnaroundTasks),
    };

    const uniqueIds = Array.from(new Set(input.flightIds));
    const warnings: string[] = [];
    const skippedIds: string[] = [];
    const updatedNumbers: string[] = [];

    // First stage all shifted times so mutual shifts on the same gate are evaluated together
    const stagedIndices: number[] = [];
    for (const id of uniqueIds) {
      const idx = next.flights.findIndex((f) => f.id === id);
      if (idx === -1 || next.flights[idx].status === 'Cancelled' || next.flights[idx].status === 'Arrived' || next.flights[idx].status === 'Departed') {
        skippedIds.push(id);
        continue;
      }
      const existing = next.flights[idx];
      const shifted = addMinutesToDateAndTime(
        existing.flightDate || next.meta.currentSimDate || DEFAULT_SIM_DATE,
        existing.estimatedTime,
        input.deltaMinutes
      );
      const schedAbs = toEpochMinutes(
        existing.flightDate || next.meta.currentSimDate || DEFAULT_SIM_DATE,
        existing.scheduledTime
      );
      const estAbs = toEpochMinutes(shifted.date, shifted.time);
      const delayMinutes = Math.max(0, estAbs - schedAbs);
      const nextStatus =
        delayMinutes >= 15 && existing.status === 'Scheduled'
          ? 'Delayed'
          : delayMinutes < 15 && existing.status === 'Delayed'
          ? 'Scheduled'
          : existing.status;

      const reasonNote = input.reason?.trim()
        ? `Bulk adjust ${input.deltaMinutes > 0 ? '+' : ''}${input.deltaMinutes}m: ${input.reason.trim()}`
        : `Bulk adjust ${input.deltaMinutes > 0 ? '+' : ''}${input.deltaMinutes}m.`;

      next.flights[idx] = {
        ...existing,
        flightDate: shifted.date,
        estimatedTime: shifted.time,
        delayMinutes,
        status: nextStatus,
        notes: existing.notes ? `${existing.notes} ${reasonNote}` : reasonNote,
        updatedAt: new Date().toISOString(),
      };
      stagedIndices.push(idx);
      updatedNumbers.push(existing.flightNumber);
    }

    if (stagedIndices.length === 0) {
      throw new DomainError(
        400,
        'NO_ELIGIBLE_FLIGHTS',
        'No active scheduled or delayed flights were eligible for bulk adjustment.'
      );
    }

    // Validate gate overlaps for all adjusted flights
    for (const idx of stagedIndices) {
      const candidate = next.flights[idx];
      const w = this.validateGateForFlight(candidate, next.flights, next.gates);
      warnings.push(...w);

      // Cascade incomplete turnaround tasks
      const baseMin = parseTimeToMinutes(candidate.estimatedTime);
      for (const task of next.turnaroundTasks) {
        if (task.flightId === candidate.id && task.status !== 'Completed') {
          task.dueTime = formatMinutesToTime(baseMin + task.dueOffsetMinutes);
        }
      }
    }

    const sign = input.deltaMinutes > 0 ? '+' : '';
    const summary = `Bulk adjusted ${updatedNumbers.length} flight(s) by ${sign}${input.deltaMinutes}m (${updatedNumbers.slice(0, 5).join(', ')}${updatedNumbers.length > 5 ? '...' : ''}).`;
    this.appendAudit(next, {
      actorRole,
      category: 'flight',
      action: 'Bulk delay applied',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'flight', summary);
    return {
      updatedCount: updatedNumbers.length,
      skippedIds,
      warnings: Array.from(new Set(warnings)),
      state: committed,
    };
  }

  public deleteFlight(flightId: string, actorRole: UserRole = 'supervisor'): AirportState {
    const next = structuredClone(this.state);
    const target = next.flights.find((f) => f.id === flightId);
    if (!target) {
      throw new DomainError(404, 'FLIGHT_NOT_FOUND', `Flight ${flightId} not found.`);
    }

    const snapshot: UndoSnapshot = {
      kind: 'full_flight_gate',
      flights: structuredClone(next.flights),
      turnaroundTasks: structuredClone(next.turnaroundTasks),
      connections: structuredClone(next.connections),
      equipment: structuredClone(next.equipment),
    };

    next.flights = next.flights.filter((f) => f.id !== flightId);
    next.turnaroundTasks = next.turnaroundTasks.filter((t) => t.flightId !== flightId);
    next.baggageItems = next.baggageItems.filter((b) => b.flightId !== flightId);
    next.manifests = next.manifests.filter((m) => m.flightId !== flightId);
    next.connections = next.connections.filter(
      (c) => c.inboundFlightId !== flightId && c.outboundFlightId !== flightId
    );
    for (const eq of next.equipment) {
      if (eq.assignedFlightId === flightId) {
        eq.assignedFlightId = null;
        if (eq.status === 'Assigned') eq.status = 'Available';
      }
    }

    const summary = `Removed flight ${target.flightNumber} from active schedule.`;
    this.appendAudit(next, {
      actorRole,
      category: 'flight',
      action: 'Flight deleted',
      summary,
      snapshot,
    });
    return this.commit(next, 'flight', summary);
  }

  public assignGate(
    flightId: string,
    input: AssignGateInput,
    actorRole: UserRole = 'supervisor'
  ): { flight: Flight; warnings: string[]; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.flights.findIndex((f) => f.id === flightId);
    if (idx === -1) {
      throw new DomainError(404, 'FLIGHT_NOT_FOUND', `Flight ${flightId} not found.`);
    }

    const existing = next.flights[idx];
    const oldGateCode = existing.gateId
      ? next.gates.find((g) => g.id === existing.gateId)?.code ?? existing.gateId
      : 'Unassigned';

    const targetGate = input.gateId
      ? next.gates.find((g) => g.id === input.gateId)
      : null;

    if (input.gateId && !targetGate) {
      throw new DomainError(400, 'INVALID_GATE', `Gate ${input.gateId} does not exist.`);
    }

    const snapshot: UndoSnapshot = {
      kind: 'flights',
      flights: structuredClone(next.flights),
    };

    const updated: Flight = {
      ...existing,
      gateId: input.gateId,
      terminal: input.terminal ?? (targetGate ? targetGate.terminal : existing.terminal),
      updatedAt: new Date().toISOString(),
    };

    const warnings = this.validateGateForFlight(updated, next.flights, next.gates);
    next.flights[idx] = updated;

    const newGateCode = targetGate ? targetGate.code : 'Unassigned';
    const summary = `Moved ${updated.flightNumber} from ${oldGateCode} to ${newGateCode}.`;
    this.appendAudit(next, {
      actorRole,
      category: 'gate',
      action: 'Gate reassigned',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'gate', summary);
    return { flight: updated, warnings, state: committed };
  }

  public setGateMaintenance(
    gateId: string,
    status: GateStatus,
    actorRole: UserRole = 'supervisor'
  ): { gate: Gate; affectedFlights: Flight[]; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.gates.findIndex((g) => g.id === gateId);
    if (idx === -1) {
      throw new DomainError(404, 'GATE_NOT_FOUND', `Gate ${gateId} not found.`);
    }

    const snapshot: UndoSnapshot = {
      kind: 'gates',
      gates: structuredClone(next.gates),
    };

    const gate = next.gates[idx];
    gate.status = status;
    const affectedFlights =
      status === 'Maintenance'
        ? next.flights.filter(
            (f) => f.gateId === gate.id && f.status !== 'Arrived' && f.status !== 'Departed' && f.status !== 'Cancelled'
          )
        : [];

    const summary =
      status === 'Maintenance'
        ? `Gate ${gate.code} placed in maintenance (${affectedFlights.length} active flight${affectedFlights.length === 1 ? '' : 's'} affected).`
        : `Gate ${gate.code} returned to operational status.`;

    this.appendAudit(next, {
      actorRole,
      category: 'gate',
      action: status === 'Maintenance' ? 'Gate offline' : 'Gate reopened',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'gate', summary);
    return { gate, affectedFlights, state: committed };
  }

  public updateClock(
    input: UpdateClockInput,
    actorRole: UserRole = 'supervisor'
  ): AirportState {
    const next = structuredClone(this.state);
    const prevDate = next.meta.currentSimDate ?? DEFAULT_SIM_DATE;
    const previous = next.meta.currentSimTime;
    const snapshot: UndoSnapshot = {
      kind: 'clock',
      simDate: prevDate,
      simTime: previous,
    };

    if (input.simDate) {
      next.meta.currentSimDate = input.simDate;
    }
    if (input.simTime) {
      next.meta.currentSimTime = input.simTime;
    } else if (typeof input.deltaMinutes === 'number') {
      const shifted = addMinutesToDateAndTime(prevDate, previous, input.deltaMinutes);
      next.meta.currentSimDate = shifted.date;
      next.meta.currentSimTime = shifted.time;
    } else if (!input.simDate) {
      throw new DomainError(400, 'INVALID_CLOCK', 'Provide simDate, simTime, or deltaMinutes.');
    }

    const summary = `Airport clock updated ${prevDate} ${previous} → ${next.meta.currentSimDate} ${next.meta.currentSimTime} UTC.`;
    this.appendAudit(next, {
      actorRole,
      category: 'clock',
      action: 'Clock adjusted',
      summary,
      snapshot,
    });
    return this.commit(next, 'clock', summary);
  }

  public updateWeather(
    input: UpdateWeatherInput,
    actorRole: UserRole = 'supervisor'
  ): { weather: RunwayWeather; state: AirportState } {
    const next = structuredClone(this.state);
    const snapshot: UndoSnapshot = {
      kind: 'weather',
      weather: structuredClone(next.weather),
    };

    const updated: RunwayWeather = {
      ...next.weather,
      ...input,
      updatedAt: new Date().toISOString(),
    };
    next.weather = updated;

    const summary = `Runways ${updated.arrivalRunways} / ${updated.departureRunways} · ${updated.condition} · GDP ${updated.gdpStatus}.`;
    this.appendAudit(next, {
      actorRole,
      category: 'weather',
      action: 'Weather & runway updated',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'weather', summary);
    return { weather: updated, state: committed };
  }

  public toggleTurnaroundTask(
    taskId: string,
    input: ToggleTurnaroundInput,
    actorRole: UserRole = 'supervisor'
  ): { task: TurnaroundTask; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.turnaroundTasks.findIndex((t) => t.id === taskId);
    if (idx === -1) {
      throw new DomainError(404, 'TASK_NOT_FOUND', `Turnaround task ${taskId} not found.`);
    }

    const snapshot: UndoSnapshot = {
      kind: 'turnarounds',
      turnaroundTasks: structuredClone(next.turnaroundTasks),
    };

    const existing = next.turnaroundTasks[idx];
    const flight = next.flights.find((f) => f.id === existing.flightId);
    const updated: TurnaroundTask = {
      ...existing,
      status: input.status,
      completedAt:
        input.status === 'Completed' ? next.meta.currentSimTime : null,
      updatedBy: input.updatedBy ?? 'Duty Desk',
    };
    next.turnaroundTasks[idx] = updated;

    const summary = `${flight?.flightNumber ?? existing.flightId} · ${existing.taskName} → ${input.status}.`;
    this.appendAudit(next, {
      actorRole,
      category: 'turnaround',
      action: 'Turnaround updated',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'turnaround', summary);
    return { task: updated, state: committed };
  }

  public updateBaggageStatus(
    bagId: string,
    input: UpdateBaggageStatusInput,
    actorRole: UserRole = 'supervisor'
  ): { bag: BaggageItem; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.baggageItems.findIndex((b) => b.id === bagId);
    if (idx === -1) {
      throw new DomainError(404, 'BAG_NOT_FOUND', `Baggage item ${bagId} not found.`);
    }

    const snapshot: UndoSnapshot = {
      kind: 'baggage',
      baggageItems: structuredClone(next.baggageItems),
    };

    const existing = next.baggageItems[idx];
    const updated: BaggageItem = {
      ...existing,
      status: input.status,
      exceptionReason:
        input.status === 'Exception' || input.status === 'Mishandled'
          ? input.exceptionReason ?? existing.exceptionReason ?? 'Requires manual verification.'
          : null,
      routingHistory: [
        ...existing.routingHistory,
        {
          timestamp: next.meta.currentSimTime,
          location: input.location ?? existing.carouselOrBay,
          event: `Status updated to ${input.status}${
            input.exceptionReason ? ` — ${input.exceptionReason}` : ''
          }`,
          actor: input.actor ?? 'Baggage Ops',
        },
      ],
    };

    next.baggageItems[idx] = updated;
    const summary = `Bag ${updated.tagNumber} updated to ${updated.status}.`;
    this.appendAudit(next, {
      actorRole,
      category: 'baggage',
      action: 'Baggage scan recorded',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'baggage', summary);
    return { bag: updated, state: committed };
  }

  public createBaggageItem(
    input: CreateBaggageInput,
    actorRole: UserRole = 'supervisor'
  ): { bag: BaggageItem; state: AirportState } {
    const next = structuredClone(this.state);
    const flight = next.flights.find((f) => f.id === input.flightId);
    if (!flight) {
      throw new DomainError(404, 'FLIGHT_NOT_FOUND', 'Target flight not found.');
    }
    const dup = next.baggageItems.find(
      (b) => b.tagNumber.toUpperCase() === input.tagNumber.toUpperCase()
    );
    if (dup) {
      throw new DomainError(409, 'DUPLICATE_TAG', `Baggage tag ${input.tagNumber} already exists.`);
    }

    const snapshot: UndoSnapshot = {
      kind: 'baggage',
      baggageItems: structuredClone(next.baggageItems),
    };

    const bag: BaggageItem = {
      id: `BG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      tagNumber: input.tagNumber,
      flightId: input.flightId,
      passengerName: input.passengerName,
      seatNumber: input.seatNumber,
      weightKg: input.weightKg,
      type: input.type,
      status: 'Checked In',
      carouselOrBay: input.carouselOrBay,
      exceptionReason: null,
      routingHistory: [
        {
          timestamp: next.meta.currentSimTime,
          location: `Terminal ${flight.terminal} Check-In`,
          event: `Checked in for ${flight.flightNumber} (${flight.origin}→${flight.destination})`,
          actor: 'Baggage Ops',
        },
      ],
    };

    next.baggageItems.unshift(bag);
    const summary = `Checked in bag ${bag.tagNumber} for ${flight.flightNumber} (${bag.passengerName}).`;
    this.appendAudit(next, {
      actorRole,
      category: 'baggage',
      action: 'Bag checked in',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'baggage', summary);
    return { bag, state: committed };
  }

  public updateManifest(
    flightId: string,
    input: UpdateManifestInput,
    actorRole: UserRole = 'supervisor'
  ): { manifest: PassengerManifest; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.manifests.findIndex((m) => m.flightId === flightId);
    if (idx === -1) {
      throw new DomainError(404, 'MANIFEST_NOT_FOUND', `Manifest for flight ${flightId} not found.`);
    }
    const flight = next.flights.find((f) => f.id === flightId);
    const snapshot: UndoSnapshot = {
      kind: 'manifests',
      manifests: structuredClone(next.manifests),
    };

    const existing = next.manifests[idx];
    const nextCheckedIn = input.checkedIn ?? existing.checkedIn;
    const nextBoarded = input.boarded ?? existing.boarded;
    const nextStandby = input.standby ?? existing.standby;

    if (nextBoarded > nextCheckedIn) {
      throw new DomainError(
        400,
        'INVALID_MANIFEST_COUNTS',
        `Boarded count (${nextBoarded}) cannot exceed checked-in passengers (${nextCheckedIn}).`
      );
    }
    if (nextCheckedIn > existing.totalBooked + nextStandby) {
      throw new DomainError(
        400,
        'INVALID_MANIFEST_COUNTS',
        `Checked-in count (${nextCheckedIn}) cannot exceed booked + standby capacity (${existing.totalBooked + nextStandby}).`
      );
    }

    const updated: PassengerManifest = {
      ...existing,
      checkedIn: nextCheckedIn,
      boarded: nextBoarded,
      standby: nextStandby,
      wheelchairAssist: input.wheelchairAssist ?? existing.wheelchairAssist,
      vipCount: input.vipCount ?? existing.vipCount,
      connectingCount: input.connectingCount ?? existing.connectingCount,
      manifestClosed: input.manifestClosed ?? existing.manifestClosed,
      updatedAt: new Date().toISOString(),
    };
    next.manifests[idx] = updated;

    const summary = `Updated manifest for ${flight?.flightNumber ?? flightId}: ${updated.boarded}/${updated.totalBooked} boarded${updated.manifestClosed ? ' (closed)' : ''}.`;
    this.appendAudit(next, {
      actorRole,
      category: 'manifest',
      action: 'Manifest updated',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'manifest', summary);
    return { manifest: updated, state: committed };
  }

  public createIncident(
    input: CreateIncidentInput,
    actorRole: UserRole = 'supervisor'
  ): { incident: Incident; state: AirportState } {
    const next = structuredClone(this.state);
    const snapshot: UndoSnapshot = {
      kind: 'incidents',
      incidents: structuredClone(next.incidents),
    };
    const nowIso = new Date().toISOString();
    const incident: Incident = {
      id: `INC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      title: input.title,
      category: input.category,
      severity: input.severity,
      location: input.location,
      linkedGateId: input.linkedGateId ?? null,
      linkedFlightId: input.linkedFlightId ?? null,
      linkedTerminal: input.linkedTerminal ?? null,
      status: 'Open',
      description: input.description,
      simTime: next.meta.currentSimTime,
      reportedAt: nowIso,
      updatedAt: nowIso,
    };
    next.incidents.unshift(incident);
    const summary = `Logged ${incident.severity.toLowerCase()} incident: ${incident.title} (${incident.location}).`;
    this.appendAudit(next, {
      actorRole,
      category: 'incident',
      action: 'Incident logged',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'incident', summary);
    return { incident, state: committed };
  }

  public updateIncident(
    incidentId: string,
    input: UpdateIncidentInput,
    actorRole: UserRole = 'supervisor'
  ): { incident: Incident; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.incidents.findIndex((i) => i.id === incidentId);
    if (idx === -1) {
      throw new DomainError(404, 'INCIDENT_NOT_FOUND', `Incident ${incidentId} not found.`);
    }
    const snapshot: UndoSnapshot = {
      kind: 'incidents',
      incidents: structuredClone(next.incidents),
    };
    const existing = next.incidents[idx];
    const updated: Incident = {
      ...existing,
      ...input,
      updatedAt: new Date().toISOString(),
    };
    next.incidents[idx] = updated;
    const summary = `Incident "${updated.title}" set to ${updated.status}.`;
    this.appendAudit(next, {
      actorRole,
      category: 'incident',
      action: 'Incident updated',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'incident', summary);
    return { incident: updated, state: committed };
  }

  public deleteIncident(
    incidentId: string,
    actorRole: UserRole = 'supervisor'
  ): AirportState {
    const next = structuredClone(this.state);
    const target = next.incidents.find((i) => i.id === incidentId);
    if (!target) {
      throw new DomainError(404, 'INCIDENT_NOT_FOUND', `Incident ${incidentId} not found.`);
    }
    const snapshot: UndoSnapshot = {
      kind: 'incidents',
      incidents: structuredClone(next.incidents),
    };
    next.incidents = next.incidents.filter((i) => i.id !== incidentId);
    const summary = `Removed incident "${target.title}".`;
    this.appendAudit(next, {
      actorRole,
      category: 'incident',
      action: 'Incident deleted',
      summary,
      snapshot,
    });
    return this.commit(next, 'incident', summary);
  }

  public updateConnectionAction(
    connectionId: string,
    input: UpdateConnectionActionInput,
    actorRole: UserRole = 'supervisor'
  ): { connection: ConnectionLink; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.connections.findIndex((c) => c.id === connectionId);
    if (idx === -1) {
      throw new DomainError(404, 'CONNECTION_NOT_FOUND', `Connection ${connectionId} not found.`);
    }

    const snapshot: UndoSnapshot = {
      kind: 'connections',
      connections: structuredClone(next.connections),
      flights: structuredClone(next.flights),
      turnaroundTasks: structuredClone(next.turnaroundTasks),
    };

    const conn = next.connections[idx];
    const inbound = next.flights.find((f) => f.id === conn.inboundFlightId);
    const outbound = next.flights.find((f) => f.id === conn.outboundFlightId);

    if (input.action === 'Outbound Held' && outbound) {
      const holdMin = input.holdMinutes ?? 25;
      const newEst = formatMinutesToTime(parseTimeToMinutes(outbound.estimatedTime) + holdMin);
      const candidate: Flight = {
        ...outbound,
        estimatedTime: newEst,
        delayMinutes: computeDelayMinutes(outbound.scheduledTime, newEst),
        status: 'Delayed',
        notes: `${outbound.notes} Held +${holdMin}m for connecting passengers from ${inbound?.flightNumber ?? 'inbound'}.`.trim(),
        updatedAt: new Date().toISOString(),
      };
      // Validate against gate overlaps before holding outbound
      this.validateGateForFlight(candidate, next.flights, next.gates);
      const fIdx = next.flights.findIndex((f) => f.id === outbound.id);
      next.flights[fIdx] = candidate;

      const baseMin = parseTimeToMinutes(newEst);
      for (const task of next.turnaroundTasks) {
        if (task.flightId === outbound.id && task.status !== 'Completed') {
          task.dueTime = formatMinutesToTime(baseMin + task.dueOffsetMinutes);
        }
      }
    }

    conn.resolvedAction = input.action;
    if (input.notes !== undefined) conn.notes = input.notes;

    const summary = `Connection ${inbound?.flightNumber ?? ''}→${outbound?.flightNumber ?? ''}: ${input.action}.`;
    this.appendAudit(next, {
      actorRole,
      category: 'irrops',
      action: 'Connection actioned',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'irrops', summary);
    return { connection: conn, state: committed };
  }

  public updateEquipment(
    equipmentId: string,
    input: UpdateEquipmentInput,
    actorRole: UserRole = 'supervisor'
  ): { equipment: GroundEquipment; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.equipment.findIndex((e) => e.id === equipmentId);
    if (idx === -1) {
      throw new DomainError(404, 'EQUIPMENT_NOT_FOUND', `Equipment ${equipmentId} not found.`);
    }

    const snapshot: UndoSnapshot = {
      kind: 'equipment',
      equipment: structuredClone(next.equipment),
    };

    const eq = next.equipment[idx];
    const requestedStatus = input.status ?? eq.status;
    if (input.assignedFlightId !== undefined && input.assignedFlightId !== null) {
      if (requestedStatus === 'Maintenance') {
        throw new DomainError(
          400,
          'EQUIPMENT_MAINTENANCE',
          `GSE ${eq.assetCode} is in maintenance and cannot be assigned to a flight.`
        );
      }
      const flight = next.flights.find((f) => f.id === input.assignedFlightId);
      if (!flight) {
        throw new DomainError(404, 'FLIGHT_NOT_FOUND', 'Target flight not found.');
      }
      if (eq.assignedFlightId && eq.assignedFlightId !== flight.id) {
        const currentFlight = next.flights.find((f) => f.id === eq.assignedFlightId);
        if (currentFlight && currentFlight.status !== 'Cancelled' && currentFlight.status !== 'Arrived' && currentFlight.status !== 'Departed') {
          const wA = computeAbsoluteFlightWindow(currentFlight);
          const wB = computeAbsoluteFlightWindow(flight);
          if (Math.max(wA.start, wB.start) < Math.min(wA.end, wB.end)) {
            throw new DomainError(
              409,
              'EQUIPMENT_CONFLICT',
              `GSE ${eq.assetCode} is already assigned to overlapping flight ${currentFlight.flightNumber} (${currentFlight.estimatedTime} UTC). Unassign it first or select another unit.`
            );
          }
        }
      }
      eq.assignedFlightId = flight.id;
      eq.status = 'Assigned';
      eq.terminal = flight.terminal;
    } else if (input.assignedFlightId === null) {
      eq.assignedFlightId = null;
      if (eq.status === 'Assigned') eq.status = 'Available';
    }
    if (input.status !== undefined) {
      eq.status = input.status;
      if (input.status !== 'Assigned') {
        eq.assignedFlightId = null;
      }
    }
    if (input.terminal !== undefined) {
      eq.terminal = input.terminal;
    }

    const flightNum = eq.assignedFlightId
      ? next.flights.find((f) => f.id === eq.assignedFlightId)?.flightNumber ?? eq.assignedFlightId
      : 'Standby';
    const summary = `GSE ${eq.assetCode} (${eq.type}) → ${eq.status} (${flightNum}).`;
    this.appendAudit(next, {
      actorRole,
      category: 'crew',
      action: 'Equipment updated',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'crew', summary);
    return { equipment: eq, state: committed };
  }

  public saveProposal(proposal: OpsChangeProposal): AirportState {
    const next = structuredClone(this.state);
    next.proposals.unshift(proposal);
    next.proposals = next.proposals.slice(0, 20);
    return this.commit(next, 'copilot', `AI proposal drafted: ${proposal.title}`);
  }

  public applyProposal(
    proposalId: string,
    actorRole: UserRole = 'supervisor'
  ): { proposal: OpsChangeProposal; state: AirportState } {
    const next = structuredClone(this.state);
    const pIdx = next.proposals.findIndex((p) => p.id === proposalId);
    if (pIdx === -1) {
      throw new DomainError(404, 'PROPOSAL_NOT_FOUND', `Proposal ${proposalId} not found.`);
    }
    const proposal = next.proposals[pIdx];
    if (proposal.status !== 'Pending') {
      throw new DomainError(
        409,
        'PROPOSAL_ALREADY_DECIDED',
        `Proposal was already ${proposal.status.toLowerCase()}.`
      );
    }

    const snapshot: UndoSnapshot = {
      kind: 'full_flight_gate',
      flights: structuredClone(next.flights),
      turnaroundTasks: structuredClone(next.turnaroundTasks),
      proposalId: proposal.id,
    };

    const touchedFlightIds = new Set<string>();
    for (const change of proposal.changes) {
      const fIdx = next.flights.findIndex((f) => f.id === change.flightId);
      if (fIdx === -1) {
        throw new DomainError(
          404,
          'FLIGHT_NOT_FOUND',
          `Proposal references missing flight ${change.flightNumber}.`
        );
      }
      const flight = next.flights[fIdx];
      touchedFlightIds.add(flight.id);

      if (change.field === 'gateId') {
        if (change.newValue === 'UNASSIGNED') {
          flight.gateId = null;
        } else {
          const gateByCode = next.gates.find(
            (g) => g.id === change.newValue || g.code.toUpperCase() === change.newValue.toUpperCase()
          );
          if (!gateByCode) {
            throw new DomainError(
              400,
              'INVALID_GATE',
              `Proposed gate ${change.newValue} does not exist.`
            );
          }
          flight.gateId = gateByCode.id;
          flight.terminal = gateByCode.terminal;
        }
      } else if (change.field === 'estimatedTime') {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(change.newValue)) {
          throw new DomainError(
            400,
            'INVALID_TIME',
            `Proposed time ${change.newValue} is not valid HH:MM UTC.`
          );
        }
        flight.estimatedTime = change.newValue;
        flight.delayMinutes = computeDelayMinutes(flight.scheduledTime, flight.estimatedTime);
        const baseMin = parseTimeToMinutes(flight.estimatedTime);
        for (const task of next.turnaroundTasks) {
          if (task.flightId === flight.id) {
            task.dueTime = formatMinutesToTime(baseMin + task.dueOffsetMinutes);
          }
        }
      } else if (change.field === 'status') {
        flight.status = change.newValue as Flight['status'];
      }
      flight.updatedAt = new Date().toISOString();
    }

    for (const fid of touchedFlightIds) {
      const candidate = next.flights.find((f) => f.id === fid)!;
      this.validateGateForFlight(candidate, next.flights, next.gates);
    }

    proposal.status = 'Applied';
    next.proposals[pIdx] = proposal;
    const summary = `Applied AI proposal "${proposal.title}" (${proposal.changes.length} changes).`;
    this.appendAudit(next, {
      actorRole,
      category: 'copilot',
      action: 'Proposal applied',
      summary,
      snapshot,
    });
    const committed = this.commit(next, 'copilot', summary);
    return { proposal, state: committed };
  }

  public rejectProposal(
    proposalId: string,
    actorRole: UserRole = 'supervisor'
  ): { proposal: OpsChangeProposal; state: AirportState } {
    const next = structuredClone(this.state);
    const pIdx = next.proposals.findIndex((p) => p.id === proposalId);
    if (pIdx === -1) {
      throw new DomainError(404, 'PROPOSAL_NOT_FOUND', `Proposal ${proposalId} not found.`);
    }
    const proposal = next.proposals[pIdx];
    if (proposal.status !== 'Pending') {
      throw new DomainError(
        409,
        'PROPOSAL_ALREADY_DECIDED',
        `Proposal was already ${proposal.status.toLowerCase()}.`
      );
    }
    proposal.status = 'Rejected';
    next.proposals[pIdx] = proposal;
    const summary = `Rejected AI proposal "${proposal.title}".`;
    this.appendAudit(next, {
      actorRole,
      category: 'copilot',
      action: 'Proposal rejected',
      summary,
    });
    const committed = this.commit(next, 'copilot', summary);
    return { proposal, state: committed };
  }

  public undoAuditEntry(
    auditId: string,
    actorRole: UserRole = 'supervisor'
  ): { entry: AuditEntry; state: AirportState } {
    const next = structuredClone(this.state);
    const idx = next.auditLog.findIndex((a) => a.id === auditId);
    if (idx === -1) {
      throw new DomainError(404, 'AUDIT_NOT_FOUND', 'Audit log entry not found.');
    }
    const target = next.auditLog[idx];
    if (!target.reversible || !target.undoSnapshot || target.undone) {
      throw new DomainError(409, 'NOT_REVERSIBLE', 'This entry cannot be undone.');
    }

    let snap: UndoSnapshot;
    try {
      snap = JSON.parse(target.undoSnapshot) as UndoSnapshot;
    } catch {
      throw new DomainError(500, 'CORRUPT_SNAPSHOT', 'Stored undo snapshot could not be parsed.');
    }

    if (snap.flights) next.flights = snap.flights;
    if (snap.gates) next.gates = snap.gates;
    if (snap.turnaroundTasks) next.turnaroundTasks = snap.turnaroundTasks;
    if (snap.baggageItems) next.baggageItems = snap.baggageItems;
    if (snap.manifests) next.manifests = snap.manifests;
    if (snap.incidents) next.incidents = snap.incidents;
    if (snap.weather) next.weather = snap.weather;
    if (snap.simDate) next.meta.currentSimDate = snap.simDate;
    if (snap.simTime) next.meta.currentSimTime = snap.simTime;
    if (snap.connections) next.connections = snap.connections;
    if (snap.equipment) next.equipment = snap.equipment;
    if (snap.proposalId) {
      const prop = next.proposals.find((p) => p.id === snap.proposalId);
      if (prop) prop.status = 'Pending';
    }

    target.undone = true;
    target.undoSnapshot = null;

    const summary = `Rolled back: ${target.summary}`;
    this.appendAudit(next, {
      actorRole,
      category: 'system',
      action: 'Change undone',
      summary,
    });
    const committed = this.commit(next, 'system', summary);
    return { entry: target, state: committed };
  }
}

export const airportStore = new AeroOpsStore();
