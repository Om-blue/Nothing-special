import * as THREE from 'three';

/**
 * Deep-Space Galactic Milky Way & Subtle Nebula Sky-Dome Shader
 * Renders an ultra-deep astronomical backdrop with galactic dust band and faint cosmic filaments.
 */
export function createDeepSpaceSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.07 + vec3(0.31, -0.47, 0.23);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        // Tilt galactic plane 28 degrees to match starfield distribution
        vec3 d = normalize(vDir);
        float c = cos(0.49), s = sin(0.49);
        vec3 g = vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);

        float band = exp(-abs(g.y) * 5.2);
        float cloud = fbm(g * 3.4);
        float dustLane = smoothstep(0.38, 0.72, fbm(g * 6.8 + 2.4));

        vec3 voidCol = vec3(0.012, 0.020, 0.044);
        vec3 nebulaBlue = vec3(0.032, 0.072, 0.145);
        vec3 warmCore = vec3(0.115, 0.082, 0.068);

        float coreGlow = pow(max(0.0, dot(g, normalize(vec3(0.65, 0.0, -0.75)))), 4.0) * band;
        vec3 col = voidCol;
        col += nebulaBlue * band * cloud * 0.85;
        col += warmCore * coreGlow * 0.72;
        // Dark cosmic dust rift through galactic center
        col *= 1.0 - dustLane * band * 0.42;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

/**
 * Animated Procedural Star Photosphere Shader
 * Uses 3D FBM convection cells, granulation, hot active filaments, and limb darkening.
 */
