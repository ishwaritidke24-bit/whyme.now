import type { CandidateProfile, HiringStatus, StartupSummary } from '../types/api';

export interface ConciseHiringRole {
  title: string;
  location: string;
  applyUrl: string;
  jobUrl: string;
  checkedAt?: string;
  workArrangement?: string;
  experienceRequirements?: string;
  requiredSkills: string[];
  fitNote?: string;
  matchedSkills?: string[];
  locationMatch?: boolean;
}

export interface StartupHiringDisplay {
  status: HiringStatus;
  roles: ConciseHiringRole[];
  generalInviteUrl: string | null;
}

/**
 * Derive concise, source-verified hiring info for Discover without ever
 * manufacturing openings or conflating general resume invites with open jobs.
 * Excludes closed/removed or unverified external listings.
 */
export function getStartupHiringDisplay(startup: StartupSummary): StartupHiringDisplay {
  const activeRecords = startup.hiring_role_records.filter((r) => {
    const recStatus = (r.hiring_status ?? 'open_verified').toLowerCase();
    return recStatus !== 'closed_or_removed' && recStatus !== 'unverified_external_listing';
  });

  const status: HiringStatus =
    startup.hiring_status ??
    (startup.is_explicitly_hiring &&
    (activeRecords.length > 0 || startup.listed_hiring_roles.length > 0)
      ? 'open_verified'
      : !startup.is_explicitly_hiring && startup.hiring_source_url
        ? 'general_application_invited'
        : 'no_verified_opening');

  if (status === 'open_verified' && activeRecords.length > 0) {
    return {
      status,
      roles: activeRecords.map((r) => ({
        title: r.job_title ?? r.title,
        location: r.job_location ?? r.location,
        applyUrl: r.application_url ?? r.job_url ?? r.source_url,
        jobUrl: r.job_url ?? r.source_url,
        checkedAt: r.hiring_checked_at ?? r.captured_at ?? startup.hiring_captured_at ?? undefined,
        workArrangement: r.work_arrangement,
        experienceRequirements: r.experience_requirements,
        requiredSkills: r.required_skills ?? [],
        fitNote: r.candidate_fit_note,
      })),
      generalInviteUrl: null,
    };
  }

  if (status === 'open_verified' && startup.listed_hiring_roles.length > 0) {
    const fallbackUrl = startup.hiring_source_url ?? startup.careers_url ?? startup.website_url;
    return {
      status,
      roles: startup.listed_hiring_roles.map((title) => ({
        title,
        location: startup.city,
        applyUrl: fallbackUrl,
        jobUrl: fallbackUrl,
        checkedAt: startup.hiring_captured_at ?? undefined,
        requiredSkills: [],
      })),
      generalInviteUrl: null,
    };
  }

  if (status === 'general_application_invited') {
    return {
      status,
      roles: [],
      generalInviteUrl: startup.hiring_source_url ?? startup.careers_url ?? null,
    };
  }

  return {
    status: 'no_verified_opening',
    roles: [],
    generalInviteUrl: null,
  };
}

/**
 * Dynamically score and rank active verified roles against the active candidate's
 * skills, proof tags, and preferred locations / work mode.
 */
export function rankRolesForCandidate(
  roles: ConciseHiringRole[],
  candidate: CandidateProfile | null,
): ConciseHiringRole[] {
  if (!candidate || roles.length === 0) return roles;

  const skillSet = new Set<string>();
  for (const s of candidate.extracted_skills ?? []) {
    if (s.trim()) skillSet.add(s.trim().toLowerCase());
  }
  for (const p of candidate.proofs ?? []) {
    for (const t of p.tech_tags ?? []) {
      if (t.trim()) skillSet.add(t.trim().toLowerCase());
    }
  }

  const prefLocs = new Set<string>(
    [...(candidate.preferred_locations ?? []), candidate.location]
      .filter((l): l is string => Boolean(l && l.trim() && !/not specified/i.test(l)))
      .map((l) => l.trim().toLowerCase()),
  );
  if (Array.from(prefLocs).some((l) => l.includes('bangalore'))) prefLocs.add('bengaluru');
  if (Array.from(prefLocs).some((l) => l.includes('bengaluru'))) prefLocs.add('bangalore');

  return [...roles]
    .map((role) => {
      const hay = `${role.title} ${role.requiredSkills.join(' ')}`.toLowerCase();
      const matchedSkills = Array.from(skillSet).filter((skill) => {
        if (role.requiredSkills.some((r) => r.toLowerCase() === skill)) return true;
        return hay.includes(skill);
      });
      const locHay = `${role.location} ${role.workArrangement ?? ''}`.toLowerCase();
      const locationMatch =
        prefLocs.size === 0 ||
        locHay.includes('remote') ||
        Array.from(prefLocs).some((pl) => locHay.includes(pl));
      return {
        ...role,
        matchedSkills: matchedSkills.slice(0, 5),
        locationMatch,
      };
    })
    .sort((a, b) => {
      const skillDiff = (b.matchedSkills?.length ?? 0) - (a.matchedSkills?.length ?? 0);
      if (skillDiff !== 0) return skillDiff;
      return Number(Boolean(b.locationMatch)) - Number(Boolean(a.locationMatch));
    });
}
