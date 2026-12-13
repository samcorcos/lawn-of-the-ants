// A specimen has one shared, indexed surface. The viewer owns no game state.
const showModel = (() => {
  const viewers = new WeakMap();

  function unpack(data) {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const header = new DataView(bytes.buffer);
    const n = header.getUint32(0, true), t = header.getUint32(4, true);
    if (!n || !t || bytes.length !== 8 + 12 * (n + t)) throw new Error('Invalid scan length');
    const xyz = new Float32Array(bytes.buffer, 8, 3 * n);
    const faces = new Uint32Array(bytes.buffer, 8 + 12 * n, 3 * t);
    const normals = new Float32Array(3 * n);
    let width = 0, height = 0;
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i] * 3, b = faces[i + 1] * 3, c = faces[i + 2] * 3;
      if (Math.max(a, b, c) >= xyz.length) throw new Error('Invalid scan triangle');
      const x = xyz[b] - xyz[a], y = xyz[b + 1] - xyz[a + 1], z = xyz[b + 2] - xyz[a + 2];
      const u = xyz[c] - xyz[a], v = xyz[c + 1] - xyz[a + 1], w = xyz[c + 2] - xyz[a + 2];
      // The unnormalized cross product weights each triangle by twice its area.
      const nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u;
      for (let j = i; j < i + 3; j++) {
        const k = 3 * faces[j];
        normals[k] += nx;
        normals[k + 1] += ny;
        normals[k + 2] += nz;
      }
    }
    for (let i = 0; i < xyz.length; i += 3) {
      width = Math.max(width, Math.abs(xyz[i]));
      height = Math.max(height, Math.abs(xyz[i + 1]));
      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
      for (let j = i; j < i + 3; j++) normals[j] /= length;
    }
    return { xyz, faces, normals, width, height };
  }

  // The light looks at the same origin as the lens. Its orthographic depth
  // pass keeps the antennae, legs and recessed joints casting onto the shell.
  function studio(gl) {
    const vertex = `#version 300 es
      layout(location=0) in vec3 position;
      layout(location=1) in vec3 normal;
      uniform mat3 orbit;
      uniform vec2 scale;
      uniform bool casting;
      out vec3 N, P, shadow;
      void main() {
        P = orbit * position;
        N = orbit * normal;
        vec3 light = normalize(vec3(-.55,.71,.68));
        vec3 right = normalize(cross(vec3(0,1,0),light));
        vec3 up = cross(light,right);
        vec3 clip = vec3(dot(right,P), dot(up,P), -dot(light,P)) * .56;
        shadow = .5 + .5 * clip;
        gl_Position = vec4(casting ? clip : vec3(P.xy * scale, -.56 * P.z), 1.);
      }`;
    const fragment = `#version 300 es
      precision highp float;
      precision highp sampler2DShadow;
      uniform sampler2DShadow depth;
      in vec3 N, P, shadow;
      out vec4 frag;
      float panel(vec3 reflection,vec3 axis,float power) {
        return pow(max(0.,dot(reflection,normalize(axis))),power);
      }
      void main() {
        vec3 n = normalize(N);
        if (n.z < 0.) n = -n;
        vec3 r = reflect(vec3(0,0,-1), n);
        float sun = max(0., dot(n,normalize(vec3(-.55,.71,.68))));
        float rim = pow(1. - n.z, 3.);
        float open = 0.;
        float bias = min(.008, .00024 + .00146 * sqrt(max(0.,1.-sun*sun)) / max(.05,sun));
        vec3 uv = shadow - vec3(0.,0.,bias);
        for (int y=-1; y<=1; y++) for(int x=-1; x<=1; x++)
          open += texture(depth, uv + vec3(float(x),float(y),0.) / 1536.) / 9.;
        // Warm key, soft copper bounce and two narrow cool strip reflections.
        vec3 bronze = vec3(.117,.046,.019);
        vec3 c = bronze * (.12 + .11*n.z + .12*n.y + 1.24*sun*open);
        c += vec3(.046,.018,.008) * max(0., -n.y);
        c += vec3(.43,.67,.76) * (.15+.65*rim) * smoothstep(.18,1.,n.x);
        c += vec3(1.,.71,.37) * (.21 + .66*open) * rim;
        c += vec3(1.,.76,.48) * open * (1.21*pow(sun,35.) + .28*panel(r,vec3(-.67,.54,.42),13.));
        c += vec3(1.,.91,.78) * open * 1.55 * panel(r,vec3(-.67,.54,.42),74.);
        c += vec3(.62,.78,.87) * panel(r,vec3(.85,.43,-.24),23.);
        c += vec3(1.,.64,.34) * .43 * panel(r,vec3(-.42,-.87,-.33),29.);
        c *= (.73 + .27*open) * (.89 + .23*P.z);
        c = max(c, vec3(.006));
        frag = vec4(pow(1. - exp(-1.55*c), vec3(.4545)),1.);
      }`;
    function program(source) {
      const p = gl.createProgram();
      for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, source]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(p, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      return { p, orbit: gl.getUniformLocation(p, 'orbit'), scale: gl.getUniformLocation(p, 'scale'),
        casting: gl.getUniformLocation(p, 'casting') };
    }
    const shadow = program('#version 300 es\nvoid main(){}'), lit = program(fragment);
    const buffers = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()];
    const map = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 1536, 1536);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('Depth map unavailable');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    let bound;
    return (mesh, orbit, x, y) => {
      if (mesh !== bound) {
        for (let i = 0; i < 2; i++) {
          gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]);
          gl.bufferData(gl.ARRAY_BUFFER, mesh ? (i ? mesh.normals : mesh.xyz) : 0, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[2]);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh ? mesh.faces : 0, gl.STATIC_DRAW);
        bound = mesh;
      }
      for (const pass of [shadow, lit]) {
        const casting = pass === shadow;
        gl.bindFramebuffer(gl.FRAMEBUFFER, casting ? fbo : null);
        gl.viewport(0, 0, casting ? 1536 : gl.drawingBufferWidth, casting ? 1536 : gl.drawingBufferHeight);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (!mesh) continue;
        gl.useProgram(pass.p);
        gl.uniformMatrix3fv(pass.orbit, false, orbit);
        gl.uniform2f(pass.scale, x, y);
        gl.uniform1i(pass.casting, casting);
        gl.drawElements(gl.TRIANGLES, mesh.faces.length, gl.UNSIGNED_INT, 0);
      }
    };
  }

  // Keep the same orbit and zoom on machines without WebGL. Plot the actual
  // measured vertices, depth-tested at each pixel, as a lighter point study.
  function points(ctx) {
    let image, depth;
    return (mesh, m, sx, sy) => {
      const { width: w, height: h } = ctx.canvas;
      ctx.clearRect(0, 0, w, h);
      if (!mesh) return;
      if (!image || image.width !== w || image.height !== h) {
        image = ctx.createImageData(w, h);
        depth = new Float32Array(w * h);
      }
      depth.fill(-2);
      const pixels = image.data, p = mesh.xyz;
      pixels.fill(0);
      const radius = Math.min(4, Math.max(1, Math.round(w / 530)));
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i], y = p[i + 1], z = p[i + 2];
        const u = Math.floor(w * .5 * (1 + sx * (m[0]*x + m[3]*y + m[6]*z)));
        const v = Math.floor(h * .5 * (1 - sy * (m[1]*x + m[4]*y + m[7]*z)));
        const d = m[2]*x + m[5]*y + m[8]*z;
        const light = .65 + .43 * d;
        for (let a = -radius; a <= radius; a++) for (let b = -radius; b <= radius; b++) {
          if (u+a < 0 || u+a >= w || v+b < 0 || v+b >= h || a*a+b*b > radius*radius) continue;
          const k = (v+b)*w + u+a;
          if (depth[k] >= d) continue;
          depth[k] = d;
          pixels[4*k] = 244*light;
          pixels[4*k+1] = 188*light;
          pixels[4*k+2] = 119*light;
          pixels[4*k+3] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
    };
  }

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
    let paint, mesh, frame, initialOrbit, zoom = 1;
    const orbit = new Float32Array(9), touches = new Map();
    function setup() {
      if (!gl) {
        paint = points(canvas.getContext('2d'));
        canvas.dataset.renderer = 'points';
        return;
      }
      try {
        paint = studio(gl);
        canvas.dataset.renderer = 'webgl2';
      } catch (error) {
        console.warn('Specimen rendering unavailable.', error);
        canvas.dataset.renderer = 'unavailable';
      }
    }
    setup();
    function draw() {
      frame = 0;
      if (!paint) return;
      const ratio = Math.min(window.devicePixelRatio || 1, gl ? 2 : 1.5);
      const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
      if (!w || !h) return;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const size = mesh ? .85 * zoom * Math.min(w / mesh.width, h / mesh.height) : 1;
      paint(mesh, orbit, size / w, size / h);
    }
    function invalidate() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      paint = null;
      canvas.dataset.renderer = 'lost';
    });
    canvas.addEventListener('webglcontextrestored', () => {
      setup();
      invalidate();
    });
    new ResizeObserver(invalidate).observe(canvas);
    const controls = {
      reset() {
        zoom = 1;
        orbit.set(initialOrbit || [1,0,0, 0,1,0, 0,0,1]);
        invalidate();
      },
      zoom(factor) {
        zoom = Math.max(.35, Math.min(5, zoom * factor));
        invalidate();
      },
    };
    function rotate(dx, dy) {
      // Rotate in camera space, including after turning the specimen over.
      const c = Math.cos(dx), s = Math.sin(dx), a = Math.cos(dy), b = Math.sin(dy);
      for (let i = 0; i < 9; i += 3) {
        const x = orbit[i], y = orbit[i + 1], z = orbit[i + 2];
        const depth = c*z - s*x;
        orbit[i] = c*x + s*z;
        orbit[i + 1] = a*y - b*depth;
        orbit[i + 2] = b*y + a*depth;
      }
      invalidate();
    }
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => {
      if (!mesh || e.button !== 0 || touches.size >= 2) return;
      canvas.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, e);
    });
    canvas.addEventListener('pointermove', (e) => {
      const prev = touches.get(e.pointerId);
      if (!prev) return;
      touches.set(e.pointerId, e);
      if (touches.size === 2) {
        const other = [...touches.values()].find((p) => p !== e);
        const distance = (p) => Math.max(1, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY));
        controls.zoom(distance(e) / distance(prev));
      } else {
        const speed = Math.PI / Math.min(canvas.clientWidth, canvas.clientHeight);
        rotate((e.clientX - prev.clientX) * speed, (e.clientY - prev.clientY) * speed);
      }
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(type, (e) => touches.delete(e.pointerId));
    canvas.addEventListener('wheel', (e) => {
      if (!mesh) return;
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1);
      controls.zoom(Math.exp(-.0016 * dy));
    }, { passive: false });
    canvas.addEventListener('dblclick', controls.reset);
    canvas.addEventListener('keydown', (e) => {
      if (!mesh || e.metaKey || e.ctrlKey || e.altKey) return;
      const step = e.shiftKey ? .4 : .12;
      switch (e.key) {
        case 'ArrowLeft': rotate(-step, 0); break;
        case 'ArrowRight': rotate(step, 0); break;
        case 'ArrowUp': rotate(0, -step); break;
        case 'ArrowDown': rotate(0, step); break;
        case '=': case '+': controls.zoom(1.16); break;
        case '-': controls.zoom(1 / 1.16); break;
        case 'Home': case '0': controls.reset(); break;
        default: return;
      }
      e.preventDefault();
    });
    return (model) => {
      touches.clear();
      mesh = model ? unpack(model.data) : null;
      initialOrbit = model?.initialOrbit;
      controls.reset();
      return controls;
    };
  }

  return function showModel(canvas, model) {
    if (!viewers.has(canvas)) viewers.set(canvas, create(canvas));
    return viewers.get(canvas)(model);
  };
})();
