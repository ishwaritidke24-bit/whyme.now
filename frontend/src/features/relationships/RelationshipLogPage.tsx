import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, Plus, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import { LoadingSkeleton } from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import type { RelationshipEvent } from '../../types/api';

type LogEventType =
  | 'replied'
  | 'follow_up_scheduled'
  | 'coffee_chat_scheduled'
  | 'coffee_chat_completed'
  | 'notes_updated';

export function RelationshipLogPage() {
  const { activeCandidate, activeCandidateId, matches, loadingProfile } = useWorkspace();

  const [events, setEvents] = useState<RelationshipEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [followUpOnly, setFollowUpOnly] = useState(false);

  const [selectedThesisId, setSelectedThesisId] = useState<number | ''>('');
  const [eventType, setEventType] = useState<LogEventType>('coffee_chat_scheduled');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (matches.length > 0 && selectedThesisId === '') {
      setSelectedThesisId(matches[0].thesis_id);
    }
  }, [matches, selectedThesisId]);

  const loadLog = useCallback(async () => {
    if (activeCandidateId === null) {
      setEvents([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await api.listRelationshipLog(activeCandidateId);
      setEvents(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to load conversation log.');
    } finally {
      setLoading(false);
    }
  }, [activeCandidateId]);

  useEffect(() => {
    void loadLog();
  }, [loadLog]);

  const thesisLookup = useMemo(() => {
    const map = new Map<number, (typeof matches)[number]>();
    for (const m of matches) {
      map.set(m.thesis_id, m);
    }
    return map;
  }, [matches]);

  const eventTypesPresent = useMemo(
    () => Array.from(new Set(events.map((e) => e.event_type))).sort(),
    [events],
  );

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (typeFilter && ev.event_type !== typeFilter) return false;
      if (followUpOnly && !ev.follow_up_date) return false;
      if (q) {
        const match = thesisLookup.get(ev.thesis_id);
        const hay = `${ev.event_type} ${ev.notes} ${match?.founder.full_name ?? ''} ${match?.startup.name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, typeFilter, followUpOnly, search, thesisLookup]);

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedThesisId) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.addRelationshipEvent(Number(selectedThesisId), {
        event_type: eventType,
        notes: notes.trim(),
        follow_up_date: followUpDate || null,
        is_synthetic_fixture: activeCandidate?.is_synthetic_fixture ?? false,
      });
      setNotes('');
      setFollowUpDate('');
      await loadLog();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Failed to record update.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingProfile) {
    return <LoadingSkeleton rows={4} />;
  }

  if (!activeCandidate) {
    return (
      <div className="mx-auto max-w-xl border border-rule bg-cardstock/50 p-10 text-center">
        <h1 className="font-serif text-3xl font-medium text-ink">Track every conversation</h1>
        <p className="mt-3 text-base text-graphite">
          Upload your resume or pick a sample profile in My Profile to log replies, follow-ups,
          and coffee chats.
        </p>
        <Link
          to="/identity"
          className="mt-6 inline-block bg-vermilion px-6 py-3 text-sm font-medium text-paper hover:bg-ink"
        >
          Go to My Profile
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <header className="border-b border-rule pb-6">
        <div className="font-mono text-xs uppercase tracking-[0.18em] text-vermilion">
          Outreach · Relationship Log
        </div>
        <h1 className="mt-2 font-serif text-4xl font-medium tracking-tight text-ink sm:text-[42px]">
          Replies, follow-ups &amp; coffee chats
        </h1>
        <p className="mt-2.5 max-w-2xl text-base leading-relaxed text-graphite sm:text-lg">
          Chronological record for <strong className="font-medium text-ink">{activeCandidate.full_name}</strong>.
          Every entry reflects an actual saved draft, export, reply, or conversation update.
        </p>
      </header>

      {error && (
        <div className="border border-vermilion bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {error}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Record Event Form */}
        <section className="border border-rule bg-cardstock/50 p-6 lg:col-span-4">
          <h2 className="flex items-center gap-2 font-serif text-2xl font-medium text-ink">
            <Plus className="h-5 w-5 text-vermilion" />
            Record an update
          </h2>
          <form onSubmit={handleAddEvent} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-graphite">
                Founder &amp; Company
              </label>
              <select
                value={selectedThesisId}
                onChange={(e) => setSelectedThesisId(Number(e.target.value))}
                className="mt-1.5 w-full border border-rule bg-paper px-3 py-2 text-sm"
              >
                {matches.map((m) => (
                  <option key={m.thesis_id} value={m.thesis_id}>
                    {m.founder.full_name} ({m.startup.name})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-graphite">
                Update type
              </label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as LogEventType)}
                className="mt-1.5 w-full border border-rule bg-paper px-3 py-2 text-sm"
              >
                <option value="coffee_chat_scheduled">Coffee Chat Scheduled</option>
                <option value="coffee_chat_completed">Coffee Chat Completed</option>
                <option value="replied">Founder Replied</option>
                <option value="follow_up_scheduled">Follow-Up Scheduled</option>
                <option value="notes_updated">Research Note Updated</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-graphite">
                Follow-up reminder date (optional)
              </label>
              <input
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="mt-1.5 w-full border border-rule bg-paper px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-graphite">
                Notes
              </label>
              <textarea
                rows={4}
                required
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Summary of founder reply, coffee chat topic, or next step…"
                className="mt-1.5 w-full border border-rule bg-paper p-3 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={!selectedThesisId || submitting}
              className="w-full bg-vermilion py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink disabled:opacity-50"
            >
              {submitting ? 'Saving…' : 'Log Event'}
            </button>
          </form>
        </section>

        {/* Chronological Ledger */}
        <section className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-3 border border-rule bg-cardstock/40 p-3.5">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-graphite" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search founder, startup, or notes…"
                className="w-full border border-rule bg-paper py-1.5 pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="border border-rule bg-paper px-3 py-1.5 text-sm"
            >
              <option value="">All Updates</option>
              {eventTypesPresent.map((t) => (
                <option key={t} value={t}>
                  {t.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={followUpOnly}
                onChange={(e) => setFollowUpOnly(e.target.checked)}
                className="accent-vermilion"
              />
              With reminder date
            </label>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : filteredEvents.length === 0 ? (
            <div className="border border-dashed border-rule bg-cardstock/35 p-10 text-center text-base text-graphite">
              No outreach activity recorded yet. Save or export a draft in Letter Room, or log a
              coffee chat on the left.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredEvents.map((ev) => {
                const match = thesisLookup.get(ev.thesis_id);
                return (
                  <article key={ev.id} className="border border-rule bg-paper p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-rule bg-cardstock px-2.5 py-0.5 font-mono text-xs uppercase tracking-wider text-ink">
                          {ev.event_type.replace(/_/g, ' ')}
                        </span>
                        {ev.is_synthetic_fixture && (
                          <span className="border border-ochre/35 bg-ochre/5 px-2 py-0.5 font-mono text-xs text-ochre">
                            Sample profile event
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs text-graphite">
                        {new Date(ev.occurred_at).toLocaleString()}
                      </span>
                    </div>

                    {match && (
                      <div className="mt-2.5 text-base font-medium text-ink">
                        <Link to={`/founders/${match.founder.id}`} className="hover:text-vermilion">
                          {match.founder.full_name}
                        </Link>
                        <span className="font-normal text-graphite"> · {match.startup.name}</span>
                      </div>
                    )}

                    <p className="mt-1.5 text-sm leading-relaxed text-ink/90">{ev.notes}</p>

                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
                      {ev.follow_up_date && (
                        <span className="inline-flex items-center gap-1.5 font-mono text-vermilion">
                          <CalendarClock className="h-3.5 w-3.5" />
                          Follow-up: {ev.follow_up_date}
                        </span>
                      )}
                      {ev.letter_id && (
                        <Link
                          to={`/letters/${ev.letter_id}`}
                          className="font-medium text-vermilion hover:underline"
                        >
                          Open Draft #{ev.letter_id} →
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
