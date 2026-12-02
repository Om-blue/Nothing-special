import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Presentation, X } from 'lucide-react';
import { NBodyEngine } from './physics/engine';
import { PRESETS } from './physics/presets';
import {
  CameraViewMode,
  EnergySample,
  PresetId,
  ProjectedLabel,
  SimulationParams,
  SimulationTelemetry,
  VisualToggles,
} from './physics/types';
import { GravityScene } from './scene/GravityScene';
import { PRESENTATION_SLIDES } from './data/presentationSlides';
import { ControlDock } from './components/ControlDock';
import { PresentationOverlay } from './components/PresentationOverlay';

const INITIAL_PRESET: PresetId = 'solar-system';

const DEFAULT_VISUALS: VisualToggles = {
  showGravityWell: true,
  showTrails: true,
  showVectors: false,
  showKeplerAreas: false,
  showLabels: true,
  showBloom: true,
  autoRotateCamera: false,
};

export default function App() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<NBodyEngine | null>(null);
  const sceneRef = useRef<GravityScene | null>(null);
  const labelBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  if (!engineRef.current) {
    engineRef.current = new NBodyEngine(INITIAL_PRESET);
  }

  const [presetId, setPresetId] = useState<PresetId>(INITIAL_PRESET);
  const [params, setParams] = useState<SimulationParams>(() => ({
    ...engineRef.current!.params,
  }));
  const [visuals, setVisuals] = useState<VisualToggles>(() => ({
    ...DEFAULT_VISUALS,
    ...PRESETS[INITIAL_PRESET].defaultVisuals,
  }));
  const [telemetry, setTelemetry] = useState<SimulationTelemetry>(() =>
    engineRef.current!.getTelemetry()
  );
  const [energyHistory, setEnergyHistory] = useState<EnergySample[]>(() => [
    ...engineRef.current!.energyHistory,
  ]);
  const [bodiesVersion, setBodiesVersion] = useState(0);
  const [selectedBodyId, setSelectedBodyId] = useState<string | null>('earth');
  const [followBodyId, setFollowBodyId] = useState<string | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('free');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Presentation Mode state
  const [presentationActive, setPresentationActive] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [autoPlayTour, setAutoPlayTour] = useState(true);
  const [slideDurationSec, setSlideDurationSec] = useState(16);

  // Real-time 60fps DOM label position updater (zero React reconciliation jitter)
  const handleLabelsFrame = useCallback((nextLabels: ProjectedLabel[]) => {
    for (let i = 0; i < nextLabels.length; i++) {
      const lbl = nextLabels[i];
      const el = labelBtnRefs.current.get(lbl.id);
      if (!el) continue;
      if (lbl.visible) {
        el.style.opacity = lbl.selected ? '1' : '0.88';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${lbl.x.toFixed(1)}px, ${lbl.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      } else {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      }
    }
  }, []);

  // Mount Three.js WebGL scene once in isolated container
  useEffect(() => {
    const container = mountRef.current;
    const engine = engineRef.current;
    if (!container || !engine) return;

    const initialVis: VisualToggles = {
      ...DEFAULT_VISUALS,
      ...PRESETS[INITIAL_PRESET].defaultVisuals,
    };

    const gScene = new GravityScene({
      container,
      engine,
      visuals: initialVis,
      onSelectBody: (id) => {
        setSelectedBodyId(id);
      },
      onCameraModeChange: (mode, bodyId) => {
        setCameraMode(mode);
        setFollowBodyId(bodyId);
      },
      onLabelsFrame: handleLabelsFrame,
      onTickTelemetry: () => {
        setTelemetry(engine.getTelemetry());
        setEnergyHistory([...engine.energyHistory]);
      },
    });

    gScene.flyToPose(PRESETS[INITIAL_PRESET].defaultCamera, true);
    gScene.selectedBodyId = 'earth';
    sceneRef.current = gScene;

    return () => {
      gScene.dispose();
      sceneRef.current = null;
    };
  }, [handleLabelsFrame]);

  // Browser Fullscreen API synchronization
  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        const target = rootRef.current ?? document.documentElement;
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // If sandboxed iframe blocks OS fullscreen, fall back to clean immersive Zen toggle
      setIsFullscreen((prev) => {
        const next = !prev;
        setDockCollapsed(next);
        return next;
      });
    }
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'f' || e.key === 'F') {
        void toggleFullscreen();
        return;
      }

      if (presentationActive) return;

      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === ' ') {
        e.preventDefault();
        const engine = engineRef.current;
        if (!engine) return;
        engine.params.paused = !engine.params.paused;
        setParams({ ...engine.params });
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [presentationActive, toggleFullscreen]);

  const applyPreset = useCallback((id: PresetId, customCamera?: boolean) => {
    const engine = engineRef.current;
    const gScene = sceneRef.current;
    if (!engine || !gScene) return;

    const cfg = PRESETS[id];
    engine.loadPreset(id);
    engine.params.paused = false;

    const nextVisuals: VisualToggles = {
      ...DEFAULT_VISUALS,
      ...cfg.defaultVisuals,
    };

    gScene.syncBodiesWithEngine();
    gScene.setVisuals(nextVisuals);
    gScene.setCameraView(null, 'free');

    const defaultSel = cfg.keplerTargetId ?? engine.bodies[1]?.id ?? engine.bodies[0]?.id ?? null;
    gScene.selectedBodyId = defaultSel;

    if (!customCamera) {
      gScene.flyToPose(cfg.defaultCamera, false);
    }

    setPresetId(id);
    setParams({ ...engine.params });
    setVisuals(nextVisuals);
    setSelectedBodyId(defaultSel);
    setFollowBodyId(null);
    setCameraMode('free');
    setTelemetry(engine.getTelemetry());
    setEnergyHistory([...engine.energyHistory]);
    setBodiesVersion((v) => v + 1);
  }, []);

  const applyPresentationSlide = useCallback((index: number, previousSlideIdx: number | null) => {
    const slide = PRESENTATION_SLIDES[index];
    const engine = engineRef.current;
    const gScene = sceneRef.current;
    if (!slide || !engine || !gScene) return;

    const prevSlide = previousSlideIdx !== null ? PRESENTATION_SLIDES[previousSlideIdx] : null;
    const samePreset =
      prevSlide !== null &&
      prevSlide.presetId === slide.presetId &&
      prevSlide.integrator === slide.integrator &&
      engine.activePresetId === slide.presetId;

    if (!samePreset) {
      engine.loadPreset(slide.presetId);
      gScene.syncBodiesWithEngine();
    }

    engine.params.integrator = slide.integrator;
    engine.params.paused = false;
    if (slide.dtOverride !== undefined) engine.params.dt = slide.dtOverride;
    if (slide.softeningOverride !== undefined) engine.params.softening = slide.softeningOverride;
    if (slide.timeScaleOverride !== undefined) engine.params.timeScale = slide.timeScaleOverride;
    if (slide.wellDepthOverride !== undefined) engine.params.wellDepth = slide.wellDepthOverride;

    const nextVisuals: VisualToggles = {
      ...DEFAULT_VISUALS,
      ...PRESETS[slide.presetId].defaultVisuals,
      ...slide.visuals,
    };

    gScene.setVisuals(nextVisuals);
    gScene.flyToPose(slide.camera, false);

    setSlideIndex(index);
    setPresetId(slide.presetId);
    setParams({ ...engine.params });
    setVisuals(nextVisuals);
    setFollowBodyId(null);
    setCameraMode('free');
    setTelemetry(engine.getTelemetry());
    setEnergyHistory([...engine.energyHistory]);
    setBodiesVersion((v) => v + 1);
  }, []);

  const enterPresentationMode = useCallback(() => {
    setPresentationActive(true);
    setAutoPlayTour(true);
    applyPresentationSlide(0, null);
  }, [applyPresentationSlide]);

  const exitPresentationMode = useCallback(() => {
    setPresentationActive(false);
    const gScene = sceneRef.current;
    if (gScene) {
      gScene.setVisuals({ autoRotateCamera: false });
      setVisuals((v) => ({ ...v, autoRotateCamera: false }));
    }
  }, []);

  const handleSlideChange = useCallback(
    (nextIndex: number) => {
      applyPresentationSlide(nextIndex, slideIndex);
    },
    [applyPresentationSlide, slideIndex]
  );

  const handleUpdateParams = useCallback((patch: Partial<SimulationParams>) => {
    const engine = engineRef.current;
    if (!engine) return;
    Object.assign(engine.params, patch);
    if (patch.G !== undefined || patch.softening !== undefined) {
      engine.computeAccelerations(engine.bodies, engine.params.G, engine.params.softening);
      const { kinetic, potential } = engine.computeConservedQuantities();
      engine.initialEnergy = kinetic + potential;
    }
    setParams({ ...engine.params });
  }, []);

  const handleUpdateVisuals = useCallback((patch: Partial<VisualToggles>) => {
    const gScene = sceneRef.current;
    if (!gScene) return;
    gScene.setVisuals(patch);
    setVisuals({ ...gScene.visuals });
  }, []);

  const handleReset = useCallback(() => {
    applyPreset(presetId);
  }, [applyPreset, presetId]);

  const handleStepOnce = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.params.paused = true;
    engine.stepOnce();
    setParams({ ...engine.params });
    setTelemetry(engine.getTelemetry());
    setEnergyHistory([...engine.energyHistory]);
  }, []);

  const handleSelectBody = useCallback((id: string | null) => {
    setSelectedBodyId(id);
    if (sceneRef.current) {
      sceneRef.current.selectedBodyId = id;
    }
  }, []);

  const handleSetCameraView = useCallback((id: string | null, mode: CameraViewMode) => {
    const gScene = sceneRef.current;
    if (!gScene) return;
    gScene.setCameraView(id, mode);
    if (id && mode !== 'free') {
      setSelectedBodyId(id);
      setFollowBodyId(id);
      setCameraMode(mode);
    } else {
      setFollowBodyId(null);
      setCameraMode('free');
    }
  }, []);

  const cyclePovBody = useCallback(
    (direction: -1 | 1) => {
      const engine = engineRef.current;
      if (!engine || engine.bodies.length === 0) return;
      const list = engine.bodies;
      const currentIdx = list.findIndex((b) => b.id === (followBodyId ?? selectedBodyId));
      const nextIdx =
        currentIdx === -1
          ? 0
          : (currentIdx + direction + list.length) % list.length;
      const nextBody = list[nextIdx];
      handleSetCameraView(nextBody.id, cameraMode === 'free' ? 'pov' : cameraMode);
    },
    [cameraMode, followBodyId, selectedBodyId, handleSetCameraView]
  );

  const handleUpdateBodyMass = useCallback((id: string, mass: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.updateBodyMass(id, mass);
    setBodiesVersion((v) => v + 1);
  }, []);

  const handleBoostBodyVel = useCallback((id: string, factor: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.scaleBodyVelocity(id, factor);
    setBodiesVersion((v) => v + 1);
  }, []);

  const handleAddBody = useCallback((kind: 'planet' | 'comet' | 'star') => {
    const engine = engineRef.current;
    const gScene = sceneRef.current;
    if (!engine || !gScene) return;
    const created = engine.addDynamicBody(kind);
    gScene.syncBodiesWithEngine();
    gScene.selectedBodyId = created.id;
    setSelectedBodyId(created.id);
    setBodiesVersion((v) => v + 1);
  }, []);

  const handleRemoveBody = useCallback((id: string) => {
    const engine = engineRef.current;
    const gScene = sceneRef.current;
    if (!engine || !gScene) return;
    if (engine.removeBody(id)) {
      gScene.syncBodiesWithEngine();
      const fallback = engine.bodies[0]?.id ?? null;
      gScene.selectedBodyId = fallback;
      if (gScene.followBodyId === id) {
        gScene.setCameraView(null, 'free');
        setFollowBodyId(null);
        setCameraMode('free');
      }
      setSelectedBodyId(fallback);
      setBodiesVersion((v) => v + 1);
    }
  }, []);

  const handleCameraPreset = useCallback(
    (view: 'oblique' | 'top' | 'edge') => {
      const gScene = sceneRef.current;
      const cfg = PRESETS[presetId];
      if (!gScene) return;
      const baseDist = Math.hypot(
        cfg.defaultCamera.position.x,
        cfg.defaultCamera.position.y,
        cfg.defaultCamera.position.z
      );
      setFollowBodyId(null);
      setCameraMode('free');
      if (view === 'oblique') {
        gScene.flyToPose(cfg.defaultCamera, false);
      } else if (view === 'top') {
        gScene.flyToPose({
          position: { x: cfg.defaultCamera.target.x, y: baseDist * 1.05, z: 0.5 },
          target: { ...cfg.defaultCamera.target },
          fov: 45,
          followBodyId: null,
          mode: 'free',
        });
      } else {
        gScene.flyToPose({
          position: { x: 0, y: 5.5, z: baseDist * 0.92 },
          target: { x: 0, y: -3.2, z: 0 },
          fov: 46,
          followBodyId: null,
          mode: 'free',
        });
      }
    },
    [presetId]
  );

  const activeBodies = engineRef.current ? engineRef.current.bodies : [];
  const activeFollowBody = activeBodies.find((b) => b.id === followBodyId) ?? null;
  void bodiesVersion;

  return (
    <div ref={rootRef} className="relative w-screen h-screen overflow-hidden bg-[#03060f] select-none">
      {/* Dedicated Full-Viewport 3D WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* 60fps Direct-DOM Projected Celestial Body Labels */}
      {visuals.showLabels && (
        <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
          {activeBodies.map((body) => (
            <button
              key={body.id}
              ref={(el) => {
                if (el) labelBtnRefs.current.set(body.id, el);
                else labelBtnRefs.current.delete(body.id);
              }}
              type="button"
              onClick={() => {
                if (selectedBodyId === body.id) {
                  handleSetCameraView(body.id, cameraMode === 'pov' ? 'free' : 'pov');
                } else {
                  handleSelectBody(body.id);
                }
              }}
              style={{ opacity: 0, willChange: 'transform' }}
              className={`absolute top-0 left-0 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                selectedBodyId === body.id
                  ? 'text-sky-200 font-semibold'
                  : 'text-slate-300/90 hover:text-white'
              }`}
            >
              <span
                className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle"
                style={{ backgroundColor: body.color }}
              />
              <span>{body.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Minimal 3-Zone Top Navigation Bar (Hidden during Presentation Mode) */}
      {!presentationActive && (
        <header className="fixed top-0 inset-x-0 z-30 flex items-center justify-between gap-8 px-6 py-3.5 bg-gradient-to-b from-[#03060f]/90 via-[#03060f]/55 to-transparent pointer-events-none">
          {/* Zone 1: Single-element Brand Wordmark */}
          <span className="pointer-events-auto font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            Aetheris
          </span>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav className="pointer-events-auto hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            {(
              [
                { id: 'solar-system', label: 'Solar System' },
                { id: 'kepler-two-body', label: 'Kepler Lab' },
                { id: 'energy-lab', label: 'Energy Lab' },
                { id: 'jupiter-perturbation', label: 'Perturbation' },
                { id: 'star-cluster', label: 'Star Cluster' },
              ] as Array<{ id: PresetId; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => applyPreset(item.id)}
                className={`transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b ${
                  presetId === item.id
                    ? 'text-slate-100 border-sky-400'
                    : 'border-transparent hover:text-slate-100 hover:border-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action CTA */}
          <div className="pointer-events-auto flex items-center shrink-0">
            <button
              type="button"
              onClick={enterPresentationMode}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Presentation className="w-3.5 h-3.5" />
              <span>Presentation Mode</span>
            </button>
          </div>
        </header>
      )}

      {/* Quiet Unboxed Top-Left Live Scientific Telemetry & Active Planet POV Switcher */}
      {!presentationActive && (
        <div className="fixed top-14 left-6 z-20 pointer-events-none space-y-2">
          <div>
            <div className="text-xs font-medium text-slate-200">{PRESETS[presetId].name}</div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular text-slate-400">
              <span>t = {telemetry.timeYr.toFixed(2)} yr</span>
              <span aria-hidden="true">·</span>
              <span>Δt = {params.dt.toFixed(4)} yr</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{params.integrator}</span>
              <span aria-hidden="true">·</span>
              <span className={telemetry.energyDriftPct > 0.5 ? 'text-rose-400' : 'text-emerald-400'}>
                δE{' '}
                {telemetry.energyDriftPct < 0.001
                  ? telemetry.energyDriftPct.toExponential(1)
                  : telemetry.energyDriftPct.toFixed(3)}
                %
              </span>
            </div>
          </div>

          {cameraMode !== 'free' && activeFollowBody && (
            <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 bg-[#080d1a]/92 border border-slate-800 rounded-lg text-xs">
              <span className="text-amber-300 font-semibold whitespace-nowrap">
                {cameraMode === 'pov' ? 'POV' : 'Tracking'} · {activeFollowBody.name}
              </span>
              <span className="text-slate-600">|</span>
              <button
                type="button"
                onClick={() => cyclePovBody(-1)}
                aria-label="Previous body"
                className="p-0.5 text-slate-300 hover:text-white transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => cyclePovBody(1)}
                aria-label="Next body"
                className="p-0.5 text-slate-300 hover:text-white transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSetCameraView(
                    activeFollowBody.id,
                    cameraMode === 'pov' ? 'follow' : 'pov'
                  )
                }
                className="px-2 py-0.5 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 rounded transition-colors whitespace-nowrap"
              >
                {cameraMode === 'pov' ? 'Switch to Orbit' : 'Switch to POV'}
              </button>
              <button
                type="button"
                onClick={() => handleSetCameraView(null, 'free')}
                aria-label="Exit POV"
                className="p-0.5 text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Unified Collapsible Bottom Observatory Control Dock */}
      {!presentationActive && (
        <ControlDock
          presetId={presetId}
          params={params}
          visuals={visuals}
          telemetry={telemetry}
          energyHistory={energyHistory}
          bodies={activeBodies}
          selectedBodyId={selectedBodyId}
          followBodyId={followBodyId}
          cameraMode={cameraMode}
          isFullscreen={isFullscreen}
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((c) => !c)}
          onToggleFullscreen={toggleFullscreen}
          onSelectPreset={(id) => applyPreset(id)}
          onUpdateParams={handleUpdateParams}
          onUpdateVisuals={handleUpdateVisuals}
          onReset={handleReset}
          onStepOnce={handleStepOnce}
          onSelectBody={handleSelectBody}
          onSetCameraView={handleSetCameraView}
          onUpdateBodyMass={handleUpdateBodyMass}
          onBoostBodyVel={handleBoostBodyVel}
          onAddBody={handleAddBody}
          onRemoveBody={handleRemoveBody}
          onCameraPreset={handleCameraPreset}
        />
      )}

      {/* Dynamic Automated Presentation Mode Slideshow + Formula & Code Inspector */}
      {presentationActive && (
        <PresentationOverlay
          slideIndex={slideIndex}
          autoPlay={autoPlayTour}
          durationSec={slideDurationSec}
          isFullscreen={isFullscreen}
          telemetry={telemetry}
          energyHistory={energyHistory}
          onChangeSlide={handleSlideChange}
          onToggleAutoPlay={() => setAutoPlayTour((a) => !a)}
          onChangeDuration={(sec) => setSlideDurationSec(sec)}
          onToggleFullscreen={toggleFullscreen}
          onExit={exitPresentationMode}
        />
      )}
    </div>
  );
}
