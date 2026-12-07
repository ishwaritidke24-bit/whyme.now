import type { HiringStatus, StartupSummary } from '../types/api';

export interface ConciseHiringRole {
  title: string;
  location: string;
  applyUrl: string;
  jobUrl: string;
  fitNote?: string;
}

export interface StartupHiringDisplay {
  status: HiringStatus;
  roles: ConciseHiringRole[];
  generalInviteUrl: string | null;
}

/**
 * Derive concise, source-verified hiring info for Discover without ever
 * manufacturing openings or conflating general resume invites with open jobs.
 */
export function getStartupHiringDisplay(startup: StartupSummary): StartupHiringDisplay {
  const status: HiringStatus =
    startup.hiring_status ??
    (startup.is_explicitly_hiring &&
    (startup.hiring_role_records.length > 0 || startup.listed_hiring_roles.length > 0)
      ? 'open_verified'
      : !startup.is_explicitly_hiring && startup.hiring_source_url
        ? 'general_application_invited'
        : 'no_verified_opening');

  if (status === 'open_verified' && startup.hiring_role_records.length > 0) {
    return {
      status,
      roles: startup.hiring_role_records.map((r) => ({
        title: r.job_title ?? r.title,
        location: r.job_location ?? r.location,
        applyUrl: r.application_url ?? r.job_url ?? r.source_url,
        jobUrl: r.job_url ?? r.source_url,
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
