import express, { type NextFunction, type Request, type Response } from 'express';
import { ZodError } from 'zod';
import {
  AssignGateInputSchema,
  BulkDelayInputSchema,
  CopilotPlanRequestSchema,
  CreateBaggageInputSchema,
  CreateFlightInputSchema,
  CreateIncidentInputSchema,
  GateMaintenanceInputSchema,
  ToggleTurnaroundInputSchema,
  UpdateBaggageStatusInputSchema,
  UpdateClockInputSchema,
  UpdateConnectionActionInputSchema,
  UpdateEquipmentInputSchema,
  UpdateFlightInputSchema,
  UpdateIncidentInputSchema,
  UpdateManifestInputSchema,
  UpdateWeatherInputSchema,
  UserRoleSchema,
  type UserRole,
} from '../shared/types.ts';
import { hasPermission, ROLE_LABELS, type OpsPermission } from '../shared/ops.ts';
import { airportStore, DomainError, type AeroOpsStore } from './store.ts';
import { generateCopilotProposal } from './copilot.ts';

function getCallerRole(req: Request): UserRole {
  const header = req.header('x-aeroops-role');
  if (!header) return 'supervisor';
  const parsed = UserRoleSchema.safeParse(header);
  return parsed.success ? parsed.data : 'viewer';
}

function requirePermission(permission: OpsPermission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const role = getCallerRole(req);
    if (!hasPermission(role, permission)) {
      next(
        new DomainError(
          403,
          'FORBIDDEN_ROLE',
          `Role "${ROLE_LABELS[role]}" does not have permission for this action (${permission}).`
        )
      );
      return;
    }
    next();
  };
}

