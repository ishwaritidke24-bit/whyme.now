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
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[1px]"
    >
      <div className="relative w-full max-w-2xl border border-ink/25 bg-paper p-6 shadow-xl sm:p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sample profile picker"
          className="absolute right-5 top-5 p-1 text-graphite hover:text-ink"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-vermilion">
          <Sparkles className="h-3.5 w-3.5" />
          Interactive Demo
        </div>
        <h2
          id="demo-picker-title"
          className="mt-2 font-serif text-2xl font-medium text-ink sm:text-[28px]"
        >
          Choose a sample background to explore
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-graphite sm:text-base">
          These synthetic sample profiles let you explore real founder matching, reasoning, and
          outreach drafting immediately without uploading a PDF.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            disabled={loadingKey !== null}
            onClick={() => void handleChoose('A')}
            className="group flex flex-col justify-between border border-rule bg-cardstock/70 p-5 text-left transition-colors hover:border-ink hover:bg-cardstock disabled:opacity-50"
          >
            <div>
              <div className="font-mono text-xs uppercase tracking-wider text-vermilion">
                Sample Profile A
              </div>
              <div className="mt-1.5 font-serif text-xl font-medium text-ink">
                Aarav Kulkarni
              </div>
              <p className="mt-1 text-sm text-graphite">
                Backend &amp; Applied ML Engineer
              </p>
              <p className="mt-3 text-sm leading-relaxed text-ink/85">
                Built a quantized LLM inference proxy (Python, FastAPI, vLLM) and ClickHouse
                telemetry pipelines. Strong fit for AI infrastructure teams.
              </p>
            </div>
            <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-vermilion group-hover:underline">
              {loadingKey === 'A' ? 'Loading Aarav…' : 'Explore as Aarav'}
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            disabled={loadingKey !== null}
            onClick={() => void handleChoose('B')}
            className="group flex flex-col justify-between border border-rule bg-cardstock/70 p-5 text-left transition-colors hover:border-ink hover:bg-cardstock disabled:opacity-50"
          >
            <div>
              <div className="font-mono text-xs uppercase tracking-wider text-vermilion">
                Sample Profile B
              </div>
              <div className="mt-1.5 font-serif text-xl font-medium text-ink">
                Diya Nair
              </div>
              <p className="mt-1 text-sm text-graphite">
                Full-Stack &amp; Product Frontend Engineer
              </p>
              <p className="mt-3 text-sm leading-relaxed text-ink/85">
                Created an OpenAPI client workspace debugger (React, TypeScript, Vue) and fintech
                checkout reliability tools. Strong fit for developer tools &amp; SaaS teams.
              </p>
            </div>
            <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-vermilion group-hover:underline">
              {loadingKey === 'B' ? 'Loading Diya…' : 'Explore as Diya'}
              <ArrowRight className="h-4 w-4" />
            </div>
          </button>
        </div>

        {/* Optional advanced sparse fixture tucked cleanly behind disclosure */}
        <div className="mt-6 border-t border-rule pt-4">
          <button
            type="button"
            onClick={() => setShowAdvancedC((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-graphite hover:text-ink"
          >
            {showAdvancedC ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            Optional advanced demo: see how WHYME.NOW handles sparse profiles
          </button>

          {showAdvancedC && (
            <div className="mt-3 flex flex-col justify-between gap-3 border border-rule bg-cardstock/40 p-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-medium text-ink">
                  Sample Profile C — Rohan Verma (Sparse Undergraduate Profile)
                </div>
                <p className="mt-0.5 text-xs text-graphite">
                  Shows how missing shipped projects and unspecified goals produce transparent
                  warnings instead of inflated scores.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingKey !== null}
                onClick={() => void handleChoose('C')}
                className="shrink-0 border border-ink px-3.5 py-2 text-xs font-medium text-ink hover:bg-ink hover:text-paper disabled:opacity-50"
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
