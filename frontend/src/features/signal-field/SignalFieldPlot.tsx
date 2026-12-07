import { useMemo, useState } from 'react';
import type { RankedFounderMatch, ResearchStatus } from '../../types/api';

export interface PlottedStartupPoint {
  startupId: number;
  startupName: string;
  sector: string;
  stage: string;
  city: string;
  x: number; // Signal Freshness (Why Now) 0..100
  y: number; // Contribution Potential (Why Them + Why Me) 0..100
  plotX: number;
  plotY: number;
  labelDy: number;
  researchStatus: ResearchStatus;
  topMatch: RankedFounderMatch;
  allFounderMatches: RankedFounderMatch[];
}

interface SignalFieldPlotProps {
  matches: RankedFounderMatch[];
  selectedStartupId: number | null;
  onSelectStartup: (point: PlottedStartupPoint) => void;
  highlightedStatus?: ResearchStatus | null;
}

const WIDTH = 760;
const HEIGHT = 450;
const PAD_LEFT = 68;
const PAD_RIGHT = 40;
const PAD_TOP = 32;
const PAD_BOTTOM = 54;

function toSvgX(val: number): number {
  const clamped = Math.max(0, Math.min(100, val));
  return PAD_LEFT + (clamped / 100) * (WIDTH - PAD_LEFT - PAD_RIGHT);
}

function toSvgY(val: number): number {
  const clamped = Math.max(0, Math.min(100, val));
  return HEIGHT - PAD_BOTTOM - (clamped / 100) * (HEIGHT - PAD_TOP - PAD_BOTTOM);
}

function statusStyle(status: ResearchStatus): {
  fill: string;
  stroke: string;
  dash?: string;
} {
  switch (status) {
    case 'thesis_supported':
      return { fill: '#1E6B52', stroke: '#141210' };
    case 'signal_stale_warning':
      return { fill: '#FAF7F2', stroke: '#C84B31', dash: '3,2' };
    case 'incomplete_evidence':
      return { fill: '#FAF7F2', stroke: '#A6681B' };
    default:
      return { fill: '#E2DDD3', stroke: '#5F5A52' };
  }
}

export function aggregateStartupPoints(matches: RankedFounderMatch[]): PlottedStartupPoint[] {
  const byStartup = new Map<number, RankedFounderMatch[]>();
  for (const m of matches) {
    const list = byStartup.get(m.startup.id) ?? [];
    list.push(m);
    byStartup.set(m.startup.id, list);
  }

  const rawPoints: PlottedStartupPoint[] = [];
  for (const [, group] of byStartup.entries()) {
    const sorted = [...group].sort((a, b) => b.overall_rank_score - a.overall_rank_score);
    const top = sorted[0];
    rawPoints.push({
      startupId: top.startup.id,
      startupName: top.startup.name,
      sector: top.startup.sector,
      stage: top.startup.stage,
      city: top.startup.city,
      x: top.signal_freshness,
      y: top.contribution_potential,
      plotX: top.signal_freshness,
      plotY: top.contribution_potential,
      labelDy: -10,
      researchStatus: top.research_status,
      topMatch: top,
      allFounderMatches: sorted,
    });
  }

  const bucketCounts = new Map<string, number>();
  for (const pt of rawPoints) {
    const key = `${Math.round(pt.x)}:${Math.round(pt.y)}`;
    const seen = bucketCounts.get(key) ?? 0;
    if (seen > 0) {
      const angle = seen * 1.9;
      pt.plotX = Math.max(0, Math.min(100, pt.x + Math.cos(angle) * 2.2));
      pt.plotY = Math.max(0, Math.min(100, pt.y + Math.sin(angle) * 2.2));
    }
    bucketCounts.set(key, seen + 1);
  }

  const sortedBySvgY = [...rawPoints].sort((a, b) => toSvgY(a.plotY) - toSvgY(b.plotY));
  const placedLabels: Array<{ x: number; y: number }> = [];
  for (const pt of sortedBySvgY) {
    const px = toSvgX(pt.plotX) + 13;
    const baseY = toSvgY(pt.plotY);
    const candidates = [-10, 15, -22, 26];
    let chosenDy = -10;
    for (const dy of candidates) {
      const ly = baseY + dy;
      const collides = placedLabels.some(
        (prev) => Math.abs(prev.x - px) < 84 && Math.abs(prev.y - ly) < 14,
      );
      if (!collides) {
        chosenDy = dy;
        break;
      }
    }
    pt.labelDy = chosenDy;
    placedLabels.push({ x: px, y: baseY + chosenDy });
  }

  return rawPoints;
}

