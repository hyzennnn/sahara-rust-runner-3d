import * as THREE from 'three';
import {
  getPaintSpec,
  ROAD_CURVE,
  sampleRoadLayout,
  type ObstacleKind,
  type PaintId,
  type VehicleId,
} from './rules';
import type { ProceduralTextureSet } from './textures';

export interface PlayerCarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheelSpinGroups: THREE.Group[];
  brakeLightMat: THREE.MeshStandardMaterial;
  headLightMat: THREE.MeshStandardMaterial;
  headLightBeams: THREE.Group;
  headLightSpot: THREE.SpotLight;
  flameGroups: THREE.Group[];
  rearExhaustOffsets: THREE.Vector3[];
  wheelOffsets: THREE.Vector3[];
  contactShadow: THREE.Mesh;
  paintMaterials: THREE.MeshStandardMaterial[];
}

export interface GarageStage {
  root: THREE.Group;
  turntable: THREE.Group;
  spotlight: THREE.SpotLight;
}

export function applySandFresnelSSS(mat: THREE.MeshStandardMaterial): void {
  mat.customProgramCacheKey = () => 'sand-fresnel-sss-v1';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      // Warm golden Fresnel rim + Subsurface Scattering approximation for sunlit desert sand grains
      {
        vec3 _fresV = normalize(vViewPosition);
        vec3 _fresN = normalize(normal);
        float _fres = pow(1.0 - max(dot(_fresN, _fresV), 0.0), 2.75);
        gl_FragColor.rgb += vec3(0.98, 0.64, 0.28) * (_fres * 0.26);
      }
      #include <dithering_fragment>
      `,
    );
  };
}

export function applyMetalFresnelRim(mat: THREE.MeshStandardMaterial): void {
  mat.customProgramCacheKey = () => 'metal-fresnel-rim-v1';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      // Subtle dusty golden edge glint on weathered vehicle armor panels
      {
        vec3 _mV = normalize(vViewPosition);
        vec3 _mN = normalize(normal);
        float _mFres = pow(1.0 - max(dot(_mN, _mV), 0.0), 3.4);
        gl_FragColor.rgb += vec3(0.95, 0.72, 0.42) * (_mFres * 0.18);
      }
      #include <dithering_fragment>
      `,
    );
  };
}

export function applyPaintToRig(rig: PlayerCarRig, paintId: PaintId): void {
  const paint = getPaintSpec(paintId);
  for (const mat of rig.paintMaterials) {
    mat.color.setHex(paint.tintHex);
    mat.metalness = paint.metalness;
    mat.roughness = paint.roughness;
    applyMetalFresnelRim(mat);
    mat.needsUpdate = true;
  }
}

export type SceneryKind =
  | 'shack'
  | 'containers'
  | 'ruins'
  | 'tires'
  | 'wreck'
  | 'arch'
  | 'mesa';

function makeOffroadWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  boltMat: THREE.Material,
  lugMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();

  // Main carcass cylinder aligned along X axis (rotation.z = PI/2)
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  g.add(tire);

  // Sidewall bulges
  const wallGeo = new THREE.TorusGeometry(radius * 0.72, width * 0.14, 8, 18);
  wallGeo.rotateY(Math.PI / 2);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(wallGeo, tireMat);
    wall.position.x = side * (width * 0.42);
    g.add(wall);
  }

  // Aggressive radial knobby tread lugs seated cleanly into the carcass
  const lugCount = 12;
  const lugGeo = new THREE.BoxGeometry(width * 0.34, 0.055, 0.14);
  for (let i = 0; i < lugCount; i++) {
    const angle = (i / lugCount) * Math.PI * 2;
    for (const row of [-1, 1]) {
      const lug = new THREE.Mesh(lugGeo, lugMat);
      const offsetAngle = angle + (row === 1 ? Math.PI / lugCount : 0);
      lug.position.set(
        row * width * 0.22,
        Math.sin(offsetAngle) * (radius - 0.005),
        Math.cos(offsetAngle) * (radius - 0.005),
      );
      lug.rotation.x = -offsetAngle;
      g.add(lug);
    }
  }

  // Deep-dish dusty metallic rim clearly proud of the sidewall
  const rimGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width * 1.02, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  g.add(rim);

  // Inner dark hubcap recess + lug nuts
  const hubGeo = new THREE.CylinderGeometry(radius * 0.22, radius * 0.26, width * 1.08, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, boltMat);
  g.add(hub);

  const nutGeo = new THREE.CylinderGeometry(0.036, 0.036, width * 1.1, 6);
  nutGeo.rotateZ(Math.PI / 2);
  for (let n = 0; n < 5; n++) {
    const a = (n / 5) * Math.PI * 2;
    const nut = new THREE.Mesh(nutGeo, boltMat);
    nut.position.set(0, Math.sin(a) * radius * 0.38, Math.cos(a) * radius * 0.38);
    g.add(nut);
  }

  return g;
}

function makeTurret(
  gunMetalMat: THREE.Material,
  ammoBoxMat: THREE.Material,
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.44), gunMetalMat);
  receiver.castShadow = true;
  g.add(receiver);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.78, 8), gunMetalMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -0.56);
  barrel.castShadow = true;
  g.add(barrel);

  const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.32, 8), gunMetalMat);
  shroud.rotation.x = Math.PI / 2;
  shroud.position.set(0, 0.02, -0.34);
  g.add(shroud);

  // Olive-drab side ammo box (direct homage to reference 1)
  const ammo = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.24), ammoBoxMat);
  ammo.position.set(0.16, -0.02, -0.04);
  g.add(ammo);

  g.scale.setScalar(scale);
  return g;
}

/**
 * Builds the hero Mad Max post-apocalyptic desert muscle/supercar interceptor
 * combining BOTH attached references:
 * - Spiked rusty front ram bumper, louvered windshield, tubular roll cage with red scuffs,
 *   side armor plates, roof & hood turrets, and oversized knobby tires (memo-ov-1)
 * - Low-slung wedge supercar hull, black flared rear fenders, twin angled rear aero fins,
 *   side exhaust pipes (wasteland-supercar-3d-model)
 * - Exposed hood V8 supercharger, rear spare tire, glowing brake lights, dual exhaust flames
 */
