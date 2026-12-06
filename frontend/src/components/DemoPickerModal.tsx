import { useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Sparkles, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../hooks/useWorkspace';

interface DemoPickerModalProps {
  open: boolean;
  onClose: () => void;
  destination?: '/field' | '/identity';
}

export function DemoPickerModal({
  open,
  onClose,
  destination = '/field',
}: DemoPickerModalProps) {
  const { selectDemoFixture } = useWorkspace();
  const navigate = useNavigate();
  const [loadingKey, setLoadingKey] = useState<'A' | 'B' | 'C' | null>(null);
  const [showAdvancedC, setShowAdvancedC] = useState(false);

  if (!open) return null;

  const handleChoose = async (key: 'A' | 'B' | 'C') => {
    setLoadingKey(key);
    try {
      const selected = await selectDemoFixture(key);
      if (selected) {
        onClose();
        navigate(destination);
      }
    } finally {
      setLoadingKey(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-picker-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/60 p-4 backdrop-blur-sm"
    >
      <div className="animate-rise relative w-full max-w-2xl rounded-3xl border border-rule bg-paper p-6 shadow-elevated sm:p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sample profile picker"
          className="absolute right-5 top-5 rounded-full p-2 text-graphite transition-colors hover:bg-cardstock hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="inline-flex items-center gap-2 rounded-full bg-vermilion/10 px-3 py-1 text-xs font-semibold text-vermilion">
          <Sparkles className="h-3.5 w-3.5" />
          Interactive Demo
        </div>
        <h2
          id="demo-picker-title"
          className="mt-3 font-serif text-3xl font-normal text-ink sm:text-4xl"
        >
          Choose a sample background to explore
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-graphite sm:text-base">
          Explore live founder matches, signal timelines, and fact-checked introductions immediately
          using realistic sample candidate data.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            disabled={loadingKey !== null}
            onClick={() => void handleChoose('A')}
            className="group flex flex-col justify-between rounded-2xl border border-rule bg-white p-5 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-vermilion disabled:opacity-50"
          >
            <div>
              <div className="font-mono text-xs uppercase tracking-wider text-vermilion">
                Sample Profile A
              </div>
              <div className="mt-1.5 font-serif text-2xl text-ink">Aarav Kulkarni</div>
              <p className="mt-0.5 text-sm font-medium text-graphite">
                Backend &amp; Applied ML Engineer
              </p>
              <p className="mt-3 text-sm leading-relaxed text-ink/80">
                Built a quantized LLM inference proxy (Python, FastAPI, vLLM) and ClickHouse
                telemetry pipelines. Strong match for AI infrastructure startups.
              </p>
            </div>
            <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-vermilion group-hover:gap-2.5 transition-all">
              {loadingKey === 'A' ? 'Loading Aarav…' : 'Explore as Aarav'}
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            disabled={loadingKey !== null}
            onClick={() => void handleChoose('B')}
            className="group flex flex-col justify-between rounded-2xl border border-rule bg-white p-5 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-vermilion disabled:opacity-50"
          >
            <div>
              <div className="font-mono text-xs uppercase tracking-wider text-vermilion">
                Sample Profile B
              </div>
              <div className="mt-1.5 font-serif text-2xl text-ink">Diya Nair</div>
              <p className="mt-0.5 text-sm font-medium text-graphite">
                Full-Stack &amp; Product Frontend Engineer
              </p>
              <p className="mt-3 text-sm leading-relaxed text-ink/80">
                Created an OpenAPI client workspace debugger (React, TypeScript, Vue) and fintech
                checkout tools. Strong match for developer-tool teams.
              </p>
            </div>
            <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-vermilion group-hover:gap-2.5 transition-all">
              {loadingKey === 'B' ? 'Loading Diya…' : 'Explore as Diya'}
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>
        </div>

        <div className="mt-6 border-t border-rule pt-4">
          <button
            type="button"
            onClick={() => setShowAdvancedC((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-graphite hover:text-ink"
          >
            {showAdvancedC ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            Optional advanced demo: see how sparse profiles are handled honestly
          </button>

          {showAdvancedC && (
            <div className="mt-3 flex flex-col justify-between gap-3 rounded-2xl border border-rule bg-cardstock/50 p-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-semibold text-ink">
                  Sample Profile C — Rohan Verma (Sparse Undergraduate)
                </div>
                <p className="mt-0.5 text-xs text-graphite">
                  Demonstrates honest missing-evidence warnings without inflated scores.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingKey !== null}
                onClick={() => void handleChoose('C')}
                className="shrink-0 rounded-full border border-ink px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-ink hover:text-paper disabled:opacity-50"
              >
                {loadingKey === 'C' ? 'Loading…' : 'Try Sparse Demo'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
