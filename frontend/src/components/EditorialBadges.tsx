import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { EmailReadinessStatus, ResearchStatus } from '../types/api';

const RESEARCH_STATUS_META: Record<
  ResearchStatus,
  { label: string; className: string }
> = {
  thesis_supported: {
    label: 'Strong match',
    className: 'border-evidence/25 bg-evidence/10 text-evidence',
  },
  incomplete_evidence: {
    label: 'Needs details',
    className: 'border-ochre/25 bg-ochre/10 text-ochre',
  },
  signal_stale_warning: {
    label: 'Older update',
    className: 'border-vermilion/25 bg-vermilion/10 text-vermilion',
  },
  discoverable: {
    label: 'Light match',
    className: 'border-rule bg-cardstock text-graphite',
  },
};

export function ResearchStatusBadge({ status }: { status: ResearchStatus }) {
  const meta = RESEARCH_STATUS_META[status] ?? RESEARCH_STATUS_META.discoverable;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-xs font-medium ${meta.className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {meta.label}
    </span>
  );
}

const EVIDENCE_LABELS: Record<string, { label: string; className: string }> = {
  externally_corroborated: {
    label: 'Verified link',
    className: 'border-evidence/30 bg-evidence/10 text-evidence',
  },
  source_reviewed: {
    label: 'Source checked',
    className: 'border-evidence/30 bg-evidence/10 text-evidence',
  },
  publicly_sourced: {
    label: 'Public source',
    className: 'border-ink/15 bg-cardstock text-ink',
  },
  candidate_confirmed: {
    label: 'Confirmed',
    className: 'border-evidence/30 bg-evidence/5 text-evidence',
  },
  candidate_provided: {
    label: 'Needs review',
    className: 'border-ochre/30 bg-ochre/10 text-ochre',
  },
};

export function EvidenceClassificationPill({ status }: { status: string }) {
  const meta = EVIDENCE_LABELS[status] ?? {
    label: status.replace(/_/g, ' '),
    className: 'border-rule bg-cardstock text-graphite',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-sans text-xs font-medium ${meta.className}`}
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
    label: 'Ready for test email',
    className: 'border-evidence/35 bg-evidence/10 text-evidence',
  },
  review_required: {
    label: 'Needs review',
    className: 'border-ochre/35 bg-ochre/10 text-ochre',
  },
  draft_only: {
    label: 'Ready to copy',
    className: 'border-rule bg-white text-ink',
  },
};

export function EmailReadinessBadge({ status }: { status: EmailReadinessStatus }) {
  const meta = EMAIL_READINESS_META[status] ?? EMAIL_READINESS_META.draft_only;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-xs font-medium ${meta.className}`}
    >
      {status === 'ready_for_candidate_test_send' ? (
        <CheckCircle2 className="h-3.5 w-3.5 text-evidence" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5 text-ochre" />
      )}
      {meta.label}
    </span>
  );
}

export function formatDiscoveryProvider(provider?: string | null): string {
  if (!provider) return 'Public web sources';
  if (provider === 'apollo_api') return 'Apollo API';
  if (provider === 'public_web_research' || provider === 'public_web_discovery') {
    return 'Public web source';
  }
  return provider.replace(/_/g, ' ');
}

