const cellVertex = `#version 300 es
layout(location=0) in vec2 site;
layout(location=1) in vec4 box;
uniform vec2 size;
flat out vec2 center;
flat out int id;
void main(){
  vec2 p=vec2((gl_VertexID&1)==0?box.x:box.z,gl_VertexID<2?box.y:box.w);
  if(box.x>box.z) p=vec2(-1.);
  gl_Position=vec4(p/size*2.-1.,0.,1.);
  center=site;
  id=gl_InstanceID;
}`;
const cellFragment = `#version 300 es
precision highp float;
precision highp int;
flat in vec2 center;
flat in int id;
uniform float depthScale;
uniform bool radial;
out vec4 color;
void main(){
  vec2 d=gl_FragCoord.xy-center;
  gl_FragDepth=length(d)*depthScale;
  color=vec4(float(id&255),float((id>>8)&255),float(id>>16),clamp(128.+(radial?128.-length(d)*depthScale*43000.:(d.y-d.x)*depthScale*14500.),0.,255.))/255.;
}`;
const screenVertex = `#version 300 es
void main(){
 gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
}`;
const screenFragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D ids;
uniform sampler2D colors;
uniform int style;
out vec4 color;
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy), end=textureSize(ids,0)-1;
 vec4 sampleId=texelFetch(ids,p,0);
 vec3 code=sampleId.rgb;
 ivec3 bytes=ivec3(round(code*255.));
 vec3 rgb=texelFetch(colors,ivec2(bytes.x,bytes.y+bytes.z*256),0).rgb;
 if(style>0){
   float light=sampleId.a-.5;
   rgb=rgb*(.92+.89*light)+vec3(.09)*max(0.,light);
   if(style==2){
     float noise=fract(52.982*fract(dot(vec2(p),vec2(.06711056,.00583715))))-.5;
     rgb+=noise*.085+vec3(.055,.026,.11)*(.5+light);
   }
 }
 bool a=texelFetch(ids,min(p+ivec2(1,0),end),0).rgb!=code;
 bool b=texelFetch(ids,min(p+ivec2(0,1),end),0).rgb!=code;
 bool c=texelFetch(ids,max(p-ivec2(1,0),ivec2(0)),0).rgb!=code;
 bool d=texelFetch(ids,max(p-ivec2(0,1),ivec2(0)),0).rgb!=code;
 float edge=(float(a)+float(b)+float(c)+float(d))*.52;
 color=vec4(mix(rgb,vec3(.031,.055,.071),min(1.,edge)),1.);
}`;

function denseRenderer() {
  const surface = document.createElement("canvas");
  const gl = surface.getContext("webgl2", { alpha: false, antialias: false, depth: false });
  if (!gl) return null;
  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const cells = program(cellVertex, cellFragment),
    screen = program(screenVertex, screenFragment);
  const size = gl.getUniformLocation(cells, "size"),
    depthScale = gl.getUniformLocation(cells, "depthScale");
  const radial = gl.getUniformLocation(cells, "radial");
  const style = gl.getUniformLocation(screen, "style");
  gl.useProgram(screen);
  gl.uniform1i(gl.getUniformLocation(screen, "colors"), 1);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 0 ? 2 : 4, gl.FLOAT, false, 24, i * 8);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.bindVertexArray(null);
  const target = gl.createFramebuffer(),
    depth = gl.createRenderbuffer();
  function texture(unit) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
    return tex;
  }
  const ids = texture(0);
  texture(1);
  gl.disable(gl.DITHER);
  const limit = Math.min(
    gl.getParameter(gl.MAX_TEXTURE_SIZE),
    gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
  );
  function nTooLarge(n, w, h) {
    return Math.max(w, h, Math.ceil(n / 256)) > limit;
  }
  let width = 0,
    height = 0,
    rgba;
  function paint(g, scene, w, h, vertices) {
    if (gl.isContextLost() || nTooLarge(scene.points.length, w, h)) return false;
    const points = scene.points,
      n = points.length;
    if (!rgba || rgba.length !== Math.ceil(n / 256) * 1024)
      rgba = new Uint8Array(Math.ceil(n / 256) * 1024);
    // Render at CSS pixel density. Coordinates here are bottom-up.
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    if (width !== w || height !== h) {
      surface.width = width = w;
      surface.height = height = h;
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ids, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    for (let i = 0; i < n; i++) {
      const p = points[i];
      const bright = scene.matches
        ? scene.matches.has(p.node.id)
        : scene.chosen !== null
          ? p.near || p.node.id === scene.chosen
          : p.node.emphasis;
      const shade = bright ? 1 : scene.matches || scene.chosen !== null ? 0.19 : 0.68;
      const rgb = p.palette.rgb;
      rgba[i * 4] = rgb[0] * shade;
      rgba[i * 4 + 1] = rgb[1] * shade;
      rgba[i * 4 + 2] = rgb[2] * shade;
      rgba[i * 4 + 3] = 255;
    }

    gl.useProgram(cells);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(radial, scene.shading === "center" ? 1 : 0);
    gl.uniform2f(size, w, h);
    gl.uniform1f(depthScale, 0.58 / Math.hypot(w, h));
    gl.bindVertexArray(vao);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(screen);
    gl.uniform1i(style, scene.shading === "flat" ? 0 : scene.theme === "glow" ? 2 : 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      256,
      rgba.length / 1024,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      rgba,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    g.drawImage(surface, 0, 0, w, h);
    return true;
  }
  return {
    paint,
    destroy() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

function denseLinks(g, scene, w, h, zoom) {
  const selected = scene.chosen !== null;
  g.strokeStyle = selected ? "#1e2c33" : "#30444c";
  g.lineWidth = 1;
  const special = [];
  g.beginPath();
  for (const e of scene.edges) {
    const { a, b } = e;
    if (a.node.id === scene.chosen || b.node.id === scene.chosen || a === b || e.lane !== 0) {
      special.push(e);
      continue;
    }
    if ((a.x < 0 && b.x < 0) || (a.x > w && b.x > w) || (a.y < 0 && b.y < 0) || (a.y > h && b.y > h))
      continue;
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
  }
  g.stroke();
  for (const e of special)
    line(g, e, e.a.node.id === scene.chosen || e.b.node.id === scene.chosen, selected);
  const groups = new Map();
  for (const p of scene.points) {
    const { x, y, radius: r } = p;
    if (x < -r || x > w + r || y < -r || y > h + r) continue;
    const dim = scene.matches
      ? !scene.matches.has(p.node.id)
      : selected && p.node.id !== scene.chosen && !p.near;
    const color = dim ? p.palette.dark : p.palette.solid;
    if (!groups.has(color)) groups.set(color, new Path2D());
    const path = groups.get(color);
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, Math.PI * 2);
  }
  for (const [color, path] of groups) {
    g.fillStyle = color;
    g.fill(path);
  }
  denseLabels(g, scene, w, h, zoom);
}

// Detail follows focus. Place the selected label first, then admit only
// labels that fit fully inside the canvas and don't occlude earlier ones.
function denseLabels(g, scene, w, h, zoom) {
  const selected = scene.byId.get(scene.chosen);
  if (!selected && !scene.matches && zoom < 3) return;
  const labels = [],
    used = new Set();
  function add(p) {
    const x = p.x,
      y = p.y;
    if (x < 0 || x > w || y < 0 || y > h) return;
    const ix = Math.floor(x / 68),
      iy = Math.floor(y / 21);
    if (used.has(ix + 65536 * iy)) return;
    if (p !== selected && (x < 72 || x > w - 72 || y < 16 || y > h - 32)) return;
    for (let dx = -2; dx <= 2; dx++)
      for (let dy = -2; dy <= 2; dy++) used.add(ix + dx + 65536 * (iy + dy));
    labels.push(p);
  }
  if (selected) add(selected);
  for (const p of scene.points) if (p.near || scene.matches?.has(p.node.id)) add(p);
  if (!selected && !scene.matches && zoom >= 3) for (const p of scene.points) add(p);
  g.font = "bold 13px system-ui";
  g.lineJoin = "round";
  g.lineWidth = 3;
  for (let i = labels.length - 1; i >= 0; i--) {
    const p = labels[i],
      x = p.x,
      y = p.y;
    const half = Math.min(61, g.measureText(p.caption).width / 2) + 9;
    const tx = Math.max(half, Math.min(w - half, x)),
      ty = y + 35 < h ? y + 21 : y - 21;
    g.strokeStyle = p === selected ? paper : ink;
    g.beginPath();
    g.arc(x, y, 5, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = p.palette.solid;
    g.fill();
    g.beginPath();
    g.roundRect(tx - half, ty - 11, half * 2, 22, 7);
    g.fillStyle = p === selected ? paper : ink;
    g.fill();
    g.fillStyle = p === selected ? ink : paper;
    g.fillText(p.caption, tx, ty, 122);
  }
}
