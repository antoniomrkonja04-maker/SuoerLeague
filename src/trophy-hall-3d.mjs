import * as THREE from 'three';
import { buildPrestigeBallonDorMesh } from './prestige-ballon-dor-mesh.mjs';

export const SUPPORTED_TROPHY_3D_TYPES = Object.freeze([
  'super-league',
  'knockout',
  'ballon-dor',
  'golden-boot',
  'golden-glove',
  'promotion',
  'top-assists',
  'most-improved-team',
]);

const TYPE_ALIASES = {
  'super-league': 'super-league',
  league: 'super-league',
  championship: 'super-league',
  champion: 'super-league',
  meister: 'super-league',
  knockout: 'knockout',
  ko: 'knockout',
  cup: 'knockout',
  pokal: 'knockout',
  henkelpott: 'knockout',
  'ballon-dor': 'ballon-dor',
  ballondor: 'ballon-dor',
  'best-player': 'ballon-dor',
  mvp: 'ballon-dor',
  'golden-boot': 'golden-boot',
  'top-scorer': 'golden-boot',
  scorer: 'golden-boot',
  'golden-glove': 'golden-glove',
  'clean-sheets': 'golden-glove',
  goalkeeper: 'golden-glove',
  promotion: 'promotion',
  aufstieg: 'promotion',
  'top-assists': 'top-assists',
  assists: 'top-assists',
  playmaker: 'top-assists',
  'most-improved-team': 'most-improved-team',
  'most-improved': 'most-improved-team',
};

export function normalizeTrophy3DType(type = 'super-league') {
  const key = String(type || 'super-league').trim().toLowerCase();
  return TYPE_ALIASES[key] || 'super-league';
}

function isBrowserDomAvailable() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function createMuseumEnvTexture(renderer) {
  if (!isBrowserDomAvailable()) return null;
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep obsidian-walnut museum interior backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#2a1d11');
  bg.addColorStop(0.22, '#141118');
  bg.addColorStop(0.54, '#080b14');
  bg.addColorStop(0.84, '#1a120b');
  bg.addColorStop(1, '#05060a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Warm museum ceiling LED softboxes & brass rim reflections
  const lights = [
    { x: width * 0.22, y: height * 0.18, r: 90, inner: 'rgba(255, 240, 194, 0.98)', mid: 'rgba(234, 179, 8, 0.42)' },
    { x: width * 0.52, y: height * 0.14, r: 105, inner: 'rgba(255, 248, 224, 0.96)', mid: 'rgba(250, 204, 21, 0.36)' },
    { x: width * 0.80, y: height * 0.22, r: 82, inner: 'rgba(255, 232, 170, 0.92)', mid: 'rgba(217, 119, 6, 0.32)' },
    { x: width * 0.12, y: height * 0.54, r: 70, inner: 'rgba(186, 220, 255, 0.55)', mid: 'rgba(56, 189, 248, 0.14)' },
    { x: width * 0.88, y: height * 0.56, r: 74, inner: 'rgba(255, 226, 150, 0.65)', mid: 'rgba(234, 179, 8, 0.18)' },
  ];

  for (const spot of lights) {
    const grad = ctx.createRadialGradient(spot.x, spot.y, 4, spot.x, spot.y, spot.r);
    grad.addColorStop(0, spot.inner);
    grad.addColorStop(0.38, spot.mid);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(spot.x - spot.r, spot.y - spot.r, spot.r * 2, spot.r * 2);
  }

  // Horizontal brushed-gold cabinet shelf reflection band
  const band = ctx.createLinearGradient(0, height * 0.46, 0, height * 0.54);
  band.addColorStop(0, 'rgba(255, 215, 100, 0)');
  band.addColorStop(0.5, 'rgba(255, 224, 130, 0.34)');
  band.addColorStop(1, 'rgba(255, 215, 100, 0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, height * 0.46, width, height * 0.08);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  if (renderer?.capabilities?.getMaxAnisotropy) {
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  }
  texture.needsUpdate = true;
  return texture;
}

function createMaterials(unlocked = true, envMap = null) {
  if (!unlocked) {
    const silhouetteMetal = new THREE.MeshPhysicalMaterial({
      color: 0x2c3445,
      emissive: 0x0b0f19,
      emissiveIntensity: 0.25,
      metalness: 0.68,
      roughness: 0.46,
      clearcoat: 0.24,
      clearcoatRoughness: 0.42,
      envMap,
      envMapIntensity: 0.9,
    });
    const silhouetteAccent = new THREE.MeshStandardMaterial({
      color: 0x4b5568,
      metalness: 0.72,
      roughness: 0.4,
      envMap,
      envMapIntensity: 1.0,
    });
    const silhouetteBase = new THREE.MeshStandardMaterial({
      color: 0x111520,
      metalness: 0.35,
      roughness: 0.62,
      envMap,
      envMapIntensity: 0.55,
    });
    const silhouetteDoubleSide = silhouetteMetal.clone();
    silhouetteDoubleSide.side = THREE.DoubleSide;
    return {
      gold: silhouetteMetal,
      brightGold: silhouetteAccent,
      silver: silhouetteMetal,
      bronze: silhouetteMetal,
      obsidian: silhouetteBase,
      seam: silhouetteBase,
      crystal: silhouetteAccent,
      prestigeSilver: silhouetteDoubleSide,
      prestigeDarkSilver: silhouetteBase,
      prestigeDiamond: silhouetteAccent,
      prestigePedestal: silhouetteBase,
    };
  }

  return {
    gold: new THREE.MeshPhysicalMaterial({
      color: 0xf4c430,
      emissive: 0x3b2400,
      emissiveIntensity: 0.14,
      metalness: 0.94,
      roughness: 0.18,
      clearcoat: 0.62,
      clearcoatRoughness: 0.16,
      envMap,
      envMapIntensity: 1.65,
    }),
    brightGold: new THREE.MeshPhysicalMaterial({
      color: 0xffe066,
      emissive: 0x523400,
      emissiveIntensity: 0.18,
      metalness: 0.96,
      roughness: 0.12,
      clearcoat: 0.78,
      clearcoatRoughness: 0.1,
      envMap,
      envMapIntensity: 1.85,
    }),
    silver: new THREE.MeshPhysicalMaterial({
      color: 0xe6eef8,
      emissive: 0x121926,
      emissiveIntensity: 0.12,
      metalness: 0.96,
      roughness: 0.14,
      clearcoat: 0.72,
      clearcoatRoughness: 0.12,
      envMap,
      envMapIntensity: 1.8,
    }),
    bronze: new THREE.MeshPhysicalMaterial({
      color: 0xd98a4a,
      emissive: 0x321604,
      emissiveIntensity: 0.14,
      metalness: 0.9,
      roughness: 0.22,
      clearcoat: 0.48,
      clearcoatRoughness: 0.2,
      envMap,
      envMapIntensity: 1.5,
    }),
    obsidian: new THREE.MeshPhysicalMaterial({
      color: 0x0b0f19,
      metalness: 0.42,
      roughness: 0.24,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      envMap,
      envMapIntensity: 1.15,
    }),
    seam: new THREE.MeshStandardMaterial({
      color: 0x452b05,
      metalness: 0.65,
      roughness: 0.42,
      envMap,
      envMapIntensity: 0.7,
    }),
    crystal: new THREE.MeshPhysicalMaterial({
      color: 0xfff3b0,
      emissive: 0x7c5800,
      emissiveIntensity: 0.24,
      metalness: 0.82,
      roughness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMap,
      envMapIntensity: 2.0,
    }),
    prestigeSilver: new THREE.MeshStandardMaterial({
      color: 0xdddddd,
      roughness: 0.22,
      metalness: 0.95,
      flatShading: false,
      side: THREE.DoubleSide,
      envMap,
      envMapIntensity: 1.35,
    }),
    prestigeDarkSilver: new THREE.MeshStandardMaterial({
      color: 0x888893,
      roughness: 0.35,
      metalness: 0.85,
      envMap,
      envMapIntensity: 1.05,
    }),
    prestigeDiamond: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xaaaaaa,
      emissiveIntensity: 0.95,
      roughness: 0.05,
      metalness: 0.95,
      envMap,
      envMapIntensity: 1.8,
    }),
    prestigePedestal: new THREE.MeshStandardMaterial({
      color: 0x0a0a0d,
      roughness: 0.7,
      metalness: 0.5,
      envMap,
      envMapIntensity: 0.75,
    }),
  };
}

