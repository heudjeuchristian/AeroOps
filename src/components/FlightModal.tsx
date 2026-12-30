import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Trash2, X } from 'lucide-react';
import type {
  AircraftSize,
  CreateFlightInput,
  Flight,
  FlightDirection,
  FlightStatus,
  Gate,
  Terminal,
  UpdateFlightInput,
} from '../../shared/types.ts';
import { checkGateCompatibility } from '../../shared/ops.ts';

interface FlightModalProps {
  open: boolean;
  flight: Flight | null;
  liveFlight?: Flight | null;
  currentSimDate: string;
  gates: Gate[];
  onClose: () => void;
  onCreate: (input: CreateFlightInput) => Promise<void>;
  onUpdate: (id: string, input: UpdateFlightInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const STATUS_OPTIONS: FlightStatus[] = [
  'Scheduled',
  'Boarding',
  'Delayed',
  'Hold',
  'Departed',
  'Arrived',
  'Cancelled',
];

export function FlightModal({
  open,
  flight,
  liveFlight,
  currentSimDate,
  gates,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: FlightModalProps) {
  const [flightNumber, setFlightNumber] = useState('');
  const [airline, setAirline] = useState('');
  const [airlineCode, setAirlineCode] = useState('');
  const [direction, setDirection] = useState<FlightDirection>('DEP');
  const [origin, setOrigin] = useState('SFO');
  const [destination, setDestination] = useState('JFK');
  const [flightDate, setFlightDate] = useState(currentSimDate);
  const [scheduledTime, setScheduledTime] = useState('15:00');
  const [estimatedTime, setEstimatedTime] = useState('15:00');
  const [blockMinutes, setBlockMinutes] = useState(70);
  const [aircraftType, setAircraftType] = useState('A321neo');
  const [aircraftSize, setAircraftSize] = useState<AircraftSize>('narrow');
  const [terminal, setTerminal] = useState<Terminal>('A');
  const [gateId, setGateId] = useState<string>('');
  const [status, setStatus] = useState<FlightStatus>('Scheduled');
  const [passengers, setPassengers] = useState(160);
  const [baggageCount, setBaggageCount] = useState(185);
  const [isInternational, setIsInternational] = useState(false);
  const [notes, setNotes] = useState('');
  const [initialUpdatedAt, setInitialUpdatedAt] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyFlightToForm = (source: Flight) => {
    setFlightNumber(source.flightNumber);
    setAirline(source.airline);
    setAirlineCode(source.airlineCode);
    setDirection(source.direction);
    setOrigin(source.origin);
    setDestination(source.destination);
    setFlightDate(source.flightDate);
    setScheduledTime(source.scheduledTime);
    setEstimatedTime(source.estimatedTime);
    setBlockMinutes(source.blockMinutes);
    setAircraftType(source.aircraftType);
    setAircraftSize(source.aircraftSize);
    setTerminal(source.terminal);
    setGateId(source.gateId ?? '');
    setStatus(source.status);
    setPassengers(source.passengers);
    setBaggageCount(source.baggageCount);
    setIsInternational(source.isInternational);
    setNotes(source.notes);
    setInitialUpdatedAt(source.updatedAt);
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (flight) {
      applyFlightToForm(flight);
    } else {
      setFlightNumber('');
      setAirline('United Airlines');
      setAirlineCode('UA');
      setDirection('DEP');
      setOrigin('SFO');
      setDestination('DEN');
      setFlightDate(currentSimDate);
      setScheduledTime('16:30');
      setEstimatedTime('16:30');
      setBlockMinutes(65);
      setAircraftType('B737 MAX 9');
      setAircraftSize('narrow');
      setTerminal('A');
      setGateId('');
      setStatus('Scheduled');
      setPassengers(165);
      setBaggageCount(190);
      setIsInternational(false);
      setNotes('');
      setInitialUpdatedAt(null);
    }
  }, [open, flight, currentSimDate]);

  const hasCollision = Boolean(
    open && flight && liveFlight && initialUpdatedAt && liveFlight.updatedAt !== initialUpdatedAt
  );

  const compatibility = useMemo(() => {
    if (!gateId) return null;
    const gate = gates.find((g) => g.id === gateId);
    if (!gate) return null;
    return checkGateCompatibility({ aircraftSize, terminal, isInternational }, gate);
  }, [gateId, gates, aircraftSize, terminal, isInternational]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        flightNumber: flightNumber.trim().toUpperCase(),
        airline: airline.trim(),
        airlineCode: airlineCode.trim().toUpperCase(),
        direction,
        origin: origin.trim().toUpperCase(),
        destination: destination.trim().toUpperCase(),
        flightDate,
        scheduledTime,
        estimatedTime,
        blockMinutes: Number(blockMinutes),
        aircraftType: aircraftType.trim(),
        aircraftSize,
        terminal,
        gateId: gateId ? gateId : null,
        status,
        passengers: Number(passengers),
        baggageCount: Number(baggageCount),
        isInternational,
        notes: notes.trim(),
      };
      if (flight) {
        await onUpdate(flight.id, payload);
      } else {
        await onCreate(payload);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save flight.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!flight) return;
    setError(null);
    setSubmitting(true);
    try {
      await onDelete(flight.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete flight.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flight-modal-title"
    >
      <div className="bg-white border border-[#E2E6EC] rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E6EC]">
          <h2 id="flight-modal-title" className="text-lg font-semibold text-[#0F172A]">
            {flight ? `Edit Flight ${flight.flightNumber}` : 'Create Flight'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 -mr-2 text-[#64748B] hover:text-[#0F172A] rounded-md transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {hasCollision && liveFlight && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-md"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                <span>
                  Another desk updated <strong>{liveFlight.flightNumber}</strong> while this form was open. Saving now will overwrite their changes.
                </span>
              </div>
              <button
                type="button"
                onClick={() => applyFlightToForm(liveFlight)}
                className="px-2.5 py-1 text-xs font-medium text-[#92400E] bg-white border border-[#FCD34D] rounded hover:bg-[#FEF3C7] whitespace-nowrap shrink-0"
              >
                Reload latest values
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Flight number</span>
              <input
                required
                value={flightNumber}
                onChange={(e) => setFlightNumber(e.target.value)}
                placeholder="UA418"
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155] sm:col-span-2">
              <span>Airline name</span>
              <div className="grid grid-cols-4 gap-2">
                <input
                  required
                  value={airlineCode}
                  onChange={(e) => setAirlineCode(e.target.value)}
                  placeholder="UA"
                  maxLength={3}
                  className="col-span-1 px-3 py-2 text-sm font-mono uppercase bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                />
                <input
                  required
                  value={airline}
                  onChange={(e) => setAirline(e.target.value)}
                  placeholder="United Airlines"
                  className="col-span-3 px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
                />
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Direction</span>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as FlightDirection)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="DEP">Departure</option>
                <option value="ARR">Arrival</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Origin (IATA)</span>
              <input
                required
                maxLength={3}
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Destination (IATA)</span>
              <input
                required
                maxLength={3}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as FlightStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Flight date (UTC)</span>
              <input
                type="date"
                required
                value={flightDate}
                onChange={(e) => setFlightDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Scheduled (UTC)</span>
              <input
                type="time"
                required
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Estimated (UTC)</span>
              <input
                type="time"
                required
                value={estimatedTime}
                onChange={(e) => setEstimatedTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Gate occupancy (min)</span>
              <input
                type="number"
                min={30}
                max={240}
                required
                value={blockMinutes}
                onChange={(e) => setBlockMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Aircraft type</span>
              <input
                required
                value={aircraftType}
                onChange={(e) => setAircraftType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Body size</span>
              <select
                value={aircraftSize}
                onChange={(e) => setAircraftSize(e.target.value as AircraftSize)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="regional">Regional</option>
                <option value="narrow">Narrow-body</option>
                <option value="wide">Wide-body</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Terminal</span>
              <select
                value={terminal}
                onChange={(e) => setTerminal(e.target.value as Terminal)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="A">Terminal A</option>
                <option value="B">Terminal B</option>
                <option value="C">Terminal C</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Assigned gate</span>
              <select
                value={gateId}
                onChange={(e) => setGateId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="">Unassigned</option>
                {gates.map((g) => (
                  <option key={g.id} value={g.id}>
                    Gate {g.code} ({g.terminal}) {g.status === 'Maintenance' ? '— Maint' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {compatibility && (compatibility.errors.length > 0 || compatibility.warnings.length > 0) && (
            <div
              className={`p-3 text-xs rounded-md border space-y-1 ${
                compatibility.errors.length > 0
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                  : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
              }`}
            >
              {compatibility.errors.map((e, i) => (
                <p key={`e-${i}`}>{e}</p>
              ))}
              {compatibility.warnings.map((w, i) => (
                <p key={`w-${i}`}>{w}</p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Passengers</span>
              <input
                type="number"
                min={0}
                max={600}
                value={passengers}
                onChange={(e) => setPassengers(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[#334155]">
              <span>Checked bags</span>
              <input
                type="number"
                min={0}
                max={900}
                value={baggageCount}
                onChange={(e) => setBaggageCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="flex items-center gap-2.5 h-10 text-sm text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={isInternational}
                onChange={(e) => setIsInternational(e.target.checked)}
                className="w-4 h-4 rounded border-[#CBD2DC] text-[#0B57D0]"
              />
              <span>International sector</span>
            </label>
          </div>

          <label className="block space-y-1.5 text-xs font-medium text-[#334155]">
            <span>Operational notes</span>
            <textarea
              rows={2}
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional ramp, catering, or crew constraints"
              className="w-full px-3 py-2 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E2E6EC]">
            <div>
              {flight && !confirmDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  Remove flight
                </button>
              )}
              {flight && confirmDelete && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#991B1B] font-medium">Confirm removal?</span>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleDelete}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md"
                  >
                    Yes, delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-[#334155] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B57D0] rounded-md hover:bg-[#0846AD] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Saving...' : flight ? 'Save changes' : 'Create flight'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
