// The sky and reflected panorama share one direction and display-referred palette.
uniform sampler2D panorama;
uniform vec3 sun;
vec3 sky(vec3 ray) {
  float u = atan(ray.x, ray.z) / 6.2831853 + .782;
  float v = .5 + asin(clamp(ray.y, -1., 1.)) / 3.14159265;
  // Ignore the discontinuous derivative where atan wraps behind the camera.
  vec3 clouds = textureLod(panorama, vec2(u, v), 0.).rgb;
  float glow = pow(max(0., dot(sun, ray)), 9.);
  return mix(vec3(.91, .88, .83), clouds * vec3(.91,.99,1.04), smoothstep(-.04,.19,ray.y)) +
    vec3(.24,.18,.11) * glow;
}
