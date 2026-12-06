import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronDown, ShieldAlert, Sparkles } from 'lucide-react';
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
      {/* Floating Architectural Pill Header inspired by modern editorial craft */}
      <div className="sticky top-0 z-40 px-4 pt-4 sm:px-6">
        <header className="mx-auto max-w-[1260px] rounded-full border border-ink/10 bg-white/85 px-4 py-2.5 shadow-soft backdrop-blur-md sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Brand + Tagline */}
            <NavLink
              to="/"
              className="group flex items-baseline gap-2.5 transition-colors"
            >
              <span className="font-serif text-2xl tracking-tight text-ink group-hover:text-vermilion sm:text-[26px]">
                WHYME<span className="text-vermilion">.</span>NOW
              </span>
              <span className="hidden text-xs italic text-graphite md:inline font-serif">
                Three proofs before the first hello
              </span>
            </NavLink>

            {/* Centered 3-Destination Navigation */}
            <nav
              aria-label="Primary navigation"
              className="flex items-center gap-1 rounded-full bg-cardstock/70 p-1 sm:gap-1.5"
            >
              <NavLink
                to="/identity"
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-wide transition-all sm:px-4 ${
                  isProfileSection
                    ? 'bg-ink text-paper shadow-sm'
                    : 'text-graphite hover:text-ink'
                }`}
              >
                My Profile
              </NavLink>
              <NavLink
                to="/field"
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-wide transition-all sm:px-4 ${
                  isDiscoverSection
                    ? 'bg-ink text-paper shadow-sm'
                    : 'text-graphite hover:text-ink'
                }`}
              >
                Discover
              </NavLink>
              <NavLink
                to="/letters"
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-wide transition-all sm:px-4 ${
                  isOutreachSection
                    ? 'bg-ink text-paper shadow-sm'
                    : 'text-graphite hover:text-ink'
                }`}
              >
                Outreach
              </NavLink>
            </nav>

            {/* Right Utility Pill */}
            <div className="flex items-center gap-2.5">
              {!isHome && activeCandidate && (
                <div className="relative flex items-center rounded-full border border-rule bg-paper px-3 py-1.5">
                  <span className="hidden text-xs text-graphite lg:inline mr-1.5">Profile:</span>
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
                    className="cursor-pointer appearance-none bg-transparent pr-5 text-xs font-semibold text-ink focus:outline-none"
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

              {isHome ? (
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-vermilion px-4 py-1.5 text-xs font-semibold text-paper transition-colors hover:bg-ink"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Explore a demo
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(true)}
                  className="hidden rounded-full border border-rule bg-paper px-3 py-1.5 text-xs font-medium text-graphite transition-colors hover:border-ink hover:text-ink sm:inline-flex"
                >
                  Samples
                </button>
              )}
            </div>
          </div>
        </header>
      </div>

      {/* Contextual Secondary Pill Bar for Discover & Outreach */}
      {(isDiscoverSection || isOutreachSection) && (
        <div className="mx-auto mt-4 max-w-[1260px] px-5 sm:px-8">
          <nav
            aria-label={isDiscoverSection ? 'Discover section navigation' : 'Outreach section navigation'}
            className="inline-flex flex-wrap gap-1.5 rounded-full border border-rule bg-cardstock/60 p-1"
          >
            {(isDiscoverSection ? DISCOVER_SUBNAV : OUTREACH_SUBNAV).map((tab) => {
              const active =
                tab.to === '/dossiers'
                  ? location.pathname === '/dossiers' ||
                    (location.pathname.startsWith('/founders/') && location.pathname !== '/founders')
                  : tab.to === '/letters'
                    ? location.pathname.startsWith('/letters')
                    : tab.to === '/log'
                      ? location.pathname.startsWith('/log')
                      : location.pathname === tab.to;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-white text-ink shadow-sm'
                      : 'text-graphite hover:text-ink'
                  }`}
                >
                  {tab.label}
                </NavLink>
              );
            })}
          </nav>
        </div>
      )}

      {/* Quiet Sample / Public-Demo Disclosure inside workspace pages */}
      {!isHome && (syntheticDemoOnly || activeCandidate?.is_synthetic_fixture) && (
        <div className="mx-auto mt-3 max-w-[1260px] px-5 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rule bg-cardstock/50 px-4 py-2 text-xs text-graphite">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-ochre" />
              {syntheticDemoOnly ? (
                <span>
                  <strong>Public Demo Mode:</strong> Sample profiles enabled; personal CV uploads and
                  external emails are disabled.
                </span>
              ) : (
                <span>
                  Viewing sample profile{' '}
                  <strong>{cleanCandidateDisplayName(activeCandidate?.full_name ?? '')}</strong>.
                  Upload your own resume anytime in{' '}
                  <NavLink to="/identity?start=upload" className="font-medium text-vermilion underline">
                    My Profile
                  </NavLink>
                  .
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Page Container */}
      <main className="mx-auto max-w-[1260px] px-5 py-7 sm:px-8 sm:py-9">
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
