import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, FileEdit, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import {
  EmailReadinessBadge,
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
  const [selectedThesisId, setSelectedThesisId] = useState<number | ''>('');
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    if (matches.length > 0 && selectedThesisId === '') {
      setSelectedThesisId(matches[0].thesis_id);
    }
  }, [matches, selectedThesisId]);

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

  const handleCreateDraft = async () => {
    if (!selectedThesisId) return;
    setCreating(true);
    setError(null);
    try {
      const letter = await api.generateLetter(Number(selectedThesisId));
      navigate(`/letters/${letter.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Could not create email draft.');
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
          Generate, review, and edit personalised founder emails.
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
            No saved drafts yet. Start one below.
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map(({ letter, match }) => (
              <div
                key={letter.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-rule bg-white p-5 transition-colors hover:border-vermilion/60 sm:flex-row sm:items-center"
              >
                <Link to={`/letters/${letter.id}`} className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-serif text-lg font-semibold text-ink">
                      {match ? `${match.founder.full_name} · ${match.startup.name}` : letter.subject}
                    </span>
                    <EmailReadinessBadge status={letter.email_readiness_status} />
                  </div>
                  <p className="truncate text-sm text-graphite">{letter.subject}</p>
                  {letter.updated_at && (
                    <div className="font-mono text-[11px] text-graphite/80">
                      Updated {formatUpdatedLabel(letter.updated_at)}
                    </div>
                  )}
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
            ))}
          </div>
        )}
      </section>

      {/* Start a New Draft Below Latest Drafts */}
      <section className="rounded-2xl border border-rule bg-white p-6 shadow-soft">
        <h2 className="font-serif text-xl font-semibold text-ink">Start a new email draft</h2>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <select
            value={selectedThesisId}
            onChange={(e) => setSelectedThesisId(Number(e.target.value))}
            className="flex-1 rounded-xl border border-rule bg-paper px-4 py-2.5 text-sm"
          >
            {matches.map((m) => (
              <option key={m.thesis_id} value={m.thesis_id}>
                {m.founder.full_name} ({m.startup.name}) — Match {m.overall_rank_score.toFixed(1)}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!selectedThesisId || creating}
            onClick={() => void handleCreateDraft()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-vermilion px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-obsidian disabled:opacity-50"
          >
            <FileEdit className="h-4 w-4" />
            {creating ? 'Creating…' : 'Review email'}
          </button>
        </div>
      </section>
    </div>
  );
}
