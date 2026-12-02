import { CelestialBody, PresetConfig, PresetId } from './types';

export const G_ASTRO = 4 * Math.PI * Math.PI; // 39.47841760435743 AU^3 / (M_sun * yr^2)
export const AU_PER_YR_TO_KMS = 4.74047; // 1 AU/yr ≈ 4.74047 km/s

function makeBody(partial: Omit<CelestialBody, 'acc' | 'trail'>): CelestialBody {
  return {
    ...partial,
    acc: { x: 0, y: 0, z: 0 },
    trail: [{ ...partial.pos }],
  };
}

/**
 * Helper to create a planet on an exact Keplerian ellipse at perihelion (or phase angle)
 * in the X-Z ecliptic plane with optional orbital inclination.
 */
function createKeplerPlanet(opts: {
  id: string;
  name: string;
  kind: CelestialBody['kind'];
  mass: number;
  radius: number;
  color: string;
  semiMajorAU: number;
  eccentricity: number;
  inclinationDeg?: number;
  phaseRad?: number;
  starMass: number;
  G: number;
  hasRings?: boolean;
  hasAtmosphere?: boolean;
  atmosphereColor?: string;
  axialTilt?: number;
  rotationSpeed?: number;
}): CelestialBody {
  const { semiMajorAU: a, eccentricity: e, starMass, G } = opts;
  const inc = ((opts.inclinationDeg ?? 0) * Math.PI) / 180;
  const phase = opts.phaseRad ?? 0;

  // Start at perihelion rotated by phase angle
  const rPeri = a * (1 - e);
  const vPeri = Math.sqrt((G * (starMass + opts.mass) * (1 + e)) / (a * (1 - e)));

  // Position in orbital plane (x0, 0, z0)
  const cosP = Math.cos(phase);
  const sinP = Math.sin(phase);

  const px = rPeri * cosP;
  const pz = rPeri * sinP;
  const vx = -vPeri * sinP;
  const vz = vPeri * cosP;

  // Tilt around X axis by inclination
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);

  return makeBody({
    id: opts.id,
    name: opts.name,
    kind: opts.kind,
    mass: opts.mass,
    radius: opts.radius,
    color: opts.color,
    isStar: false,
    hasRings: opts.hasRings,
    hasAtmosphere: opts.hasAtmosphere,
    atmosphereColor: opts.atmosphereColor,
    axialTilt: opts.axialTilt ?? 0.15,
    rotationSpeed: opts.rotationSpeed ?? 0.6,
    pos: { x: px, y: pz * sinI, z: pz * cosI },
    vel: { x: vx, y: vz * sinI, z: vz * cosI },
  });
}

/**
 * Shifts positions & velocities into the Center-of-Mass (barycentric) rest frame
 * so the whole system never drifts out of the viewport.
 */
function recenterBarycenter(bodies: CelestialBody[]): CelestialBody[] {
  let totalMass = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let vx = 0;
  let vy = 0;
  let vz = 0;

  for (const b of bodies) {
    totalMass += b.mass;
    cx += b.mass * b.pos.x;
    cy += b.mass * b.pos.y;
    cz += b.mass * b.pos.z;
    vx += b.mass * b.vel.x;
    vy += b.mass * b.vel.y;
    vz += b.mass * b.vel.z;
  }

  if (totalMass > 0) {
    cx /= totalMass;
    cy /= totalMass;
    cz /= totalMass;
    vx /= totalMass;
    vy /= totalMass;
    vz /= totalMass;
    for (const b of bodies) {
      b.pos.x -= cx;
      b.pos.y -= cy;
      b.pos.z -= cz;
      b.vel.x -= vx;
      b.vel.y -= vy;
      b.vel.z -= vz;
      b.trail = [{ ...b.pos }];
    }
  }
  return bodies;
}

