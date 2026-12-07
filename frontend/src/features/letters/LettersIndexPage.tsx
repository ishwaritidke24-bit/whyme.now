import { useEffect, useState } from 'react';
import { ArrowRight, FileEdit } from 'lucide-react';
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

export function LettersIndexPage() {
  const { activeCandidate, activeCandidateId, matches, loadingProfile } = useWorkspace();
  const navigate = useNavigate();

  const [items, setItems] = useState<LetterListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedThesisId, setSelectedThesisId] = useState<number | ''>('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (matches.length > 0 && selectedThesisId === '') {
      setSelectedThesisId(matches[0].thesis_id);
    }
  }, [matches, selectedThesisId]);

  useEffect(() => {
    if (activeCandidateId === null) {
      setItems([]);
      return;
    }
    let cancelled = false;
    const loadLetters = async () => {
      setLoading(true);
      setError(null);
      try {
        const events = await api.listRelationshipLog(activeCandidateId);
        const letterIds = Array.from(
          new Set(events.map((e) => e.letter_id).filter((id): id is number => id !== null)),
        );
        const fetched = await Promise.all(
          letterIds.map(async (lid) => {
            try {
              const letter = await api.getLetter(lid);
              const match = matches.find((m) => m.thesis_id === letter.thesis_id);
              return { letter, match };
            } catch {
              return null;
            }
          }),
        );
        if (!cancelled) {
          setItems(fetched.filter((x): x is LetterListItem => x !== null));
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.detail : 'Failed to load drafts.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadLetters();
    return () => {
      cancelled = true;
    };
  }, [activeCandidateId, matches]);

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

  if (loadingProfile) {
    return <LoadingSkeleton rows={4} />;
  }

  if (!activeCandidate) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rule bg-white p-10 text-center shadow-soft">
        <h1 className="font-serif text-3xl text-ink">Prepare founder emails</h1>
        <p className="mt-2.5 text-sm text-graphite sm:text-base">
          Add your resume in My Profile first so we can draft personalised emails around your work.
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
        <h1 className="mt-1.5 font-serif text-4xl font-normal tracking-tight text-ink sm:text-[44px]">
          Write with <span className="italic">real proof</span>
        </h1>
        <p className="mt-1.5 text-sm text-graphite sm:text-base">
          Pick a founder to draft a short, personal message supported by your projects and their news.
        </p>
      </header>

      {error && (
        <div className="rounded-xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {error}
        </div>
      )}

      <section className="rounded-2xl border border-rule bg-white p-6 shadow-soft">
        <h2 className="font-serif text-2xl text-ink">Start a new email draft</h2>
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

      <section className="space-y-3.5">
        <h2 className="font-serif text-2xl text-ink">Saved drafts ({items.length})</h2>

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-rule bg-cardstock/35 p-8 text-center text-sm text-graphite">
            No saved drafts yet. Pick any founder above to write your first email.
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map(({ letter, match }) => (
              <Link
                key={letter.id}
                to={`/letters/${letter.id}`}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-rule bg-white p-5 transition-colors hover:border-vermilion sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-serif text-xl text-ink">
                      {match ? `${match.founder.full_name} · ${match.startup.name}` : letter.subject}
                    </span>
                    <EmailReadinessBadge status={letter.email_readiness_status} />
                  </div>
                  <p className="text-sm text-graphite">{letter.subject}</p>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-vermilion sm:text-sm">
                  Review email
                  <ArrowRight className="h-4 w-4" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
