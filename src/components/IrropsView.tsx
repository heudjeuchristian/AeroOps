import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Download } from 'lucide-react';
import { computeConnectionRisks } from '../../shared/ops.ts';
import type { AirportState, ConnectionResolution } from '../../shared/types.ts';
import { exportIrropsToCsv, getGateCode } from '../lib/format.ts';

interface IrropsViewProps {
  state: AirportState;
  canEdit: boolean;
  onUpdateConnectionAction: (
    connectionId: string,
    action: ConnectionResolution,
    holdMinutes?: number
  ) => Promise<void>;
  onOpenCopilot: (seed: string) => void;
}

export function IrropsView({
  state,
  canEdit,
  onUpdateConnectionAction,
  onOpenCopilot,
}: IrropsViewProps) {
  const [filter, setFilter] = useState<'ALL' | 'AT_RISK'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  const risks = useMemo(() => {
    const all = computeConnectionRisks(state);
    if (filter === 'AT_RISK') {
      return all.filter(
        (r) =>
          r.link.resolvedAction === 'None' &&
          (r.riskLevel === 'Missed' || r.riskLevel === 'Critical' || r.riskLevel === 'Tight')
      );
    }
    return all;
  }, [state, filter]);

  const handleAction = async (
    id: string,
    action: ConnectionResolution,
    holdMinutes?: number
  ) => {
    setBusyId(id);
    try {
      await onUpdateConnectionAction(id, action, holdMinutes);
    } finally {
      setBusyId(null);
    }
  };

  const getRiskTone = (risk: string) => {
    if (risk === 'Missed' || risk === 'Critical') return 'text-[#B91C1C] font-semibold';
    if (risk === 'Tight') return 'text-[#B45309] font-medium';
    return 'text-[#15803D] font-medium';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A]">
            IRROPS & connection risk
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Live transfer margins linking inbound delays to outbound departures, passengers, and bags
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center bg-[#F1F3F6] p-1 rounded-md">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                filter === 'ALL'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              All banks
            </button>
            <button
              type="button"
              onClick={() => setFilter('AT_RISK')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                filter === 'AT_RISK'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Unresolved at risk
            </button>
          </div>
          <button
            type="button"
            disabled={risks.length === 0}
            onClick={() => exportIrropsToCsv(risks, state.gates)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD2DC] rounded-md hover:bg-[#F6F7F9] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenCopilot(
                'Review all critical and missed connection banks and propose minimal outbound holds or gate swaps to protect high-priority transfers without creating gate overlaps.'
              )
            }
            className="text-xs font-medium text-[#0B57D0] hover:underline whitespace-nowrap shrink-0"
          >
            Ask copilot for recovery plan
          </button>
        </div>
      </div>

      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        {risks.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#64748B]">
            No unresolved connection risks in the active schedule.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                  <th className="py-2.5 pl-6 pr-3">Transfer pair</th>
                  <th className="py-2.5 px-3 text-right">Pax / Bags</th>
                  <th className="py-2.5 px-3 text-right">Connect time</th>
                  <th className="py-2.5 px-3">Risk</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC] text-sm">
                {risks.map((item) => {
                  const isBusy = busyId === item.link.id;
                  const resolved = item.link.resolvedAction !== 'None';
                  return (
                    <tr
                      key={item.link.id}
                      className={
                        !resolved && (item.riskLevel === 'Missed' || item.riskLevel === 'Critical')
                          ? 'bg-[#FEF2F2]/40'
                          : 'hover:bg-[#F8FAFC]'
                      }
                    >
                      <td className="py-3.5 pl-6 pr-3 whitespace-nowrap">
                        <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[#0F172A]">
                          <span>{item.inboundFlight.flightNumber}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
                          <span>{item.outboundFlight.flightNumber}</span>
                        </div>
                        <div className="text-[11px] text-[#64748B] font-mono tabular-nums mt-0.5">
                          {item.inboundFlight.estimatedTime} ({getGateCode(item.inboundFlight.gateId, state.gates)}) →{' '}
                          {item.outboundFlight.estimatedTime} ({getGateCode(item.outboundFlight.gateId, state.gates)})
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs text-[#334155] tabular-nums whitespace-nowrap">
                        {item.link.passengerCount} pax / {item.link.bagCount} bags
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="font-medium text-[#0F172A]">{item.availableMinutes}m avail</div>
                        <div className="text-[11px] text-[#64748B]">
                          min {item.link.minConnectMinutes}m ({item.marginMinutes >= 0 ? '+' : ''}
                          {item.marginMinutes}m)
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs whitespace-nowrap">
                        <div className={`flex items-center gap-1.5 ${getRiskTone(item.riskLevel)}`}>
                          {item.riskLevel === 'Missed' || item.riskLevel === 'Critical' ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          ) : item.riskLevel === 'Tight' ? (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{item.riskLevel}</span>
                        </div>
                        <div className="text-[11px] text-[#64748B] mt-0.5">
                          {item.link.priorityLabel} priority
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#475569] max-w-xs">
                        {item.link.notes}
                        {resolved && (
                          <div className="text-[#15803D] font-medium mt-0.5">
                            Actioned: {item.link.resolvedAction}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                        {!canEdit ? (
                          <span className="text-xs text-[#64748B]">Read-only role</span>
                        ) : resolved ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAction(item.link.id, 'None')}
                            className="text-xs font-medium text-[#475569] hover:text-[#0F172A] underline"
                          >
                            Reopen
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(item.link.id, 'Outbound Held', 25)}
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded disabled:opacity-50"
                            >
                              Hold +25m
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(item.link.id, 'Bags Expedited')}
                              className="px-2.5 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD2DC] hover:bg-[#F6F7F9] rounded disabled:opacity-50"
                            >
                              Expedite bags
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAction(item.link.id, 'Transfer Rebooked')}
                              className="px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] rounded"
                            >
                              Rebook
                            </button>
                          </div>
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
    </div>
  );
}
