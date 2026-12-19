#include <common>
#include <shadowmap_pars_fragment>
uniform bool receiveShadow;
#include <shadowmask_pars_fragment>

varying vec3 point, face, local;
varying vec2 profile;
#ifdef DISTRICT
  varying vec3 finish;
#endif

float hash(vec2 uv) {
  vec3 p = fract(uv.xyx * vec3(.1031,.103,.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

// Integrated line coverage keeps distant mullions from flickering.
float seam(float u, float width) {
  float dx = max(.0001, fwidth(u));
  return min(1., width/dx) * (1. - smoothstep(max(0., (width-dx)*.5),
    (width+dx)*.5, abs(fract(u+.5)-.5)));
}

vec3 reflection(vec3 r) {
  // The skyline below the horizon breaks up the reflected sky in the glass.
  float block = floor(atan(r.x,r.z) * 15.);
  float height = hash(vec2(block, 3.)) * .16 - .16;
  vec3 city = vec3(.21,.274,.29) + hash(vec2(block,floor(r.y*100.))) * .12;
  return mix(city, sky(r), smoothstep(height-.035, height+.035, r.y));
}

#ifndef DISTRICT
vec4 facade(vec3 N, vec3 V, vec3 light, float noise) {
  float u = profile.x * 80.;
  float h = local.y;
  vec3 R = reflect(-V,N);
  float fresnel = pow(1.-abs(dot(N,V)), 4.);
  float specular = pow(max(0., dot(R,sun)), 370.);
  float pane = hash(vec2(floor(u), floor(point.y - h + .5)));
  float room = hash(vec2(floor(u*.25), floor(point.y - h + .5)));
  if (profile.y < .5) {
    float ao = 1. - .39 * smoothstep(.3,2.5, (1.-length(local.xz / vec2(22.6,14.7))) * 18.);
    if (abs(N.y) < .3) ao *= .99 - .12 * seam(u*.25,.007);
    vec3 concrete = vec3(.94,.926,.89) * (1. + noise*.041);
    return vec4(concrete * light * ao, 1.);
  }
  vec3 silver = light * vec3(.68,.70,.71) + .3 * specular;
  if (profile.y < 1.5) {
    // Recessed window wall. Parallax shifts curtains behind the glazing.
    float slide = dot(V,vec3(N.z,0.,-N.x)) * .27;
    float curtain = smoothstep(.42,.47,abs(fract((u+slide)*.25)-.5)+.46*room);
    float folds = .05 * sin((u+slide)*58.);
    vec3 interior = mix(vec3(.062,.091,.103), vec3(.54,.505,.45) + folds, curtain);
    interior *= .48 + .48 * pane;
    float blind = step(.74,room) * step(2.6 - 2.3 * pane, h);
    interior = mix(interior, vec3(.5,.49,.45) * (.9 - .24*seam(h*14.,.38)), blind);
    vec3 window = mix(interior * light, reflection(R) * vec3(.53,.74,.85), .45+.46*fresnel);
    window *= .80 + .26 * pane;
    window *= .66 + .34 * smoothstep(.0,.48,min(h,2.76-h));
    float frame = max(seam(u,.059), max(seam(h/2.72,.049),seam((h-.62)/4.,.012)));
    window = mix(window, silver * .81, frame);
    return vec4(window + specular * .59,1.);
  }
  if (profile.y < 2.5) return vec4(silver + .11*fresnel, 1.);
  if (profile.y < 3.5) {
    float post = seam(u, .038);
    vec3 guard = reflection(R) * vec3(.61,.79,.94);
    guard += .08 * pane + .72 * specular;
    return vec4(mix(guard, silver, post), mix(.39+.52*fresnel, 1., post));
  }
  return vec4(silver * (.76 - .38*seam(h*7.,.53) - .23*seam(u*.5,.04)),1.);
}
#else
vec4 district(vec3 N, vec3 V, vec3 light, float noise) {
  vec3 result = (finish + .026*noise) * light;
  if (finish.r > 3.5) {
    // Pavers only inside the two small aprons. Fade to a darker stone curb.
    vec2 path = point.xz * vec2(1.,2.);
    path.x += .5*floor(path.y);
    float joint = max(seam(path.x,.012),seam(path.y,.024));
    float edge = smoothstep(.91,.99,length(local.xz));
    vec3 stone = vec3(.60,.585,.56) + .046*noise + .06*hash(floor(path));
    result = stone * light * (1.-.13*joint-.28*edge);
  } else if (finish.r > 2.95) {
    vec2 p = point.xz;
    vec2 road = abs(p - vec2(22.,25.)) - vec2(77.,68.);
    vec2 distances = abs(road);
    bool horizontal = distances.y < distances.x;
    float across = horizontal ? road.y : road.x;
    float along = horizontal ? p.x : p.y;
    vec3 paving = vec3(.66,.635,.60) - .11*max(seam(p.x,.023),seam(p.y,.023));
    float roadLine = seam(across*.2,.026);
    if (abs(across) < 10.) {
      float dash = step(.5,fract(along*.14)) * roadLine;
      vec3 asphalt = vec3(.27,.273,.28) + .024*sin(4.*across);
      paving = mix(asphalt,vec3(.93),max(dash, step(9.7,abs(across))));
      if (abs(across)<.16) paving = vec3(.89,.68,.31);
    } else if (road.x>14. || road.y>14.) {
      float grass = hash(floor(p*.39));
      paving = mix(vec3(.23,.29,.155),vec3(.38,.394,.226),grass) + .034*noise;
    }
    result = (paving + .046*noise)*light;
  } else if (finish.r > 1.5) {
    float u = (abs(N.x)>.5 ? point.z : point.x)*.63;
    float v = point.y/3.18;
    float pane = hash(floor(vec2(u,v)));
    vec3 wall = vec3(finish.r-2.,finish.gb) * light;
    vec3 glass = mix(vec3(.10,.15,.19)+.17*pane, reflection(reflect(-V,N)),.34);
    float frame = max(seam(u,.068),seam(v,.12));
    float structure = max(frame,.48*seam(u/5.,.18));
    if (point.y<7.6 && abs(point.x-22.)<46. && abs(point.z-25.)<50.) {
      // Lobby glazing with vertical fins and a recessed, warmly lit ceiling.
      float inside = point.y + .9*V.y;
      float fin = seam(u + V.x*.74,.19);
      vec3 lobby = mix(vec3(.095,.084,.071),vec3(.52,.37,.22),fin);
      lobby += vec3(1.,.73,.44) * smoothstep(2.51,2.61,inside) * .4;
      lobby += vec3(1.,.78,.52)*seam(inside/2.83,.035)*seam(u*.5,.36);
      glass = mix(lobby, vec3(.2,.33,.43)+.1*pane, .44);
      wall = vec3(.14,.15,.16);
      structure = max(seam(u,.05),seam(point.y/3.48,.023));
    }
    result = mix(glass, wall, abs(N.y)>.5 ? 1. : structure);
  }
  return vec4(result,1.);
}
#endif

void main() {
  vec3 N = normalize(face);
  vec3 V = normalize(cameraPosition-point);
  float shade = max(dot(N,sun),0.) * getShadowMask();
  vec3 light = vec3(.52,.602,.70) * (.9 + .19*N.y) + vec3(.78,.668,.55)*shade;
  float grain = hash(gl_FragCoord.xy)-.5;
  #ifdef DISTRICT
    vec4 color = district(N,V,light,grain);
  #else
    vec4 color = facade(N,V,light,grain);
  #endif
  float depth = length(cameraPosition-point);
  float mist = 1. - exp(-.00145 * max(0.,depth-275.));
  gl_FragColor = vec4(mix(color.rgb, vec3(.859,.843,.82), mist) + .014*grain, color.a);
}
