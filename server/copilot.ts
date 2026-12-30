import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  checkGateCompatibility,
  computeConnectionRisks,
  computeFlightWindow,
  findGateConflictsForFlight,
} from '../shared/ops.ts';
import type { AirportState, Flight, OpsChangeProposal, ProposalChange } from '../shared/types.ts';
import { DomainError } from './store.ts';

const GeminiProposalSchema = z.object({
  title: z.string().min(3).max(120),
  summary: z.string().min(10).max(400),
  rationale: z.string().min(10).max(600),
  severity: z.enum(['Low', 'Medium', 'High']),
  changes: z
    .array(
      z.object({
        flightNumber: z.string().min(2).max(12),
        changeType: z.enum(['gate', 'time', 'status']),
        field: z.enum(['gateId', 'estimatedTime', 'status']),
        newValue: z.string().min(1).max(30),
        reason: z.string().min(3).max(240),
        estimatedImpact: z.string().min(3).max(160),
      })
    )
    .max(8),
  warnings: z.array(z.string()).max(8),
});

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new DomainError(
      503,
      'MISSING_GEMINI_KEY',
      'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets to generate AI plans.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildAirportContext(state: AirportState): string {
  const gates = state.gates.map((g) => ({
    code: g.code,
    terminal: g.terminal,
    supportedSizes: g.supportedSizes,
    status: g.status,
    internationalCapable: g.internationalCapable,
  }));

  const flights = state.flights.map((f) => {
    const gateCode = f.gateId ? state.gates.find((g) => g.id === f.gateId)?.code ?? f.gateId : 'UNASSIGNED';
    const w = computeFlightWindow(f);
    return {
      flightNumber: f.flightNumber,
      airline: f.airline,
      direction: f.direction,
      route: `${f.origin}->${f.destination}`,
      scheduledTime: f.scheduledTime,
      estimatedTime: f.estimatedTime,
      blockMinutes: f.blockMinutes,
      windowMinutes: `${w.start}-${w.end}`,
      aircraftSize: f.aircraftSize,
      terminal: f.terminal,
      gateCode,
      status: f.status,
      delayMinutes: f.delayMinutes,
      isInternational: f.isInternational,
      notes: f.notes,
    };
  });

  const baggageExceptions = state.baggageItems
    .filter((b) => b.status === 'Exception' || b.status === 'Mishandled')
    .map((b) => ({
      tag: b.tagNumber,
      flightNumber: state.flights.find((f) => f.id === b.flightId)?.flightNumber ?? b.flightId,
      status: b.status,
      reason: b.exceptionReason,
    }));

  const connectionRisks = computeConnectionRisks(state)
    .filter((r) => r.link.resolvedAction === 'None')
    .map((r) => ({
      inbound: r.inboundFlight.flightNumber,
      outbound: r.outboundFlight.flightNumber,
      passengers: r.link.passengerCount,
      bags: r.link.bagCount,
      availableMinutes: r.availableMinutes,
      minConnectMinutes: r.link.minConnectMinutes,
      riskLevel: r.riskLevel,
    }));

  const openIncidents = (state.incidents ?? [])
    .filter((i) => i.status !== 'Resolved')
    .map((i) => ({
      title: i.title,
      category: i.category,
      severity: i.severity,
      location: i.location,
      status: i.status,
      description: i.description,
    }));

  return JSON.stringify({
    currentSimDateUTC: state.meta.currentSimDate,
    currentSimTimeUTC: state.meta.currentSimTime,
    runwayAndWeather: state.weather,
    openIncidents,
    gates,
    flights,
    connectionRisks,
    baggageExceptions,
  });
}

