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

  // Add new event form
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
      setError(err instanceof ApiError ? err.detail : 'Failed to load relationship log.');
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
      setError(err instanceof ApiError ? err.detail : 'Failed to log relationship event.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingProfile) {
    return <LoadingSkeleton rows={4} />;
  }

  if (!activeCandidate) {
    return (
      <div className="border border-rule bg-cardstock p-8 text-center">
        <h1 className="font-serif text-2xl font-medium">Relationship Log Requires a Candidate Profile</h1>
        <p className="mt-2 text-sm text-graphite">
          Select or onboard a candidate profile in Identity Lab to view outreach and coffee-chat logs.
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
          06 · Relationship Log
        </span>
        <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight">
          Outreach, Replies &amp; Coffee Chat Ledger
        </h1>
        <p className="mt-1 text-sm text-graphite">
          Chronological audit trail for <strong>{activeCandidate.full_name}</strong>. Every event
          reflects real logged actions—zero invented activity metrics.
        </p>
      </div>

      {error && (
        <div className="border border-vermilion bg-vermilion/10 px-4 py-3 text-sm text-vermilion">
          {error}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* LEFT: Record New Event (4 cols) */}
        <section className="lg:col-span-4">
          <form
            onSubmit={(e) => void handleAddEvent(e)}
            className="space-y-3 border border-rule bg-cardstock p-5"
          >
            <div className="flex items-center gap-2 font-serif text-xl font-medium">
              <Plus className="h-4 w-4 text-vermilion" />
              Record Relationship Event
            </div>

            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                Founder / Startup Thesis
              </label>
              <select
                value={selectedThesisId}
                onChange={(e) => setSelectedThesisId(e.target.value ? Number(e.target.value) : '')}
                className="mt-1 w-full border border-rule bg-paper px-2.5 py-2 text-sm"
              >
                {matches.map((m) => (
                  <option key={m.thesis_id} value={m.thesis_id}>
                    {m.founder.full_name} ({m.startup.name})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                Event Type
              </label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as LogEventType)}
                className="mt-1 w-full border border-rule bg-paper px-2.5 py-2 text-sm"
              >
                <option value="replied">Reply Logged</option>
                <option value="follow_up_scheduled">Follow-Up Scheduled</option>
                <option value="coffee_chat_scheduled">Coffee Chat Scheduled</option>
                <option value="coffee_chat_completed">Coffee Chat Completed</option>
                <option value="notes_updated">Research Note</option>
              </select>
            </div>

            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                Follow-Up Date (optional)
              </label>
              <input
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="mt-1 w-full border border-rule bg-paper px-2.5 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-graphite">
                Notes
              </label>
              <textarea
                rows={3}
                required
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Summary of founder reply, coffee chat agenda, or next follow-up…"
                className="mt-1 w-full border border-rule bg-paper px-2.5 py-1.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={!selectedThesisId || submitting}
              className="w-full border border-ink bg-ink px-4 py-2 font-mono text-xs uppercase tracking-wider text-paper hover:bg-vermilion hover:border-vermilion disabled:opacity-50"
            >
              {submitting ? 'Logging…' : 'Log Event'}
            </button>
          </form>
        </section>

        {/* RIGHT: Chronological Timeline & Filters (8 cols) */}
        <section className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-3 border border-rule bg-cardstock p-3.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-graphite" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search founder, startup, or notes…"
                className="w-full border border-rule bg-paper py-1.5 pl-8 pr-3 text-sm"
              />
            </div>

            <select
              aria-label="Filter event type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
            >
              <option value="">All Event Types</option>
              {eventTypesPresent.map((t) => (
                <option key={t} value={t}>
                  {t.replace(/_/g, ' ')}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={followUpOnly}
                onChange={(e) => setFollowUpOnly(e.target.checked)}
                className="accent-vermilion"
              />
              <span>With follow-up date</span>
            </label>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : filteredEvents.length === 0 ? (
            <div className="border border-dashed border-rule bg-cardstock/40 p-8 text-center text-sm text-graphite">
              No relationship events logged yet for this view. Generate a draft in Letter Room or
              record a reply/coffee chat on the left.
            </div>
          ) : (
            <div className="space-y-3 border-l border-rule pl-4">
              {filteredEvents.map((ev) => {
                const match = thesisLookup.get(ev.thesis_id);
                return (
                  <article key={ev.id} className="border border-rule bg-paper p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-ink/30 bg-cardstock px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-ink">
                          {ev.event_type.replace(/_/g, ' ')}
                        </span>
                        {ev.is_synthetic_fixture && (
                          <span className="border border-ochre/40 bg-ochre/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-ochre">
                            Synthetic Fixture Event
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-graphite">
                        {new Date(ev.occurred_at).toLocaleString()}
                      </span>
                    </div>

                    {match && (
                      <div className="mt-1.5 text-sm font-medium text-ink">
                        <Link
                          to={`/founders/${match.founder.id}`}
                          className="hover:text-vermilion hover:underline"
                        >
                          {match.founder.full_name}
                        </Link>
                        <span className="text-graphite"> · {match.startup.name}</span>
                      </div>
                    )}

                    <p className="mt-1.5 text-sm text-ink/90">{ev.notes}</p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-3 font-mono text-[11px] text-graphite">
                      {ev.follow_up_date && (
                        <span className="inline-flex items-center gap-1 text-vermilion">
                          <CalendarClock className="h-3.5 w-3.5" />
                          Follow-up due: {ev.follow_up_date}
                        </span>
                      )}
                      {ev.letter_id !== null && (
                        <Link
                          to={`/letters/${ev.letter_id}`}
                          className="text-vermilion hover:underline"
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
