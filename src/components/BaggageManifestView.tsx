import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Download, Plus, Search } from 'lucide-react';
import type {
  BaggageItem,
  BaggageStatus,
  CreateBaggageInput,
  Flight,
  PassengerManifest,
  UpdateManifestInput,
} from '../../shared/types.ts';
import { exportBaggageToCsv, getBaggageStatusTone } from '../lib/format.ts';

interface BaggageManifestViewProps {
  flights: Flight[];
  baggageItems: BaggageItem[];
  manifests: PassengerManifest[];
  canEditBaggage: boolean;
  canEditManifest: boolean;
  onUpdateBaggageStatus: (
    bagId: string,
    status: BaggageStatus,
    exceptionReason: string | null,
    location: string
  ) => Promise<void>;
  onCreateBaggage: (input: CreateBaggageInput) => Promise<void>;
  onUpdateManifest: (flightId: string, input: UpdateManifestInput) => Promise<void>;
}

const BAG_STATUS_OPTIONS: BaggageStatus[] = [
  'Checked In',
  'Screened',
  'Loaded',
  'In Transit',
  'Claim',
  'Exception',
  'Mishandled',
];

export function BaggageManifestView({
  flights,
  baggageItems,
  manifests,
  canEditBaggage,
  canEditManifest,
  onUpdateBaggageStatus,
  onCreateBaggage,
  onUpdateManifest,
}: BaggageManifestViewProps) {
  const [subTab, setSubTab] = useState<'baggage' | 'manifests'>('baggage');
  const [tagQuery, setTagQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'EXCEPTIONS' | BaggageStatus>('ALL');
  const [selectedBagId, setSelectedBagId] = useState<string | null>(baggageItems[0]?.id ?? null);

  // Create bag form state
  const [showCreateBag, setShowCreateBag] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [newFlightId, setNewFlightId] = useState(flights[0]?.id ?? '');
  const [newPax, setNewPax] = useState('');
  const [newSeat, setNewSeat] = useState('14A');
  const [newWeight, setNewWeight] = useState(18.5);
  const [newType, setNewType] = useState<BaggageItem['type']>('Standard');
  const [newBay, setNewBay] = useState('Make-up Bay 2');
  const [creatingBag, setCreatingBag] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Update form state
  const [nextStatus, setNextStatus] = useState<BaggageStatus>('Loaded');
  const [nextLocation, setNextLocation] = useState('');
  const [nextReason, setNextReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Manifest editor state
  const [manifestFlightId, setManifestFlightId] = useState<string>(flights[0]?.id ?? '');
  const [editingManifest, setEditingManifest] = useState(false);
  const [mCheckedIn, setMCheckedIn] = useState(0);
  const [mBoarded, setMBoarded] = useState(0);
  const [mStandby, setMStandby] = useState(0);
  const [mWheelchair, setMWheelchair] = useState(0);
  const [mVip, setMVip] = useState(0);
  const [mConnecting, setMConnecting] = useState(0);
  const [mClosed, setMClosed] = useState(false);
  const [savingManifest, setSavingManifest] = useState(false);
  const [manifestError, setManifestError] = useState<string | null>(null);

  const filteredBags = useMemo(() => {
    const q = tagQuery.trim().toLowerCase();
    return baggageItems.filter((bag) => {
      if (statusFilter === 'EXCEPTIONS') {
        if (bag.status !== 'Exception' && bag.status !== 'Mishandled') return false;
      } else if (statusFilter !== 'ALL' && bag.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const flight = flights.find((f) => f.id === bag.flightId);
      return (
        bag.tagNumber.toLowerCase().includes(q) ||
        bag.passengerName.toLowerCase().includes(q) ||
        bag.carouselOrBay.toLowerCase().includes(q) ||
        (flight?.flightNumber.toLowerCase().includes(q) ?? false)
      );
    });
  }, [baggageItems, flights, tagQuery, statusFilter]);

  const activeBag =
    filteredBags.find((b) => b.id === selectedBagId) ??
    filteredBags[0] ??
    null;

  const activeManifest =
    manifests.find((m) => m.flightId === manifestFlightId) ?? manifests[0] ?? null;
  const activeManifestFlight = activeManifest
    ? flights.find((f) => f.id === activeManifest.flightId) ?? null
    : null;

  useEffect(() => {
    if (activeManifest) {
      setMCheckedIn(activeManifest.checkedIn);
      setMBoarded(activeManifest.boarded);
      setMStandby(activeManifest.standby);
      setMWheelchair(activeManifest.wheelchairAssist);
      setMVip(activeManifest.vipCount);
      setMConnecting(activeManifest.connectingCount);
      setMClosed(activeManifest.manifestClosed);
      setManifestError(null);
    }
  }, [activeManifest]);

  const selectBag = (bag: BaggageItem) => {
    setSelectedBagId(bag.id);
    setNextStatus(bag.status);
    setNextLocation(bag.carouselOrBay);
    setNextReason(bag.exceptionReason ?? '');
    setFormError(null);
  };

  const handleBagUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBag || !canEditBaggage) return;
    setSaving(true);
    setFormError(null);
    try {
      await onUpdateBaggageStatus(
        activeBag.id,
        nextStatus,
        nextStatus === 'Exception' || nextStatus === 'Mishandled'
          ? nextReason.trim() || 'Manual review required'
          : null,
        nextLocation.trim() || activeBag.carouselOrBay
      );
      setNextReason('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update baggage status.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBag = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEditBaggage) return;
    setCreatingBag(true);
    setCreateError(null);
    try {
      await onCreateBaggage({
        tagNumber: newTag.trim().toUpperCase(),
        flightId: newFlightId || flights[0]?.id || '',
        passengerName: newPax.trim(),
        seatNumber: newSeat.trim().toUpperCase(),
        weightKg: Number(newWeight),
        type: newType,
        carouselOrBay: newBay.trim(),
      });
      setNewTag('');
      setNewPax('');
      setShowCreateBag(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create baggage tag.');
    } finally {
      setCreatingBag(false);
    }
  };

  const handleManifestSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeManifest || !canEditManifest) return;
    setSavingManifest(true);
    setManifestError(null);
    try {
      await onUpdateManifest(activeManifest.flightId, {
        checkedIn: Number(mCheckedIn),
        boarded: Number(mBoarded),
        standby: Number(mStandby),
        wheelchairAssist: Number(mWheelchair),
        vipCount: Number(mVip),
        connectingCount: Number(mConnecting),
        manifestClosed: mClosed,
      });
      setEditingManifest(false);
    } catch (err) {
      setManifestError(err instanceof Error ? err.message : 'Unable to update manifest.');
    } finally {
      setSavingManifest(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center bg-[#F1F3F6] p-1 rounded-md">
          <button
            type="button"
            onClick={() => setSubTab('baggage')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors ${
              subTab === 'baggage'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Baggage lookup ({baggageItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('manifests')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors ${
              subTab === 'manifests'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Passenger manifests ({manifests.length})
          </button>
        </div>

        {subTab === 'baggage' && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={filteredBags.length === 0}
              onClick={() => exportBaggageToCsv(filteredBags, flights)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            {canEditBaggage && (
              <button
                type="button"
                onClick={() => setShowCreateBag((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {showCreateBag ? 'Cancel' : 'Check in bag'}
              </button>
            )}
          </div>
        )}
      </div>

      {subTab === 'baggage' ? (
        <div className="space-y-5">
          {showCreateBag && canEditBaggage && (
            <form
              onSubmit={handleCreateBag}
              className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0F172A]">Check in new baggage tag</h3>
                <span className="text-xs text-[#64748B]">Starts in Checked In status</span>
              </div>
              {createError && (
                <div className="flex items-start gap-2 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="space-y-1 text-xs font-medium text-[#334155]">
                  <span>Tag number</span>
                  <input
                    required
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="016-884120"
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[#334155]">
                  <span>Flight</span>
                  <select
                    required
                    value={newFlightId}
                    onChange={(e) => setNewFlightId(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                  >
                    {flights.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.flightNumber} ({f.origin}→{f.destination})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-[#334155]">
                  <span>Passenger name</span>
                  <input
                    required
                    minLength={2}
                    value={newPax}
                    onChange={(e) => setNewPax(e.target.value)}
                    placeholder="A. Patel"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[#334155]">
                  <span>Seat</span>
                  <input
                    required
                    value={newSeat}
                    onChange={(e) => setNewSeat(e.target.value)}
                    placeholder="14A"
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <label className="space-y-1 text-xs font-medium text-[#334155]">
                  <span>Weight (kg)</span>
                  <input
                    type="number"
                    min={0.5}
                    max={50}
                    step="0.5"
                    required
                    value={newWeight}
                    onChange={(e) => setNewWeight(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[#334155]">
                  <span>Bag type</span>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as BaggageItem['type'])}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                  >
                    <option value="Standard">Standard</option>
                    <option value="Transfer">Transfer</option>
                    <option value="Priority">Priority</option>
                    <option value="Oversized">Oversized</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-[#334155]">
                  <span>Initial bay / carousel</span>
                  <input
                    required
                    value={newBay}
                    onChange={(e) => setNewBay(e.target.value)}
                    placeholder="Make-up Bay 2"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                  />
                </label>
                <button
                  type="submit"
                  disabled={creatingBag}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md disabled:opacity-60 h-[38px]"
                >
                  {creatingBag ? 'Creating...' : 'Create tag'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Search + Bag List */}
          <section className="lg:col-span-7 bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={tagQuery}
                  onChange={(e) => setTagQuery(e.target.value)}
                  placeholder="Lookup tag #, passenger, flight, or bay"
                  aria-label="Lookup baggage tag"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | 'EXCEPTIONS' | BaggageStatus)
                }
                aria-label="Filter baggage status"
                className="px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="ALL">All statuses</option>
                <option value="EXCEPTIONS">Exceptions & mishandled</option>
                {BAG_STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {filteredBags.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#64748B]">
                No baggage items match this lookup filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                      <th className="py-2.5 pl-5 pr-3">Tag</th>
                      <th className="py-2.5 px-3">Flight</th>
                      <th className="py-2.5 px-3">Passenger</th>
                      <th className="py-2.5 px-3">Location</th>
                      <th className="py-2.5 pl-3 pr-5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6EC] text-sm">
                    {filteredBags.map((bag) => {
                      const flight = flights.find((f) => f.id === bag.flightId);
                      const isActive = activeBag?.id === bag.id;
                      return (
                        <tr
                          key={bag.id}
                          onClick={() => selectBag(bag)}
                          className={`cursor-pointer transition-colors ${
                            isActive ? 'bg-[#EBF2FE]/70' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <td className="py-3 pl-5 pr-3 font-mono text-xs font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                            {bag.tagNumber}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-[#334155] whitespace-nowrap">
                            {flight?.flightNumber ?? bag.flightId}
                          </td>
                          <td className="py-3 px-3 text-xs text-[#0F172A] whitespace-nowrap">
                            <div>{bag.passengerName}</div>
                            <div className="text-[#64748B]">
                              Seat {bag.seatNumber} · {bag.weightKg.toFixed(1)} kg · {bag.type}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-[#475569] whitespace-nowrap">
                            {bag.carouselOrBay}
                          </td>
                          <td className={`py-3 pl-3 pr-5 text-xs whitespace-nowrap ${getBaggageStatusTone(bag.status)}`}>
                            {bag.status}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Bag Routing History & Status Mutation */}
          {activeBag && (
            <section className="lg:col-span-5 bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E2E6EC]">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold font-mono text-[#0F172A]">
                    {activeBag.tagNumber}
                  </h3>
                  <span className={`text-xs ${getBaggageStatusTone(activeBag.status)}`}>
                    {activeBag.status}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {activeBag.passengerName} · Seat {activeBag.seatNumber} · {activeBag.weightKg.toFixed(1)} kg · {activeBag.type}
                </p>
                {activeBag.exceptionReason && (
                  <p className="mt-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded px-3 py-2">
                    {activeBag.exceptionReason}
                  </p>
                )}
              </div>

              {/* Routing timeline */}
              <div className="px-6 py-4 border-b border-[#E2E6EC] space-y-3">
                <h4 className="text-xs font-medium text-[#64748B]">Routing history</h4>
                <ol className="space-y-3">
                  {activeBag.routingHistory.map((ev, i) => (
                    <li key={i} className="grid grid-cols-[54px_1fr] gap-3 text-xs">
                      <span className="font-mono text-[#64748B] tabular-nums">{ev.timestamp}</span>
                      <div>
                        <div className="font-medium text-[#0F172A]">{ev.event}</div>
                        <div className="text-[#64748B] mt-0.5">
                          {ev.location} · {ev.actor}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Status update form */}
              {canEditBaggage ? (
                <form onSubmit={handleBagUpdate} className="px-6 py-4 space-y-3 bg-[#F8FAFC]">
                  <h4 className="text-xs font-medium text-[#0F172A]">Update routing status</h4>
                  {formError && (
                    <div className="flex items-start gap-2 text-xs text-[#991B1B]">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-xs text-[#475569]">
                      <span>New status</span>
                      <select
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as BaggageStatus)}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                      >
                        {BAG_STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 text-xs text-[#475569]">
                      <span>Checkpoint / bay</span>
                      <input
                        value={nextLocation}
                        onChange={(e) => setNextLocation(e.target.value)}
                        placeholder={activeBag.carouselOrBay}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                      />
                    </label>
                  </div>
                  {(nextStatus === 'Exception' || nextStatus === 'Mishandled') && (
                    <label className="block space-y-1 text-xs text-[#475569]">
                      <span>Exception reason</span>
                      <input
                        value={nextReason}
                        onChange={(e) => setNextReason(e.target.value)}
                        placeholder="Describe reason for exception or misroute"
                        className="w-full px-2.5 py-2 text-xs bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                      />
                    </label>
                  )}
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md disabled:opacity-60 transition-colors"
                  >
                    {saving ? 'Updating...' : 'Record scan event'}
                  </button>
                </form>
              ) : (
                <div className="px-6 py-3.5 bg-[#F8FAFC] text-xs text-[#64748B]">
                  Read-only role — baggage status updates are restricted.
                </div>
              )}
            </section>
          )}
          </div>
        </div>
      ) : (
        <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">Passenger manifest</h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Live boarding progress, special assistance counts, and connecting passengers
              </p>
            </div>
            <select
              value={activeManifest?.flightId ?? ''}
              onChange={(e) => setManifestFlightId(e.target.value)}
              aria-label="Select flight manifest"
              className="px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A] font-mono"
            >
              {flights.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.flightNumber} — {f.origin}→{f.destination} ({f.estimatedTime})
                </option>
              ))}
            </select>
          </div>

          {activeManifest && activeManifestFlight ? (
            <div className="divide-y divide-[#E2E6EC]">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y sm:divide-y-0 divide-[#E2E6EC]">
                <div className="p-5">
                  <div className="text-xs text-[#64748B]">Booked</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
                    {activeManifest.totalBooked}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-[#64748B]">Checked in</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
                    {activeManifest.checkedIn}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-[#64748B]">Boarded</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-[#0B57D0] mt-1">
                    {activeManifest.boarded}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-[#64748B]">Standby</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
                    {activeManifest.standby}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-[#64748B]">Connecting</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
                    {activeManifest.connectingCount}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-[#64748B]">Wheelchair / VIP</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
                    {activeManifest.wheelchairAssist} / {activeManifest.vipCount}
                  </div>
                </div>
              </div>

              {canEditManifest && (
                <div className="px-6 py-4 bg-[#F8FAFC]">
                  {!editingManifest ? (
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs text-[#475569]">
                        Status: <strong>{activeManifest.manifestClosed ? 'Closed' : 'Open'}</strong> · Adjust boarding, standby, or assistance headcounts
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingManifest(true)}
                        className="px-3 py-1.5 text-xs font-medium text-[#0B57D0] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9]"
                      >
                        Edit manifest counts
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleManifestSave} className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-[#0F172A]">Edit passenger counts</h4>
                        <span className="text-xs text-[#64748B] font-mono">
                          Booked cap: {activeManifest.totalBooked}
                        </span>
                      </div>
                      {manifestError && (
                        <div className="flex items-start gap-2 text-xs text-[#991B1B]">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{manifestError}</span>
                        </div>
                      )}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                        <label className="space-y-1 text-xs text-[#475569]">
                          <span>Checked in</span>
                          <input
                            type="number"
                            min={0}
                            max={600}
                            value={mCheckedIn}
                            onChange={(e) => setMCheckedIn(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                          />
                        </label>
                        <label className="space-y-1 text-xs text-[#475569]">
                          <span>Boarded</span>
                          <input
                            type="number"
                            min={0}
                            max={600}
                            value={mBoarded}
                            onChange={(e) => setMBoarded(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                          />
                        </label>
                        <label className="space-y-1 text-xs text-[#475569]">
                          <span>Standby</span>
                          <input
                            type="number"
                            min={0}
                            max={200}
                            value={mStandby}
                            onChange={(e) => setMStandby(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                          />
                        </label>
                        <label className="space-y-1 text-xs text-[#475569]">
                          <span>Connecting</span>
                          <input
                            type="number"
                            min={0}
                            max={400}
                            value={mConnecting}
                            onChange={(e) => setMConnecting(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                          />
                        </label>
                        <label className="space-y-1 text-xs text-[#475569]">
                          <span>Wheelchair</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={mWheelchair}
                            onChange={(e) => setMWheelchair(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                          />
                        </label>
                        <label className="space-y-1 text-xs text-[#475569]">
                          <span>VIP</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={mVip}
                            onChange={(e) => setMVip(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <label className="flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={mClosed}
                            onChange={(e) => setMClosed(e.target.checked)}
                            className="w-4 h-4 rounded border-[#CBD2DC] text-[#0B57D0]"
                          />
                          <span>Close manifest (final pax count locked)</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingManifest(false)}
                            className="px-3 py-1.5 text-xs font-medium text-[#475569] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9]"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingManifest}
                            className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md disabled:opacity-60"
                          >
                            {savingManifest ? 'Saving...' : 'Save manifest'}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              )}

              <div className="px-6 py-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-medium text-[#64748B]">
                    Notable passengers · {activeManifest.manifestClosed ? 'Manifest closed' : 'Manifest open'}
                  </h4>
                  <span className="text-xs font-mono text-[#64748B]">
                    {activeManifestFlight.flightNumber} · {activeManifestFlight.status}
                  </span>
                </div>
                {activeManifest.notablePassengers.length === 0 ? (
                  <p className="text-sm text-[#64748B] py-4">
                    No priority or connecting passenger notes attached to this flight.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E6EC] text-xs font-medium text-[#64748B]">
                          <th className="py-2 pr-4">Passenger</th>
                          <th className="py-2 px-4">Seat</th>
                          <th className="py-2 px-4">Tier</th>
                          <th className="py-2 px-4">Connection</th>
                          <th className="py-2 pl-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E6EC]">
                        {activeManifest.notablePassengers.map((p, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 pr-4 font-medium text-[#0F172A]">{p.name}</td>
                            <td className="py-2.5 px-4 font-mono text-xs text-[#334155]">{p.seat}</td>
                            <td className="py-2.5 px-4 text-xs text-[#475569]">{p.tier}</td>
                            <td className="py-2.5 px-4 font-mono text-xs text-[#475569]">
                              {p.connectionFlight ?? '—'}
                            </td>
                            <td className="py-2.5 pl-4 text-xs text-[#0F172A]">{p.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-10 text-center text-sm text-[#64748B]">
              Select a flight to inspect its passenger manifest.
            </div>
          )}
        </section>
      )}
    </div>
  );
}
