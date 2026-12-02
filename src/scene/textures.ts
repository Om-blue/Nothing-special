import * as THREE from 'three';
import { BodyVisualKind } from '../physics/types';

// Fast deterministic 2D value noise + FBM for rich seamless planetary maps
function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// Seamless spherical noise sampled via 3D direction projected onto 2D harmonics
function sphereFbm(lon: number, lat: number, scale: number, seed: number, octaves = 5): number {
  const cx = Math.cos(lat) * Math.cos(lon) * scale;
  const cy = Math.sin(lat) * scale;
  const cz = Math.cos(lat) * Math.sin(lon) * scale;

  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n1 = noise2D(cx * freq + cz * freq * 0.71, cy * freq - cz * freq * 0.53, seed + i * 19);
    const n2 = noise2D(cz * freq - cx * freq * 0.61, cy * freq + cx * freq * 0.47, seed + i * 37 + 11);
    value += amp * (0.5 * (n1 + n2));
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

function lerpColor(c1: [number, number, number], c2: [number, number, number], t: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * k),
    Math.round(c1[1] + (c2[1] - c1[1]) * k),
    Math.round(c1[2] + (c2[2] - c1[2]) * k),
  ];
}

export interface PlanetaryTextureSet {
  map: THREE.CanvasTexture;
  normalMap?: THREE.DataTexture;
  roughnessMap?: THREE.DataTexture;
  nightMap?: THREE.DataTexture;
  cloudMap?: THREE.CanvasTexture;
  ringMap?: THREE.CanvasTexture;
}

export class ProceduralTextureCache {
  private cache = new Map<string, PlanetaryTextureSet>();
  private maxAnisotropy: number;

  constructor(maxAnisotropy: number) {
    this.maxAnisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  }

  public getPlanetTextures(kind: BodyVisualKind): PlanetaryTextureSet {
    const existing = this.cache.get(kind);
    if (existing) return existing;

    const set = this.generateForKind(kind);
    this.cache.set(kind, set);
    return set;
  }