function describeOpportunityPosition(pt: PlottedStartupPoint): string {
  if (pt.x >= 50 && pt.y >= 50) {
    return 'Priority sweet spot: strong contribution fit with timely news.';
  }
  if (pt.x < 50 && pt.y >= 50) {
    return 'Strong contribution fit, though latest dated update is older or missing.';
  }
  if (pt.x >= 50 && pt.y < 50) {
    return 'Recent momentum, with lighter overlap to your current profile.';
  }
  return 'Exploratory match — lighter overlap or older company signal.';
}

export function SignalFieldPlot({
  matches,
  selectedStartupId,
  onSelectStartup,
  highlightedStatus = null,
}: SignalFieldPlotProps) {
  const [hovered, setHovered] = useState<PlottedStartupPoint | null>(null);
  const [legendFocus, setLegendFocus] = useState<ResearchStatus | null>(null);
  const points = useMemo(() => aggregateStartupPoints(matches), [matches]);
  const activeInspect =
    hovered ?? points.find((p) => p.startupId === selectedStartupId) ?? null;

  const activeDimFilter = legendFocus ?? highlightedStatus;
  const ticks = [0, 25, 50, 75, 100];
  const sweetSpotX = toSvgX(100);
  const sweetSpotY = toSvgY(100);

  return (
    <div className="rounded-3xl border border-rule bg-white p-5 shadow-soft sm:p-6">
      {/* Clickable Legend Pills */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3.5 text-xs text-graphite">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              {
                status: 'thesis_supported' as ResearchStatus,
                label: 'Priority · Strong fit & timely',
                dot: 'border border-ink bg-evidence',
              },
              {
                status: 'incomplete_evidence' as ResearchStatus,
                label: 'Needs proof / date',
                dot: 'border-2 border-ochre bg-paper',
              },
              {
                status: 'signal_stale_warning' as ResearchStatus,
                label: 'Older signal',
                dot: 'border-2 border-dashed border-vermilion bg-paper',
              },
            ] as const
          ).map((item) => {
            const isActive = legendFocus === item.status;
            return (
              <button
                key={item.status}
                type="button"
                onClick={() =>
                  setLegendFocus((cur) => (cur === item.status ? null : item.status))
                }
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 transition-all ${
                  isActive
                    ? 'border-ink bg-ink text-paper font-medium'
                    : 'border-rule bg-paper text-ink hover:border-ink/40'
                }`}
              >
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${item.dot}`} />
                {item.label}
              </button>
            );
          })}
        </div>
        <span className="text-xs text-graphite">Hover to trace axes · Click to lock brief</span>
      </div>

      {/* Interactive Opportunity Radar SVG */}
      <div className="relative overflow-x-auto rounded-2xl border border-rule/80 bg-[#FCFBF8]">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label="Signal Field: How well you could contribute vs How fresh the company's public signals are"
          className="h-auto w-full min-w-[540px] select-none"
        >
          <defs>
            <radialGradient id="priorityAura" cx="100%" cy="0%" r="85%">
              <stop offset="0%" stopColor="#1E6B52" stopOpacity="0.14" />
              <stop offset="65%" stopColor="#1E6B52" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#1E6B52" stopOpacity="0" />
            </radialGradient>
            <clipPath id="plotAreaClip">
              <rect
                x={PAD_LEFT}
                y={PAD_TOP}
                width={WIDTH - PAD_LEFT - PAD_RIGHT}
                height={HEIGHT - PAD_TOP - PAD_BOTTOM}
              />
            </clipPath>
          </defs>

          {/* Soft Priority Aura + Concentric Opportunity Arcs radiating from (100,100) */}
          <g clipPath="url(#plotAreaClip)">
            <rect
              x={PAD_LEFT}
              y={PAD_TOP}
              width={WIDTH - PAD_LEFT - PAD_RIGHT}
              height={HEIGHT - PAD_TOP - PAD_BOTTOM}
              fill="url(#priorityAura)"
            />
            {[135, 250, 375].map((r) => (
              <circle
                key={r}
                cx={sweetSpotX}
                cy={sweetSpotY}
                r={r}
                fill="none"
                stroke="#1E6B52"
                strokeOpacity={0.14}
                strokeDasharray="3,5"
              />
            ))}
          </g>

          {/* Subtle Grid Lines */}
          {ticks.map((tick) => {
            const x = toSvgX(tick);
            const y = toSvgY(tick);
            return (
              <g key={tick}>
                <line
                  x1={x}
                  y1={PAD_TOP}
                  x2={x}
                  y2={HEIGHT - PAD_BOTTOM}
                  stroke={tick === 50 ? '#BDB5A5' : '#EFECE4'}
                  strokeWidth={tick === 50 ? 1.1 : 1}
                  strokeDasharray={tick === 50 ? '4,4' : undefined}
                />
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke={tick === 50 ? '#BDB5A5' : '#EFECE4'}
                  strokeWidth={tick === 50 ? 1.1 : 1}
                  strokeDasharray={tick === 50 ? '4,4' : undefined}
                />
              </g>
            );
          })}

          {/* Dynamic Axis Projection Lines on Hover or Selection */}
          {activeInspect && (
            <g>
              <line
                x1={toSvgX(activeInspect.plotX)}
                y1={toSvgY(activeInspect.plotY)}
                x2={toSvgX(activeInspect.plotX)}
                y2={HEIGHT - PAD_BOTTOM}
                stroke="#C84B31"
                strokeOpacity={0.45}
                strokeWidth={1.2}
                strokeDasharray="3,3"
              />
              <line
                x1={PAD_LEFT}
                y1={toSvgY(activeInspect.plotY)}
                x2={toSvgX(activeInspect.plotX)}
                y2={toSvgY(activeInspect.plotY)}
                stroke="#C84B31"
                strokeOpacity={0.45}
                strokeWidth={1.2}
                strokeDasharray="3,3"
              />
            </g>
          )}

          {/* Quadrant Editorial Whispers */}
          <text
            x={WIDTH - PAD_RIGHT - 12}
            y={PAD_TOP + 20}
            textAnchor="end"
            className="fill-evidence font-sans text-xs font-semibold"
          >
            PRIORITY · Great fit + fresh news
          </text>
          <text
            x={PAD_LEFT + 12}
            y={PAD_TOP + 20}
            textAnchor="start"
            className="fill-ochre font-sans text-xs font-medium"
          >
            Strong fit · older update
          </text>
          <text
            x={PAD_LEFT + 12}
            y={HEIGHT - PAD_BOTTOM - 12}
            textAnchor="start"
            className="fill-graphite/75 font-sans text-xs"
          >
            Exploratory
          </text>
          <text
            x={WIDTH - PAD_RIGHT - 12}
            y={HEIGHT - PAD_BOTTOM - 12}
            textAnchor="end"
            className="fill-graphite font-sans text-xs"
          >
            Fresh news · lighter fit
          </text>

          {/* Clean Axes */}
          <line
            x1={PAD_LEFT}
            y1={HEIGHT - PAD_BOTTOM}
            x2={WIDTH - PAD_RIGHT}
            y2={HEIGHT - PAD_BOTTOM}
            stroke="#161412"
            strokeWidth={1.2}
          />
          <line
            x1={PAD_LEFT}
            y1={PAD_TOP}
            x2={PAD_LEFT}
            y2={HEIGHT - PAD_BOTTOM}
            stroke="#161412"
            strokeWidth={1.2}
          />

          {/* Axis Ticks */}
          {ticks.map((tick) => (
            <g key={`lbl-${tick}`}>
              <text
                x={toSvgX(tick)}
                y={HEIGHT - PAD_BOTTOM + 18}
                textAnchor="middle"
                className="fill-graphite font-mono text-[11px]"
              >
                {tick}
              </text>
              <text
                x={PAD_LEFT - 10}
                y={toSvgY(tick) + 4}
                textAnchor="end"
                className="fill-graphite font-mono text-[11px]"
              >
                {tick}
              </text>
            </g>
          ))}

          {/* Plain Axis Labels */}
          <text
            x={(PAD_LEFT + WIDTH - PAD_RIGHT) / 2}
            y={HEIGHT - 12}
            textAnchor="middle"
            className="fill-ink font-sans text-xs font-semibold"
          >
            How fresh the company&apos;s public signals are →
          </text>

          <text
            x={20}
            y={(PAD_TOP + HEIGHT - PAD_BOTTOM) / 2}
            textAnchor="middle"
            transform={`rotate(-90 20 ${(PAD_TOP + HEIGHT - PAD_BOTTOM) / 2})`}
            className="fill-ink font-sans text-xs font-semibold"
          >
            How well you could contribute →
          </text>

          {/* Startup Nodes */}
          {points.map((pt) => {
            const cx = toSvgX(pt.plotX);
            const cy = toSvgY(pt.plotY);
            const isSelected = pt.startupId === selectedStartupId;
            const isHovered = hovered?.startupId === pt.startupId;
            const style = statusStyle(pt.researchStatus);
            const isDimmed =
              activeDimFilter !== null &&
              pt.researchStatus !== activeDimFilter &&
              !isSelected &&
              !isHovered;
            const radius =
              isHovered || isSelected
                ? 10.5
                : Math.max(6.5, Math.min(9.5, 5.5 + pt.topMatch.overall_rank_score / 20));

            return (
              <g
                key={pt.startupId}
                role="button"
                tabIndex={0}
                aria-label={`${pt.startupName}: Contribution score ${pt.y}, Signal freshness ${pt.x}`}
                className="cursor-pointer focus:outline-none"
                style={{ opacity: isDimmed ? 0.25 : 1, transition: 'opacity 160ms ease' }}
                onMouseEnter={() => setHovered(pt)}
                onMouseLeave={() =>
                  setHovered((cur) => (cur?.startupId === pt.startupId ? null : cur))
                }
                onFocus={() => setHovered(pt)}
                onBlur={() =>
                  setHovered((cur) => (cur?.startupId === pt.startupId ? null : cur))
                }
                onClick={() => onSelectStartup(pt)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectStartup(pt);
                  }
                }}
              >
                {isSelected && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={16}
                    fill="#C84B31"
                    fillOpacity={0.1}
                    stroke="#C84B31"
                    strokeWidth={1.75}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill={style.fill}
                  stroke={isSelected ? '#C84B31' : style.stroke}
                  strokeWidth={isSelected ? 2.5 : 1.75}
                  strokeDasharray={style.dash}
                />
                <text
                  x={cx + 13}
                  y={cy + pt.labelDy}
                  className={`font-sans text-xs ${
                    isSelected || isHovered
                      ? 'fill-vermilion font-semibold'
                      : 'fill-ink font-medium'
                  }`}
                >
                  {pt.startupName}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Live Floating Glass/Paper Hover Tooltip */}
        {hovered && (
          <div
            role="status"
            style={{
              left: `${Math.min(68, Math.max(4, (toSvgX(hovered.plotX) / WIDTH) * 100))}%`,
              top: `${Math.min(66, Math.max(8, (toSvgY(hovered.plotY) / HEIGHT) * 100 + 4))}%`,
            }}
            className="pointer-events-none absolute z-20 w-64 rounded-2xl border border-ink/20 bg-white/95 p-3.5 shadow-elevated backdrop-blur-sm"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-serif text-lg text-ink">{hovered.startupName}</span>
              <span className="rounded-full bg-vermilion/10 px-2 py-0.5 font-mono text-xs font-semibold text-vermilion">
                {hovered.topMatch.overall_rank_score.toFixed(1)}
              </span>
            </div>
            <div className="text-xs text-graphite">
              {hovered.topMatch.founder.full_name} · {hovered.stage}
            </div>
            <p className="mt-1.5 text-xs leading-snug text-ink/85 line-clamp-2">
              {hovered.topMatch.why_now_summary}
            </p>
            <div className="mt-2 font-mono text-[11px] font-medium text-vermilion">
              Click to pin details →
            </div>
          </div>
        )}
      </div>

      {/* Live Position Summary Footer */}
      {activeInspect ? (
        <div className="mt-4 flex flex-col justify-between gap-2 border-t border-rule pt-3.5 sm:flex-row sm:items-center">
          <div>
            <span className="font-serif text-xl text-ink">{activeInspect.startupName}</span>
            <span className="ml-2.5 text-sm text-graphite">
              {describeOpportunityPosition(activeInspect)}
            </span>
          </div>
          <div className="flex shrink-0 flex-wrap gap-4 font-mono text-xs text-ink">
            <span>Contribution {activeInspect.y.toFixed(1)}</span>
            <span>Freshness {activeInspect.x.toFixed(1)}</span>
            <span className="font-semibold text-vermilion">
              Match {activeInspect.topMatch.overall_rank_score.toFixed(1)}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-4 border-t border-rule pt-3.5 text-xs text-graphite">
          Hover any company dot to preview scores, or click one to inspect details on the right.
        </div>
      )}
    </div>
  );
}
