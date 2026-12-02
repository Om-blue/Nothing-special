import React, { useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Sliders,
  Eye,
  Orbit,
  Activity,
  Plus,
  Trash2,
  Crosshair,
  Camera,
  Maximize2,
  Minimize2,
  Compass,
} from 'lucide-react';
import {
  CameraViewMode,
  CelestialBody,
  EnergySample,
  IntegratorType,
  PresetId,
  SimulationParams,
  SimulationTelemetry,
  VisualToggles,
} from '../physics/types';
import { G_ASTRO, PRESET_LIST } from '../physics/presets';
import { EnergyChart } from './EnergyChart';

type DockTab = 'physics' | 'visuals' | 'bodies' | 'telemetry' | null;

interface ControlDockProps {
  presetId: PresetId;
  params: SimulationParams;
  visuals: VisualToggles;
  telemetry: SimulationTelemetry;
  energyHistory: EnergySample[];
  bodies: CelestialBody[];
  selectedBodyId: string | null;
  followBodyId: string | null;
  cameraMode: CameraViewMode;
  isFullscreen: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onToggleFullscreen: () => void;
  onSelectPreset: (id: PresetId) => void;
  onUpdateParams: (patch: Partial<SimulationParams>) => void;
  onUpdateVisuals: (patch: Partial<VisualToggles>) => void;
  onReset: () => void;
  onStepOnce: () => void;
  onSelectBody: (id: string | null) => void;
  onSetCameraView: (bodyId: string | null, mode: CameraViewMode) => void;
  onUpdateBodyMass: (id: string, mass: number) => void;
  onBoostBodyVel: (id: string, factor: number) => void;
  onAddBody: (kind: 'planet' | 'comet' | 'star') => void;
  onRemoveBody: (id: string) => void;
  onCameraPreset: (view: 'oblique' | 'top' | 'edge') => void;
}

interface ParamSliderRowProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  precision?: number;
  onChange: (val: number) => void;
}

const ParamSliderRow: React.FC<ParamSliderRowProps> = ({
  label,
  unit,
  value,
  min,
  max,
  step,
  precision = 3,
  onChange,
}) => {
  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = parseFloat(e.target.value);
    if (!Number.isNaN(parsed)) {
      onChange(Math.max(min, Math.min(max * 4, parsed)));
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-slate-300 font-medium">{label}</span>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            value={Number(value.toFixed(precision))}
            step={step}
            onChange={handleInput}
            aria-label={label}
            className="w-20 px-2 py-0.5 text-right text-xs font-mono-tabular bg-[#0b1222] border border-slate-700/80 rounded text-slate-100 focus:outline-none focus:border-sky-400"
          />
          <span className="text-[11px] font-mono-tabular text-slate-400 w-10 truncate">{unit}</span>
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="obs-slider"
      />
    </div>
  );
};

