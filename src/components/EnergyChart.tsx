import React, { useState } from 'react';
import { EnergySample } from '../physics/types';

interface EnergyChartProps {
  history: EnergySample[];
  compact?: boolean;
}

export const EnergyChart: React.FC<EnergyChartProps> = ({ history, compact = false }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [mode, setMode] = useState<'energy' | 'drift'>('energy');

  const width = compact ? 360 : 520;
  const height = compact ? 128 : 164;
  const padL = 44;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  if (history.length < 2) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-slate-400 font-mono-tabular">
        Collecting energy telemetry samples...
      </div>
    );
  }

  const minT = history[0].t;
  const maxT = Math.max(minT + 0.001, history[history.length - 1].t);

  let minY = Infinity;
  let maxY = -Infinity;

  if (mode === 'energy') {
    for (const s of history) {
      if (s.kinetic < minY) minY = s.kinetic;
      if (s.kinetic > maxY) maxY = s.kinetic;
      if (s.potential < minY) minY = s.potential;
      if (s.potential > maxY) maxY = s.potential;
      if (s.total < minY) minY = s.total;
      if (s.total > maxY) maxY = s.total;
    }
    const span = Math.max(1e-7, maxY - minY);
    minY -= span * 0.1;
    maxY += span * 0.1;
  } else {
    minY = 0;
    maxY = Math.max(0.01, ...history.map((s) => s.driftPct)) * 1.15;
  }

  const toX = (t: number) => padL + ((t - minT) / (maxT - minT)) * plotW;
  const toY = (v: number) => padT + (1 - (v - minY) / Math.max(1e-9, maxY - minY)) * plotH;

  const buildPath = (getter: (s: EnergySample) => number) =>
    history
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${toX(s.t).toFixed(1)} ${toY(getter(s)).toFixed(1)}`)
      .join(' ');

  const latest = history[history.length - 1];
  const inspected = hoverIdx !== null && history[hoverIdx] ? history[hoverIdx] : latest;

  const formatSci = (val: number) => {
    const abs = Math.abs(val);
    if (abs === 0) return '0.000';
    if (abs >= 0.01 && abs < 1000) return val.toFixed(4);
    return val.toExponential(2);
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
    const idx = Math.round(frac * (history.length - 1));
    setHoverIdx(idx);
  };

  return (
    <div className="w-full select-none">
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-3 text-[11px] font-mono-tabular">
          {mode === 'energy' ? (
            <>
              <span className="text-sky-400">K {formatSci(inspected.kinetic)}</span>
              <span className="text-slate-600">·</span>
              <span className="text-amber-400">U {formatSci(inspected.potential)}</span>
              <span className="text-slate-600">·</span>
              <span className="text-emerald-400 font-semibold">E {formatSci(inspected.total)}</span>
            </>
          ) : (
            <span className={inspected.driftPct > 1 ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
              |ΔE / E₀| = {inspected.driftPct < 0.001 ? inspected.driftPct.toExponential(2) : inspected.driftPct.toFixed(4)}%
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-md p-0.5">
          <button
            type="button"
            onClick={() => setMode('energy')}
            className={`px-2 py-0.5 text-[11px] rounded transition-colors whitespace-nowrap ${
              mode === 'energy'
                ? 'bg-slate-800 text-slate-100 font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            K / U / E
          </button>
          <button
            type="button"
            onClick={() => setMode('drift')}
            className={`px-2 py-0.5 text-[11px] rounded transition-colors whitespace-nowrap ${
              mode === 'drift'
                ? 'bg-slate-800 text-slate-100 font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Drift %
          </button>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block cursor-crosshair bg-[#060a14] border border-slate-800/80 rounded-lg"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((frac) => {
          const y = padT + frac * plotH;
          const val = maxY - frac * (maxY - minY);
          return (
            <g key={frac}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="rgba(148,163,184,0.14)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 5}
                y={y + 3}
                textAnchor="end"
                fill="#64748b"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                {mode === 'drift' ? `${val.toFixed(val < 0.1 ? 3 : 1)}%` : formatSci(val)}
              </text>
            </g>
          );
        })}

        {/* Zero energy line if inside bounds */}
        {mode === 'energy' && minY < 0 && maxY > 0 && (
          <line
            x1={padL}
            y1={toY(0)}
            x2={width - padR}
            y2={toY(0)}
            stroke="rgba(148,163,184,0.32)"
            strokeWidth="1"
          />
        )}

        {mode === 'energy' ? (
          <>
            <path d={buildPath((s) => s.kinetic)} fill="none" stroke="#38bdf8" strokeWidth="1.5" opacity="0.88" />
            <path d={buildPath((s) => s.potential)} fill="none" stroke="#f59e0b" strokeWidth="1.5" opacity="0.88" />
            <path d={buildPath((s) => s.total)} fill="none" stroke="#34d399" strokeWidth="2.1" />
          </>
        ) : (
          <path
            d={buildPath((s) => s.driftPct)}
            fill="none"
            stroke={latest.driftPct > 1 ? '#fb7185' : '#34d399'}
            strokeWidth="2"
          />
        )}

        {/* Interactive crosshair */}
        {hoverIdx !== null && history[hoverIdx] && (
          <line
            x1={toX(history[hoverIdx].t)}
            y1={padT}
            x2={toX(history[hoverIdx].t)}
            y2={height - padB}
            stroke="rgba(226,232,240,0.45)"
            strokeWidth="1"
          />
        )}

        {/* Time axis labels */}
        <text x={padL} y={height - 6} fill="#64748b" fontSize="9" fontFamily="JetBrains Mono, monospace">
          t = {minT.toFixed(2)} yr
        </text>
        <text
          x={width - padR}
          y={height - 6}
          textAnchor="end"
          fill="#94a3b8"
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
        >
          t = {inspected.t.toFixed(2)} yr
        </text>
      </svg>
    </div>
  );
};
