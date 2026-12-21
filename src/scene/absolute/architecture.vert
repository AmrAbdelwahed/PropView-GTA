#include <common>
#include <shadowmap_pars_vertex>
varying vec3 point, face, local;
varying vec2 profile;
varying float floorY;
#ifdef DISTRICT
  varying vec3 finish;
#endif

void main() {
  mat4 transform = modelMatrix * instanceMatrix;
  vec4 worldPosition = transform * vec4(position, 1.);
  point = worldPosition.xyz;
  floorY = transform[3].y;
  local = position;
  profile = uv;
  mat3 basis = mat3(transform);
  face = normalize(basis * (normal / vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]))));
  #ifdef DISTRICT
    finish = instanceColor;
  #endif
  vec3 transformedNormal = mat3(viewMatrix) * face;
  #include <shadowmap_vertex>
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