export function buildPlayerCar(textures: ProceduralTextureSet): PlayerCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Materials calibrated for distinct roughness/metalness contrast under sunset HDRI
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carArmorColor,
    bumpMap: textures.carArmorBump,
    bumpScale: 0.045,
    metalness: 0.58,
    roughness: 0.56,
  });

  const rustMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carRustPlateColor,
    metalness: 0.42,
    roughness: 0.84,
  });

  const darkFlareMat = new THREE.MeshStandardMaterial({
    color: 0x1b1918,
    metalness: 0.28,
    roughness: 0.82,
  });

  const cageMat = new THREE.MeshStandardMaterial({
    color: 0x4b423c,
    metalness: 0.68,
    roughness: 0.44,
  });

  const redScuffMat = new THREE.MeshStandardMaterial({
    color: 0xa62a20,
    metalness: 0.35,
    roughness: 0.66,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd6d2cc,
    metalness: 0.92,
    roughness: 0.2,
  });

  const gunMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2c2b29,
    metalness: 0.82,
    roughness: 0.34,
  });

  const ammoBoxMat = new THREE.MeshStandardMaterial({
    color: 0x4b5636,
    metalness: 0.25,
    roughness: 0.78,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.tireTreadColor,
    bumpMap: textures.tireTreadBump,
    bumpScale: 0.07,
    metalness: 0.05,
    roughness: 0.92,
  });

  const lugMat = new THREE.MeshStandardMaterial({
    color: 0x241e19,
    metalness: 0.04,
    roughness: 0.95,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x8d7252,
    metalness: 0.74,
    roughness: 0.38,
  });

  const boltMat = new THREE.MeshStandardMaterial({
    color: 0x3b3530,
    metalness: 0.84,
    roughness: 0.28,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x7a110d,
    emissive: 0xff2211,
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.1,
  });

  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d0,
    emissive: 0xffb347,
    emissiveIntensity: 2.2,
    roughness: 0.15,
    metalness: 0.1,
  });

  const meshGuardMat = new THREE.MeshStandardMaterial({
    color: 0x2b2926,
    metalness: 0.65,
    roughness: 0.6,
  });

  // 1. Primary sculpted wedge chassis (ExtrudeGeometry side profile along X, facing -Z)
  const hullShape = new THREE.Shape();
  // x in 2D shape becomes Z (later rotated so front is -Z)
  hullShape.moveTo(-2.32, 0.42); // Front lower chin
  hullShape.lineTo(-2.22, 0.92); // Low nose front
  hullShape.lineTo(-0.92, 1.06); // Long sculpted hood
  hullShape.lineTo(-0.18, 1.54); // Raked armored windshield
  hullShape.lineTo(0.86, 1.52); // Fastback roof
  hullShape.lineTo(1.78, 1.18); // Sloped rear deck
  hullShape.lineTo(2.3, 1.12); // Aggressive tail lip
  hullShape.lineTo(2.26, 0.48); // Rear diffuser base
  hullShape.lineTo(-2.32, 0.42);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.92,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  hullGeo.center();
  // Rotate so shape's +X -> +Z, meaning front (-2.32) points along -Z!
  hullGeo.rotateY(-Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, armorMat);
  hull.position.set(0, 0.96, 0.04);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyGroup.add(hull);

  // Heavy lower skid chassis frame (sits above wheel axles)
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.24, 4.3), gunMetalMat);
  frame.position.set(0, 0.46, 0);
  frame.castShadow = true;
  bodyGroup.add(frame);

  // 2. Welded side armor door shield plates (matching reference 1)
  for (const side of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.58, 1.62), rustMat);
    plate.position.set(side * 1.06, 0.86, 0.08);
    plate.rotation.z = side * -0.05;
    plate.castShadow = true;
    bodyGroup.add(plate);

    // Side rocker exhaust pipes (matching reference 2)
    const sidePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.56, 10), cageMat);
    sidePipe.rotation.x = Math.PI / 2;
    sidePipe.position.set(side * 1.12, 0.48, 0.08);
    bodyGroup.add(sidePipe);

    // Black bolted rear wheel fender flares (both references!)
    const rearFlare = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 1.38), darkFlareMat);
    rearFlare.position.set(side * 1.16, 0.98, 1.42);
    rearFlare.rotation.z = side * -0.08;
    rearFlare.castShadow = true;
    bodyGroup.add(rearFlare);

    // Front wheel arch flare
    const frontFlare = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 1.24), darkFlareMat);
    frontFlare.position.set(side * 1.14, 0.98, -1.42);
    frontFlare.castShadow = true;
    bodyGroup.add(frontFlare);
  }

  // 3. Spiked rusty front ram bumper (signature from reference 1!)
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.46, 0.36), rustMat);
  bumper.position.set(0, 0.62, -2.38);
  bumper.castShadow = true;
  bodyGroup.add(bumper);

  // Lower plow splitter lip
  const plowLip = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, 0.5), gunMetalMat);
  plowLip.position.set(0, 0.38, -2.44);
  plowLip.rotation.x = 0.12;
  bodyGroup.add(plowLip);

  // Array of welded front ram spikes
  const spikeGeo = new THREE.ConeGeometry(0.052, 0.24, 6);
  spikeGeo.rotateX(-Math.PI / 2);
  for (let row = 0; row < 2; row++) {
    for (let col = -4; col <= 4; col++) {
      const spike = new THREE.Mesh(spikeGeo, chromeMat);
      spike.position.set(col * 0.24, 0.52 + row * 0.18, -2.62);
      bodyGroup.add(spike);
    }
  }

  // 4. Quad recessed amber headlights + feathered volumetric night 3D headlight beams
  const headLightBeams = new THREE.Group();
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xffdfa0) },
      uIntensity: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        // ConeGeometry uv.y = 1 at apex (lens), 0 at far open base
        float lenFade = smoothstep(0.0, 0.78, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float edgeFade = pow(max(0.0, dot(normalize(vNormalView), normalize(vViewDir))), 1.7);
        float alpha = lenFade * edgeFade * uIntensity * 0.42;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
  for (const side of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.18), gunMetalMat);
    housing.position.set(side * 0.72, 0.88, -2.2);
    bodyGroup.add(housing);
    for (const inner of [-0.11, 0.11]) {
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 10), headLightMat);
      bulb.rotation.x = Math.PI / 2;
      bulb.position.set(side * 0.72 + inner, 0.88, -2.28);
      bodyGroup.add(bulb);
    }

    // Smoothly feathered volumetric halogen beam sweeping slightly downward onto the road
    // With rotX = +PI/2 - 0.045: apex (0, +11, 0) lands at lens z=-2.2, y=0.88; wide base fades downrange at z=-24.2
    const beamCone = new THREE.Mesh(new THREE.ConeGeometry(2.15, 22, 20, 1, true), beamMat);
    beamCone.rotation.x = Math.PI / 2 - 0.045;
    beamCone.position.set(side * 0.72, 0.39, -13.2);
    headLightBeams.add(beamCone);
  }
  headLightBeams.visible = false;
  bodyGroup.add(headLightBeams);

  const headLightSpot = new THREE.SpotLight(0xffe7b3, 0, 88, Math.PI * 0.30, 0.58, 1.05);
  headLightSpot.position.set(0, 1.15, -2.2);
  headLightSpot.target.position.set(0, -0.5, -30);
  bodyGroup.add(headLightSpot);
  bodyGroup.add(headLightSpot.target);

  // 5. Exposed V8 supercharger blower & hood scoop
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.82), gunMetalMat);
  engineBlock.position.set(0, 1.08, -1.28);
  bodyGroup.add(engineBlock);

  const blowerBody = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.28, 0.62), chromeMat);
  blowerBody.position.set(0, 1.28, -1.26);
  blowerBody.castShadow = true;
  bodyGroup.add(blowerBody);

  const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.48), gunMetalMat);
  scoop.position.set(0, 1.48, -1.24);
  bodyGroup.add(scoop);

  // Triple red butterfly throttle valves on supercharger front
  for (const bx of [-0.13, 0, 0.13]) {
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.05, 10), redScuffMat);
    valve.rotation.x = Math.PI / 2;
    valve.position.set(bx, 1.48, -1.49);
    bodyGroup.add(valve);
  }
  // Blower belt pulley
  const pulley = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), chromeMat);
  pulley.rotation.x = Math.PI / 2;
  pulley.position.set(0, 1.26, -1.6);
  bodyGroup.add(pulley);

  // 6. Slatted louvered armored windshield + side window guards
  const louverGeo = new THREE.BoxGeometry(1.74, 0.032, 0.09);
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const louver = new THREE.Mesh(louverGeo, meshGuardMat);
    louver.position.set(0, 1.06 + t * 0.44, -0.84 + t * 0.62);
    louver.rotation.x = 0.26;
    bodyGroup.add(louver);
  }
  for (const side of [-1, 1]) {
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.96), meshGuardMat);
    sideGlass.position.set(side * 0.98, 1.28, 0.28);
    sideGlass.rotation.z = side * 0.18;
    bodyGroup.add(sideGlass);
  }

  // 7. External tubular roll cage wrapping over hood, cabin roof & rear deck (with red scuffs!)
  const buildTube = (pts: THREE.Vector3[], radius: number, mat: THREE.Material) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 18, radius, 6, false);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    bodyGroup.add(mesh);
  };

  for (const side of [-1, 1]) {
    // Hood-to-roof-to-tail main exo-cage rails
    buildTube(
      [
        new THREE.Vector3(side * 0.72, 0.88, -2.14),
        new THREE.Vector3(side * 0.82, 1.22, -1.68),
        new THREE.Vector3(side * 0.92, 1.18, -0.9),
        new THREE.Vector3(side * 0.88, 1.68, -0.14),
        new THREE.Vector3(side * 0.88, 1.72, 0.86),
        new THREE.Vector3(side * 0.96, 1.26, 2.02),
      ],
      0.046,
      cageMat,
    );
    // Red painted scuff accent sleeve on cage top (signature detail from ref 1!)
    const scuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.32, 8), redScuffMat);
    scuff.rotation.x = Math.PI / 2;
    scuff.position.set(side * 0.88, 1.7, 0.26);
    bodyGroup.add(scuff);
  }

  // Roof crossbars
  for (const z of [-0.14, 0.36, 0.86]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.78, 8), cageMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.7, z);
    bodyGroup.add(bar);
  }
  // Hood brush guard bar
  const hoodBar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 8), cageMat);
  hoodBar.rotation.z = Math.PI / 2;
  hoodBar.position.set(0, 1.22, -1.78);
  bodyGroup.add(hoodBar);

  // 8. Heavy turrets (roof-mounted + twin hood-mounted, homage to reference 1!)
  const roofPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.32, 8), rustMat);
  roofPedestal.position.set(0, 1.72, 0.16);
  bodyGroup.add(roofPedestal);
  const roofGun = makeTurret(gunMetalMat, ammoBoxMat, 1.15);
  roofGun.position.set(0, 1.92, 0.12);
  bodyGroup.add(roofGun);

  for (const side of [-1, 1]) {
    const hoodGun = makeTurret(gunMetalMat, ammoBoxMat, 0.84);
    hoodGun.position.set(side * 0.84, 1.28, -1.16);
    bodyGroup.add(hoodGun);
  }

  // 9. Twin angled rear aero wing / fins (homage to reference 2!)
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 1.05), rustMat);
    fin.position.set(side * 1.02, 1.46, 1.92);
    fin.rotation.z = side * -0.14;
    fin.rotation.x = 0.08;
    fin.castShadow = true;
    bodyGroup.add(fin);
  }
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.08, 0.38), armorMat);
  wingBlade.position.set(0, 1.66, 2.22);
  wingBlade.rotation.x = 0.18;
  wingBlade.castShadow = true;
  bodyGroup.add(wingBlade);

  // 10. Rear-mounted spare knobby tire angled on back deck
  const spareTire = makeOffroadWheel(0.46, 0.32, tireMat, rimMat, boltMat, lugMat);
  spareTire.rotation.y = Math.PI / 2;
  spareTire.rotation.x = -0.62;
  spareTire.position.set(0, 1.32, 1.56);
  bodyGroup.add(spareTire);

  // 11. Glowing rear brake / tail light bars
  const tailPanel = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.24, 0.12), gunMetalMat);
  tailPanel.position.set(0, 0.92, 2.34);
  bodyGroup.add(tailPanel);

  for (const side of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.06), brakeLightMat);
    bar.position.set(side * 0.62, 0.94, 2.41);
    bodyGroup.add(bar);
  }
  const centerBrake = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.06), brakeLightMat);
  centerBrake.position.set(0, 1.12, 2.38);
  bodyGroup.add(centerBrake);

  // 12. Dual rear exhaust stacks + animated multi-layered nitro flames!
  const flameGroups: THREE.Group[] = [];
  const rearExhaustOffsets: THREE.Vector3[] = [];
  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xff6b12,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: 0xffe89e,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const nitroBlueMat = new THREE.MeshBasicMaterial({
    color: 0x4cc9ff,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (const side of [-1, 1]) {
    const exPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.52, 12), chromeMat);
    exPipe.rotation.x = Math.PI / 2;
    exPipe.position.set(side * 0.56, 0.56, 2.38);
    bodyGroup.add(exPipe);

    const flameGroup = new THREE.Group();
    flameGroup.position.set(side * 0.56, 0.56, 2.66);

    const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.85, 10), outerFlameMat);
    outerCone.rotation.x = Math.PI / 2;
    outerCone.position.z = 0.88;
    flameGroup.add(outerCone);

    const midCone = new THREE.Mesh(new THREE.ConeGeometry(0.095, 1.32, 8), innerFlameMat);
    midCone.rotation.x = Math.PI / 2;
    midCone.position.z = 0.62;
    flameGroup.add(midCone);

    const coreCone = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.66, 8), nitroBlueMat);
    coreCone.rotation.x = Math.PI / 2;
    coreCone.position.z = 0.28;
    flameGroup.add(coreCone);

    flameGroup.visible = false;
    bodyGroup.add(flameGroup);
    flameGroups.push(flameGroup);
    rearExhaustOffsets.push(new THREE.Vector3(side * 0.56, 0.56, 2.68));
  }

  // 13. Four oversized knobby off-road wheels + steering pivots + coil springs
  const wheelCoords = [
    { x: -1.16, y: 0.56, z: -1.42, front: true, r: 0.56, w: 0.42 },
    { x: 1.16, y: 0.56, z: -1.42, front: true, r: 0.56, w: 0.42 },
    { x: -1.2, y: 0.62, z: 1.42, front: false, r: 0.62, w: 0.48 },
    { x: 1.2, y: 0.62, z: 1.42, front: false, r: 0.62, w: 0.48 },
  ];

  const frontWheelPivots: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];
  const wheelOffsets: THREE.Vector3[] = [];

  for (const wc of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wc.x, wc.y, wc.z);
    const wheelMesh = makeOffroadWheel(wc.r, wc.w, tireMat, rimMat, boltMat, lugMat);
    pivot.add(wheelMesh);
    root.add(pivot);

    if (wc.front) {
      frontWheelPivots.push(pivot);
    }
    wheelSpinGroups.push(wheelMesh);
    wheelOffsets.push(new THREE.Vector3(wc.x, 0.08, wc.z + 0.35));

    // Exposed coil spring suspension shock
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.54, 8), redScuffMat);
    shock.position.set(wc.x * 0.78, 0.78, wc.z);
    shock.rotation.z = wc.x < 0 ? -0.25 : 0.25;
    bodyGroup.add(shock);
  }

  // Soft radial contact shadow disc directly beneath the vehicle
  const shadowGeo = new THREE.PlaneGeometry(3.7, 6.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.shadowDisc,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.025, 0.06);
  root.add(contactShadow);

  return {
    root,
    bodyGroup,
    frontWheelPivots,
    wheelSpinGroups,
    brakeLightMat,
    headLightMat,
    headLightBeams,
    headLightSpot,
    flameGroups,
    rearExhaustOffsets,
    wheelOffsets,
    contactShadow,
    paintMaterials: [armorMat],
  };
}

