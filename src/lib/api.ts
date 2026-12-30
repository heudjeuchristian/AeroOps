import type {
  AirportState,
  AssignGateInput,
  AuditEntry,
  BaggageItem,
  BulkDelayInput,
  ConnectionLink,
  CreateBaggageInput,
  CreateFlightInput,
  CreateIncidentInput,
  Flight,
  Gate,
  GateStatus,
  GroundEquipment,
  Incident,
  OpsChangeProposal,
  PassengerManifest,
  RunwayWeather,
  ToggleTurnaroundInput,
  TurnaroundTask,
  UpdateBaggageStatusInput,
  UpdateClockInput,
  UpdateConnectionActionInput,
  UpdateEquipmentInput,
  UpdateFlightInput,
  UpdateIncidentInput,
  UpdateManifestInput,
  UpdateWeatherInput,
  UserRole,
} from '../../shared/types.ts';

let activeRole: UserRole = 'supervisor';

export function setApiRole(role: UserRole) {
  activeRole = role;
}

export class ApiError extends Error {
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

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-AeroOps-Role': activeRole,
      ...(options?.headers ?? {}),
    },
  });

  let data: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const errPayload = (data ?? {}) as { code?: string; error?: string; details?: unknown };
    throw new ApiError(
      response.status,
      errPayload.code ?? 'HTTP_ERROR',
      errPayload.error ?? `Request failed (${response.status}).`,
      errPayload.details
    );
  }

  return data as T;
}

export const api = {
  getState: () => request<AirportState>('/api/state'),

  resetDemoData: () =>
    request<{ message: string; state: AirportState }>('/api/reset', { method: 'POST' }),

  createFlight: (input: CreateFlightInput) =>
    request<{ flight: Flight; warnings: string[]; state: AirportState }>('/api/flights', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateFlight: (id: string, input: UpdateFlightInput) =>
    request<{ flight: Flight; warnings: string[]; state: AirportState }>(
      `/api/flights/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    ),

  deleteFlight: (id: string) =>
    request<{ message: string; state: AirportState }>(
      `/api/flights/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  bulkDelayFlights: (input: BulkDelayInput) =>
    request<{ updatedCount: number; skippedIds: string[]; warnings: string[]; state: AirportState }>(
      '/api/flights/bulk-delay',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    ),

  assignGate: (flightId: string, input: AssignGateInput) =>
    request<{ flight: Flight; warnings: string[]; state: AirportState }>(
      `/api/flights/${encodeURIComponent(flightId)}/gate`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    ),

  setGateMaintenance: (gateId: string, status: GateStatus) =>
    request<{ gate: Gate; affectedFlights: Flight[]; state: AirportState }>(
      `/api/gates/${encodeURIComponent(gateId)}/maintenance`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    ),

  updateClock: (input: UpdateClockInput) =>
    request<{ state: AirportState }>('/api/clock', {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  updateWeather: (input: UpdateWeatherInput) =>
    request<{ weather: RunwayWeather; state: AirportState }>('/api/weather', {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  toggleTurnaroundTask: (taskId: string, input: ToggleTurnaroundInput) =>
    request<{ task: TurnaroundTask; state: AirportState }>(
      `/api/turnarounds/${encodeURIComponent(taskId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    ),

  updateBaggageStatus: (bagId: string, input: UpdateBaggageStatusInput) =>
    request<{ bag: BaggageItem; state: AirportState }>(
      `/api/baggage/${encodeURIComponent(bagId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    ),

  createBaggageItem: (input: CreateBaggageInput) =>
    request<{ bag: BaggageItem; state: AirportState }>('/api/baggage', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateManifest: (flightId: string, input: UpdateManifestInput) =>
    request<{ manifest: PassengerManifest; state: AirportState }>(
      `/api/manifests/${encodeURIComponent(flightId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    ),

  createIncident: (input: CreateIncidentInput) =>
    request<{ incident: Incident; state: AirportState }>('/api/incidents', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateIncident: (id: string, input: UpdateIncidentInput) =>
    request<{ incident: Incident; state: AirportState }>(
      `/api/incidents/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    ),

  deleteIncident: (id: string) =>
    request<{ message: string; state: AirportState }>(
      `/api/incidents/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  updateConnectionAction: (connectionId: string, input: UpdateConnectionActionInput) =>
    request<{ connection: ConnectionLink; state: AirportState }>(
      `/api/connections/${encodeURIComponent(connectionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    ),

  updateEquipment: (equipmentId: string, input: UpdateEquipmentInput) =>
    request<{ equipment: GroundEquipment; state: AirportState }>(
      `/api/equipment/${encodeURIComponent(equipmentId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    ),

  undoAuditEntry: (auditId: string) =>
    request<{ entry: AuditEntry; state: AirportState }>(
      `/api/audit/${encodeURIComponent(auditId)}/undo`,
      { method: 'POST' }
    ),

  generateCopilotPlan: (prompt: string) =>
    request<{ proposal: OpsChangeProposal; state: AirportState }>('/api/copilot/plan', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),

  applyProposal: (proposalId: string) =>
    request<{ proposal: OpsChangeProposal; state: AirportState }>(
      `/api/copilot/proposals/${encodeURIComponent(proposalId)}/apply`,
      { method: 'POST' }
    ),

  rejectProposal: (proposalId: string) =>
    request<{ proposal: OpsChangeProposal; state: AirportState }>(
      `/api/copilot/proposals/${encodeURIComponent(proposalId)}/reject`,
      { method: 'POST' }
    ),
};
