import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, FileEdit, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  EmailDiscoveryBadge,
  EmailReadinessBadge,
  EmailVerificationBadge,
  LoadingSkeleton,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { OutreachLetter, RankedFounderMatch } from '../../types/api';

interface LetterListItem {
  letter: OutreachLetter;
  match: RankedFounderMatch | undefined;
}

function formatUpdatedLabel(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function LettersIndexPage() {
  const { activeCandidate, activeCandidateId, matches, syntheticDemoOnly, loadingProfile } =
    useWorkspace();
  const navigate = useNavigate();

  const [items, setItems] = useState<LetterListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedThesisIds, setSelectedThesisIds] = useState<number[]>([]);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    if (matches.length > 0 && selectedThesisIds.length === 0) {
      setSelectedThesisIds([matches[0].thesis_id]);
    }
  }, [matches, selectedThesisIds.length]);

  const loadLetters = useCallback(async () => {
    if (activeCandidateId === null) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const letters = await api.listCandidateLetters(activeCandidateId);
      const sorted = [...letters].sort((a, b) => {
        const diff = new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
        return diff !== 0 ? diff : b.id - a.id;
      });
      // Keep only the latest draft per founder/startup thesis so old duplicates do not accumulate.
      const seenTheses = new Set<number>();
      const latestItems: LetterListItem[] = [];
      for (const letter of sorted) {
        if (seenTheses.has(letter.thesis_id)) continue;
        seenTheses.add(letter.thesis_id);
        const match = matches.find((m) => m.thesis_id === letter.thesis_id);
        latestItems.push({ letter, match });
      }
      setItems(latestItems);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to load drafts.');
    } finally {
      setLoading(false);
    }
  }, [activeCandidateId, matches]);

  useEffect(() => {
    void loadLetters();
  }, [loadLetters]);

  const toggleThesisSelection = (thesisId: number) => {
    setSelectedThesisIds((prev) =>
      prev.includes(thesisId) ? prev.filter((id) => id !== thesisId) : [...prev, thesisId],
    );
  };

  const handleGenerateSelected = async () => {
    if (!activeCandidate || selectedThesisIds.length === 0) return;
    setCreating(true);
    setError(null);
    try {
      if (selectedThesisIds.length === 1) {
        const letter = await api.generateLetter(selectedThesisIds[0]);
        navigate(`/letters/${letter.id}`);
        return;
      }
      const created = await api.generateBatchLetters(activeCandidate.id, selectedThesisIds);
      await loadLetters();
      if (created[0]) {
        navigate(`/letters/${created[0].id}`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Could not create email draft(s).');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteDraft = async (letterId: number) => {
    setDeletingId(letterId);
    setError(null);
    try {
      await api.deleteLetter(letterId);
      setItems((prev) => prev.filter((item) => item.letter.id !== letterId));
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Could not remove email draft.');
    } finally {
      setDeletingId(null);
    }
  };

  if (loadingProfile) {
    return <LoadingSkeleton rows={4} />;
  }

  if (!activeCandidate) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rule bg-white p-10 text-center shadow-soft">
        <h1 className="font-serif text-3xl text-ink">Prepare founder emails</h1>
        <p className="mt-2.5 text-sm text-graphite sm:text-base">
          Add your resume in My Profile first.
        </p>
        <Link
          to="/identity?start=upload"
          className="mt-6 inline-block rounded-lg bg-vermilion px-6 py-2.5 text-sm font-semibold text-paper hover:bg-obsidian"
        >
          Upload resume
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[980px] space-y-7">
      <header className="border-b border-rule pb-5">
        <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-vermilion">
          Outreach · Email Drafts
        </div>
        <h1 className="mt-1.5 font-serif text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Email drafts
        </h1>
        <p className="mt-1.5 text-sm text-graphite sm:text-base">
          Short personalised emails built from what you and each founder have in common. Review,
          edit, and send.
        </p>
      </header>

      {error && (
        <div className="rounded-xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {error}
        </div>
      )}

      {/* Latest Drafts First (newest updated on top, one latest draft per founder) */}
      <section className="space-y-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-serif text-xl font-semibold text-ink">
            Latest drafts ({items.length})
          </h2>
          <Link
            to="/log"
            className="text-xs font-semibold text-graphite hover:text-vermilion hover:underline"
          >
            View outreach history →
          </Link>
        </div>

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-rule bg-cardstock/35 p-7 text-center text-sm text-graphite">
            No saved drafts yet. Select companies below to generate personalised drafts.
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map(({ letter, match }) => {
              const toAddr =
                letter.recipient_email ??
                (match?.founder.email_publicly_listed ? match.founder.email : null);
              return (
                <div
                  key={letter.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-rule bg-white p-5 transition-colors hover:border-vermilion/60 sm:flex-row sm:items-center"
                >
                  <Link to={`/letters/${letter.id}`} className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-lg font-semibold text-ink">
                        {match ? `${match.founder.full_name} · ${match.startup.name}` : letter.subject}
                      </span>
                      <EmailReadinessBadge status={letter.email_readiness_status} />
                      {match && (
                        <>
                          <EmailDiscoveryBadge
                            discoveryStatus={match.founder.email_discovery_status}
                            email={toAddr}
                          />
                          <EmailVerificationBadge
                            email={toAddr}
                            status={match.founder.email_verification_status}
                            deliverabilityChecked={match.founder.email_deliverability_checked}
                          />
                        </>
                      )}
                    </div>
                    <p className="truncate text-sm font-medium text-ink/90">{letter.subject}</p>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-graphite">
                      <span>
                        To:{' '}
                        {toAddr ??
                          (match?.founder.email_discovery_status === 'not_found'
                            ? 'No public email found'
                            : 'Not searched')}
                      </span>
                      {letter.updated_at && <span>Updated {formatUpdatedLabel(letter.updated_at)}</span>}
                    </div>
                  </Link>

                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      to={`/letters/${letter.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-vermilion/10 px-3.5 py-2 text-xs font-semibold text-vermilion transition-colors hover:bg-vermilion hover:text-paper"
                    >
                      Review email
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    {!syntheticDemoOnly && (
                      <button
                        type="button"
                        disabled={deletingId === letter.id}
                        onClick={() => void handleDeleteDraft(letter.id)}
                        aria-label={`Remove draft ${letter.id}`}
                        title="Remove draft"
                        className="rounded-lg border border-rule p-2 text-graphite transition-colors hover:border-vermilion hover:text-vermilion disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Multi-Company Outreach Generator Below Latest Drafts */}
      <section className="rounded-2xl border border-rule bg-white p-6 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">
              Start a new email draft
            </h2>
            <p className="mt-0.5 text-xs text-graphite">
              Pick one or more founders to create a short personalised email for each person from your
              shared skills, projects, and recent company updates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {matches.length >= 3 && (
              <button
                type="button"
                onClick={() => setSelectedThesisIds(matches.slice(0, 3).map((m) => m.thesis_id))}
                className="rounded-lg border border-rule bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                Select top 3
              </button>
            )}
            <button
              type="button"
              disabled={selectedThesisIds.length === 0 || creating}
              onClick={() => void handleGenerateSelected()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-vermilion px-4 py-2 text-xs font-semibold text-paper transition-colors hover:bg-obsidian disabled:opacity-50 sm:text-sm"
            >
              <FileEdit className="h-4 w-4" />
              {creating
                ? 'Generating…'
                : selectedThesisIds.length > 1
                  ? `Generate ${selectedThesisIds.length} drafts`
                  : 'Review email'}
            </button>
          </div>
        </div>

        <div className="mt-4 max-h-80 divide-y divide-rule overflow-y-auto rounded-xl border border-rule">
          {matches.slice(0, 15).map((m) => {
            const checked = selectedThesisIds.includes(m.thesis_id);
            return (
              <label
                key={m.thesis_id}
                className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-sm transition-colors ${
                  checked ? 'bg-vermilion/[0.04]' : 'hover:bg-paper/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleThesisSelection(m.thesis_id)}
                    className="h-4 w-4 accent-vermilion"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-ink">
                      {m.founder.full_name} ·{' '}
                      <span className="font-medium text-graphite">{m.startup.name}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-graphite">
                      {m.founder.role} · {m.startup.city}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <EmailDiscoveryBadge
                    discoveryStatus={m.founder.email_discovery_status}
                    email={m.founder.email_publicly_listed ? m.founder.email : null}
                  />
                  <EmailVerificationBadge
                    email={m.founder.email_publicly_listed ? m.founder.email : null}
                    status={m.founder.email_verification_status}
                    deliverabilityChecked={m.founder.email_deliverability_checked}
                  />
                  <span className="font-mono text-xs font-semibold text-ink">
                    {m.overall_rank_score.toFixed(1)}
                  </span>
                </div>
              </label>
            );
          })}
        </div>
      </section>
    </div>
  );
}
