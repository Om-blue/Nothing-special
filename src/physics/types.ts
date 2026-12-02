export type IntegratorType = 'verlet' | 'euler' | 'rk4';

export type PresetId =
  | 'solar-system'
  | 'kepler-two-body'
  | 'energy-lab'
  | 'jupiter-perturbation'
  | 'star-cluster'
  | 'figure-eight';

export type BodyVisualKind =
  | 'sun'
  | 'star-blue'
  | 'star-gold'
  | 'star-red'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'asteroid';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CelestialBody {
  id: string;
  name: string;
  kind: BodyVisualKind;
  mass: number; // Solar masses (M_sun)
  radius: number; // Visual radius in Three.js world units
  color: string; // Hex color for trails, UI, glow
  isStar: boolean;
  hasRings?: boolean;
  hasAtmosphere?: boolean;
  atmosphereColor?: string;
  axialTilt?: number; // Radians
  rotationSpeed?: number; // Radians per second
  pos: Vec3; // AU (X-Z is ecliptic plane, Y is inclination)
  vel: Vec3; // AU / yr
  acc: Vec3; // AU / yr^2
  trail: Vec3[]; // Historical positions in AU
}

export interface SimulationParams {
  G: number; // Gravitational constant (default 4*pi^2 = 39.4784176)
  dt: number; // Fixed physics timestep in years
  softening: number; // Softening factor epsilon in AU
  timeScale: number; // Visual speed multiplier (years per real second factor)
  integrator: IntegratorType;
  paused: boolean;
  trailLength: number; // Number of trail samples retained per body
  wellDepth: number; // Spacetime gravity well visual deformation scale
  worldScale: number; // Three.js units per AU
}

export interface VisualToggles {
  showGravityWell: boolean;
  showTrails: boolean;
  showVectors: boolean;
  showKeplerAreas: boolean;
  showLabels: boolean;
  showBloom: boolean;
  autoRotateCamera: boolean;
}

export interface EnergySample {
  t: number; // Simulation time in years
  kinetic: number; // M_sun * AU^2 / yr^2
  potential: number;
  total: number;
  driftPct: number; // |(E - E0) / E0| * 100
  angularMomentum: number;
}

export interface KeplerSector {
  index: number;
  colorType: 'cyan' | 'amber';
  starPos: Vec3;
  points: Vec3[]; // Planet positions in AU along this equal-time arc
  area: number; // Swept area in AU^2
  elapsed: number; // Duration of sweep in yr
  complete: boolean;
}

export interface OrbitalElements {
  targetName: string;
  distanceAU: number;
  speedAUPerYr: number;
  speedKmPerSec: number;
  semiMajorAxisAU: number;
  eccentricity: number;
  periodYr: number;
  keplerRatio: number; // T^2 / a^3
  arealVelocity: number; // dA/dt in AU^2/yr
  recentSectorAreas: number[];
}

export interface SimulationTelemetry {
  timeYr: number;
  stepCount: number;
  bodyCount: number;
  kineticEnergy: number;
  potentialEnergy: number;
  totalEnergy: number;
  initialEnergy: number;
  energyDriftPct: number;
  angularMomentum: number;
  virialRatio: number;
  kepler: OrbitalElements | null;
}

export type CameraViewMode = 'free' | 'follow' | 'pov';

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  fov?: number;
  followBodyId?: string | null;
  mode?: CameraViewMode;
}

export interface PresetConfig {
  id: PresetId;
  name: string;
  shortName: string;
  subtitle: string;
  pdfTaskTag: string;
  worldScale: number;
  defaultDt: number;
  defaultSoftening: number;
  defaultTimeScale: number;
  defaultWellDepth: number;
  defaultVisuals: Partial<VisualToggles>;
  defaultCamera: CameraPose;
  keplerTargetId?: string;
  createBodies: (G: number) => CelestialBody[];
}

export interface ProjectedLabel {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  visible: boolean;
  selected: boolean;
  speedKmS: number;
}