function addPlinth(group, mats, { radiusBottom = 0.64, radiusTop = 0.52, height = 0.46, sides = 8, yBase = -1.26 } = {}) {
  const baseGeo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, sides);
  const baseMesh = new THREE.Mesh(baseGeo, mats.obsidian);
  baseMesh.position.y = yBase + height * 0.5;
  group.add(baseMesh);

  // Brass bottom trim ring
  const lowerTrim = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusBottom + 0.025, radiusBottom + 0.035, 0.055, sides),
    mats.gold,
  );
  lowerTrim.position.y = yBase + 0.03;
  group.add(lowerTrim);

  // Brass upper collar ring
  const upperTrim = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop + 0.02, radiusTop + 0.03, 0.06, sides),
    mats.brightGold,
  );
  upperTrim.position.y = yBase + height + 0.01;
  group.add(upperTrim);

  // Front engraved plaque
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(radiusTop * 0.92, height * 0.42, 0.05),
    mats.brightGold,
  );
  plaque.position.set(0, yBase + height * 0.52, radiusTop * 0.9);
  group.add(plaque);

  return yBase + height + 0.04;
}

function buildSuperLeagueCup(group, mats) {
  // Procedural Prestige Football Trophy: Platinum-Silver SuperCup with Renaissance spiral rills,
  // sweeping wing handles, stylized player reliefs, and sparkling diamond bands.
  const prestigeRoot = new THREE.Group();
  prestigeRoot.name = 'PrestigeSuperLeagueCup';
  prestigeRoot.scale.setScalar(0.275);

  const silverMaterial = mats.prestigeSilver;
  const darkSilverMaterial = mats.prestigeDarkSilver;
  const diamondMaterial = mats.prestigeDiamond;

  // Pedestal directly beneath the trophy
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(2.5, 2.7, 0.5, 64),
    mats.prestigePedestal,
  );
  pedestal.position.y = -0.25;
  prestigeRoot.add(pedestal);

  // A. Base & Chalice Body (LatheGeometry)
  const points = [
    new THREE.Vector2(1.8, 0),
    new THREE.Vector2(1.8, 0.2),
    new THREE.Vector2(1.7, 0.3),
    new THREE.Vector2(1.4, 0.5),
    new THREE.Vector2(1.3, 0.8),
    new THREE.Vector2(0.9, 1.2),
    new THREE.Vector2(0.65, 2.0),
    new THREE.Vector2(0.65, 2.5),
    new THREE.Vector2(0.9, 3.5),
    new THREE.Vector2(1.3, 4.5),
    new THREE.Vector2(1.8, 5.8),
    new THREE.Vector2(2.1, 7.2),
    new THREE.Vector2(2.4, 8.2),
  ];
  const baseGeometry = new THREE.LatheGeometry(points, 64);
  const trophyBody = new THREE.Mesh(baseGeometry, silverMaterial);
  prestigeRoot.add(trophyBody);

  // B. 48 Spiral Renaissance Rills along the chalice shaft
  const rillCount = 48;
  const rillsGroup = new THREE.Group();
  for (let i = 0; i < rillCount; i += 1) {
    const phi = (i / rillCount) * Math.PI * 2;
    const curvePoints = [];
    for (let y = 0; y <= 7.5; y += 0.15) {
      let r = 0;
      if (y < 0.8) r = 1.7 - (y * 0.5);
      else if (y < 2.2) r = 1.3 - ((y - 0.8) * 0.46);
      else if (y < 4.0) r = 0.65 + ((y - 2.2) * 0.28);
      else r = 1.15 + ((y - 4.0) * 0.35);

      const twist = y * 0.65;
      const theta = phi + twist;
      curvePoints.push(new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r));
    }
    const rillCurve = new THREE.CatmullRomCurve3(curvePoints);
    const rillGeo = new THREE.TubeGeometry(rillCurve, 40, 0.025, 6, false);
    const rillMesh = new THREE.Mesh(rillGeo, darkSilverMaterial);
    rillsGroup.add(rillMesh);
  }
  prestigeRoot.add(rillsGroup);

  // C. Sweeping Wing Handles with procedural mid-span thickening
  const createHandle = (side) => {
    const handlePoints = [
      new THREE.Vector3(0.7 * side, 1.8, 0),
      new THREE.Vector3(1.8 * side, 3.2, 0.2),
      new THREE.Vector3(2.5 * side, 5.0, 0.3),
      new THREE.Vector3(2.8 * side, 6.8, 0.2),
      new THREE.Vector3(2.3 * side, 7.6, 0),
      new THREE.Vector3(1.7 * side, 7.3, -0.1),
      new THREE.Vector3(1.8 * side, 6.5, -0.1),
    ];
    const handleCurve = new THREE.CatmullRomCurve3(handlePoints);
    const handleGeo = new THREE.TubeGeometry(handleCurve, 64, 0.16, 12, false);

    const pos = handleGeo.attributes.position;
    const norm = handleGeo.attributes.normal;
    for (let i = 0; i < pos.count; i += 1) {
      const t = i / pos.count;
      const factor = 0.5 + Math.sin(t * Math.PI) * 1.0;
      const nx = norm.getX(i);
      const ny = norm.getY(i);
      const nz = norm.getZ(i);
      pos.setXYZ(
        i,
        pos.getX(i) + nx * 0.08 * factor,
        pos.getY(i) + ny * 0.05 * factor,
        pos.getZ(i) + nz * 0.05 * factor,
      );
    }
    handleGeo.computeVertexNormals();
    return new THREE.Mesh(handleGeo, silverMaterial);
  };

  prestigeRoot.add(createHandle(-1));
  prestigeRoot.add(createHandle(1));

  // D. Stylized Athletic Relief Figures & Ball on the chalice front
  const reliefGroup = new THREE.Group();
  const createPlayerRelief = (posX, posY, posZ, rotY, scale) => {
    const playerGroup = new THREE.Group();
    playerGroup.position.set(posX, posY, posZ);
    playerGroup.rotation.y = rotY;
    playerGroup.scale.set(scale, scale, scale);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), darkSilverMaterial);
    head.position.y = 0.6;
    playerGroup.add(head);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.06, 0.5, 12), darkSilverMaterial);
    torso.position.y = 0.3;
    torso.rotation.z = 0.3;
    playerGroup.add(torso);

    const legLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), darkSilverMaterial);
    legLeft.position.set(-0.15, 0, 0);
    legLeft.rotation.z = 0.7;
    playerGroup.add(legLeft);

    const legRight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), darkSilverMaterial);
    legRight.position.set(0.15, -0.1, 0);
    legRight.rotation.z = -0.5;
    playerGroup.add(legRight);

    const armLeft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.05), darkSilverMaterial);
    armLeft.position.set(-0.25, 0.45, 0);
    armLeft.rotation.z = -0.8;
    playerGroup.add(armLeft);

    return playerGroup;
  };

  const player1 = createPlayerRelief(0.7, 5.0, 1.4, 0.3, 1.2);
  const player2 = createPlayerRelief(-0.5, 6.2, 1.5, -0.2, 1.1);
  player2.rotation.z = 0.6;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 16), silverMaterial);
  ball.position.set(0.3, 5.5, 1.6);

  reliefGroup.add(player1);
  reliefGroup.add(player2);
  reliefGroup.add(ball);
  prestigeRoot.add(reliefGroup);

  // E. Sparkling Diamond Bands (spiral band + base ring + asymmetric upper rim ring)
  const diamondsGroup = new THREE.Group();
  const spiralDiamondGeo = new THREE.OctahedronGeometry(0.035, 0);
  const ringDiamondGeo = new THREE.OctahedronGeometry(0.04, 0);

  const diamondCount = 140;
  for (let i = 0; i < diamondCount; i += 1) {
    const t = i / diamondCount;
    const y = t * 7.8;
    let r = 0;
    if (y < 0.8) r = 1.73 - (y * 0.5);
    else if (y < 2.2) r = 1.33 - ((y - 0.8) * 0.46);
    else if (y < 4.0) r = 0.68 + ((y - 2.2) * 0.28);
    else r = 1.18 + ((y - 4.0) * 0.35);

    const theta = (t * 6.0) + Math.PI;
    const dMesh = new THREE.Mesh(spiralDiamondGeo, diamondMaterial);
    dMesh.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
    diamondsGroup.add(dMesh);
  }

  const ringCountBase = 72;
  for (let i = 0; i < ringCountBase; i += 1) {
    const theta = (i / ringCountBase) * Math.PI * 2;
    const dMesh = new THREE.Mesh(ringDiamondGeo, diamondMaterial);
    dMesh.position.set(Math.cos(theta) * 1.52, 0.42, Math.sin(theta) * 1.52);
    diamondsGroup.add(dMesh);
  }

  const ringCountTop = 96;
  for (let i = 0; i < ringCountTop; i += 1) {
    const theta = (i / ringCountTop) * Math.PI * 2;
    const dMesh = new THREE.Mesh(ringDiamondGeo, diamondMaterial);
    const yOffset = Math.sin(theta * 2) * 0.15;
    dMesh.position.set(Math.cos(theta) * 2.45, 8.15 + yOffset, Math.sin(theta) * 2.45);
    diamondsGroup.add(dMesh);
  }

  prestigeRoot.add(diamondsGroup);
  group.add(prestigeRoot);
}

