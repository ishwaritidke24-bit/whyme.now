import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  FileText,
  Send,
  Upload,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { DemoPickerModal } from '../../components/DemoPickerModal';
import { useWorkspace } from '../../hooks/useWorkspace';

export function WelcomePage() {
  const { activeCandidate, startups } = useWorkspace();
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [spotlightSlug, setSpotlightSlug] = useState<string>('sarvam-ai');

  // Interactive spotlight tabs backed strictly by live /api/startups
  const featuredStartups = ['sarvam-ai', 'signoz', 'smallest-ai']
    .map((slug) => startups.find((s) => s.slug === slug))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const fallbackFeatured = featuredStartups.length > 0 ? featuredStartups : startups.slice(0, 3);
  const spotlightStartup =
    fallbackFeatured.find((s) => s.slug === spotlightSlug) ?? fallbackFeatured[0] ?? null;
  const spotlightFounder = spotlightStartup?.founders[0] ?? null;
  const spotlightSignal =
    spotlightStartup?.signals.find((sig) => Boolean(sig.source_published_at)) ??
    spotlightStartup?.signals[0] ??
    null;

  return (
    <div className="space-y-12 pb-8">
      {/* HERO SHOWCASE: Obsidian Espresso Anchor + Live Three-Why Constellation */}
      <section className="obsidian-glow relative overflow-hidden rounded-3xl border border-ink/15 p-7 text-paper shadow-elevated sm:p-10 lg:p-14">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          {/* Left 7 Cols: Dramatic Instrument Serif Display & Pill CTAs */}
          <div className="min-w-0 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1 font-mono text-xs uppercase tracking-[0.18em] text-[#F1A38D]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#E86B4D]" />
              Three proofs before the first hello
            </div>

            <h1 className="mt-6 font-serif text-[44px] font-normal leading-[1.03] tracking-[-0.02em] text-paper sm:text-[62px] lg:text-[68px]">
              Stop searching for openings.
              <span className="mt-1 block italic text-[#EA7154]">
                Start finding your people.
              </span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-[1.7] text-paper/80 sm:text-lg">
              An evidence-first way to discover Indian startup founders, see where your real work
              can contribute, and write introductions backed by verified proof.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <Link
                to="/identity?start=upload"
                className="inline-flex items-center gap-2.5 rounded-full bg-vermilion px-7 py-3.5 text-sm font-semibold text-paper shadow-soft transition-all hover:-translate-y-0.5 hover:bg-[#D9593D] sm:text-base"
              >
                <Upload className="h-4 w-4" />
                Upload your resume
              </Link>

              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/5 px-7 py-3.5 text-sm font-semibold text-paper transition-all hover:border-white/50 hover:bg-white/10 sm:text-base"
              >
                Explore a demo
                <ArrowRight className="h-4 w-4" />
              </button>

              {activeCandidate && !activeCandidate.is_synthetic_fixture && (
                <Link
                  to="/field"
                  className="ml-1 text-sm font-medium text-paper/85 underline decoration-[#EA7154] underline-offset-4 hover:text-paper"
                >
                  Continue as {activeCandidate.full_name} →
                </Link>
              )}
            </div>
          </div>

          {/* Right 5 Cols: Signature Interactive Three-Why Connection Triad */}
          <div className="min-w-0 lg:col-span-5">
            <div className="rounded-2xl border border-white/15 bg-white/[0.04] p-5 backdrop-blur-sm sm:p-6">
              {/* Interactive Startup Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <span className="font-mono text-[11px] uppercase tracking-widest text-paper/65">
                  Live Contact Thesis
                </span>
                {fallbackFeatured.length > 0 && (
                  <div className="flex gap-1">
                    {fallbackFeatured.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSpotlightSlug(s.slug)}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                          spotlightStartup?.slug === s.slug
                            ? 'bg-vermilion text-paper'
                            : 'bg-white/5 text-paper/70 hover:bg-white/10 hover:text-paper'
                        }`}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Original SVG Connection Triad: Candidate -> Startup -> Founder/Signal */}
              <div className="my-4">
                <svg
                  viewBox="0 0 380 108"
                  role="img"
                  aria-label="Three-Why connection diagram linking your project proof, startup fit, and dated signal"
                  className="h-auto w-full"
                >
                  <defs>
                    <linearGradient id="whyLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#4DB68B" />
                      <stop offset="50%" stopColor="#FAF7F2" stopOpacity="0.6" />
                      <stop offset="100%" stopColor="#EA7154" />
                    </linearGradient>
                  </defs>
                  {/* Connecting Curves */}
                  <path
                    d="M 58 54 C 110 22, 140 22, 190 54 C 240 86, 270 86, 322 54"
                    fill="none"
                    stroke="url(#whyLineGrad)"
                    strokeWidth="1.75"
                    strokeDasharray="4,4"
                  />
                  {/* Node 1: Why You */}
                  <circle cx="58" cy="54" r="18" fill="#1E6B52" fillOpacity="0.28" stroke="#4DB68B" strokeWidth="1.5" />
                  <circle cx="58" cy="54" r="5" fill="#4DB68B" />
                  <text x="58" y="88" textAnchor="middle" className="fill-paper/90 font-mono text-[10px]">
                    WHY YOU
                  </text>

                  {/* Node 2: Why Them */}
                  <circle cx="190" cy="54" r="20" fill="#FAF7F2" fillOpacity="0.1" stroke="#FAF7F2" strokeOpacity="0.6" strokeWidth="1.5" />
                  <circle cx="190" cy="54" r="5.5" fill="#FAF7F2" />
                  <text x="190" y="90" textAnchor="middle" className="fill-paper/90 font-mono text-[10px]">
                    WHY THEM
                  </text>

                  {/* Node 3: Why Now */}
                  <circle cx="322" cy="54" r="18" fill="#C84B31" fillOpacity="0.28" stroke="#EA7154" strokeWidth="1.5" />
                  <circle cx="322" cy="54" r="5" fill="#EA7154" />
                  <text x="322" y="88" textAnchor="middle" className="fill-paper/90 font-mono text-[10px]">
                    WHY NOW
                  </text>
                </svg>
              </div>

              {/* Real Curated Details for Selected Startup */}
              {spotlightStartup && spotlightFounder ? (
                <div className="space-y-3 rounded-xl border border-white/10 bg-black/35 p-4 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <div className="font-serif text-xl text-paper">
                        {spotlightFounder.full_name}
                      </div>
                      <div className="text-xs text-paper/70">
                        {spotlightFounder.role} · {spotlightStartup.name} ({spotlightStartup.city})
                      </div>
                    </div>
                    <span className="rounded-full border border-white/15 px-2.5 py-0.5 font-mono text-[11px] text-paper/80">
                      {spotlightStartup.stage}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-paper/80">
                    <span className="font-semibold text-[#4DB68B]">Fit:</span>{' '}
                    {spotlightStartup.one_liner}
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {spotlightStartup.tech_stack_tags.slice(0, 4).map((t) => (
                      <span
                        key={t}
                        className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[11px] text-paper/80"
                      >
                        {t}
                      </span>
                    ))}
                  </div>

                  {spotlightSignal && (
                    <div className="border-t border-white/10 pt-2.5 text-xs text-paper/85">
                      <span className="font-semibold text-[#EA7154]">
                        Signal
                        {spotlightSignal.source_published_at
                          ? ` (${spotlightSignal.source_published_at})`
                          : ''}
                        :
                      </span>{' '}
                      {spotlightSignal.title}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-white/10 bg-black/30 p-4 text-xs text-paper/75">
                  Upload a resume or pick a sample profile to inspect live founder theses.
                </div>
              )}

              <div className="mt-4 flex items-center justify-between text-xs text-paper/75">
                <span>Real curated data · zero invented facts</span>
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(true)}
                  className="inline-flex items-center gap-1 font-semibold text-[#EA7154] hover:underline"
                >
                  Score this match
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Curated Indian Startups Ticker Strip */}
      {startups.length > 0 && (
        <section aria-label="Curated Indian startups indexed" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs uppercase tracking-[0.16em] text-graphite">
              Curated Indian Startups &amp; Founders ({startups.length})
            </span>
            <Link
              to="/dossiers"
              className="inline-flex items-center gap-1 text-xs font-semibold text-vermilion hover:underline"
            >
              Inspect all research dossiers
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            {startups.map((s) => (
              <Link
                key={s.id}
                to={s.founders[0] ? `/founders/${s.founders[0].id}` : '/dossiers'}
                className="inline-flex items-baseline gap-2 rounded-full border border-rule bg-white px-4 py-1.5 text-sm shadow-sm transition-all hover:-translate-y-0.5 hover:border-ink"
              >
                <span className="font-serif text-base text-ink">{s.name}</span>
                <span className="font-mono text-xs text-graphite">
                  {s.city.split('/')[0].trim()}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Three Deliberate Steps */}
      <section aria-label="How WHYME.NOW works" className="space-y-6">
        <div className="flex flex-col justify-between gap-2 md:flex-row md:items-end">
          <div>
            <div className="font-mono text-xs uppercase tracking-[0.18em] text-vermilion">
              The Workflow
            </div>
            <h2 className="mt-1 font-serif text-3xl font-normal text-ink sm:text-[40px]">
              From your real work to a meaningful <span className="italic">first hello</span>
            </h2>
          </div>
          <p className="max-w-md text-sm text-graphite">
            Built to replace mass cold outreach with transparent research and verified claims.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          <article className="warm-card-glow flex flex-col justify-between rounded-2xl border border-rule p-7 shadow-soft">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-ink font-mono text-xs font-semibold text-paper">
                  01
                </span>
                <FileText className="h-5 w-5 text-graphite" />
              </div>
              <h3 className="mt-5 font-serif text-[26px] font-normal text-ink">Your story</h3>
              <p className="mt-2.5 text-base leading-relaxed text-graphite">
                Upload your resume or enter your background manually. Your shipped projects and
                internships lead — never empty skill checklists.
              </p>
            </div>
            <div className="mt-6 border-t border-rule/80 pt-4 text-xs font-medium text-evidence">
              ✓ Page-level CV parsing without inventing facts
            </div>
          </article>

          <article className="warm-card-glow flex flex-col justify-between rounded-2xl border border-rule p-7 shadow-soft">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-ink font-mono text-xs font-semibold text-paper">
                  02
                </span>
                <Compass className="h-5 w-5 text-graphite" />
              </div>
              <h3 className="mt-5 font-serif text-[26px] font-normal text-ink">
                Find your people
              </h3>
              <p className="mt-2.5 text-base leading-relaxed text-graphite">
                Explore the Signal Field to spot Indian startup founders whose technical work matches
                your proof and who have fresh, dated momentum.
              </p>
            </div>
            <div className="mt-6 border-t border-rule/80 pt-4 text-xs font-medium text-evidence">
              ✓ Transparent fit, contribution &amp; timing scores
            </div>
          </article>

          <article className="warm-card-glow flex flex-col justify-between rounded-2xl border border-rule p-7 shadow-soft">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-vermilion font-mono text-xs font-semibold text-paper">
                  03
                </span>
                <Send className="h-5 w-5 text-vermilion" />
              </div>
              <h3 className="mt-5 font-serif text-[26px] font-normal text-ink">Make your move</h3>
              <p className="mt-2.5 text-base leading-relaxed text-graphite">
                Draft in the Letter Room alongside cited sources. Every number, skill, and hiring
                reference is checked before you copy or export.
              </p>
            </div>
            <div className="mt-6 border-t border-rule/80 pt-4 text-xs font-medium text-evidence">
              ✓ Every sentence bound to an inspectable source
            </div>
          </article>
        </div>
      </section>

      {/* Quiet Editorial Guarantees Band */}
      <section className="rounded-3xl border border-rule bg-cardstock/55 p-7 sm:p-9">
        <div className="grid gap-6 md:grid-cols-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-evidence" />
            <div>
              <h3 className="font-serif text-xl text-ink">Zero guessed founder emails</h3>
              <p className="mt-1 text-sm text-graphite">
                If a founder hasn&apos;t listed an email publicly, we tell you honestly and surface
                verified LinkedIn, X, GitHub, or open role links.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-evidence" />
            <div>
              <h3 className="font-serif text-xl text-ink">Signal freshness decays naturally</h3>
              <p className="mt-1 text-sm text-graphite">
                Old funding announcements fade over time, and undated release notes never masquerade
                as urgent Why Now timing.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-evidence" />
            <div>
              <h3 className="font-serif text-xl text-ink">Human judgment stays in charge</h3>
              <p className="mt-1 text-sm text-graphite">
                Confirm your goals, inspect your links, edit your message freely, and verify every
                citation before reaching out.
              </p>
            </div>
          </div>
        </div>
      </section>

      <DemoPickerModal
        open={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        destination="/field"
      />
    </div>
  );
}
