import { useState, type FormEvent } from 'react';
import { Clock, Cloud, Edit2, X } from 'lucide-react';
import type {
  GdpStatus,
  RunwayWeather,
  UpdateClockInput,
  UpdateWeatherInput,
  WeatherCondition,
} from '../../shared/types.ts';

interface WeatherClockStripProps {
  weather: RunwayWeather;
  currentSimDate: string;
  currentSimTime: string;
  canEditWeather: boolean;
  canEditClock: boolean;
  onUpdateWeather: (input: UpdateWeatherInput) => Promise<void>;
  onUpdateClock: (input: UpdateClockInput) => Promise<void>;
}

export function WeatherClockStrip({
  weather,
  currentSimDate,
  currentSimTime,
  canEditWeather,
  canEditClock,
  onUpdateWeather,
  onUpdateClock,
}: WeatherClockStripProps) {
  const [editingWeather, setEditingWeather] = useState(false);
  const [arrRwy, setArrRwy] = useState(weather.arrivalRunways);
  const [depRwy, setDepRwy] = useState(weather.departureRunways);
  const [wind, setWind] = useState(weather.wind);
  const [visibilityKm, setVisibilityKm] = useState(weather.visibilityKm);
  const [ceilingFt, setCeilingFt] = useState(weather.ceilingFt);
  const [condition, setCondition] = useState<WeatherCondition>(weather.condition);
  const [gdpStatus, setGdpStatus] = useState<GdpStatus>(weather.gdpStatus);
  const [gdpDelayMinutes, setGdpDelayMinutes] = useState(weather.gdpDelayMinutes);
  const [notes, setNotes] = useState(weather.notes);
  const [saving, setSaving] = useState(false);

  const openEditor = () => {
    setArrRwy(weather.arrivalRunways);
    setDepRwy(weather.departureRunways);
    setWind(weather.wind);
    setVisibilityKm(weather.visibilityKm);
    setCeilingFt(weather.ceilingFt);
    setCondition(weather.condition);
    setGdpStatus(weather.gdpStatus);
    setGdpDelayMinutes(weather.gdpDelayMinutes);
    setNotes(weather.notes);
    setEditingWeather(true);
  };

  const handleWeatherSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateWeather({
        arrivalRunways: arrRwy,
        departureRunways: depRwy,
        wind,
        visibilityKm: Number(visibilityKm),
        ceilingFt: Number(ceilingFt),
        condition,
        gdpStatus,
        gdpDelayMinutes: Number(gdpDelayMinutes),
        notes,
      });
      setEditingWeather(false);
    } finally {
      setSaving(false);
    }
  };

  const conditionTone =
    weather.condition === 'VFR'
      ? 'text-[#15803D]'
      : weather.condition === 'MVFR'
      ? 'text-[#0B57D0]'
      : 'text-[#B91C1C]';

  const gdpTone =
    weather.gdpStatus === 'Active GDP'
      ? 'text-[#B91C1C] font-medium'
      : weather.gdpStatus === 'Advisory'
      ? 'text-[#B45309] font-medium'
      : 'text-[#475569]';

  return (
    <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
      <div className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-xs">
        {/* Runway & weather summary */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[#0F172A] font-medium">
            <Cloud className="w-4 h-4 text-[#64748B]" />
            <span className={conditionTone}>{weather.condition}</span>
          </div>
          <span className="text-[#CBD2DC]" aria-hidden="true">|</span>
          <span className="text-[#334155] font-mono tabular-nums">
            ARR {weather.arrivalRunways} · DEP {weather.departureRunways}
          </span>
          <span className="text-[#CBD2DC]" aria-hidden="true">|</span>
          <span className="text-[#475569]">{weather.wind}</span>
          <span className="text-[#CBD2DC]" aria-hidden="true">|</span>
          <span className="text-[#475569] tabular-nums">
            Vis {weather.visibilityKm} km · Ceil {weather.ceilingFt} ft
          </span>
          <span className="text-[#CBD2DC]" aria-hidden="true">|</span>
          <span className={gdpTone}>
            GDP: {weather.gdpStatus}
            {weather.gdpStatus !== 'None' && weather.gdpDelayMinutes > 0
              ? ` (+${weather.gdpDelayMinutes}m avg)`
              : ''}
          </span>
          {canEditWeather && (
            <button
              type="button"
              onClick={editingWeather ? () => setEditingWeather(false) : openEditor}
              className="inline-flex items-center gap-1 text-[#0B57D0] hover:underline font-medium whitespace-nowrap shrink-0"
            >
              {editingWeather ? <X className="w-3.5 h-3.5" /> : <Edit2 className="w-3.5 h-3.5" />}
              {editingWeather ? 'Close' : 'Edit conditions'}
            </button>
          )}
        </div>

        {/* Airport UTC clock controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Clock className="w-3.5 h-3.5 text-[#64748B]" />
          <span className="font-mono text-xs font-semibold text-[#0F172A] tabular-nums">
            {currentSimDate} · {currentSimTime} UTC
          </span>
          {canEditClock && (
            <div className="inline-flex flex-wrap items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() => void onUpdateClock({ deltaMinutes: -15 })}
                className="px-2 py-1 text-[11px] font-mono text-[#334155] bg-[#F1F3F6] hover:bg-[#E2E6EC] rounded transition-colors"
                title="Rewind airport clock 15 minutes"
              >
                -15m
              </button>
              <button
                type="button"
                onClick={() => void onUpdateClock({ deltaMinutes: 15 })}
                className="px-2 py-1 text-[11px] font-mono text-[#334155] bg-[#F1F3F6] hover:bg-[#E2E6EC] rounded transition-colors"
                title="Advance airport clock 15 minutes"
              >
                +15m
              </button>
              <button
                type="button"
                onClick={() => void onUpdateClock({ deltaMinutes: 30 })}
                className="px-2 py-1 text-[11px] font-mono text-[#334155] bg-[#F1F3F6] hover:bg-[#E2E6EC] rounded transition-colors"
                title="Advance airport clock 30 minutes"
              >
                +30m
              </button>
              <input
                type="date"
                aria-label="Set simulated airport UTC date"
                value={currentSimDate}
                onChange={(e) => {
                  if (e.target.value) void onUpdateClock({ simDate: e.target.value });
                }}
                className="px-1.5 py-0.5 text-[11px] font-mono bg-white border border-[#CBD2DC] rounded text-[#0F172A]"
              />
              <input
                type="time"
                aria-label="Set simulated airport UTC time"
                value={currentSimTime}
                onChange={(e) => {
                  if (e.target.value) void onUpdateClock({ simTime: e.target.value });
                }}
                className="px-1.5 py-0.5 text-[11px] font-mono bg-white border border-[#CBD2DC] rounded text-[#0F172A]"
              />
            </div>
          )}
        </div>
      </div>

      {weather.notes && !editingWeather && (
        <div className="px-6 py-2 bg-[#F8FAFC] border-t border-[#E2E6EC] text-xs text-[#475569]">
          {weather.notes}
        </div>
      )}

      {editingWeather && (
        <form
          onSubmit={handleWeatherSubmit}
          className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E2E6EC] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <label className="space-y-1 text-xs text-[#475569]">
              <span>Arrival runways</span>
              <input
                value={arrRwy}
                onChange={(e) => setArrRwy(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#475569]">
              <span>Departure runways</span>
              <input
                value={depRwy}
                onChange={(e) => setDepRwy(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#475569]">
              <span>Wind</span>
              <input
                value={wind}
                onChange={(e) => setWind(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#475569]">
              <span>Condition</span>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as WeatherCondition)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="VFR">VFR</option>
                <option value="MVFR">MVFR</option>
                <option value="IFR">IFR</option>
                <option value="LIFR">LIFR</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#475569]">
              <span>GDP status</span>
              <select
                value={gdpStatus}
                onChange={(e) => setGdpStatus(e.target.value as GdpStatus)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              >
                <option value="None">None</option>
                <option value="Advisory">Advisory</option>
                <option value="Active GDP">Active GDP</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#475569]">
              <span>Avg GDP delay (m)</span>
              <input
                type="number"
                min={0}
                max={240}
                value={gdpDelayMinutes}
                onChange={(e) => setGdpDelayMinutes(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
            <label className="space-y-1 text-xs text-[#475569]">
              <span>Visibility (km)</span>
              <input
                type="number"
                min={0}
                max={50}
                step="0.5"
                value={visibilityKm}
                onChange={(e) => setVisibilityKm(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#475569]">
              <span>Ceiling (ft)</span>
              <input
                type="number"
                min={0}
                max={40000}
                step="100"
                value={ceilingFt}
                onChange={(e) => setCeilingFt(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#475569] sm:col-span-3">
              <span>Operational advisory note</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD2DC] rounded-md text-[#0F172A]"
              />
            </label>
            <button
              type="submit"
              disabled={saving}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md disabled:opacity-60 h-[32px]"
            >
              {saving ? 'Saving...' : 'Save conditions'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