function buildKnockoutHenkelpott(group, mats) {
  const topY = addPlinth(group, mats, { radiusBottom: 0.62, radiusTop: 0.5, height: 0.42, sides: 32 });

  // Classic European "Henkelpott" silver-platinum amphora chalice
  const points = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.42, 0.02),
    new THREE.Vector2(0.28, 0.16),
    new THREE.Vector2(0.16, 0.38),
    new THREE.Vector2(0.22, 0.54),
    new THREE.Vector2(0.18, 0.72),
    new THREE.Vector2(0.36, 0.92),
    new THREE.Vector2(0.56, 1.34),
    new THREE.Vector2(0.52, 1.74),
    new THREE.Vector2(0.60, 1.92),
    new THREE.Vector2(0.53, 1.94),
    new THREE.Vector2(0.45, 1.72),
    new THREE.Vector2(0.46, 1.32),
    new THREE.Vector2(0.28, 0.96),
    new THREE.Vector2(0.01, 0.92),
  ];
  const amphora = new THREE.Mesh(new THREE.LatheGeometry(points, 48), mats.silver);
  amphora.position.y = topY;
  group.add(amphora);

  // Gold lip collar & decorative waist band
  const goldLip = new THREE.Mesh(new THREE.TorusGeometry(0.565, 0.036, 16, 48), mats.brightGold);
  goldLip.rotation.x = Math.PI / 2;
  goldLip.position.y = topY + 1.92;
  group.add(goldLip);

  const waistBand = new THREE.Mesh(new THREE.TorusGeometry(0.545, 0.03, 14, 48), mats.gold);
  waistBand.rotation.x = Math.PI / 2;
  waistBand.position.y = topY + 1.34;
  group.add(waistBand);

  // Iconic sweeping "Big Ears" handles on left & right
  for (const sign of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sign * 0.48, topY + 1.82, 0),
      new THREE.Vector3(sign * 0.88, topY + 1.94, 0),
      new THREE.Vector3(sign * 0.98, topY + 1.54, 0),
      new THREE.Vector3(sign * 0.84, topY + 1.12, 0),
      new THREE.Vector3(sign * 0.44, topY + 0.96, 0),
    ]);
    const handleGeo = new THREE.TubeGeometry(curve, 36, 0.056, 14, false);
    const handleMesh = new THREE.Mesh(handleGeo, mats.silver);
    group.add(handleMesh);

    const earAccent = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 14), mats.brightGold);
    earAccent.position.set(sign * 0.92, topY + 1.84, 0);
    group.add(earAccent);
  }
}