function createHeadLightBeamRig(): { beams: THREE.Group; spot: THREE.SpotLight } {
  const beams = new THREE.Group();
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xffdfa0) },
      uIntensity: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float lenFade = smoothstep(0.0, 0.78, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float edgeFade = pow(max(0.0, dot(normalize(vNormalView), normalize(vViewDir))), 1.7);
        float alpha = lenFade * edgeFade * uIntensity * 0.42;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
  for (const side of [-1, 1]) {
    const beamCone = new THREE.Mesh(new THREE.ConeGeometry(2.15, 22, 20, 1, true), beamMat);
    beamCone.rotation.x = Math.PI / 2 - 0.045;
    beamCone.position.set(side * 0.7, 0.39, -13.2);
    beams.add(beamCone);
  }
  beams.visible = false;
  const spot = new THREE.SpotLight(0xffe7b3, 0, 88, Math.PI * 0.30, 0.58, 1.05);
  spot.position.set(0, 1.2, -2.1);
  spot.target.position.set(0, -0.5, -30);
  return { beams, spot };
}

function makeNitroFlameGroup(textures: ProceduralTextureSet): THREE.Group {
  const flameGroup = new THREE.Group();
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xff7b1f,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0x38d2ff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerGeo = new THREE.ConeGeometry(0.18, 1.5, 10);
  outerGeo.rotateX(Math.PI / 2);
  outerGeo.translate(0, 0, 0.72);
  const coreGeo = new THREE.ConeGeometry(0.095, 1.0, 10);
  coreGeo.rotateX(Math.PI / 2);
  coreGeo.translate(0, 0, 0.45);
  flameGroup.add(new THREE.Mesh(outerGeo, outerMat));
  flameGroup.add(new THREE.Mesh(coreGeo, coreMat));
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.flameSprite,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.set(0.65, 0.65, 1);
  halo.position.z = 0.2;
  flameGroup.add(halo);
  flameGroup.visible = false;
  return flameGroup;
}

/**
 * Vehicle 1: "Dune Buggy" — Lightweight desert sand rail with exposed tubular roll-cage,
 * rear-mounted exposed V-twin turbo engine, dual coil-over shocks, and giant rear knobby tires.
 */
function buildDuneBuggy(textures: ProceduralTextureSet): PlayerCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshStandardMaterial({
    color: 0xd97336,
    map: textures.carArmorColor,
    bumpMap: textures.carArmorBump,
    bumpScale: 0.03,
    metalness: 0.36,
    roughness: 0.62,
  });
  const cageMat = new THREE.MeshStandardMaterial({
    color: 0x2a2725,
    metalness: 0.76,
    roughness: 0.44,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdad5cd,
    metalness: 0.92,
    roughness: 0.18,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.tireTreadColor,
    bumpMap: textures.tireTreadBump,
    bumpScale: 0.075,
    roughness: 0.92,
  });
  const lugMat = new THREE.MeshStandardMaterial({ color: 0x241e19, roughness: 0.96 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc29e69, metalness: 0.76, roughness: 0.35 });
  const boltMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, metalness: 0.85, roughness: 0.28 });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x7a110d,
    emissive: 0xff2211,
    emissiveIntensity: 1.5,
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d0,
    emissive: 0xffb347,
    emissiveIntensity: 2.2,
  });

  // Low narrow tub floor & sloped nose hood
  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.34, 3.65), paintMat);
  tub.position.set(0, 0.56, 0.08);
  tub.castShadow = true;
  bodyGroup.add(tub);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.28, 1.35), paintMat);
  nose.position.set(0, 0.76, -1.48);
  nose.rotation.x = 0.2;
  nose.castShadow = true;
  bodyGroup.add(nose);

  // Side skid panels
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 2.05), paintMat);
    panel.position.set(side * 0.74, 0.76, -0.05);
    panel.rotation.z = side * -0.14;
    panel.castShadow = true;
    bodyGroup.add(panel);
  }

  // Exposed tubular roll cage arches
  const railGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 8);
  const addBar = (p1: THREE.Vector3, p2: THREE.Vector3, mat: THREE.Material = cageMat) => {
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const bar = new THREE.Mesh(railGeo, mat);
    bar.scale.set(1, dir.length(), 1);
    bar.position.copy(p1).addScaledVector(dir, 0.5);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    bar.castShadow = true;
    bodyGroup.add(bar);
  };
  for (const s of [-1, 1]) {
    addBar(new THREE.Vector3(s * 0.62, 0.85, -1.75), new THREE.Vector3(s * 0.56, 1.56, -0.45));
    addBar(new THREE.Vector3(s * 0.56, 1.56, -0.45), new THREE.Vector3(s * 0.56, 1.56, 0.72));
    addBar(new THREE.Vector3(s * 0.56, 1.56, 0.72), new THREE.Vector3(s * 0.68, 0.85, 1.85));
    addBar(new THREE.Vector3(s * 0.72, 0.62, -1.8), new THREE.Vector3(s * 0.72, 0.62, 1.75));
  }
  addBar(new THREE.Vector3(-0.56, 1.56, -0.45), new THREE.Vector3(0.56, 1.56, -0.45));
  addBar(new THREE.Vector3(-0.56, 1.56, 0.72), new THREE.Vector3(0.56, 1.56, 0.72));
  addBar(new THREE.Vector3(-0.62, 0.85, -1.75), new THREE.Vector3(0.62, 0.85, -1.75));

  // Exposed racing bucket seat inside open cockpit
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.24), cageMat);
  seat.position.set(0, 1.0, 0.35);
  seat.rotation.x = -0.22;
  bodyGroup.add(seat);

  // Rear-mounted exposed engine block & chrome headers
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.62, 0.95), chromeMat);
  engine.position.set(0, 0.96, 1.45);
  engine.castShadow = true;
  bodyGroup.add(engine);
  const intake = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.22, 0.52), paintMat);
  intake.position.set(0, 1.35, 1.42);
  bodyGroup.add(intake);

  // Roof twin rally lights + nose headlights
  for (const lx of [-0.3, 0.3]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.18, 10), cageMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(lx, 1.66, -0.45);
    bodyGroup.add(pod);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.09, 10), headLightMat);
    lens.position.set(lx, 1.66, -0.55);
    lens.rotation.y = Math.PI;
    bodyGroup.add(lens);
  }
  for (const lx of [-0.52, 0.52]) {
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.08), headLightMat);
    lens.position.set(lx, 0.68, -2.14);
    bodyGroup.add(lens);
  }

  // Rear taillight bar
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.14, 0.08), brakeLightMat);
  tailBar.position.set(0, 0.9, 1.98);
  bodyGroup.add(tailBar);

  // Rear exhaust pipes + flames
  const flameGroups: THREE.Group[] = [];
  const rearExhaustOffsets: THREE.Vector3[] = [];
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.95, 10), chromeMat);
    pipe.rotation.x = Math.PI / 2 - 0.18;
    pipe.position.set(side * 0.44, 1.12, 1.95);
    bodyGroup.add(pipe);
    const fg = makeNitroFlameGroup(textures);
    fg.position.set(side * 0.44, 1.16, 2.38);
    bodyGroup.add(fg);
    flameGroups.push(fg);
    rearExhaustOffsets.push(new THREE.Vector3(side * 0.44, 1.14, 2.38));
  }

  // Big rear sand tires & nimble narrower front wheels
  const wheelCoords = [
    { x: -1.18, y: 0.48, z: -1.52, front: true, r: 0.48, w: 0.34 },
    { x: 1.18, y: 0.48, z: -1.52, front: true, r: 0.48, w: 0.34 },
    { x: -1.28, y: 0.72, z: 1.48, front: false, r: 0.72, w: 0.56 },
    { x: 1.28, y: 0.72, z: 1.48, front: false, r: 0.72, w: 0.56 },
  ];
  const frontWheelPivots: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];
  const wheelOffsets: THREE.Vector3[] = [];
  for (const wc of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wc.x, wc.y, wc.z);
    const wheelMesh = makeOffroadWheel(wc.r, wc.w, tireMat, rimMat, boltMat, lugMat);
    pivot.add(wheelMesh);
    root.add(pivot);
    if (wc.front) frontWheelPivots.push(pivot);
    wheelSpinGroups.push(wheelMesh);
    wheelOffsets.push(new THREE.Vector3(wc.x, 0.08, wc.z + 0.32));
    // Long-travel coil shock strut
    addBar(
      new THREE.Vector3(wc.x * 0.85, wc.y, wc.z),
      new THREE.Vector3(wc.x * 0.54, wc.front ? 0.92 : 1.38, wc.z * 0.9),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.5, roughness: 0.35 }),
    );
  }

  const { beams: headLightBeams, spot: headLightSpot } = createHeadLightBeamRig();
  bodyGroup.add(headLightBeams);
  bodyGroup.add(headLightSpot);
  bodyGroup.add(headLightSpot.target);

  const shadowGeo = new THREE.PlaneGeometry(3.4, 5.6);
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: textures.shadowDisc,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    }),
  );
  contactShadow.position.set(0, 0.025, 0.05);
  root.add(contactShadow);

  return {
    root,
    bodyGroup,
    frontWheelPivots,
    wheelSpinGroups,
    brakeLightMat,
    headLightMat,
    headLightBeams,
    headLightSpot,
    flameGroups,
    rearExhaustOffsets,
    wheelOffsets,
    contactShadow,
    paintMaterials: [paintMat],
  };
}

/**
 * Vehicle 3: "Sand Crusher" — Heavy armored off-road pickup truck with bullbar, roof floodlights,
 * cargo rack with fuel barrels, twin vertical smokestacks, and lifted monster knobby tires.
 */