export function EmailDiscoveryBadge({
  discoveryStatus,
  email,
  searching = false,
}: {
  discoveryStatus?: string;
  email?: string | null;
  searching?: boolean;
}) {
  if (searching) {
    return (
      <span className="inline-flex items-center rounded-full border border-vermilion/30 bg-vermilion/10 px-2.5 py-0.5 font-sans text-xs font-medium text-vermilion">
        Searching…
      </span>
    );
  }
  const normalized = (discoveryStatus || (email ? 'found' : 'not_searched')).toLowerCase();
  if (normalized === 'found' || Boolean(email)) {
    return (
      <span className="inline-flex items-center rounded-full border border-evidence/30 bg-evidence/10 px-2.5 py-0.5 font-sans text-xs font-medium text-evidence">
        Email found
      </span>
    );
  }
  if (normalized === 'not_found') {
    return (
      <span className="inline-flex items-center rounded-full border border-rule bg-cardstock px-2.5 py-0.5 font-sans text-xs font-medium text-graphite">
        No public email found
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-rule bg-white px-2.5 py-0.5 font-sans text-xs font-medium text-graphite">
      Not searched
    </span>
  );
}

export function getEmailActionabilityIndicator(founder: {
  email?: string | null;
  email_publicly_listed?: boolean;
  email_discovery_status?: string;
  email_verification_status?: string;
  email_deliverability_checked?: string;
}): { label: string; className: string } {
  const hasEmail = Boolean(founder.email && founder.email_publicly_listed);
  if (hasEmail) {
    const ver = (founder.email_verification_status || '').toLowerCase();
    if (ver === 'safe' || founder.email_deliverability_checked === 'mx_valid') {
      return {
        label: 'Email verified safe',
        className: 'border-evidence/30 bg-evidence/10 text-evidence',
      };
    }
    if (ver === 'catch_all' || founder.email_deliverability_checked === 'smtp_inconclusive') {
      return {
        label: 'Catch-all / unconfirmed',
        className: 'border-ochre/30 bg-ochre/10 text-ochre',
      };
    }
    if (ver === 'invalid' || founder.email_deliverability_checked === 'invalid') {
      return {
        label: 'Invalid email',
        className: 'border-vermilion/30 bg-vermilion/10 text-vermilion',
      };
    }
    if (ver === 'risky') {
      return {
        label: 'Risky email',
        className: 'border-ochre/30 bg-ochre/10 text-ochre',
      };
    }
    return {
      label: 'Founder email available',
      className: 'border-evidence/25 bg-paper text-evidence',
    };
  }
  if (founder.email_discovery_status === 'not_found') {
    return {
      label: 'No public email found',
      className: 'border-rule bg-cardstock text-graphite',
    };
  }
  return {
    label: 'Not yet discovered',
    className: 'border-rule bg-white text-graphite',
  };
}

export function EmailActionabilityBadge({
  founder,
}: {
  founder: {
    email?: string | null;
    email_publicly_listed?: boolean;
    email_discovery_status?: string;
    email_verification_status?: string;
    email_deliverability_checked?: string;
  };
  labelOverride?: string;
}) {
  const meta = getEmailActionabilityIndicator(founder);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-sans text-[11px] font-medium ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}


export function getFounderVerificationLabel(
  status?: string,
  deliverabilityChecked?: string,
  email?: string | null,
): { code: 'safe' | 'catch_all' | 'risky' | 'invalid' | 'unknown' | 'not_found'; label: string; className: string } {
  if (!email) {
    return {
      code: 'unknown',
      label: 'Unchecked',
      className: 'border-rule bg-cardstock text-graphite',
    };
  }
  const normalized = (status || '').toLowerCase();
  if (normalized === 'safe' || (!normalized && deliverabilityChecked === 'mx_valid')) {
    return {
      code: 'safe',
      label: 'Safe',
      className: 'border-evidence/30 bg-evidence/10 text-evidence',
    };
  }
  if (normalized === 'catch_all' || (!normalized && deliverabilityChecked === 'smtp_inconclusive')) {
    return {
      code: 'catch_all',
      label: 'Catch-all (unconfirmed)',
      className: 'border-ochre/30 bg-ochre/10 text-ochre',
    };
  }
  if (normalized === 'risky') {
    return {
      code: 'risky',
      label: 'Risky',
      className: 'border-ochre/30 bg-ochre/10 text-ochre',
    };
  }
  if (normalized === 'invalid' || deliverabilityChecked === 'invalid') {
    return {
      code: 'invalid',
      label: 'Invalid',
      className: 'border-vermilion/30 bg-vermilion/10 text-vermilion',
    };
  }
  return {
    code: 'unknown',
    label: 'Unknown',
    className: 'border-rule bg-cardstock text-ink',
  };
}

export function EmailVerificationBadge({
  status,
  deliverabilityChecked,
  email,
  score,
}: {
  status?: string;
  deliverabilityChecked?: string;
  email?: string | null;
  score?: number | null;
}) {
  if (!email) {
    return null;
  }
  const meta = getFounderVerificationLabel(status, deliverabilityChecked, email);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-sans text-xs font-medium ${meta.className}`}
    >
      <span>{meta.label}</span>
      {typeof score === 'number' && (
        <span className="font-mono text-[10px] opacity-80">· {score}</span>
      )}
    </span>
  );
}

const WARNING_DESCRIPTIONS: Record<string, string> = {
  NO_FOUNDER_EMAIL_ON_RECORD: 'No public founder email listed',
  EMAIL_OWNERSHIP_UNCONFIRMED: 'Email ownership unconfirmed',
  NO_EXPLICIT_HIRING_SOURCE: 'Conversation opportunity (no open role listed)',
  NO_DATED_WHY_NOW_SIGNAL: 'No dated recent signal',
  UNDATED_SIGNAL_EXCLUDED: 'Undated update excluded from timing score',
  STALE_SIGNAL_WARNING: 'Latest dated update is over 90 days old',
  FUTURE_SIGNAL_DATE_EXCLUDED: 'Future-dated item excluded',
  NO_CONCRETE_SHIPPED_PROOF: 'Add a matching project or role to strengthen this match',
  MISSING_CANDIDATE_INTERESTS: 'Add your interests in My Profile to personalize',
  MISSING_GOAL_CONTEXT: 'Add your career goals in My Profile',
};

export function WarningChip({ code }: { code: string }) {
  const label = WARNING_DESCRIPTIONS[code] ?? code.replace(/_/g, ' ');
  return (
    <span
      title={code}
      className="inline-flex items-center gap-1.5 rounded-full border border-ochre/25 bg-ochre/5 px-2.5 py-0.5 font-sans text-xs text-ochre"
    >
      <Info className="h-3.5 w-3.5 shrink-0" />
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
      ? 'h-16 w-16 text-2xl rounded-2xl'
      : size === 'sm'
        ? 'h-9 w-9 text-xs rounded-xl'
        : 'h-12 w-12 text-base rounded-2xl';

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center border border-ink/15 bg-cardstock font-serif font-normal tracking-wide text-ink`}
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
      className="mb-6 flex items-start justify-between gap-3 rounded-2xl border border-vermilion/40 bg-vermilion/10 px-4 py-3 text-sm text-vermilion"
    >
      <div className="flex items-start gap-2.5">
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
    <div className="space-y-4" aria-busy="true" aria-label="Loading research workspace">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-20 animate-pulse rounded-2xl border border-rule bg-cardstock/70"
        />
      ))}
    </div>
  );
}
