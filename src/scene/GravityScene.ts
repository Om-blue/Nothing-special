import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { NBodyEngine } from '../physics/engine';
import {
  CameraPose,
  CameraViewMode,
  CelestialBody,
  ProjectedLabel,
  VisualToggles,
} from '../physics/types';
import { ProceduralTextureCache } from './textures';
import {
  applyNightLightsToMaterial,
  createAtmosphereMaterial,
  createDeepSpaceSkyMaterial,
  createGravityWellMaterial,
  createStarCoronaMaterial,
  createStarSurfaceMaterial,
  MAX_WELL_BODIES,
} from './shaders';

interface BodyVisualNode {
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  planetMat?: THREE.MeshStandardMaterial;
  cloudMesh?: THREE.Mesh;
  atmosphereMat?: THREE.ShaderMaterial;
  starMat?: THREE.ShaderMaterial;
  coronaMat?: THREE.ShaderMaterial;
  selectionRing: THREE.Mesh;
  hitProxy: THREE.Mesh;
  trailLine: THREE.Line;
  trailGeo: THREE.BufferGeometry;
  velArrow: THREE.ArrowHelper;
  accArrow: THREE.ArrowHelper;
  baseColor: THREE.Color;
}

interface AsteroidSeed {
  a: number;
  angle: number;
  speed: number;
  yOffset: number;
  scale: number;
  rotSpeed: number;
}

