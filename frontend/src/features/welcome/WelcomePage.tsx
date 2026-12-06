import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Compass,
  FileCheck2,
  FileText,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { DemoPickerModal } from '../../components/DemoPickerModal';
import { useWorkspace } from '../../hooks/useWorkspace';

export function WelcomePage() {
  const { activeCandidate, startups } = useWorkspace();
  const [demoModalOpen, setDemoModalOpen] = useState(false);

  // Pull real curated spotlight from live /api/startups (Sarvam AI first if present)
  const spotlightStartup =
    startups.find((s) => s.slug === 'sarvam-ai') ?? startups[0] ?? null;
  const spotlightFounder = spotlightStartup?.founders[0] ?? null;
  const spotlightSignal =
    spotlightStartup?.signals.find((sig) => Boolean(sig.source_published_at)) ??
    spotlightStartup?.signals[0] ??
    null;

  return (
    <div className="space-y-12 pb-6">
      {/* Full-Width Asymmetric Editorial Hero */}
      <section className="grid gap-10 border-b border-ink/20 pb-12 lg:grid-cols-12 lg:items-stretch lg:gap-12">
        {/* Left 7 Cols: Editorial Headline, Typography Contrast & CTAs */}
        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            <div className="inline-flex items-center gap-2.5 border border-rule bg-cardstock/70 px-3 py-1 font-mono text-xs uppercase tracking-[0.18em] text-vermilion">
              <span className="h-1.5 w-1.5 rounded-full bg-vermilion" />
              WHYME.NOW · Indian Startup Intelligence
            </div>

            <h1 className="mt-6 font-serif text-[42px] font-medium leading-[1.04] tracking-[-0.02em] text-ink sm:text-[58px]">
              Stop searching for openings.
              <span className="mt-1 block font-serif italic font-normal text-vermilion">
                Start finding your people.
              </span>
            </h1>

            <p className="mt-6 max-w-2xl text-lg leading-[1.65] text-graphite sm:text-[20px]">
              Discover founders, find where your skills matter, and start conversations with a
              genuine reason to reach out.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/identity?start=upload"
                className="inline-flex items-center gap-2.5 bg-vermilion px-7 py-4 text-base font-medium text-paper transition-colors hover:bg-ink"
              >
                <Upload className="h-4 w-4" />
                Upload your resume
              </Link>

              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="inline-flex items-center gap-2 border border-ink bg-paper px-7 py-4 text-base font-medium text-ink transition-colors hover:bg-cardstock"
              >
                Explore a demo
                <ArrowRight className="h-4 w-4" />
              </button>

              {activeCandidate && !activeCandidate.is_synthetic_fixture && (
                <Link
                  to="/field"
                  className="text-sm font-medium text-ink underline decoration-vermilion underline-offset-4 hover:text-vermilion"
                >
                  Continue as {activeCandidate.full_name} →
                </Link>
              )}
            </div>
          </div>

          {/* Grounded Editorial Trust Strip */}
          <div className="mt-10 grid grid-cols-1 gap-4 border-t border-rule pt-6 sm:grid-cols-3">
            <div className="flex items-start gap-2.5">
              <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-evidence" />
              <div>
                <div className="text-sm font-semibold text-ink">Verified company news</div>
                <div className="text-xs leading-relaxed text-graphite">
                  Dated launches, releases &amp; listed roles
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-evidence" />
              <div>
                <div className="text-sm font-semibold text-ink">Zero invented claims</div>
                <div className="text-xs leading-relaxed text-graphite">
                  Every draft sentence traces to your proof
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-vermilion" />
              <div>
                <div className="text-sm font-semibold text-ink">Three proofs first</div>
                <div className="text-xs leading-relaxed text-graphite">
                  Why them, why you, and why this week
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right 5 Cols: Field Notebook Live Research Card Preview */}
        <div className="notebook-rule-bg flex flex-col justify-between border border-ink/25 bg-cardstock/55 p-6 sm:p-7 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between border-b border-rule pb-3">
              <span className="font-mono text-xs uppercase tracking-widest text-graphite">
                Inside a Founder Brief
              </span>
              <span className="border border-evidence/40 bg-evidence/10 px-2.5 py-0.5 font-mono text-xs text-evidence">
                Live Curated Record
              </span>
            </div>

            {spotlightStartup && spotlightFounder ? (
              <div className="mt-5 space-y-4">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-serif text-[26px] font-medium leading-tight text-ink">
                      {spotlightFounder.full_name}
                    </h2>
                    <span className="font-mono text-xs text-vermilion">
                      {spotlightStartup.stage}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-graphite">
                    {spotlightFounder.role} ·{' '}
                    <strong className="font-medium text-ink">{spotlightStartup.name}</strong> (
                    {spotlightStartup.city})
                  </p>
                </div>

                <div className="space-y-3 border border-rule bg-paper p-4 text-sm">
                  <div>
                    <div className="font-mono text-xs uppercase tracking-wider text-vermilion">
                      01 · Why them
                    </div>
                    <p className="mt-1 leading-relaxed text-ink/90">
                      {spotlightStartup.one_liner}
                    </p>
                  </div>

                  <div className="border-t border-rule/70 pt-3">
                    <div className="font-mono text-xs uppercase tracking-wider text-evidence">
                      02 · Why you
                    </div>
                    <p className="mt-1 leading-relaxed text-ink/90">
                      Matches candidates who have built with{' '}
                      <span className="font-medium text-ink">
                        {spotlightStartup.tech_stack_tags.slice(0, 4).join(', ')}
                      </span>
                      .
                    </p>
                  </div>

                  {spotlightSignal && (
                    <div className="border-t border-rule/70 pt-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs uppercase tracking-wider text-ink">
                          03 · Why now
                        </span>
                        {spotlightSignal.source_published_at && (
                          <span className="font-mono text-xs text-graphite">
                            {spotlightSignal.source_published_at}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 leading-relaxed text-ink/90">{spotlightSignal.title}</p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-5 border border-rule bg-paper p-5 text-sm text-graphite">
                Upload a resume or explore a sample profile to inspect live founder briefs,
                matching scores, and source-grounded outreach drafts.
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4 text-xs">
            <span className="font-serif italic text-sm text-graphite">
              &ldquo;Three proofs before the first hello.&rdquo;
            </span>
            <button
              type="button"
              onClick={() => setDemoModalOpen(true)}
              className="inline-flex items-center gap-1 font-medium text-vermilion hover:underline"
            >
              See it scored in action
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Curated Indian Startups Directory Strip */}
      {startups.length > 0 && (
        <section aria-label="Curated startups in workspace" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs uppercase tracking-[0.16em] text-graphite">
              Curated Indian Startups Indexed ({startups.length})
            </span>
            <Link
              to="/dossiers"
              className="inline-flex items-center gap-1 text-xs font-medium text-vermilion hover:underline"
            >
              Browse research dossiers
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="flex flex-wrap gap-2">
            {startups.map((s) => (
              <Link
                key={s.id}
                to={s.founders[0] ? `/founders/${s.founders[0].id}` : '/dossiers'}
                className="inline-flex items-baseline gap-2 border border-rule bg-cardstock/55 px-3.5 py-2 text-sm transition-colors hover:border-ink hover:bg-cardstock"
              >
                <span className="font-serif font-medium text-ink">{s.name}</span>
                <span className="font-mono text-xs text-graphite">{s.city.split('/')[0].trim()}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Three Visual Workflow Steps — Full Grid Width */}
      <section aria-label="How WHYME.NOW works" className="space-y-5 border-t border-rule pt-10">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <h2 className="font-serif text-[28px] font-medium tracking-tight text-ink sm:text-[32px]">
            How it works, in three deliberate steps
          </h2>
          <span className="font-serif italic text-base text-graphite">
            Built for thoughtful engineers, not mass cold-email blasts.
          </span>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          <article className="flex flex-col justify-between border border-rule bg-paper p-7">
            <div>
              <div className="flex items-center justify-between border-b border-rule/80 pb-3">
                <span className="font-mono text-xs font-semibold tracking-widest text-vermilion">
                  01 — YOUR STORY
                </span>
                <FileText className="h-5 w-5 text-graphite" />
              </div>
              <h3 className="mt-5 font-serif text-2xl font-medium text-ink">
                Show what you&apos;ve built
              </h3>
              <p className="mt-3 text-base leading-relaxed text-graphite">
                Upload your experience and identify what you can contribute.
              </p>
            </div>
            <div className="mt-6 border-t border-rule/80 pt-4 text-xs text-graphite">
              Your real projects and internships outweigh generic skill buzzwords.
            </div>
          </article>

          <article className="flex flex-col justify-between border border-rule bg-paper p-7">
            <div>
              <div className="flex items-center justify-between border-b border-rule/80 pb-3">
                <span className="font-mono text-xs font-semibold tracking-widest text-vermilion">
                  02 — FIND YOUR PEOPLE
                </span>
                <Compass className="h-5 w-5 text-graphite" />
              </div>
              <h3 className="mt-5 font-serif text-2xl font-medium text-ink">
                Spot timely alignment
              </h3>
              <p className="mt-3 text-base leading-relaxed text-graphite">
                Discover Indian startup founders whose work connects with your background.
              </p>
            </div>
            <div className="mt-6 border-t border-rule/80 pt-4 text-xs text-graphite">
              See both who fits best and which companies have fresh dated momentum.
            </div>
          </article>

          <article className="flex flex-col justify-between border border-rule bg-paper p-7">
            <div>
              <div className="flex items-center justify-between border-b border-rule/80 pb-3">
                <span className="font-mono text-xs font-semibold tracking-widest text-vermilion">
                  03 — MAKE YOUR MOVE
                </span>
                <Send className="h-5 w-5 text-graphite" />
              </div>
              <h3 className="mt-5 font-serif text-2xl font-medium text-ink">
                Write with real proof
              </h3>
              <p className="mt-3 text-base leading-relaxed text-graphite">
                Understand why to reach out and prepare a thoughtful, evidence-backed introduction.
              </p>
            </div>
            <div className="mt-6 border-t border-rule/80 pt-4 text-xs text-graphite">
              Every line in your note is anchored to verified projects and public sources.
            </div>
          </article>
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
