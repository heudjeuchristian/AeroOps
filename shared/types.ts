import { z } from 'zod';

export const TerminalSchema = z.enum(['A', 'B', 'C']);
export type Terminal = z.infer<typeof TerminalSchema>;

export const AircraftSizeSchema = z.enum(['regional', 'narrow', 'wide']);
export type AircraftSize = z.infer<typeof AircraftSizeSchema>;

export const FlightDirectionSchema = z.enum(['ARR', 'DEP']);
export type FlightDirection = z.infer<typeof FlightDirectionSchema>;

export const FlightStatusSchema = z.enum([
  'Scheduled',
  'Boarding',
  'Delayed',
  'Hold',
  'Departed',
  'Arrived',
  'Cancelled',
]);
export type FlightStatus = z.infer<typeof FlightStatusSchema>;

export const GateStatusSchema = z.enum(['Operational', 'Maintenance']);
export type GateStatus = z.infer<typeof GateStatusSchema>;

export const TurnaroundTaskStatusSchema = z.enum([
  'Pending',
  'In Progress',
  'Completed',
]);
export type TurnaroundTaskStatus = z.infer<typeof TurnaroundTaskStatusSchema>;

export const BaggageTypeSchema = z.enum([
  'Standard',
  'Priority',
  'Oversized',
  'Transfer',
]);
export type BaggageType = z.infer<typeof BaggageTypeSchema>;

export const BaggageStatusSchema = z.enum([
  'Checked In',
  'Screened',
  'Loaded',
  'In Transit',
  'Claim',
  'Exception',
  'Mishandled',
]);
export type BaggageStatus = z.infer<typeof BaggageStatusSchema>;

export const TimeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must use HH:MM 24-hour UTC format');

export const DateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format');

export const FlightSchema = z.object({
  id: z.string().min(1),
  flightNumber: z
    .string()
    .trim()
    .min(3)
    .max(10)
    .regex(/^[A-Z0-9]+$/, 'Flight number must be uppercase alphanumeric'),
  airline: z.string().trim().min(2).max(60),
  airlineCode: z.string().trim().min(2).max(3),
  direction: FlightDirectionSchema,
  origin: z.string().trim().length(3),
  destination: z.string().trim().length(3),
  flightDate: DateStringSchema.default('2026-12-30'),
  scheduledTime: TimeStringSchema,
  estimatedTime: TimeStringSchema,
  actualTime: TimeStringSchema.nullable(),
  blockMinutes: z.number().int().min(30).max(240),
  aircraftType: z.string().trim().min(2).max(30),
  aircraftSize: AircraftSizeSchema,
  terminal: TerminalSchema,
  gateId: z.string().nullable(),
  status: FlightStatusSchema,
  delayMinutes: z.number().int().min(0).max(720),
  passengers: z.number().int().min(0).max(600),
  baggageCount: z.number().int().min(0).max(900),
  isInternational: z.boolean(),
  notes: z.string().max(400),
  updatedAt: z.string(),
});
export type Flight = z.infer<typeof FlightSchema>;

export const CreateFlightInputSchema = z.object({
  flightNumber: z
    .string()
    .trim()
    .min(3)
    .max(10)
    .transform((v) => v.toUpperCase())
    .refine((v) => /^[A-Z0-9]+$/.test(v), 'Flight number must be alphanumeric'),
  airline: z.string().trim().min(2).max(60),
  airlineCode: z
    .string()
    .trim()
    .min(2)
    .max(3)
    .transform((v) => v.toUpperCase()),
  direction: FlightDirectionSchema,
  origin: z
    .string()
    .trim()
    .length(3)
    .transform((v) => v.toUpperCase()),
  destination: z
    .string()
    .trim()
    .length(3)
    .transform((v) => v.toUpperCase()),
  flightDate: DateStringSchema.optional(),
  scheduledTime: TimeStringSchema,
  estimatedTime: TimeStringSchema.optional(),
  blockMinutes: z.number().int().min(30).max(240).default(75),
  aircraftType: z.string().trim().min(2).max(30),
  aircraftSize: AircraftSizeSchema,
  terminal: TerminalSchema,
  gateId: z.string().nullable().optional(),
  status: FlightStatusSchema.default('Scheduled'),
  passengers: z.number().int().min(0).max(600).default(140),
  baggageCount: z.number().int().min(0).max(900).default(165),
  isInternational: z.boolean().default(false),
  notes: z.string().max(400).default(''),
});
export type CreateFlightInput = z.infer<typeof CreateFlightInputSchema>;

