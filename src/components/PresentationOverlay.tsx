import React, { useEffect, useState } from 'react';
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  X,
  Code2,
  BookOpen,
  Maximize2,
  Minimize2,
  Timer,
} from 'lucide-react';
import { PRESENTATION_SLIDES, PresentationSlide } from '../data/presentationSlides';
import { EnergySample, SimulationTelemetry } from '../physics/types';
import { EnergyChart } from './EnergyChart';

interface PresentationOverlayProps {
  slideIndex: number;
  autoPlay: boolean;
  durationSec: number;
  isFullscreen: boolean;
  telemetry: SimulationTelemetry;
  energyHistory: EnergySample[];
  onChangeSlide: (index: number) => void;
  onToggleAutoPlay: () => void;
  onChangeDuration: (sec: number) => void;
  onToggleFullscreen: () => void;
  onExit: () => void;
}

export const PresentationOverlay: React.FC<PresentationOverlayProps> = ({
  slideIndex,
  autoPlay,
  durationSec,
  isFullscreen,
  telemetry,
  energyHistory,
  onChangeSlide,
  onToggleAutoPlay,
  onChangeDuration,
  onToggleFullscreen,
  onExit,
}) => {
  const [progress, setProgress] = useState(0);
  const [drawerTab, setDrawerTab] = useState<'formulas' | 'code' | 'energy'>('formulas');
  const [cinemaOnly, setCinemaOnly] = useState(false);

  const slide: PresentationSlide = PRESENTATION_SLIDES[slideIndex] ?? PRESENTATION_SLIDES[0];
  const totalSlides = PRESENTATION_SLIDES.length;

  // Automatic seamless slide progression timer
  useEffect(() => {
    setProgress(0);
    if (!autoPlay) return;

    const tickMs = 80;
    const step = (tickMs / (durationSec * 1000)) * 100;
    const id = window.setInterval(() => {
      setProgress((prev) => {
        if (prev + step >= 100) {
          onChangeSlide((slideIndex + 1) % totalSlides);
          return 0;
        }
        return prev + step;
      });
    }, tickMs);

    return () => window.clearInterval(id);
  }, [slideIndex, autoPlay, durationSec, totalSlides, onChangeSlide]);

  // Keyboard navigation in Presentation Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        onChangeSlide((slideIndex + 1) % totalSlides);
      } else if (e.key === 'ArrowLeft') {
        onChangeSlide((slideIndex - 1 + totalSlides) % totalSlides);
      } else if (e.key === ' ') {
        e.preventDefault();
        onToggleAutoPlay();
      } else if (e.key === 'Escape') {
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [slideIndex, totalSlides, onChangeSlide, onToggleAutoPlay, onExit]);

  const renderLiveProofStrip = () => {
    const k = telemetry.kepler;
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-tabular text-slate-300 border-t border-slate-800/80 pt-3 mt-3">
        <span>
          t = <strong className="text-slate-100">{telemetry.timeYr.toFixed(2)} yr</strong>
        </span>
        <span className="text-slate-600">·</span>
        <span>
          N = <strong className="text-slate-100">{telemetry.bodyCount}</strong>
        </span>
        <span className="text-slate-600">·</span>
        <span>
          δE ={' '}
          <strong className={telemetry.energyDriftPct > 0.5 ? 'text-rose-400' : 'text-emerald-400'}>
            {telemetry.energyDriftPct < 0.001
              ? telemetry.energyDriftPct.toExponential(2)
              : telemetry.energyDriftPct.toFixed(3)}
            %
          </strong>
        </span>
        {k && (slide.liveMetricFocus === 'kepler' || slide.liveMetricFocus === 'verlet') && (
          <>
            <span className="text-slate-600">·</span>
            <span>
              dA/dt = <strong className="text-amber-300">{k.arealVelocity.toFixed(4)} AU²/yr</strong>
            </span>
            <span className="text-slate-600">·</span>
            <span>
              T²/a³ = <strong className="text-sky-300">{k.keplerRatio.toFixed(4)}</strong>
            </span>
          </>
        )}
        {slide.liveMetricFocus === 'cluster' && (
          <>
            <span className="text-slate-600">·</span>
            <span>
              2K/|U| = <strong className="text-sky-300">{telemetry.virialRatio.toFixed(3)}</strong>
            </span>
          </>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Top Minimal Presentation Header Bar */}
      <div className="fixed top-4 left-4 right-4 z-40 flex items-center justify-between gap-4 pointer-events-none">
        <div className="pointer-events-auto bg-[#070b15]/92 border border-slate-800 rounded-lg px-4 py-2 flex items-center gap-3">
          <span className="font-display font-semibold text-sm text-slate-100 whitespace-nowrap">
            {slide.chapter}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-xs font-mono-tabular text-slate-400 whitespace-nowrap">
            Slide {slideIndex + 1} / {totalSlides}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleFullscreen}
            title="Toggle Fullscreen (F)"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#070b15]/92 hover:bg-slate-900 border border-slate-800 rounded-lg text-slate-200 transition-colors whitespace-nowrap"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCinemaOnly((c) => !c)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#070b15]/92 hover:bg-slate-900 border border-slate-800 rounded-lg text-slate-200 transition-colors whitespace-nowrap"
          >
            {cinemaOnly ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
            <span>{cinemaOnly ? 'Show Formula & Code' : 'Cinema Focus'}</span>
          </button>

          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-white text-slate-950 rounded-lg transition-colors whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit Presentation</span>
          </button>
        </div>
      </div>

      {/* Collapsible Bottom Slideshow Story + Formula & Code Deck */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(1120px,95vw)] pointer-events-none">
        <div className="pointer-events-auto bg-[#070b15]/94 border border-slate-800 rounded-xl shadow-2xl overflow-hidden">
          {/* Live Auto-Advance Progress Line */}
          <div className="h-0.5 w-full bg-slate-900">
            <div
              className="h-full bg-sky-400 transition-all duration-100 ease-linear"
              style={{ width: `${autoPlay ? progress : 100}%` }}
            />
          </div>

          {!cinemaOnly && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 border-b border-slate-800/80 max-h-[48vh] overflow-y-auto obs-scroll">
              {/* Left Narrative & Live Telemetry */}
              <div className="lg:col-span-5 flex flex-col justify-between">
                <div>
                  <div className="text-xs text-sky-400 font-medium mb-1">{slide.chapter}</div>
                  <h2 className="font-display text-xl font-semibold text-slate-100 leading-snug text-balance">
                    {slide.title}
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-300">{slide.summary}</p>
                </div>
                {renderLiveProofStrip()}
              </div>

              {/* Right Interactive Formula / Code / Live Graph Explainer */}
              <div className="lg:col-span-7 flex flex-col border-t lg:border-t-0 lg:border-l border-slate-800/80 pt-4 lg:pt-0 lg:pl-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-1 bg-[#04070f] border border-slate-800 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setDrawerTab('formulas')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                        drawerTab === 'formulas'
                          ? 'bg-slate-800 text-sky-300 font-medium'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Formulas & Math</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerTab('code')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                        drawerTab === 'code'
                          ? 'bg-slate-800 text-sky-300 font-medium'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Engine Code ({slide.codeLanguage})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerTab('energy')}
                      className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                        drawerTab === 'energy'
                          ? 'bg-slate-800 text-sky-300 font-medium'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Live Energy Graph
                    </button>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-slate-500 hidden sm:inline">
                    {slide.codeLanguage} · Real-Time Engine
                  </span>
                </div>

                {drawerTab === 'formulas' && (
                  <div className="space-y-2.5">
                    {slide.formulas.map((f) => (
                      <div
                        key={f.label}
                        className="bg-[#04070f] border border-slate-800/90 rounded-lg px-3.5 py-2.5"
                      >
                        <div className="text-[11px] text-slate-400 mb-1">{f.label}</div>
                        <div className="font-mono-tabular text-sm text-sky-200 font-medium overflow-x-auto">
                          {f.expression}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">{f.note}</div>
                      </div>
                    ))}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                      {slide.variables.map((v) => (
                        <div key={v.symbol} className="text-slate-400 leading-snug">
                          <span className="font-mono-tabular text-amber-300 font-semibold mr-1.5">
                            {v.symbol}
                          </span>
                          <span>{v.meaning}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {drawerTab === 'code' && (
                  <div className="bg-[#04070f] border border-slate-800/90 rounded-lg overflow-hidden">
                    <div className="px-3.5 py-1.5 border-b border-slate-800/80 text-[11px] font-mono-tabular text-slate-400 flex items-center justify-between">
                      <span>{slide.codeTitle}</span>
                      <span className="text-sky-400">{slide.codeLanguage}</span>
                    </div>
                    <pre className="p-3.5 text-[11.5px] leading-relaxed font-mono-tabular text-slate-200 overflow-x-auto max-h-48 obs-scroll">
                      <code>{slide.codeSnippet}</code>
                    </pre>
                  </div>
                )}

                {drawerTab === 'energy' && (
                  <div className="pt-1">
                    <EnergyChart history={energyHistory} compact />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom Slideshow Transport & Scene Jump Bar */}
          <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleAutoPlay}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors whitespace-nowrap"
              >
                {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{autoPlay ? 'Pause Tour' : 'Auto-Play Tour'}</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeSlide((slideIndex - 1 + totalSlides) % totalSlides)}
                aria-label="Previous slide"
                className="p-1.5 rounded-lg bg-[#0d1424] hover:bg-slate-800 border border-slate-800 text-slate-200 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onChangeSlide((slideIndex + 1) % totalSlides)}
                aria-label="Next slide"
                className="p-1.5 rounded-lg bg-[#0d1424] hover:bg-slate-800 border border-slate-800 text-slate-200 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {cinemaOnly && (
                <span className="text-xs text-slate-200 font-medium ml-2 truncate max-w-[280px]">
                  {slide.title}
                </span>
              )}
            </div>

            {/* Direct Slide Selector */}
            <div className="flex items-center gap-1.5">
              {PRESENTATION_SLIDES.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onChangeSlide(idx)}
                  title={`${s.chapter}: ${s.title}`}
                  className={`h-2 rounded-full transition-all ${
                    idx === slideIndex
                      ? 'w-7 bg-sky-400'
                      : 'w-2 bg-slate-700 hover:bg-slate-500'
                  }`}
                />
              ))}
            </div>

            {/* Auto-Transition Pace */}
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Timer className="w-3.5 h-3.5" />
              {[10, 16, 24].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onChangeDuration(sec)}
                  className={`px-2 py-0.5 rounded font-mono-tabular text-[11px] transition-colors ${
                    durationSec === sec
                      ? 'bg-slate-800 text-sky-300 font-medium'
                      : 'text-slate-500 hover:text-slate-200'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
