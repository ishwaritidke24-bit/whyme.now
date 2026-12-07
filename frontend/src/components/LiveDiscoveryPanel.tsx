import {
  BookmarkPlus,
  CheckCircle2,
  Compass,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';

interface TavilyResultDiagnostic {
  stage?: string;
  company_name?: string;
  query: string;
  title: string;
  domain: string;
  url: string;
  snippet: string;
  accepted: boolean;
  rejection_reason: string | null;
}

function isTavilyResultDiagnostic(value: unknown): value is TavilyResultDiagnostic {
  if (typeof value !== 'object' || value === null) return false;
  const result = value as Record<string, unknown>;
  return (
    typeof result.query === 'string' &&
    typeof result.title === 'string' &&
    typeof result.domain === 'string' &&
    typeof result.url === 'string' &&
    typeof result.snippet === 'string' &&
    typeof result.accepted === 'boolean' &&
    (typeof result.rejection_reason === 'string' || result.rejection_reason === null)
  );
}

export function LiveDiscoveryPanel() {
  const {
    activeCandidate,
    syntheticDemoOnly,
    discoveryRun,
    matches,
    startups,
    discoveringStartups,
    discoveryStage,
    discoveryError,
    savingStartupSlug,
    runLiveStartupDiscovery,
    saveDiscoveredStartup,
  } = useWorkspace();

  if (!activeCandidate) return null;

  const discovered = discoveryRun?.discovered_startups ?? [];
  const queries = discoveryRun?.queries ?? [];
  const providerMeta = discoveryRun?.provider_meta ?? {};
  const needsVerification = discoveryRun?.needs_verification ?? [];
  const skippedDupes = Array.isArray(discoveryRun?.provider_meta?.duplicate_existing_skipped)
    ? (discoveryRun?.provider_meta?.duplicate_existing_skipped as string[])
    : [];
  const storedGeminiNotice = typeof providerMeta.gemini_notice === 'string' ? providerMeta.gemini_notice : null;
  const enrichmentNotice =
    discoveryRun?.cached &&
    discoveryRun.gemini_configured === true &&
    storedGeminiNotice?.toLowerCase().includes('not configured')
      ? 'Gemini is configured now, but this cached run used deterministic fallback. Refresh discovery to retry Gemini enrichment.'
      : storedGeminiNotice;
  const discoveryDiagnostics = Array.isArray(providerMeta.tavily_result_diagnostics)
    ? providerMeta.tavily_result_diagnostics.filter(isTavilyResultDiagnostic)
    : [];
  const verificationDiagnostics = Array.isArray(providerMeta.tavily_verification_result_diagnostics)
    ? providerMeta.tavily_verification_result_diagnostics.filter(isTavilyResultDiagnostic)
    : [];
  const diagnosticResults = [...discoveryDiagnostics, ...verificationDiagnostics];
  const rawResultCount =
    typeof providerMeta.tavily_total_raw_result_count === 'number'
      ? providerMeta.tavily_total_raw_result_count
      : typeof providerMeta.tavily_raw_result_count === 'number'
        ? providerMeta.tavily_raw_result_count
      : diagnosticResults.length;
  const eligibleSourceCount =
    typeof providerMeta.potential_company_count === 'number'
      ? providerMeta.potential_company_count
      : typeof providerMeta.tavily_candidate_source_hits === 'number'
        ? providerMeta.tavily_candidate_source_hits
      : diagnosticResults.filter((result) => result.accepted).length;
  const rejectedResultCount =
    typeof providerMeta.tavily_rejected_count === 'number'
      ? providerMeta.tavily_rejected_count
      : diagnosticResults.filter((result) => !result.accepted).length;
  const catalogueRecordCount =
    typeof providerMeta.source_catalogue_total_records === 'number'
      ? providerMeta.source_catalogue_total_records
      : 0;
  const catalogueSources = Array.isArray(providerMeta.source_catalogue_sources)
    ? (providerMeta.source_catalogue_sources as Array<{
        id: string;
        name: string;
        url: string;
        extracted_records: number;
        startup_records: number;
      }>)
    : [];
  const relevantCatalogueCount =
    typeof providerMeta.source_catalogue_relevant_company_count === 'number'
      ? providerMeta.source_catalogue_relevant_company_count
      : 0;
  const hasResults =
    discoveryRun?.status === 'completed' &&
    (discovered.length > 0 || queries.length > 0 || needsVerification.length > 0 || catalogueRecordCount > 0);

  const candidateLabel = activeCandidate.full_name.replace(/^\[Synthetic Fixture [A-C]\]\s*/i, '');
  const skillLabel = activeCandidate.extracted_skills.slice(0, 6).join(' · ');
  const curatedMatches = matches
    .filter(
      (match) =>
        !match.startup.is_synthetic_fixture &&
        match.startup.discovery_source !== 'live_web_discovery',
    )
    .slice(0, 5);
  const profileTerms = [
    ...activeCandidate.extracted_skills,
    ...activeCandidate.extracted_domain_interests,
    ...activeCandidate.technical_interests,
    ...activeCandidate.target_industries,
    ...activeCandidate.stated_interests,
    ...activeCandidate.proofs.flatMap((proof) => [
      proof.title,
      ...proof.tech_tags,
      ...proof.domain_tags,
    ]),
  ]
    .map((term) => term.trim().toLowerCase())
    .filter((term, index, list) => term.length >= 3 && list.indexOf(term) === index);
  const existingStartupRecommendations =
    curatedMatches.length > 0
      ? curatedMatches.map((match) => ({
          startup: match.startup,
          score: Math.round(match.overall_rank_score),
          reason: match.why_me_summary,
        }))
      : startups
          .filter(
            (startup) =>
              !startup.is_synthetic_fixture &&
              startup.discovery_source !== 'live_web_discovery',
          )
          .map((startup) => {
            const text = [
              startup.name,
              startup.one_liner,
              startup.sector,
              startup.tech_stack_tags.join(' '),
              startup.problem_tags.join(' '),
            ]
              .join(' ')
              .toLowerCase();
            const overlap = profileTerms.filter((term) => text.includes(term));
            return {
              startup,
              score: Math.min(100, overlap.length * 25),
              reason: overlap.length
                ? `Profile overlap: ${overlap.slice(0, 4).join(', ')}`
                : 'No direct profile-term overlap found in the curated startup summary.',
            };
          })
          .sort((left, right) => right.score - left.score)
          .slice(0, 5);

  return (
    <section
      aria-label="Live discovered startups"
      className="rounded-3xl border border-vermilion/25 bg-white p-5 shadow-soft sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rule pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-vermilion/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-vermilion">
              <Sparkles className="h-3 w-3" />
              Live Web Discovery · Tavily + optional Gemini
            </span>
            {discoveryRun?.cached && (
              <span className="rounded-full border border-rule bg-paper px-2.5 py-0.5 text-[11px] font-medium text-graphite">
                Cached for {candidateLabel}
              </span>
            )}
            {discoveryRun?.stale_for_profile && (
              <span className="rounded-full border border-ochre/35 bg-ochre/10 px-2.5 py-0.5 text-[11px] font-semibold text-ochre">
                Profile edited — refresh recommended
              </span>
            )}
          </div>
          <h2 className="mt-2 font-serif text-2xl font-normal text-ink">
            Newly discovered startups for {candidateLabel}
          </h2>
          <p className="mt-0.5 text-xs text-graphite">
            Searching {activeCandidate.headline || candidateLabel}
            {skillLabel ? ` · ${skillLabel}` : ''}. Live web leads are separate from the 15 curated
            companies and are matched to this candidate.
          </p>
        </div>

        <button
          type="button"
          disabled={discoveringStartups}
          onClick={() => void runLiveStartupDiscovery(discoveryRun?.status === 'completed')}
          className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-white px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-obsidian hover:text-paper disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${discoveringStartups ? 'animate-spin' : ''}`} />
          {discoveringStartups
            ? 'Searching…'
            : discoveryRun?.status === 'completed'
              ? 'Refresh Web Discovery'
              : 'Discover Startups'}
        </button>
      </div>

      {discoveringStartups && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-vermilion/25 bg-vermilion/[0.04] px-4 py-3 text-sm text-ink">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-vermilion" />
          <span>{discoveryStage ?? 'Discovering startups tailored to your profile…'}</span>
        </div>
      )}

      {discoveryError && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion"
        >
          {discoveryError}
        </div>
      )}

      {enrichmentNotice && (
        <div
          role="status"
          className="mt-4 rounded-2xl border border-ochre/35 bg-ochre/10 px-4 py-3 text-sm text-ink"
        >
          {enrichmentNotice}
        </div>
      )}

      {!hasResults && !discoveringStartups && !discoveryError && (
        <div className="mt-4 rounded-2xl border border-rule bg-paper/55 px-4 py-4 text-sm text-graphite">
          {discoveryRun?.keys_configured === false
            ? 'Live discovery is not configured. Add TAVILY_API_KEY to the backend environment; Gemini enrichment is optional and existing startup matches remain available.'
            : `Ready to find new companies based on ${candidateLabel}'s skills, projects, and preferences.`}
        </div>
      )}

      {queries.length > 0 && (
        <div className="mt-4 rounded-2xl border border-rule bg-paper/55 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono uppercase tracking-wider text-graphite">
              Exact-name Tavily verification queries ({queries.length})
            </span>
            {skippedDupes.length > 0 && (
              <span className="text-graphite">
                Existing companies skipped: {skippedDupes.length} ({skippedDupes.slice(0, 3).join(', ')}
                {skippedDupes.length > 3 ? '…' : ''})
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {queries.map((q) => (
              <span
                key={q}
                className="rounded-lg border border-rule bg-white px-2.5 py-1 text-[11px] font-medium text-ink"
              >
                {q}
              </span>
            ))}
          </div>
        </div>
      )}

      {catalogueSources.length > 0 && (
        <div className="mt-3 rounded-xl border border-rule bg-white px-4 py-3 text-xs text-graphite">
          <p>
            Trusted source catalogue: {catalogueSources.map((source) => (
              <span key={source.id}>
                <a href={source.url} target="_blank" rel="noreferrer" className="font-medium text-ink hover:underline">
                  {source.name}
                </a>{' '}
                ({source.extracted_records}{source.id === 'indiaai_compendium' ? ` records, ${source.startup_records} startups` : ' entries'})
                {' · '}
              </span>
            ))}
            {relevantCatalogueCount} candidate-relevant company matches before duplicate filtering.
          </p>
        </div>
      )}

      {diagnosticResults.length > 0 && (
        <details className="mt-3 rounded-xl border border-rule bg-white px-4 py-3 text-xs">
          <summary className="cursor-pointer font-semibold text-ink">
            Tavily verification diagnostics: {rawResultCount} raw results · {eligibleSourceCount} potential company
            leads · {rejectedResultCount} rejected
          </summary>
          <ul className="mt-3 space-y-3">
            {diagnosticResults.map((result, index) => (
              <li key={`${result.url}-${index}`} className="border-t border-rule pt-2">
                <p className="font-semibold text-ink">{result.title || 'Untitled result'}</p>
                <p className="text-graphite">
                  {result.domain || 'No domain'} · {result.stage === 'verification' ? 'Verification search' : 'Discovery search'} ·{' '}
                  {result.accepted ? 'Accepted official verification evidence' : result.rejection_reason}
                </p>
                {result.url && (
                  <a
                    href={result.url}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all text-vermilion hover:underline"
                  >
                    {result.url}
                  </a>
                )}
                {result.snippet && <p className="mt-1 text-graphite">{result.snippet}</p>}
                <p className="mt-1 text-graphite">Query: {result.query}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {needsVerification.length > 0 && (
        <section className="mt-4 rounded-2xl border border-ochre/30 bg-ochre/[0.05] p-4">
          <div className="mb-3">
            <h3 className="font-serif text-lg font-semibold text-ink">Potential discoveries needing verification</h3>
            <p className="text-xs text-graphite">
              These candidates came from trusted catalogues. Only an official, company-matching source can verify a startup.
            </p>
          </div>
          <ul className="space-y-3">
            {needsVerification.map((lead) => (
              <li key={`${lead.name}-${lead.source_url}`} className="rounded-xl border border-rule bg-white p-3">
                <p className="font-semibold text-ink">{lead.name}</p>
                <p className="text-xs text-graphite">{lead.verification_reason}</p>
                {lead.description || lead.source_snippet ? (
                  <p className="mt-1 text-xs text-graphite">{lead.description || lead.source_snippet}</p>
                ) : null}
                {(lead.industry || lead.location) && (
                  <p className="mt-1 text-[11px] text-graphite">
                    {[lead.industry, lead.location].filter(Boolean).join(' · ')}
                  </p>
                )}
                <p className="mt-1 text-xs text-ink">
                  Why it matches {candidateLabel}: {lead.relevance_reason || 'Aligned with this candidate profile.'}
                </p>
                {lead.website_url && (
                  <p className="mt-1 text-[11px] text-graphite">
                    Catalogue-listed website (not independently verified):{' '}
                    <a href={lead.website_url} target="_blank" rel="noreferrer" className="break-all text-vermilion hover:underline">
                      {lead.website_url}
                    </a>
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-3 text-xs">
                  <a
                    href={lead.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-vermilion hover:underline"
                  >
                    Catalogue source: {lead.source_title}
                  </a>
                  {lead.catalogue_sources?.filter((source) => source.url !== lead.source_url).map((source) => (
                    <a
                      key={source.url}
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-graphite hover:underline"
                    >
                      {source.name}
                    </a>
                  ))}
                  {lead.verification_urls.map((url) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-graphite hover:underline"
                    >
                      Verification result
                    </a>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasResults && discovered.length === 0 && !discoveringStartups && (
        <div className="mt-4 rounded-2xl border border-rule bg-cardstock/40 p-5 text-sm text-graphite">
          <p className="font-semibold text-ink">No new verified startups were found in this live search.</p>
          <p className="mt-1">
            Potential leads remain separate above; existing researched startups are listed below from the curated
            database, not as new discoveries.
          </p>
        </div>
      )}

      {discovered.length > 0 && (
        <section className="mt-5">
          <h3 className="mb-3 font-serif text-lg font-semibold text-ink">New verified discoveries</h3>
          <div className="grid gap-4 md:grid-cols-2">
          {discovered.map((item) => {
            const primaryFounder = item.founders[0];
            const isSaving = savingStartupSlug === item.slug;
            return (
              <article
                key={item.slug}
                className="flex flex-col justify-between rounded-2xl border border-rule bg-paper/45 p-5 transition-colors hover:border-vermilion/50"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-vermilion/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-vermilion">
                          <Compass className="h-2.5 w-2.5" />
                          Verified live discovery
                        </span>
                        <span className="rounded-full border border-rule bg-white px-2 py-0.5 text-[10px] font-medium text-graphite">
                          {item.email_actionability_label}
                        </span>
                      </div>
                      <h3 className="mt-1.5 truncate font-serif text-xl font-semibold text-ink">
                        {item.name}
                      </h3>
                      <p className="text-xs text-graphite">
                        {item.sector} · {item.stage} · {item.city}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-2xl font-semibold text-vermilion">
                        {item.overall_rank_score.toFixed(1)}
                      </div>
                      <div className="text-[10px] text-graphite">
                        Them {Math.round(item.why_them_score)} · You {Math.round(item.why_me_score)} ·
                        Now {Math.round(item.why_now_score)}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-rule bg-white p-3">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                      Tavily source snippet
                    </p>
                    <p className="mt-1 text-sm leading-snug text-ink/90">
                      {item.evidence_summary || item.one_liner}
                    </p>
                  </div>

                  {item.tech_stack_tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {item.tech_stack_tags.slice(0, 6).map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-rule bg-white px-2 py-0.5 font-mono text-[11px] text-ink"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1 rounded-xl border border-rule bg-white p-3 text-xs">
                    <div className="text-ink">
                      <strong className="font-semibold">Why you fit:</strong>{' '}
                      {item.relevance_reason || item.why_me_summary}
                    </div>
                    <div className="text-graphite">
                      <strong className="font-semibold text-ink">Why them:</strong>{' '}
                      {item.why_them_summary}
                    </div>
                    <div className="text-graphite">
                      <strong className="font-semibold text-ink">Why now:</strong>{' '}
                      {item.why_now_summary}
                    </div>
                  </div>

                  {primaryFounder && (
                    <div className="text-xs text-graphite">
                      <span className="font-semibold text-ink">Founder:</span>{' '}
                      {primaryFounder.full_name} ({primaryFounder.role})
                      {primaryFounder.email ? ` · ${primaryFounder.email}` : ''}
                      {primaryFounder.source_url && (
                        <>
                          {' · '}
                          <a
                            href={primaryFounder.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-vermilion hover:underline"
                          >
                            Founder source
                          </a>
                        </>
                      )}
                    </div>
                  )}
                  {!primaryFounder && (
                    <p className="text-xs text-graphite">
                      No founder information was verified in the collected sources.
                    </p>
                  )}

                  {item.signals.length > 0 && (
                    <ul className="space-y-1 text-xs text-graphite">
                      {item.signals.slice(0, 2).map((signal) => (
                        <li key={`${signal.title}-${signal.source_url}`}>
                          <a
                            href={signal.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-ink hover:underline"
                          >
                            {signal.title}
                          </a>
                          {signal.source_published_at ? ` · ${signal.source_published_at}` : ' · date not verified'}
                        </li>
                      ))}
                    </ul>
                  )}

                  {item.is_explicitly_hiring && item.hiring_roles.length > 0 ? (
                    <div className="text-xs font-medium text-evidence">
                      Open roles: {item.hiring_roles.map((r) => r.title).slice(0, 2).join(', ')}
                    </div>
                  ) : item.careers_url ? (
                    <div className="text-xs text-graphite">
                      Careers page listed (no specific active role verified)
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <a
                      href={item.website_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-vermilion hover:underline"
                    >
                      Website <ExternalLink className="h-3 w-3" />
                    </a>
                    {item.source_urls
                      .filter((u) => u !== item.website_url)
                      .slice(0, 2)
                      .map((src, i) => (
                        <a
                          key={src}
                          href={src}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-graphite hover:text-ink hover:underline"
                        >
                          Source {i + 1} <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                    {item.careers_url && (
                      <a
                        href={item.careers_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-graphite hover:text-ink hover:underline"
                      >
                        Careers <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {item.hiring_roles.slice(0, 2).map((role) => (
                      <a
                        key={`${role.title}-${role.source_url}`}
                        href={role.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-evidence hover:underline"
                      >
                        {role.title} <ExternalLink className="h-3 w-3" />
                      </a>
                    ))}
                  </div>

                  {item.already_in_db ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-evidence/15 px-3 py-1.5 text-xs font-semibold text-evidence">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Saved to Database
                    </span>
                  ) : (
                    !syntheticDemoOnly && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void saveDiscoveredStartup(item.slug)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-obsidian px-4 py-1.5 text-xs font-semibold text-paper transition-colors hover:bg-vermilion disabled:opacity-50"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        {isSaving ? 'Saving…' : 'Save to Database'}
                      </button>
                    )
                  )}
                </div>
              </article>
            );
          })}
          </div>
        </section>
      )}

      {hasResults && (
        <section className="mt-5 rounded-2xl border border-rule bg-paper/45 p-4">
          <h3 className="font-serif text-lg font-semibold text-ink">Existing researched startups</h3>
          <p className="mb-3 text-xs text-graphite">
            Curated companies ranked for {candidateLabel}&apos;s profile. These are not new live discoveries.
          </p>
          {existingStartupRecommendations.length > 0 ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {existingStartupRecommendations.map(({ startup, score, reason }) => (
                <li key={startup.id} className="rounded-xl border border-rule bg-white p-3">
                  <a
                    href={startup.website_url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-ink hover:underline"
                  >
                    {startup.name}
                  </a>
                  <p className="mt-1 text-xs text-graphite">{startup.one_liner}</p>
                  <p className="mt-1 text-xs text-graphite">Why it matches {candidateLabel}: {reason}</p>
                  {startup.source_urls.slice(0, 2).map((sourceUrl) => (
                    <a
                      key={sourceUrl}
                      href={sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 block break-all text-[11px] text-vermilion hover:underline"
                    >
                      Source: {sourceUrl}
                    </a>
                  ))}
                  <p className="mt-1 font-mono text-[10px] text-graphite">
                    {curatedMatches.length > 0 ? 'Three-Why fit' : 'Profile overlap'}: {score}/100
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-graphite">
              No existing researched startups are available to rank for this profile yet.
            </p>
          )}
        </section>
      )}
    </section>
  );
}