export function createApiApp(store: AeroOpsStore = airportStore) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  const sseClients = new Set<Response>();

  const broadcastSse = (eventName: string, data: unknown) => {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  store.subscribe((payload) => {
    broadcastSse('state:updated', {
      ...payload,
      connectedDesks: sseClients.size,
    });
  });

  const isServerless = Boolean(process.env.VERCEL);

  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const current = store.getState();
    if (isServerless) {
      res.write(
        `retry: 60000\nevent: init\ndata: ${JSON.stringify({
          revision: current.meta.revision,
          connectedDesks: 1,
          realtime: false,
        })}\n\n`
      );
      res.end();
      return;
    }

    sseClients.add(res);
    res.write(
      `event: init\ndata: ${JSON.stringify({
        revision: current.meta.revision,
        connectedDesks: sseClients.size,
        realtime: true,
      })}\n\n`
    );
    broadcastSse('presence:updated', { connectedDesks: sseClients.size });

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
      broadcastSse('presence:updated', { connectedDesks: sseClients.size });
    });
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      realtime: !isServerless,
      connectedDesks: isServerless ? 1 : sseClients.size,
      aiConfigured:
        Boolean(process.env.GEMINI_API_KEY) &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    });
  });

  app.get('/api/state', (_req: Request, res: Response) => {
    res.json(store.getState());
  });

  app.post(
    '/api/reset',
    requirePermission('system:reset'),
    (req: Request, res: Response) => {
      const state = store.resetState(getCallerRole(req));
      res.json({ message: 'Demo dataset restored.', state });
    }
  );

  // Flights CRUD & bulk delay
  app.get('/api/flights', (_req: Request, res: Response) => {
    res.json(store.getState().flights);
  });

  app.post(
    '/api/flights/bulk-delay',
    requirePermission('flights:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = BulkDelayInputSchema.parse(req.body);
        const result = store.bulkDelayFlights(input, getCallerRole(req));
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/flights',
    requirePermission('flights:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = CreateFlightInputSchema.parse(req.body);
        const result = store.createFlight(input, getCallerRole(req));
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/flights/:id',
    requirePermission('flights:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = UpdateFlightInputSchema.parse(req.body);
        const result = store.updateFlight(
          String(req.params.id),
          input,
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/flights/:id',
    requirePermission('flights:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const state = store.deleteFlight(
          String(req.params.id),
          getCallerRole(req)
        );
        res.json({ message: 'Flight removed.', state });
      } catch (err) {
        next(err);
      }
    }
  );

  // Gates & maintenance
  app.get('/api/gates', (_req: Request, res: Response) => {
    res.json(store.getState().gates);
  });

  app.post(
    '/api/flights/:id/gate',
    requirePermission('gates:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = AssignGateInputSchema.parse(req.body);
        const result = store.assignGate(
          String(req.params.id),
          input,
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/gates/:id/maintenance',
    requirePermission('gates:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = GateMaintenanceInputSchema.parse(req.body);
        const result = store.setGateMaintenance(
          String(req.params.id),
          input.status,
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Clock & weather/runway context
  app.patch(
    '/api/clock',
    requirePermission('clock:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = UpdateClockInputSchema.parse(req.body);
        const state = store.updateClock(input, getCallerRole(req));
        res.json({ state });
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/weather',
    requirePermission('weather:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = UpdateWeatherInputSchema.parse(req.body);
        const result = store.updateWeather(input, getCallerRole(req));
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Turnarounds
  app.get('/api/turnarounds', (_req: Request, res: Response) => {
    res.json(store.getState().turnaroundTasks);
  });

  app.patch(
    '/api/turnarounds/:id',
    requirePermission('turnarounds:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = ToggleTurnaroundInputSchema.parse(req.body);
        const result = store.toggleTurnaroundTask(
          String(req.params.id),
          input,
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Baggage & manifests
  app.get('/api/baggage', (_req: Request, res: Response) => {
    res.json(store.getState().baggageItems);
  });

  app.patch(
    '/api/baggage/:id',
    requirePermission('baggage:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = UpdateBaggageStatusInputSchema.parse(req.body);
        const result = store.updateBaggageStatus(
          String(req.params.id),
          input,
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/baggage',
    requirePermission('baggage:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = CreateBaggageInputSchema.parse(req.body);
        const result = store.createBaggageItem(input, getCallerRole(req));
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/manifests', (_req: Request, res: Response) => {
    res.json(store.getState().manifests);
  });

  app.patch(
    '/api/manifests/:flightId',
    requirePermission('manifests:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = UpdateManifestInputSchema.parse(req.body);
        const result = store.updateManifest(
          String(req.params.flightId),
          input,
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Operational incidents & NOTAMs
  app.get('/api/incidents', (_req: Request, res: Response) => {
    res.json(store.getState().incidents);
  });

  app.post(
    '/api/incidents',
    requirePermission('incidents:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = CreateIncidentInputSchema.parse(req.body);
        const result = store.createIncident(input, getCallerRole(req));
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.patch(
    '/api/incidents/:id',
    requirePermission('incidents:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = UpdateIncidentInputSchema.parse(req.body);
        const result = store.updateIncident(
          String(req.params.id),
          input,
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.delete(
    '/api/incidents/:id',
    requirePermission('incidents:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const state = store.deleteIncident(
          String(req.params.id),
          getCallerRole(req)
        );
        res.json({ message: 'Incident removed.', state });
      } catch (err) {
        next(err);
      }
    }
  );

  // IRROPS connections
  app.get('/api/connections', (_req: Request, res: Response) => {
    res.json(store.getState().connections);
  });

  app.patch(
    '/api/connections/:id',
    requirePermission('irrops:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = UpdateConnectionActionInputSchema.parse(req.body);
        const result = store.updateConnectionAction(
          String(req.params.id),
          input,
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Staff shifts & GSE equipment
  app.get('/api/equipment', (_req: Request, res: Response) => {
    res.json({
      equipment: store.getState().equipment,
      crewShifts: store.getState().crewShifts,
    });
  });

  app.patch(
    '/api/equipment/:id',
    requirePermission('crew:write'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = UpdateEquipmentInputSchema.parse(req.body);
        const result = store.updateEquipment(
          String(req.params.id),
          input,
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // Audit log & undo
  app.get('/api/audit', (_req: Request, res: Response) => {
    res.json(store.getState().auditLog);
  });

  app.post(
    '/api/audit/:id/undo',
    requirePermission('audit:undo'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = store.undoAuditEntry(
          String(req.params.id),
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // AI Ops Copilot
  app.post(
    '/api/copilot/plan',
    requirePermission('copilot:use'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { prompt } = CopilotPlanRequestSchema.parse(req.body);
        const state = store.getState();
        const proposal = await generateCopilotProposal(prompt, state);
        const updatedState = store.saveProposal(proposal);
        res.status(201).json({ proposal, state: updatedState });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/copilot/proposals/:id/apply',
    requirePermission('copilot:use'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = store.applyProposal(
          String(req.params.id),
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/copilot/proposals/:id/reject',
    requirePermission('copilot:use'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = store.rejectProposal(
          String(req.params.id),
          getCallerRole(req)
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // 404 for unknown API routes
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ code: 'NOT_FOUND', error: 'API endpoint not found.' });
  });

  // Global API error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        error: err.issues[0]?.message ?? 'Invalid request payload.',
        details: err.issues,
      });
      return;
    }
    if (err instanceof DomainError) {
      res.status(err.status).json({
        code: err.code,
        error: err.message,
        details: err.details,
      });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({
      code: 'INTERNAL_ERROR',
      error: 'An unexpected server error occurred.',
    });
  });

  return app;
}
