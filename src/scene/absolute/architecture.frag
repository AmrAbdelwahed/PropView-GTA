#include <common>
#include <shadowmap_pars_fragment>
uniform bool receiveShadow;
#include <shadowmask_pars_fragment>

varying vec3 point, face, local;
varying vec2 profile;
varying float floorY;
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

// One analytical skyline in the same space as the sky dome. The horizon
// moves down the panes at higher storeys without rendering another camera.
vec3 reflection(vec3 r) {
  float az = atan(r.x, r.z) * 13.37;
  float block = floor(az);
  float key = hash(vec2(block, 3.));
  float v = r.y + (point.y - 8.) * .0026;
  float roof = .015 + .29 * key * key;
  float grid = hash(vec2(floor(az*14.),floor(v*116.)));
  vec3 city = mix(vec3(.16,.23,.29), vec3(.58,.65,.69), .68*key + .32*grid);
  city *= .71 + .29*smoothstep(.0,.035,abs(fract(az)-.28));
  city = mix(vec3(.28,.33,.29), city, smoothstep(-.16,.02,v));
  return mix(city, sky(r), smoothstep(roof-.012,roof+.012,v));
}

#ifndef DISTRICT
vec4 facade(vec3 N, vec3 V, vec3 light, float noise, float shade) {
  if (profile.y > 5.5) {
    vec3 finish = vec3(.19,.21,.22);
    if (profile.y > 7.5) {
      finish = mix(vec3(.76,.69,.56),vec3(.36,.42,.44),hash(vec2(floorY,1.)));
    } else if (profile.y > 6.5) {
      finish = vec3(.31,.42,.18)*(.92+.56*noise);
    }
    return vec4(finish * light,1.);
  }
  float u = profile.x * 80.;
  float h = local.y;
  float level = floor(floorY + .5);
  float pane = hash(vec2(floor(u),level));
  float room = hash(vec2(floor(u*.25),level));
  float facing = clamp(dot(N,V),0.,1.);
  float fresnel = pow(1.-facing, 4.);
  if (profile.y < .5) {
    // Balcony returns receive progressively less sky light near the wall.
    float inset = (1.-length(local.xz / vec2(22.6,14.7))) * 18.;
    float occlusion = smoothstep(.12,2.65,inset);
    float joint = seam(u*.25,.007);
    vec3 concrete = vec3(.875,.88,.864) * (1. + noise*.029 - joint*.17);
    vec3 indirect = mix(vec3(.46,.53,.62),vec3(.80,.85,.91), N.y*.5+.5);
    indirect *= 1.-.58*occlusion;
    float drip = 1.-.17*seam((h+.25)*2.,.042);
    float rail = smoothstep(.07,.17,inset)*(1.-smoothstep(.18,.46,inset));
    if (N.y > .9) {
      indirect *= 1.-.24*rail-.31*seam(u/8.,.021);
      shade *= 1.-.23*smoothstep(.24,.68,inset);
    }
    float edge = 1.-.16*smoothstep(.12,.31,-h);
    return vec4(concrete * (indirect + vec3(.54,.445,.34)*shade) * edge * drip,1.);
  }
  if (profile.y > 4.5) {
    float trim = max(seam(profile.x,.038),seam((h-.045)/1.89,.048));
    vec3 frosted = mix(vec3(.24,.33,.37),vec3(.55,.62,.63),smoothstep(0.,1.9,h));
    frosted *= .63+.37*smoothstep(.0,.27,min(h,1.-profile.x));
    return vec4(mix(frosted,vec3(.24,.30,.35),trim) * (.55+.48*light),1.);
  }
  // Small differences in the angle of flat glass panels break up the
  // reflections, especially when looking along the curve at grazing angles.
  vec3 tangent = vec3(N.z,0.,-N.x);
  vec3 glassN = normalize(N + tangent*((.5-fract(u))*.057 + (pane-.5)*.018));
  vec3 R = reflect(-V,glassN);
  float specular = pow(max(0.,dot(R,sun)),300.);
  vec3 silver = light * vec3(.67,.71,.74) + .34*specular;
  if (profile.y < 1.5) {
    // Offset the curtain plane from the glass. Fade fine fabric detail
    // beyond a pixel and group adjacent windows into individual suites.
    float slide = dot(V,tangent) * .29 / max(.38,facing);
    float x = u + slide;
    float curtain = smoothstep(.39,.43,abs(fract(x*.25)-.5)+.42*room);
    float folds = .079 * sin(x*58.) * (1.-smoothstep(.015,.066,fwidth(x)));
    vec3 inside = mix(vec3(.056,.072,.084),vec3(.75,.73,.69)+folds,curtain);
    inside *= .51+.39*room;
    float blind = step(.74,room)*step(2.67-2.45*pane,h);
    inside = mix(inside,vec3(.54,.54,.50)*(.93-.27*seam(h*14.,.38)),blind);
    vec3 reflected = reflection(R)*vec3(.58,.735,.82);
    vec3 window = mix(inside*(.32+.57*light),reflected,.36+.19*pane+.36*fresnel);
    float reveal = smoothstep(0.,.62,min(h,2.76-h));
    window *= (.52+.48*reveal) * (.84+.22*pane);
    window += vec3(.92,.62,.34)*step(.935,room)*reveal*(1.-curtain)*.46;
    float frame = max(seam(u,.047),max(seam(h/2.75,.054),seam((h-.59)/4.,.011)));
    float jamb = seam(u*.25,.032);
    window = mix(window,silver*.86,frame);
    window = mix(window,silver*.48,jamb);
    return vec4(window + specular*.55*shade,1.);
  }
  if (profile.y < 2.5) return vec4(silver + .12*fresnel,1.);
  if (profile.y < 3.5) {
    float post = seam(u,.032);
    float shoe = seam(u,.084)*(1.-smoothstep(.11,.18,h));
    vec3 guard = reflection(R)*vec3(.51,.735,.84);
    guard *= .79+.24*pane;
    guard += .08*fresnel + .72*specular;
    float rim = .09*seam(u+.03,.018);
    float metal = max(post,shoe);
    return vec4(mix(guard+rim,silver,metal),mix(.31+.54*fresnel+.09*pane,1.,metal));
  }
  return vec4(silver * (.76 - .38*seam(h*7.,.53) - .23*seam(u*.5,.04)),1.);
}
#else
vec4 district(vec3 N, vec3 V, vec3 light, float noise) {
  vec3 result = (finish + .026*noise) * light;
  if (finish.r > 4.5) {
    float leaf = hash(floor(point.xz*32.) + floor(point.y*31.));
    result = mix(vec3(.108,.18,.105),vec3(.38,.47,.22),leaf);
    result *= light * (.72+.64*local.y);
  } else if (finish.r > 3.5) {
    // Pavers only inside the two small aprons. Fade to a darker stone curb.
    vec2 path = point.xz * vec2(1.,2.);
    path.x += .5*floor(path.y);
    float joint = max(seam(path.x,.012),seam(path.y,.024));
    float edge = smoothstep(.975,.99,length(local.xz));
    vec3 stone = vec3(.60,.585,.56) + .046*noise + .06*hash(floor(path));
    float contact = .52 + .48*smoothstep(.54,.86,length(local.xz));
    result = stone * light * contact * (1.-.23*joint-.22*edge);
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
      float grass = sin(p.x*.045)*sin(p.y*.071);
      paving = vec3(.245,.30,.19) + .013*grass + .043*noise;
    } else {
      vec2 garden = abs(p-vec2(22.,25.));
      float bed = smoothstep(43.,43.4,garden.x)+smoothstep(38.,38.4,garden.y);
      float approach = smoothstep(4.8,5.05,abs(p.x-.44*p.y));
      paving = mix(paving,vec3(.27,.34,.21)+.06*noise,min(1.,bed)*approach);
    }
    result = (paving + .046*noise)*light;
  } else if (finish.r > 1.5) {
    float u = (abs(N.x)>.5 ? point.z : point.x)*.63;
    if (length(local.xz) > .9) u = atan(local.x,local.z)*10.185916;
    float v = point.y/3.18;
    float pane = hash(floor(vec2(u,v)));
    vec3 wall = vec3(finish.r-2.,finish.gb) * light;
    vec3 glass = mix(vec3(.10,.15,.19)+.17*pane, reflection(reflect(-V,N)),.34);
    float frame = max(seam(u,.068),seam(v,.12));
    float structure = max(frame,.48*seam(u/5.,.18));
    if (point.y<7.6 && abs(point.x-22.)<46. && abs(point.z-25.)<50.) {
      // Lobby glazing with vertical fins and a recessed, warmly lit ceiling.
      float facing = max(.22,dot(N,V));
      float inside = point.y - 2.6*V.y / facing;
      float depthU = u + dot(V, vec3(N.z,0.,-N.x))*1.86/facing;
      float fin = seam(depthU*3.,.42);
      vec3 lobby = mix(vec3(.085,.084,.08),vec3(.49,.31,.17),fin);
      lobby *= .46+.54*smoothstep(.0,3.,inside);
      lobby += vec3(.54,.39,.23)*seam(inside/3.45,.07);
      lobby += vec3(.96,.79,.57)*seam((inside+.3)/3.45,.027)*seam(depthU*.5,.36);
      vec3 reflected = reflection(reflect(-V,N))*vec3(.65,.84,.96);
      glass = mix(lobby,reflected,.48+.35*pow(1.-facing,3.));
      glass *= (.88+.19*pane)*smoothstep(-.35,.58,point.y);
      wall = vec3(.12,.15,.17) + .18*seam(u+.018,.014);
      structure = max(seam(u,.057),seam(point.y/3.48,.027));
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
    vec4 color = facade(N,V,light,grain,shade);
  #endif
  float depth = length(cameraPosition-point);
  float mist = 1. - exp(-.00128 * max(0.,depth-275.));
  gl_FragColor = vec4(mix(color.rgb, vec3(.83,.875,.912), mist) + .005*grain, color.a);
}
