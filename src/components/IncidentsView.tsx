import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import type {
  CreateIncidentInput,
  Flight,
  Gate,
  Incident,
  IncidentCategory,
  IncidentStatus,
  Terminal,
} from '../../shared/types.ts';

interface IncidentsViewProps {
  incidents: Incident[];
  gates: Gate[];
  flights: Flight[];
  canEdit: boolean;
  onCreateIncident: (input: CreateIncidentInput) => Promise<void>;
  onUpdateIncident: (id: string, input: { status: IncidentStatus }) => Promise<void>;
  onDeleteIncident: (id: string) => Promise<void>;
}

const CATEGORIES: IncidentCategory[] = [
  'Runway',
  'Terminal',
  'Baggage System',
  'Security',
  'Weather',
  'Airspace',
];

export function IncidentsView({
  incidents,
  gates,
  flights,
  canEdit,
  onCreateIncident,
  onUpdateIncident,
  onDeleteIncident,
}: IncidentsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ALL' | IncidentStatus>('ACTIVE');
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<IncidentCategory>('Terminal');
  const [severity, setSeverity] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [location, setLocation] = useState('');
  const [linkedTerminal, setLinkedTerminal] = useState<string>('');
  const [linkedGateId, setLinkedGateId] = useState<string>('');
  const [linkedFlightId, setLinkedFlightId] = useState<string>('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (statusFilter === 'ACTIVE') return inc.status !== 'Resolved';
      if (statusFilter === 'ALL') return true;
      return inc.status === statusFilter;
    });
  }, [incidents, statusFilter]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onCreateIncident({
        title: title.trim(),
        category,
        severity,
        location: location.trim(),
        linkedTerminal: linkedTerminal ? (linkedTerminal as Terminal) : null,
        linkedGateId: linkedGateId || null,
        linkedFlightId: linkedFlightId || null,
        description: description.trim(),
      });
      setTitle('');
      setLocation('');
      setLinkedTerminal('');
      setLinkedGateId('');
      setLinkedFlightId('');
      setDescription('');
      setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">Incidents & NOTAM log</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Track non-flight operational events; open items are included in AI Ops Copilot planning and shift handovers
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center bg-[#F1F3F6] p-1 rounded-md">
            {(['ACTIVE', 'ALL', 'Resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  statusFilter === st
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {st === 'ACTIVE' ? 'Open & monitoring' : st === 'ALL' ? 'All' : 'Resolved'}
              </button>
            ))}
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {showForm ? 'Cancel' : 'Log incident'}
            </button>
          )}
        </div>
      </div>

      {showForm && canEdit && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="space-y-1 text-xs font-medium text-[#334155] lg:col-span-2">
              <span>Incident title</span>
              <input
                required
                minLength={3}
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Runway 28L FOD sweep"
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as IncidentCategory)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>Severity</span>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as 'Low' | 'Medium' | 'High')}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>Location</span>
              <input
                required
                minLength={2}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Terminal B · Security Lane 4"
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155] sm:col-span-2">
              <span>Details</span>
              <input
                required
                minLength={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Operational impact, expected duration, and team notified"
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>Link terminal (optional)</span>
              <select
                value={linkedTerminal}
                onChange={(e) => setLinkedTerminal(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="">None</option>
                <option value="A">Terminal A</option>
                <option value="B">Terminal B</option>
                <option value="C">Terminal C</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>Link gate (optional)</span>
              <select
                value={linkedGateId}
                onChange={(e) => setLinkedGateId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="">None</option>
                {gates.map((g) => (
                  <option key={g.id} value={g.id}>
                    Gate {g.code} (T{g.terminal})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-[#334155]">
              <span>Link flight (optional)</span>
              <select
                value={linkedFlightId}
                onChange={(e) => setLinkedFlightId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="">None</option>
                {flights.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.flightNumber} ({f.origin}→{f.destination})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium text-[#334155] border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Publish incident'}
            </button>
          </div>
        </form>
      )}

      <section className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#64748B]">
            No operational incidents match this filter.
          </div>
        ) : (
          filtered.map((inc) => {
            const sevTone =
              inc.severity === 'High'
                ? 'text-[#B91C1C] font-semibold'
                : inc.severity === 'Medium'
                ? 'text-[#B45309] font-medium'
                : 'text-[#475569] font-medium';
            return (
              <div
                key={inc.id}
                className="px-6 py-4 flex flex-wrap items-start justify-between gap-4 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="space-y-1 flex-1 min-w-[260px]">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        inc.severity === 'High'
                          ? 'text-[#B91C1C]'
                          : inc.severity === 'Medium'
                          ? 'text-[#B45309]'
                          : 'text-[#64748B]'
                      }`}
                    />
                    <span className="font-semibold text-[#0F172A]">{inc.title}</span>
                    <span className={`text-xs ${sevTone}`}>{inc.severity}</span>
                  </div>
                  <div className="text-xs text-[#64748B] tabular-nums">
                    {inc.category} · {inc.location}
                    {inc.linkedTerminal ? ` · Term ${inc.linkedTerminal}` : ''}
                    {inc.linkedGateId
                      ? ` · Gate ${gates.find((g) => g.id === inc.linkedGateId)?.code ?? inc.linkedGateId}`
                      : ''}
                    {inc.linkedFlightId
                      ? ` · Flight ${flights.find((f) => f.id === inc.linkedFlightId)?.flightNumber ?? inc.linkedFlightId}`
                      : ''}
                    {' '}· Logged {inc.simTime} UTC
                  </div>
                  <p className="text-sm text-[#334155] leading-relaxed max-w-3xl pt-0.5">
                    {inc.description}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {canEdit ? (
                    <>
                      <select
                        aria-label={`Status for ${inc.title}`}
                        value={inc.status}
                        onChange={(e) =>
                          void onUpdateIncident(inc.id, {
                            status: e.target.value as IncidentStatus,
                          })
                        }
                        className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                      >
                        <option value="Open">Open</option>
                        <option value="Monitoring">Monitoring</option>
                        <option value="Resolved">Resolved</option>
                      </select>

                      {confirmDeleteId === inc.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteIncident(inc.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#B91C1C] rounded"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 text-xs text-[#475569]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(inc.id)}
                          aria-label={`Delete ${inc.title}`}
                          className="p-1.5 text-[#64748B] hover:text-[#B91C1C] rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-xs font-medium text-[#475569]">{inc.status}</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