function buildSandCrusher(textures: ProceduralTextureSet): PlayerCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshStandardMaterial({
    color: 0xd97336,
    map: textures.carArmorColor,
    bumpMap: textures.carArmorBump,
    bumpScale: 0.05,
    metalness: 0.42,
    roughness: 0.62,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x262422,
    metalness: 0.8,
    roughness: 0.46,
  });
  const rustMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carRustPlateColor,
    metalness: 0.45,
    roughness: 0.82,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd6d2cc,
    metalness: 0.9,
    roughness: 0.22,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.tireTreadColor,
    bumpMap: textures.tireTreadBump,
    bumpScale: 0.08,
    roughness: 0.94,
  });
  const lugMat = new THREE.MeshStandardMaterial({ color: 0x241e19, roughness: 0.96 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x84725a, metalness: 0.72, roughness: 0.42 });
  const boltMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, metalness: 0.84, roughness: 0.28 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    metalness: 0.88,
    roughness: 0.16,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x7a110d,
    emissive: 0xff2211,
    emissiveIntensity: 1.5,
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d0,
    emissive: 0xffb347,
    emissiveIntensity: 2.2,
  });

  // Heavy lifted frame chassis
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 5.1), steelMat);
  frame.position.set(0, 0.74, 0.05);
  frame.castShadow = true;
  bodyGroup.add(frame);

  // Armored engine hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.72, 1.9), paintMat);
  hood.position.set(0, 1.24, -1.42);
  hood.castShadow = true;
  bodyGroup.add(hood);

  // Tall armored pickup cab
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.18, 1.18, 1.8), paintMat);
  cab.position.set(0, 1.66, -0.02);
  cab.castShadow = true;
  bodyGroup.add(cab);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.56, 0.12), glassMat);
  windshield.position.set(0, 1.84, -0.92);
  windshield.rotation.x = -0.18;
  bodyGroup.add(windshield);

  // Reinforced windshield armor grate bars
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.06), steelMat);
    bar.position.set(i * 0.28, 1.84, -0.99);
    bar.rotation.x = -0.18;
    bodyGroup.add(bar);
  }

  // Heavy rear pickup cargo bed with side walls
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.34, 2.05), rustMat);
  bedFloor.position.set(0, 1.06, 1.68);
  bodyGroup.add(bedFloor);
  for (const s of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.74, 2.05), paintMat);
    sideWall.position.set(s * 1.02, 1.38, 1.68);
    sideWall.castShadow = true;
    bodyGroup.add(sideWall);
  }
  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.74, 0.18), paintMat);
  tailgate.position.set(0, 1.38, 2.66);
  tailgate.castShadow = true;
  bodyGroup.add(tailgate);

  // Cargo drums strapped inside the bed
  const drumMat = new THREE.MeshStandardMaterial({ color: 0xb9411b, roughness: 0.76, metalness: 0.32 });
  for (const dx of [-0.46, 0.46]) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.92, 12), drumMat);
    drum.position.set(dx, 1.64, 1.56);
    drum.castShadow = true;
    bodyGroup.add(drum);
  }

  // Massive spiked steel front bullbar bumper
  const bullbar = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.62, 0.42), steelMat);
  bullbar.position.set(0, 1.04, -2.56);
  bullbar.castShadow = true;
  bodyGroup.add(bullbar);
  for (let i = -3; i <= 3; i++) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.86, 0.14), chromeMat);
    tooth.position.set(i * 0.34, 1.12, -2.74);
    bodyGroup.add(tooth);
  }

  // Roof floodlight bar (4 warm lights)
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.14, 0.18), steelMat);
  lightBar.position.set(0, 2.34, -0.58);
  bodyGroup.add(lightBar);
  for (let i = -1.5; i <= 1.5; i += 1) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.12), headLightMat);
    lamp.position.set(i * 0.44, 2.34, -0.68);
    bodyGroup.add(lamp);
  }

  // Front grille headlights & rear glowing taillights
  for (const sx of [-0.76, 0.76]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.12), headLightMat);
    hl.position.set(sx, 1.32, -2.4);
    bodyGroup.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.1), brakeLightMat);
    tl.position.set(sx, 1.38, 2.76);
    bodyGroup.add(tl);
  }

  // Twin vertical chrome smokestacks behind cab with rear nitro jet pipes!
  const flameGroups: THREE.Group[] = [];
  const rearExhaustOffsets: THREE.Vector3[] = [];
  for (const s of [-1, 1]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 1.75, 10), chromeMat);
    stack.position.set(s * 0.94, 1.88, 0.88);
    stack.castShadow = true;
    bodyGroup.add(stack);

    const rearPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.55, 10), chromeMat);
    rearPipe.rotation.x = Math.PI / 2;
    rearPipe.position.set(s * 0.68, 0.78, 2.65);
    bodyGroup.add(rearPipe);

    const fg = makeNitroFlameGroup(textures);
    fg.position.set(s * 0.68, 0.78, 2.86);
    fg.scale.setScalar(1.3);
    bodyGroup.add(fg);
    flameGroups.push(fg);
    rearExhaustOffsets.push(new THREE.Vector3(s * 0.68, 0.78, 2.86));
  }

  // Huge lifted monster-truck knobby off-road wheels
  const wheelCoords = [
    { x: -1.32, y: 0.74, z: -1.58, front: true, r: 0.74, w: 0.54 },
    { x: 1.32, y: 0.74, z: -1.58, front: true, r: 0.74, w: 0.54 },
    { x: -1.34, y: 0.76, z: 1.66, front: false, r: 0.76, w: 0.58 },
    { x: 1.34, y: 0.76, z: 1.66, front: false, r: 0.76, w: 0.58 },
  ];
  const frontWheelPivots: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];
  const wheelOffsets: THREE.Vector3[] = [];
  for (const wc of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wc.x, wc.y, wc.z);
    const wheelMesh = makeOffroadWheel(wc.r, wc.w, tireMat, rimMat, boltMat, lugMat);
    pivot.add(wheelMesh);
    root.add(pivot);
    if (wc.front) frontWheelPivots.push(pivot);
    wheelSpinGroups.push(wheelMesh);
    wheelOffsets.push(new THREE.Vector3(wc.x, 0.08, wc.z + 0.36));
  }

  const { beams: headLightBeams, spot: headLightSpot } = createHeadLightBeamRig();
  bodyGroup.add(headLightBeams);
  bodyGroup.add(headLightSpot);
  bodyGroup.add(headLightSpot.target);

  const shadowGeo = new THREE.PlaneGeometry(4.1, 6.8);
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: textures.shadowDisc,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    }),
  );
  contactShadow.position.set(0, 0.025, 0.06);
  root.add(contactShadow);

  return {
    root,
    bodyGroup,
    frontWheelPivots,
    wheelSpinGroups,
    brakeLightMat,
    headLightMat,
    headLightBeams,
    headLightSpot,
    flameGroups,
    rearExhaustOffsets,
    wheelOffsets,
    contactShadow,
    paintMaterials: [paintMat],
  };
}

export function buildVehicleRig(
  id: VehicleId,
  textures: ProceduralTextureSet,
): PlayerCarRig {
  if (id === 'buggy') return buildDuneBuggy(textures);
  if (id === 'crusher') return buildSandCrusher(textures);
  return buildPlayerCar(textures);
}

/**
 * Interactive 3D Desert Scrapyard Garage showcase stage placed under the selected car
 * during the Title/Garage screen. Includes a rotating steel turntable, rusted corrugated
 * hangar framing, overhead warm spotlights, stacked tires & oil drums.
 */
export function buildGarageStage(textures: ProceduralTextureSet): GarageStage {
  const root = new THREE.Group();

  const rustMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carRustPlateColor,
    metalness: 0.45,
    roughness: 0.8,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x262422,
    metalness: 0.78,
    roughness: 0.45,
  });
  const corrMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.corrugatedColor,
    metalness: 0.4,
    roughness: 0.78,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0x8f4d08,
    emissiveIntensity: 0.45,
    roughness: 0.5,
  });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffdea0 });

  // Heavy circular rotating steel turntable platform flush at y = 0
  const turntable = new THREE.Group();
  const deckMat = steelMat.clone();
  deckMat.polygonOffset = true;
  deckMat.polygonOffsetFactor = -3;
  deckMat.polygonOffsetUnits = -3;
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(4.35, 4.7, 0.24, 32), deckMat);
  deck.position.y = -0.1;
  deck.receiveShadow = true;
  turntable.add(deck);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.36, 0.085, 10, 48), hazardMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.015;
  turntable.add(rim);

  // Subtle cross steel alignment strips showing rotation clearly
  for (let i = 0; i < 4; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.02, 0.22), rustMat);
    strip.rotation.y = (i * Math.PI) / 4;
    strip.position.y = 0.012;
    turntable.add(strip);
  }
  root.add(turntable);

  // Open-air scrapyard hangar steel frame (pillars sit wide/behind so camera is NEVER blocked!)
  for (const sx of [-8.2, 8.2]) {
    const rearPillar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 5.8, 0.48), rustMat);
    rearPillar.position.set(sx, 2.9, 5.8);
    rearPillar.castShadow = true;
    root.add(rearPillar);

    const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 11.4), steelMat);
    sideBeam.position.set(sx, 5.75, 0.2);
    root.add(sideBeam);
  }
  // Left-side distant anchor pillar far outside camera sightline for grounded silhouette
  const farLeftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 5.8, 0.46), rustMat);
  farLeftPillar.position.set(-8.2, 2.9, -4.8);
  farLeftPillar.castShadow = true;
  root.add(farLeftPillar);

  for (const sz of [-1.8, 2.2, 5.8]) {
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(16.8, 0.36, 0.32), steelMat);
    crossBeam.position.set(0, 5.75, sz);
    root.add(crossBeam);
  }
  // Angled corrugated metal overhang awning on left/rear roof for industrial desert character
  const awning = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 11.4), corrMat);
  awning.position.set(-5.0, 6.05, 0.2);
  awning.rotation.z = 0.14;
  root.add(awning);

  // Hanging glowing overhead industrial spotlights
  for (const lx of [-2.4, 0, 2.4]) {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 0.28, 12), steelMat);
    housing.position.set(lx, 5.4, 0);
    root.add(housing);
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.26, 12), lampGlowMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(lx, 5.25, 0);
    root.add(bulb);
  }

  // Warm overhead hero spotlight + front-quarter fill so every vehicle paint swatch pops richly
  const spotlight = new THREE.SpotLight(0xffd796, 11.0, 28, Math.PI * 0.38, 0.52, 1.0);
  spotlight.position.set(1.2, 5.2, -1.8);
  spotlight.target.position.set(0, 0.85, 0);
  root.add(spotlight);
  root.add(spotlight.target);

  const fillLight = new THREE.PointLight(0xffe4bc, 4.4, 22, 1.2);
  fillLight.position.set(4.8, 2.6, -5.2);
  root.add(fillLight);

  // Garage dressing: oil drums & tire stack on opposite outer corners (never obstructing car!)
  const drumMat = new THREE.MeshStandardMaterial({ color: 0xa43f1c, roughness: 0.78, metalness: 0.3 });
  for (const [dx, dz] of [[-5.6, 3.2], [-4.8, 3.8], [5.8, 3.4]]) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.94, 12), drumMat);
    drum.position.set(dx, 0.47, dz);
    drum.castShadow = true;
    root.add(drum);
  }
  const tireGeo = new THREE.TorusGeometry(0.45, 0.18, 8, 14);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e1a17, roughness: 0.95 });
  for (let i = 0; i < 3; i++) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(-4.8, 0.18 + i * 0.32, -2.9);
    root.add(tire);
  }

  return { root, turntable, spotlight };
}

/**
 * Glowing scrapyard overhead directional fork sign indicating Surface vs Tunnel branches.
 */
export function buildForkSignMesh(tunnelSide: -1 | 1): THREE.Group {
  const g = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1b120b';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 116);

    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const leftText = tunnelSide === -1 ? '◄ TUNNEL' : '◄ SURFACE';
    const rightText = tunnelSide === 1 ? 'TUNNEL ►' : 'SURFACE ►';
    ctx.fillText(leftText, 122, 66);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('|', 256, 66);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(rightText, 390, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xd97706,
    emissiveMap: tex,
    emissiveIntensity: 0.72,
    roughness: 0.5,
  });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.85, metalness: 0.4 });
  for (const sx of [-9.4, 9.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.65, 8.4, 0.65), rustMat);
    post.position.set(sx, 4.2, 0);
    g.add(post);
  }
  const board = new THREE.Mesh(new THREE.BoxGeometry(13.2, 3.0, 0.35), signMat);
  board.position.set(0, 7.6, 0.25);
  g.add(board);
  return g;
}

/**
 * Deterministically displaces cylinder/rock vertices with sharp ridges and sandstone ledges
 * while blending sandy vertex colors near the base into darker rocky strata on cliff faces.
 */