export function createStarSurfaceMaterial(coreHex: string, rimHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(coreHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      void main() {
        vLocalPos = normalize(position);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;

      varying vec3 vNormal;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.12 + vec3(0.37, -0.21, 0.53);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 p = vLocalPos * 4.8 + vec3(uTime * 0.16, -uTime * 0.11, uTime * 0.13);
        float n1 = fbm(p);
        float n2 = fbm(p * 2.1 - vec3(uTime * 0.22) + n1 * 1.45);
        float plasma = smoothstep(0.20, 0.86, n2);
        // Darker magnetic sunspot pores
        float spots = smoothstep(0.22, 0.35, n1);

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.3);

        vec3 hotCenter = mix(uRimColor * 0.85, uCoreColor * 1.4, plasma) * (0.65 + 0.35 * spots);
        vec3 finalCol = mix(hotCenter, uRimColor * 1.65, fresnel * 0.68);
        finalCol += uCoreColor * pow(plasma, 3.2) * 0.52;

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

/**
 * Volumetric Additive Corona Halo Shader for Stars
 */
export function createStarCoronaMaterial(hexColor: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(hexColor) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float intensity = pow(clamp(0.70 - dot(normalize(vNormal), viewDir), 0.0, 1.0), 3.1);
        float streamers = 0.90 + 0.10 * sin(uTime * 1.8 + vNormal.x * 8.0 + vNormal.y * 6.0);
        gl_FragColor = vec4(uColor * 1.45, intensity * 0.85 * streamers);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
}

/**
 * Rayleigh-inspired Atmospheric Scattering Rim Shader for Planets
 */
export function createAtmosphereMaterial(hexColor: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uLightPos: { value: new THREE.Vector3(0, 0, 0) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uLightPos;
      varying vec3 vNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 n = normalize(vNormal);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 lightDir = normalize(uLightPos - vWorldPos);

        float fresnel = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 3.0);
        float sunLit = smoothstep(-0.32, 0.72, dot(n, lightDir));
        float alpha = fresnel * (0.24 + 0.76 * sunLit) * 0.92;

        gl_FragColor = vec4(uColor * 1.35, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/**
 * Extends Earth's MeshStandardMaterial via onBeforeCompile so golden city lights
 * illuminate strictly on the planetary night hemisphere away from the star.
 */
export function applyNightLightsToMaterial(
  material: THREE.MeshStandardMaterial,
  nightMap: THREE.Texture
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMap = { value: nightMap };
    shader.uniforms.uLightPos = { value: new THREE.Vector3(0, 0, 0) };
    material.userData.shader = shader;

    shader.vertexShader =
      'varying vec3 vObsWorldPos;\nvarying vec3 vObsWorldNormal;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vObsWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vObsWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `
      );

    shader.fragmentShader =
      'uniform sampler2D uNightMap;\nuniform vec3 uLightPos;\nvarying vec3 vObsWorldPos;\nvarying vec3 vObsWorldNormal;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        vec3 obsLightDir = normalize(uLightPos - vObsWorldPos);
        float obsNightMask = smoothstep(0.08, -0.24, dot(normalize(vObsWorldNormal), obsLightDir));
        vec3 obsNightCol = texture2D(uNightMap, vMapUv).rgb;
        totalEmissiveRadiance += obsNightCol * obsNightMask * 1.35;
        `
      );
  };
}

/**
 * Real-Time 3D Spacetime Curvature Gravity Well Shader
 * Dynamically deforms mesh vertices downward according to the live summed Newtonian
 * gravitational potential of up to 24 active massive bodies, with glowing equipotential contours.
 */
export const MAX_WELL_BODIES = 24;

export function createGravityWellMaterial(): THREE.ShaderMaterial {
  const initialBodies: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_WELL_BODIES; i++) {
    initialBodies.push(new THREE.Vector4(0, 0, 0, 0));
  }

  return new THREE.ShaderMaterial({
    uniforms: {
      uBodies: { value: initialBodies },
      uBodyCount: { value: 0 },
      uDepthScale: { value: 1.0 },
      uGridSpacing: { value: 2.5 },
      uFadeRadius: { value: 88.0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #define MAX_BODIES ${MAX_WELL_BODIES}
      uniform vec4 uBodies[MAX_BODIES];
      uniform int uBodyCount;
      uniform float uDepthScale;

      varying vec3 vWorldPos;
      varying float vDepth;
      varying vec2 vPlaneXZ;

      void main() {
        vec3 pos = position;
        vPlaneXZ = pos.xz;

        float potential = 0.0;
        for (int i = 0; i < MAX_BODIES; i++) {
          if (i >= uBodyCount) break;
          vec4 b = uBodies[i];
          vec2 d = pos.xz - b.xz;
          float r = sqrt(dot(d, d) + 2.8);
          potential += b.w / r;
        }

        float displacement = -min(16.0, potential * uDepthScale * 5.2);
        pos.y += displacement;

        vDepth = -displacement;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uGridSpacing;
      uniform float uFadeRadius;
      uniform float uTime;

      varying vec3 vWorldPos;
      varying float vDepth;
      varying vec2 vPlaneXZ;

      void main() {
        float dist = length(vPlaneXZ);
        float radialFade = 1.0 - smoothstep(uFadeRadius * 0.48, uFadeRadius, dist);
        if (radialFade <= 0.005) discard;

        // Crisp anti-aliased Cartesian metric grid
        vec2 coord = vPlaneXZ / uGridSpacing;
        vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
        float line = 1.0 - min(min(grid.x, grid.y), 1.0);

        // Major grid lines every 4 cells
        vec2 majorCoord = vPlaneXZ / (uGridSpacing * 4.0);
        vec2 majorGrid = abs(fract(majorCoord - 0.5) - 0.5) / fwidth(majorCoord);
        float majorLine = 1.0 - min(min(majorGrid.x, majorGrid.y), 1.0);

        // Glowing equipotential depth contour rings
        float contourPhase = vDepth * 1.18;
        float contour = 1.0 - min(abs(fract(contourPhase - 0.5) - 0.5) / max(0.02, fwidth(contourPhase)), 1.0);
        float depthNorm = clamp(vDepth / 8.5, 0.0, 1.0);

        vec3 baseGridCol = vec3(0.11, 0.36, 0.60);
        vec3 deepWellCol = vec3(0.22, 0.78, 0.99);
        vec3 hotCoreCol = vec3(0.99, 0.74, 0.25);

        vec3 wellTint = mix(baseGridCol, deepWellCol, smoothstep(0.04, 0.52, depthNorm));
        wellTint = mix(wellTint, hotCoreCol, smoothstep(0.52, 1.0, depthNorm));

        float combinedLine = max(line * 0.44, majorLine * 0.76);
        float contourStrength = contour * smoothstep(0.32, 1.7, vDepth) * 0.7;

        vec3 color = wellTint * (0.15 + combinedLine * 1.2 + contourStrength * 1.35);
        float fillAlpha = (0.04 + depthNorm * 0.24) + combinedLine * (0.28 + depthNorm * 0.44) + contourStrength * 0.42;
        float alpha = clamp(fillAlpha, 0.0, 0.85) * radialFade;

        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
