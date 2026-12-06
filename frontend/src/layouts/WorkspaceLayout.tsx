import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { ErrorBanner } from '../components/EditorialBadges';

const NAV_ITEMS = [
  { to: '/identity', label: 'Identity Lab' },
  { to: '/field', label: 'Signal Field' },
  { to: '/founders', label: 'Founder Matches' },
  { to: '/dossiers', label: 'Research Dossiers' },
  { to: '/letters', label: 'Letter Room' },
  { to: '/log', label: 'Relationship Log' },
];

export function WorkspaceLayout() {
  const {
    candidates,
    activeCandidate,
    activeCandidateId,
    selectCandidate,
    recalculateMatches,
    loadingMatches,
    error,
    clearError,
  } = useWorkspace();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Masthead */}
      <header className="border-b border-rule bg-paper">
        <div className="mx-auto max-w-[1400px] px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex items-baseline gap-3">
                <NavLink
                  to="/field"
                  className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
                >
                  WHYME.NOW
                </NavLink>
                <span className="font-mono text-[11px] uppercase tracking-widest text-vermilion">
                  Field Notebook · India Startups
                </span>
              </div>
              <p className="mt-1 text-sm italic text-graphite font-serif">
                Three proofs before the first hello.
              </p>
            </div>

            {/* Active Candidate Selector */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 border border-rule bg-cardstock px-3 py-1.5">
                <label
                  htmlFor="active-candidate-select"
                  className="font-mono text-[11px] uppercase tracking-wider text-graphite"
                >
                  Active Candidate
                </label>
                <select
                  id="active-candidate-select"
                  value={activeCandidateId ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    void selectCandidate(val ? Number(val) : null);
                  }}
                  className="bg-transparent text-sm font-medium text-ink focus:outline-none"
                >
                  {candidates.length === 0 ? (
                    <option value="">No profile loaded</option>
                  ) : (
                    candidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name} {c.is_synthetic_fixture ? '(Synthetic)' : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {activeCandidate && (
                <button
                  type="button"
                  onClick={() => void recalculateMatches(activeCandidate.id)}
                  disabled={loadingMatches}
                  className="inline-flex items-center gap-1.5 border border-ink bg-ink px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-paper transition-colors hover:bg-vermilion hover:border-vermilion disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingMatches ? 'animate-spin' : ''}`} />
                  {loadingMatches ? 'Scoring…' : 'Recalculate'}
                </button>
              )}

              {candidates.length === 0 && (
                <button
                  type="button"
                  onClick={() => navigate('/identity')}
                  className="border border-vermilion bg-vermilion px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-paper"
                >
                  Onboard CV
                </button>
              )}
            </div>
          </div>

          {/* Privacy & Fixture Status Strip */}
          {activeCandidate && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule/70 pt-2.5 text-xs text-graphite">
              <div className="flex flex-wrap items-center gap-2">
                {activeCandidate.is_synthetic_fixture ? (
                  <span className="inline-flex items-center gap-1 border border-ochre/50 bg-ochre/10 px-2 py-0.5 font-mono text-[11px] text-ochre">
                    Synthetic Test Candidate Fixture — Test Data Only
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 border border-vermilion/40 bg-vermilion/5 px-2 py-0.5 font-mono text-[11px] text-vermilion">
                    <ShieldAlert className="h-3 w-3" />
                    Local Personal Profile — Do not expose publicly without auth
                  </span>
                )}
                <span className="font-mono text-[11px]">
                  {activeCandidate.proofs.length} Proof Unit(s) ·{' '}
                  {activeCandidate.profile_confirmed ? 'Profile Saved' : 'Pending Review'}
                </span>
              </div>
              <div className="font-mono text-[11px]">
                Test Email:{' '}
                {activeCandidate.test_email ? (
                  <span className={activeCandidate.test_email_verified ? 'text-evidence' : 'text-ochre'}>
                    {activeCandidate.test_email} (
                    {activeCandidate.test_email_verified ? 'verified' : 'unverified'})
                  </span>
                ) : (
                  <span>not configured</span>
                )}
              </div>
            </div>
          )}

          {/* Primary Navigation */}
          <nav
            aria-label="Primary Workspace Navigation"
            className="mt-3 flex gap-1 overflow-x-auto border-t border-rule pt-2"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap px-3 py-1.5 font-mono text-xs uppercase tracking-wider transition-colors ${
                    isActive
                      ? 'border-b-2 border-vermilion font-semibold text-ink'
                      : 'text-graphite hover:text-ink'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
        <ErrorBanner message={error} onDismiss={clearError} />
        <Outlet />
      </main>
    </div>
  );
}
