import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Grid,
  Luggage,
  Plane,
  Search,
  X,
} from 'lucide-react';
import type { AirportState, Flight } from '../../shared/types.ts';
import type { NavSection } from './OverviewView.tsx';

interface CommandPaletteProps {
  open: boolean;
  state: AirportState;
  canEditFlights: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
  onEditFlight: (flight: Flight) => void;
}

interface SearchResultItem {
  id: string;
  kind: 'Flight' | 'Gate' | 'Baggage' | 'Incident';
  title: string;
  subtitle: string;
  meta: string;
  action: () => void;
}

export function CommandPalette({
  open,
  state,
  canEditFlights,
  onClose,
  onNavigate,
  onEditFlight,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const gateCodeMap = new Map(state.gates.map((g) => [g.id, g.code]));
    const items: SearchResultItem[] = [];

    for (const f of state.flights) {
      const hay = `${f.flightNumber} ${f.airline} ${f.origin} ${f.destination} ${f.status} ${f.terminal}`.toLowerCase();
      if (!q || hay.includes(q)) {
        const gateLabel = f.gateId ? gateCodeMap.get(f.gateId) ?? f.gateId : 'Unassigned';
        items.push({
          id: `fl-${f.id}`,
          kind: 'Flight',
          title: `${f.flightNumber} · ${f.origin} → ${f.destination}`,
          subtitle: `${f.airline} · ${f.status} · Gate ${gateLabel}`,
          meta: `${f.flightDate} ${f.estimatedTime}`,
          action: () => {
            onNavigate('flights');
            if (canEditFlights) onEditFlight(f);
            onClose();
          },
        });
      }
    }

    for (const g of state.gates) {
      const hay = `${g.code} terminal ${g.terminal} ${g.status} ${g.supportedSizes.join(' ')}`.toLowerCase();
      if (!q || hay.includes(q)) {
        items.push({
          id: `gt-${g.id}`,
          kind: 'Gate',
          title: `Gate ${g.code}`,
          subtitle: `Terminal ${g.terminal} · ${g.supportedSizes.join('/')} · ${g.status}`,
          meta: g.internationalCapable ? 'INTL' : 'DOM',
          action: () => {
            onNavigate('gates');
            onClose();
          },
        });
      }
    }

    for (const b of state.baggageItems) {
      const hay = `${b.tagNumber} ${b.passengerName} ${b.status} ${b.carouselOrBay}`.toLowerCase();
      if (!q || hay.includes(q)) {
        items.push({
          id: `bg-${b.id}`,
          kind: 'Baggage',
          title: `Tag ${b.tagNumber}`,
          subtitle: `${b.passengerName} · ${b.status} · ${b.carouselOrBay}`,
          meta: `${b.weightKg} kg`,
          action: () => {
            onNavigate('baggage');
            onClose();
          },
        });
      }
    }

    for (const inc of state.incidents ?? []) {
      const hay = `${inc.title} ${inc.category} ${inc.location} ${inc.status}`.toLowerCase();
      if (!q || hay.includes(q)) {
        items.push({
          id: `inc-${inc.id}`,
          kind: 'Incident',
          title: inc.title,
          subtitle: `${inc.category} · ${inc.location} · ${inc.status}`,
          meta: inc.severity,
          action: () => {
            onNavigate('incidents');
            onClose();
          },
        });
      }
    }

    return items.slice(0, 14);
  }, [canEditFlights, onClose, onEditFlight, onNavigate, query, state]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length === 0 ? 0 : (prev + 1) % results.length));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? 0 : (prev - 1 + results.length) % results.length
      );
      return;
    }
    if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      results[activeIndex].action();
    }
  };

  const renderIcon = (kind: SearchResultItem['kind']) => {
    switch (kind) {
      case 'Flight':
        return <Plane className="w-4 h-4 text-[#0B57D0] shrink-0" />;
      case 'Gate':
        return <Grid className="w-4 h-4 text-[#475569] shrink-0" />;
      case 'Baggage':
        return <Luggage className="w-4 h-4 text-[#15803D] shrink-0" />;
      case 'Incident':
        return <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-[#0F172A]/40"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick search"
        className="w-full max-w-xl bg-white border border-[#CBD2DC] rounded-lg shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#E2E6EC]">
          <Search className="w-4 h-4 text-[#64748B] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to flight, gate, bag tag, passenger, or incident..."
            className="flex-1 text-sm text-[#0F172A] placeholder:text-[#94A3B8] bg-transparent outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick search"
            className="p-1 text-[#64748B] hover:text-[#0F172A] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-[#F1F5F9]">
          {results.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-[#64748B]">
              No matching flights, gates, baggage tags, or incidents.
            </div>
          ) : (
            results.map((item, index) => {
              const active = index === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={item.action}
                  className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                    active ? 'bg-[#EBF2FE]' : 'bg-white hover:bg-[#F6F7F9]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {renderIcon(item.kind)}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#0F172A] truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-[#64748B] truncate">{item.subtitle}</div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[11px] font-mono text-[#334155] tabular-nums">
                      {item.meta}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      {item.kind}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-[#F6F7F9] border-t border-[#E2E6EC] flex items-center justify-between text-[11px] text-[#64748B]">
          <span>Use ↑ ↓ to navigate, Enter to jump</span>
          <span className="font-mono">ESC to close</span>
        </div>
      </div>
    </div>
  );
}