export const UpdateFlightInputSchema = CreateFlightInputSchema.partial().extend({
  actualTime: TimeStringSchema.nullable().optional(),
  delayMinutes: z.number().int().min(0).max(720).optional(),
  forceOverrideCompatibility: z.boolean().optional(),
});
export type UpdateFlightInput = z.infer<typeof UpdateFlightInputSchema>;

export const AssignGateInputSchema = z.object({
  gateId: z.string().nullable(),
  terminal: TerminalSchema.optional(),
  allowCompatibilityWarning: z.boolean().optional(),
});
export type AssignGateInput = z.infer<typeof AssignGateInputSchema>;

export const GateSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(2).max(8),
  terminal: TerminalSchema,
  supportedSizes: z.array(AircraftSizeSchema).min(1),
  status: GateStatusSchema,
  jetbridge: z.boolean(),
  internationalCapable: z.boolean(),
});
export type Gate = z.infer<typeof GateSchema>;

export const TurnaroundTaskSchema = z.object({
  id: z.string().min(1),
  flightId: z.string().min(1),
  taskName: z.string().min(2).max(80),
  team: z.string().min(2).max(50),
  dueOffsetMinutes: z.number().int(),
  dueTime: TimeStringSchema,
  status: TurnaroundTaskStatusSchema,
  completedAt: z.string().nullable(),
  updatedBy: z.string().nullable(),
  sortOrder: z.number().int().min(0),
});
export type TurnaroundTask = z.infer<typeof TurnaroundTaskSchema>;

export const ToggleTurnaroundInputSchema = z.object({
  status: TurnaroundTaskStatusSchema,
  updatedBy: z.string().trim().min(2).max(60).optional(),
});
export type ToggleTurnaroundInput = z.infer<typeof ToggleTurnaroundInputSchema>;

export const BaggageRouteEventSchema = z.object({
  timestamp: z.string(),
  location: z.string(),
  event: z.string(),
  actor: z.string(),
});
export type BaggageRouteEvent = z.infer<typeof BaggageRouteEventSchema>;

export const BaggageItemSchema = z.object({
  id: z.string().min(1),
  tagNumber: z.string().min(6).max(20),
  flightId: z.string().min(1),
  passengerName: z.string().min(2).max(80),
  seatNumber: z.string().min(2).max(6),
  weightKg: z.number().min(0.5).max(80),
  type: BaggageTypeSchema,
  status: BaggageStatusSchema,
  carouselOrBay: z.string().min(2).max(30),
  exceptionReason: z.string().nullable(),
  routingHistory: z.array(BaggageRouteEventSchema),
});
export type BaggageItem = z.infer<typeof BaggageItemSchema>;

export const UpdateBaggageStatusInputSchema = z.object({
  status: BaggageStatusSchema,
  location: z.string().trim().min(2).max(60).optional(),
  exceptionReason: z.string().trim().max(200).nullable().optional(),
  actor: z.string().trim().min(2).max(60).optional(),
});
export type UpdateBaggageStatusInput = z.infer<typeof UpdateBaggageStatusInputSchema>;

export const ManifestPassengerSchema = z.object({
  name: z.string(),
  seat: z.string(),
  tier: z.string(),
  status: z.enum(['Checked In', 'Boarded', 'Connecting', 'No-Show']),
  connectionFlight: z.string().optional(),
});
export type ManifestPassenger = z.infer<typeof ManifestPassengerSchema>;

export const PassengerManifestSchema = z.object({
  flightId: z.string().min(1),
  totalBooked: z.number().int().min(0),
  checkedIn: z.number().int().min(0),
  boarded: z.number().int().min(0),
  standby: z.number().int().min(0),
  wheelchairAssist: z.number().int().min(0),
  vipCount: z.number().int().min(0),
  connectingCount: z.number().int().min(0),
  manifestClosed: z.boolean(),
  updatedAt: z.string(),
  notablePassengers: z.array(ManifestPassengerSchema),
});
export type PassengerManifest = z.infer<typeof PassengerManifestSchema>;