export const ControlDock: React.FC<ControlDockProps> = ({
  presetId,
  params,
  visuals,
  telemetry,
  energyHistory,
  bodies,
  selectedBodyId,
  followBodyId,
  cameraMode,
  isFullscreen,
  collapsed,
  onToggleCollapse,
  onToggleFullscreen,
  onSelectPreset,
  onUpdateParams,
  onUpdateVisuals,
  onReset,
  onStepOnce,
  onSelectBody,
  onSetCameraView,
  onUpdateBodyMass,
  onBoostBodyVel,
  onAddBody,
  onRemoveBody,
  onCameraPreset,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('physics');
  const selectedBody = bodies.find((b) => b.id === selectedBodyId) ?? bodies[1] ?? bodies[0];

  const toggleTab = (tab: Exclude<DockTab, null>) => {
    setActiveTab((prev) => (prev === tab ? null : tab));
  };

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[min(1020px,96vw)] pointer-events-none flex flex-col items-center">
      {/* Top Handle Strip: Collapse & Fullscreen */}
      <div className="pointer-events-auto mb-1.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-300 bg-[#080d1a]/95 hover:bg-[#0f172a] border border-slate-800 rounded-md transition-colors whitespace-nowrap"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{collapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title="Toggle Fullscreen (F)"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 bg-[#080d1a]/95 hover:bg-[#0f172a] border border-slate-800 rounded-md transition-colors whitespace-nowrap"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
        </button>
      </div>

      {/* Main Collapsible Dock Container */}
      <div
        className={`w-full pointer-events-auto transition-all duration-200 ease-out origin-bottom ${
          collapsed
            ? 'opacity-0 translate-y-6 pointer-events-none h-0 overflow-hidden'
            : 'opacity-100 translate-y-0'
        }`}
      >
        {/* Expandable Inspector Drawer Above Main Bar */}
        {activeTab !== null && (
          <div className="mb-2 bg-[#080d1a]/95 border border-slate-800 rounded-xl p-4 shadow-2xl max-h-[44vh] overflow-y-auto obs-scroll">
            {activeTab === 'physics' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* Column 1: Core Gravitational Parameters */}
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-200">Environmental Constants</h3>
                    <button
                      type="button"
                      onClick={() => onUpdateParams({ G: G_ASTRO })}
                      className="text-[11px] text-sky-400 hover:text-sky-300"
                    >
                      Reset G = 4π²
                    </button>
                  </div>
                  <ParamSliderRow
                    label="Gravitational Constant G"
                    unit="AU³/Myr²"
                    value={params.G}
                    min={5}
                    max={120}
                    step={0.5}
                    precision={2}
                    onChange={(G) => onUpdateParams({ G })}
                  />
                  <ParamSliderRow
                    label="Softening Factor ε"
                    unit="AU"
                    value={params.softening}
                    min={0.001}
                    max={0.5}
                    step={0.002}
                    precision={3}
                    onChange={(softening) => onUpdateParams({ softening })}
                  />
                </div>

                {/* Column 2: Time Integration & Stability */}
                <div className="space-y-3.5">
                  <h3 className="text-xs font-semibold text-slate-200">Numerical Integration</h3>
                  <ParamSliderRow
                    label="Time Step Δt"
                    unit="yr"
                    value={params.dt}
                    min={0.0002}
                    max={0.035}
                    step={0.0002}
                    precision={4}
                    onChange={(dt) => onUpdateParams({ dt })}
                  />
                  <ParamSliderRow
                    label="Playback Speed"
                    unit="yr/s"
                    value={params.timeScale}
                    min={0.02}
                    max={2.5}
                    step={0.02}
                    precision={2}
                    onChange={(timeScale) => onUpdateParams({ timeScale })}
                  />
                </div>

                {/* Column 3: Integrator Method & Quick Experiments */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-slate-200">Integrator Algorithm</h3>
                  <div className="grid grid-cols-3 gap-1.5 bg-[#050811] p-1 rounded-lg border border-slate-800">
                    {(
                      [
                        { id: 'verlet', label: 'Verlet' },
                        { id: 'euler', label: 'Euler' },
                        { id: 'rk4', label: 'RK4' },
                      ] as Array<{ id: IntegratorType; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateParams({ integrator: opt.id })}
                        className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          params.integrator === opt.id
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    {params.integrator === 'verlet' &&
                      'Symplectic Kick-Drift-Kick preserves phase-space area and bounds long-term energy drift.'}
                    {params.integrator === 'euler' &&
                      'Non-symplectic 1st-order step. Raise Δt to 0.02 yr to witness artificial outward spiral.'}
                    {params.integrator === 'rk4' &&
                      '4th-order Runge-Kutta evaluates four sub-slopes per step for ultra-high short-term precision.'}
                  </p>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onUpdateParams({ integrator: 'euler', dt: 0.022 })}
                      className="px-2.5 py-1 text-[11px] text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-md transition-colors whitespace-nowrap"
                    >
                      Test Euler Drift
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateParams({ integrator: 'verlet', dt: 0.0015 })}
                      className="px-2.5 py-1 text-[11px] text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-md transition-colors whitespace-nowrap"
                    >
                      Restore Verlet
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'visuals' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* Layer Toggles */}
                <div className="md:col-span-2 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-200">3D Observatory Layers</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'showGravityWell', label: 'Spacetime Well' },
                        { key: 'showTrails', label: 'Orbital Trails' },
                        { key: 'showVectors', label: 'v & a Vectors' },
                        { key: 'showKeplerAreas', label: 'Kepler Areas' },
                        { key: 'showLabels', label: 'Body Labels' },
                        { key: 'showBloom', label: 'Stellar Bloom' },
                        { key: 'autoRotateCamera', label: 'Auto-Orbit Cam' },
                      ] as Array<{ key: keyof VisualToggles; label: string }>
                    ).map((item) => {
                      const on = visuals[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => onUpdateVisuals({ [item.key]: !on })}
                          className={`flex items-center justify-between px-3 py-2 text-xs rounded-lg border transition-colors whitespace-nowrap ${
                            on
                              ? 'bg-sky-500/15 border-sky-500/50 text-sky-100 font-medium'
                              : 'bg-[#050811] border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <span>{item.label}</span>
                          <span
                            className={`text-[10px] font-mono-tabular ${
                              on ? 'text-sky-300' : 'text-slate-500'
                            }`}
                          >
                            {on ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Geometry & Camera Controls */}
                <div className="space-y-3.5">
                  <h3 className="text-xs font-semibold text-slate-200">Geometry & Camera Views</h3>
                  <ParamSliderRow
                    label="Gravity Well Depth"
                    unit="scale"
                    value={params.wellDepth}
                    min={0}
                    max={2.4}
                    step={0.05}
                    precision={2}
                    onChange={(wellDepth) => onUpdateParams({ wellDepth })}
                  />
                  <ParamSliderRow
                    label="Trail Length"
                    unit="pts"
                    value={params.trailLength}
                    min={40}
                    max={800}
                    step={20}
                    precision={0}
                    onChange={(trailLength) => onUpdateParams({ trailLength })}
                  />
                  <div className="flex items-center gap-1.5 pt-1">
                    <Camera className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    {(
                      [
                        { id: 'oblique', label: 'Oblique 3D' },
                        { id: 'top', label: 'Top Ecliptic' },
                        { id: 'edge', label: 'Well Horizon' },
                      ] as const
                    ).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => onCameraPreset(v.id)}
                        className="flex-1 py-1.5 px-2 text-[11px] bg-[#0b1222] hover:bg-slate-800 border border-slate-800 rounded text-slate-200 transition-colors whitespace-nowrap"
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'bodies' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                {/* Body Selector List */}
                <div className="md:col-span-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-200">
                      Active Bodies ({bodies.length})
                    </h3>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onAddBody('planet')}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-200 rounded transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" /> Planet
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddBody('comet')}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" /> Comet
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddBody('star')}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 rounded transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" /> Star
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto obs-scroll pr-1">
                    {bodies.map((b) => {
                      const active = selectedBody?.id === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => onSelectBody(b.id)}
                          className={`flex items-center justify-between px-2.5 py-1.5 text-xs rounded-md border text-left transition-colors truncate ${
                            active
                              ? 'bg-sky-500/15 border-sky-500/50 text-slate-100 font-medium'
                              : 'bg-[#050811] border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <span className="truncate">{b.name}</span>
                          <span
                            className="w-2 h-2 rounded-full shrink-0 ml-2"
                            style={{ backgroundColor: b.color }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Body Manipulation */}
                {selectedBody && (
                  <div className="md:col-span-7 space-y-3 border-t md:border-t-0 md:border-l border-slate-800/80 pt-3 md:pt-0 md:pl-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100">{selectedBody.name}</h3>
                        <p className="text-[11px] font-mono-tabular text-slate-400">
                          r = ({selectedBody.pos.x.toFixed(2)}, {selectedBody.pos.y.toFixed(2)},{' '}
                          {selectedBody.pos.z.toFixed(2)}) AU · |v| ={' '}
                          {(
                            Math.hypot(selectedBody.vel.x, selectedBody.vel.y, selectedBody.vel.z) *
                            4.74047
                          ).toFixed(2)}{' '}
                          km/s
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <div className="inline-flex items-center bg-[#050811] border border-slate-800 rounded-md p-0.5">
                          <button
                            type="button"
                            onClick={() => onSetCameraView(null, 'free')}
                            className={`px-2 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                              cameraMode === 'free' || followBodyId !== selectedBody.id
                                ? 'bg-slate-800 text-slate-100 font-medium'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Free
                          </button>
                          <button
                            type="button"
                            onClick={() => onSetCameraView(selectedBody.id, 'follow')}
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                              cameraMode === 'follow' && followBodyId === selectedBody.id
                                ? 'bg-sky-500 text-slate-950 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <Crosshair className="w-3 h-3" />
                            Track
                          </button>
                          <button
                            type="button"
                            onClick={() => onSetCameraView(selectedBody.id, 'pov')}
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                              cameraMode === 'pov' && followBodyId === selectedBody.id
                                ? 'bg-amber-400 text-slate-950 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <Compass className="w-3 h-3" />
                            Planet POV
                          </button>
                        </div>
                        {bodies.length > 2 && (
                          <button
                            type="button"
                            onClick={() => onRemoveBody(selectedBody.id)}
                            title="Remove body"
                            className="p-1.5 text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">Mass (M☉)</span>
                          <span className="font-mono-tabular text-sky-300">
                            {selectedBody.mass >= 0.001
                              ? selectedBody.mass.toFixed(4)
                              : selectedBody.mass.toExponential(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-7}
                          max={0.6}
                          step={0.05}
                          value={Math.log10(Math.max(1e-7, selectedBody.mass))}
                          onChange={(e) =>
                            onUpdateBodyMass(selectedBody.id, Math.pow(10, parseFloat(e.target.value)))
                          }
                          className="obs-slider"
                        />
                        <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-500">
                          <span>10⁻⁷ M☉</span>
                          <span>1 M_J (10⁻³)</span>
                          <span>4 M☉</span>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span className="text-xs text-slate-300 block">Orbital Velocity Impulse</span>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[
                            { label: '−15%', f: 0.85 },
                            { label: '−5%', f: 0.95 },
                            { label: '+5%', f: 1.05 },
                            { label: '+15%', f: 1.15 },
                          ].map((btn) => (
                            <button
                              key={btn.label}
                              type="button"
                              onClick={() => onBoostBodyVel(selectedBody.id, btn.f)}
                              className="py-1.5 text-xs font-mono-tabular bg-[#0b1222] hover:bg-slate-800 border border-slate-700/80 rounded text-slate-200 transition-colors"
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'telemetry' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-7">
                  <EnergyChart history={energyHistory} />
                </div>
                <div className="lg:col-span-5 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-200">
                    Conserved Quantities & Kepler Verification
                  </h3>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs border-t border-slate-800/80 pt-2.5">
                    <div>
                      <div className="text-[11px] text-slate-400">Relative Energy Drift</div>
                      <div
                        className={`font-mono-tabular text-sm font-semibold ${
                          telemetry.energyDriftPct > 0.5 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {telemetry.energyDriftPct < 0.001
                          ? telemetry.energyDriftPct.toExponential(2)
                          : telemetry.energyDriftPct.toFixed(4)}
                        %
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Virial Ratio 2K / |U|</div>
                      <div className="font-mono-tabular text-sm font-semibold text-slate-100">
                        {telemetry.virialRatio.toFixed(4)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Angular Momentum |L|</div>
                      <div className="font-mono-tabular text-sm font-semibold text-slate-100">
                        {telemetry.angularMomentum < 0.01
                          ? telemetry.angularMomentum.toExponential(2)
                          : telemetry.angularMomentum.toFixed(4)}
                      </div>
                    </div>
                    {telemetry.kepler && (
                      <div>
                        <div className="text-[11px] text-slate-400">Kepler 3rd (T² / a³)</div>
                        <div className="font-mono-tabular text-sm font-semibold text-sky-300">
                          {telemetry.kepler.keplerRatio.toFixed(4)}
                        </div>
                      </div>
                    )}
                  </div>

                  {telemetry.kepler && (
                    <div className="border-t border-slate-800/80 pt-2.5 text-[11px] font-mono-tabular text-slate-300 space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Tracked Orbit</span>
                        <span>
                          {telemetry.kepler.targetName} (e = {telemetry.kepler.eccentricity.toFixed(3)})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Areal Velocity dA/dt</span>
                        <span className="text-amber-300">
                          {telemetry.kepler.arealVelocity.toFixed(4)} AU²/yr
                        </span>
                      </div>
                      {telemetry.kepler.recentSectorAreas.length > 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-400">Recent Equal-Time Areas</span>
                          <span className="text-sky-300">
                            {telemetry.kepler.recentSectorAreas
                              .slice(-3)
                              .map((a) => a.toFixed(4))
                              .join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Primary Unified Bottom Action Bar */}
        <div className="bg-[#080d1a]/95 border border-slate-800 rounded-xl px-3.5 py-2.5 shadow-2xl flex flex-wrap items-center justify-between gap-3">
          {/* Transport Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateParams({ paused: !params.paused })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors whitespace-nowrap"
            >
              {params.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{params.paused ? 'Resume' : 'Pause'}</span>
            </button>
            <button
              type="button"
              onClick={onStepOnce}
              title="Advance one fixed Δt step"
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#0e1628] hover:bg-slate-800 border border-slate-800 text-slate-200 transition-colors whitespace-nowrap"
            >
              Step Δt
            </button>
            <button
              type="button"
              onClick={onReset}
              title="Reset active scenario"
              className="p-1.5 rounded-lg bg-[#0e1628] hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Scenario Selector (Compact Segmented Strip) */}
          <div className="flex items-center gap-1 overflow-x-auto max-w-full">
            {PRESET_LIST.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPreset(p.id)}
                className={`px-2.5 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  presetId === p.id
                    ? 'bg-slate-800 text-sky-300 font-semibold border border-slate-700'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/70 border border-transparent'
                }`}
              >
                {p.shortName}
              </button>
            ))}
          </div>

          {/* Drawer Tab Switchers & Quick Planet POV */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const targetId = selectedBody?.id ?? bodies[1]?.id ?? bodies[0]?.id ?? null;
                onSetCameraView(
                  targetId,
                  cameraMode === 'pov' ? 'free' : 'pov'
                );
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border transition-colors whitespace-nowrap ${
                cameraMode === 'pov'
                  ? 'bg-amber-400 text-slate-950 border-amber-300 font-semibold'
                  : 'bg-[#0e1628] hover:bg-slate-800 border-slate-800 text-amber-300'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{cameraMode === 'pov' ? 'Exit POV' : 'Planet POV'}</span>
            </button>

            <div className="flex items-center gap-1 bg-[#050811] border border-slate-800/90 rounded-lg p-1">
              {(
                [
                  { id: 'physics', label: 'Physics', icon: Sliders },
                  { id: 'visuals', label: 'Visuals', icon: Eye },
                  { id: 'bodies', label: 'Bodies', icon: Orbit },
                  { id: 'telemetry', label: 'Energy', icon: Activity },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const isOpen = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => toggleTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                      isOpen
                        ? 'bg-sky-500/20 text-sky-200 font-medium'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