function cragifyRockGeometry(
  geo: THREE.BufferGeometry,
  seed: number,
  amp: number,
  baseY: number,
  height: number,
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color(0xd69a5c);
  const cRock = new THREE.Color(0xa66136);
  const cCrest = new THREE.Color(0x7d4323);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const hNorm = Math.max(0, Math.min(1, (y - baseY) / Math.max(0.01, height)));
    const angle = Math.atan2(z, x);
    const r = Math.hypot(x, z);

    // Multi-octave ridged fracture + horizontal sedimentary shelf steps
    const ridgeA = 1 - Math.abs(Math.sin(angle * 3.0 + seed * 1.7 + hNorm * 3.1));
    const ridgeB = Math.sin(angle * 7.0 - hNorm * 6.5 + seed * 2.9) * 0.5 + 0.5;
    const strataStep = Math.sin(hNorm * Math.PI * 6.0 + seed * 0.8) * 0.14;
    const radialScale = r > 0.05 ? 1 + ((ridgeA * 0.65 + ridgeB * 0.35 - 0.45) * amp + strataStep * amp * 0.45) * (1 - hNorm * 0.25) : 1;

    x *= radialScale;
    z *= radialScale;
    if (hNorm > 0.82) {
      y += (ridgeB - 0.45) * amp * 1.1;
    } else if (hNorm > 0.08) {
      y += strataStep * 0.85;
    }
    pos.setXYZ(i, x, y, z);

    if (hNorm < 0.28) {
      tmp.copy(cSand).lerp(cRock, hNorm / 0.28);
    } else {
      tmp.copy(cRock).lerp(cCrest, (hNorm - 0.28) / 0.72);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

/**
 * Craggy desert canyon sandstone spire island positioned between split fork branches.
 */
export function buildCanyonDividerMesh(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rockStrataColor,
    bumpMap: textures.rockStrataBump,
    bumpScale: 0.38,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
  });

  const spireGeo = new THREE.CylinderGeometry(2.3, 5.4, 11.4, 12, 7);
  cragifyRockGeometry(spireGeo, 1.4, 0.42, -5.7, 11.4);
  const spire = new THREE.Mesh(spireGeo, rockMat);
  spire.position.set(0, 5.4, 0);
  spire.castShadow = true;
  spire.receiveShadow = true;
  g.add(spire);

  const ledgeGeo = new THREE.CylinderGeometry(1.6, 3.9, 7.6, 10, 5);
  cragifyRockGeometry(ledgeGeo, 4.1, 0.38, -3.8, 7.6);
  const ledge = new THREE.Mesh(ledgeGeo, rockMat);
  ledge.position.set(1.2, 3.4, 2.7);
  ledge.castShadow = true;
  g.add(ledge);

  // Sandy scree boulders nestled around base
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.5;
    const bGeo = new THREE.DodecahedronGeometry(0.95 + (i % 2) * 0.4, 0);
    const b = new THREE.Mesh(bGeo, rockMat);
    b.scale.set(1.3, 0.72, 1.1);
    b.position.set(Math.cos(a) * 4.4, 0.45, Math.sin(a) * 4.1);
    b.rotation.set(i * 0.4, i * 1.1, 0.2);
    g.add(b);
  }
  return g;
}

function sampleTunnelSplinePoint(
  forkStartWorldZ: number,
  local: number,
  tunnelSide: -1 | 1,
): { pos: THREE.Vector3; tangent: THREE.Vector3; right: THREE.Vector3; yaw: number; pitch: number } {
  const sampleAt = (loc: number): THREE.Vector3 => {
    const z = forkStartWorldZ - loc;
    const l = sampleRoadLayout(z);
    const x = tunnelSide === -1 ? l.leftCenterX : l.rightCenterX;
    const y = tunnelSide === -1 ? l.leftY : l.rightY;
    return new THREE.Vector3(x, y, z);
  };
  const pos = sampleAt(local);
  const prev = sampleAt(local - 0.6);
  const next = sampleAt(local + 0.6);
  const tangent = next.sub(prev).normalize();
  const right = new THREE.Vector3(tangent.x, 0, tangent.z)
    .normalize()
    .cross(new THREE.Vector3(0, 1, 0))
    .normalize();
  const yaw = Math.atan2(-tangent.x, -tangent.z);
  const pitch = Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z));
  return { pos, tangent, right, yaw, pitch };
}

/**
 * Helper to create an extruded vertical ribbon wall along a list of spline samples.
 */
function buildExtrudedWallRibbon(
  points: { pos: THREE.Vector3; right: THREE.Vector3 }[],
  lateralOffset: number,
  topOffsetFromRoad: (i: number) => number,
  bottomY: number,
  uScale: number,
  vScale: number,
): THREE.BufferGeometry {
  const segs = points.length - 1;
  const positions = new Float32Array((segs + 1) * 2 * 3);
  const uvs = new Float32Array((segs + 1) * 2 * 2);
  const indices: number[] = [];

  let dist = 0;
  for (let i = 0; i <= segs; i++) {
    if (i > 0) dist += points[i].pos.distanceTo(points[i - 1].pos);
    const p = points[i].pos;
    const r = points[i].right;
    const wx = p.x + r.x * lateralOffset;
    const wz = p.z + r.z * lateralOffset;
    const topY = topOffsetFromRoad(i);

    positions[i * 6] = wx;
    positions[i * 6 + 1] = bottomY;
    positions[i * 6 + 2] = wz;

    positions[i * 6 + 3] = wx;
    positions[i * 6 + 4] = topY;
    positions[i * 6 + 5] = wz;

    uvs[i * 4] = dist * uScale;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = dist * uScale;
    uvs[i * 4 + 3] = Math.max(1, topY - bottomY) * vScale;
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single continuous spline-extruded underground bunker tunnel with:
 * - Continuous curved floor/wall/vaulted-ceiling mesh following exact roadX(z) and roadY(z)
 * - Steel rib arches aligned to spline tangent with overhead amber lights attached as children
 * - Massive embedded concrete portal headwalls reaching deep underground (y = -15)
 * - Continuous concrete trench retaining walls along descending entrance & ascending exit ramps
 */
export function buildContinuousTunnel(
  forkStartWorldZ: number,
  tunnelSide: -1 | 1,
  textures: ProceduralTextureSet,
): THREE.Group {
  const group = new THREE.Group();
  const w = ROAD_CURVE.TUNNEL_INNER_HALF_WIDTH; // 7.2m inner half-width (wider than 5.8m road!)
  const wallH = 4.9;
  const roofH = 7.6;

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x524c44,
    map: textures.concreteColor,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.92,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const portalMat = new THREE.MeshStandardMaterial({
    color: 0x453e37,
    map: textures.concreteColor,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.9,
    metalness: 0.14,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: 0x262320,
    metalness: 0.72,
    roughness: 0.48,
  });
  const lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.84, 0.56).multiplyScalar(1.9) });
  const refMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.12).multiplyScalar(1.55) });
  const rustMat = new THREE.MeshStandardMaterial({
    color: 0x6f391c,
    map: textures.carRustPlateColor,
    normalMap: textures.carRustNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.82,
    metalness: 0.42,
  });

  // 1) Continuous spline-lofted vaulted bunker shell (covers TUNNEL_FLAT_START-6 .. TUNNEL_FLAT_END+6)
  const startLoc = ROAD_CURVE.TUNNEL_FLAT_START - 6;
  const endLoc = ROAD_CURVE.TUNNEL_FLAT_END + 6;
  const rings = 36;
  const tunnelSamples: ReturnType<typeof sampleTunnelSplinePoint>[] = [];
  for (let i = 0; i <= rings; i++) {
    const loc = startLoc + (i / rings) * (endLoc - startLoc);
    tunnelSamples.push(sampleTunnelSplinePoint(forkStartWorldZ, loc, tunnelSide));
  }

  // Inner vaulted profile: left floor -> left mid-wall -> left arch -> crown -> right arch -> right mid-wall -> right floor
  const profile: [number, number][] = [
    [-w, -0.25],
    [-w, wallH],
    [-w * 0.62, roofH - 0.55],
    [0, roofH],
    [w * 0.62, roofH - 0.55],
    [w, wallH],
    [w, -0.25],
  ];
  const profLen = profile.length;
  const shellPositions = new Float32Array((rings + 1) * profLen * 3);
  const shellUvs = new Float32Array((rings + 1) * profLen * 2);
  const shellIndices: number[] = [];

  let arcZ = 0;
  for (let i = 0; i <= rings; i++) {
    if (i > 0) arcZ += tunnelSamples[i].pos.distanceTo(tunnelSamples[i - 1].pos);
    const s = tunnelSamples[i];
    for (let j = 0; j < profLen; j++) {
      const [px, py] = profile[j];
      const vIdx = i * profLen + j;
      shellPositions[vIdx * 3] = s.pos.x + s.right.x * px;
      shellPositions[vIdx * 3 + 1] = s.pos.y + py;
      shellPositions[vIdx * 3 + 2] = s.pos.z + s.right.z * px;
      shellUvs[vIdx * 2] = j / (profLen - 1);
      shellUvs[vIdx * 2 + 1] = arcZ * 0.08;
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < profLen - 1; j++) {
      const a = i * profLen + j;
      const b = a + 1;
      const c = a + profLen;
      const d = c + 1;
      shellIndices.push(a, b, c, b, d, c);
    }
  }
  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute('position', new THREE.BufferAttribute(shellPositions, 3));
  shellGeo.setAttribute('uv', new THREE.BufferAttribute(shellUvs, 2));
  shellGeo.setIndex(shellIndices);
  shellGeo.computeVertexNormals();
  const shellMesh = new THREE.Mesh(shellGeo, concreteMat);
  shellMesh.receiveShadow = true;
  group.add(shellMesh);

  // 2) Structural steel archway ribs along exact spline with lights mounted DIRECTLY as child meshes
  for (let i = 1; i < rings; i += 3) {
    const s = tunnelSamples[i];
    const rib = new THREE.Group();
    rib.position.copy(s.pos);
    rib.rotation.set(s.pitch, s.yaw, 0, 'YXZ');

    for (const sx of [-w + 0.18, w - 0.18]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.36, wallH + 0.3, 0.56), ribMat);
      post.position.set(sx, wallH * 0.5, 0);
      rib.add(post);

      // Side glowing amber hazard reflector directly attached to rib post
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.32, 1.3), refMat);
      marker.position.set(sx + (sx < 0 ? 0.18 : -0.18), 1.45, 0);
      rib.add(marker);
    }

    // Angled vaulted steel rafters matching ceiling profile exactly
    const leftRafter = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.36, 0.56), ribMat);
    leftRafter.position.set(-w * 0.66, roofH - 0.85, 0);
    leftRafter.rotation.z = 0.42;
    rib.add(leftRafter);

    const rightRafter = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.36, 0.56), ribMat);
    rightRafter.position.set(w * 0.66, roofH - 0.85, 0);
    rightRafter.rotation.z = -0.42;
    rib.add(rightRafter);

    const crownBeam = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.38, 0.58), ribMat);
    crownBeam.position.set(0, roofH - 0.25, 0);
    rib.add(crownBeam);

    // Overhead glowing amber industrial LED light bar directly parented to crown beam!
    const lampHousing = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.85), ribMat);
    lampHousing.position.set(0, roofH - 0.46, 0);
    rib.add(lampHousing);

    const lampGlow = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.1, 0.56), lightMat);
    lampGlow.position.set(0, roofH - 0.54, 0);
    rib.add(lampGlow);

    group.add(rib);
  }

  // 3) Massive embedded entrance & exit portal headwalls extending down to y = -15
  for (const [isEntry, s] of [
    [true, tunnelSamples[0]],
    [false, tunnelSamples[rings]],
  ] as [boolean, ReturnType<typeof sampleTunnelSplinePoint>][]) {
    const portal = new THREE.Group();
    portal.position.set(s.pos.x, s.pos.y, s.pos.z);
    portal.rotation.y = s.yaw;

    // Deep massive side piers extending solidly from y = -15 (relative to 0) into the mountain rock face
    const pierDepth = 4.6;
    const pierHeight = 25.5;
    const pierBottomLocal = -15 - s.pos.y;
    for (const sx of [-w - 2.6, w + 2.6]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(5.2, pierHeight, pierDepth), portalMat);
      pier.position.set(sx, pierBottomLocal + pierHeight * 0.5, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      portal.add(pier);

      // Slanted retaining buttress wings flaring into desert rock walls
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 22.0, 9.5), portalMat);
      wing.position.set(sx + (sx < 0 ? -1.4 : 1.4), pierBottomLocal + 11.0, isEntry ? 5.6 : -5.6);
      wing.rotation.y = sx < 0 ? (isEntry ? 0.25 : -0.25) : isEntry ? -0.25 : 0.25;
      portal.add(wing);
    }

    // Thick upper concrete header lintel locking smoothly above the tunnel vault and burying into mountain
    const header = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 11.2, 6.2, pierDepth), portalMat);
    header.position.set(0, roofH + 2.8, 0);
    header.castShadow = true;
    portal.add(header);

    // Rusted steel hazard lip & glowing warning beacon stripe above entrance mouth
    const steelLip = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 2.6, 0.9, pierDepth + 0.55), rustMat);
    steelLip.position.set(0, roofH + 0.15, 0);
    portal.add(steelLip);

    const beaconStrip = new THREE.Mesh(new THREE.BoxGeometry(w * 1.4, 0.32, 0.25), refMat);
    beaconStrip.position.set(0, roofH + 0.15, isEntry ? pierDepth * 0.5 + 0.3 : -pierDepth * 0.5 - 0.3);
    portal.add(beaconStrip);

    group.add(portal);
  }

  // 4) Continuous concrete trench retaining walls along descending entrance & ascending exit ramps
  for (const [rStart, rEnd] of [
    [ROAD_CURVE.TUNNEL_START_LOCAL - 2, startLoc + 1],
    [endLoc - 1, ROAD_CURVE.TUNNEL_END_LOCAL + 2],
  ] as [number, number][]) {
    const rSegs = 20;
    const rPts: ReturnType<typeof sampleTunnelSplinePoint>[] = [];
    for (let i = 0; i <= rSegs; i++) {
      const loc = rStart + (i / rSegs) * (rEnd - rStart);
      rPts.push(sampleTunnelSplinePoint(forkStartWorldZ, loc, tunnelSide));
    }
    const wallTop = () => 1.35; // Rises cleanly 1.35m above desert ground level as concrete trench curb!
    for (const sideOffset of [-w, w]) {
      const wallGeo = buildExtrudedWallRibbon(rPts, sideOffset, wallTop, -15.0, 0.08, 0.1);
      const wallMesh = new THREE.Mesh(wallGeo, concreteMat);
      wallMesh.receiveShadow = true;
      group.add(wallMesh);

      // Thick top concrete coping rail along trench lip for clean silhouette from above
      for (let i = 0; i < rSegs; i += 2) {
        const p = rPts[i];
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 5.2), rustMat);
        rail.position.set(p.pos.x + p.right.x * sideOffset, 1.5, p.pos.z + p.right.z * sideOffset);
        rail.rotation.y = p.yaw;
        group.add(rail);
      }
    }
  }

  return group;
}

