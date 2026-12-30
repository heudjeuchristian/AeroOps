import { useMemo, useState } from 'react';
import { AlertTriangle, Download, Edit3, Monitor, Plus, Search } from 'lucide-react';
import { compareFlightsBySchedule } from '../../shared/ops.ts';
import type {
  BulkDelayInput,
  Flight,
  FlightDirection,
  FlightStatus,
  Gate,
  Incident,
  Terminal,
} from '../../shared/types.ts';
import { exportFlightsToCsv, getFlightStatusTone, getGateCode } from '../lib/format.ts';

interface FlightBoardViewProps {
  flights: Flight[];
  gates: Gate[];
  incidents: Incident[];
  currentSimDate: string;
  canEdit: boolean;
  onCreateClick: () => void;
  onEditClick: (flight: Flight) => void;
  onStatusChange: (flightId: string, status: FlightStatus) => Promise<void>;
  onBulkDelay: (input: BulkDelayInput) => Promise<void>;
  onOpenDisplay: () => void;
}

const STATUS_FILTERS: Array<'ALL' | FlightStatus> = [
  'ALL',
  'Scheduled',
  'Boarding',
  'Delayed',
  'Hold',
  'Departed',
  'Arrived',
  'Cancelled',
];

const INLINE_STATUS_OPTIONS: FlightStatus[] = [
  'Scheduled',
  'Boarding',
  'Delayed',
  'Hold',
  'Departed',
  'Arrived',
  'Cancelled',
];

