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
      return { fill: '#265947', stroke: '#181816' };
    case 'signal_stale_warning':
      return { fill: '#F7F4ED', stroke: '#B83A2D', dash: '3,2' };
    case 'incomplete_evidence':
      return { fill: '#F7F4ED', stroke: '#9E6316' };
    default:
      return { fill: '#D6D0C4', stroke: '#5C5A54' };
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
      labelDy: -9,
      researchStatus: top.research_status,
      topMatch: top,
      allFounderMatches: sorted,
    });
  }

  // Deterministic micro-offset only when multiple startups share identical coordinates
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

  // Deterministic label placement to prevent adjacent labels from colliding
  const sortedBySvgY = [...rawPoints].sort((a, b) => toSvgY(a.plotY) - toSvgY(b.plotY));
  const placedLabels: Array<{ x: number; y: number }> = [];
  for (const pt of sortedBySvgY) {
    const px = toSvgX(pt.plotX) + 12;
    const baseY = toSvgY(pt.plotY);
    const candidates = [-9, 15, -21, 25];
    let chosenDy = -9;
    for (const dy of candidates) {
      const ly = baseY + dy;
      const collides = placedLabels.some(
        (prev) => Math.abs(prev.x - px) < 82 && Math.abs(prev.y - ly) < 14,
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
    return 'High priority: strong alignment with timely public news.';
  }
  if (pt.x < 50 && pt.y >= 50) {
    return 'Strong fit, though latest dated update is older or missing.';
  }
  if (pt.x >= 50 && pt.y < 50) {
    return 'Recent public momentum, with lighter overlap to your current profile.';
  }
  return 'Early exploratory match — lighter stack overlap or older signal.';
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
    hovered ?? points.find((p) => p.startupId === selectedStartupId) ?? points[0] ?? null;

  const activeDimFilter = legendFocus ?? highlightedStatus;
  const ticks = [0, 25, 50, 75, 100];
  const midX = toSvgX(50);
  const midY = toSvgY(50);

  return (
    <div className="border border-rule bg-paper p-5 sm:p-6">
      {/* Interactive Status Legend (hover or click to isolate visually) */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3 text-xs text-graphite">
        <div className="flex flex-wrap items-center gap-3">
          {(
            [
              {
                status: 'thesis_supported' as ResearchStatus,
                label: 'Best fit & timely news',
                dot: 'border border-ink bg-evidence',
              },
              {
                status: 'incomplete_evidence' as ResearchStatus,
                label: 'Needs stronger proof / date',
                dot: 'border-2 border-ochre bg-paper',
              },
              {
                status: 'signal_stale_warning' as ResearchStatus,
                label: 'Older company signal',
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
                className={`inline-flex items-center gap-2 border px-2.5 py-1 transition-colors ${
                  isActive
                    ? 'border-ink bg-cardstock text-ink font-medium'
                    : 'border-transparent text-ink hover:border-rule hover:bg-cardstock/50'
                }`}
              >
                <span className={`inline-block h-3 w-3 rounded-full ${item.dot}`} />
                {item.label}
              </button>
            );
          })}
        </div>
        <span className="text-xs text-graphite">
          Hover any circle to preview · Click to inspect founders
        </span>
      </div>

      {/* Interactive SVG Canvas with Live Hover Tooltip */}
      <div className="relative overflow-x-auto">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label="Signal Field: How well you could contribute vs How fresh the company's public signals are"
          className="h-auto w-full min-w-[540px] select-none bg-[#FBF9F4]"
        >
          {/* Priority Top-Right Quadrant Soft Highlight */}
          <rect
            x={midX}
            y={PAD_TOP}
            width={WIDTH - PAD_RIGHT - midX}
            height={midY - PAD_TOP}
            fill="#265947"
            fillOpacity={0.055}
          />
          <rect
            x={PAD_LEFT}
            y={PAD_TOP}
            width={midX - PAD_LEFT}
            height={midY - PAD_TOP}
            fill="#9E6316"
            fillOpacity={0.025}
          />

          {/* Subtle grid lines */}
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
                  stroke={tick === 50 ? '#B7B0A1' : '#EAE5DA'}
                  strokeWidth={tick === 50 ? 1.15 : 1}
                  strokeDasharray={tick === 50 ? '4,4' : undefined}
                />
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke={tick === 50 ? '#B7B0A1' : '#EAE5DA'}
                  strokeWidth={tick === 50 ? 1.15 : 1}
                  strokeDasharray={tick === 50 ? '4,4' : undefined}
                />
              </g>
            );
          })}

          {/* Clear Quadrant Guidance */}
          <text
            x={WIDTH - PAD_RIGHT - 10}
            y={PAD_TOP + 18}
            textAnchor="end"
            className="fill-evidence font-sans text-xs font-semibold"
          >
            PRIORITY · Great fit + fresh news
          </text>
          <text
            x={PAD_LEFT + 10}
            y={PAD_TOP + 18}
            textAnchor="start"
            className="fill-ochre font-sans text-xs font-medium"
          >
            Strong fit · older update
          </text>
          <text
            x={PAD_LEFT + 10}
            y={HEIGHT - PAD_BOTTOM - 10}
            textAnchor="start"
            className="fill-graphite/80 font-sans text-xs"
          >
            Lighter fit · older update
          </text>
          <text
            x={WIDTH - PAD_RIGHT - 10}
            y={HEIGHT - PAD_BOTTOM - 10}
            textAnchor="end"
            className="fill-graphite font-sans text-xs"
          >
            Timely news · lighter fit
          </text>

          {/* Axes */}
          <line
            x1={PAD_LEFT}
            y1={HEIGHT - PAD_BOTTOM}
            x2={WIDTH - PAD_RIGHT}
            y2={HEIGHT - PAD_BOTTOM}
            stroke="#181816"
            strokeWidth={1.25}
          />
          <line
            x1={PAD_LEFT}
            y1={PAD_TOP}
            x2={PAD_LEFT}
            y2={HEIGHT - PAD_BOTTOM}
            stroke="#181816"
            strokeWidth={1.25}
          />

          {/* Numeric axis ticks */}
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

          {/* Plain Human Axis Labels */}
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
            const radius = isHovered || isSelected ? 10 : Math.max(6.5, Math.min(9.5, 5.5 + pt.topMatch.overall_rank_score / 20));

            return (
              <g
                key={pt.startupId}
                role="button"
                tabIndex={0}
                aria-label={`${pt.startupName}: Contribution score ${pt.y}, Signal freshness ${pt.x}`}
                className="cursor-pointer focus:outline-none"
                style={{ opacity: isDimmed ? 0.28 : 1, transition: 'opacity 160ms ease' }}
                onMouseEnter={() => setHovered(pt)}
                onMouseLeave={() => setHovered((cur) => (cur?.startupId === pt.startupId ? null : cur))}
                onFocus={() => setHovered(pt)}
                onBlur={() => setHovered((cur) => (cur?.startupId === pt.startupId ? null : cur))}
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
                    r={15}
                    fill="#B83A2D"
                    fillOpacity={0.08}
                    stroke="#B83A2D"
                    strokeWidth={1.75}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill={style.fill}
                  stroke={isSelected ? '#B83A2D' : style.stroke}
                  strokeWidth={isSelected ? 2.5 : 1.75}
                  strokeDasharray={style.dash}
                />
                <text
                  x={cx + 12}
                  y={cy + pt.labelDy}
                  className={`font-sans text-xs ${
                    isSelected || isHovered ? 'fill-vermilion font-semibold' : 'fill-ink font-medium'
                  }`}
                >
                  {pt.startupName}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Live Floating Tooltip when hovering a dot */}
        {hovered && (
          <div
            role="status"
            style={{
              left: `${Math.min(72, Math.max(4, (toSvgX(hovered.plotX) / WIDTH) * 100))}%`,
              top: `${Math.min(68, Math.max(8, (toSvgY(hovered.plotY) / HEIGHT) * 100 + 4))}%`,
            }}
            className="pointer-events-none absolute z-20 w-64 border border-ink bg-paper p-3 shadow-md"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-serif text-base font-semibold text-ink">
                {hovered.startupName}
              </span>
              <span className="font-mono text-xs font-semibold text-vermilion">
                {hovered.topMatch.overall_rank_score.toFixed(1)}
              </span>
            </div>
            <div className="text-xs text-graphite">
              {hovered.topMatch.founder.full_name} · {hovered.stage}
            </div>
            <p className="mt-1.5 text-xs leading-snug text-ink/90 line-clamp-2">
              {hovered.topMatch.why_now_summary}
            </p>
            <div className="mt-1.5 font-mono text-[11px] text-vermilion">
              Click to pin details →
            </div>
          </div>
        )}
      </div>

      {/* Live Summary & Interpretation Bar */}
      {activeInspect && (
        <div className="mt-4 flex flex-col justify-between gap-2 border-t border-rule pt-3 sm:flex-row sm:items-center">
          <div>
            <span className="font-serif text-lg font-medium text-ink">
              {activeInspect.startupName}
            </span>
            <span className="ml-2 text-sm text-graphite">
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
      )}
    </div>
  );
}
