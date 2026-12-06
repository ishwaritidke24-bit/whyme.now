import { useEffect, useState } from 'react';
import { ArrowUpRight, FileEdit } from 'lucide-react';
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
          setError(err instanceof ApiError ? err.detail : 'Failed to load drafted letters.');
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
      setError(err instanceof ApiError ? err.detail : 'Failed to generate letter draft.');
    } finally {
      setCreating(false);
    }
  };

  if (loadingProfile) {
    return <LoadingSkeleton rows={4} />;
  }

  if (!activeCandidate) {
    return (
      <div className="border border-rule bg-cardstock p-8 text-center">
        <h1 className="font-serif text-2xl font-medium">Letter Room Requires a Candidate Profile</h1>
        <p className="mt-2 text-sm text-graphite">
          Load synthetic fixtures or upload a PDF CV in Identity Lab first.
        </p>
        <Link
          to="/identity"
          className="mt-4 inline-block border border-vermilion bg-vermilion px-4 py-2 font-mono text-xs uppercase text-paper"
        >
          Open Identity Lab
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-rule pb-4">
        <span className="font-mono text-[11px] uppercase tracking-widest text-vermilion">
          05 · Letter Room
        </span>
        <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight">
          Evidence-Bound Outreach Drafts
        </h1>
        <p className="mt-1 text-sm text-graphite">
          Generate a deterministic 4-sentence draft anchored to Contact Thesis evidence or resume
          editing an existing draft.
        </p>
      </div>

      {error && (
        <div className="border border-vermilion bg-vermilion/10 px-4 py-2 text-sm text-vermilion">
          {error}
        </div>
      )}

      {/* New Draft Generator Bar */}
      <section className="flex flex-col gap-3 border border-rule bg-cardstock p-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
            Select Ranked Founder Thesis to Draft
          </label>
          <select
            value={selectedThesisId}
            onChange={(e) => setSelectedThesisId(e.target.value ? Number(e.target.value) : '')}
            className="mt-1 w-full border border-rule bg-paper px-3 py-2 text-sm"
          >
            {matches.map((m) => (
              <option key={m.thesis_id} value={m.thesis_id}>
                {m.founder.full_name} ({m.startup.name}) — Rank {m.overall_rank_score.toFixed(1)} [
                {m.research_status}]
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={!selectedThesisId || creating}
          onClick={() => void handleCreateDraft()}
          className="inline-flex items-center gap-1.5 border border-vermilion bg-vermilion px-4 py-2 font-mono text-xs uppercase tracking-wider text-paper disabled:opacity-50"
        >
          <FileEdit className="h-3.5 w-3.5" />
          {creating ? 'Generating…' : 'Generate Grounded Draft'}
        </button>
      </section>

      {/* Existing Drafts */}
      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : items.length === 0 ? (
        <div className="border border-dashed border-rule bg-cardstock/40 p-8 text-center text-sm text-graphite">
          No drafts generated yet for {activeCandidate.full_name}. Select a founder thesis above to
          generate your first evidence-bound draft.
        </div>
      ) : (
        <div className="divide-y divide-rule border border-rule bg-paper">
          {items.map(({ letter, match }) => (
            <div
              key={letter.id}
              className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-graphite">Draft #{letter.id}</span>
                  <EmailReadinessBadge status={letter.email_readiness_status} />
                  {letter.flagged_claims.length > 0 && (
                    <span className="border border-vermilion/40 bg-vermilion/10 px-2 py-0.5 font-mono text-[11px] text-vermilion">
                      {letter.flagged_claims.length} Flagged Claim(s)
                    </span>
                  )}
                </div>
                <h2 className="mt-1 font-serif text-xl font-medium">
                  {match
                    ? `${match.founder.full_name} · ${match.startup.name}`
                    : `Thesis #${letter.thesis_id}`}
                </h2>
                <p className="mt-0.5 text-xs text-graphite">{letter.subject}</p>
              </div>

              <Link
                to={`/letters/${letter.id}`}
                className="inline-flex items-center gap-1 border border-ink px-3.5 py-2 font-mono text-xs uppercase tracking-wider text-ink hover:bg-ink hover:text-paper"
              >
                Open Split Workspace <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
