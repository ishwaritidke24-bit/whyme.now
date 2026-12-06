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
  plotX: number; // Slightly jittered if overlapping identical coordinates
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
const PAD_LEFT = 58;
const PAD_RIGHT = 28;
const PAD_TOP = 26;
const PAD_BOTTOM = 46;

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
      labelDy: -7,
      researchStatus: top.research_status,
      topMatch: top,
      allFounderMatches: sorted,
    });
  }

  // Deterministic micro-offset only when multiple startups share identical (x, y) coords
  const bucketCounts = new Map<string, number>();
  for (const pt of rawPoints) {
    const key = `${Math.round(pt.x)}:${Math.round(pt.y)}`;
    const seen = bucketCounts.get(key) ?? 0;
    if (seen > 0) {
      const angle = (seen * 1.9);
      pt.plotX = Math.max(0, Math.min(100, pt.x + Math.cos(angle) * 2.2));
      pt.plotY = Math.max(0, Math.min(100, pt.y + Math.sin(angle) * 2.2));
    }
    bucketCounts.set(key, seen + 1);
  }

  // Deterministic label vertical placement to avoid adjacent SVG label collisions
  const sortedBySvgY = [...rawPoints].sort((a, b) => toSvgY(a.plotY) - toSvgY(b.plotY));
  const placedLabels: Array<{ x: number; y: number }> = [];
  for (const pt of sortedBySvgY) {
    const px = toSvgX(pt.plotX) + 10;
    const baseY = toSvgY(pt.plotY);
    const candidates = [-7, 13, -18, 22];
    let chosenDy = -7;
    for (const dy of candidates) {
      const ly = baseY + dy;
      const collides = placedLabels.some(
        (prev) => Math.abs(prev.x - px) < 72 && Math.abs(prev.y - ly) < 13,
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

  const midX = toSvgX(50);
  const midY = toSvgY(50);

  return (
    <div className="relative border border-rule bg-paper p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-xl font-medium">
            Signal Field — Contribution Potential vs. Signal Freshness
          </h2>
          <p className="text-xs text-graphite">
            Real backend scores plotted per startup. Hover or tab to inspect; click to open thesis
            preview.
          </p>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-graphite">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-ink bg-evidence" />
            Thesis Supported
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-ochre bg-paper" />
            Incomplete Evidence
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-dashed border-vermilion bg-paper" />
            Stale Signal
          </span>
        </div>
      </div>

      <div className="relative overflow-x-auto">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label="Signal Field interactive 2D scatter plot of Indian startups"
          className="h-auto w-full min-w-[540px] select-none bg-paper notebook-rule-bg"
        >
          {/* Plot border */}
          <rect
            x={PAD_LEFT}
            y={PAD_TOP}
            width={WIDTH - PAD_LEFT - PAD_RIGHT}
            height={HEIGHT - PAD_TOP - PAD_BOTTOM}
            fill="none"
            stroke="#D6D0C4"
            strokeWidth={1}
          />

          {/* Quadrant crosshairs */}
          <line
            x1={midX}
            y1={PAD_TOP}
            x2={midX}
            y2={HEIGHT - PAD_BOTTOM}
            stroke="#D6D0C4"
            strokeDasharray="4,4"
          />
          <line
            x1={PAD_LEFT}
            y1={midY}
            x2={WIDTH - PAD_RIGHT}
            y2={midY}
            stroke="#D6D0C4"
            strokeDasharray="4,4"
          />

          {/* Quadrant annotations */}
          <text
            x={WIDTH - PAD_RIGHT - 8}
            y={PAD_TOP + 16}
            textAnchor="end"
            className="fill-evidence font-mono text-[10px] uppercase"
          >
            Act This Week · Supported &amp; Fresh
          </text>
          <text
            x={PAD_LEFT + 8}
            y={PAD_TOP + 16}
            textAnchor="start"
            className="fill-ochre font-mono text-[10px] uppercase"
          >
            Strong Fit · Missing/Stale Signal
          </text>
          <text
            x={WIDTH - PAD_RIGHT - 8}
            y={HEIGHT - PAD_BOTTOM - 8}
            textAnchor="end"
            className="fill-graphite font-mono text-[10px] uppercase"
          >
            Fresh Signal · Deepen Proof
          </text>
          <text
            x={PAD_LEFT + 8}
            y={HEIGHT - PAD_BOTTOM - 8}
            textAnchor="start"
            className="fill-graphite font-mono text-[10px] uppercase"
          >
            Low Priority
          </text>

          {/* Axis ticks & labels */}
          {[0, 25, 50, 75, 100].map((tick) => (
            <g key={tick}>
              <text
                x={toSvgX(tick)}
                y={HEIGHT - PAD_BOTTOM + 16}
                textAnchor="middle"
                className="fill-graphite font-mono text-[10px]"
              >
                {tick}
              </text>
              <text
                x={PAD_LEFT - 10}
                y={toSvgY(tick) + 3}
                textAnchor="end"
                className="fill-graphite font-mono text-[10px]"
              >
                {tick}
              </text>
            </g>
          ))}

          <text
            x={(PAD_LEFT + WIDTH - PAD_RIGHT) / 2}
            y={HEIGHT - 8}
            textAnchor="middle"
            className="fill-ink font-mono text-[11px] uppercase tracking-wider"
          >
            Signal Freshness (Why Now Score) →
          </text>

          <text
            x={16}
            y={(PAD_TOP + HEIGHT - PAD_BOTTOM) / 2}
            textAnchor="middle"
            transform={`rotate(-90 16 ${(PAD_TOP + HEIGHT - PAD_BOTTOM) / 2})`}
            className="fill-ink font-mono text-[11px] uppercase tracking-wider"
          >
            Contribution Potential (Why Them + Why Me) →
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
                aria-label={`${pt.startupName}: Contribution Potential ${pt.y}, Signal Freshness ${pt.x}`}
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
                  r={isHovered || isSelected ? 9 : 7}
                  fill={style.fill}
                  stroke={isSelected ? '#B83A2D' : style.stroke}
                  strokeWidth={isSelected ? 2.5 : 1.75}
                  strokeDasharray={style.dash}
                />
                <text
                  x={cx + 10}
                  y={cy + pt.labelDy}
                  className={`font-sans text-[11px] ${
                    isSelected || isHovered ? 'fill-vermilion font-semibold' : 'fill-ink'
                  }`}
                >
                  {pt.startupName}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Compact Hover Research Annotation */}
        {hovered && (
          <div className="pointer-events-none mt-2 border border-ink bg-cardstock px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-serif text-sm font-semibold text-ink">
                {hovered.startupName} · {hovered.sector} ({hovered.stage}, {hovered.city})
              </span>
              <span className="font-mono text-[11px] tabular-nums text-ink">
                Contrib {hovered.y.toFixed(1)} · Freshness {hovered.x.toFixed(1)} · Rank{' '}
                {hovered.topMatch.overall_rank_score.toFixed(1)}
              </span>
            </div>
            <p className="mt-1 text-graphite">
              <strong>Why Now:</strong> {hovered.topMatch.why_now_summary}
            </p>
            <p className="mt-0.5 text-graphite">
              <strong>Why Me:</strong> {hovered.topMatch.why_me_summary}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
