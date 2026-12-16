import * as THREE from 'three';

/**
 * Deterministic PRNG so apartment window occupancy and facade variation stay consistent.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates high-resolution PBR Albedo, Roughness, and Night-Emissive maps
 * for modern glass residential & commercial curtain-wall skyscrapers.
 */
export function createCurtainWallTextures({
  seed = 101,
  cols = 16,
  rows = 48,
  glassTint = '#5c7c8e',
  glassDark = '#243744',
  mullionColor = '#1c2228',
  slabColor = '#cfc6b8',
  occupancy = 0.54,
} = {}) {
  const width = 512;
  const height = 1024;
  const rand = mulberry32(seed);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d');

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = width;
  emissiveCanvas.height = height;
  const eCtx = emissiveCanvas.getContext('2d');

  // Base fills
  aCtx.fillStyle = glassDark;
  aCtx.fillRect(0, 0, width, height);

  // Glass is smooth (low roughness ~0.14), mullions/slabs rougher (~0.68)
  rCtx.fillStyle = 'rgb(38, 38, 38)';
  rCtx.fillRect(0, 0, width, height);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, width, height);

  const cellW = width / cols;
  const cellH = height / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    const floorOccupancyBoost = r % 7 === 0 ? 0.15 : 0;

    // Group adjacent panes into 2-pane apartment rooms for realistic interior blocks
    let roomLit = false;
    let roomWarmth = 0;
    let roomBrightness = 0;

    for (let c = 0; c < cols; c++) {
      if (c % 2 === 0) {
        roomLit = rand() < occupancy + floorOccupancyBoost;
        roomWarmth = rand();
        roomBrightness = 0.45 + rand() * 0.55;
      }

      const x = c * cellW;
      const paneGrad = aCtx.createLinearGradient(x, y, x, y + cellH);
      paneGrad.addColorStop(0, glassTint);
      paneGrad.addColorStop(0.55, glassDark);
      paneGrad.addColorStop(1, '#334b5a');
      aCtx.fillStyle = paneGrad;
      aCtx.fillRect(x + 1.5, y + 3, cellW - 3, cellH - 4.5);

      // Subtle interior blind / sheer curtain variation visible in daylight
      if (rand() < 0.34) {
        aCtx.fillStyle = 'rgba(226, 216, 198, 0.22)';
        const blindH = (cellH - 5) * (0.35 + rand() * 0.5);
        aCtx.fillRect(x + 2, y + 3, cellW - 4, blindH);
      }

      // Night interior emissive glow
      if (roomLit) {
        let rCol = 255;
        let gCol = 206;
        let bCol = 142;
        if (roomWarmth > 0.78) {
          // Crisp neutral-white modern kitchen / lounge LED (3800K)
          rCol = 242;
          gCol = 236;
          bCol = 220;
        } else if (roomWarmth < 0.28) {
          // Deep amber bedside lamp (2500K)
          rCol = 255;
          gCol = 178;
          bCol = 102;
        }

        const alpha = roomBrightness * (0.78 + rand() * 0.22);
        const eGrad = eCtx.createLinearGradient(x, y + 3, x, y + cellH - 1.5);
        eGrad.addColorStop(0, `rgba(${rCol}, ${gCol}, ${bCol}, ${alpha * 0.65})`);
        eGrad.addColorStop(0.65, `rgba(${rCol}, ${gCol}, ${bCol}, ${alpha})`);
        eGrad.addColorStop(1, `rgba(${Math.round(rCol * 0.8)}, ${Math.round(gCol * 0.75)}, ${Math.round(bCol * 0.7)}, ${alpha * 0.5})`);
        eCtx.fillStyle = eGrad;
        eCtx.fillRect(x + 2.2, y + 3.4, cellW - 4.4, cellH - 5.2);
      }

      // Vertical aluminum mullion
      aCtx.fillStyle = mullionColor;
      aCtx.fillRect(x, y, 1.8, cellH);
      rCtx.fillStyle = 'rgb(145, 145, 145)';
      rCtx.fillRect(x, y, 1.8, cellH);
    }

    // Horizontal travertine / spandrel floor slab band
    aCtx.fillStyle = slabColor;
    aCtx.fillRect(0, y, width, 3.0);
    rCtx.fillStyle = 'rgb(185, 185, 185)';
    rCtx.fillRect(0, y, width, 3.0);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);

  for (const tex of [map, roughnessMap, emissiveMap]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, roughnessMap, emissiveMap };
}

/**
 * Warm sandstone/travertine facade texture for mid-rise boulevard blocks and podium colonnades.
 */