  private configureColorTexture(canvas: HTMLCanvasElement, repeatX = false): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    if (repeatX) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    tex.needsUpdate = true;
    return tex;
  }

  private createNormalFromHeight(heightField: Float32Array, width: number, height: number, strength: number): THREE.DataTexture {
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      const yUp = Math.max(0, y - 1);
      const yDn = Math.min(height - 1, y + 1);
      for (let x = 0; x < width; x++) {
        const xL = (x - 1 + width) % width;
        const xR = (x + 1) % width;

        const hL = heightField[y * width + xL];
        const hR = heightField[y * width + xR];
        const hU = heightField[yUp * width + x];
        const hD = heightField[yDn * width + x];

        const dx = (hL - hR) * strength;
        const dy = (hU - hD) * strength;
        const dz = 1.0;
        const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

        const idx = (y * width + x) * 4;
        data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  }

  private generateForKind(kind: BodyVisualKind): PlanetaryTextureSet {
    const width = 768;
    const height = 384;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(width, height);
    const data = img.data;

    const heightField = new Float32Array(width * height);
    const roughData = kind === 'earth' ? new Uint8Array(width * height * 4) : null;
    const nightData = kind === 'earth' ? new Uint8Array(width * height * 4) : null;

    for (let y = 0; y < height; y++) {
      const v = y / (height - 1);
      const lat = (v - 0.5) * Math.PI;
      const absLat = Math.abs(lat) / (Math.PI * 0.5);

      for (let x = 0; x < width; x++) {
        const u = x / width;
        const lon = u * Math.PI * 2;
        const cell = y * width + x;
        const idx = cell * 4;

        let rgb: [number, number, number] = [180, 180, 190];
        let elevNorm = 0.5;

        if (kind === 'earth') {
          const h = sphereFbm(lon, lat, 2.35, 12, 5);
          const ridge = sphereFbm(lon, lat, 6.8, 44, 4);
          const iceMask = absLat + (h - 0.5) * 0.22;

          let roughVal = 210;
          let nightGlow = 0;

          if (iceMask > 0.86) {
            rgb = lerpColor([224, 238, 250], [250, 253, 255], (iceMask - 0.86) * 7);
            elevNorm = 0.65 + (iceMask - 0.86) * 0.4;
            roughVal = 175;
          } else if (h < 0.49) {
            const depth = h / 0.49;
            rgb = lerpColor([6, 22, 64], [22, 92, 168], Math.pow(depth, 1.55));
            // Subtle continental shelf turquoise near coastlines
            if (h > 0.455) {
              rgb = lerpColor(rgb, [34, 134, 186], (h - 0.455) / 0.035);
            }
            elevNorm = 0.25;
            roughVal = 48; // Smooth specular ocean glints!
          } else {
            const elev = (h - 0.49) / 0.51;
            const arid = Math.max(0, 1 - Math.abs(absLat - 0.32) * 3.6) * ridge;
            let land = lerpColor([32, 102, 58], [108, 128, 68], elev * 1.4);
            land = lerpColor(land, [188, 162, 114], arid * 1.3);
            if (elev > 0.52) {
              land = lerpColor(land, [166, 158, 152], (elev - 0.52) * 2.1);
            }
            if (elev > 0.78) {
              land = lerpColor(land, [238, 244, 248], (elev - 0.78) * 3.8);
            }
            rgb = land;
            elevNorm = 0.45 + elev * 0.55 + (ridge - 0.5) * 0.12;
            roughVal = 225;

            // Subtle coastal / temperate city clusters on dark side
            if (elev < 0.34 && absLat < 0.72 && ridge > 0.54) {
              const citySpark = hash2(x, y, 711);
              if (citySpark > 0.72) {
                nightGlow = Math.round(((citySpark - 0.72) / 0.28) * 235);
              }
            }
          }

          if (roughData) {
            roughData[idx] = roughVal;
            roughData[idx + 1] = roughVal;
            roughData[idx + 2] = roughVal;
            roughData[idx + 3] = 255;
          }
          if (nightData) {
            nightData[idx] = nightGlow;
            nightData[idx + 1] = Math.round(nightGlow * 0.72);
            nightData[idx + 2] = Math.round(nightGlow * 0.35);
            nightData[idx + 3] = 255;
          }
        } else if (kind === 'mars') {
          const h = sphereFbm(lon, lat, 2.8, 77, 5);
          const dust = sphereFbm(lon, lat, 7.5, 101, 4);
          if (absLat > 0.88 + (h - 0.5) * 0.1) {
            rgb = [238, 230, 226];
            elevNorm = 0.72;
          } else {
            const base = lerpColor([108, 42, 26], [218, 108, 60], h);
            rgb = lerpColor(base, [176, 78, 42], dust * 0.52);
            elevNorm = h * 0.8 + dust * 0.2;
          }
        } else if (kind === 'jupiter') {
          const swirl = sphereFbm(lon, lat, 3.4, 205, 5);
          const eddy = sphereFbm(lon * 2, lat * 2, 5.2, 211, 3);
          const bandCoord = v * 16 + (swirl - 0.5) * 1.45 + (eddy - 0.5) * 0.28;
          const b1 = Math.sin(bandCoord * Math.PI) * 0.5 + 0.5;
          const b2 = Math.cos(bandCoord * 0.5 * Math.PI + 1.1) * 0.5 + 0.5;
          rgb = lerpColor([158, 104, 68], [240, 218, 186], b1);
          rgb = lerpColor(rgb, [196, 132, 86], b2 * 0.48);
          const dLon = ((u - 0.38 + 1.5) % 1) - 0.5;
          const dLat = v - 0.64;
          const spotDist = Math.sqrt((dLon / 0.068) ** 2 + (dLat / 0.042) ** 2);
          if (spotDist < 1.0) {
            const rim = Math.pow(1 - spotDist, 0.72);
            const spiral = Math.sin(spotDist * 18 + Math.atan2(dLat, dLon) * 2) * 0.15;
            rgb = lerpColor(rgb, [208, 76, 48], Math.min(1, rim * 0.9 + spiral * 0.25));
          }
          elevNorm = 0.45 + b1 * 0.1;
        } else if (kind === 'saturn') {
          const swirl = sphereFbm(lon, lat, 2.4, 309, 4);
          const band = Math.sin((v * 20 + swirl * 0.65) * Math.PI) * 0.5 + 0.5;
          rgb = lerpColor([180, 152, 102], [246, 228, 176], band);
          if (absLat > 0.78) {
            rgb = lerpColor(rgb, [146, 142, 128], (absLat - 0.78) * 3.5);
          }
          elevNorm = 0.48 + band * 0.05;
        } else if (kind === 'venus') {
          const swirl = sphereFbm(lon + Math.sin(lat * 3) * 0.45, lat, 2.8, 51, 5);
          const band = Math.sin((v * 9 + swirl * 1.45) * Math.PI) * 0.5 + 0.5;
          rgb = lerpColor([194, 136, 58], [250, 218, 150], band * 0.6 + swirl * 0.4);
          elevNorm = 0.45 + swirl * 0.12;
        } else if (kind === 'uranus') {
          const haze = sphereFbm(lon, lat, 1.9, 412, 3);
          const band = Math.sin((v * 7 + haze * 0.3) * Math.PI) * 0.5 + 0.5;
          rgb = lerpColor([104, 206, 224], [178, 240, 248], band * 0.5 + haze * 0.5);
          elevNorm = 0.5;
        } else if (kind === 'neptune') {
          const storm = sphereFbm(lon, lat, 3.2, 519, 4);
          const band = Math.sin((v * 12 + storm * 0.85) * Math.PI) * 0.5 + 0.5;
          rgb = lerpColor([32, 68, 182], [88, 144, 244], band * 0.55 + storm * 0.45);
          elevNorm = 0.48 + storm * 0.08;
        } else {
          // Mercury & rocky asteroids with cratered terrain relief
          const crater = sphereFbm(lon, lat, 4.8, 901, 5);
          const fine = sphereFbm(lon, lat, 12.5, 913, 3);
          const tone = 88 + crater * 102 + (fine - 0.5) * 38;
          const clamped = Math.max(52, Math.min(212, Math.round(tone)));
          rgb = [clamped, clamped - 4, clamped - 8];
          elevNorm = crater * 0.72 + fine * 0.28;
        }

        heightField[cell] = elevNorm;
        data[idx] = rgb[0];
        data[idx + 1] = rgb[1];
        data[idx + 2] = rgb[2];
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    const result: PlanetaryTextureSet = {
      map: this.configureColorTexture(canvas, true),
    };

    // Normal relief map for rocky planets & Earth
    if (kind === 'earth' || kind === 'mars' || kind === 'mercury' || kind === 'asteroid') {
      result.normalMap = this.createNormalFromHeight(
        heightField,
        width,
        height,
        kind === 'earth' ? 4.5 : 5.8
      );
    }

    if (roughData) {
      const rTex = new THREE.DataTexture(roughData, width, height, THREE.RGBAFormat);
      rTex.colorSpace = THREE.NoColorSpace;
      rTex.wrapS = THREE.RepeatWrapping;
      rTex.wrapT = THREE.ClampToEdgeWrapping;
      rTex.anisotropy = this.maxAnisotropy;
      rTex.needsUpdate = true;
      result.roughnessMap = rTex;
    }

    if (nightData) {
      const nTex = new THREE.DataTexture(nightData, width, height, THREE.RGBAFormat);
      nTex.colorSpace = THREE.SRGBColorSpace;
      nTex.wrapS = THREE.RepeatWrapping;
      nTex.wrapT = THREE.ClampToEdgeWrapping;
      nTex.anisotropy = this.maxAnisotropy;
      nTex.needsUpdate = true;
      result.nightMap = nTex;
    }

    if (kind === 'earth') {
      result.cloudMap = this.createCloudTexture();
    }
    if (kind === 'saturn' || kind === 'uranus') {
      result.ringMap = this.createPlanetaryRingTexture(kind);
    }
    return result;
  }

  private createCloudTexture(): THREE.CanvasTexture {
    const width = 768;
    const height = 384;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(width, height);
    const data = img.data;

    for (let y = 0; y < height; y++) {
      const lat = (y / (height - 1) - 0.5) * Math.PI;
      for (let x = 0; x < width; x++) {
        const lon = (x / width) * Math.PI * 2;
        const n = sphereFbm(lon + Math.sin(lat * 4) * 0.28, lat, 3.8, 888, 5);
        const alpha = Math.max(0, Math.min(1, (n - 0.46) * 3.2));
        const idx = (y * width + x) * 4;
        data[idx] = 248;
        data[idx + 1] = 252;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(alpha * 225);
      }
    }
    ctx.putImageData(img, 0, 0);
    return this.configureColorTexture(canvas, true);
  }

  private createPlanetaryRingTexture(kind: 'saturn' | 'uranus'): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;

    for (let x = 0; x < size; x++) {
      const t = x / (size - 1);
      let alpha = 0;
      let col: [number, number, number] = [225, 204, 162];

      if (kind === 'uranus') {
        // Fine icy epsilon & delta rings
        const ringBand =
          (t > 0.25 && t < 0.3) ||
          (t > 0.48 && t < 0.52) ||
          (t > 0.72 && t < 0.8) ||
          (t > 0.89 && t < 0.93);
        alpha = ringBand ? 0.36 + Math.sin(t * 160) * 0.08 : 0.03;
        col = [165, 224, 238];
      } else {
        if (t > 0.08 && t < 0.24) {
          alpha = 0.24 + Math.sin(t * 140) * 0.05;
          col = [165, 148, 124];
        } else if (t >= 0.24 && t < 0.62) {
          alpha = 0.8 + Math.sin(t * 210) * 0.12 + Math.cos(t * 85) * 0.08;
          col = lerpColor([238, 216, 170], [212, 186, 140], Math.sin(t * 45) * 0.5 + 0.5);
        } else if (t >= 0.62 && t < 0.69) {
          alpha = 0.05;
          col = [90, 82, 72];
        } else if (t >= 0.69 && t < 0.94) {
          const encke = t > 0.85 && t < 0.868 ? 0.08 : 1.0;
          alpha = (0.62 + Math.sin(t * 180) * 0.1) * encke;
          col = [214, 196, 160];
        } else if (t >= 0.96 && t < 0.985) {
          alpha = 0.38;
          col = [235, 220, 190];
        }
      }

      ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${Math.max(0, Math.min(1, alpha))})`;
      ctx.fillRect(x, 0, 1, 16);
    }

    return this.configureColorTexture(canvas, false);
  }

  public dispose(): void {
    for (const set of this.cache.values()) {
      set.map.dispose();
      set.normalMap?.dispose();
      set.roughnessMap?.dispose();
      set.nightMap?.dispose();
      set.cloudMap?.dispose();
      set.ringMap?.dispose();
    }
    this.cache.clear();
  }
}