function buildBallonDor(group, unlocked = true) {
  // High-Poly 24K Gold Prestige Ballon d'Or: World Map & Renaissance Player Reliefs,
  // Spiral Fluting, Polished Black Onyx Neck & Faceted Diamond Pave Bands
  const { mesh, material } = buildPrestigeBallonDorMesh({ unlocked, scale: 0.46 });
  group.add(mesh);
  return material;
}

function buildGoldenBoot(group, mats) {
  const topY = addPlinth(group, mats, { radiusBottom: 0.68, radiusTop: 0.58, height: 0.42, sides: 8 });

  // Vertical support riser angled like a striker's pose
  const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.46, 16), mats.gold);
  riser.position.set(-0.08, topY + 0.2, 0);
  group.add(riser);

  const bootGroup = new THREE.Group();
  bootGroup.position.set(0.06, topY + 0.66, 0);
  bootGroup.rotation.z = 0.22;

  // Molded soleplate
  const sole = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.12, 0.44), mats.obsidian);
  sole.position.set(0.04, -0.18, 0);
  bootGroup.add(sole);

  // Toe box (sculpted rounded upper front)
  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 18), mats.brightGold);
  toe.scale.set(1.55, 0.78, 0.82);
  toe.position.set(0.32, 0.0, 0);
  bootGroup.add(toe);

  // Midfoot bridge
  const vamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.62, 20), mats.gold);
  vamp.rotation.z = Math.PI / 2;
  vamp.scale.set(0.86, 1.0, 0.84);
  vamp.position.set(0.04, 0.04, 0);
  bootGroup.add(vamp);

  // Heel counter & ankle collar
  const heel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.64, 22), mats.brightGold);
  heel.position.set(-0.34, 0.22, 0);
  heel.rotation.z = -0.14;
  bootGroup.add(heel);

  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 14, 28), mats.crystal);
  cuff.rotation.x = Math.PI / 2;
  cuff.rotation.y = -0.14;
  cuff.position.set(-0.39, 0.54, 0);
  bootGroup.add(cuff);

  // Metallic football cleats / studs along the sole
  const studPositions = [
    [-0.42, -0.28, -0.12],
    [-0.42, -0.28, 0.12],
    [-0.12, -0.28, -0.14],
    [-0.12, -0.28, 0.14],
    [0.24, -0.28, -0.13],
    [0.24, -0.28, 0.13],
    [0.48, -0.28, 0.0],
  ];
  for (const pos of studPositions) {
    const stud = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 10), mats.brightGold);
    stud.rotation.x = Math.PI;
    stud.position.set(...pos);
    bootGroup.add(stud);
  }

  // Dynamic speed stripes across side of boot
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.055, 0.46), mats.crystal);
  stripe.position.set(0.06, 0.06, 0);
  stripe.rotation.z = -0.2;
  bootGroup.add(stripe);

  group.add(bootGroup);
}

function buildGoldenGlove(group, mats) {
  const topY = addPlinth(group, mats, { radiusBottom: 0.62, radiusTop: 0.5, height: 0.44, sides: 8 });

  // Architectural goalkeeper column & heraldic shield backing
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.44, 16), mats.gold);
  column.position.y = topY + 0.22;
  group.add(column);

  // Heraldic golden backing shield
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(0, -0.62);
  shieldShape.quadraticCurveTo(0.56, -0.34, 0.58, 0.24);
  shieldShape.lineTo(0.54, 0.66);
  shieldShape.lineTo(0, 0.78);
  shieldShape.lineTo(-0.54, 0.66);
  shieldShape.lineTo(-0.58, 0.24);
  shieldShape.quadraticCurveTo(-0.56, -0.34, 0, -0.62);

  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.035,
    bevelSegments: 4,
  });
  shieldGeo.center();
  const shieldMesh = new THREE.Mesh(shieldGeo, mats.obsidian);
  shieldMesh.position.set(0, topY + 1.12, -0.12);
  group.add(shieldMesh);

  // Golden shield border halo
  const shieldRim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.032, 14, 48), mats.brightGold);
  shieldRim.scale.set(0.92, 1.08, 1);
  shieldRim.position.set(0, topY + 1.12, -0.06);
  group.add(shieldRim);

  // Sculptural goalkeeper glove in foreground
  const gloveGroup = new THREE.Group();
  gloveGroup.position.set(0, topY + 0.96, 0.1);

  // Wrist strap
  const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.18), mats.obsidian);
  wrist.position.set(0, -0.36, 0);
  gloveGroup.add(wrist);

  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.21), mats.brightGold);
  strap.position.set(0, -0.36, 0.01);
  gloveGroup.add(strap);

  // Sculpted palm
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.46, 0.16), mats.gold);
  palm.position.set(0, -0.02, 0);
  gloveGroup.add(palm);

  // 4 fingers
  const fingerSpecs = [
    { x: -0.18, h: 0.36, y: 0.36 },
    { x: -0.06, h: 0.46, y: 0.41 },
    { x: 0.06, h: 0.44, y: 0.40 },
    { x: 0.18, h: 0.34, y: 0.35 },
  ];
  for (const f of fingerSpecs) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, f.h - 0.1, 8, 14), mats.brightGold);
    finger.position.set(f.x, f.y, 0.01);
    gloveGroup.add(finger);
  }

  // Angled thumb
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.24, 8, 14), mats.brightGold);
  thumb.position.set(-0.31, 0.06, 0.03);
  thumb.rotation.z = 0.62;
  gloveGroup.add(thumb);

  group.add(gloveGroup);
}

