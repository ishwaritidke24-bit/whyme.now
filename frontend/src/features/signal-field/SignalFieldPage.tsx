import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Filter, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  LoadingSkeleton,
  ResearchStatusBadge,
  WarningChip,
} from '../../components/EditorialBadges';
import { useWorkspace } from '../../hooks/useWorkspace';
import { SignalFieldPlot, type PlottedStartupPoint } from './SignalFieldPlot';

export function SignalFieldPage() {
  const {
    activeCandidate,
    matches,
    loadingMatches,
    loadingProfile,
    recalculateMatches,
  } = useWorkspace();

  const [sectorFilter, setSectorFilter] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStartupId, setSelectedStartupId] = useState<number | null>(null);

  const sectors = useMemo(
    () => Array.from(new Set(matches.map((m) => m.startup.sector))).sort(),
    [matches],
  );
  const stages = useMemo(
    () => Array.from(new Set(matches.map((m) => m.startup.stage))).sort(),
    [matches],
  );
  const cities = useMemo(
    () => Array.from(new Set(matches.map((m) => m.startup.city))).sort(),
    [matches],
  );

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (sectorFilter && m.startup.sector !== sectorFilter) return false;
      if (stageFilter && m.startup.stage !== stageFilter) return false;
      if (cityFilter && m.startup.city !== cityFilter) return false;
      if (statusFilter && m.research_status !== statusFilter) return false;
      if (q) {
        const hay = `${m.founder.full_name} ${m.founder.role} ${m.startup.name} ${m.startup.sector} ${m.why_them_summary} ${m.why_me_summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matches, sectorFilter, stageFilter, cityFilter, statusFilter, searchQuery]);

  const selectedStartupMatches = useMemo(() => {
    if (selectedStartupId === null) return [];
    return filteredMatches.filter((m) => m.startup.id === selectedStartupId);
  }, [filteredMatches, selectedStartupId]);

  useEffect(() => {
    if (selectedStartupId === null && filteredMatches.length > 0) {
      setSelectedStartupId(filteredMatches[0].startup.id);
    }
  }, [filteredMatches, selectedStartupId]);

  if (loadingProfile) {
    return <LoadingSkeleton rows={5} />;
  }

  if (!activeCandidate) {
    return (
      <div className="border border-rule bg-cardstock p-8 text-center">
        <h1 className="font-serif text-2xl font-medium">Signal Field Requires a Candidate Profile</h1>
        <p className="mt-2 text-sm text-graphite">
          Upload a PDF CV or load the synthetic test fixtures in Identity Lab to compute real
          Contribution Potential vs. Signal Freshness coordinates.
        </p>
        <Link
          to="/identity"
          className="mt-4 inline-block border border-vermilion bg-vermilion px-4 py-2 font-mono text-xs uppercase tracking-wider text-paper"
        >
          Go to Identity Lab
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 border-b border-rule pb-4 md:flex-row md:items-end md:justify-between">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-widest text-vermilion">
            02 · Signal Field
          </span>
          <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight">
            Opportunity Intelligence Map
          </h1>
          <p className="mt-1 text-sm text-graphite">
            Ranked landscape for <strong>{activeCandidate.full_name}</strong> against curated Indian
            startups &amp; founders. Reference date:{' '}
            <span className="font-mono text-xs">{matches[0]?.reference_date ?? '2026-12-05'}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void recalculateMatches(activeCandidate.id)}
          disabled={loadingMatches}
          className="border border-ink bg-cardstock px-3 py-2 font-mono text-xs uppercase tracking-wider text-ink hover:bg-ink hover:text-paper disabled:opacity-50"
        >
          {loadingMatches ? 'Calculating…' : 'Recalculate All Theses'}
        </button>
      </div>

      {/* Filters Toolbar */}
      <section
        aria-label="Signal Field Filters"
        className="grid gap-3 border border-rule bg-cardstock p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-graphite" />
          <input
            type="search"
            aria-label="Search founders and companies"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search founder, startup, or stack…"
            className="w-full border border-rule bg-paper py-1.5 pl-8 pr-3 text-sm"
          />
        </div>

        <select
          aria-label="Filter by sector"
          value={sectorFilter}
          onChange={(e) => setSectorFilter(e.target.value)}
          className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
        >
          <option value="">All Sectors</option>
          {sectors.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by stage"
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
        >
          <option value="">All Stages</option>
          {stages.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by city"
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="border border-rule bg-paper px-2.5 py-1.5 text-sm"
        >
          <option value="">All Cities</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <div className="flex gap-1.5">
          <select
            aria-label="Filter by research status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full border border-rule bg-paper px-2.5 py-1.5 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="thesis_supported">Thesis Supported</option>
            <option value="incomplete_evidence">Incomplete Evidence</option>
            <option value="signal_stale_warning">Stale Signal</option>
            <option value="discoverable">Discoverable</option>
          </select>
          {(sectorFilter || stageFilter || cityFilter || statusFilter || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSectorFilter('');
                setStageFilter('');
                setCityFilter('');
                setStatusFilter('');
                setSearchQuery('');
              }}
              title="Reset filters"
              className="border border-rule bg-paper px-2 text-graphite hover:text-ink"
            >
              <Filter className="h-4 w-4" />
            </button>
          )}
        </div>
      </section>

      {loadingMatches ? (
        <LoadingSkeleton rows={4} />
      ) : filteredMatches.length === 0 ? (
        <div className="border border-dashed border-rule bg-cardstock/50 p-8 text-center text-sm text-graphite">
          No founder matches satisfy the current filters. Clear filters to inspect all curated
          Indian startups.
        </div>
      ) : (
        <>
          {/* Asymmetric Split: Interactive Signal Field (Left 8) + Selected Thesis Preview (Right 4) */}
          <section className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <SignalFieldPlot
                matches={filteredMatches}
                selectedStartupId={selectedStartupId}
                onSelectStartup={(pt: PlottedStartupPoint) => setSelectedStartupId(pt.startupId)}
              />
            </div>

            {/* Right Thesis Margin Preview */}
            <aside className="border border-rule bg-cardstock p-5 lg:col-span-4">
              <div className="font-mono text-[11px] uppercase tracking-widest text-vermilion">
                Thesis Margin Preview
              </div>
              {selectedStartupMatches.length === 0 ? (
                <p className="mt-3 text-sm text-graphite">
                  Click any node on the Signal Field to inspect its Three-Why Thesis and linked
                  founders.
                </p>
              ) : (
                <div className="mt-3 space-y-4">
                  {(() => {
                    const top = selectedStartupMatches[0];
                    return (
                      <>
                        <div className="border-b border-rule pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-serif text-2xl font-medium">{top.startup.name}</h3>
                            <span className="font-mono text-lg font-semibold tabular-nums text-ink">
                              {top.overall_rank_score.toFixed(1)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-graphite">
                            {top.startup.sector} · {top.startup.stage} · {top.startup.city}
                          </p>
                          <div className="mt-2">
                            <ResearchStatusBadge status={top.research_status} />
                          </div>
                        </div>

                        <div className="space-y-2.5 text-xs">
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                              Why Them ({top.why_them_score.toFixed(1)}/100)
                            </div>
                            <p className="mt-0.5 text-ink">{top.why_them_summary}</p>
                          </div>
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                              Why Me ({top.why_me_score.toFixed(1)}/100)
                            </div>
                            <p className="mt-0.5 text-ink">{top.why_me_summary}</p>
                          </div>
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                              Why Now ({top.why_now_score.toFixed(1)}/100)
                            </div>
                            <p className="mt-0.5 text-ink">{top.why_now_summary}</p>
                          </div>
                        </div>

                        {top.evidence_warnings.length > 0 && (
                          <div className="flex flex-wrap gap-1 border-t border-rule pt-3">
                            {top.evidence_warnings.map((w) => (
                              <WarningChip key={w} code={w} />
                            ))}
                          </div>
                        )}

                        <div className="space-y-2 border-t border-rule pt-3">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                            Open Founder Dossier
                          </div>
                          {selectedStartupMatches.map((fm) => (
                            <Link
                              key={fm.founder.id}
                              to={`/founders/${fm.founder.id}`}
                              className="flex items-center justify-between border border-ink/25 bg-paper px-3 py-2 text-xs transition-colors hover:border-vermilion hover:text-vermilion"
                            >
                              <div>
                                <span className="font-medium text-ink">{fm.founder.full_name}</span>
                                <span className="ml-1.5 text-graphite">· {fm.founder.role}</span>
                              </div>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                            </Link>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}
            </aside>
          </section>

          {/* Ranked Founder Matches Index Table */}
          <section className="border border-rule bg-paper">
            <div className="flex items-center justify-between border-b border-rule bg-cardstock px-4 py-3">
              <div>
                <h2 className="font-serif text-xl font-medium">
                  Ranked Founder Matches Index ({filteredMatches.length})
                </h2>
                <p className="text-xs text-graphite">
                  Individual people ranked by Three-Why evidence — click any row to inspect their
                  Dossier.
                </p>
              </div>
              <Link
                to="/founders"
                className="font-mono text-xs uppercase tracking-wider text-vermilion hover:underline"
              >
                Full People View →
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-rule bg-cardstock/50 font-mono text-[11px] uppercase tracking-wider text-graphite">
                    <th className="px-4 py-2.5">Rank</th>
                    <th className="px-4 py-2.5">Founder &amp; Role</th>
                    <th className="px-4 py-2.5">Startup</th>
                    <th className="px-4 py-2.5 text-right">Overall</th>
                    <th className="px-4 py-2.5 text-right">Why Them</th>
                    <th className="px-4 py-2.5 text-right">Why Me</th>
                    <th className="px-4 py-2.5 text-right">Why Now</th>
                    <th className="px-4 py-2.5">Top Relevance &amp; Warnings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {filteredMatches.map((m, idx) => (
                    <tr
                      key={m.thesis_id}
                      className="transition-colors hover:bg-cardstock/60"
                    >
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-graphite">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/founders/${m.founder.id}`}
                          className="font-medium text-ink hover:text-vermilion hover:underline"
                        >
                          {m.founder.full_name}
                        </Link>
                        <div className="text-xs text-graphite">{m.founder.role}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-ink">{m.startup.name}</div>
                        <div className="text-xs text-graphite">
                          {m.startup.stage} · {m.startup.city}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sm font-semibold tabular-nums text-ink">
                        {m.overall_rank_score.toFixed(1)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-graphite">
                        {m.why_them_score.toFixed(1)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-graphite">
                        {m.why_me_score.toFixed(1)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-graphite">
                        {m.why_now_score.toFixed(1)}
                      </td>
                      <td className="max-w-md px-4 py-3">
                        <p className="text-xs text-ink">{m.why_me_summary}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <ResearchStatusBadge status={m.research_status} />
                          {m.evidence_warnings.slice(0, 2).map((w) => (
                            <WarningChip key={w} code={w} />
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
