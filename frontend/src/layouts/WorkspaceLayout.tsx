import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Check, ChevronDown, Compass, Menu, ShieldAlert, Trash2, X } from 'lucide-react';
import { DemoPickerModal } from '../components/DemoPickerModal';
import { ErrorBanner } from '../components/EditorialBadges';
import { useWorkspace } from '../hooks/useWorkspace';

const DISCOVER_SUBNAV = [
  { to: '/field', label: 'Signal Field' },
  { to: '/founders', label: 'Founder Matches' },
  { to: '/dossiers', label: 'Research Dossiers' },
];

const OUTREACH_SUBNAV = [
  { to: '/letters', label: 'Email Drafts' },
  { to: '/log', label: 'Outreach History' },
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
    deleteCandidate,
    error,
    clearError,
  } = useWorkspace();
  const location = useLocation();
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [deletingCandidateId, setDeletingCandidateId] = useState<number | null>(null);
  const profileDropdownRef = useRef<HTMLDivElement | null>(null);

  const isHome = location.pathname === '/';
  const isProfileSection = location.pathname.startsWith('/identity');
  const isDiscoverSection =
    location.pathname.startsWith('/field') ||
    location.pathname.startsWith('/founders') ||
    location.pathname.startsWith('/dossiers');
  const isOutreachSection =
    location.pathname.startsWith('/letters') ||
    location.pathname.startsWith('/log');

  useEffect(() => {
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [profileMenuOpen]);

  const handleRemoveCandidate = async (candidateId: number) => {
    setDeletingCandidateId(candidateId);
    try {
      await deleteCandidate(candidateId);
    } finally {
      setDeletingCandidateId(null);
    }
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const primaryNavItems = [
    {
      to: '/identity',
      label: 'My Profile',
      active: isProfileSection,
      hint: 'CV proofs & target focus',
    },
    {
      to: '/field',
      label: 'Discover',
      active: isDiscoverSection,
      hint: 'Signal Field, matches & dossiers',
    },
    {
      to: '/letters',
      label: 'Outreach',
      active: isOutreachSection,
      hint: 'Letter Room & relationship log',
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      {/* Signal Briefing Editorial Masthead */}
      <header className="sticky top-0 z-40 border-b border-b-rule border-t-[2.5px] border-t-ink bg-paper">
        <div className="mx-auto max-w-[1260px] px-5 sm:px-8">
          {/* Desktop / Tablet / Mobile Masthead Row */}
          <div className="flex h-[66px] items-center justify-between gap-4 lg:grid lg:h-[76px] lg:grid-cols-[1fr_auto_1fr] lg:gap-6">
            {/* Brand Emblem + Masthead Lockup */}
            <NavLink
              to="/"
              className="group inline-flex items-center gap-3 justify-self-start focus-visible:rounded-sm"
            >
              {/* Bespoke Three-Proof Evidence Thread Emblem */}
              <svg
                viewBox="0 0 36 36"
                aria-hidden="true"
                className="h-8 w-8 shrink-0 transition-transform duration-200 group-hover:scale-[1.03] sm:h-9 sm:w-9"
              >
                <rect width="36" height="36" rx="7.5" fill="#141210" />
                <rect
                  x="1"
                  y="1"
                  width="34"
                  height="34"
                  rx="6.5"
                  fill="none"
                  stroke="#FAF7F2"
                  strokeOpacity="0.14"
                />
                {/* Ascending W / Proof-Thread Path */}
                <path
                  d="M8.5 23.5 L14.5 16.5 L20.5 21.5 L27.5 11.5"
                  fill="none"
                  stroke="#FAF7F2"
                  strokeOpacity="0.88"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Node 1: Candidate Proof (Evidence Green) */}
                <circle cx="8.5" cy="23.5" r="2.75" fill="#34A87E" stroke="#141210" strokeWidth="1.2" />
                {/* Node 2: Company Context (Warm Ivory) */}
                <circle cx="20.5" cy="21.5" r="2.25" fill="#FAF7F2" stroke="#141210" strokeWidth="1" />
                {/* Node 3: Live Signal Apex (Signal Vermilion) */}
                <circle cx="27.5" cy="11.5" r="3.4" fill="#C84B31" />
                <circle cx="27.5" cy="11.5" r="1.25" fill="#FAF7F2" />
              </svg>

              <span className="flex flex-col justify-center">
                <span className="whitespace-nowrap font-wordmark text-[19px] font-semibold leading-none tracking-[-0.025em] text-ink transition-colors duration-200 group-hover:text-vermilion sm:text-[21px]">
                  WHYME<span className="text-vermilion">.</span>NOW
                </span>
                <span className="mt-1 whitespace-nowrap font-serif text-[12px] italic leading-none tracking-[0.01em] text-graphite/90 sm:text-[13px]">
                  Three proofs before the first hello
                </span>
              </span>
            </NavLink>

            {/* Balanced Center Primary Navigation (Desktop >= 1024px) */}
            <nav
              aria-label="Primary navigation"
              className="hidden rounded-[8px] border border-rule bg-cardstock/50 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] lg:inline-flex lg:items-center lg:justify-self-center lg:gap-1"
            >
              {primaryNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-[6px] px-4 py-1.5 text-[13px] tracking-[0.005em] transition-all duration-200 ${
                    item.active
                      ? 'bg-obsidian font-semibold text-paper shadow-[0_1px_2px_rgba(20,18,16,0.14)]'
                      : 'font-medium text-graphite hover:bg-white/85 hover:text-ink'
                  }`}
                >
                  {item.active && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-vermilion"
                    />
                  )}
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>

            {/* Right Deliberate Secondary Action + Active Profile Switcher (Desktop >= 1024px) */}
            <div className="hidden lg:flex lg:items-center lg:justify-self-end lg:gap-3.5">
              {!isHome && activeCandidate && (
                <>
                  <div ref={profileDropdownRef} className="relative flex items-center gap-1">
                    <div className="relative flex items-center rounded-[6px] border border-rule bg-white px-2.5 py-1.5 shadow-[0_1px_0_rgba(20,18,16,0.03)] transition-colors duration-200 hover:border-ink/35">
                      <span className="hidden pr-2 font-mono text-[10px] uppercase tracking-[0.08em] text-graphite xl:inline">
                        Profile
                      </span>
                      <button
                        type="button"
                        aria-label="Switch active profile"
                        aria-haspopup="listbox"
                        aria-expanded={profileMenuOpen}
                        onClick={() => setProfileMenuOpen((open) => !open)}
                        className="inline-flex max-w-[148px] items-center gap-1.5 bg-transparent text-xs font-semibold text-ink focus:outline-none"
                      >
                        <span className="truncate">
                          {cleanCandidateDisplayName(activeCandidate.full_name)}
                          {activeCandidate.is_synthetic_fixture ? ' (Sample)' : ''}
                        </span>
                        <ChevronDown
                          aria-hidden="true"
                          className={`h-3.5 w-3.5 shrink-0 text-graphite transition-transform ${
                            profileMenuOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {!syntheticDemoOnly && (
                      <button
                        type="button"
                        disabled={deletingCandidateId !== null}
                        onClick={() => void handleRemoveCandidate(activeCandidate.id)}
                        aria-label={`Remove profile ${cleanCandidateDisplayName(activeCandidate.full_name)}`}
                        title="Remove active profile"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-rule bg-white text-graphite transition-colors hover:border-vermilion hover:text-vermilion disabled:opacity-45"
                      >
                        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {profileMenuOpen && (
                      <div
                        role="listbox"
                        aria-label="Saved profiles"
                        className="absolute right-0 top-full z-50 mt-1.5 w-64 overflow-hidden rounded-xl border border-rule bg-white py-1 shadow-elevated"
                      >
                        {candidates.map((c) => {
                          const displayName = cleanCandidateDisplayName(c.full_name);
                          const isCurrent = c.id === activeCandidateId;
                          return (
                            <div
                              key={c.id}
                              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                                isCurrent ? 'bg-paper font-semibold text-ink' : 'hover:bg-paper/60'
                              }`}
                            >
                              <button
                                type="button"
                                role="option"
                                aria-selected={isCurrent}
                                onClick={() => {
                                  setProfileMenuOpen(false);
                                  void selectCandidate(c.id);
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                              >
                                <Check
                                  aria-hidden="true"
                                  className={`h-3.5 w-3.5 shrink-0 text-vermilion ${
                                    isCurrent ? 'opacity-100' : 'opacity-0'
                                  }`}
                                />
                                <span className="truncate text-ink">
                                  {displayName}
                                  {c.is_synthetic_fixture ? ' (Sample)' : ''}
                                </span>
                              </button>
                              {!syntheticDemoOnly && (
                                <button
                                  type="button"
                                  disabled={deletingCandidateId !== null}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleRemoveCandidate(c.id);
                                  }}
                                  aria-label={`Delete ${displayName} from dropdown`}
                                  title={`Remove ${displayName}`}
                                  className="shrink-0 rounded p-1 text-graphite transition-colors hover:bg-vermilion/10 hover:text-vermilion disabled:opacity-45"
                                >
                                  <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <span aria-hidden="true" className="h-5 w-px bg-rule" />
                </>
              )}

              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="group inline-flex items-center gap-2 whitespace-nowrap rounded-[6px] border border-ink/25 bg-white/80 px-3.5 py-2 text-[12.5px] font-semibold tracking-[0.01em] text-ink shadow-[0_1px_0_rgba(20,18,16,0.05)] transition-all duration-200 hover:border-ink hover:bg-cardstock/70"
              >
                <Compass
                  aria-hidden="true"
                  strokeWidth={1.85}
                  className="h-3.5 w-3.5 shrink-0 text-vermilion transition-transform duration-200 group-hover:rotate-12"
                />
                <span>Explore a demo</span>
              </button>
            </div>

            {/* Tablet & Mobile Controls (< 1024px) */}
            <div className="flex items-center gap-2.5 lg:hidden">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setDemoModalOpen(true);
                }}
                className="group hidden items-center gap-2 whitespace-nowrap rounded-[6px] border border-ink/25 bg-white/80 px-3 py-1.5 text-xs font-semibold text-ink shadow-[0_1px_0_rgba(20,18,16,0.05)] transition-colors hover:border-ink hover:bg-cardstock/70 sm:inline-flex"
              >
                <Compass
                  aria-hidden="true"
                  strokeWidth={1.85}
                  className="h-3.5 w-3.5 shrink-0 text-vermilion"
                />
                <span>Explore a demo</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((open) => !open)}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-nav-panel"
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-ink/20 bg-white/80 px-3 py-1.5 text-xs font-semibold text-ink shadow-[0_1px_0_rgba(20,18,16,0.04)] transition-colors hover:border-ink hover:bg-cardstock/70"
              >
                {mobileMenuOpen ? (
                  <X aria-hidden="true" strokeWidth={1.85} className="h-4 w-4 shrink-0" />
                ) : (
                  <Menu aria-hidden="true" strokeWidth={1.85} className="h-4 w-4 shrink-0" />
                )}
                <span>{mobileMenuOpen ? 'Close' : 'Menu'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Dedicated Tablet & Mobile Drawer Panel (< 1024px) */}
        {mobileMenuOpen && (
          <div
            id="mobile-nav-panel"
            className="border-t border-rule bg-paper px-5 py-4 shadow-soft sm:px-8 lg:hidden"
          >
            <nav aria-label="Mobile navigation" className="mx-auto max-w-[1260px] space-y-1">
              {primaryNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-baseline justify-between border-l-2 py-2.5 pl-3 pr-2 transition-colors ${
                    item.active
                      ? 'border-vermilion bg-cardstock/70 font-semibold text-ink'
                      : 'border-transparent font-medium text-graphite hover:border-ink/30 hover:bg-cardstock/40 hover:text-ink'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 text-[15px]">
                    {item.active && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-vermilion"
                      />
                    )}
                    <span>{item.label}</span>
                  </span>
                  <span aria-hidden="true" className="text-[11px] font-normal text-graphite/80">
                    {item.hint}
                  </span>
                </NavLink>
              ))}
            </nav>

            {!isHome && activeCandidate && (
              <div className="mx-auto mt-4 max-w-[1260px] border-t border-rule pt-4">
                <label
                  htmlFor="mobile-active-candidate-select"
                  className="block font-mono text-[10px] uppercase tracking-[0.1em] text-graphite"
                >
                  Active profile
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="relative flex flex-1 items-center rounded-[6px] border border-rule bg-white px-3 py-2">
                    <select
                      id="mobile-active-candidate-select"
                      value={activeCandidateId ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        void selectCandidate(val ? Number(val) : null);
                        setMobileMenuOpen(false);
                      }}
                      className="w-full cursor-pointer appearance-none bg-transparent pr-6 text-sm font-semibold text-ink focus:outline-none"
                    >
                      {candidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          {cleanCandidateDisplayName(c.full_name)}
                          {c.is_synthetic_fixture ? ' (Sample)' : ''}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="pointer-events-none absolute right-2.5 h-4 w-4 text-graphite"
                    />
                  </div>
                  {!syntheticDemoOnly && (
                    <button
                      type="button"
                      disabled={deletingCandidateId !== null}
                      onClick={() => void handleRemoveCandidate(activeCandidate.id)}
                      aria-label={`Remove mobile profile ${cleanCandidateDisplayName(activeCandidate.full_name)}`}
                      title="Remove profile"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] border border-rule bg-white text-graphite hover:border-vermilion hover:text-vermilion disabled:opacity-45"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="mx-auto mt-4 max-w-[1260px] border-t border-rule pt-4 sm:hidden">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setDemoModalOpen(true);
                }}
                className="flex w-full items-center justify-between rounded-[6px] border border-ink/25 bg-white/80 px-3.5 py-2.5 text-[13px] font-semibold text-ink transition-colors hover:border-ink hover:bg-cardstock/70"
              >
                <span className="inline-flex items-center gap-2">
                  <Compass
                    aria-hidden="true"
                    strokeWidth={1.85}
                    className="h-4 w-4 shrink-0 text-vermilion"
                  />
                  <span>Explore a demo</span>
                </span>
                <span aria-hidden="true" className="font-mono text-[10px] uppercase tracking-wider text-graphite">
                  Samples
                </span>
              </button>
            </div>
          </div>
        )}
      </header>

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
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${active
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rule bg-cardstock/50 px-4 py-2 text-xs text-graphite">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-ochre" />
              {syntheticDemoOnly ? (
                <span>
                  Public demo mode: viewing sample profiles (uploads and email sending disabled).
                </span>
              ) : (
                <span>
                  Viewing sample profile{' '}
                  <strong className="text-ink">
                    {cleanCandidateDisplayName(activeCandidate?.full_name ?? '')}
                  </strong>
                  .{' '}
                  <NavLink to="/identity?start=upload" className="font-medium text-vermilion underline">
                    Upload your resume
                  </NavLink>
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Page Container */}
      <main className="mx-auto w-full max-w-[1260px] flex-1 px-5 py-7 sm:px-8 sm:py-9">
        {!isHome && <ErrorBanner message={error} onDismiss={clearError} />}
        <Outlet />
      </main>

      {/* Editorial Colophon Footer */}
      <footer className="mt-10 border-t-[2.5px] border-t-vermilion bg-obsidian text-paper">
        <div className="mx-auto max-w-[1260px] px-5 py-11 sm:px-8 sm:py-14">
          <div className="grid gap-10 md:grid-cols-12 md:gap-8">
            {/* Editorial Colophon Identity */}
            <div className="md:col-span-6 lg:col-span-5">
              <NavLink
                to="/"
                aria-label="Back to home"
                className="group inline-flex items-center gap-3 focus-visible:rounded-sm"
              >
                <svg
                  viewBox="0 0 36 36"
                  aria-hidden="true"
                  className="h-8 w-8 shrink-0 transition-transform duration-200 group-hover:scale-[1.03]"
                >
                  <rect width="36" height="36" rx="7.5" fill="#1F1C19" />
                  <rect
                    x="1"
                    y="1"
                    width="34"
                    height="34"
                    rx="6.5"
                    fill="none"
                    stroke="#FAF7F2"
                    strokeOpacity="0.18"
                  />
                  <path
                    d="M8.5 23.5 L14.5 16.5 L20.5 21.5 L27.5 11.5"
                    fill="none"
                    stroke="#FAF7F2"
                    strokeOpacity="0.9"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="8.5" cy="23.5" r="2.75" fill="#34A87E" stroke="#1F1C19" strokeWidth="1.2" />
                  <circle cx="20.5" cy="21.5" r="2.25" fill="#FAF7F2" stroke="#1F1C19" strokeWidth="1" />
                  <circle cx="27.5" cy="11.5" r="3.4" fill="#C84B31" />
                  <circle cx="27.5" cy="11.5" r="1.25" fill="#FAF7F2" />
                </svg>
                <span className="font-serif text-[22px] italic leading-none tracking-[-0.01em] text-paper transition-colors group-hover:text-[#EA7154]">
                  Three proofs before the first hello.
                </span>
              </NavLink>

              <p className="mt-4 max-w-md text-sm leading-relaxed text-paper/70">
                Built for engineers reaching Indian startup founders through verified project proof,
                dated public momentum, and source-audited correspondence.
              </p>

              <div className="mt-5 flex flex-wrap gap-2 font-mono text-[10.5px] tracking-[0.04em] text-paper/75">
                <span className="rounded-[5px] border border-white/15 bg-white/[0.04] px-2.5 py-1">
                  Zero guessed emails
                </span>
                <span className="rounded-[5px] border border-white/15 bg-white/[0.04] px-2.5 py-1">
                  Half-life signal decay
                </span>
                <span className="rounded-[5px] border border-white/15 bg-white/[0.04] px-2.5 py-1">
                  Sentence-level claim audit
                </span>
              </div>
            </div>

            {/* Discovery Navigation Column */}
            <div className="md:col-span-3 lg:col-span-3 lg:col-start-7">
              <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-paper/50">
                Workspace
              </div>
              <ul className="mt-3.5 space-y-2.5 text-sm">
                <li>
                  <NavLink
                    to="/identity"
                    className="text-paper/80 transition-colors hover:text-paper hover:underline hover:decoration-vermilion hover:underline-offset-4"
                  >
                    CV &amp; Proof Lab
                  </NavLink>
                </li>
                <li>
                  <NavLink
                    to="/field"
                    className="text-paper/80 transition-colors hover:text-paper hover:underline hover:decoration-vermilion hover:underline-offset-4"
                  >
                    Startup Signal Field
                  </NavLink>
                </li>
                <li>
                  <NavLink
                    to="/founders"
                    className="text-paper/80 transition-colors hover:text-paper hover:underline hover:decoration-vermilion hover:underline-offset-4"
                  >
                    Candidate Matches
                  </NavLink>
                </li>
                <li>
                  <NavLink
                    to="/dossiers"
                    className="text-paper/80 transition-colors hover:text-paper hover:underline hover:decoration-vermilion hover:underline-offset-4"
                  >
                    Founder Dossiers
                  </NavLink>
                </li>
              </ul>
            </div>

            {/* Correspondence & Demo Column */}
            <div className="md:col-span-3 lg:col-span-3">
              <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-paper/50">
                Correspondence
              </div>
              <ul className="mt-3.5 space-y-2.5 text-sm">
                <li>
                  <NavLink
                    to="/letters"
                    className="text-paper/80 transition-colors hover:text-paper hover:underline hover:decoration-vermilion hover:underline-offset-4"
                  >
                    Outreach Letter Room
                  </NavLink>
                </li>
                <li>
                  <NavLink
                    to="/log"
                    className="text-paper/80 transition-colors hover:text-paper hover:underline hover:decoration-vermilion hover:underline-offset-4"
                  >
                    Relationship Ledger
                  </NavLink>
                </li>
                <li className="pt-1">
                  <button
                    type="button"
                    onClick={() => setDemoModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-white/20 bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-paper transition-colors hover:border-vermilion hover:bg-vermilion"
                  >
                    <span>Open sample profiles</span>
                    <span aria-hidden="true">→</span>
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-5 text-xs text-paper/55 sm:flex-row sm:items-center sm:justify-between">
            <span>Curated Indian Startup Signal Index · Evidence-bound Three-Why scoring</span>
            <span className="font-mono text-[11px] text-paper/45">
              Zero invented metrics, emails, or hiring claims
            </span>
          </div>
        </div>
      </footer>

      <DemoPickerModal
        open={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        destination="/field"
      />
    </div>
  );
}