function buildPromotionChevronTower(group, mats) {
  const topY = addPlinth(group, mats, { radiusBottom: 0.64, radiusTop: 0.52, height: 0.44, sides: 6 });

  // Central rising architectural obelisk
  const corePillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.22, 1.56, 6), mats.bronze);
  corePillar.position.y = topY + 0.78;
  group.add(corePillar);

  // 3 ascending chevron wings stacked upward
  const chevronLevels = [
    { y: topY + 0.42, scale: 1.0, mat: mats.bronze },
    { y: topY + 0.86, scale: 0.86, mat: mats.gold },
    { y: topY + 1.28, scale: 0.72, mat: mats.brightGold },
  ];

  for (const lvl of chevronLevels) {
    const wing = new THREE.Group();
    wing.position.y = lvl.y;
    wing.scale.setScalar(lvl.scale);

    for (const sign of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.16), lvl.mat);
      arm.position.set(sign * 0.24, 0.1, 0);
      arm.rotation.z = sign * -0.56;
      wing.add(arm);
    }
    const apex = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), mats.crystal);
    apex.position.set(0, 0.26, 0);
    wing.add(apex);
    group.add(wing);
  }

  // Crowning star crystal at summit
  const crownStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), mats.crystal);
  crownStar.position.y = topY + 1.76;
  group.add(crownStar);
}

function buildTopAssistsTrophy(group, mats) {
  const topY = addPlinth(group, mats, { radiusBottom: 0.6, radiusTop: 0.48, height: 0.42, sides: 12 });

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.24, 0.78, 24), mats.gold);
  stem.position.y = topY + 0.39;
  group.add(stem);

  // Twin sweeping orbital pass-arc rings around a luminous central playmaker orb
  const arcA = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.042, 16, 48), mats.brightGold);
  arcA.position.y = topY + 1.22;
  arcA.rotation.set(0.45, 0.2, 0.65);
  group.add(arcA);

  const arcB = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.036, 16, 48), mats.silver);
  arcB.position.y = topY + 1.22;
  arcB.rotation.set(-0.55, 0.6, -0.5);
  group.add(arcB);

  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 2), mats.crystal);
  orb.position.y = topY + 1.22;
  group.add(orb);
}

function buildMostImprovedTrophy(group, mats) {
  const topY = addPlinth(group, mats, { radiusBottom: 0.62, radiusTop: 0.5, height: 0.42, sides: 8 });

  // Ascending bar-graph / laurel column monument
  const bars = [
    { x: -0.26, h: 0.62, mat: mats.bronze },
    { x: 0.0, h: 1.02, mat: mats.gold },
    { x: 0.26, h: 1.46, mat: mats.brightGold },
  ];
  for (const bar of bars) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, bar.h, 0.18), bar.mat);
    col.position.set(bar.x, topY + bar.h * 0.5, 0);
    group.add(col);
  }

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.038, 16, 48), mats.gold);
  ring.position.y = topY + 0.94;
  ring.rotation.y = 0.22;
  group.add(ring);

  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), mats.crystal);
  star.position.set(0.26, topY + 1.66, 0);
  group.add(star);
}

/**
 * Builds a complete 3D procedural trophy sculpture group.
 * Safe to invoke in Node.js (no DOM / WebGL required).
 */
export function createTrophyMeshGroup(type = 'super-league', { unlocked = true, envMap = null } = {}) {
  const normalized = normalizeTrophy3DType(type);
  const group = new THREE.Group();
  group.name = `Trophy_${normalized}_${unlocked ? 'unlocked' : 'locked'}`;
  const mats = createMaterials(unlocked, envMap);

  let shaderMaterial = null;
  switch (normalized) {
    case 'knockout':
      buildKnockoutHenkelpott(group, mats);
      break;
    case 'ballon-dor':
      shaderMaterial = buildBallonDor(group, unlocked);
      break;
    case 'golden-boot':
      buildGoldenBoot(group, mats);
      break;
    case 'golden-glove':
      buildGoldenGlove(group, mats);
      break;
    case 'promotion':
      buildPromotionChevronTower(group, mats);
      break;
    case 'top-assists':
      buildTopAssistsTrophy(group, mats);
      break;
    case 'most-improved-team':
      buildMostImprovedTrophy(group, mats);
      break;
    case 'super-league':
    default:
      buildSuperLeagueCup(group, mats);
      break;
  }

  // Center vertically so every sculpture frames cleanly in both shelf and detail cameras
  const box = new THREE.Box3().setFromObject(group);
  const center = new THREE.Vector3();
  box.getCenter(center);
  group.position.set(-center.x, -center.y, -center.z);

  const wrapper = new THREE.Group();
  wrapper.name = `TrophyWrapper_${normalized}`;
  wrapper.userData.trophyType = normalized;
  wrapper.userData.unlocked = Boolean(unlocked);
  if (normalized === 'super-league' && unlocked) {
    wrapper.userData.diamondMaterial = mats.prestigeDiamond;
  }
  if (shaderMaterial) {
    wrapper.userData.shaderMaterial = shaderMaterial;
  }
  wrapper.add(group);
  return wrapper;
}

