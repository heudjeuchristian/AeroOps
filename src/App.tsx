import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GitCompareArrows,
  Grid,
  History,
  LayoutDashboard,
  Luggage,
  Menu,
  Plane,
  Plus,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { computeKpis, hasPermission, ROLE_LABELS } from '../shared/ops.ts';
import type {
  AirportState,
  BaggageStatus,
  BulkDelayInput,
  ConnectionResolution,
  CreateBaggageInput,
  CreateFlightInput,
  CreateIncidentInput,
  EquipmentStatus,
  Flight,
  FlightStatus,
  Gate,
  IncidentStatus,
  TurnaroundTaskStatus,
  UpdateClockInput,
  UpdateFlightInput,
  UpdateManifestInput,
  UpdateWeatherInput,
  UserRole,
} from '../shared/types.ts';
import { api, setApiRole } from './lib/api.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { PanelSkeleton } from './components/PanelSkeleton.tsx';
import { OverviewView, type NavSection } from './components/OverviewView.tsx';
import { FlightBoardView } from './components/FlightBoardView.tsx';
import { GateMatrixView } from './components/GateMatrixView.tsx';
import { TurnaroundView } from './components/TurnaroundView.tsx';
import { BaggageManifestView } from './components/BaggageManifestView.tsx';
import { IrropsView } from './components/IrropsView.tsx';
import { IncidentsView } from './components/IncidentsView.tsx';
import { CrewEquipmentView } from './components/CrewEquipmentView.tsx';
import { AuditLogView } from './components/AuditLogView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { FidsKioskView } from './components/FidsKioskView.tsx';
import { WeatherClockStrip } from './components/WeatherClockStrip.tsx';
import { FlightModal } from './components/FlightModal.tsx';
import { HandoverModal } from './components/HandoverModal.tsx';
import { CopilotDrawer } from './components/CopilotDrawer.tsx';

const ROLE_STORAGE_KEY = 'aeroops_desk_role';

const ROLE_OPTIONS: UserRole[] = [
  'supervisor',
  'gate_controller',
  'ramp_lead',
  'baggage_agent',
  'viewer',
];

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  title: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', title: 'Operations Overview', icon: LayoutDashboard },
  { id: 'flights', label: 'Flight Board', title: 'Flight Board (FIDS)', icon: Plane },
  { id: 'gates', label: 'Gate Matrix', title: 'Gate Allocation', icon: Grid },
  { id: 'turnarounds', label: 'Turnarounds', title: 'Turnaround Tracker', icon: ClipboardCheck },
  { id: 'baggage', label: 'Baggage & Manifest', title: 'Baggage & Manifests', icon: Luggage },
  { id: 'irrops', label: 'IRROPS & Risk', title: 'IRROPS & Connection Risk', icon: GitCompareArrows },
  { id: 'incidents', label: 'Incidents', title: 'Incidents & NOTAMs', icon: AlertTriangle },
  { id: 'crew', label: 'Crew & GSE', title: 'Crew Shifts & Equipment', icon: Users },
  { id: 'analytics', label: 'Analytics', title: 'Analytics & SLA', icon: BarChart3 },
  { id: 'audit', label: 'Audit Log', title: 'Audit Log & Rollback', icon: History },
];

