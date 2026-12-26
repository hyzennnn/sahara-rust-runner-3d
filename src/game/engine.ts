import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { DesertAudioEngine } from './audio';
import {
  applyPaintToRig,
  applySandFresnelSSS,
  buildCanyonDividerMesh,
  buildContinuousTunnel,
  buildForkSignMesh,
  buildGarageStage,
  buildObstacleMesh,
  buildRoadsideInstancedProps,
  buildSceneryMesh,
  buildTunnelMountain,
  buildVehicleRig,
  type GarageStage,
  type InstancedPropSystem,
  type PlayerCarRig,
  type SceneryKind,
} from './models';
import {
  ROAD_CURVE,
  SIM,
  computeDifficulty,
  createInitialCarState,
  createInitialEnvironment,
  createInitialStats,
  damp,
  getRoadCenterX,
  getSpawnIntervalMeters,
  getVehicleSpec,
  sampleRoadLayout,
  sampleRoadSurfaceAt,
  stepCarSimulation,
  stepEnvironment,
  type CameraMode,
  type CarState,
  type EnvironmentState,
  type GamePhase,
  type GraphicsQuality,
  type InputState,
  type ObstacleData,
  type ObstacleKind,
  type PaintId,
  type RunStats,
  type VehicleId,
  type WeatherMode,
} from './rules';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';

export interface HudLiveRefs {
  speedEl: HTMLElement | null;
  gearEl: HTMLElement | null;
  nitroBarEl: HTMLElement | null;
  nitroGhostEl: HTMLElement | null;
  nitroPctEl: HTMLElement | null;
  scoreEl: HTMLElement | null;
  distEl: HTMLElement | null;
  fpsEl: HTMLElement | null;
  speedArcEl: SVGCircleElement | null;
}

export interface EngineCallbacks {
  onPhaseChange: (phase: GamePhase, stats: RunStats) => void;
  onStatsTick: (stats: RunStats) => void;
  onEventBanner: (text: string, accent: 'amber' | 'cyan' | 'red') => void;
  onMusicChange: (enabled: boolean) => void;
  onSfxChange: (enabled: boolean) => void;
  onWeatherChange: (mode: WeatherMode, label: string, sandstormWarning: boolean, stormActive: boolean) => void;
  onSelectionChange?: (vehicleId: VehicleId, paintId: PaintId) => void;
  onCameraModeChange?: (mode: CameraMode) => void;
  onGraphicsQualityChange?: (quality: GraphicsQuality) => void;
}

interface ObstacleEntry {
  data: ObstacleData;
  mesh: THREE.Group;
  scatterVel: THREE.Vector3;
  scatterRot: THREE.Vector3;
  scattered: boolean;
}

interface SceneryEntry {
  kind: SceneryKind;
  side: number;
  mesh: THREE.Group;
}

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  grow: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
}

const BEST_SCORE_KEY = 'rust_runner_best_score_v1';
const ROAD_LEN = 340;
const SCENERY_Z_SPAN = 420;
const PARTICLE_CAP = 260;

// Reusable scratch objects (zero GC in render loop!)
const _tmpVec = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpCamGoal = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _tmpMat4 = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3(1, 1, 1);
const _skyTopCol = new THREE.Color();
const _skyMidCol = new THREE.Color();
const _skyHorCol = new THREE.Color();
const _fogCol = new THREE.Color();
const _hemiSkyCol = new THREE.Color();
const _hemiGndCol = new THREE.Color();
const _sunLightCol = new THREE.Color();

// Palette anchors for Golden Sunset, Starry Night, Bright Sahara Noon & Sandstorm
const COL_SUNSET_TOP = new THREE.Color(0x3a4966);
const COL_SUNSET_MID = new THREE.Color(0xcc6f36);
const COL_SUNSET_HOR = new THREE.Color(0xea9e56);
const COL_SUNSET_FOG = new THREE.Color(0xd98744);
const COL_NIGHT_TOP = new THREE.Color(0x050814);
const COL_NIGHT_MID = new THREE.Color(0x0e162e);
const COL_NIGHT_HOR = new THREE.Color(0x1f2844);
const COL_NIGHT_FOG = new THREE.Color(0x141b2e);
const COL_NOON_TOP = new THREE.Color(0x2867a8);
const COL_NOON_MID = new THREE.Color(0x69a4d6);
const COL_NOON_HOR = new THREE.Color(0xedd09c);
const COL_NOON_FOG = new THREE.Color(0xdcb882);
const COL_STORM_TOP = new THREE.Color(0x7c4321);
const COL_STORM_MID = new THREE.Color(0xb8662c);
const COL_STORM_HOR = new THREE.Color(0xd98f4a);
const COL_STORM_FOG = new THREE.Color(0xc97b38);

