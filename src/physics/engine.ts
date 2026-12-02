import {
  CelestialBody,
  EnergySample,
  KeplerSector,
  OrbitalElements,
  PresetId,
  SimulationParams,
  SimulationTelemetry,
  Vec3,
} from './types';
import { AU_PER_YR_TO_KMS, G_ASTRO, PRESETS } from './presets';

const MAX_ENERGY_HISTORY = 240;
const MAX_KEPLER_SECTORS = 8;
const KEPLER_SECTOR_DURATION_YR = 0.085; // Equal-time sweep interval

export class NBodyEngine {
  public bodies: CelestialBody[] = [];
  public params: SimulationParams;
  public activePresetId: PresetId = 'solar-system';
  public keplerTargetId: string | null = 'earth';

  public timeYr = 0;
  public stepCount = 0;
  public initialEnergy = 0;
  public energyHistory: EnergySample[] = [];
  public keplerSectors: KeplerSector[] = [];

  private simTimeAccumulator = 0;
  private lastHistoryRecordT = -1;
  private trailSampleCounter = 0;
  private sectorIndexCounter = 0;

  constructor(presetId: PresetId = 'solar-system') {
    const preset = PRESETS[presetId];
    this.params = {
      G: G_ASTRO,
      dt: preset.defaultDt,
      softening: preset.defaultSoftening,
      timeScale: preset.defaultTimeScale,
      integrator: 'verlet',
      paused: false,
      trailLength: 340,
      wellDepth: preset.defaultWellDepth,
      worldScale: preset.worldScale,
    };
    this.loadPreset(presetId);
  }

  public loadPreset(presetId: PresetId): void {
    const preset = PRESETS[presetId];
    this.activePresetId = presetId;
    this.keplerTargetId = preset.keplerTargetId ?? null;
    this.params.G = G_ASTRO;
    this.params.dt = preset.defaultDt;
    this.params.softening = preset.defaultSoftening;
    this.params.timeScale = preset.defaultTimeScale;
    this.params.wellDepth = preset.defaultWellDepth;
    this.params.worldScale = preset.worldScale;

    this.bodies = preset.createBodies(this.params.G);
    this.resetMetrics();
  }

  public resetMetrics(): void {
    this.timeYr = 0;
    this.stepCount = 0;
    this.simTimeAccumulator = 0;
    this.lastHistoryRecordT = -1;
    this.trailSampleCounter = 0;
    this.sectorIndexCounter = 0;
    this.energyHistory = [];
    this.keplerSectors = [];

    this.computeAccelerations(this.bodies, this.params.G, this.params.softening);
    const { kinetic, potential, angularMomentum } = this.computeConservedQuantities();
    this.initialEnergy = kinetic + potential;

    this.energyHistory.push({
      t: 0,
      kinetic,
      potential,
      total: this.initialEnergy,
      driftPct: 0,
      angularMomentum,
    });
    this.lastHistoryRecordT = 0;
    this.initKeplerSector();
  }

  /**
   * Core Gravitational Acceleration Kernel (Softened Newton's Law):
   * a_i = sum_{j != i} G * m_j * (r_j - r_i) / (r_ij^2 + eps^2)^(3/2)
   */
  public computeAccelerations(bodies: CelestialBody[], G: number, softening: number): void {
    const n = bodies.length;
    const eps2 = softening * softening;

    for (let i = 0; i < n; i++) {
      bodies[i].acc.x = 0;
      bodies[i].acc.y = 0;
      bodies[i].acc.z = 0;
    }

    // Exploit Newton's 3rd law symmetry: O(N*(N-1)/2) pairwise evaluations
    for (let i = 0; i < n; i++) {
      const bi = bodies[i];
      for (let j = i + 1; j < n; j++) {
        const bj = bodies[j];
        const dx = bj.pos.x - bi.pos.x;
        const dy = bj.pos.y - bi.pos.y;
        const dz = bj.pos.z - bi.pos.z;

        const distSq = dx * dx + dy * dy + dz * dz + eps2;
        const invDist = 1.0 / Math.sqrt(distSq);
        const invDist3 = invDist * invDist * invDist;
        const f = G * invDist3;

        const fi = f * bj.mass;
        const fj = f * bi.mass;

        bi.acc.x += dx * fi;
        bi.acc.y += dy * fi;
        bi.acc.z += dz * fi;

        bj.acc.x -= dx * fj;
        bj.acc.y -= dy * fj;
        bj.acc.z -= dz * fj;
      }
    }
  }