export async function generateCopilotProposal(
  prompt: string,
  state: AirportState
): Promise<OpsChangeProposal> {
  const ai = getClient();

  const systemInstruction = `You are an experienced airport duty operations planner for ${state.meta.airportCode} (${state.meta.airportName}).
Your job is to propose safe, minimal, concrete operational changes in response to the user's request.
Rules:
1. Only reference flightNumber values that exist in the provided flights array.
2. For gate changes (changeType: "gate", field: "gateId"), set newValue to a valid gate code like "A3", "B1", "C2" (never a maintenance gate), ensuring supportedSizes matches the aircraftSize and respecting the 10-minute turnaround buffer between gate windows.
3. For time changes (changeType: "time", field: "estimatedTime"), use 24-hour HH:MM UTC format.
4. For status changes (changeType: "status", field: "status"), use one of: Scheduled, Boarding, Delayed, Hold, Departed, Arrived, Cancelled.
5. Prefer zero-conflict assignments and explicitly call out terminal mismatches or international border constraints in warnings.
6. Return concise, practical operational rationale without inventing nonexistent flights or gates.`;

  const contextJson = buildAirportContext(state);

  let interaction;
  try {
    interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: `Current live airport state (UTC ${state.meta.currentSimTime}):\n${contextJson}\n\nOperator request:\n${prompt}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short operational plan title' },
            summary: { type: 'string', description: '1-2 sentence summary of proposed changes' },
            rationale: { type: 'string', description: 'Reasoning referencing gate capacity, buffers, and delays' },
            severity: { type: 'string', enum: ['Low', 'Medium', 'High'] },
            changes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  flightNumber: { type: 'string' },
                  changeType: { type: 'string', enum: ['gate', 'time', 'status'] },
                  field: { type: 'string', enum: ['gateId', 'estimatedTime', 'status'] },
                  newValue: { type: 'string' },
                  reason: { type: 'string' },
                  estimatedImpact: { type: 'string' },
                },
                required: ['flightNumber', 'changeType', 'field', 'newValue', 'reason', 'estimatedImpact'],
              },
            },
            warnings: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['title', 'summary', 'rationale', 'severity', 'changes', 'warnings'],
        },
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
    if (message.includes('API_KEY_INVALID') || message.includes('400')) {
      throw new DomainError(
        400,
        'GEMINI_KEY_INVALID',
        'The configured Gemini API key appears invalid. Check Settings > Secrets.'
      );
    }
    if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
      throw new DomainError(
        429,
        'GEMINI_RATE_LIMITED',
        'Gemini rate limit reached. Please wait a moment and try again.'
      );
    }
    throw new DomainError(502, 'GEMINI_ERROR', `Failed to generate operational plan: ${message}`);
  }

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new DomainError(502, 'GEMINI_EMPTY', 'Gemini returned an empty response for this request.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new DomainError(502, 'GEMINI_PARSE_ERROR', 'Gemini response was not valid JSON.');
  }

  const validated = GeminiProposalSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new DomainError(
      502,
      'GEMINI_SCHEMA_MISMATCH',
      'Gemini returned an unexpected plan schema. Try rephrasing your request.'
    );
  }

  // Enrich & verify changes against live state so oldValue is always accurate
  const simulatedFlights: Flight[] = structuredClone(state.flights);
  const resolvedChanges: ProposalChange[] = [];
  const serverWarnings = [...validated.data.warnings];

  for (const c of validated.data.changes) {
    const flight = simulatedFlights.find(
      (f) => f.flightNumber.toUpperCase() === c.flightNumber.toUpperCase()
    );
    if (!flight) {
      serverWarnings.push(`Skipped unknown flight reference ${c.flightNumber}.`);
      continue;
    }

    let oldValue = '';
    let cleanNewValue = c.newValue.trim();

    if (c.field === 'gateId') {
      const oldGate = flight.gateId
        ? state.gates.find((g) => g.id === flight.gateId)
        : null;
      oldValue = oldGate ? oldGate.code : 'UNASSIGNED';

      const targetGate = state.gates.find(
        (g) => g.code.toUpperCase() === cleanNewValue.toUpperCase() || g.id === cleanNewValue
      );
      if (!targetGate) {
        serverWarnings.push(`Skipped nonexistent gate "${cleanNewValue}" for ${flight.flightNumber}.`);
        continue;
      }
      cleanNewValue = targetGate.code;
      const compat = checkGateCompatibility(flight, targetGate);
      if (!compat.compatible) {
        serverWarnings.push(...compat.errors.map((e) => `${flight.flightNumber}: ${e}`));
      } else {
        serverWarnings.push(...compat.warnings.map((w) => `${flight.flightNumber}: ${w}`));
      }
      flight.gateId = targetGate.id;
      flight.terminal = targetGate.terminal;
    } else if (c.field === 'estimatedTime') {
      oldValue = flight.estimatedTime;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(cleanNewValue)) {
        serverWarnings.push(`Skipped invalid time "${cleanNewValue}" for ${flight.flightNumber}.`);
        continue;
      }
      flight.estimatedTime = cleanNewValue;
    } else {
      oldValue = flight.status;
      flight.status = cleanNewValue as Flight['status'];
    }

    if (oldValue === cleanNewValue) continue;

    resolvedChanges.push({
      id: `CHG-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      flightId: flight.id,
      flightNumber: flight.flightNumber,
      changeType: c.changeType,
      field: c.field,
      oldValue,
      newValue: cleanNewValue,
      reason: c.reason,
      estimatedImpact: c.estimatedImpact,
    });
  }

  // Flag any gate conflicts that would remain in the simulated outcome
  for (const chg of resolvedChanges) {
    const f = simulatedFlights.find((fl) => fl.id === chg.flightId);
    if (!f) continue;
    const conflicts = findGateConflictsForFlight(f, simulatedFlights, state.gates);
    for (const conflict of conflicts) {
      serverWarnings.push(
        `Potential conflict on Gate ${conflict.gateCode}: ${conflict.flightA.flightNumber} overlaps ${conflict.flightB.flightNumber} (${conflict.overlapMinutes}m). Applying will be blocked unless resolved.`
      );
    }
  }

  return {
    id: `PROP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    title: validated.data.title,
    summary: validated.data.summary,
    rationale: validated.data.rationale,
    severity: validated.data.severity,
    prompt,
    createdAt: new Date().toISOString(),
    status: 'Pending',
    changes: resolvedChanges,
    warnings: Array.from(new Set(serverWarnings)),
  };
}