const SKID_CAP = 180;
const STORM_PARTICLE_CAP = 280;

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class DesertRaceEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private hudRefs: HudLiveRefs = {
    speedEl: null,
    gearEl: null,
    nitroBarEl: null,
    nitroGhostEl: null,
    nitroPctEl: null,
    scoreEl: null,
    distEl: null,
    fpsEl: null,
    speedArcEl: null,
  };

  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTextureSet;
  private audio = new DesertAudioEngine();
  private carRig!: PlayerCarRig;
  private garageStage!: GarageStage;
  private selectedVehicle: VehicleId = 'interceptor';
  private selectedPaint: PaintId = 'rusted_orange';
  private garagePopTimer = 0;
  private garageActive = false;
  private graphicsQuality: GraphicsQuality = 'high';
  private cameraMode: CameraMode = 'chase';

  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private sunDisc!: THREE.Mesh;
  private moonDisc!: THREE.Mesh;
  private starField!: THREE.Points;
  private skyDome!: THREE.Mesh;
  private skyUniforms!: {
    topColor: { value: THREE.Color };
    midColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
  };

  // Dynamic winding ribbon highway + split fork branches + terrain
  private roadStripLeft!: THREE.Mesh;
  private roadStripRight!: THREE.Mesh;
  private sandMesh!: THREE.Mesh;
  private lastRibbonUpdateZ = 99999;
  private lastShadowSnapZ = 99999;
  private forkGroups = new Map<number, THREE.Group>();
  private instancedProps!: InstancedPropSystem;

  private ambientDust!: THREE.Points;
  private stormParticles!: THREE.Points;

  // Tire skid mark instanced ring buffer
  private skidMesh!: THREE.InstancedMesh;
  private skidCursor = 0;
  private skidTimer = 0;

  private obstacles: ObstacleEntry[] = [];
  private obstaclePool: Record<ObstacleKind, THREE.Group[]> = {
    ramp: [],
    barrel: [],
    barricade: [],
  };
  private scenery: SceneryEntry[] = [];
  private nextObstacleId = 1;
  private lastSpawnZ = -SIM.OPENING_SAFE_DISTANCE_M;

  // Pooled particles rendered with THREE.Points
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private pPositions!: Float32Array;
  private pColors!: Float32Array;
  private pGeo!: THREE.BufferGeometry;
  private pPoints!: THREE.Points;
  private sparkPositions!: Float32Array;
  private sparkGeo!: THREE.BufferGeometry;
  private sparkPoints!: THREE.Points;
  private sparks: ParticleSlot[] = [];
  private sparkCursor = 0;

  // State machine, weather & physics
  private phase: GamePhase = 'title';
  private weatherMode: WeatherMode = 'auto';
  private env: EnvironmentState = createInitialEnvironment();
  private weatherSyncTimer = 0;
  private lastWeatherLabel = '';
  private lastStormWarn = false;

  private car: CarState = createInitialCarState('interceptor');
  private stats: RunStats = createInitialStats(0, 'interceptor');
  private input: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
  };
  private touchInput: Partial<InputState> = {};

  private camPos = new THREE.Vector3(6.9, 2.25, -4.9);
  private camLook = new THREE.Vector3(0, 1.05, 0);
  private titleOrbitAngle = 0.62;
  private elapsedTime = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private defeatDelayTimer = 0;
  private nitroGhost = 100;
  private hudSyncTimer = 0;

  private frameId = 0;
  private lastFrameMs = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private reducedMotion = false;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    try {
      const saved = Number(localStorage.getItem(BEST_SCORE_KEY) ?? '0');
      if (Number.isFinite(saved) && saved > 0) {
        this.stats.bestScore = Math.round(saved);
      }
    } catch {
      // ignore storage errors
    }

    this.initScene();
    this.bindEvents();
    this.syncBodyState();

    // Support ?autostart=1 for automated test journeys
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.startRace();
    } else {
      this.callbacks.onPhaseChange('title', { ...this.stats });
    }

    this.lastFrameMs = performance.now();
    this.scheduleNextFrame();
  }

  public setHudRefs(refs: HudLiveRefs): void {
    this.hudRefs = refs;
  }

  public setTouchControl(key: keyof InputState, pressed: boolean): void {
    this.touchInput[key] = pressed;
    if (pressed) this.audio.unlock();
  }

  private getEffectiveInput(): InputState {
    return {
      throttle: this.input.throttle || Boolean(this.touchInput.throttle),
      brake: this.input.brake || Boolean(this.touchInput.brake),
      left: this.input.left || Boolean(this.touchInput.left),
      right: this.input.right || Boolean(this.touchInput.right),
      handbrake: this.input.handbrake || Boolean(this.touchInput.handbrake),
      nitro: this.input.nitro || Boolean(this.touchInput.nitro),
    };
  }

  private initScene(): void {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.graphicsQuality = this.isSoftwareGl ? 'medium' : 'high';
    this.renderer.setPixelRatio(
      this.graphicsQuality === 'medium'
        ? Math.min(window.devicePixelRatio, 1.5)
        : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type =
      this.graphicsQuality === 'medium' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'race-canvas');
    canvas.tabIndex = 0;
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdc8844);
    this.scene.fog = new THREE.FogExp2(0xd98744, 0.0048);

    // Studio environment map for crisp metallic highlights on bumper, supercharger & roll cage
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.2, 620);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // Sunset/Night/Noon dynamic sky dome shader
    this.skyUniforms = {
      topColor: { value: COL_SUNSET_TOP.clone() },
      midColor: { value: COL_SUNSET_MID.clone() },
      horizonColor: { value: COL_SUNSET_HOR.clone() },
    };
    const skyGeo = new THREE.SphereGeometry(520, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.02, 0.42, h));
          col = mix(col, topColor, smoothstep(0.36, 0.92, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    // Night starfield fading in smoothly during dark Sahara night
    const starCount = 480;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42; // Upper sky dome
      const r = 460;
      starPos[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xeaf2ff,
      size: 2.1,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    this.starField = new THREE.Points(starGeo, starMat);
    this.scene.add(this.starField);

    // Soft atmospheric Sahara sunset glow disc hovering over the highway horizon (HDR bright for subtle bloom)
    const sunGeo = new THREE.PlaneGeometry(165, 165);
    const sunMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.0, 0.92, 0.78).multiplyScalar(1.38),
      map: this.textures.sunGlow,
      fog: false,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sunDisc = new THREE.Mesh(sunGeo, sunMat);
    this.sunDisc.position.set(16, 42, -420);
    this.scene.add(this.sunDisc);

    // Crisp silver Sahara night moon rising opposite the sun
    const moonGeo = new THREE.CircleGeometry(22, 24);
    const moonMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.9, 0.94, 1.0).multiplyScalar(1.35),
      fog: false,
      transparent: true,
      opacity: 0,
    });
    this.moonDisc = new THREE.Mesh(moonGeo, moonMat);
    this.moonDisc.position.set(-48, 86, -420);
    this.scene.add(this.moonDisc);

    // Balanced warm/cool sunset lighting rig (dynamically animated for Day/Night/Storm!)
    this.hemiLight = new THREE.HemisphereLight(0x8fa8c8, 0x7c441e, 0.62);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb86c, 1.78);
    this.sunLight.position.set(28, 30, -46);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const initShadowRes = this.graphicsQuality === 'high' ? 2048 : 1024;
    this.sunLight.shadow.mapSize.set(initShadowRes, initShadowRes);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 120;
    this.sunLight.shadow.camera.left = -28;
    this.sunLight.shadow.camera.right = 28;
    this.sunLight.shadow.camera.top = 28;
    this.sunLight.shadow.camera.bottom = -28;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle cool rim backlight separating the armored car silhouette
    this.rimLight = new THREE.DirectionalLight(0x7ca2c9, 0.65);
    this.rimLight.position.set(-22, 16, 36);
    this.scene.add(this.rimLight);

    // Dynamic winding highway ribbons (roadStripLeft serves main road when un-forked; both split smoothly at forks!)
    const RIBBON_SEGS = 82;
    const makeRibbonGeo = () => {
      const vertCount = (RIBBON_SEGS + 1) * 2;
      const positions = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const indices: number[] = [];
      for (let i = 0; i < RIBBON_SEGS; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
      const geo = new THREE.BufferGeometry();
      const uvAttr = new THREE.BufferAttribute(uvs, 2);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', uvAttr);
      geo.setAttribute('uv1', uvAttr);
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.roadColor,
      bumpMap: this.textures.roadBump,
      bumpScale: 0.08,
      roughnessMap: this.textures.roadRoughness,
      roughness: 0.9,
      metalness: 0.04,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.roadStripLeft = new THREE.Mesh(makeRibbonGeo(), roadMat);
    this.roadStripLeft.frustumCulled = false;
    this.roadStripLeft.receiveShadow = true;
    this.scene.add(this.roadStripLeft);

    this.roadStripRight = new THREE.Mesh(makeRibbonGeo(), roadMat);
    this.roadStripRight.frustumCulled = false;
    this.roadStripRight.receiveShadow = true;
    this.scene.add(this.roadStripRight);

    // Dynamic winding Sahara golden sand dunes with PBR ripple normal/roughness/AO & Fresnel SSS rim shader
    const sandGeo = new THREE.PlaneGeometry(360, ROAD_LEN + 60, 40, 56);
    sandGeo.rotateX(-Math.PI / 2);
    sandGeo.setAttribute('uv1', sandGeo.attributes.uv);
    const sandMat = new THREE.MeshStandardMaterial({
      color: 0xffdea8,
      map: this.textures.sandColor,
      normalMap: this.textures.sandNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: this.textures.sandRoughness,
      aoMap: this.textures.sandAo,
      aoMapIntensity: 0.68,
      roughness: 1.0,
      metalness: 0.02,
    });
    applySandFresnelSSS(sandMat);
    this.sandMesh = new THREE.Mesh(sandGeo, sandMat);
    this.sandMesh.frustumCulled = false;
    this.sandMesh.receiveShadow = true;
    this.scene.add(this.sandMesh);

    this.updateRoadRibbons(0, true);

    // Desert scrapyard garage showcase stage (visible on Title/Garage screen)
    this.garageStage = buildGarageStage(this.textures);
    this.garageStage.root.position.set(0, 0, 0);
    this.scene.add(this.garageStage.root);

    // Build initial selected vehicle rig & apply initial paint swatch
    this.carRig = buildVehicleRig(this.selectedVehicle, this.textures);
    applyPaintToRig(this.carRig, this.selectedPaint);
    this.scene.add(this.carRig.root);

    // Populate floating ambient desert dust particles
    const dustCount = 340;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 90;
      dustPos[i * 3 + 1] = 0.6 + Math.random() * 14;
      dustPos[i * 3 + 2] = -Math.random() * 190 + 30;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xf4cf94,
      map: this.textures.dustSprite,
      size: 1.15,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.ambientDust = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.ambientDust);

    // Initialize zero-GC pooled dust/exhaust/smoke particles
    this.pPositions = new Float32Array(PARTICLE_CAP * 3);
    this.pColors = new Float32Array(PARTICLE_CAP * 3);
    for (let i = 0; i < PARTICLE_CAP; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 1,
        grow: 1,
        gravity: 0,
        r: 1,
        g: 0.85,
        b: 0.6,
      });
      this.pPositions[i * 3 + 1] = -50;
    }
    this.pGeo = new THREE.BufferGeometry();
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPositions, 3));
    this.pGeo.setAttribute('color', new THREE.BufferAttribute(this.pColors, 3));
    const pMat = new THREE.PointsMaterial({
      map: this.textures.dustSprite,
      size: 2.2,
      transparent: true,
      opacity: 0.62,
      vertexColors: true,
      depthWrite: false,
    });
    this.pPoints = new THREE.Points(this.pGeo, pMat);
    this.pPoints.frustumCulled = false;
    this.scene.add(this.pPoints);

    // Initialize zero-GC pooled sparks/flame embers
    const sparkCap = 120;
    this.sparkPositions = new Float32Array(sparkCap * 3);
    for (let i = 0; i < sparkCap; i++) {
      this.sparks.push({
        active: false,
        life: 0,
        maxLife: 0.5,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 1,
        grow: 0,
        gravity: 16,
        r: 1,
        g: 0.6,
        b: 0.1,
      });
      this.sparkPositions[i * 3 + 1] = -50;
    }
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: 0xffc86b,
      map: this.textures.flameSprite,
      size: 0.42,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);

    // Fast horizontal wind-swept sandstorm particles streaking across camera
    const stormPos = new Float32Array(STORM_PARTICLE_CAP * 3);
    for (let i = 0; i < STORM_PARTICLE_CAP; i++) {
      stormPos[i * 3] = (Math.random() - 0.5) * 44;
      stormPos[i * 3 + 1] = Math.random() * 11;
      stormPos[i * 3 + 2] = -Math.random() * 52 + 12;
    }
    const stormGeo = new THREE.BufferGeometry();
    stormGeo.setAttribute('position', new THREE.BufferAttribute(stormPos, 3));
    const stormMat = new THREE.PointsMaterial({
      color: 0xe6a65d,
      map: this.textures.dustSprite,
      size: 2.8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.stormParticles = new THREE.Points(stormGeo, stormMat);
    this.stormParticles.frustumCulled = false;
    this.scene.add(this.stormParticles);

    // Instanced tire skid mark ring buffer on the highway surface
    const skidGeo = new THREE.PlaneGeometry(0.46, 1.4);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x16100b,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, SKID_CAP);
    this.skidMesh.frustumCulled = false;
    _tmpMat4.makeTranslation(0, -10, 0);
    for (let i = 0; i < SKID_CAP; i++) {
      this.skidMesh.setMatrixAt(i, _tmpMat4);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);

    // High-efficiency InstancedMesh scatter system (280+ boulders, scrap plates & tires in 3 draw calls!)
    this.instancedProps = buildRoadsideInstancedProps(this.textures);
    this.scene.add(this.instancedProps.root);

    // Pre-warm zero-GC object pools for obstacles (ramps, oil barrels, barricades)
    this.prewarmObstaclePools();

    // Seed initial scrapyard buildings, containers, ruins, tire piles, wrecks, arches & mesas
    this.populateInitialScenery();
    this.seedInitialObstacles();

    // Post-processing EffectComposer with half-resolution UnrealBloomPass (active on Medium/High)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
      this.graphicsQuality === 'high' ? 0.4 : 0.3,
      0.42,
      0.94,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private prewarmObstaclePools(): void {
    const counts: Record<ObstacleKind, number> = {
      ramp: 6,
      barrel: 14,
      barricade: 10,
    };
    (['ramp', 'barrel', 'barricade'] as ObstacleKind[]).forEach((kind) => {
      for (let i = 0; i < counts[kind]; i++) {
        const mesh = buildObstacleMesh(kind, this.textures);
        mesh.visible = false;
        this.scene.add(mesh);
        this.obstaclePool[kind].push(mesh);
      }
    });
  }

  private acquireObstacleMesh(kind: ObstacleKind): THREE.Group {
    const pool = this.obstaclePool[kind];
    if (pool.length > 0) {
      const reused = pool.pop()!;
      reused.visible = true;
      reused.rotation.set(0, 0, 0);
      return reused;
    }
    const created = buildObstacleMesh(kind, this.textures);
    this.scene.add(created);
    return created;
  }

  private releaseObstacleMesh(kind: ObstacleKind, mesh: THREE.Group): void {
    mesh.visible = false;
    mesh.position.set(0, -100, 0);
    this.obstaclePool[kind].push(mesh);
  }


  private populateInitialScenery(): void {
    const roadsidePool: SceneryKind[] = ['shack', 'containers', 'ruins', 'tires', 'wreck'];

    // Iconic tall highway gantry arch framing the spawn sunset vista!
    const heroArch = buildSceneryMesh('arch', this.textures, 0);
    heroArch.position.set(0, 0, -48);
    this.scene.add(heroArch);
    this.scenery.push({ kind: 'arch', side: 0, mesh: heroArch });

    const farArch = buildSceneryMesh('arch', this.textures, 1);
    farArch.position.set(0, 0, -240);
    this.scene.add(farArch);
    this.scenery.push({ kind: 'arch', side: 0, mesh: farArch });

    // Dense alternating scrapyard buildings along both sides of the highway
    for (let z = 30; z > -SCENERY_Z_SPAN + 30; z -= 26) {
      for (const side of [-1, 1]) {
        const idx = Math.floor(Math.random() * roadsidePool.length);
        const kind = roadsidePool[idx];
        const mesh = buildSceneryMesh(kind, this.textures, Math.floor(Math.random() * 4));
        const distFromCenter = 15 + Math.random() * 14 + (kind === 'containers' ? 2.5 : 0);
        mesh.position.set(side * distFromCenter, -0.05, z + (Math.random() - 0.5) * 10);
        mesh.rotation.y = side < 0 ? Math.PI * 0.42 + (Math.random() - 0.5) * 0.4 : -Math.PI * 0.42 + (Math.random() - 0.5) * 0.4;
        const scale = 0.88 + Math.random() * 0.28;
        mesh.scale.setScalar(scale);
        this.scene.add(mesh);
        this.scenery.push({ kind, side, mesh });
      }
    }

    // Distant towering Sahara sandstone mesas framing outer desert dunes
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const mesh = buildSceneryMesh('mesa', this.textures, i);
      mesh.position.set(
        side * (62 + Math.random() * 68),
        -2,
        -i * 34 + 20,
      );
      mesh.scale.set(0.9 + Math.random() * 0.7, 0.8 + Math.random() * 0.9, 0.9 + Math.random() * 0.7);
      this.scene.add(mesh);
      this.scenery.push({ kind: 'mesa', side, mesh });
    }
  }

  private clearObstacles(): void {
    for (const o of this.obstacles) {
      this.releaseObstacleMesh(o.data.kind, o.mesh);
    }
    this.obstacles = [];
    this.lastSpawnZ = -SIM.OPENING_SAFE_DISTANCE_M;
  }

  private spawnObstacleAt(z: number, forcedKind?: ObstacleKind): void {
    const d = computeDifficulty(this.stats.distanceMeters);
    let kind: ObstacleKind = forcedKind ?? 'barrel';
    if (!forcedKind) {
      const r = Math.random();
      if (r < 0.28) kind = 'ramp';
      else if (r < 0.64) kind = 'barrel';
      else kind = 'barricade';
    }

    // Lane selection aligned directly to winding road center or split fork branches!
    const layout = sampleRoadLayout(z);
    let laneCenter = layout.centerX;
    let laneSpread = 4.6;
    let baseY = 0;
    if (layout.forkActive) {
      const pickLeft = Math.random() < 0.5;
      laneCenter = pickLeft ? layout.leftCenterX : layout.rightCenterX;
      laneSpread = 2.6;
      baseY = pickLeft ? layout.leftY : layout.rightY;
      // Avoid placing jump ramps right inside the low-clearance tunnel roof
      if (kind === 'ramp' && ((pickLeft && layout.leftInTunnel) || (!pickLeft && layout.rightInTunnel))) {
        kind = 'barrel';
      }
    }

    const x = laneCenter + (Math.random() * 2 - 1) * laneSpread;

    const specs =
      kind === 'ramp'
        ? { width: 4.4, length: 8.5, height: 2.35 }
        : kind === 'barrel'
          ? { width: 2.3, length: 1.5, height: 1.7 }
          : { width: 3.9, length: 1.25, height: 1.35 };

    const data: ObstacleData = {
      id: this.nextObstacleId++,
      kind,
      x,
      z,
      width: specs.width,
      length: specs.length,
      height: specs.height,
      hit: false,
      nearMissed: false,
    };

    const mesh = this.acquireObstacleMesh(kind);
    mesh.position.set(x, baseY, z);
    mesh.rotation.y = Math.atan(-layout.slopeX);

    this.obstacles.push({
      data,
      mesh,
      scatterVel: new THREE.Vector3(),
      scatterRot: new THREE.Vector3(),
      scattered: false,
    });

    // At higher intensity, occasionally place a second staggered obstacle with safe lane gap
    if (!forcedKind && !layout.forkActive && d > 0.25 && Math.random() < d * 0.52) {
      const otherSideX = layout.centerX + (x > layout.centerX ? -4.3 : 4.3);
      const k2: ObstacleKind = Math.random() < 0.55 ? 'barrel' : 'barricade';
      const s2 = k2 === 'barrel' ? { width: 2.3, length: 1.5, height: 1.7 } : { width: 3.9, length: 1.25, height: 1.35 };
      const data2: ObstacleData = {
        id: this.nextObstacleId++,
        kind: k2,
        x: otherSideX,
        z: z - 4,
        width: s2.width,
        length: s2.length,
        height: s2.height,
        hit: false,
        nearMissed: false,
      };
      const mesh2 = this.acquireObstacleMesh(k2);
      mesh2.position.set(otherSideX, 0, z - 4);
      mesh2.rotation.y = Math.atan(-layout.slopeX);
      this.obstacles.push({
        data: data2,
        mesh: mesh2,
        scatterVel: new THREE.Vector3(),
        scatterRot: new THREE.Vector3(),
        scattered: false,
      });
    }
  }

  private seedInitialObstacles(): void {
    this.clearObstacles();
    // Place an inviting properly-oriented jump ramp straight ahead downrange for immediate thrill!
    this.spawnObstacleAt(-64, 'ramp');
    this.lastSpawnZ = -112;
    while (this.lastSpawnZ > -310) {
      this.spawnObstacleAt(this.lastSpawnZ);
      this.lastSpawnZ -= getSpawnIntervalMeters(0);
    }
  }

  private spawnDustParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
    r = 0.88,
    g = 0.68,
    b = 0.44,
  ): void {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_CAP;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.r = r;
    slot.g = g;
    slot.b = b;
  }

  private spawnSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
  ): void {
    const slot = this.sparks[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % this.sparks.length;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
  }

  private clearInputs(): void {
    this.input.throttle = false;
    this.input.brake = false;
    this.input.left = false;
    this.input.right = false;
    this.input.handbrake = false;
    this.input.nitro = false;
    this.touchInput = {};
  }

  private syncBodyState(): void {
    document.body.dataset.state = this.phase;
  }

  public setVehicle(id: VehicleId): void {
    if (this.selectedVehicle === id) return;
    this.selectedVehicle = id;
    const prevRot = this.carRig.root.rotation.y;
    this.scene.remove(this.carRig.root);
    this.carRig = buildVehicleRig(id, this.textures);
    applyPaintToRig(this.carRig, this.selectedPaint);
    this.carRig.root.rotation.y = prevRot;
    this.scene.add(this.carRig.root);
    this.garagePopTimer = 0.28;
    this.callbacks.onSelectionChange?.(this.selectedVehicle, this.selectedPaint);
  }

  public cycleVehicle(delta: number): void {
    const order: VehicleId[] = ['buggy', 'interceptor', 'crusher'];
    const idx = order.indexOf(this.selectedVehicle);
    const next = order[(idx + delta + order.length) % order.length];
    this.setVehicle(next);
  }

  public setPaint(id: PaintId): void {
    this.selectedPaint = id;
    applyPaintToRig(this.carRig, id);
    this.callbacks.onSelectionChange?.(this.selectedVehicle, this.selectedPaint);
  }

  public startRace(): void {
    this.audio.unlock();
    this.audio.playStartSting();
    this.clearInputs();
    this.garageStage.root.visible = false;
    this.car = createInitialCarState(this.selectedVehicle);
    this.stats = createInitialStats(this.stats.bestScore, this.selectedVehicle);
    this.nitroGhost = 100;
    this.hitstopTimer = 0;
    this.trauma = 0.14;
    this.defeatDelayTimer = 0;
    this.updateRoadRibbons(0, true);
    this.seedInitialObstacles();

    // Clear previous skid marks cleanly
    _tmpMat4.makeTranslation(0, -10, 0);
    for (let i = 0; i < SKID_CAP; i++) {
      this.skidMesh.setMatrixAt(i, _tmpMat4);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;

    // Reset car cleanly onto highway start line
    this.carRig.root.position.set(0, 0, 0);
    this.carRig.root.rotation.set(0, 0, 0);
    this.carRig.root.scale.set(1, 1, 1);
    this.carRig.bodyGroup.rotation.set(0, 0, 0);
    this.carRig.bodyGroup.scale.set(1, 1, 1);

    this.phase = 'playing';
    this.syncBodyState();
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.renderer.domElement.focus?.();
    this.callbacks.onPhaseChange('playing', { ...this.stats });
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.audio.updateLoop(false, 0, false, 0, true, 0);
      this.syncBodyState();
      this.callbacks.onPhaseChange('paused', { ...this.stats });
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastFrameMs = performance.now();
      this.syncBodyState();
      (document.activeElement as HTMLElement | null)?.blur?.();
      this.callbacks.onPhaseChange('playing', { ...this.stats });
    }
  }

  public returnToTitle(): void {
    this.clearInputs();
    this.car = createInitialCarState(this.selectedVehicle);
    this.stats = createInitialStats(this.stats.bestScore, this.selectedVehicle);
    this.garageStage.root.visible = true;
    this.carRig.root.position.set(0, 0, 0);
    this.carRig.root.scale.set(1, 1, 1);
    this.updateRoadRibbons(0, true);
    this.seedInitialObstacles();
    this.audio.updateLoop(false, 0, false, 0, true, 0);
    this.phase = 'title';
    this.syncBodyState();
    this.callbacks.onPhaseChange('title', { ...this.stats });
  }

  public toggleMusic(): void {
    this.audio.unlock();
    const enabled = this.audio.toggleMusic();
    this.callbacks.onMusicChange(enabled);
  }

  public toggleSfx(): void {
    this.audio.unlock();
    const enabled = this.audio.toggleSfx();
    this.callbacks.onSfxChange(enabled);
  }

  public cycleWeatherMode(): void {
    const order: WeatherMode[] = ['auto', 'clear', 'sandstorm', 'night'];
    const idx = order.indexOf(this.weatherMode);
    this.weatherMode = order[(idx + 1) % order.length];
    this.callbacks.onWeatherChange(
      this.weatherMode,
      this.env.phaseLabel,
      this.env.sandstormWarning,
      this.env.sandstormIntensity > 0.35,
    );
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.weatherMode = mode;
    this.callbacks.onWeatherChange(
      this.weatherMode,
      this.env.phaseLabel,
      this.env.sandstormWarning,
      this.env.sandstormIntensity > 0.35,
    );
  }

  public setGarageActive(active: boolean): void {
    this.garageActive = active;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.callbacks.onCameraModeChange?.(mode);
    if (this.phase === 'playing') {
      const label = mode === 'hood' ? 'CAMERA: HOOD' : mode === 'far' ? 'CAMERA: FAR' : 'CAMERA: CHASE';
      this.callbacks.onEventBanner(label, 'cyan');
    }
  }

  public cycleCameraMode(): void {
    const order: CameraMode[] = ['chase', 'far', 'hood'];
    const idx = order.indexOf(this.cameraMode);
    this.setCameraMode(order[(idx + 1) % order.length]);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    if (quality === 'low') {
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.renderer.setPixelRatio(1);
      this.ambientDust.geometry.setDrawRange(0, 110);
      this.stormParticles.geometry.setDrawRange(0, 80);
      this.renderer.toneMappingExposure = 0.94;
    } else if (quality === 'medium') {
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
      this.sunLight.castShadow = !this.isSoftwareGl;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      this.ambientDust.geometry.setDrawRange(0, 230);
      this.stormParticles.geometry.setDrawRange(0, 180);
      this.renderer.toneMappingExposure = 0.98;
      if (this.bloomPass) {
        this.bloomPass.strength = 0.3;
        this.bloomPass.threshold = 0.94;
      }
    } else {
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.ambientDust.geometry.setDrawRange(0, 340);
      this.stormParticles.geometry.setDrawRange(0, Infinity);
      this.renderer.toneMappingExposure = 1.04;
      if (this.bloomPass) {
        this.bloomPass.strength = 0.4;
        this.bloomPass.threshold = 0.92;
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)));
    }
    this.callbacks.onGraphicsQualityChange?.(quality);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (this.phase === 'title') {
      if (this.garageActive && (code === 'ArrowLeft' || code === 'KeyA') && !e.repeat) {
        this.cycleVehicle(-1);
        return;
      }
      if (this.garageActive && (code === 'ArrowRight' || code === 'KeyD') && !e.repeat) {
        this.cycleVehicle(1);
        return;
      }
      if (code === 'Enter') {
        this.startRace();
        return;
      }
    }

    if (code === 'KeyC' && !e.repeat && this.phase === 'playing') {
      this.cycleCameraMode();
      return;
    }

    if ((code === 'KeyP' || code === 'Escape') && (this.phase === 'playing' || this.phase === 'paused')) {
      if (!e.repeat) this.togglePause();
      return;
    }

    if (code === 'KeyM' && !e.repeat) {
      this.toggleMusic();
      return;
    }

    if (code === 'KeyR' && !e.repeat && (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'gameover')) {
      this.startRace();
      return;
    }

    if (this.phase === 'gameover' && code === 'Enter' && !e.repeat) {
      this.startRace();
      return;
    }

    if (code === 'KeyW' || code === 'ArrowUp') this.input.throttle = true;
    if (code === 'KeyS' || code === 'ArrowDown') this.input.brake = true;
    if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = true;
    if (code === 'KeyD' || code === 'ArrowRight') this.input.right = true;
    if (code === 'Space') this.input.handbrake = true;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.nitro = true;

    this.audio.unlock();
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') this.input.throttle = false;
    if (code === 'KeyS' || code === 'ArrowDown') this.input.brake = false;
    if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
    if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
    if (code === 'Space') this.input.handbrake = false;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.nitro = false;
  };

  private handleBlur = (): void => {
    this.clearInputs();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
    this.lastFrameMs = performance.now();
    this.scheduleNextFrame();
  };

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)));
    }
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    } else {
      window.addEventListener('resize', this.handleResize);
    }
  }

  private updateRoadRibbons(carZ: number, force = false): void {
    if (!force && Math.abs(carZ - this.lastRibbonUpdateZ) < 1.6) {
      return;
    }
    this.lastRibbonUpdateZ = carZ;

    const RIBBON_SEGS = 82;
    const zStart = carZ + 38;
    const zStep = 4.0;

    const leftPos = this.roadStripLeft.geometry.attributes.position as THREE.BufferAttribute;
    const leftUv = this.roadStripLeft.geometry.attributes.uv as THREE.BufferAttribute;
    const rightPos = this.roadStripRight.geometry.attributes.position as THREE.BufferAttribute;
    const rightUv = this.roadStripRight.geometry.attributes.uv as THREE.BufferAttribute;

    for (let i = 0; i <= RIBBON_SEGS; i++) {
      const z = zStart - i * zStep;
      const l = sampleRoadLayout(z);
      const vCoord = -z * 0.055;

      // Left strip doubles as main full highway when not forked
      const lx = l.forkActive ? l.leftCenterX : l.centerX;
      const ly = l.forkActive ? l.leftY : 0;
      const lw = l.halfWidth;
      leftPos.setXYZ(i * 2, lx - lw, ly, z);
      leftPos.setXYZ(i * 2 + 1, lx + lw, ly, z);
      leftUv.setXY(i * 2, 0, vCoord);
      leftUv.setXY(i * 2 + 1, 1, vCoord);

      // Right strip splits apart when forkActive; tucked far beneath when single main road
      if (l.forkActive) {
        const rx = l.rightCenterX;
        const ry = l.rightY;
        const rw = l.halfWidth;
        rightPos.setXYZ(i * 2, rx - rw, ry, z);
        rightPos.setXYZ(i * 2 + 1, rx + rw, ry, z);
      } else {
        rightPos.setXYZ(i * 2, l.centerX, -20, z);
        rightPos.setXYZ(i * 2 + 1, l.centerX, -20, z);
      }
      rightUv.setXY(i * 2, 0, vCoord);
      rightUv.setXY(i * 2 + 1, 1, vCoord);
    }

    leftPos.needsUpdate = true;
    leftUv.needsUpdate = true;
    rightPos.needsUpdate = true;
    rightUv.needsUpdate = true;
    this.roadStripLeft.geometry.computeVertexNormals();
    this.roadStripRight.geometry.computeVertexNormals();

    // Curve-hugging golden Sahara sand dunes with lowered open tunnel throats
    const sandPos = this.sandMesh.geometry.attributes.position as THREE.BufferAttribute;
    const sandUv = this.sandMesh.geometry.attributes.uv as THREE.BufferAttribute;
    const segsX = 40;
    const segsZ = 56;
    const sandSpanZ = ROAD_LEN + 60;
    const sandStartZ = carZ + 44;

    for (let iz = 0; iz <= segsZ; iz++) {
      // PlaneGeometry.rotateX(-PI/2) maps iz=0 -> -Z (far) and iz=segsZ -> +Z (near); preserve CCW winding!
      const z = sandStartZ - sandSpanZ + (iz / segsZ) * sandSpanZ;
      const l = sampleRoadLayout(z);
      for (let ix = 0; ix <= segsX; ix++) {
        const idx = iz * (segsX + 1) + ix;
        const xOff = (ix / segsX - 0.5) * 340;
        const wx = l.centerX + xOff;
        const absOff = Math.abs(xOff);
        const roadClear = l.forkActive
          ? l.rightCenterX - l.centerX + l.halfWidth + 7.5
          : l.halfWidth + 8.5;

        let wy = -0.24;
        if (absOff > roadClear) {
          const edgeBlend = Math.min(1, (absOff - roadClear) / 24);
          const dune =
            Math.sin(wx * 0.045 + z * 0.025) * 6.5 +
            Math.cos(wx * 0.022 - z * 0.032) * 8.5 +
            Math.sin(z * 0.08) * 1.4;
          wy = Math.max(0, edgeBlend * (dune + 3.2 + (absOff - roadClear) * 0.05)) - 0.24;
        } else if (l.forkActive) {
          // Carve desert terrain deeply below the tunnel branch AND approach trench so sand never pokes through!
          const distTunnel =
            l.tunnelSide === -1
              ? Math.abs(wx - l.leftCenterX)
              : Math.abs(wx - l.rightCenterX);
          const tunnelY = l.tunnelSide === -1 ? l.leftY : l.rightY;
          if (distTunnel < ROAD_CURVE.TUNNEL_INNER_HALF_WIDTH + 3.8 && tunnelY < -0.1) {
            wy = Math.min(-12.2, tunnelY - 2.2);
          }
        }
        sandPos.setXYZ(idx, wx, wy, z);
        sandUv.setXY(idx, wx * 0.08, -z * 0.08);
      }
    }
    sandPos.needsUpdate = true;
    sandUv.needsUpdate = true;
    this.sandMesh.geometry.computeVertexNormals();

    this.ensureForkFeatures(carZ);
  }

  private ensureForkFeatures(carZ: number): void {
    const minZ = carZ - 290;
    const maxZ = carZ + 60;
    const minCycle = Math.max(0, Math.floor((-maxZ + ROAD_CURVE.FORK_START_Z) / ROAD_CURVE.FORK_CYCLE));
    const maxCycle = Math.max(0, Math.floor((-minZ + ROAD_CURVE.FORK_START_Z) / ROAD_CURVE.FORK_CYCLE) + 1);

    for (let c = minCycle; c <= maxCycle; c++) {
      if (this.forkGroups.has(c)) continue;
      const forkStartWorldZ = ROAD_CURVE.FORK_START_Z - c * ROAD_CURVE.FORK_CYCLE;
      const tunnelSide: -1 | 1 = c % 2 === 0 ? 1 : -1;
      const fg = new THREE.Group();

      // Overhead glowing scrapyard directional fork sign 22m before the split
      const signZ = forkStartWorldZ + 22;
      const signLayout = sampleRoadLayout(signZ);
      const sign = buildForkSignMesh(tunnelSide);
      sign.position.set(signLayout.centerX, 0, signZ);
      sign.rotation.y = Math.atan(-signLayout.slopeX);
      fg.add(sign);

      // Central canyon rock mesa islands nestled safely between the split branches before/after the mountain
      for (const localDiv of [46, 178]) {
        const dz = forkStartWorldZ - localDiv;
        const dl = sampleRoadLayout(dz);
        const rock = buildCanyonDividerMesh(this.textures);
        rock.position.set(dl.centerX, -0.35, dz);
        rock.scale.setScalar(0.95);
        fg.add(rock);
      }

      // Single continuous spline-extruded underground bunker tunnel + embedded deep portals + trench walls
      fg.add(buildContinuousTunnel(forkStartWorldZ, tunnelSide, this.textures));

      // Massive craggy desert sandstone mountain completely burying the underground tunnel branch!
      fg.add(buildTunnelMountain(forkStartWorldZ, tunnelSide, this.textures));

      this.scene.add(fg);
      this.forkGroups.set(c, fg);
    }

    // Remove far-behind fork structures
    for (const [c, fg] of this.forkGroups.entries()) {
      const endWorldZ = ROAD_CURVE.FORK_START_Z - c * ROAD_CURVE.FORK_CYCLE - ROAD_CURVE.FORK_LENGTH;
      if (endWorldZ > maxZ + 30) {
        this.scene.remove(fg);
        this.forkGroups.delete(c);
      }
    }
  }

  private updateWorldRecycling(): void {
    const carZ = this.car.z;

    // Update curved road ribbons & surrounding dune terrain smoothly along carZ
    this.updateRoadRibbons(carZ, false);

    // Keep sky, starfield & horizon locked to car position so horizon never draws closer
    this.skyDome.position.set(this.car.x, 0, carZ);
    this.starField.position.set(this.car.x, 0, carZ);

    // Smart shadow frustum snapping (re-snap every 10m to stop shimmering shadow edges and cut overhead)
    if (Math.abs(carZ - this.lastShadowSnapZ) >= 10) {
      this.lastShadowSnapZ = carZ;
      const snapZ = Math.round(carZ / 10) * 10;
      const snapX = Math.round(this.car.x / 5) * 5;
      this.sunLight.target.position.set(snapX, this.car.groundBaseY, snapZ - 8);
      this.sunLight.target.updateMatrixWorld();
    }

    // Recycle high-efficiency InstancedMesh desert props (3 GPU draw calls)
    this.instancedProps?.recycle(carZ);

    // Recycle roadside scrapyard buildings, arches & mesas aligned to winding road curve!
    for (const s of this.scenery) {
      let moved = false;
      if (s.mesh.position.z > carZ + 38) {
        s.mesh.position.z -= SCENERY_Z_SPAN;
        moved = true;
      } else if (s.mesh.position.z < carZ - SCENERY_Z_SPAN + 38) {
        s.mesh.position.z += SCENERY_Z_SPAN;
        moved = true;
      }
      if (moved) {
        const l = sampleRoadLayout(s.mesh.position.z);
        if (s.kind === 'arch') {
          s.mesh.position.x = l.centerX;
          s.mesh.visible = !l.forkActive;
          s.mesh.rotation.y = Math.atan(-l.slopeX);
        } else if (s.kind === 'mesa') {
          s.mesh.position.x = l.centerX + s.side * (64 + Math.random() * 56);
        } else {
          const outerEdge = l.forkActive
            ? Math.max(Math.abs(l.leftCenterX - l.centerX), Math.abs(l.rightCenterX - l.centerX)) + l.halfWidth + 11
            : 18 + Math.random() * 14;
          s.mesh.position.x = l.centerX + s.side * outerEdge;
          s.mesh.position.y = -0.05;
        }
      }
    }

    // Spawn new obstacles ahead & return passed ones to zero-GC object pools
    const lookAheadZ = carZ - 260;
    while (this.lastSpawnZ > lookAheadZ) {
      this.spawnObstacleAt(this.lastSpawnZ);
      this.lastSpawnZ -= getSpawnIntervalMeters(this.stats.distanceMeters);
    }

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (o.data.z > carZ + 28) {
        this.releaseObstacleMesh(o.data.kind, o.mesh);
        this.obstacles.splice(i, 1);
      }
    }
  }

  private updateParticles(dt: number): void {
    // Emit wheel sand/dust plumes & exhaust smoke while moving
    if (this.phase === 'playing' && this.car.speed > 5) {
      if (this.car.grounded) {
        const surf = sampleRoadSurfaceAt(this.car.x, this.car.z);
        const dustChance = this.car.drifting ? 0.95 : surf.offRoad ? 0.85 : 0.42;
        if (Math.random() < dustChance) {
          for (const wo of [this.carRig.wheelOffsets[2], this.carRig.wheelOffsets[3]]) {
            const tint = this.car.drifting ? 0.9 : 0.84;
            this.spawnDustParticle(
              this.car.x + wo.x + (Math.random() - 0.5) * 0.35,
              this.car.groundBaseY + 0.24,
              this.car.z + wo.z,
              (Math.random() - 0.5) * 2.2 - this.car.vx * 0.25,
              1.4 + Math.random() * 1.9,
              this.car.speed * 0.12 + Math.random() * 2,
              0.42 + Math.random() * 0.35,
              tint,
              tint * 0.78,
              tint * 0.52,
            );
          }
        }
      }

      // Exhaust smoke & nitro sparks
      for (const eo of this.carRig.rearExhaustOffsets) {
        if (this.car.nitroActive) {
          this.spawnSpark(
            this.car.x + eo.x + (Math.random() - 0.5) * 0.15,
            this.car.y + eo.y,
            this.car.z + eo.z + 0.5,
            (Math.random() - 0.5) * 1.8,
            (Math.random() - 0.5) * 1.4,
            10 + Math.random() * 10,
            0.22 + Math.random() * 0.14,
          );
        } else if (Math.random() < 0.35) {
          this.spawnDustParticle(
            this.car.x + eo.x,
            this.car.y + eo.y,
            this.car.z + eo.z,
            (Math.random() - 0.5) * 0.8,
            0.9 + Math.random() * 0.8,
            4 + Math.random() * 3,
            0.38,
            0.48,
            0.42,
            0.38,
          );
        }
      }
    }

    // Update dust buffer in place
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.pPositions[i * 3 + 1] = -50;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += 0.6 * dt;
      const fade = 1 - p.life / p.maxLife;
      this.pPositions[i * 3] = p.x;
      this.pPositions[i * 3 + 1] = p.y;
      this.pPositions[i * 3 + 2] = p.z;
      this.pColors[i * 3] = p.r * fade;
      this.pColors[i * 3 + 1] = p.g * fade;
      this.pColors[i * 3 + 2] = p.b * fade;
    }
    this.pGeo.attributes.position.needsUpdate = true;
    this.pGeo.attributes.color.needsUpdate = true;

    // Update sparks buffer in place
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        this.sparkPositions[i * 3 + 1] = -50;
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vy -= s.gravity * dt;
      this.sparkPositions[i * 3] = s.x;
      this.sparkPositions[i * 3 + 1] = s.y;
      this.sparkPositions[i * 3 + 2] = s.z;
    }
    this.sparkGeo.attributes.position.needsUpdate = true;

    // Drift ambient floating Sahara dust motes
    const dAttr = this.ambientDust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < dAttr.count; i++) {
      let x = dAttr.getX(i) + dt * 3.8;
      let y = dAttr.getY(i) + Math.sin(this.elapsedTime * 1.4 + i) * dt * 0.4;
      let z = dAttr.getZ(i);
      if (x > 45) x -= 90;
      if (z > this.car.z + 25) z -= 210;
      if (z < this.car.z - 185) z += 210;
      dAttr.setXYZ(i, x, Math.max(0.5, y), z);
    }
    // Keep dust particles & ambient sky active
    dAttr.needsUpdate = true;
  }

  private updateEnvironment(dt: number): void {
    stepEnvironment(this.env, this.weatherMode, dt, this.elapsedTime);
    const e = this.env;
    const wSum = Math.max(0.0001, e.sunsetFactor + e.nightFactor + e.noonFactor);
    const ws = e.sunsetFactor / wSum;
    const wn = e.nightFactor / wSum;
    const wd = e.noonFactor / wSum;
    const storm = e.sandstormIntensity;

    // Blend sky gradient across Sunset, Night, Noon, then tint dusty orange during Sandstorm
    _skyTopCol
      .setRGB(
        COL_SUNSET_TOP.r * ws + COL_NIGHT_TOP.r * wn + COL_NOON_TOP.r * wd,
        COL_SUNSET_TOP.g * ws + COL_NIGHT_TOP.g * wn + COL_NOON_TOP.g * wd,
        COL_SUNSET_TOP.b * ws + COL_NIGHT_TOP.b * wn + COL_NOON_TOP.b * wd,
      )
      .lerp(COL_STORM_TOP, storm * 0.85);
    _skyMidCol
      .setRGB(
        COL_SUNSET_MID.r * ws + COL_NIGHT_MID.r * wn + COL_NOON_MID.r * wd,
        COL_SUNSET_MID.g * ws + COL_NIGHT_MID.g * wn + COL_NOON_MID.g * wd,
        COL_SUNSET_MID.b * ws + COL_NIGHT_MID.b * wn + COL_NOON_MID.b * wd,
      )
      .lerp(COL_STORM_MID, storm * 0.88);
    _skyHorCol
      .setRGB(
        COL_SUNSET_HOR.r * ws + COL_NIGHT_HOR.r * wn + COL_NOON_HOR.r * wd,
        COL_SUNSET_HOR.g * ws + COL_NIGHT_HOR.g * wn + COL_NOON_HOR.g * wd,
        COL_SUNSET_HOR.b * ws + COL_NIGHT_HOR.b * wn + COL_NOON_HOR.b * wd,
      )
      .lerp(COL_STORM_HOR, storm * 0.9);
    _fogCol
      .setRGB(
        COL_SUNSET_FOG.r * ws + COL_NIGHT_FOG.r * wn + COL_NOON_FOG.r * wd,
        COL_SUNSET_FOG.g * ws + COL_NIGHT_FOG.g * wn + COL_NOON_FOG.g * wd,
        COL_SUNSET_FOG.b * ws + COL_NIGHT_FOG.b * wn + COL_NOON_FOG.b * wd,
      )
      .lerp(COL_STORM_FOG, storm * 0.9);

    this.skyUniforms.topColor.value.copy(_skyTopCol);
    this.skyUniforms.midColor.value.copy(_skyMidCol);
    this.skyUniforms.horizonColor.value.copy(_skyHorCol);
    (this.scene.background as THREE.Color).copy(_fogCol);

    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(_fogCol);
    const baseFog = 0.0048 * ws + 0.0056 * wn + 0.0036 * wd;
    fog.density = baseFog + storm * 0.0175;

    // Smooth lighting calibration (prevents blown-out dunes at noon while staying moody at night)
    _hemiSkyCol.setHex(0x8fa8c8).lerp(_tmpColor.setHex(0x1b2c4e), wn).lerp(_tmpColor.setHex(0xa8c8ea), wd * 0.7);
    _hemiGndCol.setHex(0x7c441e).lerp(_tmpColor.setHex(0x12101a), wn).lerp(_tmpColor.setHex(0x8c6638), wd * 0.6);
    this.hemiLight.color.copy(_hemiSkyCol);
    this.hemiLight.groundColor.copy(_hemiGndCol);
    this.hemiLight.intensity = (0.62 * ws + 0.48 * wn + 0.72 * wd) * (1 - storm * 0.22);

    _sunLightCol
      .setHex(0xffb86c)
      .lerp(_tmpColor.setHex(0x6f8fd4), wn)
      .lerp(_tmpColor.setHex(0xfff0d4), wd * 0.85)
      .lerp(_tmpColor.setHex(0xd98c4a), storm * 0.55);
    this.sunLight.color.copy(_sunLightCol);
    this.sunLight.intensity = (1.78 * ws + 0.68 * wn + 1.85 * wd) * (1 - storm * 0.35);

    // Move sun/moon key light arc smoothly with snapped shadow target to avoid shimmering
    const sunElev = 30 * ws + 58 * wd + 42 * wn;
    const sunXOffset = 28 * ws + 12 * wd - 26 * wn;
    const snapZ = Math.round(this.car.z / 10) * 10;
    const snapX = Math.round(this.car.x / 5) * 5;
    this.sunLight.position.set(snapX + sunXOffset, sunElev, snapZ - 46);
    this.sunLight.target.position.set(snapX, 0, snapZ - 8);

    this.rimLight.intensity = 0.65 * ws + 0.52 * wn + 0.4 * wd;
    this.scene.environmentIntensity = (0.45 * ws + 0.22 * wn + 0.52 * wd) * (1 - storm * 0.25);

    // Celestial bodies: Sun disc, Moon disc & Night starfield
    const sunVis = Math.max(0, 1 - wn * 1.4) * (1 - storm * 0.78);
    (this.sunDisc.material as THREE.MeshBasicMaterial).opacity = sunVis * 0.95;
    this.sunDisc.position.set(
      this.car.x + 18 * ws + 6 * wd,
      40 * ws + 132 * wd + 10 * wn,
      this.car.z - 420,
    );
    this.sunDisc.visible = sunVis > 0.02;

    const moonVis = Math.max(0, wn * 1.15 - 0.12) * (1 - storm * 0.85);
    (this.moonDisc.material as THREE.MeshBasicMaterial).opacity = moonVis * 0.92;
    this.moonDisc.position.set(this.car.x - 42, 74 + wn * 16, this.car.z - 420);
    this.moonDisc.visible = moonVis > 0.02;

    const starVis = Math.max(0, wn * 1.1 - 0.18) * (1 - storm * 0.92);
    (this.starField.material as THREE.PointsMaterial).opacity = starVis * 0.95;
    this.starField.visible = starVis > 0.02;

    // Fast horizontal blowing sand particles crossing right in front of the camera during sandstorm
    const spMat = this.stormParticles.material as THREE.PointsMaterial;
    const spOpacity = Math.max(0, storm * 0.82);
    spMat.opacity = spOpacity;
    this.stormParticles.visible = spOpacity > 0.03;
    if (this.stormParticles.visible) {
      const sAttr = this.stormParticles.geometry.attributes.position as THREE.BufferAttribute;
      const windSpeedX = (32 + storm * 48) * (e.windForceX >= 0 ? 1 : -1);
      const carZ = this.car.z;
      const carX = this.car.x;
      for (let i = 0; i < sAttr.count; i++) {
        let sx = sAttr.getX(i) + windSpeedX * dt;
        let sy = sAttr.getY(i) + Math.sin(this.elapsedTime * 5 + i * 0.7) * dt * 1.4;
        let sz = sAttr.getZ(i) + (18 + this.car.speed * 0.3) * dt;
        if (sx > carX + 34) sx -= 68;
        if (sx < carX - 34) sx += 68;
        if (sy > 13) sy = 0.4;
        if (sy < 0.2) sy = 12;
        if (sz > carZ + 14) sz -= 72;
        if (sz < carZ - 58) sz += 72;
        sAttr.setXYZ(i, sx, sy, sz);
      }
      sAttr.needsUpdate = true;
    }

    // Push weather state changes to React HUD cleanly (only when label/warning flips or throttled)
    this.weatherSyncTimer += dt;
    if (
      e.phaseLabel !== this.lastWeatherLabel ||
      e.sandstormWarning !== this.lastStormWarn ||
      this.weatherSyncTimer >= 0.45
    ) {
      this.weatherSyncTimer = 0;
      this.lastWeatherLabel = e.phaseLabel;
      this.lastStormWarn = e.sandstormWarning;
      this.callbacks.onWeatherChange(
        this.weatherMode,
        e.phaseLabel,
        e.sandstormWarning,
        storm > 0.35,
      );
    }
  }

  private stampSkidMarks(dt: number): void {
    const car = this.car;
    if (!car.grounded || car.skidIntensity < 0.24 || car.speed < 10) {
      this.skidTimer = 0;
      return;
    }
    this.skidTimer += dt;
    if (this.skidTimer < 0.022) return;
    this.skidTimer = 0;

    const rearOffsets = [this.carRig.wheelOffsets[2], this.carRig.wheelOffsets[3]];
    const cosH = Math.cos(car.heading);
    const sinH = Math.sin(car.heading);
    const segLen = Math.max(0.75, Math.min(2.2, car.speed * 0.048));
    _tmpQuat.setFromAxisAngle(_tmpVec.set(0, 1, 0), car.heading);
    _tmpScale.set(1, 1, segLen);

    for (const wo of rearOffsets) {
      const wx = car.x + wo.x * cosH + wo.z * sinH;
      const wz = car.z - wo.x * sinH + wo.z * cosH;
      _tmpVec.set(wx, car.groundBaseY + 0.032, wz);
      _tmpMat4.compose(_tmpVec, _tmpQuat, _tmpScale);
      this.skidMesh.setMatrixAt(this.skidCursor, _tmpMat4);
      this.skidCursor = (this.skidCursor + 1) % SKID_CAP;
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private updateCarVisuals(dt: number): void {
    const car = this.car;
    this.carRig.root.position.set(car.x, car.y, car.z);
    this.carRig.root.rotation.y = car.heading;

    // Smooth road slope pitch when diving down into / climbing up from the underground tunnel
    const surfAhead = sampleRoadSurfaceAt(car.x, car.z - 2.6);
    const surfBehind = sampleRoadSurfaceAt(car.x, car.z + 2.6);
    const roadSlopePitch = car.grounded ? Math.atan2(surfAhead.y - surfBehind.y, 5.2) : 0;
    this.carRig.bodyGroup.rotation.x = car.pitch + roadSlopePitch;
    this.carRig.bodyGroup.rotation.z = -car.roll;
    const invSquash = 1 / Math.sqrt(Math.max(0.7, car.squashY));
    this.carRig.bodyGroup.scale.set(invSquash, car.squashY, invSquash);

    // Subtle suspension landing bounce + invulnerability shimmer after a crash
    const blinkOffset = car.invulnTimer > 0 && Math.floor(car.invulnTimer * 14) % 2 === 0 ? 0.04 : 0;
    this.carRig.bodyGroup.position.y = car.suspensionBounce + blinkOffset;

    // Contact shadow stays pinned flush on road/ramp/tunnel floor below car and softens while airborne
    const heightAboveRoad = Math.max(0, car.y - car.groundBaseY);
    this.carRig.contactShadow.position.y = -heightAboveRoad + 0.025;
    const shScale = Math.max(0.5, 1 - heightAboveRoad * 0.09);
    this.carRig.contactShadow.scale.setScalar(shScale);
    (this.carRig.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.16,
      0.72 - heightAboveRoad * 0.14,
    );

    // Steer front wheels & spin all 4 tires synced to distance traveled
    for (const p of this.carRig.frontWheelPivots) {
      p.rotation.y = -car.steerAngle;
    }
    for (const w of this.carRig.wheelSpinGroups) {
      w.rotation.x = -car.wheelSpin;
    }

    // Automatically turn on bright 3D headlights & glowing taillights at night or heavy storm
    const lightNeed = Math.max(this.env.nightFactor, this.env.sandstormIntensity * 0.6);
    const beamOn = lightNeed > 0.25;
    this.carRig.headLightBeams.visible = beamOn;
    if (beamOn) {
      const beamAlpha = Math.min(1, (lightNeed - 0.25) / 0.55);
      this.carRig.headLightBeams.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const sm = mesh.material as THREE.ShaderMaterial;
        if (mesh.isMesh && sm?.uniforms?.uIntensity) {
          sm.uniforms.uIntensity.value = beamAlpha;
        }
      });
    }
    this.carRig.headLightSpot.intensity = beamOn ? lightNeed * 28.0 : 0;
    this.carRig.headLightMat.emissiveIntensity = 1.6 + lightNeed * 4.4;

    // Glowing brake/taillights intensify at night and flare bright on braking/handbrake/drift
    this.carRig.brakeLightMat.emissiveIntensity = car.braking
      ? 6.0
      : 1.45 + lightNeed * 2.15;

    // Animated dual rear exhaust flames on nitro boost
    const flicker = 0.85 + Math.sin(this.elapsedTime * 48) * 0.22 + Math.random() * 0.18;
    for (const fg of this.carRig.flameGroups) {
      fg.visible = car.nitroActive && this.phase === 'playing';
      if (fg.visible) {
        fg.scale.set(0.95 + Math.random() * 0.2, 0.95 + Math.random() * 0.2, flicker * 1.15);
      }
    }

    // Scattered hit barrels/barricades tumble dramatically out of the way
    for (const o of this.obstacles) {
      if (o.data.hit && !o.scattered && o.data.kind !== 'ramp') {
        o.scattered = true;
        o.scatterVel.set(
          (o.data.x >= car.x ? 1 : -1) * (10 + Math.random() * 8),
          9 + Math.random() * 6,
          -Math.max(18, car.speed * 0.9),
        );
        o.scatterRot.set(
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9,
        );
        // Crash burst of dust & fiery sparks!
        for (let i = 0; i < 18; i++) {
          this.spawnSpark(
            o.data.x,
            0.9,
            o.data.z,
            (Math.random() - 0.5) * 18,
            3 + Math.random() * 12,
            (Math.random() - 0.5) * 18,
            0.35 + Math.random() * 0.35,
          );
          this.spawnDustParticle(
            o.data.x,
            0.8,
            o.data.z,
            (Math.random() - 0.5) * 12,
            2 + Math.random() * 7,
            (Math.random() - 0.5) * 12,
            0.6 + Math.random() * 0.4,
            0.78,
            0.52,
            0.34,
          );
        }
      }
      if (o.scattered) {
        o.scatterVel.y -= 26 * dt;
        o.mesh.position.addScaledVector(o.scatterVel, dt);
        o.mesh.rotation.x += o.scatterRot.x * dt;
        o.mesh.rotation.y += o.scatterRot.y * dt;
        o.mesh.rotation.z += o.scatterRot.z * dt;
        if (o.mesh.position.y < -0.5) {
          o.mesh.visible = false;
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      // Main Menu: wider scenic desert framing; Garage: closer hero 3/4 turntable showcase above bottom bar!
      if (!this.reducedMotion) {
        this.titleOrbitAngle += dt * (this.garageActive ? 0.09 : 0.06);
      }
      const portraitPull = this.camera.aspect < 1.15 ? Math.min(1.95, 1.15 / Math.max(0.45, this.camera.aspect)) : 1.0;
      const distMult = (this.garageActive ? 1.0 : 1.32) * portraitPull;
      const ox = (Math.sin(this.titleOrbitAngle * 0.45) * 0.85 + 5.1) * distMult;
      const oz = (Math.cos(this.titleOrbitAngle * 0.4) * 0.55 - 5.9) * distMult;
      const oy = (this.garageActive ? 2.05 : 2.55) + (portraitPull - 1.0) * 1.15;
      _tmpCamGoal.set(ox, oy, oz);
      this.camPos.lerp(_tmpCamGoal, 1 - Math.exp(-3.8 * dt));
      _tmpLook.set(0, this.garageActive ? (this.camera.aspect < 1.15 ? 0.45 : 0.62) : 0.95, 0.1);
      this.camLook.lerp(_tmpLook, 1 - Math.exp(-3.8 * dt));

      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.fov = damp(this.camera.fov, this.garageActive ? 44 : 46, 5, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Dynamic camera modes: Chase (default), Far (wide view), Hood (first-person bumper view)
    const speedRatio = Math.min(1.3, Math.abs(this.car.speed) / SIM.MAX_SPEED_MS);
    const inTunnelOrDip = this.car.inTunnel || this.car.groundBaseY < -0.6;

    // Trauma-squared camera shake on crashes, landings, and nitro roar
    this.trauma = Math.max(0, this.trauma - dt * 1.55);
    const shakeAmt = this.reducedMotion ? 0 : this.trauma * this.trauma * 0.85;
    const nitroRumble = this.car.nitroActive && !this.reducedMotion ? 0.04 : 0;
    const sx = (Math.random() - 0.5) * (shakeAmt + nitroRumble);
    const sy = (Math.random() - 0.5) * (shakeAmt + nitroRumble);

    if (this.cameraMode === 'hood') {
      // First-person bumper/hood camera mounted clear ahead of supercharger blower & windshield grate
      const hoodVib = this.reducedMotion ? 0 : Math.sin(this.env.cycleTime * 38) * 0.012 * speedRatio;
      const cosH = Math.cos(this.car.heading);
      const sinH = Math.sin(this.car.heading);
      const hx = this.car.x - sinH * 2.35;
      const hz = this.car.z - cosH * 2.35;
      const hy = this.car.y + 1.56 + this.car.suspensionBounce * 0.35 + hoodVib;

      const lookAhead = sampleRoadSurfaceAt(this.car.x - sinH * 30, this.car.z - cosH * 30);
      this.camera.position.set(hx + sx * 0.3, hy + sy * 0.3, hz);
      this.camera.lookAt(
        this.car.x - sinH * 30,
        lookAhead.y + 1.15 + (this.car.y - this.car.groundBaseY) * 0.35,
        this.car.z - cosH * 30,
      );
      this.camera.rotation.z += -this.car.roll * 0.55;
      const targetFov = 70 + speedRatio * 10 + (this.car.nitroActive ? 13 : 0);
      this.camera.fov = damp(this.camera.fov, targetFov, 8, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    const isFar = this.cameraMode === 'far';
    const chaseDist = inTunnelOrDip
      ? (isFar ? 10.6 : 7.8) + speedRatio * 1.3
      : (isFar ? 13.8 : 8.4) + speedRatio * 1.9 + (this.car.nitroActive ? 1.5 : 0);
    const rawChaseHeight =
      this.car.groundBaseY +
      (isFar ? 5.6 : 3.45) +
      Math.max(0, (this.car.y - this.car.groundBaseY) * 0.48) +
      (this.car.nitroActive ? -0.25 : 0);
    // Clamp camera height safely below the vaulted bunker ceiling (7.6m tall inside tunnel!)
    const chaseHeight = inTunnelOrDip
      ? Math.min(rawChaseHeight, this.car.groundBaseY + 4.45)
      : rawChaseHeight;

    _tmpCamGoal.set(
      this.car.x - (getRoadCenterX(this.car.z) - this.car.x) * -0.05 - this.car.vx * 0.06,
      chaseHeight,
      this.car.z + chaseDist,
    );
    this.camPos.x = damp(this.camPos.x, _tmpCamGoal.x, 8.5, dt);
    this.camPos.y = damp(this.camPos.y, _tmpCamGoal.y, 9.0, dt);
    this.camPos.z = damp(this.camPos.z, _tmpCamGoal.z, 13, dt);

    const lookZ = this.car.z - (isFar ? 16 : 12);
    const lookSurf = sampleRoadSurfaceAt(this.car.x, lookZ);
    _tmpLook.set(
      this.car.x * 0.94 + getRoadCenterX(lookZ) * 0.06,
      lookSurf.y + 1.22 + Math.max(0, this.car.y - this.car.groundBaseY) * 0.65,
      lookZ,
    );
    this.camLook.x = damp(this.camLook.x, _tmpLook.x, 11, dt);
    this.camLook.y = damp(this.camLook.y, _tmpLook.y, 8, dt);
    this.camLook.z = damp(this.camLook.z, _tmpLook.z, 14, dt);

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
    this.camera.rotation.z += -this.car.roll * 0.45;

    // Dramatic FOV zoom-out during high speed & Nitro boost
    const baseFov = isFar ? 66 : 58;
    const targetFov = baseFov + speedRatio * 10 + (this.car.nitroActive ? 14 : 0);
    this.camera.fov = damp(this.camera.fov, targetFov, 7, dt);
    this.camera.updateProjectionMatrix();
  }

  private pushHudDom(dt: number): void {
    const r = this.hudRefs;
    const speedKmh = this.stats.speedKmh;
    if (r.speedEl) r.speedEl.textContent = String(speedKmh);
    if (r.gearEl) r.gearEl.textContent = this.stats.gear === 0 ? 'R' : String(this.stats.gear);
    if (r.scoreEl) r.scoreEl.textContent = Math.round(this.stats.score).toLocaleString();
    if (r.distEl) r.distEl.textContent = `${Math.round(this.stats.distanceMeters)} m`;
    if (r.nitroPctEl) r.nitroPctEl.textContent = `${Math.round(this.car.nitro)}%`;

    this.nitroGhost = damp(this.nitroGhost, this.car.nitro, 3.6, dt);
    if (r.nitroBarEl) {
      r.nitroBarEl.style.transform = `scaleX(${Math.max(0, Math.min(1, this.car.nitro / 100))})`;
    }
    if (r.nitroGhostEl) {
      r.nitroGhostEl.style.transform = `scaleX(${Math.max(0, Math.min(1, this.nitroGhost / 100))})`;
    }
    if (r.speedArcEl) {
      // Matches SVG circle r=38 strokeDasharray="166 240"
      const frac = Math.min(1, speedKmh / 295);
      r.speedArcEl.style.strokeDashoffset = String(166 * (1 - frac));
      _tmpColor.setHex(this.car.nitroActive ? 0x38bdf8 : speedKmh > 175 ? 0xef4444 : 0xf59e0b);
      r.speedArcEl.style.stroke = `#${_tmpColor.getHexString()}`;
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastFrameMs) / 1000);
    this.lastFrameMs = now;
    const dt = Math.min(rawDt, 0.05);
    this.elapsedTime += dt;

    if (this.phase === 'playing') {
      if (this.defeatDelayTimer > 0) {
        this.defeatDelayTimer -= dt;
        this.car.speed = damp(this.car.speed, 0, 5, dt);
        this.updateEnvironment(dt);
        this.updateParticles(dt);
        this.updateCarVisuals(dt);
        this.updateCamera(dt);
        this.audio.updateLoop(false, 0, false, 0, true, this.env.sandstormIntensity);
        if (this.defeatDelayTimer <= 0) {
          this.saveBestScore();
          this.phase = 'gameover';
          this.syncBodyState();
          this.callbacks.onPhaseChange('gameover', { ...this.stats });
        }
      } else if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
        this.updateCamera(dt);
      } else {
        this.updateEnvironment(dt);
        const effInput = this.getEffectiveInput();
        const ev = stepCarSimulation(
          this.car,
          this.stats,
          effInput,
          this.obstacles.map((o) => o.data),
          dt,
          this.env.windForceX,
          this.selectedVehicle,
        );

        if (ev.trauma > 0) {
          this.trauma = Math.min(1, Math.max(this.trauma, ev.trauma));
        }
        if (ev.hitstop > 0) {
          this.hitstopTimer = ev.hitstop;
        }
        if (ev.blowOffPop) {
          this.audio.playBlowOffPop(this.car.nitroActive);
        }
        if (ev.jumped) {
          this.audio.playJump();
          this.callbacks.onEventBanner('AIRTIME', 'amber');
        }
        if (ev.landed) {
          this.audio.playLand(ev.landImpact);
          const puffCount = Math.round(6 + ev.landImpact * 14);
          for (const wo of this.carRig.wheelOffsets) {
            for (let p = 0; p < Math.max(2, Math.round(puffCount / 4)); p++) {
              this.spawnDustParticle(
                this.car.x + wo.x + (Math.random() - 0.5) * 0.6,
                this.car.groundBaseY + 0.22,
                this.car.z + wo.z + (Math.random() - 0.5) * 0.5,
                (Math.random() - 0.5) * (5.5 + ev.landImpact * 5),
                1.2 + Math.random() * (2.6 + ev.landImpact * 2.2),
                (Math.random() - 0.5) * 4.5 + this.car.speed * 0.08,
                0.5 + Math.random() * 0.42,
                0.88,
                0.68,
                0.46,
              );
            }
          }
          if (ev.airBonus > 0) {
            this.callbacks.onEventBanner(`JUMP +${ev.airBonus}`, 'amber');
          }
        }
        if (ev.nearMiss) {
          this.audio.playNearMiss();
          this.callbacks.onEventBanner(`NEAR MISS +${100 * (this.stats.combo > 1 ? this.stats.combo - 1 : 1)}`, 'cyan');
        }
        if (ev.crashed) {
          this.audio.playCrash(ev.crashKind === 'barricade');
          this.callbacks.onEventBanner(
            ev.crashKind === 'barricade' ? 'BARRICADE HIT' : 'BARREL IMPACT',
            'red',
          );
          if (ev.gameOver) {
            this.defeatDelayTimer = 0.55;
          }
        }

        this.updateWorldRecycling();
        this.stampSkidMarks(dt);
        this.updateParticles(dt);
        this.updateCarVisuals(dt);
        this.updateCamera(dt);

        const vSpec = getVehicleSpec(this.selectedVehicle);
        this.audio.updateLoop(
          true,
          Math.abs(this.car.speed) / SIM.MAX_SPEED_MS,
          this.car.nitroActive,
          this.car.skidIntensity,
          this.car.grounded,
          this.env.sandstormIntensity,
          this.car.inTunnel,
          vSpec.enginePitchMult,
        );

        this.pushHudDom(dt);
        this.hudSyncTimer += dt;
        if (this.hudSyncTimer >= 0.14) {
          this.hudSyncTimer = 0;
          this.callbacks.onStatsTick({ ...this.stats });
        }
      }
    } else if (this.phase === 'title') {
      this.updateEnvironment(dt);
      // Spin garage turntable & selected 3D vehicle smoothly with warm overhead spotlight
      if (!this.reducedMotion) {
        this.garageStage.turntable.rotation.y += dt * 0.42;
      }
      this.carRig.root.rotation.y = this.garageStage.turntable.rotation.y;
      if (this.garagePopTimer > 0) {
        this.garagePopTimer = Math.max(0, this.garagePopTimer - dt);
        const pop = 1 + Math.sin((this.garagePopTimer / 0.28) * Math.PI) * 0.08;
        this.carRig.root.scale.setScalar(pop);
      } else {
        this.carRig.root.scale.set(1, 1, 1);
      }
      // Subtle headlight glow inside garage showcase
      this.carRig.headLightMat.emissiveIntensity = 2.6;
      this.carRig.headLightBeams.visible = false;
      this.carRig.brakeLightMat.emissiveIntensity = 1.65;

      // Gently animate idling exhaust smoke & drifting golden desert dust on the garage screen
      if (Math.random() < 0.2) {
        for (const eo of this.carRig.rearExhaustOffsets) {
          this.spawnDustParticle(
            eo.x,
            eo.y,
            eo.z,
            (Math.random() - 0.5) * 0.35,
            0.7,
            0.6,
            0.65,
            0.65,
            0.52,
            0.42,
          );
        }
      }
      this.updateParticles(dt);
      this.updateCamera(dt);
    }


    // Track smoothed FPS counter directly into HUD DOM (zero React re-renders!)
    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.35) {
      const fps = Math.round(this.fpsFrames / Math.max(0.001, this.fpsAccum));
      if (this.hudRefs.fpsEl) {
        this.hudRefs.fpsEl.textContent = String(Math.max(1, Math.min(240, fps)));
      }
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    // Render via EffectComposer + half-res UnrealBloomPass on Medium/High, direct fast render on Low
    if (this.graphicsQuality !== 'low' && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    void _tmpVec;
    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      // Wait for software WebGL draw completion before scheduling next frame so browser UI stays snappy
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 6);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 6);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  }

  private saveBestScore(): void {
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(this.stats.bestScore));
    } catch {
      // ignore storage errors
    }
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleResize);

    this.audio.dispose();
    this.instancedProps?.dispose();
    this.composer?.dispose();
    this.textures.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