function disposeObjectTree(obj) {
  if (!obj) return;
  const geometries = new Set();
  const materials = new Set();
  obj.traverse((child) => {
    if (child.geometry) geometries.add(child.geometry);
    if (Array.isArray(child.material)) {
      child.material.forEach((m) => materials.add(m));
    } else if (child.material) {
      materials.add(child.material);
    }
  });
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
}

function createStudioLighting(scene, { unlocked = true, type = 'super-league' } = {}) {
  if (type === 'super-league') {
    // Crisp platinum & diamond gallery lighting matching the Prestige Cup look
    const ambient = new THREE.AmbientLight(unlocked ? 0x22222b : 0x161b26, unlocked ? 1.35 : 0.85);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(unlocked ? 0xf8fafc : 0x64748b, 0x0b0d14, unlocked ? 1.15 : 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(unlocked ? 0xffffff : 0x94a3b8, unlocked ? 3.5 : 1.9);
    keyLight.position.set(5, 10, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(unlocked ? 0xffffff : 0x60a5fa, unlocked ? 2.5 : 1.4);
    rimLight.position.set(-5, 5, -5);
    scene.add(rimLight);

    const fillPoint = new THREE.PointLight(unlocked ? 0xffffff : 0x64748b, unlocked ? 1.6 : 0.8, 18, 1.2);
    fillPoint.position.set(0, 3, 5);
    scene.add(fillPoint);
    return;
  }

  const hemi = new THREE.HemisphereLight(unlocked ? 0xfff0c4 : 0x64748b, 0x090d16, unlocked ? 1.35 : 0.72);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(unlocked ? 0xfff1c9 : 0x94a3b8, unlocked ? 3.8 : 1.9);
  keyLight.position.set(2.8, 4.4, 3.6);
  scene.add(keyLight);

  const warmSpot = new THREE.PointLight(unlocked ? 0xffc845 : 0x64748b, unlocked ? 5.2 : 1.6, 12, 1.4);
  warmSpot.position.set(-2.2, 2.2, 2.6);
  scene.add(warmSpot);

  const rimLight = new THREE.DirectionalLight(unlocked ? 0xfde68a : 0x60a5fa, unlocked ? 2.4 : 1.4);
  rimLight.position.set(-2.8, 1.6, -3.2);
  scene.add(rimLight);

  const underBounce = new THREE.PointLight(unlocked ? 0xd97706 : 0x1e293b, unlocked ? 1.8 : 0.6, 8, 1.5);
  underBounce.position.set(0.4, -2.0, 1.8);
  scene.add(underBounce);
}

function drawFallbackTrophy2D(canvas, type, unlocked) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const grad = ctx.createLinearGradient(cx - 40, h * 0.14, cx + 40, h * 0.84);
  if (unlocked) {
    if (type === 'knockout' || type === 'super-league') {
      grad.addColorStop(0, '#f8fafc');
      grad.addColorStop(0.5, '#cbd5e1');
      grad.addColorStop(1, '#64748b');
    } else if (type === 'promotion') {
      grad.addColorStop(0, '#fde68a');
      grad.addColorStop(0.5, '#d98a4a');
      grad.addColorStop(1, '#7c3f12');
    } else {
      grad.addColorStop(0, '#fff3b0');
      grad.addColorStop(0.48, '#eab308');
      grad.addColorStop(1, '#854d0e');
    }
  } else {
    grad.addColorStop(0, '#475569');
    grad.addColorStop(0.55, '#273043');
    grad.addColorStop(1, '#111827');
  }

  // Plinth
  ctx.fillStyle = unlocked ? '#111622' : '#0b0f18';
  ctx.beginPath();
  ctx.roundRect(cx - w * 0.22, h * 0.74, w * 0.44, h * 0.14, 6);
  ctx.fill();

  // Silhouette trophy body
  ctx.fillStyle = grad;
  ctx.beginPath();
  if (type === 'ballon-dor') {
    ctx.arc(cx, h * 0.42, Math.min(w, h) * 0.22, 0, Math.PI * 2);
  } else {
    ctx.moveTo(cx - w * 0.24, h * 0.22);
    ctx.lineTo(cx + w * 0.24, h * 0.22);
    ctx.quadraticCurveTo(cx + w * 0.18, h * 0.56, cx + w * 0.06, h * 0.62);
    ctx.lineTo(cx + w * 0.14, h * 0.74);
    ctx.lineTo(cx - w * 0.14, h * 0.74);
    ctx.lineTo(cx - w * 0.06, h * 0.62);
    ctx.quadraticCurveTo(cx - w * 0.18, h * 0.56, cx - w * 0.24, h * 0.22);
  }
  ctx.fill();
}

// Single shared offscreen snapshot renderer + cache so shelves NEVER exhaust browser WebGL contexts
let sharedSnapshotRenderer = null;
let sharedSnapshotEnvTex = null;
const snapshotDataCache = new Map();

function getSharedSnapshotContext() {
  if (!isBrowserDomAvailable()) return null;
  if (sharedSnapshotRenderer) {
    return { renderer: sharedSnapshotRenderer, envTex: sharedSnapshotEnvTex };
  }
  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    renderer.setPixelRatio(1);
    renderer.setSize(240, 280, false);
    renderer.setClearColor(0x000000, 0);

    sharedSnapshotRenderer = renderer;
    sharedSnapshotEnvTex = createMuseumEnvTexture(renderer);
    return { renderer: sharedSnapshotRenderer, envTex: sharedSnapshotEnvTex };
  } catch {
    return null;
  }
}

