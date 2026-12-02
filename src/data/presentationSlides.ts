import { CameraPose, IntegratorType, PresetId, VisualToggles } from '../physics/types';

export interface FormulaItem {
  label: string;
  expression: string;
  note: string;
}

export interface PresentationSlide {
  id: string;
  index: number;
  chapter: string;
  title: string;
  summary: string;
  presetId: PresetId;
  integrator: IntegratorType;
  dtOverride?: number;
  softeningOverride?: number;
  timeScaleOverride?: number;
  wellDepthOverride?: number;
  visuals: Partial<VisualToggles>;
  camera: CameraPose;
  formulas: FormulaItem[];
  variables: Array<{ symbol: string; meaning: string }>;
  codeTitle: string;
  codeLanguage: 'TypeScript' | 'GLSL';
  codeSnippet: string;
  liveMetricFocus: 'solar' | 'verlet' | 'kepler' | 'energy' | 'euler' | 'perturbation' | 'cluster' | 'shader';
}

export const PRESENTATION_SLIDES: PresentationSlide[] = [
  {
    id: 'universal-gravitation',
    index: 1,
    chapter: '01. Universal Gravitation',
    title: 'Pairwise N-Body Gravity in Astronomical Units',
    summary:
      'Every celestial body pulls on every other body simultaneously. Switching from SI units to Astronomical Units (AU), solar masses (M☉), and years sets G = 4π² ≈ 39.4784, eliminating 10³⁰-scale floating-point overflow while keeping Earth at r = 1 AU and T = 1 yr.',
    presetId: 'solar-system',
    integrator: 'verlet',
    timeScaleOverride: 0.28,
    wellDepthOverride: 1.05,
    visuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: false,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: true,
    },
    camera: {
      position: { x: 16, y: 26, z: 46 },
      target: { x: 0, y: -1.5, z: 0 },
      fov: 45,
    },
    formulas: [
      {
        label: 'Softened Gravitational Acceleration',
        expression: 'aᵢ = Σⱼ≠ᵢ  G · mⱼ · (rⱼ − rᵢ) / (rᵢⱼ² + ε²)³/²',
        note: 'Pairwise inverse-square attraction regularized by softening length ε.',
      },
      {
        label: 'Astronomical Constant Normalization',
        expression: 'G = 4π²  AU³ · M☉⁻¹ · yr⁻²  ≈  39.4784',
        note: 'Calibrated so a 1 M☉ star gives a 1 AU circular orbit a period of exactly 1.000 yr.',
      },
    ],
    variables: [
      { symbol: 'aᵢ', meaning: '3D acceleration vector of body i (AU/yr²)' },
      { symbol: 'rᵢⱼ', meaning: 'Euclidean separation ‖rⱼ − rᵢ‖ between bodies i and j' },
      { symbol: 'ε', meaning: 'Plummer softening factor preventing singularities as rᵢⱼ → 0' },
    ],
    codeTitle: 'Pairwise O(N²/2) Acceleration Kernel — src/physics/engine.ts',
    codeLanguage: 'TypeScript',
    codeSnippet: `// Exploit Newton's 3rd Law symmetry: compute each (i, j) pair once
const eps2 = softening * softening;
for (let i = 0; i < n; i++) {
  for (let j = i + 1; j < n; j++) {
    const dx = bodies[j].pos.x - bodies[i].pos.x;
    const dy = bodies[j].pos.y - bodies[i].pos.y;
    const dz = bodies[j].pos.z - bodies[i].pos.z;

    const distSq = dx * dx + dy * dy + dz * dz + eps2;
    const invDist = 1.0 / Math.sqrt(distSq);
    const f = G * invDist * invDist * invDist;

    bodies[i].acc.x += dx * f * bodies[j].mass; // Equal & opposite pull
    bodies[j].acc.x -= dx * f * bodies[i].mass;
  }
}`,
    liveMetricFocus: 'solar',
  },
  {
    id: 'velocity-verlet',
    index: 2,
    chapter: '02. Symplectic Integration',
    title: 'Kick-Drift-Kick Velocity Verlet Solver',
    summary:
      'Orbiting planets complete thousands of steps. Velocity Verlet advances velocity by a half-step (kick), updates positions by a full step (drift), recomputes forces at the new coordinates, and completes the velocity half-step. Watch the live cyan velocity and amber acceleration vectors.',
    presetId: 'solar-system',
    integrator: 'verlet',
    dtOverride: 0.0012,
    timeScaleOverride: 0.16,
    wellDepthOverride: 0.85,
    visuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    camera: {
      position: { x: 2, y: 9.5, z: 13.5 },
      target: { x: 0, y: -0.4, z: 0 },
      fov: 44,
    },
    formulas: [
      {
        label: '1. Half-Step Velocity Kick',
        expression: 'vₙ₊½ = vₙ + aₙ · (Δt / 2)',
        note: 'Projects momentum forward to the midpoint of the step.',
      },
      {
        label: '2. Full-Step Position Drift',
        expression: 'rₙ₊₁ = rₙ + vₙ₊½ · Δt',
        note: 'Advances 3D coordinates using midpoint velocity for 2nd-order accuracy.',
      },
      {
        label: '3–4. Re-Evaluate Force & Finish Kick',
        expression: 'aₙ₊₁ = a(rₙ₊₁),    vₙ₊₁ = vₙ₊½ + aₙ₊₁ · (Δt / 2)',
        note: 'Time-reversible and symplectic: bounds long-term orbital energy error.',
      },
    ],
    variables: [
      { symbol: 'Δt', meaning: 'Fixed integration step size in years' },
      { symbol: 'vₙ₊½', meaning: 'Midpoint leapfrog velocity (AU/yr)' },
      { symbol: 'a(rₙ₊₁)', meaning: 'Updated gravitational field at new positions' },
    ],
    codeTitle: 'Velocity Verlet Stepper — src/physics/engine.ts',
    codeLanguage: 'TypeScript',
    codeSnippet: `const halfDt = 0.5 * dt;
// 1. Half-step velocity kick & 2. Full-step position drift
for (let i = 0; i < n; i++) {
  const b = bodies[i];
  b.vel.x += b.acc.x * halfDt;
  b.vel.y += b.acc.y * halfDt;
  b.vel.z += b.acc.z * halfDt;

  b.pos.x += b.vel.x * dt;
  b.pos.y += b.vel.y * dt;
  b.pos.z += b.vel.z * dt;
}
// 3. Recompute gravitational acceleration at r_{n+1}
this.computeAccelerations(bodies, G, softening);
// 4. Complete second half-step velocity kick
for (let i = 0; i < n; i++) {
  bodies[i].vel.x += bodies[i].acc.x * halfDt;
  bodies[i].vel.y += bodies[i].acc.y * halfDt;
  bodies[i].vel.z += bodies[i].acc.z * halfDt;
}`,
    liveMetricFocus: 'verlet',
  },
  {
    id: 'kepler-laws',
    index: 3,
    chapter: '03. Task 1 Verification',
    title: "Kepler's 1st & 2nd Laws: Equal Areas in Equal Times",
    summary:
      'An eccentric two-body orbit (e = 0.52) reveals Kepler’s laws in action. The Sun sits at one focus of the ellipse. As the planet whips past perihelion, the wedge is short and wide; near aphelion it is long and narrow—yet every equal-time cyan and amber wedge sweeps the exact same area.',
    presetId: 'kepler-two-body',
    integrator: 'verlet',
    dtOverride: 0.001,
    timeScaleOverride: 0.42,
    wellDepthOverride: 0.55,
    visuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: true,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    camera: {
      position: { x: -5.2, y: 26, z: 10 },
      target: { x: -5.2, y: 0, z: 0 },
      fov: 44,
    },
    formulas: [
      {
        label: "Kepler's 2nd Law (Areal Velocity)",
        expression: 'dA / dt = ½ · ‖ r × v ‖ = L / (2m) = constant',
        note: 'Direct consequence of central-force conservation of angular momentum.',
      },
      {
        label: "Kepler's 3rd Law (Harmonic Ratio)",
        expression: 'T² / a³ = 4π² / [G · (M☉ + m)] = 1.000 yr²/AU³',
        note: 'Verified continuously from live semi-major axis a = −μ / (2ε).',
      },
    ],
    variables: [
      { symbol: 'e', meaning: 'Orbital eccentricity vector magnitude ‖(v×h)/μ − r̂‖' },
      { symbol: 'dA/dt', meaning: 'Instantaneous swept area per year (AU²/yr)' },
      { symbol: 'a', meaning: 'Semi-major axis derived from specific orbital energy' },
    ],
    codeTitle: 'Real-Time Cross-Product Area Sweep — src/physics/engine.ts',
    codeLanguage: 'TypeScript',
    codeSnippet: `// Infinitesimal triangle swept between r_prev and r_next relative to star:
// dA = 0.5 * || (r_prev - r_star) x (r_next - r_star) ||
const ax = prevPt.x - star.x, ay = prevPt.y - star.y, az = prevPt.z - star.z;
const bx = nextPt.x - star.x, by = nextPt.y - star.y, bz = nextPt.z - star.z;

const cx = ay * bz - az * by;
const cy = az * bx - ax * bz;
const cz = ax * by - ay * bx;
currentSector.area += 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);

// Every fixed 0.085 yr interval, lock the sector and alternate color
if (currentSector.elapsed >= KEPLER_SECTOR_DURATION_YR) {
  startNextEqualTimeSector();
}`,
    liveMetricFocus: 'kepler',
  },
  {
    id: 'energy-conservation',
    index: 4,
    chapter: '04. Task 2 Verification',
    title: 'Hamiltonian Energy Conservation Under Velocity Verlet',
    summary:
      'At every simulation step we compute total kinetic energy K and pairwise gravitational potential U. Even as K and U continuously trade back and forth along elliptical orbits, Velocity Verlet keeps total mechanical energy E = K + U locked to within thousandths of a percent.',
    presetId: 'energy-lab',
    integrator: 'verlet',
    dtOverride: 0.0015,
    timeScaleOverride: 0.58,
    wellDepthOverride: 0.9,
    visuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    camera: {
      position: { x: 10, y: 18, z: 22 },
      target: { x: 0, y: -1, z: 0 },
      fov: 45,
    },
    formulas: [
      {
        label: 'Total Mechanical Energy',
        expression: 'E = K + U = Σᵢ ½ mᵢ vᵢ²  −  Σᵢ<ⱼ  G mᵢ mⱼ / √(rᵢⱼ² + ε²)',
        note: 'Must remain strictly invariant in an isolated conservative gravitational field.',
      },
      {
        label: 'Relative Energy Drift Metric',
        expression: 'δE(%) = | E(t) − E₀ | / | E₀ | × 100%',
        note: 'Velocity Verlet produces tiny bounded oscillations instead of secular runaway.',
      },
    ],
    variables: [
      { symbol: 'K', meaning: 'Total translational kinetic energy (M☉·AU²/yr²)' },
      { symbol: 'U', meaning: 'Negative gravitational binding potential energy' },
      { symbol: 'δE', meaning: 'Fractional percentage drift from initial energy E₀' },
    ],
    codeTitle: 'Live Conserved Quantities Evaluator — src/physics/engine.ts',
    codeLanguage: 'TypeScript',
    codeSnippet: `let kinetic = 0, potential = 0;
for (let i = 0; i < n; i++) {
  const b = bodies[i];
  kinetic += 0.5 * b.mass * (b.vel.x**2 + b.vel.y**2 + b.vel.z**2);
  for (let j = i + 1; j < n; j++) {
    const dx = bodies[j].pos.x - b.pos.x;
    const dy = bodies[j].pos.y - b.pos.y;
    const dz = bodies[j].pos.z - b.pos.z;
    const dist = Math.sqrt(dx*dx + dy*dy + dz*dz + eps2);
    potential -= (G * b.mass * bodies[j].mass) / dist;
  }
}
const total = kinetic + potential;
const driftPct = (Math.abs(total - initialEnergy) / Math.abs(initialEnergy)) * 100;`,
    liveMetricFocus: 'energy',
  },
  {
    id: 'euler-instability',
    index: 5,
    chapter: '05. Numerical Instability Demo',
    title: 'Why Forward Euler Fails at Large Time Steps (Δt)',
    summary:
      'Watch what happens right now as we switch live to non-symplectic Forward Euler with a coarse Δt = 0.022 yr. Because Euler projects velocity tangentially outward before curving, it injects artificial energy on every step—causing Earth and Mars to spiral away while δE skyrockets!',
    presetId: 'energy-lab',
    integrator: 'euler',
    dtOverride: 0.022,
    timeScaleOverride: 0.72,
    wellDepthOverride: 0.75,
    visuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    camera: {
      position: { x: 0, y: 34, z: 18 },
      target: { x: 0, y: 0, z: 0 },
      fov: 46,
    },
    formulas: [
      {
        label: 'Explicit Forward Euler Update',
        expression: 'rₙ₊₁ = rₙ + vₙ · Δt,    vₙ₊₁ = vₙ + a(rₙ) · Δt',
        note: 'First-order local error O(Δt²) accumulates systematically outward on curved orbits.',
      },
      {
        label: 'Artificial Phase-Space Expansion',
        expression: 'det(J_Euler) = 1 + ω² Δt² > 1   vs   det(J_Verlet) = 1',
        note: 'Euler violates Liouville’s theorem; Verlet preserves exact phase-space area.',
      },
    ],
    variables: [
      { symbol: 'J', meaning: 'Jacobian matrix of one discrete time-step mapping' },
      { symbol: 'ω', meaning: 'Instantaneous orbital angular frequency √(μ/r³)' },
      { symbol: 'O(Δt²)', meaning: 'Per-step truncation error that grows linearly over orbits' },
    ],
    codeTitle: 'Non-Symplectic Euler vs Symplectic Verlet — src/physics/engine.ts',
    codeLanguage: 'TypeScript',
    codeSnippet: `// Forward Euler: uses stale velocity v_n for full step -> spirals outward!
this.computeAccelerations(bodies, G, softening);
for (let i = 0; i < n; i++) {
  const b = bodies[i];
  b.pos.x += b.vel.x * dt;   // Overshoots ellipse tangent
  b.pos.y += b.vel.y * dt;
  b.pos.z += b.vel.z * dt;
  b.vel.x += b.acc.x * dt;   // Acceleration lags behind new position
  b.vel.y += b.acc.y * dt;
  b.vel.z += b.acc.z * dt;
}`,
    liveMetricFocus: 'euler',
  },
  {
    id: 'three-body-perturbation',
    index: 6,
    chapter: '06. Task 3A · Chaos',
    title: 'Super-Jupiter Perturbation & Orbital Resonances',
    summary:
      'Adding a massive third body breaks Kepler’s closed analytical solution forever. Here a 37-Jupiter-mass giant orbits at 3.9 AU, visibly warping the spacetime well, pulling the Sun off-center around the barycenter, and chaotically distorting inner asteroids and planets.',
    presetId: 'jupiter-perturbation',
    integrator: 'verlet',
    dtOverride: 0.0012,
    timeScaleOverride: 0.55,
    wellDepthOverride: 1.35,
    visuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    camera: {
      position: { x: 14, y: 24, z: 32 },
      target: { x: 0, y: -1.5, z: 0 },
      fov: 45,
    },
    formulas: [
      {
        label: 'Three-Body Perturbing Acceleration',
        expression: 'a_planet = −G M☉ r / r³  +  G M_J · [ (r_J − r)/|r_J − r|³ − r_J/|r_J|³ ]',
        note: 'Direct plus indirect tidal perturbation terms excite eccentricity and precession.',
      },
      {
        label: 'Barycentric Rest Frame Transformation',
        expression: 'R_cm = (Σ mᵢ rᵢ) / (Σ mᵢ) = 0,    V_cm = (Σ mᵢ vᵢ) / (Σ mᵢ) = 0',
        note: 'Eliminates net linear momentum drift so the Sun’s reflex wobble stays centered.',
      },
    ],
    variables: [
      { symbol: 'M_J', meaning: 'Perturbing giant mass (0.035 M☉ ≈ 37 Jupiter masses)' },
      { symbol: 'R_cm', meaning: 'System center of mass (barycenter)' },
      { symbol: 'V_cm', meaning: 'Net momentum velocity subtracted at initialization' },
    ],
    codeTitle: 'Barycentric Frame Zeroing — src/physics/presets.ts',
    codeLanguage: 'TypeScript',
    codeSnippet: `function recenterBarycenter(bodies: CelestialBody[]) {
  let M = 0, cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0;
  for (const b of bodies) {
    M += b.mass;
    cx += b.mass * b.pos.x; cy += b.mass * b.pos.y; cz += b.mass * b.pos.z;
    vx += b.mass * b.vel.x; vy += b.mass * b.vel.y; vz += b.mass * b.vel.z;
  }
  for (const b of bodies) {
    b.pos.x -= cx / M; b.pos.y -= cy / M; b.pos.z -= cz / M;
    b.vel.x -= vx / M; b.vel.y -= vy / M; b.vel.z -= vz / M;
  }
}`,
    liveMetricFocus: 'perturbation',
  },
  {
    id: 'star-cluster',
    index: 7,
    chapter: '07. Task 3B · Stellar Dynamics',
    title: '20-Star Bound Cluster & Virial Equilibrium',
    summary:
      'Twenty multi-spectral stars (O/B blue giants through M red dwarfs) weave through full 3D space under mutual self-gravity. Initializing velocities via the Virial Theorem (2K/|U| ≈ 0.82) keeps the cluster gravitationally bound while softening ε = 0.22 AU prevents explosive slingshots.',
    presetId: 'star-cluster',
    integrator: 'verlet',
    dtOverride: 0.0018,
    softeningOverride: 0.22,
    timeScaleOverride: 0.44,
    wellDepthOverride: 1.4,
    visuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: false,
      showKeplerAreas: false,
      showLabels: false,
      showBloom: true,
      autoRotateCamera: true,
    },
    camera: {
      position: { x: 20, y: 16, z: 26 },
      target: { x: 0, y: -1, z: 0 },
      fov: 48,
    },
    formulas: [
      {
        label: 'Gravitational Virial Theorem',
        expression: 'Q_virial = 2K / |U|   (Bound if Q < 2, Equilibrium at Q ≈ 1)',
        note: 'Scales initial stellar speed dispersion so the cluster neither collapses nor evaporates.',
      },
      {
        label: 'Plummer Softened Potential',
        expression: 'Φᵢ = −Σⱼ≠ᵢ  G mⱼ / √(rᵢⱼ² + ε²)',
        note: 'Bounds maximum acceleration during close 3D stellar encounters to G m / ε².',
      },
    ],
    variables: [
      { symbol: 'Q_virial', meaning: 'Virial ratio tracked live in telemetry' },
      { symbol: 'N = 20', meaning: '190 simultaneous mutual gravitational pairs per step' },
      { symbol: 'ε = 0.22', meaning: 'Softening radius in AU stabilizing close flybys' },
    ],
    codeTitle: 'Virial Velocity Calibration — src/physics/presets.ts',
    codeLanguage: 'TypeScript',
    codeSnippet: `// Compute initial gravitational binding energy U and kinetic K
const targetK = 0.41 * Math.abs(U); // Enforce 2K / |U| = 0.82 (bound cluster)
const scale = Math.sqrt(targetK / K);

for (const star of bodies) {
  star.vel.x *= scale;
  star.vel.y *= scale;
  star.vel.z *= scale;
}`,
    liveMetricFocus: 'cluster',
  },
  {
    id: 'spacetime-shader-figure8',
    index: 8,
    chapter: '08. GPU Visualization & Choreography',
    title: 'Real-Time GLSL Spacetime Curvature & Figure-8 Orbit',
    summary:
      'Witness the celebrated Chenciner–Montgomery Figure-8 three-body choreography (zero net angular momentum) gliding above our real-time GPU spacetime mesh. Every frame, a custom GLSL vertex shader sums the exact potential wells of all active bodies while a fragment shader renders anti-aliased equipotential contours.',
    presetId: 'figure-eight',
    integrator: 'verlet',
    dtOverride: 0.0008,
    softeningOverride: 0.001,
    timeScaleOverride: 0.3,
    wellDepthOverride: 1.35,
    visuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: true,
    },
    camera: {
      position: { x: 0, y: 14, z: 22 },
      target: { x: 0, y: -2.2, z: 0 },
      fov: 44,
    },
    formulas: [
      {
        label: 'GPU Metric Embedding Surface',
        expression: 'y(x, z) = −min( y_max,  s · Σₖ  m_eff,k / √((x − xₖ)² + (z − zₖ)² + r₀²) )',
        note: 'Evaluated in parallel across 16,641 mesh vertices at 60 FPS on the GPU.',
      },
      {
        label: 'Screen-Space Anti-Aliased Equipotentials',
        expression: 'contour = 1 − clamp( |fract(Φ · k − 0.5) − 0.5| / fwidth(Φ · k), 0, 1 )',
        note: 'Uses hardware partial derivatives (fwidth) for razor-sharp contour rings at any angle.',
      },
    ],
    variables: [
      { symbol: 'uBodies[24]', meaning: 'Uniform array streaming live world (x, y, z, m_eff) to GPU' },
      { symbol: 'fwidth()', meaning: 'GLSL screen-space derivative preventing grid moiré' },
      { symbol: 'L = 0', meaning: 'Exact zero total angular momentum of the Figure-8 braid' },
    ],
    codeTitle: 'Dynamic Spacetime Potential Vertex Shader — src/scene/shaders.ts',
    codeLanguage: 'GLSL',
    codeSnippet: `uniform vec4 uBodies[24]; // xyz = world position, w = effective mass
uniform int uBodyCount;
uniform float uDepthScale;

void main() {
  vec3 pos = position;
  float potential = 0.0;
  for (int i = 0; i < 24; i++) {
    if (i >= uBodyCount) break;
    vec2 d = pos.xz - uBodies[i].xz;
    potential += uBodies[i].w / sqrt(dot(d, d) + 2.8);
  }
  pos.y -= min(16.0, potential * uDepthScale * 5.2);
  vDepth = -pos.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`,
    liveMetricFocus: 'shader',
  },
];