// Deterministic PRNG so presets are reproducible and crisp
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PRESETS: Record<PresetId, PresetConfig> = {
  'solar-system': {
    id: 'solar-system',
    name: 'Solar System Orrery',
    shortName: 'Solar System',
    subtitle: 'Full 9-body heliocentric system in Astronomical Units (G = 4π²)',
    pdfTaskTag: 'Project 1 · Full System',
    worldScale: 5.5,
    defaultDt: 0.0015,
    defaultSoftening: 0.005,
    defaultTimeScale: 0.32,
    defaultWellDepth: 1.0,
    defaultVisuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: false,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    defaultCamera: {
      position: { x: 0, y: 24, z: 42 },
      target: { x: 0, y: -1.5, z: 0 },
      fov: 45,
      followBodyId: null,
    },
    keplerTargetId: 'earth',
    createBodies: (G) => {
      const sunMass = 1.0;
      const bodies: CelestialBody[] = [
        makeBody({
          id: 'sun',
          name: 'Sun',
          kind: 'sun',
          mass: sunMass,
          radius: 1.15,
          color: '#fbbf24',
          isStar: true,
          rotationSpeed: 0.25,
          pos: { x: 0, y: 0, z: 0 },
          vel: { x: 0, y: 0, z: 0 },
        }),
        createKeplerPlanet({
          id: 'mercury',
          name: 'Mercury',
          kind: 'mercury',
          mass: 1.66e-7,
          radius: 0.24,
          color: '#cbd5e1',
          semiMajorAU: 0.387,
          eccentricity: 0.205,
          inclinationDeg: 7.0,
          phaseRad: 0.4,
          starMass: sunMass,
          G,
          rotationSpeed: 0.3,
        }),
        createKeplerPlanet({
          id: 'venus',
          name: 'Venus',
          kind: 'venus',
          mass: 2.45e-6,
          radius: 0.38,
          color: '#f59e0b',
          semiMajorAU: 0.723,
          eccentricity: 0.007,
          inclinationDeg: 3.4,
          phaseRad: 2.1,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#fcd34d',
          rotationSpeed: -0.15,
        }),
        createKeplerPlanet({
          id: 'earth',
          name: 'Earth',
          kind: 'earth',
          mass: 3.003e-6,
          radius: 0.44,
          color: '#38bdf8',
          semiMajorAU: 1.0,
          eccentricity: 0.0167,
          inclinationDeg: 0.0,
          phaseRad: 3.9,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#60a5fa',
          axialTilt: 0.41,
          rotationSpeed: 1.4,
        }),
        createKeplerPlanet({
          id: 'mars',
          name: 'Mars',
          kind: 'mars',
          mass: 3.23e-7,
          radius: 0.32,
          color: '#f97316',
          semiMajorAU: 1.524,
          eccentricity: 0.093,
          inclinationDeg: 1.85,
          phaseRad: 5.1,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#fb923c',
          axialTilt: 0.44,
          rotationSpeed: 1.2,
        }),
        createKeplerPlanet({
          id: 'jupiter',
          name: 'Jupiter',
          kind: 'jupiter',
          mass: 9.545e-4,
          radius: 0.92,
          color: '#e2a36b',
          semiMajorAU: 5.203,
          eccentricity: 0.049,
          inclinationDeg: 1.3,
          phaseRad: 0.85,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#fed7aa',
          axialTilt: 0.05,
          rotationSpeed: 2.1,
        }),
        createKeplerPlanet({
          id: 'saturn',
          name: 'Saturn',
          kind: 'saturn',
          mass: 2.858e-4,
          radius: 0.78,
          color: '#fde68a',
          semiMajorAU: 9.537,
          eccentricity: 0.056,
          inclinationDeg: 2.49,
          phaseRad: 2.55,
          starMass: sunMass,
          G,
          hasRings: true,
          hasAtmosphere: true,
          atmosphereColor: '#fef3c7',
          axialTilt: 0.47,
          rotationSpeed: 1.9,
        }),
        createKeplerPlanet({
          id: 'uranus',
          name: 'Uranus',
          kind: 'uranus',
          mass: 4.366e-5,
          radius: 0.56,
          color: '#67e8f9',
          semiMajorAU: 14.8, // Slightly brought in from 19.2 for panoramic framing while retaining exact Kepler motion
          eccentricity: 0.046,
          inclinationDeg: 0.77,
          phaseRad: 4.2,
          starMass: sunMass,
          G,
          hasRings: true,
          hasAtmosphere: true,
          atmosphereColor: '#a5f3fc',
          axialTilt: 1.71,
          rotationSpeed: 1.3,
        }),
        createKeplerPlanet({
          id: 'neptune',
          name: 'Neptune',
          kind: 'neptune',
          mass: 5.15e-5,
          radius: 0.54,
          color: '#6366f1',
          semiMajorAU: 19.5,
          eccentricity: 0.01,
          inclinationDeg: 1.77,
          phaseRad: 5.6,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#818cf8',
          axialTilt: 0.49,
          rotationSpeed: 1.35,
        }),
      ];
      return recenterBarycenter(bodies);
    },
  },

  'kepler-two-body': {
    id: 'kepler-two-body',
    name: 'Kepler Laws Verification',
    shortName: 'Kepler Lab',
    subtitle: 'Task 1 · Eccentric two-body ellipse (e = 0.52) with live equal-area sweep wedges',
    pdfTaskTag: 'Task 1 · Kepler 1st & 2nd Law',
    worldScale: 9.5,
    defaultDt: 0.001,
    defaultSoftening: 0.001,
    defaultTimeScale: 0.45,
    defaultWellDepth: 0.7,
    defaultVisuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: true,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    defaultCamera: {
      position: { x: -4.5, y: 27, z: 14 },
      target: { x: -4.5, y: 0, z: 0 },
      fov: 44,
      followBodyId: null,
    },
    keplerTargetId: 'earth-eccentric',
    createBodies: (G) => {
      const sunMass = 1.0;
      const bodies: CelestialBody[] = [
        makeBody({
          id: 'sun',
          name: 'Sun (Focus F₁)',
          kind: 'sun',
          mass: sunMass,
          radius: 1.1,
          color: '#fbbf24',
          isStar: true,
          rotationSpeed: 0.25,
          pos: { x: 0, y: 0, z: 0 },
          vel: { x: 0, y: 0, z: 0 },
        }),
        createKeplerPlanet({
          id: 'earth-eccentric',
          name: 'Kepler Earth (e = 0.52)',
          kind: 'earth',
          mass: 3.003e-6,
          radius: 0.62,
          color: '#38bdf8',
          semiMajorAU: 1.15,
          eccentricity: 0.52,
          inclinationDeg: 0,
          phaseRad: 0,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#60a5fa',
          axialTilt: 0.41,
          rotationSpeed: 1.5,
        }),
      ];
      return recenterBarycenter(bodies);
    },
  },

  'energy-lab': {
    id: 'energy-lab',
    name: 'Energy & Integrator Lab',
    shortName: 'Energy Lab',
    subtitle: 'Task 2 · Compare symplectic Velocity Verlet vs Forward Euler and Δt stability',
    pdfTaskTag: 'Task 2 · Energy Conservation',
    worldScale: 9.0,
    defaultDt: 0.002,
    defaultSoftening: 0.002,
    defaultTimeScale: 0.6,
    defaultWellDepth: 0.9,
    defaultVisuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    defaultCamera: {
      position: { x: 0, y: 22, z: 24 },
      target: { x: 0, y: -1, z: 0 },
      fov: 45,
      followBodyId: null,
    },
    keplerTargetId: 'earth',
    createBodies: (G) => {
      const sunMass = 1.0;
      const bodies: CelestialBody[] = [
        makeBody({
          id: 'sun',
          name: 'Sun',
          kind: 'sun',
          mass: sunMass,
          radius: 1.1,
          color: '#fbbf24',
          isStar: true,
          rotationSpeed: 0.25,
          pos: { x: 0, y: 0, z: 0 },
          vel: { x: 0, y: 0, z: 0 },
        }),
        createKeplerPlanet({
          id: 'earth',
          name: 'Earth (1 AU)',
          kind: 'earth',
          mass: 3.003e-6,
          radius: 0.55,
          color: '#38bdf8',
          semiMajorAU: 1.0,
          eccentricity: 0.18,
          inclinationDeg: 0,
          phaseRad: 0.2,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#60a5fa',
          axialTilt: 0.41,
          rotationSpeed: 1.5,
        }),
        createKeplerPlanet({
          id: 'mars',
          name: 'Mars (1.52 AU)',
          kind: 'mars',
          mass: 3.23e-7,
          radius: 0.42,
          color: '#f97316',
          semiMajorAU: 1.524,
          eccentricity: 0.14,
          inclinationDeg: 3.0,
          phaseRad: 3.2,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#fb923c',
          rotationSpeed: 1.1,
        }),
      ];
      return recenterBarycenter(bodies);
    },
  },

  'jupiter-perturbation': {
    id: 'jupiter-perturbation',
    name: 'Super-Jupiter Perturbation',
    shortName: '3-Body Chaos',
    subtitle: 'Task 3A · Heavy 35× Jupiter perturbs inner planets and resonant asteroids',
    pdfTaskTag: 'Task 3A · Three-Body Perturbation',
    worldScale: 6.2,
    defaultDt: 0.0012,
    defaultSoftening: 0.015,
    defaultTimeScale: 0.55,
    defaultWellDepth: 1.25,
    defaultVisuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    defaultCamera: {
      position: { x: 8, y: 28, z: 34 },
      target: { x: 0, y: -1.5, z: 0 },
      fov: 45,
      followBodyId: null,
    },
    keplerTargetId: 'earth',
    createBodies: (G) => {
      const sunMass = 1.0;
      const superJupiterMass = 0.035; // ~36.6x real Jupiter mass for dramatic visible perturbations
      const bodies: CelestialBody[] = [
        makeBody({
          id: 'sun',
          name: 'Sun',
          kind: 'sun',
          mass: sunMass,
          radius: 1.1,
          color: '#fbbf24',
          isStar: true,
          rotationSpeed: 0.25,
          pos: { x: 0, y: 0, z: 0 },
          vel: { x: 0, y: 0, z: 0 },
        }),
        createKeplerPlanet({
          id: 'earth',
          name: 'Earth',
          kind: 'earth',
          mass: 3.003e-6,
          radius: 0.45,
          color: '#38bdf8',
          semiMajorAU: 1.0,
          eccentricity: 0.02,
          phaseRad: 0.5,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#60a5fa',
        }),
        createKeplerPlanet({
          id: 'mars',
          name: 'Mars',
          kind: 'mars',
          mass: 3.23e-7,
          radius: 0.36,
          color: '#f97316',
          semiMajorAU: 1.65,
          eccentricity: 0.08,
          phaseRad: 2.3,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#fb923c',
        }),
        createKeplerPlanet({
          id: 'asteroid-1',
          name: 'Resonant Asteroid α',
          kind: 'asteroid',
          mass: 1e-9,
          radius: 0.24,
          color: '#34d399',
          semiMajorAU: 2.55,
          eccentricity: 0.12,
          inclinationDeg: 6,
          phaseRad: 1.4,
          starMass: sunMass,
          G,
        }),
        createKeplerPlanet({
          id: 'asteroid-2',
          name: 'Resonant Asteroid β',
          kind: 'asteroid',
          mass: 1e-9,
          radius: 0.24,
          color: '#a78bfa',
          semiMajorAU: 2.95,
          eccentricity: 0.16,
          inclinationDeg: -5,
          phaseRad: 4.1,
          starMass: sunMass,
          G,
        }),
        createKeplerPlanet({
          id: 'super-jupiter',
          name: 'Super-Jupiter (37 M_J)',
          kind: 'jupiter',
          mass: superJupiterMass,
          radius: 1.05,
          color: '#f59e0b',
          semiMajorAU: 3.9,
          eccentricity: 0.14,
          inclinationDeg: 2.0,
          phaseRad: 0.0,
          starMass: sunMass,
          G,
          hasAtmosphere: true,
          atmosphereColor: '#fed7aa',
          rotationSpeed: 2.3,
        }),
      ];
      return recenterBarycenter(bodies);
    },
  },

  'star-cluster': {
    id: 'star-cluster',
    name: '20-Star Bound Cluster',
    shortName: 'Star Cluster',
    subtitle: 'Task 3B · 20 self-gravitating stars in 3D Virial balance with softening ε',
    pdfTaskTag: 'Task 3B · N-Body Cluster',
    worldScale: 5.4,
    defaultDt: 0.0018,
    defaultSoftening: 0.22,
    defaultTimeScale: 0.42,
    defaultWellDepth: 1.35,
    defaultVisuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: false,
      showKeplerAreas: false,
      showLabels: false,
      showBloom: true,
      autoRotateCamera: true,
    },
    defaultCamera: {
      position: { x: 18, y: 18, z: 28 },
      target: { x: 0, y: 0, z: 0 },
      fov: 48,
      followBodyId: null,
    },
    createBodies: (G) => {
      const rand = mulberry32(42197);
      const count = 20;
      const bodies: CelestialBody[] = [];
      const spectralTypes: Array<{
        kind: CelestialBody['kind'];
        color: string;
        massMin: number;
        massMax: number;
        radMin: number;
        radMax: number;
        label: string;
      }> = [
        { kind: 'star-blue', color: '#60a5fa', massMin: 0.42, massMax: 0.72, radMin: 0.42, radMax: 0.56, label: 'B-Type' },
        { kind: 'sun', color: '#fbbf24', massMin: 0.25, massMax: 0.45, radMin: 0.34, radMax: 0.46, label: 'G-Type' },
        { kind: 'star-gold', color: '#fb923c', massMin: 0.18, massMax: 0.34, radMin: 0.3, radMax: 0.4, label: 'K-Type' },
        { kind: 'star-red', color: '#f43f5e', massMin: 0.12, massMax: 0.25, radMin: 0.26, radMax: 0.36, label: 'M-Type' },
      ];

      // Distribute stars in a bound rotating spherical cluster
      for (let i = 0; i < count; i++) {
        const spec = spectralTypes[i % spectralTypes.length];
        const mass = spec.massMin + rand() * (spec.massMax - spec.massMin);
        const radius = spec.radMin + rand() * (spec.radMax - spec.radMin);

        // Softened Plummer-like radial distribution
        const u = 0.08 + rand() * 0.85;
        const r = 1.65 * Math.pow(u, 0.42);
        const theta = rand() * Math.PI * 2;
        const cosPhi = (rand() * 2 - 1) * 0.65;
        const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));

        const x = r * sinPhi * Math.cos(theta);
        const y = r * cosPhi * 0.65;
        const z = r * sinPhi * Math.sin(theta);

        // Tangential swirl + gentle random dispersion
        const swirl = Math.sqrt((G * 2.4) / (r + 0.8)) * 0.62;
        const vx = -Math.sin(theta) * swirl + (rand() - 0.5) * 1.4;
        const vy = (rand() - 0.5) * 1.1;
        const vz = Math.cos(theta) * swirl + (rand() - 0.5) * 1.4;

        bodies.push(
          makeBody({
            id: `star-${i + 1}`,
            name: `Star ${String(i + 1).padStart(2, '0')} (${spec.label})`,
            kind: spec.kind,
            mass,
            radius,
            color: spec.color,
            isStar: true,
            rotationSpeed: 0.4 + rand() * 0.5,
            pos: { x, y, z },
            vel: { x: vx, y: vy, z: vz },
          })
        );
      }

      // Rescale velocities to enforce Virial Equilibrium (2K / |U| ≈ 0.82 -> tightly bound cluster)
      recenterBarycenter(bodies);
      const eps2 = 0.22 * 0.22;
      let U = 0;
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const dx = bodies[j].pos.x - bodies[i].pos.x;
          const dy = bodies[j].pos.y - bodies[i].pos.y;
          const dz = bodies[j].pos.z - bodies[i].pos.z;
          U -= (G * bodies[i].mass * bodies[j].mass) / Math.sqrt(dx * dx + dy * dy + dz * dz + eps2);
        }
      }
      let K = 0;
      for (const b of bodies) {
        K += 0.5 * b.mass * (b.vel.x * b.vel.x + b.vel.y * b.vel.y + b.vel.z * b.vel.z);
      }
      const targetK = 0.41 * Math.abs(U);
      const scale = K > 0 ? Math.sqrt(targetK / K) : 1;
      for (const b of bodies) {
        b.vel.x *= scale;
        b.vel.y *= scale;
        b.vel.z *= scale;
      }
      return bodies;
    },
  },

  'figure-eight': {
    id: 'figure-eight',
    name: 'Figure-8 Three-Body Choreography',
    shortName: 'Figure-8',
    subtitle: 'Exact Chenciner–Montgomery periodic three-body solution (L = 0)',
    pdfTaskTag: 'Advanced · 3-Body Choreography',
    worldScale: 10.5,
    defaultDt: 0.0008,
    defaultSoftening: 0.001,
    defaultTimeScale: 0.28,
    defaultWellDepth: 1.15,
    defaultVisuals: {
      showGravityWell: true,
      showTrails: true,
      showVectors: true,
      showKeplerAreas: false,
      showLabels: true,
      showBloom: true,
      autoRotateCamera: false,
    },
    defaultCamera: {
      position: { x: 0, y: 20, z: 22 },
      target: { x: 0, y: -1.2, z: 0 },
      fov: 44,
      followBodyId: null,
    },
    createBodies: (G) => {
      // Exact Chenciner-Montgomery (2000) initial conditions scaled for arbitrary G
      const s = Math.sqrt(G);
      const x1 = 0.97000436;
      const z1 = -0.24308753;
      const vx3 = -0.93240737 * s;
      const vz3 = -0.86473146 * s;

      return [
        makeBody({
          id: 'alpha',
          name: 'Star Alpha',
          kind: 'star-blue',
          mass: 1.0,
          radius: 0.65,
          color: '#38bdf8',
          isStar: true,
          rotationSpeed: 0.4,
          pos: { x: x1, y: 0, z: z1 },
          vel: { x: -vx3 / 2, y: 0, z: -vz3 / 2 },
        }),
        makeBody({
          id: 'beta',
          name: 'Star Beta',
          kind: 'sun',
          mass: 1.0,
          radius: 0.65,
          color: '#fbbf24',
          isStar: true,
          rotationSpeed: 0.4,
          pos: { x: -x1, y: 0, z: -z1 },
          vel: { x: -vx3 / 2, y: 0, z: -vz3 / 2 },
        }),
        makeBody({
          id: 'gamma',
          name: 'Star Gamma',
          kind: 'star-red',
          mass: 1.0,
          radius: 0.65,
          color: '#f43f5e',
          isStar: true,
          rotationSpeed: 0.4,
          pos: { x: 0, y: 0, z: 0 },
          vel: { x: vx3, y: 0, z: vz3 },
        }),
      ];
    },
  },
};

export const PRESET_LIST: PresetConfig[] = [
  PRESETS['solar-system'],
  PRESETS['kepler-two-body'],
  PRESETS['energy-lab'],
  PRESETS['jupiter-perturbation'],
  PRESETS['star-cluster'],
  PRESETS['figure-eight'],
];
