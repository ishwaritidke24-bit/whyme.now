import { useState } from 'react';
import { ArrowRight, Compass, FileText, Send, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DemoPickerModal } from '../../components/DemoPickerModal';
import { useWorkspace } from '../../hooks/useWorkspace';

export function WelcomePage() {
  const { activeCandidate } = useWorkspace();
  const [demoModalOpen, setDemoModalOpen] = useState(false);

  return (
    <div className="py-4 sm:py-8">
      {/* Editorial Hero */}
      <section className="mx-auto max-w-4xl border-b border-rule pb-14 sm:pb-16">
        <div className="font-mono text-xs uppercase tracking-[0.2em] text-vermilion">
          WHYME.NOW · Founder Discovery for Builders
        </div>

        <h1 className="mt-5 font-serif text-[38px] font-medium leading-[1.08] tracking-tight text-ink sm:text-[52px]">
          Stop searching for openings.
          <br />
          Start finding your people.
        </h1>

        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-graphite sm:text-xl">
          Discover founders, find where your skills matter, and start conversations with a genuine
          reason to reach out.
        </p>

        <div className="mt-9 flex flex-wrap items-center gap-4">
          <Link
            to="/identity?start=upload"
            className="inline-flex items-center gap-2.5 bg-vermilion px-6 py-3.5 text-base font-medium text-paper transition-colors hover:bg-ink"
          >
            <Upload className="h-4 w-4" />
            Upload your resume
          </Link>

          <button
            type="button"
            onClick={() => setDemoModalOpen(true)}
            className="inline-flex items-center gap-2 border border-ink bg-paper px-6 py-3.5 text-base font-medium text-ink transition-colors hover:bg-cardstock"
          >
            Explore a demo
            <ArrowRight className="h-4 w-4" />
          </button>

          {activeCandidate && !activeCandidate.is_synthetic_fixture && (
            <Link
              to="/field"
              className="ml-1 text-sm font-medium text-graphite underline underline-offset-4 hover:text-ink"
            >
              Continue as {activeCandidate.full_name} →
            </Link>
          )}
        </div>
      </section>

      {/* Three Visual Workflow Steps */}
      <section aria-label="How WHYME.NOW works" className="mx-auto mt-12 max-w-5xl sm:mt-14">
        <div className="grid gap-6 md:grid-cols-3 md:gap-8">
          <article className="flex flex-col justify-between border border-rule bg-cardstock/45 p-7">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-medium tracking-widest text-vermilion">
                  01 — YOUR STORY
                </span>
                <FileText className="h-5 w-5 text-graphite" />
              </div>
              <h2 className="mt-4 font-serif text-2xl font-medium text-ink">
                Show what you&apos;ve built
              </h2>
              <p className="mt-3 text-base leading-relaxed text-graphite">
                Upload your experience and identify what you can contribute.
              </p>
            </div>
            <div className="mt-6 border-t border-rule/80 pt-4 text-xs text-graphite">
              Your real projects and work come first — never just buzzwords.
            </div>
          </article>

          <article className="flex flex-col justify-between border border-rule bg-cardstock/45 p-7">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-medium tracking-widest text-vermilion">
                  02 — FIND YOUR PEOPLE
                </span>
                <Compass className="h-5 w-5 text-graphite" />
              </div>
              <h2 className="mt-4 font-serif text-2xl font-medium text-ink">
                Spot timely alignment
              </h2>
              <p className="mt-3 text-base leading-relaxed text-graphite">
                Discover Indian startup founders whose work connects with your background.
              </p>
            </div>
            <div className="mt-6 border-t border-rule/80 pt-4 text-xs text-graphite">
              Every match comes with a plain explanation of fit and recent company news.
            </div>
          </article>

          <article className="flex flex-col justify-between border border-rule bg-cardstock/45 p-7">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-medium tracking-widest text-vermilion">
                  03 — MAKE YOUR MOVE
                </span>
                <Send className="h-5 w-5 text-graphite" />
              </div>
              <h2 className="mt-4 font-serif text-2xl font-medium text-ink">
                Write with real proof
              </h2>
              <p className="mt-3 text-base leading-relaxed text-graphite">
                Understand why to reach out and prepare a thoughtful, evidence-backed introduction.
              </p>
            </div>
            <div className="mt-6 border-t border-rule/80 pt-4 text-xs text-graphite">
              Every sentence stays grounded in your real work and cited sources.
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
