import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import type {
  CandidateProfile,
  CandidateProfileSummary,
  FounderSummary,
  RankedFounderMatch,
  StartupDetail,
} from '../types/api';

interface WorkspaceContextValue {
  candidates: CandidateProfileSummary[];
  activeCandidate: CandidateProfile | null;
  activeCandidateId: number | null;
  matches: RankedFounderMatch[];
  startups: StartupDetail[];
  loadingProfile: boolean;
  loadingMatches: boolean;
  syntheticDemoOnly: boolean;
  error: string | null;
  clearError: () => void;
  selectCandidate: (id: number | null) => Promise<void>;
  deleteCandidate: (id: number) => Promise<void>;
  refreshAll: (preferredId?: number | null) => Promise<void>;
  refreshActiveCandidate: () => Promise<void>;
  recalculateMatches: (candidateId?: number, referenceDate?: string) => Promise<RankedFounderMatch[]>;
  updateFounderInMatches: (founderId: number, patch: Partial<FounderSummary>) => void;
  loadSyntheticFixtures: () => Promise<CandidateProfile[]>;
  selectDemoFixture: (fixtureKey: 'A' | 'B' | 'C') => Promise<CandidateProfile | null>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | undefined>(undefined);

const STORAGE_KEY = 'whyme_active_candidate_id';

/**
 * Prefer non-synthetic candidate profiles first; if only synthetic demo fixtures exist,
 * choose Fixture A or Fixture B rather than automatically defaulting to sparse Fixture C.
 */
function pickDefaultCandidate(list: CandidateProfileSummary[]): CandidateProfileSummary | undefined {
  if (list.length === 0) return undefined;
  const realCandidate = list.find((c) => !c.is_synthetic_fixture);
  if (realCandidate) return realCandidate;
  const fixtureA = list.find((c) => c.full_name.includes('Fixture A'));
  if (fixtureA) return fixtureA;
  const fixtureB = list.find((c) => c.full_name.includes('Fixture B'));
  if (fixtureB) return fixtureB;
  const nonSparse = list.find((c) => !c.full_name.includes('Fixture C'));
  return nonSparse ?? list[0];
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [candidates, setCandidates] = useState<CandidateProfileSummary[]>([]);
  const [activeCandidateId, setActiveCandidateId] = useState<number | null>(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved ? Number(saved) : null;
  });
  const [activeCandidate, setActiveCandidate] = useState<CandidateProfile | null>(null);
  const [matches, setMatches] = useState<RankedFounderMatch[]>([]);
  const [startups, setStartups] = useState<StartupDetail[]>([]);
  const [loadingProfile, setLoadingProfile] = useState<boolean>(true);
  const [loadingMatches, setLoadingMatches] = useState<boolean>(false);
  const [syntheticDemoOnly, setSyntheticDemoOnly] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightMatchesRef = useRef<Map<number, Promise<RankedFounderMatch[]>>>(new Map());

  const clearError = useCallback(() => setError(null), []);

  const loadMatchesFor = useCallback(async (candidateId: number) => {
    const existingPromise = inFlightMatchesRef.current.get(candidateId);
    if (existingPromise) {
      return existingPromise;
    }

    const work = (async () => {
      setLoadingMatches(true);
      try {
        let existing = await api.listRankedFounders(candidateId);
        if (existing.length === 0) {
          existing = await api.calculateMatches(candidateId);
        }
        setMatches(existing);
        return existing;
      } catch (err) {
        const msg = err instanceof ApiError ? err.detail : 'Failed to load ranked founder matches.';
        setError(msg);
        return [];
      } finally {
        inFlightMatchesRef.current.delete(candidateId);
        setLoadingMatches(false);
      }
    })();

    inFlightMatchesRef.current.set(candidateId, work);
    return work;
  }, []);

  const selectCandidate = useCallback(
    async (id: number | null) => {
      if (id === null) {
        setActiveCandidateId(null);
        setActiveCandidate(null);
        setMatches([]);
        window.localStorage.removeItem(STORAGE_KEY);
        return;
      }
      setLoadingProfile(true);
      setError(null);
      try {
        const profile = await api.getCandidate(id);
        setActiveCandidateId(id);
        setActiveCandidate(profile);
        window.localStorage.setItem(STORAGE_KEY, String(id));
        await loadMatchesFor(id);
      } catch (err) {
        const msg = err instanceof ApiError ? err.detail : 'Failed to load candidate profile.';
        setError(msg);
      } finally {
        setLoadingProfile(false);
      }
    },
    [loadMatchesFor],
  );

