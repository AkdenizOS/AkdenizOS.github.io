// Column-major transforms. Local +Z is the front of a character.
export const TAU = 2 * Math.PI;
const { cos, sin, hypot } = Math;
export const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
export const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
export const unit = (v) => {
  const n = hypot(...v) || 1;
  return v.map((x) => x / n);
};
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export function multiply(a, b) {
  const out = [];
  for (let i = 0; i < 16; i += 4)
    for (let j = 0; j < 4; j++) {
      out.push(a[j] * b[i] + a[j + 4] * b[i + 1] + a[j + 8] * b[i + 2] + a[j + 12] * b[i + 3]);
    }
  return out;
}
export function pose(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, size = 1) {
  const a = cos(yaw),
    b = sin(yaw),
    c = cos(pitch),
    d = sin(pitch),
    e = cos(roll) * size,
    f = sin(roll) * size;
  return [
    a * e + b * d * f,
    c * f,
    a * d * f - b * e,
    0,
    b * d * e - a * f,
    c * e,
    b * f + a * d * e,
    0,
    b * c * size,
    -d * size,
    a * c * size,
    0,
    x,
    y,
    z,
    1
  ];
}
const identity = pose();
function point(m, [x, y, z]) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14]
  ];
}
function view(eye, back) {
  const right = unit(cross([0, 1, 0], back)),
    up = cross(back, right);
  return [
    right[0],
    up[0],
    back[0],
    0,
    right[1],
    up[1],
    back[1],
    0,
    right[2],
    up[2],
    back[2],
    0,
    -dot(right, eye),
    -dot(up, eye),
    -dot(back, eye),
    1
  ];
}