export default function App() {
  const [state, setState] = useState<AirportState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [connectedDesks, setConnectedDesks] = useState<number>(1);
  const [liveConnected, setLiveConnected] = useState(false);
  const [serverlessMode, setServerlessMode] = useState(false);

  const [role, setRole] = useState<UserRole>(() => {
    try {
      const saved = window.localStorage.getItem(ROLE_STORAGE_KEY) as UserRole | null;
      if (saved && ROLE_OPTIONS.includes(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'supervisor';
  });

  const [flightModalOpen, setFlightModalOpen] = useState(false);
  const [editingFlight, setEditingFlight] = useState<Flight | null>(null);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [displayModeOpen, setDisplayModeOpen] = useState(false);
  const [copilotPromptSeed, setCopilotPromptSeed] = useState<string | undefined>(undefined);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setApiRole(role);
    try {
      window.localStorage.setItem(ROLE_STORAGE_KEY, role);
    } catch {
      // Ignore storage errors
    }
  }, [role]);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const loadState = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const next = await api.getState();
      setState(next);
    } catch (err) {
      if (!silent) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to reach the AeroOps backend API.'
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Real-time Server-Sent Events sync across open browser tabs / desks (disabled on serverless hosts)
  useEffect(() => {
    let cancelled = false;
    let source: EventSource | null = null;

    const connect = async () => {
      try {
        const res = await fetch('/api/health');
        if (res.ok) {
          const health = (await res.json()) as { realtime?: boolean };
          if (cancelled) return;
          if (health.realtime === false) {
            setServerlessMode(true);
            setLiveConnected(false);
            return;
          }
        }
      } catch {
        // Proceed to SSE connection attempt if health check is unavailable
      }
      if (cancelled) return;

      try {
        source = new EventSource('/api/events');

        source.addEventListener('init', (evt) => {
          setLiveConnected(true);
          try {
            const data = JSON.parse((evt as MessageEvent).data) as {
              connectedDesks?: number;
              realtime?: boolean;
            };
            if (data.realtime === false) {
              setServerlessMode(true);
              setLiveConnected(false);
              source?.close();
              return;
            }
            if (typeof data.connectedDesks === 'number') setConnectedDesks(data.connectedDesks);
          } catch {
            // Ignore malformed event
          }
        });

        source.addEventListener('presence:updated', (evt) => {
          try {
            const data = JSON.parse((evt as MessageEvent).data) as { connectedDesks?: number };
            if (typeof data.connectedDesks === 'number') setConnectedDesks(data.connectedDesks);
          } catch {
            // Ignore malformed event
          }
        });

        source.addEventListener('state:updated', (evt) => {
          try {
            const data = JSON.parse((evt as MessageEvent).data) as {
              revision?: number;
              connectedDesks?: number;
            };
            if (typeof data.connectedDesks === 'number') setConnectedDesks(data.connectedDesks);
            setState((prev) => {
              if (!prev || (typeof data.revision === 'number' && data.revision > prev.meta.revision)) {
                void loadState(true);
              }
              return prev;
            });
          } catch {
            void loadState(true);
          }
        });

        source.onerror = () => {
          setLiveConnected(false);
        };
      } catch {
        setLiveConnected(false);
      }
    };

    void connect();

    return () => {
      cancelled = true;
      source?.close();
    };
  }, [loadState]);

  const handleOpenCreateFlight = () => {
    setEditingFlight(null);
    setFlightModalOpen(true);
  };

  const handleOpenEditFlight = (flight: Flight) => {
    setEditingFlight(flight);
    setFlightModalOpen(true);
  };

  const handleCreateFlight = async (input: CreateFlightInput) => {
    const res = await api.createFlight(input);
    setState(res.state);
    showToast('success', `Flight ${res.flight.flightNumber} added.`);
  };

  const handleUpdateFlight = async (id: string, input: UpdateFlightInput) => {
    const res = await api.updateFlight(id, input);
    setState(res.state);
    showToast('success', `Flight ${res.flight.flightNumber} updated.`);
  };

  const handleDeleteFlight = async (id: string) => {
    const res = await api.deleteFlight(id);
    setState(res.state);
    showToast('success', 'Flight removed from active board.');
  };

  const handleBulkDelay = async (input: BulkDelayInput) => {
    const res = await api.bulkDelayFlights(input);
    setState(res.state);
    const sign = input.deltaMinutes > 0 ? '+' : '';
    const skippedNote = res.skippedIds.length > 0 ? ` (${res.skippedIds.length} skipped)` : '';
    showToast(
      'success',
      `Adjusted ${res.updatedCount} flight${res.updatedCount === 1 ? '' : 's'} by ${sign}${input.deltaMinutes}m${skippedNote}.`
    );
  };

  const handleInlineStatusChange = async (flightId: string, status: FlightStatus) => {
    try {
      const res = await api.updateFlight(flightId, { status });
      setState(res.state);
      showToast('success', `${res.flight.flightNumber} marked ${status}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleAssignGate = async (flightId: string, gateId: string | null): Promise<string[]> => {
    const res = await api.assignGate(flightId, { gateId });
    setState(res.state);
    return res.warnings;
  };

  const handleToggleGateMaintenance = async (
    gateId: string,
    status: Gate['status']
  ): Promise<Flight[]> => {
    const res = await api.setGateMaintenance(gateId, status);
    setState(res.state);
    return res.affectedFlights;
  };

  const handleUpdateClock = async (input: UpdateClockInput) => {
    try {
      const res = await api.updateClock(input);
      setState(res.state);
      showToast('success', `Airport clock set to ${res.state.meta.currentSimTime} UTC.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Clock update failed.');
    }
  };

  const handleUpdateWeather = async (input: UpdateWeatherInput) => {
    try {
      const res = await api.updateWeather(input);
      setState(res.state);
      showToast('success', 'Runway and weather conditions updated.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Weather update failed.');
    }
  };

  const handleToggleTurnaround = async (taskId: string, status: TurnaroundTaskStatus) => {
    try {
      const res = await api.toggleTurnaroundTask(taskId, { status });
      setState(res.state);
      showToast('success', `${res.task.taskName} set to ${status}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update task.');
    }
  };

  const handleUpdateBaggage = async (
    bagId: string,
    status: BaggageStatus,
    exceptionReason: string | null,
    location: string
  ) => {
    const res = await api.updateBaggageStatus(bagId, {
      status,
      exceptionReason,
      location,
    });
    setState(res.state);
    showToast('success', `Bag ${res.bag.tagNumber} updated to ${status}.`);
  };

  const handleCreateBaggage = async (input: CreateBaggageInput) => {
    const res = await api.createBaggageItem(input);
    setState(res.state);
    showToast('success', `Checked in bag tag ${res.bag.tagNumber}.`);
  };

  const handleUpdateManifest = async (flightId: string, input: UpdateManifestInput) => {
    const res = await api.updateManifest(flightId, input);
    setState(res.state);
    showToast('success', 'Passenger manifest counts updated.');
  };

  const handleCreateIncident = async (input: CreateIncidentInput) => {
    try {
      const res = await api.createIncident(input);
      setState(res.state);
      showToast('success', `Incident "${res.incident.title}" logged.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to log incident.');
    }
  };

  const handleUpdateIncident = async (id: string, input: { status: IncidentStatus }) => {
    try {
      const res = await api.updateIncident(id, input);
      setState(res.state);
      showToast('success', `Incident marked ${res.incident.status}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update incident.');
    }
  };

  const handleDeleteIncident = async (id: string) => {
    try {
      const res = await api.deleteIncident(id);
      setState(res.state);
      showToast('success', 'Incident removed from log.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to delete incident.');
    }
  };

  const handleUpdateConnectionAction = async (
    connectionId: string,
    action: ConnectionResolution,
    holdMinutes?: number
  ) => {
    try {
      const res = await api.updateConnectionAction(connectionId, { action, holdMinutes });
      setState(res.state);
      showToast('success', `Connection updated: ${res.connection.resolvedAction}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to apply connection action.');
    }
  };

  const handleUpdateEquipment = async (
    equipmentId: string,
    payload: { status?: EquipmentStatus; assignedFlightId?: string | null }
  ) => {
    try {
      const res = await api.updateEquipment(equipmentId, payload);
      setState(res.state);
      showToast('success', `GSE ${res.equipment.assetCode} updated.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update equipment.');
    }
  };

  const handleUndo = async (auditId: string) => {
    try {
      const res = await api.undoAuditEntry(auditId);
      setState(res.state);
      showToast('success', `Undid: ${res.entry.action}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to undo entry.');
    }
  };

  const handleGeneratePlan = async (prompt: string) => {
    const res = await api.generateCopilotPlan(prompt);
    setState(res.state);
    return res.proposal;
  };

  const handleApplyProposal = async (proposalId: string) => {
    const res = await api.applyProposal(proposalId);
    setState(res.state);
    showToast('success', `Applied proposal "${res.proposal.title}".`);
  };

  const handleRejectProposal = async (proposalId: string) => {
    const res = await api.rejectProposal(proposalId);
    setState(res.state);
    showToast('success', `Rejected proposal "${res.proposal.title}".`);
  };

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      const res = await api.resetDemoData();
      setState(res.state);
      setConfirmReset(false);
      showToast('success', 'Demo dataset reset to initial schedule.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setResetting(false);
    }
  };

  const activeNavItem = NAV_ITEMS.find((n) => n.id === activeNav)!;
  const pendingProposalsCount =
    state?.proposals.filter((p) => p.status === 'Pending').length ?? 0;
  const kpis = state ? computeKpis(state) : null;
  const atRiskCount = kpis?.atRiskConnections ?? 0;
  const openIncidentsCount = kpis?.openIncidents ?? 0;

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-[#0F172A]">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0F172A]/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Persistent Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[248px] bg-white border-r border-[#E2E6EC] flex flex-col transform transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-6 flex items-center justify-between border-b border-[#E2E6EC]">
          <button
            type="button"
            onClick={() => {
              setActiveNav('overview');
              setMobileMenuOpen(false);
            }}
            className="text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            AeroOps
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#EBF2FE] text-[#0B57D0]'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F6F7F9]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'irrops' && atRiskCount > 0 && (
                  <span className="text-xs font-mono font-semibold text-[#B91C1C] tabular-nums">
                    {atRiskCount}
                  </span>
                )}
                {item.id === 'incidents' && openIncidentsCount > 0 && (
                  <span className="text-xs font-mono font-semibold text-[#B45309] tabular-nums">
                    {openIncidentsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Role Switcher, Live Presence & Reset */}
        <div className="p-4 border-t border-[#E2E6EC] space-y-3">
          <label className="block space-y-1">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
              <Shield className="w-3.5 h-3.5" />
              Desk role
            </span>
            <select
              aria-label="Select desk role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>

          {state && (
            <div className="text-xs text-[#64748B] tabular-nums space-y-0.5 px-0.5">
              <div className="font-medium text-[#334155]">
                {state.meta.airportCode} · {state.meta.currentSimTime} UTC
              </div>
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    serverlessMode
                      ? 'bg-[#0B57D0]'
                      : liveConnected
                      ? 'bg-[#15803D]'
                      : 'bg-[#94A3B8]'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {serverlessMode
                    ? 'Single-desk mode (serverless)'
                    : liveConnected
                    ? `Live sync · ${connectedDesks} desk${connectedDesks === 1 ? '' : 's'}`
                    : 'Reconnecting sync...'}
                </span>
              </div>
            </div>
          )}

          {state && (
            <button
              type="button"
              onClick={() => {
                setHandoverOpen(true);
                setMobileMenuOpen(false);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD2DC] hover:bg-[#F6F7F9] rounded-md transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              Shift handover
            </button>
          )}

          {hasPermission(role, 'system:reset') && (
            <>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#475569] hover:text-[#0F172A] bg-white border border-[#CBD2DC] hover:bg-[#F6F7F9] rounded-md transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset demo data
                </button>
              ) : (
                <div className="p-2.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] space-y-2">
                  <p className="text-[11px] text-[#991B1B] font-medium">
                    Restore initial schedule and clear audit log?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={handleResetDemo}
                      className="flex-1 px-2 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded"
                    >
                      {resetting ? 'Resetting...' : 'Reset'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="flex-1 px-2 py-1.5 text-xs font-medium text-[#475569] bg-white border border-[#CBD2DC] rounded"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-[#E2E6EC] px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="p-2 -ml-2 text-[#475569] hover:text-[#0F172A] lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-[#64748B] hidden sm:inline">AeroOps</span>
              <span className="text-[#CBD2DC] hidden sm:inline">/</span>
              <h1 className="font-semibold text-[#0F172A] truncate">{activeNavItem.title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Quick search"
              title="Quick search (Ctrl/Cmd+K)"
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#475569] hover:text-[#0F172A] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9] transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Search</span>
              <span className="hidden md:inline font-mono text-[10px] text-[#94A3B8]">⌘K</span>
            </button>
            <button
              type="button"
              disabled={!hasPermission(role, 'flights:write')}
              onClick={handleOpenCreateFlight}
              title={
                hasPermission(role, 'flights:write')
                  ? 'Add a flight'
                  : `${ROLE_LABELS[role]} cannot create flights`
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New flight
            </button>
            <button
              type="button"
              disabled={!hasPermission(role, 'copilot:use')}
              onClick={() => {
                setCopilotPromptSeed(undefined);
                setCopilotOpen(true);
              }}
              title={
                hasPermission(role, 'copilot:use')
                  ? 'Open AI Ops Copilot'
                  : `${ROLE_LABELS[role]} cannot invoke the ops copilot`
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B57D0] rounded-md hover:bg-[#0846AD] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                Ops copilot
                {pendingProposalsCount > 0 ? ` (${pendingProposalsCount})` : ''}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {loading && !state ? (
            <PanelSkeleton rows={8} />
          ) : loadError ? (
            <div
              role="alert"
              className="bg-white border border-[#E2E6EC] rounded-lg p-8 flex flex-col items-start gap-4 max-w-xl"
            >
              <div className="flex items-center gap-2 text-[#B91C1C]">
                <AlertCircle className="w-5 h-5" />
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Unable to load airport operations state
                </h2>
              </div>
              <p className="text-sm text-[#475569]">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadState()}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md"
              >
                Retry connection
              </button>
            </div>
          ) : state ? (
            <>
              <ErrorBoundary panelName="Runway & Weather Strip">
                <WeatherClockStrip
                  weather={state.weather}
                  currentSimDate={state.meta.currentSimDate}
                  currentSimTime={state.meta.currentSimTime}
                  canEditWeather={hasPermission(role, 'weather:write')}
                  canEditClock={hasPermission(role, 'clock:write')}
                  onUpdateWeather={handleUpdateWeather}
                  onUpdateClock={handleUpdateClock}
                />
              </ErrorBoundary>

              {activeNav === 'overview' && (
                <ErrorBoundary panelName="Overview">
                  <OverviewView
                    state={state}
                    onNavigate={setActiveNav}
                    onEditFlight={handleOpenEditFlight}
                    onOpenCopilot={(seed) => {
                      if (!hasPermission(role, 'copilot:use')) {
                        showToast('error', `${ROLE_LABELS[role]} cannot open the AI Ops Copilot.`);
                        return;
                      }
                      setCopilotPromptSeed(seed);
                      setCopilotOpen(true);
                    }}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'flights' && (
                <ErrorBoundary panelName="Flight Board">
                  <FlightBoardView
                    flights={state.flights}
                    gates={state.gates}
                    incidents={state.incidents ?? []}
                    currentSimDate={state.meta.currentSimDate}
                    canEdit={hasPermission(role, 'flights:write')}
                    onCreateClick={handleOpenCreateFlight}
                    onEditClick={handleOpenEditFlight}
                    onStatusChange={handleInlineStatusChange}
                    onBulkDelay={handleBulkDelay}
                    onOpenDisplay={() => setDisplayModeOpen(true)}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'gates' && (
                <ErrorBoundary panelName="Gate Allocation Matrix">
                  <GateMatrixView
                    flights={state.flights}
                    gates={state.gates}
                    incidents={state.incidents ?? []}
                    currentSimDate={state.meta.currentSimDate}
                    currentSimTime={state.meta.currentSimTime}
                    canEdit={hasPermission(role, 'gates:write')}
                    onAssignGate={handleAssignGate}
                    onToggleGateMaintenance={handleToggleGateMaintenance}
                    onEditFlight={handleOpenEditFlight}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'turnarounds' && (
                <ErrorBoundary panelName="Turnaround Tracker">
                  <TurnaroundView
                    flights={state.flights}
                    gates={state.gates}
                    tasks={state.turnaroundTasks}
                    currentSimDate={state.meta.currentSimDate}
                    currentSimTime={state.meta.currentSimTime}
                    canEdit={hasPermission(role, 'turnarounds:write')}
                    onToggleTask={handleToggleTurnaround}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'baggage' && (
                <ErrorBoundary panelName="Baggage & Manifest">
                  <BaggageManifestView
                    flights={state.flights}
                    baggageItems={state.baggageItems}
                    manifests={state.manifests}
                    canEditBaggage={hasPermission(role, 'baggage:write')}
                    canEditManifest={hasPermission(role, 'manifests:write')}
                    onUpdateBaggageStatus={handleUpdateBaggage}
                    onCreateBaggage={handleCreateBaggage}
                    onUpdateManifest={handleUpdateManifest}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'irrops' && (
                <ErrorBoundary panelName="IRROPS & Connection Risk">
                  <IrropsView
                    state={state}
                    canEdit={hasPermission(role, 'irrops:write')}
                    onUpdateConnectionAction={handleUpdateConnectionAction}
                    onOpenCopilot={(seed) => {
                      if (!hasPermission(role, 'copilot:use')) {
                        showToast('error', `${ROLE_LABELS[role]} cannot open the AI Ops Copilot.`);
                        return;
                      }
                      setCopilotPromptSeed(seed);
                      setCopilotOpen(true);
                    }}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'incidents' && (
                <ErrorBoundary panelName="Incidents & NOTAMs">
                  <IncidentsView
                    incidents={state.incidents ?? []}
                    gates={state.gates}
                    flights={state.flights}
                    canEdit={hasPermission(role, 'incidents:write')}
                    onCreateIncident={handleCreateIncident}
                    onUpdateIncident={handleUpdateIncident}
                    onDeleteIncident={handleDeleteIncident}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'crew' && (
                <ErrorBoundary panelName="Crew Shifts & GSE">
                  <CrewEquipmentView
                    state={state}
                    canEdit={hasPermission(role, 'crew:write')}
                    onUpdateEquipment={handleUpdateEquipment}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'analytics' && (
                <ErrorBoundary panelName="Analytics & SLA">
                  <AnalyticsView state={state} />
                </ErrorBoundary>
              )}

              {activeNav === 'audit' && (
                <ErrorBoundary panelName="Audit Log">
                  <AuditLogView
                    entries={state.auditLog}
                    canUndo={hasPermission(role, 'audit:undo')}
                    onUndo={handleUndo}
                  />
                </ErrorBoundary>
              )}
            </>
          ) : null}
        </main>
      </div>

      {state && (
        <>
          <FlightModal
            open={flightModalOpen}
            flight={editingFlight}
            liveFlight={
              editingFlight
                ? state.flights.find((f) => f.id === editingFlight.id) ?? null
                : null
            }
            currentSimDate={state.meta.currentSimDate}
            gates={state.gates}
            onClose={() => setFlightModalOpen(false)}
            onCreate={handleCreateFlight}
            onUpdate={handleUpdateFlight}
            onDelete={handleDeleteFlight}
          />
          <HandoverModal
            open={handoverOpen}
            state={state}
            onClose={() => setHandoverOpen(false)}
          />
          <CopilotDrawer
            open={copilotOpen}
            initialPrompt={copilotPromptSeed}
            proposals={state.proposals}
            onClose={() => setCopilotOpen(false)}
            onGeneratePlan={handleGeneratePlan}
            onApplyProposal={handleApplyProposal}
            onRejectProposal={handleRejectProposal}
          />
          <CommandPalette
            open={commandPaletteOpen}
            state={state}
            canEditFlights={hasPermission(role, 'flights:write')}
            onClose={() => setCommandPaletteOpen(false)}
            onNavigate={setActiveNav}
            onEditFlight={handleOpenEditFlight}
          />
          <FidsKioskView
            open={displayModeOpen}
            state={state}
            onExit={() => setDisplayModeOpen(false)}
          />
        </>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 text-sm rounded-lg border shadow-md max-w-md ${
            toast.type === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : 'bg-white border-[#CBD2DC] text-[#0F172A]'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