const MAX_TRAIL_POINTS = 850;
const ASTEROID_COUNT = 320;
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _vec3D = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _dummyObj = new THREE.Object3D();
const _projVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GravityScene {
  private container: HTMLElement;
  private engine: NBodyEngine;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private textures: ProceduralTextureCache;

  private starLight: THREE.PointLight;
  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private gravityWellMesh: THREE.Mesh;
  private gravityWellMat: THREE.ShaderMaterial;
  private keplerGroup: THREE.Group;

  private asteroidBeltMesh: THREE.InstancedMesh | null = null;
  private asteroidSeeds: AsteroidSeed[] = [];

  private bodyNodes = new Map<string, BodyVisualNode>();
  private hitProxies: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  public visuals: VisualToggles;
  public selectedBodyId: string | null = null;
  public followBodyId: string | null = null;
  public cameraMode: CameraViewMode = 'free';

  private povDistanceScale = 1.0;

  // Smooth exponential camera choreography target
  private cameraTransition: {
    active: boolean;
    position: THREE.Vector3;
    target: THREE.Vector3;
    fov: number;
  } = {
    active: false,
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
    fov: 45,
  };

  private frameId = 0;
  private destroyed = false;
  private clock = new THREE.Clock();
  private elapsedTime = 0;
  private lastUiSync = 0;

  private onSelectBody?: (id: string | null) => void;
  private onCameraModeChange?: (mode: CameraViewMode, bodyId: string | null) => void;
  private onLabelsFrame?: (labels: ProjectedLabel[]) => void;
  private onTickTelemetry?: () => void;

  constructor(opts: {
    container: HTMLElement;
    engine: NBodyEngine;
    visuals: VisualToggles;
    onSelectBody?: (id: string | null) => void;
    onCameraModeChange?: (mode: CameraViewMode, bodyId: string | null) => void;
    onLabelsFrame?: (labels: ProjectedLabel[]) => void;
    onTickTelemetry?: () => void;
  }) {
    this.container = opts.container;
    this.engine = opts.engine;
    this.visuals = { ...opts.visuals };
    this.onSelectBody = opts.onSelectBody;
    this.onCameraModeChange = opts.onCameraModeChange;
    this.onLabelsFrame = opts.onLabelsFrame;
    this.onTickTelemetry = opts.onTickTelemetry;

    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03060f);
    this.scene.fog = new THREE.FogExp2(0x03060f, 0.0012);

    // Mandatory procedural RoomEnvironment for PBR reflections on every device
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.24;
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.08, 1800);
    this.camera.position.set(0, 24, 42);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 420;
    this.controls.autoRotateSpeed = 0.52;

    // Cancel automated camera choreography immediately if user grabs the viewport;
    // if user drags while in POV, gracefully switch to Follow Orbit around that body!
    this.controls.addEventListener('start', () => {
      this.cameraTransition.active = false;
      if (this.cameraMode === 'pov') {
        this.cameraMode = 'follow';
        this.onCameraModeChange?.('follow', this.followBodyId);
      }
    });

    // Balanced warm/cool cosmic lighting rig (low ambient so day/night planetary terminators pop!)
    const hemiLight = new THREE.HemisphereLight(0x6e9ee0, 0x0b1120, 0.42);
    this.scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x5288d8, 0.28);
    rimLight.position.set(-45, 22, -50);
    this.scene.add(rimLight);

    this.starLight = new THREE.PointLight(0xfff3db, 5.4, 0, 0.14);
    this.starLight.position.set(0, 0, 0);
    this.scene.add(this.starLight);

    this.textures = new ProceduralTextureCache(this.renderer.capabilities.getMaxAnisotropy());

    // Deep-space Milky Way & Cosmic Nebula Sky Dome
    this.skyMat = createDeepSpaceSkyMaterial();
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(780, 32, 24), this.skyMat);
    this.skyMesh.renderOrder = -10;
    this.scene.add(this.skyMesh);

    // Multi-scale deep space starfield
    this.buildStarfield();

    // Instanced Main Asteroid Belt (shown during Solar System preset)
    this.buildAsteroidBelt();

    // Real-time spacetime curvature gravity well mesh
    const wellGeo = new THREE.PlaneGeometry(184, 184, 136, 136);
    wellGeo.rotateX(-Math.PI / 2);
    this.gravityWellMat = createGravityWellMaterial();
    this.gravityWellMesh = new THREE.Mesh(wellGeo, this.gravityWellMat);
    this.gravityWellMesh.position.y = -2.2;
    this.gravityWellMesh.renderOrder = -1;
    this.scene.add(this.gravityWellMesh);

    // Container for Kepler's 2nd Law equal-area sectors
    this.keplerGroup = new THREE.Group();
    this.scene.add(this.keplerGroup);

    // Post-processing Bloom on hardware GPUs (skipped cleanly on software WebGL)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.54, // strength
        0.48, // radius
        0.64 // threshold
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.syncBodiesWithEngine();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.clock.start();
    this.tick();
  }

  private buildStarfield(): void {
    const count = 4800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const inBand = i < count * 0.48;
      const theta = Math.random() * Math.PI * 2;
      const phi = inBand
        ? Math.PI * 0.5 + (Math.random() - 0.5) * 0.38
        : Math.acos(2 * Math.random() - 1);
      const r = 260 + Math.random() * 440;

      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.cos(phi);
      const z = r * Math.sin(phi) * Math.sin(theta);

      const tilt = 0.49;
      const ty = y * Math.cos(tilt) - z * Math.sin(tilt);
      const tz = y * Math.sin(tilt) + z * Math.cos(tilt);

      positions[i * 3] = x;
      positions[i * 3 + 1] = ty;
      positions[i * 3 + 2] = tz;

      const spec = Math.random();
      if (spec < 0.24) color.setHex(0x9ec5ff);
      else if (spec < 0.66) color.setHex(0xeef4ff);
      else if (spec < 0.88) color.setHex(0xffe7c2);
      else color.setHex(0xffb48a);

      const brightness = 0.3 + Math.random() * 0.7;
      colors[i * 3] = color.r * brightness;
      colors[i * 3 + 1] = color.g * brightness;
      colors[i * 3 + 2] = color.b * brightness;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 1.4,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const stars = new THREE.Points(geo, mat);
    stars.frustumCulled = false;
    this.scene.add(stars);

    // Bright hero anchor stars for crisp astronomical parallax
    const heroCount = 180;
    const hPos = new Float32Array(heroCount * 3);
    const hCol = new Float32Array(heroCount * 3);
    for (let i = 0; i < heroCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 300 + Math.random() * 320;
      hPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      hPos[i * 3 + 1] = r * Math.cos(phi);
      hPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      color.setHex(i % 3 === 0 ? 0xbae6fd : i % 3 === 1 ? 0xfef3c7 : 0xffffff);
      hCol[i * 3] = color.r;
      hCol[i * 3 + 1] = color.g;
      hCol[i * 3 + 2] = color.b;
    }
    const hGeo = new THREE.BufferGeometry();
    hGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
    hGeo.setAttribute('color', new THREE.BufferAttribute(hCol, 3));
    const hMat = new THREE.PointsMaterial({
      size: 2.6,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const heroStars = new THREE.Points(hGeo, hMat);
    heroStars.frustumCulled = false;
    this.scene.add(heroStars);
  }

  private buildAsteroidBelt(): void {
    const geo = new THREE.DodecahedronGeometry(0.068, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x9aa3b2,
      roughness: 0.92,
      metalness: 0.08,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, ASTEROID_COUNT);
    mesh.frustumCulled = false;

    const tint = new THREE.Color();
    for (let i = 0; i < ASTEROID_COUNT; i++) {
      const a = 2.25 + Math.random() * 1.1; // Between Mars (1.52 AU) and Jupiter (5.2 AU)
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.sqrt(this.engine.params.G / (a * a * a));
      const yOffset = (Math.random() - 0.5) * 0.24;
      const scale = 0.55 + Math.random() * 1.15;
      const rotSpeed = (Math.random() - 0.5) * 1.6;
      this.asteroidSeeds.push({ a, angle, speed, yOffset, scale, rotSpeed });

      const tone = 0.58 + Math.random() * 0.36;
      tint.setRGB(tone, tone * 0.95, tone * 0.88);
      mesh.setColorAt(i, tint);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    this.asteroidBeltMesh = mesh;
    this.scene.add(mesh);
  }

  private updateAsteroidBelt(delta: number): void {
    if (!this.asteroidBeltMesh) return;
    const visible = this.engine.activePresetId === 'solar-system';
    this.asteroidBeltMesh.visible = visible;
    if (!visible) return;

    const scale = this.engine.params.worldScale;
    const simStep = this.engine.params.paused ? 0 : Math.min(delta, 0.05) * this.engine.params.timeScale;

    for (let i = 0; i < ASTEROID_COUNT; i++) {
      const seed = this.asteroidSeeds[i];
      seed.angle += seed.speed * simStep;
      const rWorld = seed.a * scale;
      _dummyObj.position.set(
        Math.cos(seed.angle) * rWorld,
        seed.yOffset * scale,
        Math.sin(seed.angle) * rWorld
      );
      _dummyObj.rotation.set(
        this.elapsedTime * seed.rotSpeed,
        seed.angle + this.elapsedTime * seed.rotSpeed * 0.7,
        0
      );
      _dummyObj.scale.setScalar(seed.scale);
      _dummyObj.updateMatrix();
      this.asteroidBeltMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.asteroidBeltMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Rebuilds or reconciles 3D body meshes whenever presets change or bodies are added/removed.
   */
  public syncBodiesWithEngine(): void {
    const activeIds = new Set(this.engine.bodies.map((b) => b.id));

    for (const [id, node] of this.bodyNodes.entries()) {
      if (!activeIds.has(id)) {
        this.disposeBodyNode(node);
        this.bodyNodes.delete(id);
      }
    }

    for (const body of this.engine.bodies) {
      if (!this.bodyNodes.has(body.id)) {
        const node = this.createBodyNode(body);
        this.bodyNodes.set(body.id, node);
      }
    }

    this.hitProxies = Array.from(this.bodyNodes.values()).map((n) => n.hitProxy);
  }

  private createBodyNode(body: CelestialBody): BodyVisualNode {
    const group = new THREE.Group();
    const baseColor = new THREE.Color(body.color);

    let bodyMesh: THREE.Mesh;
    let planetMat: THREE.MeshStandardMaterial | undefined;
    let cloudMesh: THREE.Mesh | undefined;
    let atmosphereMat: THREE.ShaderMaterial | undefined;
    let starMat: THREE.ShaderMaterial | undefined;
    let coronaMat: THREE.ShaderMaterial | undefined;

    if (body.isStar) {
      const palette: Record<string, [string, string]> = {
        sun: ['#fff8de', '#f59e0b'],
        'star-blue': ['#e0f2fe', '#38bdf8'],
        'star-gold': ['#fef3c7', '#f97316'],
        'star-red': ['#ffe4e6', '#e11d48'],
      };
      const [coreHex, rimHex] = palette[body.kind] ?? ['#fff8de', '#f59e0b'];

      starMat = createStarSurfaceMaterial(coreHex, rimHex);
      const starGeo = new THREE.SphereGeometry(body.radius, 48, 36);
      bodyMesh = new THREE.Mesh(starGeo, starMat);
      group.add(bodyMesh);

      const innerHaloMat = new THREE.MeshBasicMaterial({
        color: rimHex,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const innerHalo = new THREE.Mesh(
        new THREE.SphereGeometry(body.radius * 1.15, 32, 24),
        innerHaloMat
      );
      group.add(innerHalo);

      coronaMat = createStarCoronaMaterial(rimHex);
      const coronaMesh = new THREE.Mesh(
        new THREE.SphereGeometry(body.radius * 1.95, 36, 28),
        coronaMat
      );
      group.add(coronaMesh);
    } else {
      const texSet = this.textures.getPlanetTextures(body.kind);
      const planetGeo = new THREE.SphereGeometry(body.radius, 52, 38);

      planetMat = new THREE.MeshStandardMaterial({
        map: texSet.map,
        normalMap: texSet.normalMap ?? null,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: texSet.roughnessMap ?? null,
        roughness:
          body.kind === 'earth'
            ? 1.0 // Controlled via ocean/land roughnessMap
            : body.kind === 'jupiter' || body.kind === 'saturn'
            ? 0.72
            : 0.88,
        metalness: body.kind === 'earth' ? 0.12 : 0.04,
        envMapIntensity: 0.18,
      });

      if (texSet.nightMap) {
        applyNightLightsToMaterial(planetMat, texSet.nightMap);
      }

      bodyMesh = new THREE.Mesh(planetGeo, planetMat);
      bodyMesh.rotation.z = body.axialTilt ?? 0.15;
      group.add(bodyMesh);

      if (texSet.cloudMap) {
        const cloudGeo = new THREE.SphereGeometry(body.radius * 1.022, 48, 36);
        const cloudMat = new THREE.MeshStandardMaterial({
          map: texSet.cloudMap,
          transparent: true,
          opacity: 0.88,
          roughness: 0.92,
          envMapIntensity: 0.15,
          depthWrite: false,
        });
        cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
        cloudMesh.rotation.z = body.axialTilt ?? 0.15;
        group.add(cloudMesh);
      }

      if (body.hasAtmosphere) {
        atmosphereMat = createAtmosphereMaterial(body.atmosphereColor ?? body.color);
        const atmoGeo = new THREE.SphereGeometry(body.radius * 1.115, 36, 28);
        const atmoMesh = new THREE.Mesh(atmoGeo, atmosphereMat);
        group.add(atmoMesh);
      }

      if (body.hasRings && texSet.ringMap) {
        const innerR = body.radius * (body.kind === 'uranus' ? 1.48 : 1.32);
        const outerR = body.radius * (body.kind === 'uranus' ? 2.05 : 2.52);
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 112, 1);
        const posAttr = ringGeo.attributes.position;
        const uvAttr = ringGeo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const x = posAttr.getX(i);
          const y = posAttr.getY(i);
          const r = Math.sqrt(x * x + y * y);
          const u = (r - innerR) / (outerR - innerR);
          uvAttr.setXY(i, u, 0.5);
        }
        const ringMat = new THREE.MeshStandardMaterial({
          map: texSet.ringMap,
          transparent: true,
          opacity: body.kind === 'uranus' ? 0.65 : 0.94,
          roughness: 0.78,
          metalness: 0.04,
          envMapIntensity: 0.25,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI / 2 - (body.axialTilt ?? 0.45);
        ringMesh.rotation.y = 0.25;
        group.add(ringMesh);
      }
    }

    // Crisp Equatorial Selection Reticle Ring
    const selGeo = new THREE.RingGeometry(body.radius * 1.56, body.radius * 1.68, 56);
    selGeo.rotateX(-Math.PI / 2);
    const selMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const selectionRing = new THREE.Mesh(selGeo, selMat);
    selectionRing.visible = false;
    group.add(selectionRing);

    const hitGeo = new THREE.SphereGeometry(Math.max(body.radius * 1.85, 0.65), 12, 12);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitProxy = new THREE.Mesh(hitGeo, hitMat);
    hitProxy.userData.bodyId = body.id;
    group.add(hitProxy);

    this.scene.add(group);

    // Preallocated luminous fading orbital trail (+1 head slot for live interpolated position)
    const trailGeo = new THREE.BufferGeometry();
    const trailPositions = new Float32Array((MAX_TRAIL_POINTS + 1) * 3);
    const trailColors = new Float32Array((MAX_TRAIL_POINTS + 1) * 3);
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColors, 3));
    trailGeo.setDrawRange(0, 0);

    const trailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    trailLine.frustumCulled = false;
    this.scene.add(trailLine);

    const velArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(),
      1,
      0x22d3ee,
      0.35,
      0.18
    );
    const accArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(),
      1,
      0xf59e0b,
      0.35,
      0.18
    );
    velArrow.visible = false;
    accArrow.visible = false;
    this.scene.add(velArrow);
    this.scene.add(accArrow);

    return {
      group,
      bodyMesh,
      planetMat,
      cloudMesh,
      atmosphereMat,
      starMat,
      coronaMat,
      selectionRing,
      hitProxy,
      trailLine,
      trailGeo,
      velArrow,
      accArrow,
      baseColor,
    };
  }

  private disposeBodyNode(node: BodyVisualNode): void {
    node.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material.dispose();
      }
    });
    this.scene.remove(node.group);

    node.trailGeo.dispose();
    (node.trailLine.material as THREE.Material).dispose();
    this.scene.remove(node.trailLine);

    this.scene.remove(node.velArrow);
    this.scene.remove(node.accArrow);
  }

  public setVisuals(partial: Partial<VisualToggles>): void {
    this.visuals = { ...this.visuals, ...partial };
    this.controls.autoRotate =
      this.visuals.autoRotateCamera && this.cameraMode !== 'pov' && !this.isSoftwareGl;
    this.gravityWellMesh.visible = this.visuals.showGravityWell;
    this.keplerGroup.visible = this.visuals.showKeplerAreas;
    if (this.bloomPass) {
      this.bloomPass.enabled = this.visuals.showBloom;
    }
  }

  public flyToPose(pose: CameraPose, instant = false): void {
    this.followBodyId = pose.followBodyId ?? null;
    this.cameraMode = pose.mode ?? (this.followBodyId ? 'follow' : 'free');
    this.controls.autoRotate =
      this.visuals.autoRotateCamera && this.cameraMode !== 'pov' && !this.isSoftwareGl;

    const targetFov = pose.fov ?? 45;
    if (instant) {
      this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      this.controls.target.set(pose.target.x, pose.target.y, pose.target.z);
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.cameraTransition.active = false;
    } else {
      this.cameraTransition.position.set(pose.position.x, pose.position.y, pose.position.z);
      this.cameraTransition.target.set(pose.target.x, pose.target.y, pose.target.z);
      this.cameraTransition.fov = targetFov;
      this.cameraTransition.active = true;
    }
  }

  /**
   * Switches between Free Orbit, Follow Planet, and cinematic Planet POV.
   */
  public setCameraView(bodyId: string | null, mode: CameraViewMode): void {
    this.cameraMode = mode;
    if (mode === 'free' || !bodyId) {
      this.followBodyId = null;
      this.cameraMode = 'free';
      this.controls.autoRotate = this.visuals.autoRotateCamera && !this.isSoftwareGl;
      this.cameraTransition.fov = 45;
      return;
    }

    this.selectedBodyId = bodyId;
    this.followBodyId = bodyId;
    this.povDistanceScale = 1.0;
    this.controls.autoRotate = false;

    const body = this.engine.bodies.find((b) => b.id === bodyId);
    if (!body) return;

    const s = this.engine.params.worldScale;
    const rem = this.engine.getRemainderTime();
    const bx = (body.pos.x + body.vel.x * rem) * s;
    const by = (body.pos.y + body.vel.y * rem) * s;
    const bz = (body.pos.z + body.vel.z * rem) * s;

    if (mode === 'follow') {
      const dist = Math.max(body.radius * 6.5, 3.8);
      this.cameraTransition.position.set(bx + dist * 0.72, by + dist * 0.56, bz + dist * 0.88);
      this.cameraTransition.target.set(bx, by, bz);
      this.cameraTransition.fov = 45;
      this.cameraTransition.active = true;
    } else {
      // Planet POV: jump smoothly to orbital shoulder perspective
      const pose = this.computePovTargets(body, bx, by, bz);
      this.cameraTransition.position.copy(pose.camPos);
      this.cameraTransition.target.copy(pose.lookAt);
      this.cameraTransition.fov = 54;
      this.cameraTransition.active = true;
    }
  }

  public focusOnBody(bodyId: string | null): void {
    this.setCameraView(bodyId, bodyId ? 'follow' : 'free');
  }

  private computePovTargets(
    body: CelestialBody,
    wx: number,
    wy: number,
    wz: number
  ): { camPos: THREE.Vector3; lookAt: THREE.Vector3 } {
    const s = this.engine.params.worldScale;
    const primary =
      this.engine.bodies.find((b) => b.isStar && b.id !== body.id) ??
      this.engine.bodies.reduce((best, b) => (b.mass > best.mass ? b : best), this.engine.bodies[0]);

    _velDir.set(body.vel.x, body.vel.y, body.vel.z);
    if (_velDir.lengthSq() < 1e-6) _velDir.set(1, 0, 0);
    _velDir.normalize();

    if (primary && primary.id !== body.id) {
      _sunDir.set(primary.pos.x * s - wx, primary.pos.y * s - wy, primary.pos.z * s - wz);
      if (_sunDir.lengthSq() < 1e-6) _sunDir.set(0, 0, 1);
      _sunDir.normalize();
    } else {
      _sunDir.set(0, 0, 1);
    }

    // Place camera just above the planet's sunlit orbital shoulder so the planet's limb,
    // atmosphere, and rings anchor the foreground while looking forward along its trajectory
    const rVis = Math.max(body.radius, 0.35) * this.povDistanceScale;
    const camPos = _vec3C.set(wx, wy, wz)
      .addScaledVector(_velDir, -rVis * 2.9)
      .addScaledVector(_sunDir, -rVis * 1.45)
      .addScaledVector(_upVec, rVis * 1.18);

    const lookAt = _vec3D.set(wx, wy, wz)
      .addScaledVector(_velDir, rVis * 5.2)
      .addScaledVector(_sunDir, rVis * 2.2)
      .addScaledVector(_upVec, -rVis * 0.15);

    return { camPos, lookAt };
  }

  private updateKeplerVisuals(rem: number): void {
    while (this.keplerGroup.children.length > 0) {
      const child = this.keplerGroup.children[0];
      this.keplerGroup.remove(child);
      if ((child as THREE.Mesh).isMesh || (child as THREE.Line).isLine) {
        const obj = child as THREE.Mesh;
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    }

    if (!this.visuals.showKeplerAreas) return;

    const scale = this.engine.params.worldScale;
    const pairTarget = this.engine.bodies.find((b) => b.id === this.engine.keplerTargetId);

    for (let sIdx = 0; sIdx < this.engine.keplerSectors.length; sIdx++) {
      const sector = this.engine.keplerSectors[sIdx];
      if (sector.points.length < 2) continue;
      const sx = sector.starPos.x * scale;
      const sy = sector.starPos.y * scale;
      const sz = sector.starPos.z * scale;

      const isActive = sIdx === this.engine.keplerSectors.length - 1 && !sector.complete && pairTarget;
      const pts = sector.points;
      const extraHead = isActive
        ? {
            x: pairTarget.pos.x + pairTarget.vel.x * rem,
            y: pairTarget.pos.y + pairTarget.vel.y * rem,
            z: pairTarget.pos.z + pairTarget.vel.z * rem,
          }
        : null;

      const totalPts = extraHead ? pts.length + 1 : pts.length;
      const triCount = totalPts - 1;
      const vertices = new Float32Array(triCount * 9);

      for (let i = 0; i < triCount; i++) {
        const p1 = pts[i];
        const p2 = i === pts.length - 1 && extraHead ? extraHead : pts[i + 1];
        const base = i * 9;
        vertices[base] = sx;
        vertices[base + 1] = sy;
        vertices[base + 2] = sz;
        vertices[base + 3] = p1.x * scale;
        vertices[base + 4] = p1.y * scale;
        vertices[base + 5] = p1.z * scale;
        vertices[base + 6] = p2.x * scale;
        vertices[base + 7] = p2.y * scale;
        vertices[base + 8] = p2.z * scale;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
      const colorHex = sector.colorType === 'cyan' ? 0x38bdf8 : 0xf59e0b;
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: sector.complete ? 0.24 : 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.keplerGroup.add(new THREE.Mesh(geo, mat));

      const pStart = pts[0];
      const pEnd = extraHead ?? pts[pts.length - 1];
      const edgeVerts = new Float32Array([
        sx, sy, sz, pStart.x * scale, pStart.y * scale, pStart.z * scale,
        sx, sy, sz, pEnd.x * scale, pEnd.y * scale, pEnd.z * scale,
      ]);
      const edgeGeo = new THREE.BufferGeometry();
      edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgeVerts, 3));
      const edgeMat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      this.keplerGroup.add(new THREE.LineSegments(edgeGeo, edgeMat));
    }
  }

  private getInterpolatedWorldPos(b: CelestialBody, rem: number, scale: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      (b.pos.x + b.vel.x * rem) * scale,
      (b.pos.y + b.vel.y * rem) * scale,
      (b.pos.z + b.vel.z * rem) * scale
    );
  }

  private updateSceneFromPhysics(delta: number): void {
    const scale = this.engine.params.worldScale;
    const rem = this.engine.getRemainderTime();
    const bodies = this.engine.bodies;

    const primaryStar =
      bodies.find((b) => b.isStar) ??
      bodies.reduce((best, b) => (b.mass > best.mass ? b : best), bodies[0]);
    if (primaryStar) {
      this.getInterpolatedWorldPos(primaryStar, rem, scale, this.starLight.position);
    }

    // Update Spacetime Curvature Gravity Well shader uniforms
    const wellUniformBodies = this.gravityWellMat.uniforms.uBodies.value as THREE.Vector4[];
    const wellCount = Math.min(bodies.length, MAX_WELL_BODIES);
    for (let i = 0; i < wellCount; i++) {
      const b = bodies[i];
      this.getInterpolatedWorldPos(b, rem, scale, _vec3A);
      const effectiveMass = b.isStar
        ? Math.pow(b.mass, 0.55) * 1.35
        : Math.max(0.06, Math.pow(b.mass * 2500, 0.36) * 0.42);
      wellUniformBodies[i].set(_vec3A.x, _vec3A.y, _vec3A.z, effectiveMass);
    }
    this.gravityWellMat.uniforms.uBodyCount.value = wellCount;
    this.gravityWellMat.uniforms.uDepthScale.value = this.engine.params.wellDepth;
    this.gravityWellMat.uniforms.uTime.value = this.elapsedTime;
    this.gravityWellMesh.visible = this.visuals.showGravityWell;

    // Update each body's interpolated transform, shaders, smooth trail, and force vectors
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const node = this.bodyNodes.get(b.id);
      if (!node) continue;

      this.getInterpolatedWorldPos(b, rem, scale, _vec3A);
      const wx = _vec3A.x;
      const wy = _vec3A.y;
      const wz = _vec3A.z;
      node.group.position.set(wx, wy, wz);

      node.bodyMesh.rotation.y += (b.rotationSpeed ?? 0.5) * delta * 0.65;
      if (node.cloudMesh) {
        node.cloudMesh.rotation.y += (b.rotationSpeed ?? 0.5) * delta * 0.88;
      }
      if (node.starMat) {
        node.starMat.uniforms.uTime.value = this.elapsedTime;
      }
      if (node.coronaMat) {
        node.coronaMat.uniforms.uTime.value = this.elapsedTime;
      }
      if (node.atmosphereMat && primaryStar) {
        node.atmosphereMat.uniforms.uLightPos.value.copy(this.starLight.position);
      }
      if (node.planetMat?.userData.shader && primaryStar) {
        node.planetMat.userData.shader.uniforms.uLightPos.value.copy(this.starLight.position);
      }

      node.selectionRing.visible = this.selectedBodyId === b.id && this.cameraMode !== 'pov';
      if (node.selectionRing.visible) {
        node.selectionRing.rotation.z += delta * 0.5;
      }

      // Luminous orbital trail with interpolated live head vertex so ribbon never lags behind planet
      node.trailLine.visible = this.visuals.showTrails;
      if (this.visuals.showTrails && b.trail.length >= 2) {
        const count = Math.min(b.trail.length, MAX_TRAIL_POINTS);
        const startIdx = b.trail.length - count;
        const posAttr = node.trailGeo.attributes.position as THREE.BufferAttribute;
        const colAttr = node.trailGeo.attributes.color as THREE.BufferAttribute;
        const posArr = posAttr.array as Float32Array;
        const colArr = colAttr.array as Float32Array;

        const cr = node.baseColor.r;
        const cg = node.baseColor.g;
        const cb = node.baseColor.b;

        for (let k = 0; k < count; k++) {
          const pt = b.trail[startIdx + k];
          const p3 = k * 3;
          posArr[p3] = pt.x * scale;
          posArr[p3 + 1] = pt.y * scale;
          posArr[p3 + 2] = pt.z * scale;

          const t = k / count;
          const fade = t * t;
          colArr[p3] = cr * fade;
          colArr[p3 + 1] = cg * fade;
          colArr[p3 + 2] = cb * fade;
        }
        // Attach final vertex directly to live interpolated planet center
        const head3 = count * 3;
        posArr[head3] = wx;
        posArr[head3 + 1] = wy;
        posArr[head3 + 2] = wz;
        colArr[head3] = cr;
        colArr[head3 + 1] = cg;
        colArr[head3 + 2] = cb;

        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        node.trailGeo.setDrawRange(0, count + 1);
      } else {
        node.trailGeo.setDrawRange(0, 0);
      }

      const showVec = this.visuals.showVectors && (!b.isStar || bodies.length <= 4);
      node.velArrow.visible = showVec;
      node.accArrow.visible = showVec;
      if (showVec) {
        _vec3A.set(b.vel.x, b.vel.y, b.vel.z);
        const vMag = _vec3A.length();
        if (vMag > 1e-4) {
          _vec3A.divideScalar(vMag);
          const vLen = Math.min(5.2, Math.max(0.9, Math.log1p(vMag) * 1.45));
          node.velArrow.position.set(wx, wy, wz);
          node.velArrow.setDirection(_vec3A);
          node.velArrow.setLength(vLen, Math.min(0.45, vLen * 0.25), 0.16);
        } else {
          node.velArrow.visible = false;
        }

        _vec3B.set(b.acc.x, b.acc.y, b.acc.z);
        const aMag = _vec3B.length();
        if (aMag > 1e-4) {
          _vec3B.divideScalar(aMag);
          const aLen = Math.min(4.8, Math.max(0.85, Math.log1p(aMag) * 0.85));
          node.accArrow.position.set(wx, wy, wz);
          node.accArrow.setDirection(_vec3B);
          node.accArrow.setLength(aLen, Math.min(0.45, aLen * 0.25), 0.16);
        } else {
          node.accArrow.visible = false;
        }
      }
    }

    this.updateAsteroidBelt(delta);
    this.updateKeplerVisuals(rem);
  }

  private updateCamera(delta: number): void {
    const rem = this.engine.getRemainderTime();
    const scale = this.engine.params.worldScale;

    if (this.cameraMode === 'pov' && this.followBodyId && !this.cameraTransition.active) {
      const body = this.engine.bodies.find((b) => b.id === this.followBodyId);
      if (body) {
        this.getInterpolatedWorldPos(body, rem, scale, _vec3A);
        const { camPos, lookAt } = this.computePovTargets(body, _vec3A.x, _vec3A.y, _vec3A.z);
        const camLambda = 6.5;
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, camPos.x, camLambda, delta);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, camPos.y, camLambda, delta);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, camPos.z, camLambda, delta);

        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, lookAt.x, camLambda, delta);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, lookAt.y, camLambda, delta);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, lookAt.z, camLambda, delta);

        if (Math.abs(this.camera.fov - 54) > 0.05) {
          this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4.0, delta);
          this.camera.updateProjectionMatrix();
        }
      }
    } else if (this.cameraMode === 'follow' && this.followBodyId && !this.cameraTransition.active) {
      const body = this.engine.bodies.find((b) => b.id === this.followBodyId);
      if (body) {
        this.getInterpolatedWorldPos(body, rem, scale, _vec3A);
        const prevTarget = _vec3B.copy(this.controls.target);
        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _vec3A.x, 7.5, delta);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _vec3A.y, 7.5, delta);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _vec3A.z, 7.5, delta);
        this.camera.position.x += this.controls.target.x - prevTarget.x;
        this.camera.position.y += this.controls.target.y - prevTarget.y;
        this.camera.position.z += this.controls.target.z - prevTarget.z;
      }
    }

    if (this.cameraTransition.active) {
      const lambda = 4.2;
      this.camera.position.x = THREE.MathUtils.damp(
        this.camera.position.x,
        this.cameraTransition.position.x,
        lambda,
        delta
      );
      this.camera.position.y = THREE.MathUtils.damp(
        this.camera.position.y,
        this.cameraTransition.position.y,
        lambda,
        delta
      );
      this.camera.position.z = THREE.MathUtils.damp(
        this.camera.position.z,
        this.cameraTransition.position.z,
        lambda,
        delta
      );

      this.controls.target.x = THREE.MathUtils.damp(
        this.controls.target.x,
        this.cameraTransition.target.x,
        lambda,
        delta
      );
      this.controls.target.y = THREE.MathUtils.damp(
        this.controls.target.y,
        this.cameraTransition.target.y,
        lambda,
        delta
      );
      this.controls.target.z = THREE.MathUtils.damp(
        this.controls.target.z,
        this.cameraTransition.target.z,
        lambda,
        delta
      );

      if (Math.abs(this.camera.fov - this.cameraTransition.fov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.cameraTransition.fov, lambda, delta);
        this.camera.updateProjectionMatrix();
      }

      if (
        this.camera.position.distanceTo(this.cameraTransition.position) < 0.08 &&
        this.controls.target.distanceTo(this.cameraTransition.target) < 0.08
      ) {
        this.cameraTransition.active = false;
      }
    } else if (this.cameraMode !== 'pov' && Math.abs(this.camera.fov - 45) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 45, 4.0, delta);
      this.camera.updateProjectionMatrix();
    }

    this.controls.update();
  }

  private emitProjectedLabels(): void {
    if (!this.onLabelsFrame) return;
    if (!this.visuals.showLabels) {
      this.onLabelsFrame([]);
      return;
    }

    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const scale = this.engine.params.worldScale;
    const rem = this.engine.getRemainderTime();
    const labels: ProjectedLabel[] = [];

    for (const b of this.engine.bodies) {
      _projVec.set(
        (b.pos.x + b.vel.x * rem) * scale,
        (b.pos.y + b.vel.y * rem) * scale + b.radius * 1.48,
        (b.pos.z + b.vel.z * rem) * scale
      );
      _projVec.project(this.camera);

      const inFront = _projVec.z < 1 && _projVec.z > -1;
      const sx = (_projVec.x * 0.5 + 0.5) * width;
      const sy = (-_projVec.y * 0.5 + 0.5) * height;
      const inBounds = sx > 24 && sx < width - 24 && sy > 52 && sy < height - 40;
      const hideCurrentPovLabel = this.cameraMode === 'pov' && b.id === this.followBodyId;
      const speed = Math.sqrt(b.vel.x * b.vel.x + b.vel.y * b.vel.y + b.vel.z * b.vel.z) * 4.74047;

      labels.push({
        id: b.id,
        name: b.name,
        color: b.color,
        x: sx,
        y: sy,
        visible: inFront && inBounds && !hideCurrentPovLabel,
        selected: this.selectedBodyId === b.id,
        speedKmS: speed,
      });
    }

    this.onLabelsFrame(labels);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.destroyed) return;

    const delta = Math.min(this.clock.getDelta(), 0.05);
    this.elapsedTime += delta;

    // 1. Advance N-body physics engine
    this.engine.advanceFrame(delta);

    // 2. Sync 3D visuals with interpolated sub-frame physics state
    this.updateSceneFromPhysics(delta);

    // 3. Smooth camera damping / Planet POV / choreography
    this.updateCamera(delta);

    // 4. Render frame
    if (this.composer && this.visuals.showBloom && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // 5. Update 60fps DOM label transforms directly without React re-renders
    this.emitProjectedLabels();

    // 6. Throttled React UI telemetry sync (~15Hz)
    const now = performance.now();
    if (now - this.lastUiSync > 66) {
      this.lastUiSync = now;
      this.onTickTelemetry?.();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.cameraMode === 'pov') {
      this.povDistanceScale = THREE.MathUtils.clamp(
        this.povDistanceScale + e.deltaY * 0.0012,
        0.55,
        3.2
      );
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 25) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitProxies, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData.bodyId as string;
      this.selectedBodyId = id;
      this.onSelectBody?.(id);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: true });
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    for (const node of this.bodyNodes.values()) {
      this.disposeBodyNode(node);
    }
    this.bodyNodes.clear();

    if (this.asteroidBeltMesh) {
      this.asteroidBeltMesh.geometry.dispose();
      (this.asteroidBeltMesh.material as THREE.Material).dispose();
    }
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
    this.gravityWellMesh.geometry.dispose();
    this.gravityWellMat.dispose();
    this.textures.dispose();
    this.envRT?.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