export function FlightBoardView({
  flights,
  gates,
  incidents,
  currentSimDate,
  canEdit,
  onCreateClick,
  onEditClick,
  onStatusChange,
  onBulkDelay,
  onOpenDisplay,
}: FlightBoardViewProps) {
  const [search, setSearch] = useState('');
  const [terminalFilter, setTerminalFilter] = useState<'ALL' | Terminal>('ALL');
  const [directionFilter, setDirectionFilter] = useState<'ALL' | FlightDirection>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | FlightStatus>('ALL');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkMinutes, setBulkMinutes] = useState<number>(20);
  const [bulkReason, setBulkReason] = useState('');
  const [applyingBulk, setApplyingBulk] = useState(false);

  const openIncidentByFlight = useMemo(() => {
    const map = new Map<string, Incident>();
    for (const inc of incidents) {
      if (inc.status === 'Resolved') continue;
      if (inc.linkedFlightId) map.set(inc.linkedFlightId, inc);
    }
    return map;
  }, [incidents]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...flights]
      .filter((f) => {
        if (terminalFilter !== 'ALL' && f.terminal !== terminalFilter) return false;
        if (directionFilter !== 'ALL' && f.direction !== directionFilter) return false;
        if (statusFilter !== 'ALL' && f.status !== statusFilter) return false;
        if (!q) return true;
        const gateCode = getGateCode(f.gateId, gates).toLowerCase();
        return (
          f.flightNumber.toLowerCase().includes(q) ||
          f.airline.toLowerCase().includes(q) ||
          f.origin.toLowerCase().includes(q) ||
          f.destination.toLowerCase().includes(q) ||
          f.aircraftType.toLowerCase().includes(q) ||
          gateCode.includes(q)
        );
      })
      .sort(compareFlightsBySchedule);
  }, [flights, gates, search, terminalFilter, directionFilter, statusFilter]);

  const eligibleVisibleIds = useMemo(
    () =>
      filtered
        .filter((f) => f.status !== 'Cancelled' && f.status !== 'Arrived' && f.status !== 'Departed')
        .map((f) => f.id),
    [filtered]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const allSelected =
      eligibleVisibleIds.length > 0 && eligibleVisibleIds.every((id) => selectedIds.has(id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(eligibleVisibleIds));
    }
  };

  const handleApplyBulk = async (minutes: number) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || minutes === 0) return;
    setApplyingBulk(true);
    try {
      await onBulkDelay({
        flightIds: ids,
        deltaMinutes: minutes,
        reason: bulkReason.trim() || undefined,
      });
      setSelectedIds(new Set());
      setBulkReason('');
    } finally {
      setApplyingBulk(false);
    }
  };

  const handleInlineStatus = async (flightId: string, status: FlightStatus) => {
    setUpdatingId(flightId);
    try {
      await onStatusChange(flightId, status);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
      {/* Toolbar */}
      <div className="px-6 py-4 border-b border-[#E2E6EC] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search flight, airline, route, or gate"
              aria-label="Search flights"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A] placeholder:text-[#64748B]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenDisplay}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9] transition-colors whitespace-nowrap shrink-0"
            >
              <Monitor className="w-4 h-4" />
              Display mode
            </button>
            <button
              type="button"
              onClick={() => exportFlightsToCsv(filtered, gates)}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={onCreateClick}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-white bg-[#0B57D0] rounded-md hover:bg-[#0846AD] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add flight
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {/* Terminal segmented buttons */}
          <div
            className="inline-flex items-center bg-[#F1F3F6] p-1 rounded-md"
            role="group"
            aria-label="Filter by terminal"
          >
            {(['ALL', 'A', 'B', 'C'] as const).map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setTerminalFilter(term)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  terminalFilter === term
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {term === 'ALL' ? 'All terminals' : `Term ${term}`}
              </button>
            ))}
          </div>

          {/* Direction segmented buttons */}
          <div
            className="inline-flex items-center bg-[#F1F3F6] p-1 rounded-md"
            role="group"
            aria-label="Filter by direction"
          >
            {(['ALL', 'ARR', 'DEP'] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => setDirectionFilter(dir)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  directionFilter === dir
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {dir === 'ALL' ? 'All moves' : dir === 'ARR' ? 'Arrivals' : 'Departures'}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#64748B]">
            <span>Status</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | FlightStatus)}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
            >
              {STATUS_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {s === 'ALL' ? 'All statuses' : s}
                </option>
              ))}
            </select>
          </label>

          <span className="text-xs text-[#64748B] ml-auto tabular-nums">
            Showing {filtered.length} of {flights.length} flights
          </span>
        </div>
      </div>

      {/* Bulk GDP / Delay Action Bar */}
      {canEdit && selectedIds.size > 0 && (
        <div className="px-6 py-3 bg-[#EBF2FE] border-b border-[#BFDBFE] flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-[#0846AD]">
            {selectedIds.size} flight{selectedIds.size === 1 ? '' : 's'} selected
          </span>
          <div className="inline-flex items-center gap-1">
            {[15, 30, 45].map((min) => (
              <button
                key={min}
                type="button"
                disabled={applyingBulk}
                onClick={() => void handleApplyBulk(min)}
                className="px-2.5 py-1 font-mono font-medium bg-white border border-[#93C5FD] text-[#0846AD] rounded hover:bg-[#DBEAFE] disabled:opacity-50"
              >
                +{min}m
              </button>
            ))}
          </div>
          <input
            type="number"
            min={-120}
            max={240}
            value={bulkMinutes}
            onChange={(e) => setBulkMinutes(Number(e.target.value))}
            aria-label="Custom delay minutes"
            className="w-20 px-2 py-1 font-mono bg-white border border-[#CBD2DC] rounded text-[#0F172A]"
          />
          <input
            type="text"
            value={bulkReason}
            onChange={(e) => setBulkReason(e.target.value)}
            placeholder="Reason (e.g. GDP marine layer)"
            className="flex-1 min-w-[160px] max-w-xs px-2.5 py-1 bg-white border border-[#CBD2DC] rounded text-[#0F172A]"
          />
          <button
            type="button"
            disabled={applyingBulk || bulkMinutes === 0}
            onClick={() => void handleApplyBulk(bulkMinutes)}
            className="px-3 py-1.5 font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded disabled:opacity-50"
          >
            {applyingBulk ? 'Applying...' : 'Apply adjustment'}
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="text-[#475569] hover:text-[#0F172A] underline ml-auto"
          >
            Clear selection
          </button>
        </div>
      )}

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <p className="text-sm font-medium text-[#0F172A]">No matching flights found</p>
          <p className="text-xs text-[#64748B]">
            Adjust your search or filters, or create a new flight record.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setTerminalFilter('ALL');
              setDirectionFilter('ALL');
              setStatusFilter('ALL');
            }}
            className="px-3.5 py-2 text-xs font-medium text-[#0B57D0] border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9]"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                {canEdit && (
                  <th className="py-2.5 pl-5 pr-2 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all active visible flights"
                      checked={
                        eligibleVisibleIds.length > 0 &&
                        eligibleVisibleIds.every((id) => selectedIds.has(id))
                      }
                      onChange={toggleSelectAllVisible}
                      className="w-3.5 h-3.5 rounded border-[#CBD2DC] text-[#0B57D0]"
                    />
                  </th>
                )}
                <th className={`py-2.5 ${canEdit ? 'pl-2' : 'pl-6'} pr-3`}>Flight</th>
                <th className="py-2.5 px-3">Move</th>
                <th className="py-2.5 px-3">Route</th>
                <th className="py-2.5 px-3 text-right">Sched</th>
                <th className="py-2.5 px-3 text-right">Est.</th>
                <th className="py-2.5 px-3">Gate</th>
                <th className="py-2.5 px-3">Aircraft</th>
                <th className="py-2.5 px-3 text-right">Pax</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EC] text-sm">
              {filtered.map((flight) => {
                const eligible =
                  flight.status !== 'Cancelled' &&
                  flight.status !== 'Arrived' &&
                  flight.status !== 'Departed';
                const linkedIncident = openIncidentByFlight.get(flight.id);
                const otherDay = flight.flightDate !== currentSimDate;
                return (
                <tr key={flight.id} className="hover:bg-[#F8FAFC] transition-colors">
                  {canEdit && (
                    <td className="py-3 pl-5 pr-2">
                      <input
                        type="checkbox"
                        disabled={!eligible}
                        checked={selectedIds.has(flight.id)}
                        onChange={() => toggleSelect(flight.id)}
                        aria-label={`Select ${flight.flightNumber}`}
                        className="w-3.5 h-3.5 rounded border-[#CBD2DC] text-[#0B57D0] disabled:opacity-30"
                      />
                    </td>
                  )}
                  <td className={`py-3 ${canEdit ? 'pl-2' : 'pl-6'} pr-3 whitespace-nowrap`}>
                    <div className="flex items-center gap-1.5 font-mono font-medium text-[#0F172A] tabular-nums">
                      <span>{flight.flightNumber}</span>
                      {linkedIncident && (
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 ${
                            linkedIncident.severity === 'High' ? 'text-[#B91C1C]' : 'text-[#B45309]'
                          }`}
                          aria-label={`Linked incident: ${linkedIncident.title}`}
                        />
                      )}
                    </div>
                    <div className="text-xs text-[#64748B]">{flight.airline}</div>
                  </td>
                  <td className="py-3 px-3 text-xs font-mono text-[#475569] whitespace-nowrap">
                    {flight.direction}
                    {flight.isInternational ? ' · INTL' : ''}
                  </td>
                  <td className="py-3 px-3 font-mono text-xs text-[#0F172A] whitespace-nowrap">
                    {flight.origin} → {flight.destination}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                    {flight.scheduledTime}
                    {otherDay && <div className="text-[10px] text-[#0B57D0]">{flight.flightDate}</div>}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                    <span className="font-medium text-[#0F172A]">{flight.estimatedTime}</span>
                    {flight.delayMinutes > 0 && (
                      <div className="text-[11px] text-[#B45309]">+{flight.delayMinutes}m</div>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-xs whitespace-nowrap">
                    <span
                      className={
                        flight.gateId ? 'text-[#0F172A] font-medium' : 'text-[#B91C1C] font-medium'
                      }
                    >
                      {getGateCode(flight.gateId, gates)}
                    </span>
                    <span className="text-[#64748B]"> / T{flight.terminal}</span>
                  </td>
                  <td className="py-3 px-3 text-xs text-[#334155] whitespace-nowrap">
                    <div>{flight.aircraftType}</div>
                    <div className="text-[#64748B] capitalize">{flight.aircraftSize}</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs text-[#334155] tabular-nums whitespace-nowrap">
                    {flight.passengers}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {canEdit ? (
                      <select
                        aria-label={`Status for ${flight.flightNumber}`}
                        value={flight.status}
                        disabled={updatingId === flight.id}
                        onChange={(e) =>
                          handleInlineStatus(flight.id, e.target.value as FlightStatus)
                        }
                        className={`text-xs bg-transparent border border-transparent hover:border-[#CBD2DC] focus:border-[#0B57D0] rounded px-1.5 py-1 cursor-pointer ${getFlightStatusTone(
                          flight.status
                        )}`}
                      >
                        {INLINE_STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt} className="text-[#0F172A] font-normal">
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className={`text-xs ${getFlightStatusTone(flight.status)}`}>
                        {flight.status}
                      </span>
                    )}
                  </td>
                  <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => onEditClick(flight)}
                        aria-label={`Edit ${flight.flightNumber}`}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0B57D0] hover:bg-[#EBF2FE] rounded transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    ) : (
                      <span className="text-xs text-[#94A3B8]">Read-only</span>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
