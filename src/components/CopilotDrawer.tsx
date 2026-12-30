import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import type { OpsChangeProposal } from '../../shared/types.ts';

interface CopilotDrawerProps {
  open: boolean;
  initialPrompt?: string;
  proposals: OpsChangeProposal[];
  onClose: () => void;
  onGeneratePlan: (prompt: string) => Promise<OpsChangeProposal>;
  onApplyProposal: (proposalId: string) => Promise<void>;
  onRejectProposal: (proposalId: string) => Promise<void>;
}

const STARTER_PROMPTS = [
  'Assign a compatible conflict-free gate to unassigned flight DL2210.',
  'Shift BA286 slightly later if needed to clear gate buffer and flag any turnaround impact.',
  'Suggest gate reassignments if Terminal A3 needs to close for 45 minutes starting 14:40 UTC.',
];

export function CopilotDrawer({
  open,
  initialPrompt,
  proposals,
  onClose,
  onGeneratePlan,
  onApplyProposal,
  onRejectProposal,
}: CopilotDrawerProps) {
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && initialPrompt) {
      setPrompt(initialPrompt);
      setError(null);
    }
  }, [open, initialPrompt]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (trimmed.length < 5) {
      setError('Enter at least 5 characters describing the operational objective.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      await onGeneratePlan(trimmed);
      setPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate plan.');
    } finally {
      setGenerating(false);
    }
  };

  const handleApply = async (proposalId: string) => {
    setActioningId(proposalId);
    setError(null);
    try {
      await onApplyProposal(proposalId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply proposal.');
    } finally {
      setActioningId(null);
    }
  };

  const handleReject = async (proposalId: string) => {
    setActioningId(proposalId);
    setError(null);
    try {
      await onRejectProposal(proposalId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject proposal.');
    } finally {
      setActioningId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/35"
      role="dialog"
      aria-modal="true"
      aria-label="AI Ops Copilot"
    >
      <div className="bg-white border-l border-[#E2E6EC] w-full max-w-lg h-full flex flex-col shadow-xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E2E6EC] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">AI Ops Copilot</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Draft structured gate and schedule changes for review before applying
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close copilot drawer"
            className="p-2 -mr-2 text-[#64748B] hover:text-[#0F172A] rounded-md transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block text-xs font-medium text-[#334155]">
              Operational request
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe a gate conflict, weather delay, or reassignment goal..."
                className="mt-1.5 w-full px-3 py-2.5 text-sm bg-white border border-[#CBD2DC] rounded-md text-[#0F172A] placeholder:text-[#64748B] resize-none"
              />
            </label>

            <div className="flex flex-wrap gap-2">
              {STARTER_PROMPTS.map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => setPrompt(tpl)}
                  className="text-left text-[11px] text-[#475569] hover:text-[#0B57D0] bg-[#F6F7F9] hover:bg-[#EBF2FE] border border-[#E2E6EC] rounded px-2.5 py-1.5 transition-colors"
                >
                  {tpl}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={generating}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md disabled:opacity-60 transition-colors"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Drafting structured plan...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Generate change proposal
                </>
              )}
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Proposals list */}
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E6EC] pb-2">
              <h3 className="text-xs font-semibold text-[#475569]">
                Proposals ({proposals.length})
              </h3>
            </div>

            {proposals.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#64748B]">
                No proposals generated yet. Enter an operational objective above to preview structured gate or schedule diffs.
              </div>
            ) : (
              proposals.map((proposal) => {
                const isPending = proposal.status === 'Pending';
                const isBusy = actioningId === proposal.id;

                return (
                  <article
                    key={proposal.id}
                    className="border border-[#E2E6EC] rounded-lg overflow-hidden bg-white"
                  >
                    <div className="px-4 py-3.5 border-b border-[#E2E6EC] space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <h4 className="text-sm font-semibold text-[#0F172A]">
                          {proposal.title}
                        </h4>
                        <span
                          className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                            proposal.status === 'Applied'
                              ? 'text-[#15803D]'
                              : proposal.status === 'Rejected'
                              ? 'text-[#64748B]'
                              : 'text-[#0B57D0]'
                          }`}
                        >
                          {proposal.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#334155] leading-relaxed">
                        {proposal.summary}
                      </p>
                      <div className="text-[11px] text-[#64748B]">
                        Severity: {proposal.severity} · {proposal.changes.length} diff
                        {proposal.changes.length === 1 ? '' : 's'}
                      </div>
                    </div>

                    {/* Structured diff rows */}
                    {proposal.changes.length > 0 ? (
                      <div className="divide-y divide-[#E2E6EC]">
                        {proposal.changes.map((chg) => (
                          <div key={chg.id} className="px-4 py-3 space-y-1 bg-[#F8FAFC]/70">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-[#0F172A]">
                                {chg.flightNumber}
                              </span>
                              <span className="text-[#64748B]">·</span>
                              <span className="text-[#475569] capitalize">{chg.changeType}</span>
                              <span className="ml-auto inline-flex items-center gap-1.5 font-mono tabular-nums">
                                <span className="text-[#64748B] line-through">{chg.oldValue}</span>
                                <ArrowRight className="w-3 h-3 text-[#64748B]" />
                                <span className="font-semibold text-[#0B57D0]">{chg.newValue}</span>
                              </span>
                            </div>
                            <p className="text-[11px] text-[#475569]">{chg.reason}</p>
                            <p className="text-[11px] text-[#64748B]">Impact: {chg.estimatedImpact}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="px-4 py-3 text-xs text-[#64748B] bg-[#F8FAFC]">
                        No executable state changes required.
                      </div>
                    )}

                    {/* Rationale & warnings */}
                    <div className="px-4 py-3 border-t border-[#E2E6EC] space-y-2.5">
                      <p className="text-[11px] text-[#475569] leading-relaxed">
                        <span className="font-medium text-[#0F172A]">Rationale:</span>{' '}
                        {proposal.rationale}
                      </p>

                      {proposal.warnings.length > 0 && (
                        <div className="space-y-1 bg-[#FFFBEB] border border-[#FDE68A] rounded p-2.5">
                          {proposal.warnings.map((w, idx) => (
                            <div key={idx} className="flex items-start gap-1.5 text-[11px] text-[#92400E]">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>{w}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {isPending && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isBusy || proposal.changes.length === 0}
                            onClick={() => handleApply(proposal.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0846AD] rounded-md disabled:opacity-50 transition-colors"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            Apply proposal
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReject(proposal.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#334155] bg-white border border-[#CBD2DC] hover:bg-[#F6F7F9] rounded-md disabled:opacity-50 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