export const ProposalChangeSchema = z.object({
  id: z.string(),
  flightId: z.string(),
  flightNumber: z.string(),
  changeType: z.enum(['gate', 'time', 'status']),
  field: z.enum(['gateId', 'estimatedTime', 'status']),
  oldValue: z.string(),
  newValue: z.string(),
  reason: z.string(),
  estimatedImpact: z.string(),
});
export type ProposalChange = z.infer<typeof ProposalChangeSchema>;

export const OpsChangeProposalSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  rationale: z.string(),
  severity: z.enum(['Low', 'Medium', 'High']),
  prompt: z.string(),
  createdAt: z.string(),
  status: z.enum(['Pending', 'Applied', 'Rejected']),
  changes: z.array(ProposalChangeSchema),
  warnings: z.array(z.string()),
});
export type OpsChangeProposal = z.infer<typeof OpsChangeProposalSchema>;

export const CopilotPlanRequestSchema = z.object({
  prompt: z.string().trim().min(5, 'Describe an operational scenario or objective.').max(600),
});

export const UserRoleSchema = z.enum([
  'supervisor',
  'gate_controller',
  'ramp_lead',
  'baggage_agent',
  'viewer',
]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const WeatherConditionSchema = z.enum(['VFR', 'MVFR', 'IFR', 'LIFR']);
export type WeatherCondition = z.infer<typeof WeatherConditionSchema>;

export const GdpStatusSchema = z.enum(['None', 'Advisory', 'Active GDP']);
export type GdpStatus = z.infer<typeof GdpStatusSchema>;

export const RunwayWeatherSchema = z.object({
  arrivalRunways: z.string().trim().min(1).max(40),
  departureRunways: z.string().trim().min(1).max(40),
  wind: z.string().trim().min(1).max(60),
  visibilityKm: z.number().min(0).max(50),
  ceilingFt: z.number().int().min(0).max(40000),
  condition: WeatherConditionSchema,
  gdpStatus: GdpStatusSchema,
  gdpDelayMinutes: z.number().int().min(0).max(240),
  notes: z.string().max(300),
  updatedAt: z.string(),
});
export type RunwayWeather = z.infer<typeof RunwayWeatherSchema>;

export const UpdateWeatherInputSchema = RunwayWeatherSchema.omit({ updatedAt: true }).partial();
export type UpdateWeatherInput = z.infer<typeof UpdateWeatherInputSchema>;

export const ConnectionResolutionSchema = z.enum([
  'None',
  'Outbound Held',
  'Transfer Rebooked',
  'Bags Expedited',
]);
export type ConnectionResolution = z.infer<typeof ConnectionResolutionSchema>;

export const ConnectionLinkSchema = z.object({
  id: z.string().min(1),
  inboundFlightId: z.string().min(1),
  outboundFlightId: z.string().min(1),
  passengerCount: z.number().int().min(1).max(300),
  bagCount: z.number().int().min(0).max(400),
  minConnectMinutes: z.number().int().min(20).max(180),
  priorityLabel: z.enum(['High', 'Medium', 'Standard']),
  resolvedAction: ConnectionResolutionSchema,
  notes: z.string().max(240),
});
export type ConnectionLink = z.infer<typeof ConnectionLinkSchema>;

export const UpdateConnectionActionInputSchema = z.object({
  action: ConnectionResolutionSchema,
  holdMinutes: z.number().int().min(5).max(120).optional(),
  notes: z.string().max(240).optional(),
});
export type UpdateConnectionActionInput = z.infer<typeof UpdateConnectionActionInputSchema>;

export const EquipmentTypeSchema = z.enum([
  'Pushback Tug',
  'Fuel Tanker',
  'Catering Truck',
  'Belt Loader',
  'De-Icing Rig',
]);
export type EquipmentType = z.infer<typeof EquipmentTypeSchema>;

export const EquipmentStatusSchema = z.enum(['Available', 'Assigned', 'Maintenance']);
export type EquipmentStatus = z.infer<typeof EquipmentStatusSchema>;

export const GroundEquipmentSchema = z.object({
  id: z.string().min(1),
  assetCode: z.string().min(2).max(16),
  type: EquipmentTypeSchema,
  status: EquipmentStatusSchema,
  assignedFlightId: z.string().nullable(),
  terminal: TerminalSchema,
});
export type GroundEquipment = z.infer<typeof GroundEquipmentSchema>;

export const UpdateEquipmentInputSchema = z.object({
  status: EquipmentStatusSchema.optional(),
  assignedFlightId: z.string().nullable().optional(),
  terminal: TerminalSchema.optional(),
});
export type UpdateEquipmentInput = z.infer<typeof UpdateEquipmentInputSchema>;

export const CrewShiftSchema = z.object({
  id: z.string().min(1),
  team: z.string().min(2).max(50),
  lead: z.string().min(2).max(60),
  headcount: z.number().int().min(1).max(60),
  shiftWindow: z.string().min(3).max(40),
  terminal: TerminalSchema,
});
export type CrewShift = z.infer<typeof CrewShiftSchema>;

export const AuditCategorySchema = z.enum([
  'flight',
  'gate',
  'turnaround',
  'baggage',
  'manifest',
  'weather',
  'clock',
  'crew',
  'irrops',
  'incident',
  'copilot',
  'system',
]);
export type AuditCategory = z.infer<typeof AuditCategorySchema>;

export const IncidentCategorySchema = z.enum([
  'Runway',
  'Terminal',
  'Baggage System',
  'Security',
  'Weather',
  'Airspace',
]);
export type IncidentCategory = z.infer<typeof IncidentCategorySchema>;

export const IncidentStatusSchema = z.enum(['Open', 'Monitoring', 'Resolved']);
export type IncidentStatus = z.infer<typeof IncidentStatusSchema>;

export const IncidentSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(3).max(120),
  category: IncidentCategorySchema,
  severity: z.enum(['Low', 'Medium', 'High']),
  location: z.string().trim().min(2).max(60),
  linkedGateId: z.string().nullable().optional(),
  linkedFlightId: z.string().nullable().optional(),
  linkedTerminal: TerminalSchema.nullable().optional(),
  status: IncidentStatusSchema,
  description: z.string().trim().min(3).max(500),
  simTime: TimeStringSchema,
  reportedAt: z.string(),
  updatedAt: z.string(),
});
export type Incident = z.infer<typeof IncidentSchema>;