export function createSandstoneFacadeTextures({ seed = 303, cols = 10, rows = 10 } = {}) {
  const width = 512;
  const height = 512;
  const rand = mulberry32(seed);

  const aCanvas = document.createElement('canvas');
  aCanvas.width = width;
  aCanvas.height = height;
  const aCtx = aCanvas.getContext('2d');

  const eCanvas = document.createElement('canvas');
  eCanvas.width = width;
  eCanvas.height = height;
  const eCtx = eCanvas.getContext('2d');

  aCtx.fillStyle = '#c8b496';
  aCtx.fillRect(0, 0, width, height);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, width, height);

  const cellW = width / cols;
  const cellH = height / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    // Stone cornice band
    aCtx.fillStyle = '#d9c8ae';
    aCtx.fillRect(0, y, width, 4);

    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      // Recessed dark window punch
      aCtx.fillStyle = '#303b42';
      aCtx.fillRect(x + 9, y + 9, cellW - 18, cellH - 15);

      if (rand() < 0.48 || r === rows - 1) {
        const bright = r === rows - 1 ? 0.85 : 0.45 + rand() * 0.45;
        eCtx.fillStyle = `rgba(255, 198, 128, ${bright})`;
        eCtx.fillRect(x + 10, y + 10, cellW - 20, cellH - 17);
      }
    }
  }

  const map = new THREE.CanvasTexture(aCanvas);
  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

/**
 * Multi-lane asphalt road texture with crisp lane markings.
 */
export function createRoadTexture({ lanes = 4, hasMedian = false } = {}) {
  const width = 256;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#26292e';
  ctx.fillRect(0, 0, width, height);

  // Subtle asphalt grain
  const rand = mulberry32(808);
  for (let i = 0; i < 1800; i++) {
    const shade = 32 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgb(${shade},${shade},${shade + 3})`;
    ctx.fillRect(rand() * width, rand() * height, 2, 3);
  }

  // Edge shoulder lines
  ctx.fillStyle = '#d8c9a3';
  ctx.fillRect(8, 0, 3, height);
  ctx.fillRect(width - 11, 0, 3, height);

  if (hasMedian) {
    ctx.fillStyle = '#3b4046';
    ctx.fillRect(width * 0.46, 0, width * 0.08, height);
    ctx.fillStyle = '#d6a94e';
    ctx.fillRect(width * 0.45, 0, 2.5, height);
    ctx.fillRect(width * 0.54, 0, 2.5, height);
  }

  // Dashed white lane dividers
  ctx.fillStyle = 'rgba(236, 238, 242, 0.78)';
  for (let l = 1; l < lanes; l++) {
    if (hasMedian && l === lanes / 2) continue;
    const x = (width / lanes) * l;
    for (let y = 12; y < height; y += 48) {
      ctx.fillRect(x - 1.5, y, 3, 24);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Custom GLSL Atmospheric Sky Dome Shader
 * Smoothly transitions across Night (0.0) -> Golden Hour (0.42) -> Daylight (1.0),
 * rendering Rayleigh horizon scatter, western Arabian Gulf solar glow, and twilight stars.
 */
export function createSkyDomeMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTimeOfDay: { value: 0.44 },
      uSunDir: { value: new THREE.Vector3(-0.7, 0.25, -0.65).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTimeOfDay;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Keyframe palettes: Night (0.0), Golden Hour (0.42), Daylight (1.0)
        vec3 nightZenith = vec3(0.025, 0.042, 0.095);
        vec3 nightHorizon = vec3(0.095, 0.115, 0.195);

        vec3 duskZenith = vec3(0.16, 0.27, 0.46);
        vec3 duskHorizon = vec3(0.89, 0.56, 0.34);

        vec3 dayZenith = vec3(0.24, 0.48, 0.78);
        vec3 dayHorizon = vec3(0.73, 0.84, 0.93);

        float duskWeight = smoothstep(0.0, 0.42, uTimeOfDay) * (1.0 - smoothstep(0.42, 0.92, uTimeOfDay));
        float dayWeight = smoothstep(0.38, 1.0, uTimeOfDay);
        float nightWeight = 1.0 - smoothstep(0.0, 0.44, uTimeOfDay);

        vec3 zenith = nightZenith * nightWeight + duskZenith * duskWeight + dayZenith * dayWeight;
        vec3 horizon = nightHorizon * nightWeight + duskHorizon * duskWeight + dayHorizon * dayWeight;

        float horizonCurve = pow(1.0 - h, 2.35);
        vec3 col = mix(zenith, horizon, horizonCurve);

        // Directional solar halo over the Arabian Gulf
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunVis = smoothstep(0.12, 0.45, uTimeOfDay);
        vec3 sunGlowColor = mix(vec3(1.0, 0.52, 0.22), vec3(1.0, 0.96, 0.86), dayWeight);
        col += sunGlowColor * pow(sunAmt, 12.0) * (0.42 * duskWeight + 0.18 * dayWeight) * sunVis;
        col += sunGlowColor * smoothstep(0.9985, 0.9997, sunAmt) * 1.35 * sunVis;

        // Warm urban light-pollution glow near night horizon
        col += vec3(0.22, 0.14, 0.08) * pow(1.0 - h, 5.0) * nightWeight;

        // Subtle starfield at high elevation during night
        if (nightWeight > 0.05 && h > 0.18) {
          vec3 starGrid = floor(dir * 260.0);
          float s = hash(starGrid);
          if (s > 0.9965) {
            float twinkle = (s - 0.9965) / 0.0035;
            col += vec3(0.85, 0.9, 1.0) * twinkle * nightWeight * smoothstep(0.18, 0.55, h) * 0.65;
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