  const refreshAll = useCallback(
    async (preferredId?: number | null) => {
      setLoadingProfile(true);
      setError(null);
      try {
        const [candList, startupList, healthRes] = await Promise.all([
          api.listCandidates(),
          api.listStartups(),
          api
            .health()
            .then((h) => Boolean((h as { synthetic_demo_only?: boolean }).synthetic_demo_only))
            .catch(() => false),
        ]);
        setCandidates(candList);
        setStartups(startupList);
        setSyntheticDemoOnly(healthRes);

        let targetId: number | null = null;
        if (preferredId !== undefined) {
          targetId = preferredId;
        } else if (activeCandidateId && candList.some((c) => c.id === activeCandidateId)) {
          targetId = activeCandidateId;
        } else {
          targetId = pickDefaultCandidate(candList)?.id ?? null;
        }

        if (targetId !== null) {
          const profile = await api.getCandidate(targetId);
          setActiveCandidateId(targetId);
          setActiveCandidate(profile);
          window.localStorage.setItem(STORAGE_KEY, String(targetId));
          await loadMatchesFor(targetId);
        } else {
          setActiveCandidateId(null);
          setActiveCandidate(null);
          setMatches([]);
          window.localStorage.removeItem(STORAGE_KEY);
        }
      } catch (err) {
        const msg = err instanceof ApiError ? err.detail : 'Unable to reach WHYME.NOW backend API.';
        setError(msg);
      } finally {
        setLoadingProfile(false);
      }
    },
    [activeCandidateId, loadMatchesFor],
  );

  const refreshActiveCandidate = useCallback(async () => {
    if (activeCandidateId === null) return;
    try {
      const [candList, profile] = await Promise.all([
        api.listCandidates(),
        api.getCandidate(activeCandidateId),
      ]);
      setCandidates(candList);
      setActiveCandidate(profile);
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : 'Failed to refresh candidate profile.';
      setError(msg);
    }
  }, [activeCandidateId]);

  const recalculateMatches = useCallback(
    async (candidateId?: number, referenceDate?: string) => {
      const targetId = candidateId ?? activeCandidateId;
      if (targetId === null) return [];
      setLoadingMatches(true);
      setError(null);
      try {
        const recalculated = await api.calculateMatches(targetId, referenceDate);
        if (targetId === activeCandidateId) {
          setMatches(recalculated);
        }
        return recalculated;
      } catch (err) {
        const msg = err instanceof ApiError ? err.detail : 'Failed to recalculate matches.';
        setError(msg);
        return [];
      } finally {
        setLoadingMatches(false);
      }
    },
    [activeCandidateId],
  );

  const loadSyntheticFixtures = useCallback(async () => {
    setError(null);
    try {
      const loaded = await api.loadSyntheticFixtures();
      const candList = await api.listCandidates();
      setCandidates(candList);
      if (loaded.length > 0 && activeCandidateId === null) {
        const preferred =
          loaded.find((c) => c.full_name.includes('Fixture A')) ?? loaded[0];
        await selectCandidate(preferred.id);
      }
      return loaded;
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : 'Failed to load synthetic test fixtures.';
      setError(msg);
      return [];
    }
  }, [activeCandidateId, selectCandidate]);

  const selectDemoFixture = useCallback(
    async (fixtureKey: 'A' | 'B' | 'C') => {
      setError(null);
      try {
        const loaded = await api.loadSyntheticFixtures();
        const candList = await api.listCandidates();
        setCandidates(candList);
        const matchToken = `Fixture ${fixtureKey}`;
        const chosen =
          loaded.find((c) => c.full_name.includes(matchToken)) ??
          loaded.find((c) => c.full_name.includes('Fixture A')) ??
          loaded[0] ??
          null;
        if (chosen) {
          await selectCandidate(chosen.id);
        }
        return chosen;
      } catch (err) {
        const msg = err instanceof ApiError ? err.detail : 'Failed to load demo profile.';
        setError(msg);
        return null;
      }
    },
    [selectCandidate],
  );

  const deleteCandidate = useCallback(
    async (id: number) => {
      setError(null);
      try {
        await api.deleteCandidate(id);
        const remaining = candidates.filter((c) => c.id !== id);
        setCandidates(remaining);
        if (activeCandidateId === id) {
          const next = pickDefaultCandidate(remaining);
          await selectCandidate(next ? next.id : null);
        }
      } catch (err) {
        const msg = err instanceof ApiError ? err.detail : 'Failed to remove profile.';
        setError(msg);
      }
    },
    [candidates, activeCandidateId, selectCandidate],
  );

  const updateFounderInMatches = useCallback(
    (founderId: number, patch: Partial<FounderSummary>) => {
      setMatches((prev) =>
        prev.map((m) =>
          m.founder.id === founderId ? { ...m, founder: { ...m.founder, ...patch } } : m,
        ),
      );
    },
    [],
  );

  useEffect(() => {
    void refreshAll();
    // Initial workspace hydration
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{
        candidates,
        activeCandidate,
        activeCandidateId,
        matches,
        startups,
        loadingProfile,
        loadingMatches,
        syntheticDemoOnly,
        error,
        clearError,
        selectCandidate,
        deleteCandidate,
        refreshAll,
        refreshActiveCandidate,
        recalculateMatches,
        updateFounderInMatches,
        loadSyntheticFixtures,
        selectDemoFixture,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
