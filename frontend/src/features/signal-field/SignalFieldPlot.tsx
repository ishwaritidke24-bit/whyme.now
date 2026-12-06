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
}

const WIDTH = 760;
const HEIGHT = 430;
const PAD_LEFT = 62;
const PAD_RIGHT = 36;
const PAD_TOP = 28;
const PAD_BOTTOM = 50;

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
      labelDy: -8,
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
    const px = toSvgX(pt.plotX) + 11;
    const baseY = toSvgY(pt.plotY);
    const candidates = [-8, 14, -20, 24];
    let chosenDy = -8;
    for (const dy of candidates) {
      const ly = baseY + dy;
      const collides = placedLabels.some(
        (prev) => Math.abs(prev.x - px) < 78 && Math.abs(prev.y - ly) < 14,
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

export function SignalFieldPlot({
  matches,
  selectedStartupId,
  onSelectStartup,
}: SignalFieldPlotProps) {
  const [hovered, setHovered] = useState<PlottedStartupPoint | null>(null);
  const points = useMemo(() => aggregateStartupPoints(matches), [matches]);
  const activeInspect =
    hovered ?? points.find((p) => p.startupId === selectedStartupId) ?? points[0] ?? null;

  const ticks = [0, 25, 50, 75, 100];

  return (
    <div className="border border-rule bg-paper p-5 sm:p-6">
      {/* Clean Legend */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3 text-xs text-graphite">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-2 text-ink">
            <span className="inline-block h-3 w-3 rounded-full border border-ink bg-evidence" />
            Strong match &amp; timely signal
          </span>
          <span className="inline-flex items-center gap-2 text-ink">
            <span className="inline-block h-3 w-3 rounded-full border-2 border-ochre bg-paper" />
            Needs proof or dated update
          </span>
          <span className="inline-flex items-center gap-2 text-ink">
            <span className="inline-block h-3 w-3 rounded-full border-2 border-dashed border-vermilion bg-paper" />
            Older company signal
          </span>
        </div>
        <span className="text-xs text-graphite">Click any company to inspect founders</span>
      </div>

      {/* Interactive SVG Canvas */}
      <div className="relative overflow-x-auto">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label="Signal Field: How well you could contribute vs How fresh the company's public signals are"
          className="h-auto w-full min-w-[540px] select-none bg-[#FBF9F4]"
        >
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
                  stroke={tick === 50 ? '#C7C0B2' : '#EAE5DA'}
                  strokeDasharray={tick === 50 ? '4,4' : undefined}
                />
                <line
                  x1={PAD_LEFT}
                  y1={y}
                  x2={WIDTH - PAD_RIGHT}
                  y2={y}
                  stroke={tick === 50 ? '#C7C0B2' : '#EAE5DA'}
                  strokeDasharray={tick === 50 ? '4,4' : undefined}
                />
              </g>
            );
          })}

          {/* Calm Human Quadrant Labels */}
          <text
            x={WIDTH - PAD_RIGHT - 8}
            y={PAD_TOP + 16}
            textAnchor="end"
            className="fill-evidence font-sans text-xs font-medium"
          >
            Best fit · timely signal
          </text>
          <text
            x={PAD_LEFT + 8}
            y={PAD_TOP + 16}
            textAnchor="start"
            className="fill-graphite font-sans text-xs"
          >
            Strong fit · older update
          </text>
          <text
            x={PAD_LEFT + 8}
            y={HEIGHT - PAD_BOTTOM - 10}
            textAnchor="start"
            className="fill-graphite/80 font-sans text-xs"
          >
            Lower overlap
          </text>
          <text
            x={WIDTH - PAD_RIGHT - 8}
            y={HEIGHT - PAD_BOTTOM - 10}
            textAnchor="end"
            className="fill-graphite/80 font-sans text-xs"
          >
            Fresh news · lighter overlap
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
            y={HEIGHT - 10}
            textAnchor="middle"
            className="fill-ink font-sans text-xs font-medium"
          >
            How fresh the company&apos;s public signals are →
          </text>

          <text
            x={18}
            y={(PAD_TOP + HEIGHT - PAD_BOTTOM) / 2}
            textAnchor="middle"
            transform={`rotate(-90 18 ${(PAD_TOP + HEIGHT - PAD_BOTTOM) / 2})`}
            className="fill-ink font-sans text-xs font-medium"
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

            return (
              <g
                key={pt.startupId}
                role="button"
                tabIndex={0}
                aria-label={`${pt.startupName}: Contribution score ${pt.y}, Signal freshness ${pt.x}`}
                className="cursor-pointer focus:outline-none"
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
                    r={14}
                    fill="none"
                    stroke="#B83A2D"
                    strokeWidth={1.5}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHovered || isSelected ? 9 : 7.5}
                  fill={style.fill}
                  stroke={isSelected ? '#B83A2D' : style.stroke}
                  strokeWidth={isSelected ? 2.5 : 1.75}
                  strokeDasharray={style.dash}
                />
                <text
                  x={cx + 11}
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
      </div>

      {/* Live Hover / Focus Summary Strip */}
      {activeInspect && (
        <div className="mt-4 flex flex-col justify-between gap-2 border-t border-rule pt-3 sm:flex-row sm:items-center">
          <div>
            <span className="font-serif text-lg font-medium text-ink">
              {activeInspect.startupName}
            </span>
            <span className="ml-2 text-sm text-graphite">
              {activeInspect.sector} · {activeInspect.stage} · {activeInspect.city}
            </span>
          </div>
          <div className="flex flex-wrap gap-4 font-mono text-xs text-ink">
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