  /**
   * Advances physics by one fixed step dt using the active numerical integrator.
   */
  public stepOnce(): void {
    const { dt, G, softening, integrator } = this.params;
    const bodies = this.bodies;
    const n = bodies.length;

    if (integrator === 'verlet') {
      // Exact Symplectic Velocity Verlet (Kick-Drift-Kick) from PDF Project 1:
      // 1. v_{n+1/2} = v_n + a_n * (dt / 2)
      // 2. r_{n+1}   = r_n + v_{n+1/2} * dt
      // 3. a_{n+1}   = a(r_{n+1})
      // 4. v_{n+1}   = v_{n+1/2} + a_{n+1} * (dt / 2)
      const halfDt = 0.5 * dt;
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        b.vel.x += b.acc.x * halfDt;
        b.vel.y += b.acc.y * halfDt;
        b.vel.z += b.acc.z * halfDt;

        b.pos.x += b.vel.x * dt;
        b.pos.y += b.vel.y * dt;
        b.pos.z += b.vel.z * dt;
      }

      this.computeAccelerations(bodies, G, softening);

      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        b.vel.x += b.acc.x * halfDt;
        b.vel.y += b.acc.y * halfDt;
        b.vel.z += b.acc.z * halfDt;
      }
    } else if (integrator === 'euler') {
      // Explicit Forward Euler (Non-Symplectic — demonstrates energy drift when compared to Verlet!)
      this.computeAccelerations(bodies, G, softening);
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        const vx = b.vel.x;
        const vy = b.vel.y;
        const vz = b.vel.z;
        b.pos.x += vx * dt;
        b.pos.y += vy * dt;
        b.pos.z += vz * dt;
        b.vel.x += b.acc.x * dt;
        b.vel.y += b.acc.y * dt;
        b.vel.z += b.acc.z * dt;
      }
      this.computeAccelerations(bodies, G, softening);
    } else {
      // Classical 4th-Order Runge-Kutta (RK4)
      const r0: Vec3[] = bodies.map((b) => ({ ...b.pos }));
      const v0: Vec3[] = bodies.map((b) => ({ ...b.vel }));

      // k1
      this.computeAccelerations(bodies, G, softening);
      const k1r = v0.map((v) => ({ ...v }));
      const k1v = bodies.map((b) => ({ ...b.acc }));

      // k2
      for (let i = 0; i < n; i++) {
        bodies[i].pos.x = r0[i].x + 0.5 * dt * k1r[i].x;
        bodies[i].pos.y = r0[i].y + 0.5 * dt * k1r[i].y;
        bodies[i].pos.z = r0[i].z + 0.5 * dt * k1r[i].z;
      }
      this.computeAccelerations(bodies, G, softening);
      const k2r = v0.map((v, i) => ({
        x: v.x + 0.5 * dt * k1v[i].x,
        y: v.y + 0.5 * dt * k1v[i].y,
        z: v.z + 0.5 * dt * k1v[i].z,
      }));
      const k2v = bodies.map((b) => ({ ...b.acc }));

      // k3
      for (let i = 0; i < n; i++) {
        bodies[i].pos.x = r0[i].x + 0.5 * dt * k2r[i].x;
        bodies[i].pos.y = r0[i].y + 0.5 * dt * k2r[i].y;
        bodies[i].pos.z = r0[i].z + 0.5 * dt * k2r[i].z;
      }
      this.computeAccelerations(bodies, G, softening);
      const k3r = v0.map((v, i) => ({
        x: v.x + 0.5 * dt * k2v[i].x,
        y: v.y + 0.5 * dt * k2v[i].y,
        z: v.z + 0.5 * dt * k2v[i].z,
      }));
      const k3v = bodies.map((b) => ({ ...b.acc }));

      // k4
      for (let i = 0; i < n; i++) {
        bodies[i].pos.x = r0[i].x + dt * k3r[i].x;
        bodies[i].pos.y = r0[i].y + dt * k3r[i].y;
        bodies[i].pos.z = r0[i].z + dt * k3r[i].z;
      }
      this.computeAccelerations(bodies, G, softening);
      const k4r = v0.map((v, i) => ({
        x: v.x + dt * k3v[i].x,
        y: v.y + dt * k3v[i].y,
        z: v.z + dt * k3v[i].z,
      }));
      const k4v = bodies.map((b) => ({ ...b.acc }));

      const dt6 = dt / 6.0;
      for (let i = 0; i < n; i++) {
        bodies[i].pos.x = r0[i].x + dt6 * (k1r[i].x + 2 * k2r[i].x + 2 * k3r[i].x + k4r[i].x);
        bodies[i].pos.y = r0[i].y + dt6 * (k1r[i].y + 2 * k2r[i].y + 2 * k3r[i].y + k4r[i].y);
        bodies[i].pos.z = r0[i].z + dt6 * (k1r[i].z + 2 * k2r[i].z + 2 * k3r[i].z + k4r[i].z);

        bodies[i].vel.x = v0[i].x + dt6 * (k1v[i].x + 2 * k2v[i].x + 2 * k3v[i].x + k4v[i].x);
        bodies[i].vel.y = v0[i].y + dt6 * (k1v[i].y + 2 * k2v[i].y + 2 * k3v[i].y + k4v[i].y);
        bodies[i].vel.z = v0[i].z + dt6 * (k1v[i].z + 2 * k2v[i].z + 2 * k3v[i].z + k4v[i].z);
      }
      this.computeAccelerations(bodies, G, softening);
    }

    this.timeYr += dt;
    this.stepCount += 1;
    this.updateKeplerSector(dt);

    // Sample orbital trails
    this.trailSampleCounter += 1;
    const sampleStride = dt < 0.0012 ? 3 : dt < 0.004 ? 2 : 1;
    if (this.trailSampleCounter >= sampleStride) {
      this.trailSampleCounter = 0;
      const maxLen = Math.max(20, this.params.trailLength);
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        b.trail.push({ x: b.pos.x, y: b.pos.y, z: b.pos.z });
        if (b.trail.length > maxLen) {
          b.trail.splice(0, b.trail.length - maxLen);
        }
      }
    }

    // Record energy telemetry sample periodically
    if (this.timeYr - this.lastHistoryRecordT >= Math.max(0.015, dt * 6)) {
      this.recordEnergySample();
    }
  }

  /**
   * Advances simulation smoothly across a real-time frame delta (seconds).
   */
  public advanceFrame(realDeltaSec: number): void {
    if (this.params.paused) return;
    const clampedReal = Math.min(realDeltaSec, 0.05);
    const simDeltaYr = clampedReal * this.params.timeScale;
    this.simTimeAccumulator += simDeltaYr;

    const dt = Math.max(0.0001, this.params.dt);
    const maxSubsteps = 80;
    let steps = 0;
    while (this.simTimeAccumulator >= dt && steps < maxSubsteps) {
      this.stepOnce();
      this.simTimeAccumulator -= dt;
      steps++;
    }
    // Prevent spiral of death if dt is tiny and timeScale is huge
    if (steps === maxSubsteps) {
      this.simTimeAccumulator = 0;
    }
  }

  public getRemainderTime(): number {
    return this.params.paused ? 0 : this.simTimeAccumulator;
  }

  private getPrimaryAndTarget(): { primary: CelestialBody; target: CelestialBody } | null {
    if (this.bodies.length < 2) return null;
    const primary = this.bodies.reduce((best, b) => (b.mass > best.mass ? b : best), this.bodies[0]);
    const target =
      this.bodies.find((b) => b.id === this.keplerTargetId && b.id !== primary.id) ??
      this.bodies.find((b) => b.id !== primary.id);
    if (!target) return null;
    return { primary, target };
  }

  private initKeplerSector(): void {
    const pair = this.getPrimaryAndTarget();
    if (!pair) return;
    this.keplerSectors = [
      {
        index: this.sectorIndexCounter++,
        colorType: 'cyan',
        starPos: { ...pair.primary.pos },
        points: [{ ...pair.target.pos }],
        area: 0,
        elapsed: 0,
        complete: false,
      },
    ];
  }

  private updateKeplerSector(dt: number): void {
    const pair = this.getPrimaryAndTarget();
    if (!pair) return;
    if (this.keplerSectors.length === 0) {
      this.initKeplerSector();
      return;
    }

    let current = this.keplerSectors[this.keplerSectors.length - 1];
    const prevPt = current.points[current.points.length - 1];
    const nextPt = { ...pair.target.pos };
    const star = pair.primary.pos;

    // Cross product triangle area: 0.5 * || (r1 - rStar) x (r2 - rStar) ||
    const ax = prevPt.x - star.x;
    const ay = prevPt.y - star.y;
    const az = prevPt.z - star.z;
    const bx = nextPt.x - star.x;
    const by = nextPt.y - star.y;
    const bz = nextPt.z - star.z;

    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;
    const dArea = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);

    current.area += dArea;
    current.elapsed += dt;
    current.starPos = { ...star };

    // Keep sector geometry vertex count smooth and lightweight
    const minStepDistSq = 0.0004;
    const ddx = nextPt.x - prevPt.x;
    const ddy = nextPt.y - prevPt.y;
    const ddz = nextPt.z - prevPt.z;
    if (ddx * ddx + ddy * ddy + ddz * ddz > minStepDistSq || current.points.length < 3) {
      current.points.push(nextPt);
    }

    if (current.elapsed >= KEPLER_SECTOR_DURATION_YR) {
      current.complete = true;
      current.points.push(nextPt);
      const nextColor = current.colorType === 'cyan' ? 'amber' : 'cyan';
      this.keplerSectors.push({
        index: this.sectorIndexCounter++,
        colorType: nextColor,
        starPos: { ...star },
        points: [nextPt],
        area: 0,
        elapsed: 0,
        complete: false,
      });
      if (this.keplerSectors.length > MAX_KEPLER_SECTORS) {
        this.keplerSectors.shift();
      }
    }
  }

  public computeConservedQuantities(): {
    kinetic: number;
    potential: number;
    angularMomentum: number;
  } {
    const bodies = this.bodies;
    const n = bodies.length;
    const { G, softening } = this.params;
    const eps2 = softening * softening;

    let kinetic = 0;
    let lx = 0;
    let ly = 0;
    let lz = 0;

    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      const v2 = b.vel.x * b.vel.x + b.vel.y * b.vel.y + b.vel.z * b.vel.z;
      kinetic += 0.5 * b.mass * v2;

      lx += b.mass * (b.pos.y * b.vel.z - b.pos.z * b.vel.y);
      ly += b.mass * (b.pos.z * b.vel.x - b.pos.x * b.vel.z);
      lz += b.mass * (b.pos.x * b.vel.y - b.pos.y * b.vel.x);
    }

    let potential = 0;
    for (let i = 0; i < n; i++) {
      const bi = bodies[i];
      for (let j = i + 1; j < n; j++) {
        const bj = bodies[j];
        const dx = bj.pos.x - bi.pos.x;
        const dy = bj.pos.y - bi.pos.y;
        const dz = bj.pos.z - bi.pos.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz + eps2);
        potential -= (G * bi.mass * bj.mass) / dist;
      }
    }

    return {
      kinetic,
      potential,
      angularMomentum: Math.sqrt(lx * lx + ly * ly + lz * lz),
    };
  }

  private recordEnergySample(): void {
    const { kinetic, potential, angularMomentum } = this.computeConservedQuantities();
    const total = kinetic + potential;
    const denom = Math.max(1e-9, Math.abs(this.initialEnergy));
    const driftPct = (Math.abs(total - this.initialEnergy) / denom) * 100;

    this.energyHistory.push({
      t: this.timeYr,
      kinetic,
      potential,
      total,
      driftPct,
      angularMomentum,
    });

    if (this.energyHistory.length > MAX_ENERGY_HISTORY) {
      this.energyHistory.shift();
    }
    this.lastHistoryRecordT = this.timeYr;
  }

  public getOrbitalElements(): OrbitalElements | null {
    const pair = this.getPrimaryAndTarget();
    if (!pair) return null;
    const { primary, target } = pair;
    const mu = this.params.G * (primary.mass + target.mass);
    if (mu <= 0) return null;

    const rx = target.pos.x - primary.pos.x;
    const ry = target.pos.y - primary.pos.y;
    const rz = target.pos.z - primary.pos.z;
    const r = Math.sqrt(rx * rx + ry * ry + rz * rz);
    if (r < 1e-6) return null;

    const vx = target.vel.x - primary.vel.x;
    const vy = target.vel.y - primary.vel.y;
    const vz = target.vel.z - primary.vel.z;
    const v2 = vx * vx + vy * vy + vz * vz;
    const v = Math.sqrt(v2);

    // Specific angular momentum h = r x v
    const hx = ry * vz - rz * vy;
    const hy = rz * vx - rx * vz;
    const hz = rx * vy - ry * vx;
    const h = Math.sqrt(hx * hx + hy * hy + hz * hz);

    // Specific orbital energy epsilon = v^2/2 - mu/r
    const eps = 0.5 * v2 - mu / r;
    const a = eps < -1e-6 ? -mu / (2 * eps) : r;

    // Eccentricity vector e = (v x h)/mu - r/|r|
    const vxhx = vy * hz - vz * hy;
    const vxhy = vz * hx - vx * hz;
    const vxhz = vx * hy - vy * hx;

    const ex = vxhx / mu - rx / r;
    const ey = vxhy / mu - ry / r;
    const ez = vxhz / mu - rz / r;
    const e = Math.sqrt(ex * ex + ey * ey + ez * ez);

    const periodYr = eps < -1e-6 ? 2 * Math.PI * Math.sqrt((a * a * a) / mu) : 0;
    const keplerRatio = periodYr > 0 && a > 0 ? (periodYr * periodYr) / (a * a * a) : 0;
    const arealVelocity = 0.5 * h;

    const recentSectorAreas = this.keplerSectors
      .filter((s) => s.complete)
      .slice(-4)
      .map((s) => s.area);

    return {
      targetName: target.name,
      distanceAU: r,
      speedAUPerYr: v,
      speedKmPerSec: v * AU_PER_YR_TO_KMS,
      semiMajorAxisAU: a,
      eccentricity: e,
      periodYr,
      keplerRatio,
      arealVelocity,
      recentSectorAreas,
    };
  }

  public getTelemetry(): SimulationTelemetry {
    const { kinetic, potential, angularMomentum } = this.computeConservedQuantities();
    const total = kinetic + potential;
    const denom = Math.max(1e-9, Math.abs(this.initialEnergy));
    const energyDriftPct = (Math.abs(total - this.initialEnergy) / denom) * 100;
    const virialRatio = Math.abs(potential) > 1e-9 ? (2 * kinetic) / Math.abs(potential) : 0;

    return {
      timeYr: this.timeYr,
      stepCount: this.stepCount,
      bodyCount: this.bodies.length,
      kineticEnergy: kinetic,
      potentialEnergy: potential,
      totalEnergy: total,
      initialEnergy: this.initialEnergy,
      energyDriftPct,
      angularMomentum,
      virialRatio,
      kepler: this.getOrbitalElements(),
    };
  }

  public addDynamicBody(kind: 'planet' | 'comet' | 'star'): CelestialBody {
    const primary = this.bodies.reduce((best, b) => (b.mass > best.mass ? b : best), this.bodies[0]);
    const angle = Math.random() * Math.PI * 2;
    const dist = kind === 'comet' ? 3.2 : kind === 'star' ? 2.6 : 1.3 + Math.random() * 2.2;
    const vCirc = Math.sqrt((this.params.G * (primary?.mass ?? 1)) / dist);
    const speedFactor = kind === 'comet' ? 0.58 : kind === 'star' ? 0.85 : 1.02;
    const v = vCirc * speedFactor;

    const id = `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const body: CelestialBody = {
      id,
      name:
        kind === 'star'
          ? `Rogue Star ${this.bodies.length}`
          : kind === 'comet'
          ? `Comet ${this.bodies.length}`
          : `Exoplanet ${this.bodies.length}`,
      kind: kind === 'star' ? 'star-blue' : kind === 'comet' ? 'uranus' : 'mars',
      mass: kind === 'star' ? 0.35 : kind === 'comet' ? 1e-7 : 1.5e-4,
      radius: kind === 'star' ? 0.62 : kind === 'comet' ? 0.28 : 0.42,
      color: kind === 'star' ? '#38bdf8' : kind === 'comet' ? '#22d3ee' : '#a78bfa',
      isStar: kind === 'star',
      hasAtmosphere: kind !== 'star',
      atmosphereColor: kind === 'comet' ? '#67e8f9' : '#c4b5fd',
      axialTilt: 0.25,
      rotationSpeed: 1.1,
      pos: {
        x: (primary?.pos.x ?? 0) + Math.cos(angle) * dist,
        y: (Math.random() - 0.5) * 0.4,
        z: (primary?.pos.z ?? 0) + Math.sin(angle) * dist,
      },
      vel: {
        x: (primary?.vel.x ?? 0) - Math.sin(angle) * v,
        y: (Math.random() - 0.5) * 0.3,
        z: (primary?.vel.z ?? 0) + Math.cos(angle) * v,
      },
      acc: { x: 0, y: 0, z: 0 },
      trail: [],
    };
    body.trail.push({ ...body.pos });
    this.bodies.push(body);
    this.computeAccelerations(this.bodies, this.params.G, this.params.softening);
    const { kinetic, potential } = this.computeConservedQuantities();
    this.initialEnergy = kinetic + potential;
    return body;
  }

  public removeBody(id: string): boolean {
    if (this.bodies.length <= 2) return false;
    const idx = this.bodies.findIndex((b) => b.id === id);
    if (idx === -1) return false;
    this.bodies.splice(idx, 1);
    this.computeAccelerations(this.bodies, this.params.G, this.params.softening);
    const { kinetic, potential } = this.computeConservedQuantities();
    this.initialEnergy = kinetic + potential;
    return true;
  }

  public updateBodyMass(id: string, mass: number): void {
    const b = this.bodies.find((body) => body.id === id);
    if (!b) return;
    b.mass = Math.max(1e-9, mass);
    this.computeAccelerations(this.bodies, this.params.G, this.params.softening);
    const { kinetic, potential } = this.computeConservedQuantities();
    this.initialEnergy = kinetic + potential;
  }

  public scaleBodyVelocity(id: string, factor: number): void {
    const b = this.bodies.find((body) => body.id === id);
    if (!b) return;
    b.vel.x *= factor;
    b.vel.y *= factor;
    b.vel.z *= factor;
    const { kinetic, potential } = this.computeConservedQuantities();
    this.initialEnergy = kinetic + potential;
  }
}