/**
 * Generates a massive, craggy sandstone canyon mountain burying the entire underground tunnel branch
 * with layered rock strata textures, sharp ridged cliff faces, and sandy dune base blending.
 */
export function buildTunnelMountain(
  forkStartWorldZ: number,
  tunnelSide: -1 | 1,
  textures: ProceduralTextureSet,
): THREE.Group {
  const group = new THREE.Group();
  const startLoc = ROAD_CURVE.TUNNEL_FLAT_START - 6;
  const endLoc = ROAD_CURVE.TUNNEL_FLAT_END + 6;
  const segsZ = 34;
  const segsX = 24;

  // innerDir points toward the parallel surface road divider (steep cliff slope so surface branch stays open!)
  // outerDir points away into the vast Sahara desert (wide craggy canyon massif!)
  const innerSpan = 10.8;
  const outerSpan = 58.0;
  const dirOuter = tunnelSide;

  const vertCount = (segsZ + 1) * (segsX + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const cSand = new THREE.Color(0xd99a59);
  const cMid = new THREE.Color(0xa96234);
  const cPeak = new THREE.Color(0x7c4020);
  const tmpC = new THREE.Color();

  for (let iz = 0; iz <= segsZ; iz++) {
    const uZ = iz / segsZ;
    const loc = startLoc + uZ * (endLoc - startLoc);
    const s = sampleTunnelSplinePoint(forkStartWorldZ, loc, tunnelSide);

    const zArch = Math.sin(Math.PI * uZ);
    const zEnvelope = 0.68 + 0.36 * Math.pow(zArch, 0.52);

    for (let ix = 0; ix <= segsX; ix++) {
      const uX = ix / segsX;
      const latOut = -innerSpan + uX * (innerSpan + outerSpan);
      const wx = s.pos.x + s.right.x * (latOut * dirOuter);
      const wz = s.pos.z + s.right.z * (latOut * dirOuter);

      let sideBlend = 1;
      if (latOut < 0) {
        const t = Math.max(0, 1 - Math.abs(latOut) / innerSpan);
        sideBlend = t * t * (3 - 2 * t);
      } else {
        const t = Math.max(0, 1 - latOut / outerSpan);
        sideBlend = Math.pow(t, 1.25);
      }

      // Multi-octave ridged sandstone fracture noise + terraced cliff shelves
      const r1 = 1 - Math.abs(Math.sin(wx * 0.085 + wz * 0.055));
      const r2 = 1 - Math.abs(Math.cos(wx * 0.17 - wz * 0.12));
      const crag = (r1 * 0.62 + r2 * 0.38 - 0.35) * 6.8;
      const rawH = sideBlend * (23.5 * zEnvelope + crag);
      const terraced = rawH > 4.0 ? Math.floor(rawH / 3.8) * 3.8 + (rawH % 3.8) * 0.45 : rawH;
      const overTunnel = Math.abs(latOut) <= ROAD_CURVE.TUNNEL_INNER_HALF_WIDTH + 2.8;

      let wy = -3.4 + terraced;
      if (overTunnel) {
        const minCover = s.pos.y + 8.8;
        wy = Math.max(wy, minCover);
      } else if (latOut < -innerSpan + 1.2) {
        wy = -1.4;
      } else if (latOut > outerSpan - 3.6) {
        wy = -1.9;
      }

      const vIdx = iz * (segsX + 1) + ix;
      positions[vIdx * 3] = wx;
      positions[vIdx * 3 + 1] = wy;
      positions[vIdx * 3 + 2] = wz;

      uvs[vIdx * 2] = (latOut + innerSpan) * 0.045;
      uvs[vIdx * 2 + 1] = wy * 0.095 + loc * 0.025;

      // Sandy dune blend near the base transitioning into darker rocky strata on steep upper faces
      const hNorm = Math.max(0, Math.min(1, (wy + 1.2) / 21.0));
      const strataMod = Math.sin(wy * 1.1 + wx * 0.08) * 0.08;
      const mix = Math.max(0, Math.min(1, hNorm + strataMod));
      if (mix < 0.34) {
        tmpC.copy(cSand).lerp(cMid, mix / 0.34);
      } else {
        tmpC.copy(cMid).lerp(cPeak, (mix - 0.34) / 0.66);
      }
      colors[vIdx * 3] = tmpC.r;
      colors[vIdx * 3 + 1] = tmpC.g;
      colors[vIdx * 3 + 2] = tmpC.b;
    }
  }

  for (let iz = 0; iz < segsZ; iz++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iz * (segsX + 1) + ix;
      const b = a + 1;
      const c = a + segsX + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rockStrataColor,
    bumpMap: textures.rockStrataBump,
    bumpScale: 0.45,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.02,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  return group;
}

export function buildObstacleMesh(kind: ObstacleKind, textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();

  const rustMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carRustPlateColor,
    metalness: 0.45,
    roughness: 0.82,
  });

  if (kind === 'ramp') {
    const width = 4.4;
    const length = 8.5;
    const height = 2.35;

    // Angled metal deck shape extruded along Z
    const shape = new THREE.Shape();
    shape.moveTo(-length / 2, 0);
    shape.lineTo(length / 2, 0);
    shape.lineTo(-length / 2, height);
    shape.closePath();

    const rampGeo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    rampGeo.translate(0, 0, -width / 2);
    // Rotate -PI/2 around Y (180 deg flip from +PI/2!) so:
    // low edge (+length/2, 0) faces player (+Z) flush on y=0,
    // and high launch lip (-length/2, height) sits at far end (-Z)!
    rampGeo.rotateY(-Math.PI / 2);
    const body = new THREE.Mesh(rampGeo, rustMat);
    body.position.y = 0;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Bright chevron top driving deck plate aligned flush with wedge slope
    const slopeLen = Math.hypot(length, height);
    const slopeAngle = Math.atan2(height, length);
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.rampColor,
      roughness: 0.62,
      metalness: 0.38,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(width - 0.16, 0.08, slopeLen), deckMat);
    deck.position.set(0, height * 0.5 + 0.04, 0);
    deck.rotation.x = slopeAngle;
    deck.receiveShadow = true;
    g.add(deck);

    // Side safety rail girders
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, slopeLen), rustMat);
      rail.position.set(side * (width * 0.5 - 0.08), height * 0.5 + 0.12, 0);
      rail.rotation.x = slopeAngle;
      g.add(rail);
    }

    // Contact shadow
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 1.1, length + 1.2),
      new THREE.MeshBasicMaterial({ map: textures.shadowDisc, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.02;
    g.add(sh);
    return g;
  }

  if (kind === 'barrel') {
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.barrelColor,
      metalness: 0.42,
      roughness: 0.64,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x3b2619,
      metalness: 0.65,
      roughness: 0.52,
    });

    const placements = [
      { x: -0.62, z: 0.15, tilt: 0 },
      { x: 0.58, z: -0.1, tilt: 0.05 },
      { x: 0.02, z: 0.25, y: 1.05, tilt: -0.06 },
    ];
    for (const p of placements) {
      const b = new THREE.Group();
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.12, 14), barrelMat);
      cyl.castShadow = true;
      b.add(cyl);
      for (const ry of [-0.46, 0, 0.46]) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.035, 6, 14), rimMat);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = ry;
        b.add(hoop);
      }
      b.position.set(p.x, (p.y ?? 0) + 0.56, p.z);
      b.rotation.z = p.tilt;
      g.add(b);
    }

    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.4),
      new THREE.MeshBasicMaterial({ map: textures.shadowDisc, transparent: true, opacity: 0.58, depthWrite: false }),
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.02;
    g.add(sh);
    return g;
  }

  // 'barricade' — Concrete Jersey barrier + welded steel X scrap + warning beam
  const concMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteColor,
    bumpMap: textures.concreteBump,
    bumpScale: 0.04,
    roughness: 0.9,
    metalness: 0.05,
  });
  const warnMat = new THREE.MeshStandardMaterial({
    color: 0xe89524,
    roughness: 0.6,
    metalness: 0.25,
  });

  const block = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.1, 0.9), concMat);
  block.position.y = 0.55;
  block.castShadow = true;
  block.receiveShadow = true;
  g.add(block);

  const base = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.34, 1.35), concMat);
  base.position.y = 0.17;
  g.add(base);

  const beam = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.26, 0.14), warnMat);
  beam.position.set(0, 1.18, 0.42);
  beam.rotation.z = 0.04;
  g.add(beam);

  for (const sx of [-1.45, 0, 1.45]) {
    const spike = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.68, 0.12), rustMat);
    spike.position.set(sx, 0.9, 0.15);
    spike.rotation.z = sx * 0.12;
    spike.castShadow = true;
    g.add(spike);
  }

  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.0, 2.8),
    new THREE.MeshBasicMaterial({ map: textures.shadowDisc, transparent: true, opacity: 0.62, depthWrite: false }),
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  g.add(sh);
  return g;
}