// Keep position and flat normal at full precision, then four normalized colour bytes.
// The fourth byte tags lit glass without a separate mesh or draw call.
export const luminous = color => color | 0x01000000;
const stride = 28;
export class Mesh {
  vertices = new Float32Array(7 * 128);
  bytes = new Uint8Array(this.vertices.buffer);
  count = 0;
  indices = [];
  minX = Infinity;
  maxX = -Infinity;
  minZ = Infinity;
  maxZ = -Infinity;
  frame = identity;
  at(transform, build) {
    const outer = this.frame;
    this.frame = multiply(outer, transform);
    build();
    this.frame = outer;
  }
  face(color, ...points) {
    const p = this.frame === identity ? points : points.map((v) => point(this.frame, v));
    const n = unit(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    const start = this.count;
    if ((start + p.length) * 7 > this.vertices.length) {
      const next = new Float32Array(Math.max(this.vertices.length * 2, (start + p.length) * 7));
      next.set(this.vertices);
      this.vertices = next;
      this.bytes = new Uint8Array(next.buffer);
    }
    for (const v of p) {
      const offset = this.count++ * 7;
      this.vertices.set(v, offset);
      this.vertices.set(n, offset + 3);
      const c = offset * 4 + 24;
      this.bytes[c] = color >> 16;
      this.bytes[c + 1] = color >> 8;
      this.bytes[c + 2] = color;
      this.bytes[c + 3] = color >>> 24 ? 0 : 255;
      this.minX = Math.min(this.minX, v[0]);
      this.maxX = Math.max(this.maxX, v[0]);
      this.minZ = Math.min(this.minZ, v[2]);
      this.maxZ = Math.max(this.maxZ, v[2]);
    }
    for (let i = start + 2; i < this.count; i++) this.indices.push(start, i - 1, i);
  }
  box(color, x, y, z, w, h, d) {
    const v = [];
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        for (const c of [-1, 1]) v.push([x + (w * a) / 2, y + (h * b) / 2, z + (d * c) / 2]);
    for (const ids of [
      [1, 5, 7, 3],
      [0, 2, 6, 4],
      [0, 1, 3, 2],
      [4, 6, 7, 5],
      [2, 3, 7, 6],
      [0, 4, 5, 1]
    ])
      this.face(color, ...ids.map((i) => v[i]));
  }
  // Profiles describe radius and height from the bottom to the top.
  lathe(color, x, y, z, profile, sides = 10, sx = 1, sz = 1) {
    const rings = profile.map(([r, h]) =>
      Array.from({ length: sides }, (_, i) => [
        x + sx * r * sin((i * TAU) / sides),
        y + h,
        z + sz * r * cos((i * TAU) / sides)
      ])
    );
    for (let k = 1; k < rings.length; k++) {
      const a = rings[k - 1],
        b = rings[k];
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        if (!profile[k - 1][0]) this.face(color, a[i], b[j], b[i]);
        else if (!profile[k][0]) this.face(color, a[i], a[j], b[i]);
        else this.face(color, a[i], a[j], b[j], b[i]);
      }
    }
    if (profile[0][0]) this.face(color, ...rings[0].reverse());
    if (profile.at(-1)[0]) this.face(color, ...rings.at(-1));
  }
  ball(color, x, y, z, w, h = w, d = w, n = 9) {
    const steps = Math.ceil(n * 0.55);
    this.lathe(
      color,
      x,
      y,
      z,
      Array.from({ length: steps + 1 }, (_, i) => [
        i === steps ? 0 : sin((Math.PI * i) / steps),
        -h * cos((i * Math.PI) / steps)
      ]),
      n,
      w,
      d
    );
  }
  beam(color, a, b, r, r2 = r, n = 7) {
    const [x, y, z] = sub(b, a),
      l = hypot(x, y, z);
    this.at(pose(...a, Math.atan2(x, z), Math.atan2(hypot(x, z), y)), () =>
      this.lathe(
        color,
        0,
        0,
        0,
        [
          [r, 0],
          [r2, l]
        ],
        n
      )
    );
  }
}

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 color;
uniform mat4 vp, model;
out vec3 p, n, tint;
out float glow;
void main(){
  p=(model*vec4(position,1.)).xyz;
  n=mat3(model)*normal; tint=color.rgb; glow=1.-color.a;
  gl_Position=vp*vec4(p,1.);
}`;
const fadeRadius = 1.78;
const fragment = (kind) => `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 p,n,tint;
in float glow;
uniform float skyLight;
uniform vec2 lamps[4];
uniform sampler2DShadow shade;
uniform sampler2D clouds;
uniform mat4 lightVP;
uniform vec3 eye, hero;
uniform bool lightweight;
uniform float haze;
const int kind = ${kind};
uniform float time;
out vec4 frag;
float shadow(vec3 v){
  if(lightweight) return 1.;
  vec3 q=(lightVP*vec4(v,1.)).xyz*.5+.5;
  if(max(abs(q.x-.5),abs(q.y-.5))>.495) return 1.;
  vec2 s=vec2(.55,-.55)/2048.;
  return .25*(texture(shade,q+s.xxy)+texture(shade,q+s.xyy)+texture(shade,q+s.yxy)+texture(shade,q+s.yyy));
}
float hash(vec2 p){
  vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float noise(vec2 v){
  vec2 i=floor(v),f=fract(v);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main(){
  float dist=length(p-eye);
  vec3 ray=(p-eye)/dist;
  vec3 sun=normalize(vec3(-.55,1.,.46));
  float dusk=1.-abs(skyLight-1.);
  float night=max(0.,skyLight-1.);
  vec3 air=mix(vec3(.80,.916,.97),vec3(1.,.67,.43),dusk);
  air=mix(air,vec3(.13,.20,.34),night);
  vec3 c=tint;
  float coverage=1.;
  if(kind==2){
    vec3 zenith=mix(vec3(.155,.552,.944),vec3(.37,.37,.69),dusk);
    zenith=mix(zenith,vec3(.028,.052,.15),night);
    c=mix(air,zenith,smoothstep(-.09,.54,ray.y));
    vec2 uv=(ray.xz/(.27+max(0.,ray.y))*4.4+time*vec2(.014,.006))/256.;
    float cloud=.52*texture(clouds,uv).r+.26*texture(clouds,uv*2.3).r
               +.14*texture(clouds,uv*5.7).r+.08*texture(clouds,uv*14.6).r;
    vec3 white=mix(vec3(.69,.81,.98),vec3(1.,.99,.98),smoothstep(.54,.80,cloud));
    white=mix(white,vec3(1.,.65,.58),dusk);
    white=mix(white,vec3(.14,.19,.32),night);
    c=mix(c,white,smoothstep(.47,.655,cloud)*smoothstep(.04,.25,ray.y));
    vec3 disc=normalize(mix(sun,vec3(-.55,.09,.46),dusk));
    float facing=max(0.,dot(ray,disc));
    c+=(vec3(.35,.21,.09)*(1.-night)+vec3(.06,.08,.14)*night)*pow(facing,9.);
    c+=vec3(1.,.89,.65)*smoothstep(.99935,.9996,facing);
    if(night>0. && ray.y>.08) c+=night*.6*step(.9984,hash(floor(vec2(atan(ray.x,ray.z),asin(ray.y))*430.)));
    frag=vec4(c,1.); return;
  }
  if(kind==1){
    vec2 v=p.xz;
    float ripple=noise(v*vec2(1.6,4.2)+vec2(.23,-.53)*time);
    float swell=noise(v*.65+time*.23);
    float wave=ripple*.4+.6*swell;
    c=mix(vec3(.08,.44,.51),vec3(.3,.8,.76),wave);
    float glint=smoothstep(.77,.85,wave)+.45*smoothstep(.80,.88,ripple);
    c=mix(c,vec3(.9,1.,1.),clamp(glint,0.,1.));
    c*=mix(vec3(.49,.72,.86),vec3(1),shadow(p));
  }else if(kind==5){
    vec3 refl=reflect(ray,normalize(n));
    float fresnel=pow(1.-abs(dot(normalize(n),ray)),3.);
    vec3 reflection=mix(vec3(.016,.065,.087),vec3(.19,.42,.45),smoothstep(-.43,.28,refl.y));
    // Side wings reflected in the curved curtain wall.
    vec2 side=p.zy+refl.zy*(17.6-sign(refl.x)*p.x)/max(abs(refl.x),.02);
    if(side.x< -8. && side.x> -31.8 && side.y>1. && side.y<16.7){
      vec2 pane=abs(fract((side-vec2(-8.,1.35))/vec2(2.975,3.6575))-.5);
      reflection=(pane.x<.3 && pane.y<.26) ? vec3(.04,.13,.15):vec3(.21,.31,.32);
    }
    float line=abs(fract((p.y+1.43)/3.456)-.5);
    c=tint*.45+reflection*(.63+fresnel*.34);
    c*=1.-.28*smoothstep(.39,.46,line);
    c*=.68+.32*shadow(p+normalize(n)*.06);
  }else if(kind==0 || kind==4){
    if(kind==4){
      vec3 aim=hero-eye;
      float along=dot(aim,ray);
      float gap=length(aim-along*ray);
      // Multisampling turns the partial coverage of this one-pixel rim into a smooth edge.
      float rim=clamp((gap-${fadeRadius})/max(fwidth(gap),1e-4)+1.,0.,1.);
      // The surface underfoot stays solid, on the ground and on a roof.
      if(p.y>max(1.07,hero.y-.55) && dist<along-.27) coverage=rim;
      if(coverage<=0.) discard;
    }
    vec3 N=normalize(n);
    if(dot(N,ray)>0.) N=-N;
    float light=max(dot(N,sun),0.);
    float lit=shadow(p+N*.029);
    vec3 fill=mix(vec3(.65,.55,.55),vec3(.76,.85,1.),N.y*.5+.5);
    c=tint*(fill*.86+vec3(.595,.47,.27)*lit*light)+vec3(.046,.036,.051);
    c+=.07*pow(1.-abs(dot(N,ray)),4.)*light;
    if(!lightweight && p.y<1.06 && N.y>.92 && dist<70.){
      float grain=.875+.15*noise(p.xz*.35)+.10*noise(p.xz*4.);
      if(tint.r>.55 && p.y>1.) grain+=.085*(hash(floor(p.xz*1.7))-.5);
      c*=mix(grain,1.,smoothstep(38.,70.,dist));
    }
    c*=.86+.14*smoothstep(-.1,1.8,p.y);
  }
  if(skyLight>0.){
    vec3 base=c;
    c*=vec3(1.)+dusk*vec3(.08,-.16,-.29)-night*vec3(.72,.61,.42);
    if(glow>.5) c=mix(c,vec3(1.,.81,.46),smoothstep(.45,1.3,skyLight));
    if(p.y<5. && dist<55. && !lightweight){
      float pool=0.;
      for(int i=0;i<4;i++){
        vec2 d=p.xz-lamps[i];
        pool+=max(0.,1.-dot(d,d)/27.);
      }
      c+=base*vec3(.82,.52,.19)*pool*pool*smoothstep(.6,1.7,skyLight)*(1.-smoothstep(3.,5.,p.y));
    }
  }
  float fog=1.-exp(-haze*dist*dist);
  frag=vec4(mix(c,air,fog),coverage);
}`;

export function renderer(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true });
  if (!gl) return;
  function program(vs, fs) {
    const result = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs]
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(result, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(result);
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result));
    return result;
  }

  const depth = program(
    vertex,
    `#version 300 es
    precision highp float;
    void main(){}`
  );
  const locations = (pr) =>
    Object.fromEntries(
      ["vp", "model", "time", "eye", "hero", "lightVP", "lightweight", "haze", "skyLight", "lamps[0]"].map((k) => [
        k,
        gl.getUniformLocation(pr, k)
      ])
    );
  const sun = locations(depth);
  // A constant material lets the compiler eliminate unrelated effects, especially discard.
  const programs = Array.from({ length: 6 }, (_, kind) => {
    const pr = program(vertex, fragment(kind));
    return { pr, ...locations(pr) };
  });
  // A shared noise tile gives clouds fine edges with filtered samples even at the horizon.
  const noise = new Uint8Array(256 * 256);
  let seed = 71;
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    noise[i] = seed >>> 24;
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, noise);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.useProgram(programs[2].pr);
  gl.uniform1i(gl.getUniformLocation(programs[2].pr, "clouds"), 1);
  gl.activeTexture(gl.TEXTURE0);
  const shadowVolume = (span, depth) => multiply(
    [1 / span, 0, 0, 0, 0, 1 / span, 0, 0, 0, 0, -1 / depth, 0, 0, 0, 0, 1],
    view([0, 0, 0], unit([-0.55, 1, 0.46]))
  );
  const sunlight = shadowVolume(46, 100);
  // From the air the shadows must reach the buildings on every side.
  const aerialSunlight = shadowVolume(150, 210);
  const buffer = gl.createFramebuffer(),
    texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  let light;
  function setLightweight(enabled) {
    if (light === enabled) return;
    light = enabled;
    // Keep the sampler complete even when the shadow pass is disabled.
    const size = light ? 1 : 2048;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  }
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.enable(gl.DEPTH_TEST);
  let vp,
    eye,
    hero,
    lightVP = sunlight,
    reach = 228,
    fadeLeft, fadeRight, fadeBack, fadeFront,
    width, height, horizontal, vertical;
  const calls = [];
  function mesh(build) {
    const m = new Mesh();
    build(m);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const data = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, data);
    gl.bufferData(gl.ARRAY_BUFFER, m.bytes.subarray(0, m.count * stride), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, stride, 24);
    const indices = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    const small = m.count <= 65535;
    const type = small ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, small ? new Uint16Array(m.indices) : new Uint32Array(m.indices), gl.STATIC_DRAW);
    const count = m.indices.length;
    const { minX, minZ, maxX, maxZ } = m;
    const draw = (transform = identity, kind = 0, shadow = kind === 0 || kind === 4) => {
      // Only a surface within the camera-to-player corridor can hide the player.
      if (kind === 4 && transform === identity &&
          (maxX < fadeLeft || minX > fadeRight || maxZ < fadeBack || minZ > fadeFront)) kind = 0;
      calls.push({ vao, count, type, transform, kind, shadow });
    };
    draw.dispose = () => {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(data);
      gl.deleteBuffer(indices);
    };
    return draw;
  }
  // Keep the corners inside the far plane for every camera angle.
  const sky = mesh((m) => m.box(0, 0, 0, 0, 456, 456, 456));
  function camera(position, target, wide = 0, aim = target) {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const aspect = width / height;
    const pixels = light ? 720000 : 2400000;
    const ratio = Math.min(devicePixelRatio, light ? 1 : 1.6, Math.sqrt(pixels / (width * height)));
    const w = Math.round(width * ratio),
      h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const f = clamp(1.85 * aspect, 1.24, 1.85 - wide * 0.5);
    horizontal = Math.hypot(1, f / aspect);
    vertical = Math.hypot(1, f);
    eye = position;
    hero = [target[0], target[1] - 0.92, target[2]];
    fadeLeft = Math.min(hero[0], eye[0]) - fadeRadius;
    fadeRight = Math.max(hero[0], eye[0]) + fadeRadius;
    fadeBack = Math.min(hero[2], eye[2]) - fadeRadius;
    fadeFront = Math.max(hero[2], eye[2]) + fadeRadius;
    // The view opens up with altitude.
    const altitude = clamp((hero[1] - 5) / 25, 0, 1);
    reach = light ? 150 + 170 * altitude : 228 + 572 * altitude;
    // From the air a farther near plane keeps the thin layers of paths and lawns apart.
    const near = hero[1] > 14 ? 1 + altitude : 0.1,
      far = 1.755 * reach;
    vp = multiply(
      [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, -1 - 2 * near / far, -1, 0, 0, -2 * near, 0],
      view(eye, unit(sub(eye, aim)))
    );
  }
  function project(x, y, z) {
    const [u, v] = point(vp, [x, y, z]);
    const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (w < 0.35 || Math.abs(u) > w) return;
    return { x: ((1 + u / w) * width) / 2, y: ((1 - v / w) * height) / 2, depth: w };
  }
  function visible(x, y, z, radius) {
    const depth = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (depth < -radius || depth > reach + radius) return false;
    const u = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
    const v = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
    return Math.abs(u) <= depth + radius * horizontal && Math.abs(v) <= depth + radius * vertical;
  }
  const lamps = new Float32Array(8);
  function pass(shadow, time, skyLight) {
    let loc = shadow ? sun : null;
    for (const call of calls) {
      if (shadow && !call.shadow) continue;
      if (!shadow && loc !== programs[call.kind]) {
        loc = programs[call.kind];
        gl.useProgram(loc.pr);
        if (loc.vpFrame !== vp) {
          loc.vpFrame = vp;
          gl.uniform1i(loc.lightweight, Number(light));
          // Objects fade out completely where drawing stops.
          gl.uniform1f(loc.haze, 2.3 / reach ** 2);
          gl.uniformMatrix4fv(loc.vp, false, vp);
          gl.uniformMatrix4fv(loc.lightVP, false, lightVP);
          gl.uniform3fv(loc.eye, eye);
          gl.uniform3fv(loc.hero, hero);
          gl.uniform1f(loc.time, time);
          gl.uniform1f(loc.skyLight, skyLight);
          if (skyLight > 0 && !light) gl.uniform2fv(loc["lamps[0]"], lamps);
        }
      }
      gl.uniformMatrix4fv(loc.model, false, call.transform);
      gl.bindVertexArray(call.vao);
      gl.drawElements(gl.TRIANGLES, call.count, call.type, 0);
    }
  }
  function paint(time, skyLight = 0) {
    if (!light) {
      // Snap the shadow volume to a grid to keep nearby shadows steady while walking.
      lightVP = multiply(hero[1] > 14 ? aerialSunlight : sunlight, pose(-Math.round(hero[0]/12)*12, 0, -Math.round(hero[2]/12)*12));
      gl.useProgram(depth);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.viewport(0, 0, 2048, 2048);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(sun.vp, false, lightVP);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.2, 2);
      pass(true, time);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    const wide = reach / 228;
    sky(multiply(pose(...eye), [wide, 0, 0, 0, 0, wide, 0, 0, 0, 0, wide, 0, 0, 0, 0, 1]), 2);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    pass(false, time, skyLight);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    calls.length = 0;
  }
  return { mesh, lamps, camera, paint, project, visible, reach: () => reach, eye: () => eye, setLightweight, lightweight: () => light };
}
