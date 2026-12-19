import { Matrix4, Vector3, MathUtils } from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer/three';

// City of Mississauga 2025 LiDAR, tile 610_4827. See README for survey
// method, datum conversion, and https://mississauga.ca/file/COM/CityOfMississaugaTermsOfUse.pdf
export const south = { lat: 43.5944921, lng: -79.6351685, groundElevationM: 143.5, geoidOffsetM: -36.38 };
export const north = { lat: 43.5949364, lng: -79.6357146, groundElevationM: 144.37, geoidOffsetM: -36.38 };

// Use the very same object frame as ReorientationPlugin (+X west, +Y up, +Z north).
function frame(site) {
  return WGS84_ELLIPSOID.getObjectFrame(
    MathUtils.degToRad(site.lat),
    MathUtils.degToRad(site.lng),
    site.groundElevationM + site.geoidOffsetM,
    0,
    0,
    0,
    new Matrix4(),
  );
}
export const twin = new Vector3().setFromMatrixPosition(frame(north)).applyMatrix4(frame(south).invert());
export const towers = [
  { center: new Vector3(), floors: 56, roof: 178.5 },
  { center: twin, floors: 50, roof: 161.0 },
];

// Slab heights are relative to the south entrance. Penthouses have taller storeys.
export function slabY(level, isSouth = true) {
  const firstPenthouse = isSouth ? 51 : 49;
  let y = (isSouth ? 19.16 : 19.32) + (level - 6) * 2.947;
  if (level >= firstPenthouse) y += 0.44;
  const top = isSouth ? 56 : 50;
  if (level >= top) y += 0.44;
  if (level > top) y += 0.79;
  return y;
}

// Major axes of the balcony rims, measured from east towards true north.
// Unwrap the south tower through zero so interpolation keeps the clockwise twist.
const southAngles = [
  [2, 114],
  [6, 110],
  [10, 104],
  [15, 89],
  [21, 69],
  [25, 53],
  [26, 45],
  [30, 11],
  [36, -33],
  [40, -55.5],
  [49, -82],
  [52, -88],
  [56, -92],
  [57, -93],
];
export function rotation(level, isSouth) {
  if (!isSouth) return 30 + level * 4;
  for (let i = 1; i < southAngles.length; i++) {
    const [b, end] = southAngles[i];
    if (level <= b) {
      const [a, start] = southAngles[i - 1];
      return start + ((end - start) * (level - a)) / (b - a);
    }
  }
  throw new RangeError('Invalid Absolute World level');
}

// Two vertical exclusion volumes, in metres, applied solely to the basemap
// draw. Preserve the renderer's existing LOD fade and the original tile data.
export function maskTowers(material) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.twinOrigin = { value: twin };
    shader.vertexShader =
      'varying vec3 sitePoint;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
       sitePoint = (modelMatrix * vec4(transformed,1.)).xyz;`,
      );
    shader.fragmentShader =
      'varying vec3 sitePoint; uniform vec3 twinOrigin;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
       vec3 other = sitePoint - twinOrigin;
       if ((sitePoint.y > -0.1 && sitePoint.y < 187. && dot(sitePoint.xz,sitePoint.xz) < 576.) ||
           (other.y > -0.1 && other.y < 169. && dot(other.xz,other.xz) < 576.)) discard;`,
      );
  };
  material.needsUpdate = true;
  return () => {
    material.onBeforeCompile = previous;
    material.needsUpdate = true;
  };
}