export function buildSceneryMesh(
  kind: SceneryKind,
  textures: ProceduralTextureSet,
  variant = 0,
): THREE.Group {
  const g = new THREE.Group();

  const corrMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.corrugatedColor,
    bumpMap: textures.corrugatedBump,
    bumpScale: 0.08,
    roughness: 0.78,
    metalness: 0.42,
  });

  const rustMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carRustPlateColor,
    roughness: 0.85,
    metalness: 0.45,
  });

  const concMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteColor,
    bumpMap: textures.concreteBump,
    bumpScale: 0.06,
    roughness: 0.92,
    metalness: 0.05,
  });

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x2c2420,
    roughness: 0.65,
    metalness: 0.62,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.woodPlankColor,
    bumpMap: textures.woodPlankBump,
    bumpScale: 0.07,
    roughness: 0.92,
    metalness: 0.03,
  });

  const voidMat = new THREE.MeshBasicMaterial({ color: 0x0b0908 });

  if (kind === 'shack') {
    // Deep foundation concrete plinth anchored firmly into sloped desert dunes
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.8, 6.4), concMat);
    plinth.position.y = -0.6;
    plinth.receiveShadow = true;
    g.add(plinth);

    // Corrugated rusted sheet-metal core building
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.1, 5.4), corrMat);
    body.position.y = 2.25;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Corner vertical steel I-beams & bolted patch plates
    for (const sx of [-3.42, 3.42]) {
      for (const sz of [-2.72, 2.72]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.35, 0.24), darkMetal);
        beam.position.set(sx, 2.2, sz);
        g.add(beam);
      }
    }
    const patchA = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 0.12), rustMat);
    patchA.position.set(1.85, 3.1, 2.74);
    patchA.rotation.z = 0.06;
    g.add(patchA);
    const patchB = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 2.3), rustMat);
    patchB.position.set(-3.44, 1.6, -0.7);
    patchB.rotation.x = -0.05;
    g.add(patchB);

    // Angled overhanging corrugated roof with exposed timber rafters
    const roof = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.22, 7.1), rustMat);
    roof.position.set(0.15, 4.48, 0.1);
    roof.rotation.z = -0.14;
    roof.castShadow = true;
    g.add(roof);
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 4.2), corrMat);
    roofCap.position.set(-1.3, 4.78, 0.4);
    roofCap.rotation.z = -0.13;
    g.add(roofCap);

    // Shadowed recessed doorway with timber jambs & heavy wooden lintel
    const doorVoid = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.65, 0.18), voidMat);
    doorVoid.position.set(-1.2, 1.52, 2.68);
    g.add(doorVoid);
    const doorL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8, 0.28), woodMat);
    doorL.position.set(-2.08, 1.52, 2.74);
    g.add(doorL);
    const doorR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8, 0.28), woodMat);
    doorR.position.set(-0.32, 1.52, 2.74);
    g.add(doorR);
    const doorTop = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.28, 0.34), woodMat);
    doorTop.position.set(-1.2, 2.94, 2.76);
    g.add(doorTop);

    // Front porch awning supported by rebar poles
    const awning = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.12, 2.2), corrMat);
    awning.position.set(-0.3, 3.25, 3.65);
    awning.rotation.x = 0.24;
    awning.castShadow = true;
    g.add(awning);
    for (const px of [-2.8, 2.2]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 3.1, 6), darkMetal);
      pole.position.set(px, 1.5, 4.55);
      pole.castShadow = true;
      g.add(pole);
    }

    // Broken boarded-up windows with dark interior voids & crooked wood planks
    for (const [wx, wy, wz, ry] of [
      [1.85, 2.15, 2.71, 0],
      [3.44, 2.4, 0.8, Math.PI / 2],
      [-3.44, 2.55, 0.9, -Math.PI / 2],
    ] as const) {
      const wGroup = new THREE.Group();
      wGroup.position.set(wx, wy, wz);
      wGroup.rotation.y = ry;
      wGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.25, 0.14), voidMat));
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 0.2), woodMat);
      frame.position.y = -0.64;
      wGroup.add(frame);
      const plank1 = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.22, 0.08), woodMat);
      plank1.position.set(0, 0.24, 0.09);
      plank1.rotation.z = 0.14;
      wGroup.add(plank1);
      const plank2 = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.2, 0.08), woodMat);
      plank2.position.set(0.06, -0.18, 0.11);
      plank2.rotation.z = -0.11;
      wGroup.add(plank2);
      g.add(wGroup);
    }

    // Lean-to side shed / scrap bay with angled rebar bracing
    const leanRoof = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.14, 4.4), rustMat);
    leanRoof.position.set(4.65, 2.65, -0.2);
    leanRoof.rotation.z = -0.34;
    leanRoof.castShadow = true;
    g.add(leanRoof);
    for (const lz of [-2.0, 1.6]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.35, 6), woodMat);
      leg.position.set(5.85, 1.15, lz);
      g.add(leg);
    }
    const leanBack = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.0, 0.12), woodMat);
    leanBack.position.set(4.6, 1.0, -2.25);
    leanBack.rotation.y = 0.04;
    g.add(leanBack);

    // Tall flanged stovepipe chimney with rain cap
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.4, 8), darkMetal);
    chimney.position.set(2.15, 5.5, -1.15);
    chimney.castShadow = true;
    g.add(chimney);
    const flueCap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.3, 8), rustMat);
    flueCap.position.set(2.15, 7.32, -1.15);
    g.add(flueCap);

    // Scrap barrels & leaning sheet panel outside
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.barrelColor,
      roughness: 0.72,
      metalness: 0.4,
    });
    const drum1 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 10), barrelMat);
    drum1.position.set(-2.9, 0.55, 3.55);
    g.add(drum1);
    const drum2 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 10), barrelMat);
    drum2.position.set(4.5, 0.55, 1.1);
    drum2.rotation.z = 0.08;
    g.add(drum2);

    return g;
  }

  if (kind === 'containers') {
    const mats = [
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.containerRedColor, roughness: 0.74, metalness: 0.38 }),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.containerOchreColor, roughness: 0.78, metalness: 0.32 }),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.containerSlateColor, roughness: 0.70, metalness: 0.44 }),
    ];
    const addContainerDetail = (cMesh: THREE.Mesh, w: number, h: number, d: number) => {
      for (const sx of [-w / 2, w / 2]) {
        for (const sz of [-d / 2, d / 2]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, h + 0.08, 0.18), darkMetal);
          post.position.set(sx, 0, sz);
          cMesh.add(post);
        }
      }
      for (const lx of [-0.55, 0.55]) {
        const lockBar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h - 0.3, 6), rustMat);
        lockBar.position.set(lx, 0, d / 2 + 0.06);
        cMesh.add(lockBar);
      }
      const patch = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.95, 1.9), rustMat);
      patch.position.set(0, 0.35, -1.2);
      cMesh.add(patch);
    };

    const cFoundation = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.6, 10.2), concMat);
    cFoundation.position.set(1.7, -0.78, 0.2);
    cFoundation.receiveShadow = true;
    g.add(cFoundation);

    const bottom = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.4, 9.2), mats[variant % 3]);
    bottom.position.y = 1.7;
    bottom.castShadow = true;
    bottom.receiveShadow = true;
    addContainerDetail(bottom, 3.2, 3.4, 9.2);
    g.add(bottom);

    const sideBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.4, 8.6), mats[(variant + 1) % 3]);
    sideBase.position.set(3.4, 1.7, 0.6);
    sideBase.castShadow = true;
    addContainerDetail(sideBase, 3.2, 3.4, 8.6);
    g.add(sideBase);

    const top = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.4, 9.0), mats[(variant + 2) % 3]);
    top.position.set(1.2, 5.1, -0.4);
    top.rotation.y = 0.24;
    top.castShadow = true;
    addContainerDetail(top, 3.2, 3.4, 9.0);
    g.add(top);

    // Leaning weathered wooden planks & scrap strut against container flank
    for (let i = 0; i < 3; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 0.1), woodMat);
      plank.position.set(-2.1 + i * 0.12, 1.35, 1.4 + i * 0.55);
      plank.rotation.z = -0.34 - i * 0.04;
      g.add(plank);
    }

    return g;
  }

  if (kind === 'ruins') {
    // Deep broken concrete slab foundation anchored solidly into dune slopes
    const base = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.8, 7.6), concMat);
    base.position.set(0.2, -0.58, 1.8);
    base.receiveShadow = true;
    g.add(base);

    // Main wall broken into jagged stepped ruin piers around blown-out window voids
    const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.6, 1.1), concMat);
    wallLeft.position.set(-2.9, 2.8, 0);
    wallLeft.castShadow = true;
    wallLeft.receiveShadow = true;
    g.add(wallLeft);

    const wallMidLow = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.2, 1.1), concMat);
    wallMidLow.position.set(-0.1, 1.1, 0);
    wallMidLow.castShadow = true;
    g.add(wallMidLow);

    const wallMidTop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 1.1), concMat);
    wallMidTop.position.set(-0.1, 4.35, 0);
    wallMidTop.rotation.z = -0.04;
    g.add(wallMidTop);

    const wallRight = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.6, 1.1), concMat);
    wallRight.position.set(2.8, 2.3, 0);
    wallRight.castShadow = true;
    g.add(wallRight);

    // Dark recessed interior backing behind blown-out window opening
    const winVoid = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.65, 0.25), voidMat);
    winVoid.position.set(-0.1, 3.0, -0.42);
    g.add(winVoid);

    // Crossed weathered wood planks nailed across doorway/window breach
    for (const [ry, rz] of [
      [2.65, 0.18],
      [3.2, -0.22],
    ]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.24, 0.1), woodMat);
      plank.position.set(-0.1, ry, 0.58);
      plank.rotation.z = rz;
      g.add(plank);
    }

    // Perpendicular crumbling concrete side wall
    const wallB = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.9, 5.4), concMat);
    wallB.position.set(-3.65, 1.95, 2.6);
    wallB.castShadow = true;
    g.add(wallB);
    const wallBStep = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.1, 2.4), concMat);
    wallBStep.position.set(-3.65, 1.05, 5.6);
    g.add(wallBStep);

    // Collapsed concrete roof slab + bent rusted steel I-beam girder
    const slab = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.52, 3.6), concMat);
    slab.position.set(0.8, 1.05, 2.4);
    slab.rotation.x = 0.42;
    slab.rotation.z = -0.14;
    slab.castShadow = true;
    g.add(slab);

    const girder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 7.6), rustMat);
    girder.position.set(2.4, 2.4, 2.5);
    girder.rotation.x = 0.48;
    girder.rotation.y = -0.18;
    girder.castShadow = true;
    g.add(girder);

    // Exposed crooked rusted rebar rods jutting out of jagged concrete tops
    for (let i = 0; i < 8; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.4 + (i % 3) * 0.55, 6), rustMat);
      const bx = -3.4 + i * 1.02;
      const by = bx < -1.5 ? 5.95 : bx > 1.5 ? 4.95 : 5.1;
      bar.position.set(bx, by, (i % 2 === 0 ? 1 : -1) * 0.14);
      bar.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.22;
      bar.rotation.x = (i % 3 - 1) * 0.12;
      g.add(bar);
    }

    // Scattered rubble chunks on the sand
    for (let i = 0; i < 5; i++) {
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(0.9 + (i % 2) * 0.6, 0.45, 0.8), concMat);
      chunk.position.set(-2.0 + i * 1.4, 0.22, 4.6 + (i % 2) * 0.8);
      chunk.rotation.set(0.15 * i, 0.8 * i, 0.1);
      g.add(chunk);
    }

    return g;
  }

  if (kind === 'tires') {
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x26201b,
      roughness: 0.94,
      metalness: 0.05,
    });
    const tireGeo = new THREE.TorusGeometry(0.68, 0.28, 7, 14);
    const coords = [
      [0, 0.28, 0],
      [1.4, 0.28, 0.3],
      [-1.3, 0.28, 0.4],
      [0.4, 0.28, -1.25],
      [0.15, 0.84, 0.05],
      [1.2, 0.84, 0.1],
      [-0.85, 0.84, 0.25],
      [0.2, 1.4, 0.12],
      [0.85, 0.56, 1.45],
    ];
    for (const [x, y, z] of coords) {
      const t = new THREE.Mesh(tireGeo, tireMat);
      t.rotation.x = Math.PI / 2 + (x * 0.08);
      t.position.set(x, y, z);
      t.castShadow = true;
      g.add(t);
    }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.4, 6), rustMat);
    post.position.set(-0.6, 2.2, -0.5);
    post.rotation.z = 0.08;
    g.add(post);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.95, 0.1), rustMat);
    sign.position.set(-0.6, 3.85, -0.45);
    sign.rotation.z = -0.1;
    g.add(sign);
    return g;
  }

  if (kind === 'wreck') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.88, 4.8), rustMat);
    body.position.set(0, 0.54, 0);
    body.rotation.z = 0.14;
    body.rotation.y = (variant % 2 === 0 ? 1 : -1) * 0.35;
    body.castShadow = true;
    g.add(body);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 2.1), darkMetal);
    cabin.position.set(-0.08, 1.24, 0.12);
    cabin.rotation.z = 0.14;
    cabin.rotation.y = body.rotation.y;
    g.add(cabin);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.14, 1.5), corrMat);
    hood.position.set(0.25, 1.18, -1.45);
    hood.rotation.x = -0.42;
    g.add(hood);
    return g;
  }

  if (kind === 'arch') {
    // Tall dramatic wasteland highway gantry framing the sunset spawn vista!
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 14, 1.4), rustMat);
      leg.position.set(side * 12.6, 7, 0);
      leg.castShadow = true;
      g.add(leg);

      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.5, 0.45), darkMetal);
      brace.position.set(side * 10.6, 10.2, 0);
      brace.rotation.z = side * 0.48;
      g.add(brace);
    }
    const truss = new THREE.Mesh(new THREE.BoxGeometry(28, 1.5, 1.6), darkMetal);
    truss.position.set(0, 12.4, 0);
    truss.castShadow = true;
    g.add(truss);

    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gantrySign,
      roughness: 0.68,
      metalness: 0.28,
    });
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(15.2, 3.6, 0.45), signMat);
    signBoard.position.set(0, 13.35, 1.06);
    signBoard.rotation.z = -0.015;
    signBoard.castShadow = true;
    g.add(signBoard);

    return g;
  }

  // 'mesa' — craggy stratified Sahara sandstone rock canyon formation
  const mesaMat = new THREE.MeshStandardMaterial({
    color: variant % 2 === 0 ? 0xffffff : 0xf0d6be,
    map: textures.rockStrataColor,
    bumpMap: textures.rockStrataBump,
    bumpScale: 0.42,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.02,
    flatShading: true,
  });

  const baseGeo = new THREE.CylinderGeometry(8.2, 17.5, 19, 14, 7);
  cragifyRockGeometry(baseGeo, 2.3 + variant * 1.3, 0.44, -9.5, 19);
  const base = new THREE.Mesh(baseGeo, mesaMat);
  base.position.y = 8.4;
  base.rotation.y = variant * 0.7;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const capGeo = new THREE.CylinderGeometry(5.0, 9.6, 7.6, 12, 5);
  cragifyRockGeometry(capGeo, 5.7 + variant * 0.9, 0.36, -3.8, 7.6);
  const cap = new THREE.Mesh(capGeo, mesaMat);
  cap.position.set(2.2, 19.6, -1.4);
  cap.rotation.y = variant * 1.1;
  cap.castShadow = true;
  g.add(cap);

  const shoulderGeo = new THREE.CylinderGeometry(3.8, 8.6, 11.5, 10, 5);
  cragifyRockGeometry(shoulderGeo, 8.1 + variant * 0.6, 0.4, -5.75, 11.5);
  const shoulder = new THREE.Mesh(shoulderGeo, mesaMat);
  shoulder.position.set(-7.4, 5.2, 3.8);
  shoulder.rotation.y = variant * 0.4;
  g.add(shoulder);

  return g;
}

