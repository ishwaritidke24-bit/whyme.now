import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { EmailReadinessStatus, ResearchStatus } from '../types/api';

const RESEARCH_STATUS_META: Record<
  ResearchStatus,
  { label: string; className: string }
> = {
  thesis_supported: {
    label: 'Thesis Supported',
    className: 'border-evidence/40 bg-evidence/10 text-evidence',
  },
  incomplete_evidence: {
    label: 'Incomplete Evidence',
    className: 'border-ochre/40 bg-ochre/10 text-ochre',
  },
  signal_stale_warning: {
    label: 'Stale Signal',
    className: 'border-vermilion/40 bg-vermilion/10 text-vermilion',
  },
  discoverable: {
    label: 'Discoverable',
    className: 'border-rule bg-cardstock text-graphite',
  },
};

export function ResearchStatusBadge({ status }: { status: ResearchStatus }) {
  const meta = RESEARCH_STATUS_META[status] ?? RESEARCH_STATUS_META.discoverable;
  return (
    <span
      className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider ${meta.className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {meta.label}
    </span>
  );
}

const EVIDENCE_LABELS: Record<string, { label: string; className: string }> = {
  externally_corroborated: {
    label: 'Externally Corroborated',
    className: 'border-evidence/45 bg-evidence/10 text-evidence',
  },
  source_reviewed: {
    label: 'Source Reviewed',
    className: 'border-evidence/45 bg-evidence/10 text-evidence',
  },
  publicly_sourced: {
    label: 'Publicly Sourced',
    className: 'border-ink/25 bg-cardstock text-ink',
  },
  candidate_confirmed: {
    label: 'Candidate Confirmed (Self-Reported)',
    className: 'border-ochre/45 bg-ochre/10 text-ochre',
  },
  candidate_provided: {
    label: 'Candidate Provided (Unreviewed)',
    className: 'border-rule bg-paper text-graphite',
  },
};

export function EvidenceClassificationPill({ status }: { status: string }) {
  const meta = EVIDENCE_LABELS[status] ?? {
    label: status.replace(/_/g, ' '),
    className: 'border-rule bg-cardstock text-graphite',
  };
  return (
    <span
      className={`inline-flex items-center border px-2 py-0.5 font-mono text-[11px] ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

const EMAIL_READINESS_META: Record<
  EmailReadinessStatus,
  { label: string; className: string }
> = {
  ready_for_candidate_test_send: {
    label: 'Ready for Candidate Test Send',
    className: 'border-evidence/50 bg-evidence/10 text-evidence',
  },
  review_required: {
    label: 'Human Review Required',
    className: 'border-ochre/50 bg-ochre/10 text-ochre',
  },
  draft_only: {
    label: 'Draft Only (Gated)',
    className: 'border-vermilion/45 bg-vermilion/10 text-vermilion',
  },
};

export function EmailReadinessBadge({ status }: { status: EmailReadinessStatus }) {
  const meta = EMAIL_READINESS_META[status] ?? EMAIL_READINESS_META.draft_only;
  return (
    <span
      className={`inline-flex items-center gap-1.5 border px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider ${meta.className}`}
    >
      {status === 'ready_for_candidate_test_send' ? (
        <CheckCircle2 className="h-3.5 w-3.5" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5" />
      )}
      {meta.label}
    </span>
  );
}

const WARNING_DESCRIPTIONS: Record<string, string> = {
  NO_FOUNDER_EMAIL_ON_RECORD: 'No public founder email',
  EMAIL_OWNERSHIP_UNCONFIRMED: 'Email ownership unconfirmed',
  NO_EXPLICIT_HIRING_SOURCE: 'No hiring source (conversation signal only)',
  NO_DATED_WHY_NOW_SIGNAL: 'No dated Why Now signal',
  UNDATED_SIGNAL_EXCLUDED: 'Undated signal excluded from Why Now',
  STALE_SIGNAL_WARNING: 'Latest signal is older than 90 days',
  FUTURE_SIGNAL_DATE_EXCLUDED: 'Future-dated signal excluded',
  NO_CONCRETE_SHIPPED_PROOF: 'No shipped project/experience proof',
  MISSING_CANDIDATE_INTERESTS: 'Candidate interests missing',
  MISSING_GOAL_CONTEXT: 'Candidate goals missing',
};

export function WarningChip({ code }: { code: string }) {
  const label = WARNING_DESCRIPTIONS[code] ?? code.replace(/_/g, ' ');
  return (
    <span
      title={code}
      className="inline-flex items-center gap-1 border border-ochre/35 bg-ochre/5 px-2 py-0.5 font-mono text-[11px] text-ochre"
    >
      <Info className="h-3 w-3 shrink-0" />
      {label}
    </span>
  );
}

export function FounderInitialsMonogram({
  name,
  size = 'md',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const cleanParts = name
    .replace(/^(Dr\.|Mr\.|Ms\.|Prof\.)\s+/i, '')
    .trim()
    .split(/\s+/);
  const initials =
    cleanParts.length >= 2
      ? `${cleanParts[0][0]}${cleanParts[cleanParts.length - 1][0]}`.toUpperCase()
      : (cleanParts[0]?.slice(0, 2) ?? 'FN').toUpperCase();

  const sizeClass =
    size === 'lg'
      ? 'h-14 w-14 text-xl'
      : size === 'sm'
        ? 'h-8 w-8 text-xs'
        : 'h-11 w-11 text-sm';

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center border border-ink/30 bg-cardstock font-serif font-semibold tracking-wider text-ink`}
    >
      {initials}
    </div>
  );
}

export function ErrorBanner({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mb-4 flex items-start justify-between gap-3 border border-vermilion bg-vermilion/10 px-4 py-3 text-sm text-vermilion"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="text-vermilion hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading research data">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-16 animate-pulse border border-rule bg-cardstock/70"
        />
      ))}
    </div>
  );
}