export const CreateIncidentInputSchema = z.object({
  title: z.string().trim().min(3).max(120),
  category: IncidentCategorySchema,
  severity: z.enum(['Low', 'Medium', 'High']).default('Medium'),
  location: z.string().trim().min(2).max(60),
  linkedGateId: z.string().nullable().optional(),
  linkedFlightId: z.string().nullable().optional(),
  linkedTerminal: TerminalSchema.nullable().optional(),
  description: z.string().trim().min(3).max(500),
});
export type CreateIncidentInput = z.infer<typeof CreateIncidentInputSchema>;

export const UpdateIncidentInputSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  category: IncidentCategorySchema.optional(),
  severity: z.enum(['Low', 'Medium', 'High']).optional(),
  location: z.string().trim().min(2).max(60).optional(),
  linkedGateId: z.string().nullable().optional(),
  linkedFlightId: z.string().nullable().optional(),
  linkedTerminal: TerminalSchema.nullable().optional(),
  status: IncidentStatusSchema.optional(),
  description: z.string().trim().min(3).max(500).optional(),
});
export type UpdateIncidentInput = z.infer<typeof UpdateIncidentInputSchema>;

export const BulkDelayInputSchema = z.object({
  flightIds: z.array(z.string().min(1)).min(1, 'Select at least one flight.').max(100),
  deltaMinutes: z.number().int().min(-120).max(240).refine((v) => v !== 0, {
    message: 'Delay adjustment must be non-zero.',
  }),
  reason: z.string().trim().max(180).optional(),
});
export type BulkDelayInput = z.infer<typeof BulkDelayInputSchema>;