export interface InstancedPropSystem {
  root: THREE.Group;
  boulders: THREE.InstancedMesh;
  debris: THREE.InstancedMesh;
  tires: THREE.InstancedMesh;
  recycle: (carZ: number) => void;
  dispose: () => void;
}

/**
 * High-efficiency InstancedMesh scatter system rendering 280+ roadside boulders,
 * rusted scrap debris plates, and tires in only 3 GPU draw calls with zero runtime GC.
 */
export function buildRoadsideInstancedProps(textures: ProceduralTextureSet): InstancedPropSystem {
  const root = new THREE.Group();
  const Z_SPAN = 320;
  const BOULDER_COUNT = 140;
  const DEBRIS_COUNT = 80;
  const TIRE_COUNT = 60;

  const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xa86032,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
  });
  applySandFresnelSSS(rockMat);
  const boulders = new THREE.InstancedMesh(rockGeo, rockMat, BOULDER_COUNT);
  boulders.frustumCulled = false;

  const debrisGeo = new THREE.BoxGeometry(1.5, 0.14, 0.95);
  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carRustPlateColor,
    normalMap: textures.carRustNormal,
    roughness: 0.8,
    metalness: 0.45,
  });
  const debris = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_COUNT);
  debris.frustumCulled = false;

  const tireGeo = new THREE.TorusGeometry(0.46, 0.18, 7, 12);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x201b17,
    map: textures.tireTreadColor,
    bumpMap: textures.tireTreadBump,
    bumpScale: 0.08,
    roughness: 0.94,
  });
  const tires = new THREE.InstancedMesh(tireGeo, tireMat, TIRE_COUNT);
  tires.frustumCulled = false;

  interface Slot {
    side: -1 | 1;
    z: number;
    latOffset: number;
    scaleX: number;
    scaleY: number;
    scaleZ: number;
    rotX: number;
    rotY: number;
    rotZ: number;
    yOffset: number;
  }

  const makeSlots = (
    count: number,
    minOff: number,
    offRange: number,
    sMin: number,
    sRange: number,
    yOff: number,
    flatLay: boolean,
  ): Slot[] => {
    const arr: Slot[] = [];
    for (let i = 0; i < count; i++) {
      const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
      arr.push({
        side,
        z: 28 - (i / count) * Z_SPAN - Math.random() * 4,
        latOffset: minOff + Math.random() * offRange,
        scaleX: sMin + Math.random() * sRange,
        scaleY: sMin + Math.random() * sRange * 0.72,
        scaleZ: sMin + Math.random() * sRange,
        rotX: flatLay ? Math.PI / 2 : (Math.random() - 0.5) * 0.35,
        rotY: Math.random() * Math.PI * 2,
        rotZ: (Math.random() - 0.5) * 0.25,
        yOffset: yOff,
      });
    }
    return arr;
  };

  const bSlots = makeSlots(BOULDER_COUNT, 15, 42, 0.55, 2.2, 0.32, false);
  const dSlots = makeSlots(DEBRIS_COUNT, 11.5, 20, 0.75, 1.4, 0.08, false);
  const tSlots = makeSlots(TIRE_COUNT, 12.2, 16, 0.9, 0.35, 0.18, true);

  const dummy = new THREE.Object3D();
  const applyGroup = (mesh: THREE.InstancedMesh, slots: Slot[], carZ: number, force: boolean) => {
    let dirty = force;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      let moved = force;
      if (s.z > carZ + 38) {
        s.z -= Z_SPAN;
        moved = true;
      } else if (s.z < carZ - Z_SPAN + 38) {
        s.z += Z_SPAN;
        moved = true;
      }
      if (!moved) continue;
      dirty = true;
      const l = sampleRoadLayout(s.z);
      const baseX = l.forkActive
        ? s.side === -1
          ? l.leftCenterX - l.halfWidth
          : l.rightCenterX + l.halfWidth
        : l.centerX + s.side * l.halfWidth;
      dummy.position.set(baseX + s.side * s.latOffset, s.yOffset, s.z);
      dummy.rotation.set(s.rotX, s.rotY, s.rotZ);
      dummy.scale.set(s.scaleX, s.scaleY, s.scaleZ);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  applyGroup(boulders, bSlots, 0, true);
  applyGroup(debris, dSlots, 0, true);
  applyGroup(tires, tSlots, 0, true);

  root.add(boulders, debris, tires);

  return {
    root,
    boulders,
    debris,
    tires,
    recycle: (carZ: number) => {
      applyGroup(boulders, bSlots, carZ, false);
      applyGroup(debris, dSlots, carZ, false);
      applyGroup(tires, tSlots, carZ, false);
    },
    dispose: () => {
      rockGeo.dispose();
      rockMat.dispose();
      debrisGeo.dispose();
      debrisMat.dispose();
      tireGeo.dispose();
      tireMat.dispose();
    },
  };
}