function renderShelfSnapshotBitmap(type, unlocked) {
  const normalized = normalizeTrophy3DType(type);
  const cacheKey = `${normalized}|${unlocked ? '1' : '0'}`;
  if (snapshotDataCache.has(cacheKey)) {
    return snapshotDataCache.get(cacheKey);
  }

  const shared = getSharedSnapshotContext();
  if (!shared) return null;

  const { renderer, envTex } = shared;
  const scene = new THREE.Scene();
  if (envTex) scene.environment = envTex;
  createStudioLighting(scene, { unlocked, type: normalized });

  const camera = new THREE.PerspectiveCamera(34, 240 / 280, 0.1, 40);
  camera.position.set(0, 0.34, 4.65);
  camera.lookAt(0, -0.02, 0);

  const trophy = createTrophyMeshGroup(normalized, { unlocked, envMap: envTex });
  // Slight signature presentation angle per trophy type
  trophy.rotation.y = normalized === 'golden-boot'
    ? -0.45
    : normalized === 'ballon-dor'
      ? -0.35
      : normalized === 'knockout' || normalized === 'super-league'
        ? 0.22
        : 0.34;
  trophy.rotation.x = 0.06;
  scene.add(trophy);

  renderer.render(scene, camera);

  // Copy pixels into a lightweight 2D offscreen canvas so we can immediately dispose 3D meshes
  const copyCanvas = document.createElement('canvas');
  copyCanvas.width = 240;
  copyCanvas.height = 280;
  const ctx = copyCanvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(renderer.domElement, 0, 0, 240, 280);
  }

  scene.remove(trophy);
  disposeObjectTree(trophy);

  snapshotDataCache.set(cacheKey, copyCanvas);
  return copyCanvas;
}

function mountShelfTrophyCanvas(hostEl) {
  const rawType = hostEl.getAttribute?.('data-trophy-3d-type') || hostEl.dataset?.trophy3dType || 'super-league';
  const type = normalizeTrophy3DType(rawType);
  const unlocked = (hostEl.getAttribute?.('data-trophy-unlocked') ?? hostEl.dataset?.trophyUnlocked) !== '0';
  const signature = `${type}|${unlocked ? '1' : '0'}`;

  if (hostEl.dataset.thRenderedSig === signature && hostEl.querySelector('canvas.th-shelf-canvas')) {
    return;
  }

  let canvas = hostEl.querySelector('canvas.th-shelf-canvas');
  if (!canvas) {
    hostEl.innerHTML = '';
    canvas = document.createElement('canvas');
    canvas.className = 'th-shelf-canvas';
    canvas.width = 240;
    canvas.height = 280;
    canvas.setAttribute('aria-hidden', 'true');
    hostEl.appendChild(canvas);
  }

  const snapshot = renderShelfSnapshotBitmap(type, unlocked);
  const ctx = canvas.getContext('2d');
  if (ctx && snapshot) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(snapshot, 0, 0, canvas.width, canvas.height);
    hostEl.dataset.thRenderMode = 'webgl-snapshot';
  } else {
    drawFallbackTrophy2D(canvas, type, unlocked);
    hostEl.dataset.thRenderMode = '2d-fallback';
  }
  hostEl.dataset.thRenderedSig = signature;
}

// Single live 60fps interactive WebGL controller for the Click-to-Inspect Detail Stage
let activeInspectController = null;

function disposeInspectController() {
  if (!activeInspectController) return;
  try {
    activeInspectController.dispose();
  } catch { /* ignore cleanup errors */ }
  activeInspectController = null;
}