export const CreateBaggageInputSchema = z.object({
  tagNumber: z
    .string()
    .trim()
    .min(6)
    .max(20)
    .transform((v) => v.toUpperCase()),
  flightId: z.string().min(1),
  passengerName: z.string().trim().min(2).max(80),
  seatNumber: z
    .string()
    .trim()
    .min(2)
    .max(6)
    .transform((v) => v.toUpperCase()),
  weightKg: z.number().min(0.5).max(80),
  type: BaggageTypeSchema.default('Standard'),
  carouselOrBay: z.string().trim().min(2).max(30),
});
export type CreateBaggageInput = z.infer<typeof CreateBaggageInputSchema>;

export const UpdateManifestInputSchema = z.object({
  checkedIn: z.number().int().min(0).max(600).optional(),
  boarded: z.number().int().min(0).max(600).optional(),
  standby: z.number().int().min(0).max(120).optional(),
  wheelchairAssist: z.number().int().min(0).max(80).optional(),
  vipCount: z.number().int().min(0).max(150).optional(),
  connectingCount: z.number().int().min(0).max(400).optional(),
  manifestClosed: z.boolean().optional(),
});
export type UpdateManifestInput = z.infer<typeof UpdateManifestInputSchema>;

export const AuditEntrySchema = z.object({
  id: z.string().min(1),
  timestamp: z.string(),
  simTime: TimeStringSchema,
  actorRole: UserRoleSchema,
  category: AuditCategorySchema,
  action: z.string(),
  summary: z.string(),
  reversible: z.boolean(),
  undone: z.boolean(),
  undoSnapshot: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

export const GateMaintenanceInputSchema = z.object({
  status: GateStatusSchema,
});
export type GateMaintenanceInput = z.infer<typeof GateMaintenanceInputSchema>;

export const UpdateClockInputSchema = z.object({
  simDate: DateStringSchema.optional(),
  simTime: TimeStringSchema.optional(),
  deltaMinutes: z.number().int().min(-240).max(240).optional(),
});
export type UpdateClockInput = z.infer<typeof UpdateClockInputSchema>;

export const AirportMetaSchema = z.object({
  airportCode: z.string(),
  airportName: z.string(),
  currentSimDate: DateStringSchema.default('2026-12-30'),
  currentSimTime: TimeStringSchema,
  lastResetAt: z.string(),
  revision: z.number().int().min(1),
});
export type AirportMeta = z.infer<typeof AirportMetaSchema>;

export const AirportStateSchema = z.object({
  meta: AirportMetaSchema,
  gates: z.array(GateSchema),
  flights: z.array(FlightSchema),
  turnaroundTasks: z.array(TurnaroundTaskSchema),
  baggageItems: z.array(BaggageItemSchema),
  manifests: z.array(PassengerManifestSchema),
  proposals: z.array(OpsChangeProposalSchema),
  weather: RunwayWeatherSchema,
  connections: z.array(ConnectionLinkSchema),
  equipment: z.array(GroundEquipmentSchema),
  crewShifts: z.array(CrewShiftSchema),
  incidents: z.array(IncidentSchema).default([]),
  auditLog: z.array(AuditEntrySchema),
});
export type AirportState = z.infer<typeof AirportStateSchema>;

export interface GateConflict {
  gateId: string;
  gateCode: string;
  flightA: Flight;
  flightB: Flight;
  overlapMinutes: number;
  windowA: { start: number; end: number };
  windowB: { start: number; end: number };
}

export interface ConnectionRisk {
  link: ConnectionLink;
  inboundFlight: Flight;
  outboundFlight: Flight;
  availableMinutes: number;
  marginMinutes: number;
  riskLevel: 'Missed' | 'Critical' | 'Tight' | 'Safe';
}

export interface OpsKpis {
  totalFlights: number;
  onTimeRate: number;
  delayedCount: number;
  activeGates: number;
  operationalGates: number;
  totalGates: number;
  turnaroundCompletionRate: number;
  completedTasks: number;
  totalTasks: number;
  overdueTasks: number;
  baggageExceptionRate: number;
  exceptionBags: number;
  totalBags: number;
  activeConflicts: number;
  atRiskConnections: number;
  openIncidents: number;
}
