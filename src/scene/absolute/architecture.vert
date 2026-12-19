#include <common>
#include <shadowmap_pars_vertex>
varying vec3 point, face, local;
varying vec2 profile;
#ifdef DISTRICT
  varying vec3 finish;
#endif

void main() {
  mat4 transform = modelMatrix * instanceMatrix;
  vec4 worldPosition = transform * vec4(position, 1.);
  point = worldPosition.xyz;
  local = position;
  profile = uv;
  face = normalize(mat3(transform) * normal);
  #ifdef DISTRICT
    finish = instanceColor;
  #endif
  vec3 transformedNormal = mat3(viewMatrix) * face;
  #include <shadowmap_vertex>
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