function mountInteractiveInspectStage(hostEl) {
  const rawType = hostEl.getAttribute?.('data-trophy-3d-type') || hostEl.dataset?.trophy3dType || 'super-league';
  const type = normalizeTrophy3DType(rawType);
  const unlocked = (hostEl.getAttribute?.('data-trophy-unlocked') ?? hostEl.dataset?.trophyUnlocked) !== '0';
  const trophyId = hostEl.getAttribute?.('data-trophy-id') || hostEl.dataset?.trophyId || type;
  const sig = `${trophyId}|${type}|${unlocked ? '1' : '0'}`;

  if (
    activeInspectController &&
    activeInspectController.hostEl === hostEl &&
    activeInspectController.sig === sig &&
    hostEl.querySelector('canvas.th-inspect-webgl-canvas')
  ) {
    activeInspectController.resize();
    return activeInspectController;
  }

  disposeInspectController();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    // Graceful 2D fallback if WebGL is unavailable
    hostEl.innerHTML = '';
    const fallback = document.createElement('canvas');
    fallback.className = 'th-inspect-webgl-canvas is-fallback';
    fallback.width = 420;
    fallback.height = 460;
    drawFallbackTrophy2D(fallback, type, unlocked);
    hostEl.appendChild(fallback);
    hostEl.dataset.thRenderMode = '2d-fallback';
    return null;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const width = Math.max(260, hostEl.clientWidth || 380);
  const height = Math.max(300, hostEl.clientHeight || 420);
  renderer.setSize(width, height);

  hostEl.innerHTML = '';
  const canvas = renderer.domElement;
  canvas.className = 'th-inspect-webgl-canvas';
  canvas.setAttribute('data-testid', 'trophy-inspect-3d-canvas');
  hostEl.appendChild(canvas);
  hostEl.dataset.thRenderMode = 'webgl-live';

  const scene = new THREE.Scene();
  const envTex = createMuseumEnvTexture(renderer);
  if (envTex) scene.environment = envTex;
  createStudioLighting(scene, { unlocked, type });

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);
  camera.position.set(0, 0.28, 4.45);
  camera.lookAt(0, -0.02, 0);

  const trophyGroup = createTrophyMeshGroup(type, { unlocked, envMap: envTex });
  scene.add(trophyGroup);

  const diamondMaterial = trophyGroup.userData.diamondMaterial || null;
  const shaderMaterial = trophyGroup.userData.shaderMaterial || null;
  let targetZoomZ = 4.45;

  // Illuminated museum turntable ring beneath the inspected trophy
  const turntableRingGeo = new THREE.TorusGeometry(1.06, 0.018, 12, 64);
  const turntableRingMat = new THREE.MeshStandardMaterial({
    color: unlocked ? (type === 'super-league' ? 0xe2e8f0 : 0xfacc15) : 0x475569,
    emissive: unlocked ? (type === 'super-league' ? 0x64748b : 0x784900) : 0x111827,
    emissiveIntensity: unlocked ? 0.55 : 0.2,
    metalness: 0.9,
    roughness: 0.22,
  });
  const turntableRing = new THREE.Mesh(turntableRingGeo, turntableRingMat);
  turntableRing.rotation.x = Math.PI / 2;
  turntableRing.position.y = -1.26;
  scene.add(turntableRing);

  // Subtle floating museum golden dust motes for unlocked trophies
  const dustCount = unlocked ? 36 : 0;
  let dustPoints = null;
  let dustGeo = null;
  let dustMat = null;
  if (dustCount > 0) {
    const positions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      const angle = (i / dustCount) * Math.PI * 2 * 3.1;
      const radius = 0.85 + (i % 7) * 0.14;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = -1.2 + ((i * 0.19) % 2.6);
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }
    dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    dustMat = new THREE.PointsMaterial({
      color: 0xffe082,
      size: 0.042,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);
  }

  let yaw = type === 'golden-boot' ? -0.4 : 0.25;
  let pitch = 0.08;
  let velocityYaw = 0.42;
  let velocityPitch = 0;
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;
  let disposed = false;
  let rafId = 0;
  let lastNow = performance.now();

  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  const onPointerDown = (event) => {
    isDragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.classList.add('is-dragging');
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch { /* ignore synthetic events */ }
  };

  const onPointerMove = (event) => {
    if (!isDragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    yaw += dx * 0.011;
    pitch = Math.max(-0.42, Math.min(0.48, pitch + dy * 0.008));
    velocityYaw = dx * 0.08;
    velocityPitch = dy * 0.04;
  };

  const onPointerUp = (event) => {
    if (!isDragging) return;
    isDragging = false;
    canvas.classList.remove('is-dragging');
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch { /* ignore */ }
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      velocityYaw += 2.6;
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      velocityYaw -= 2.6;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      pitch = Math.max(-0.42, pitch - 0.12);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      pitch = Math.min(0.48, pitch + 0.12);
    } else if (event.key === ' ') {
      event.preventDefault();
      velocityYaw += 4.5;
    }
  };

  const onResize = () => {
    if (disposed) return;
    const w = Math.max(240, hostEl.clientWidth || 380);
    const h = Math.max(280, hostEl.clientHeight || 420);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  const onWheel = (event) => {
    event.preventDefault();
    targetZoomZ = Math.max(2.5, Math.min(6.4, targetZoomZ + event.deltaY * 0.0025));
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  hostEl.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);

  const tick = (now) => {
    if (disposed) return;
    const dt = Math.min(0.06, Math.max(0.004, (now - lastNow) / 1000));
    lastNow = now;

    if (!isDragging) {
      const baseAutoSpin = reducedMotion ? 0 : (type === 'super-league' ? 0.24 : 0.42);
      velocityYaw += (baseAutoSpin - velocityYaw) * Math.min(1, dt * 3.2);
      velocityPitch *= Math.max(0, 1 - dt * 5.0);
      yaw += velocityYaw * dt;
      pitch = Math.max(-0.42, Math.min(0.48, pitch + velocityPitch * dt));
      pitch += (0.08 - pitch) * Math.min(1, dt * 1.1);
    }

    camera.position.z += (targetZoomZ - camera.position.z) * Math.min(1, dt * 8.0);

    trophyGroup.rotation.y = yaw;
    trophyGroup.rotation.x = pitch;
    trophyGroup.position.y = reducedMotion ? 0 : Math.sin(now * 0.0016) * 0.045;
    turntableRing.rotation.z = yaw * 0.6;

    if (diamondMaterial && !reducedMotion) {
      diamondMaterial.emissiveIntensity = 0.8 + Math.sin((now * 0.001) * 4.0) * 0.3;
    }

    if (shaderMaterial?.uniforms?.uTime && !reducedMotion) {
      shaderMaterial.uniforms.uTime.value = now * 0.001;
    }

    if (dustPoints && dustGeo && !reducedMotion) {
      const posAttr = dustGeo.getAttribute('position');
      for (let i = 0; i < dustCount; i += 1) {
        let y = posAttr.getY(i) + dt * (0.14 + (i % 5) * 0.03);
        if (y > 1.45) y = -1.2;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
      dustPoints.rotation.y = now * 0.00018;
    }

    renderer.render(scene, camera);
    rafId = window.requestAnimationFrame(tick);
  };

  renderer.render(scene, camera);
  rafId = window.requestAnimationFrame(tick);

  activeInspectController = {
    hostEl,
    sig,
    resize: onResize,
    dispose() {
      if (disposed) return;
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      hostEl.removeEventListener('keydown', onKeyDown);
      disposeObjectTree(trophyGroup);
      turntableRingGeo.dispose();
      turntableRingMat.dispose();
      if (dustGeo) dustGeo.dispose();
      if (dustMat) dustMat.dispose();
      if (envTex) envTex.dispose();
      renderer.dispose();
    },
  };

  return activeInspectController;
}

/**
 * Mounts all 3D Trophy Hall shelf snapshots (via 1 shared offscreen WebGLRenderer)
 * and, if an inspection stage is open, mounts 1 live 60fps draggable 3D viewer.
 * Safe no-op in Node.js / headless environments without DOM.
 */
export function mountTrophyHall3D(root = typeof document !== 'undefined' ? document : null) {
  if (!isBrowserDomAvailable() || !root || typeof root.querySelectorAll !== 'function') {
    return { mountedShelves: 0, mountedInspect: false };
  }

  const shelfHosts = root.querySelectorAll('[data-trophy-3d-type]:not([data-trophy-3d-inspect="1"])');
  let mountedShelves = 0;
  for (const host of shelfHosts) {
    mountShelfTrophyCanvas(host);
    mountedShelves += 1;
  }

  const inspectHost = root.querySelector('[data-trophy-3d-inspect="1"]');
  let mountedInspect = false;
  if (inspectHost) {
    mountInteractiveInspectStage(inspectHost);
    mountedInspect = true;
  } else {
    disposeInspectController();
  }

  return { mountedShelves, mountedInspect };
}

/**
 * Unmounts the live 3D inspection viewer and releases the shared snapshot renderer.
 * Safe no-op in Node.js.
 */
export function unmountTrophyHall3D() {
  disposeInspectController();
  snapshotDataCache.clear();
  if (sharedSnapshotEnvTex) {
    try { sharedSnapshotEnvTex.dispose(); } catch { /* ignore */ }
    sharedSnapshotEnvTex = null;
  }
  if (sharedSnapshotRenderer) {
    try { sharedSnapshotRenderer.dispose(); } catch { /* ignore */ }
    sharedSnapshotRenderer = null;
  }
}
