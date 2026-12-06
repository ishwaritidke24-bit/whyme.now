import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronDown, ShieldAlert } from 'lucide-react';
import { DemoPickerModal } from '../components/DemoPickerModal';
import { ErrorBanner } from '../components/EditorialBadges';
import { useWorkspace } from '../hooks/useWorkspace';

const DISCOVER_SUBNAV = [
  { to: '/field', label: 'Signal Field' },
  { to: '/founders', label: 'Founder Matches' },
  { to: '/dossiers', label: 'Research Dossiers' },
];

const OUTREACH_SUBNAV = [
  { to: '/letters', label: 'Letter Room' },
  { to: '/log', label: 'Relationship Log' },
];

function cleanCandidateDisplayName(name: string): string {
  return name.replace(/^\[Synthetic Fixture [A-C]\]\s*/i, '').trim();
}

export function WorkspaceLayout() {
  const {
    candidates,
    activeCandidate,
    activeCandidateId,
    syntheticDemoOnly,
    selectCandidate,
    error,
    clearError,
  } = useWorkspace();
  const location = useLocation();
  const [demoModalOpen, setDemoModalOpen] = useState(false);

  const isHome = location.pathname === '/';
  const isProfileSection = location.pathname.startsWith('/identity');
  const isDiscoverSection =
    location.pathname.startsWith('/field') ||
    location.pathname.startsWith('/founders') ||
    location.pathname.startsWith('/dossiers');
  const isOutreachSection =
    location.pathname.startsWith('/letters') ||
    location.pathname.startsWith('/log');

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Calm, Editorial Header — 3 human destinations */}
      <header className="border-b border-rule bg-paper">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-8">
            <NavLink
              to="/"
              className="font-serif text-2xl font-semibold tracking-tight text-ink hover:text-vermilion transition-colors"
            >
              WHYME.NOW
            </NavLink>

            <nav aria-label="Primary navigation" className="flex items-center gap-6 sm:gap-8">
              <NavLink
                to="/identity"
                className={`border-b-2 py-1 text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                  isProfileSection
                    ? 'border-vermilion text-ink'
                    : 'border-transparent text-graphite hover:text-ink'
                }`}
              >
                My Profile
              </NavLink>
              <NavLink
                to="/field"
                className={`border-b-2 py-1 text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                  isDiscoverSection
                    ? 'border-vermilion text-ink'
                    : 'border-transparent text-graphite hover:text-ink'
                }`}
              >
                Discover
              </NavLink>
              <NavLink
                to="/letters"
                className={`border-b-2 py-1 text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                  isOutreachSection
                    ? 'border-vermilion text-ink'
                    : 'border-transparent text-graphite hover:text-ink'
                }`}
              >
                Outreach
              </NavLink>
            </nav>
          </div>

          {/* Right side: quiet profile control inside workspace pages; simple Demo trigger on Home */}
          <div className="flex items-center gap-3">
            {!isHome && activeCandidate && (
              <div className="relative flex items-center gap-2 border border-rule bg-cardstock/70 px-3 py-1.5">
                <span className="text-xs text-graphite">Viewing as</span>
                <label htmlFor="active-candidate-select" className="sr-only">
                  Switch active profile
                </label>
                <select
                  id="active-candidate-select"
                  value={activeCandidateId ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    void selectCandidate(val ? Number(val) : null);
                  }}
                  className="appearance-none bg-transparent pr-5 text-xs font-semibold text-ink focus:outline-none cursor-pointer"
                >
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {cleanCandidateDisplayName(c.full_name)}
                      {c.is_synthetic_fixture ? ' (Sample)' : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-graphite" />
              </div>
            )}

            {!isHome && (
              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="text-xs font-medium text-graphite underline underline-offset-4 hover:text-vermilion"
              >
                Sample profiles
              </button>
            )}

            {isHome && (
              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="border border-rule bg-paper px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink hover:bg-cardstock"
              >
                Explore a demo
              </button>
            )}
          </div>
        </div>

        {/* Contextual Secondary Navigation for Discover & Outreach */}
        {isDiscoverSection && (
          <div className="border-t border-rule/70 bg-cardstock/45">
            <nav
              aria-label="Discover section navigation"
              className="mx-auto flex max-w-[1280px] gap-6 overflow-x-auto px-5 sm:px-8"
            >
              {DISCOVER_SUBNAV.map((tab) => {
                const active =
                  tab.to === '/dossiers'
                    ? location.pathname === '/dossiers' ||
                      (location.pathname.startsWith('/founders/') && location.pathname !== '/founders')
                    : location.pathname === tab.to;
                return (
                  <NavLink
                    key={tab.to}
                    to={tab.to}
                    className={`whitespace-nowrap border-b-2 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'border-ink text-ink'
                        : 'border-transparent text-graphite hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </NavLink>
                );
              })}
            </nav>
          </div>
        )}

        {isOutreachSection && (
          <div className="border-t border-rule/70 bg-cardstock/45">
            <nav
              aria-label="Outreach section navigation"
              className="mx-auto flex max-w-[1280px] gap-6 overflow-x-auto px-5 sm:px-8"
            >
              {OUTREACH_SUBNAV.map((tab) => {
                const active =
                  tab.to === '/letters'
                    ? location.pathname.startsWith('/letters')
                    : location.pathname.startsWith('/log');
                return (
                  <NavLink
                    key={tab.to}
                    to={tab.to}
                    className={`whitespace-nowrap border-b-2 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'border-ink text-ink'
                        : 'border-transparent text-graphite hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </NavLink>
                );
              })}
            </nav>
          </div>
        )}
      </header>

      {/* Subtle safety notice only inside workspace views when viewing sample data or synthetic-only deploy */}
      {!isHome && (syntheticDemoOnly || activeCandidate?.is_synthetic_fixture) && (
        <div className="border-b border-rule/70 bg-cardstock/60">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 px-5 py-2 text-xs text-graphite sm:px-8">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-3.5 w-3.5 text-ochre" />
              {syntheticDemoOnly ? (
                <span>
                  <strong>Public Demo Mode:</strong> Sample profiles enabled; personal CV uploads and
                  external emails are disabled.
                </span>
              ) : (
                <span>
                  Viewing sample profile <strong>{cleanCandidateDisplayName(activeCandidate?.full_name ?? '')}</strong>{' '}
                  for demonstration. Upload your own CV anytime in{' '}
                  <NavLink to="/identity?start=upload" className="underline hover:text-ink">
                    My Profile
                  </NavLink>
                  .
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-[1280px] px-5 py-8 sm:px-8 sm:py-10">
        {!isHome && <ErrorBanner message={error} onDismiss={clearError} />}
        <Outlet />
      </main>

      <DemoPickerModal
        open={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        destination="/field"
      />
    </div>
  );
}
