export interface Perspective3DParams {
  cardCenterX: number;
  cardCenterY: number;
  cardWidth: number;
  cardHeight: number;
  rotateXDeg: number;
  rotateYDeg: number;
  rotateZDeg: number;
  perspectiveIntensity: number; // 0.1..1.0
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function buildRotationMatrix(rxDeg: number, ryDeg: number, rzDeg: number): number[] {
  const rx = (rxDeg * Math.PI) / 180;
  const ry = (ryDeg * Math.PI) / 180;
  const rz = (rzDeg * Math.PI) / 180;

  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);

  // Combined R = Rz * Ry * Rx (3x3 column/row helper, stored row-major)
  return [
    cy * cz,
    cz * sx * sy - cx * sz,
    cx * cz * sy + sx * sz,
    cy * sz,
    cx * cz + sx * sy * sz,
    cx * sy * sz - cz * sx,
    -sy,
    cy * sx,
    cx * cy,
  ];
}

function getCameraDistance(cardW: number, cardH: number, perspectiveIntensity: number): number {
  const clamped = Math.max(0.1, Math.min(1, perspectiveIntensity));
  return Math.max(cardW, cardH) * (2.65 - clamped * 1.45);
}

function getTiltScaleCompensation(rxDeg: number, ryDeg: number, rzDeg: number): number {
  const mag = Math.hypot(rxDeg, ryDeg, rzDeg * 0.5);
  // Gently pulls card slightly back when strongly tilted so projected corners fit comfortably inside frame
  return Math.max(0.84, 1 - (mag / 45) * 0.12);
}

export function projectCardCornerToCanvas(
  localX: number,
  localY: number,
  params: Perspective3DParams
): { x: number; y: number; w: number } {
  const m = buildRotationMatrix(params.rotateXDeg, params.rotateYDeg, params.rotateZDeg);
  const scaleComp = getTiltScaleCompensation(
    params.rotateXDeg,
    params.rotateYDeg,
    params.rotateZDeg
  );
  const lx = localX * scaleComp;
  const ly = localY * scaleComp;

  const rx = m[0] * lx + m[1] * ly;
  const ry = m[3] * lx + m[4] * ly;
  const rz = m[6] * lx + m[7] * ly;

  const D = getCameraDistance(params.cardWidth, params.cardHeight, params.perspectiveIntensity);
  const w = Math.max(0.25, 1 - rz / D);

  return {
    x: params.cardCenterX + rx / w,
    y: params.cardCenterY + ry / w,
    w,
  };
}

/**
 * Intersects a screen canvas point (px, py) back onto the tilted 3D card's local 2D plane (origin at card center).
 */
export function unprojectCanvasPointToCardLocal(
  px: number,
  py: number,
  params: Perspective3DParams
): { localX: number; localY: number } {
  const m = buildRotationMatrix(params.rotateXDeg, params.rotateYDeg, params.rotateZDeg);
  const D = getCameraDistance(params.cardWidth, params.cardHeight, params.perspectiveIntensity);
  const scaleComp = getTiltScaleCompensation(
    params.rotateXDeg,
    params.rotateYDeg,
    params.rotateZDeg
  );

  // Camera sits at (0, 0, D) in card-centered world space, viewing z=0 plane.
  // Ray from camera through screen plane z=0 point (sx, sy, 0):
  // P(t) = (0,0,D) + t * (sx, sy, -D)
  const sx = px - params.cardCenterX;
  const sy = py - params.cardCenterY;

  // Normal of rotated card plane = 3rd column of R:
  const nx = m[2];
  const ny = m[5];
  const nz = m[8];

  const denom = nx * sx + ny * sy - nz * D;
  if (Math.abs(denom) < 1e-5) {
    return { localX: sx / scaleComp, localY: sy / scaleComp };
  }

  const t = (-nz * D) / denom;
  const hit: Vec3 = {
    x: t * sx,
    y: t * sy,
    z: D * (1 - t),
  };

  // Since R is orthonormal, local coords = R^T * hit
  const ux = (m[0] * hit.x + m[3] * hit.y + m[6] * hit.z) / scaleComp;
  const uy = (m[1] * hit.x + m[4] * hit.y + m[7] * hit.z) / scaleComp;
  return { localX: ux, localY: uy };
}

function buildLocalRoundedRectPerimeter(
  hw: number,
  hh: number,
  r: number
): Array<{ x: number; y: number }> {
  const safeHw = Math.max(1, hw);
  const safeHh = Math.max(1, hh);
  const safeR = Math.max(0, Math.min(r, safeHw, safeHh));
  const points: Array<{ x: number; y: number }> = [];
  if (safeR <= 0.5) {
    points.push(
      { x: -safeHw, y: -safeHh },
      { x: safeHw, y: -safeHh },
      { x: safeHw, y: safeHh },
      { x: -safeHw, y: safeHh }
    );
    return points;
  }
  const arcSteps = 12;
  const cornerCenters = [
    { cx: -safeHw + safeR, cy: -safeHh + safeR, startAngle: Math.PI, endAngle: Math.PI * 1.5 },
    { cx: safeHw - safeR, cy: -safeHh + safeR, startAngle: Math.PI * 1.5, endAngle: Math.PI * 2 },
    { cx: safeHw - safeR, cy: safeHh - safeR, startAngle: 0, endAngle: Math.PI * 0.5 },
    { cx: -safeHw + safeR, cy: safeHh - safeR, startAngle: Math.PI * 0.5, endAngle: Math.PI },
  ];
  for (const c of cornerCenters) {
    for (let i = 0; i <= arcSteps; i++) {
      const angle = c.startAngle + ((c.endAngle - c.startAngle) * i) / arcSteps;
      points.push({
        x: c.cx + Math.cos(angle) * safeR,
        y: c.cy + Math.sin(angle) * safeR,
      });
    }
  }
  return points;
}

function traceProjectedPolygon(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>
): void {
  points.forEach((c, idx) => {
    if (idx === 0) ctx.moveTo(c.x, c.y);
    else ctx.lineTo(c.x, c.y);
  });
  ctx.closePath();
}

export function drawProjected3DShadow(
  ctx: CanvasRenderingContext2D,
  params: Perspective3DParams,
  shadowIntensity: number,
  cornerRadius: number,
  scaleToRef: number,
  shadowOffsetX = 0,
  shadowOffsetY = 0.5,
  canvasWidth = ctx.canvas.width,
  canvasHeight = ctx.canvas.height
): void {
  if (shadowIntensity <= 0.01) return;
  const hw = params.cardWidth / 2;
  const hh = params.cardHeight / 2;
  const r = Math.max(0, Math.min(cornerRadius, hw, hh));

  const localPerimeter = buildLocalRoundedRectPerimeter(hw, hh, r);
  const projectedCard = localPerimeter.map((p) => projectCardCornerToCanvas(p.x, p.y, params));

  // Keep shadow caster strictly inside the clipped-out card perimeter in local space so no
  // unblurred black edge ever leaks outside at any 3D tilt angle or cardScale size.
  const localInset = Math.min(2.5, hw * 0.04, hh * 0.04);
  const casterPerimeter = buildLocalRoundedRectPerimeter(
    Math.max(1, hw - localInset),
    Math.max(1, hh - localInset),
    Math.max(0, r - localInset)
  );
  const projectedCaster = casterPerimeter.map((p) => projectCardCornerToCanvas(p.x, p.y, params));

  const maxOffset = 34 * shadowIntensity * scaleToRef;
  const tiltShiftX = Math.round(-params.rotateYDeg * 0.55 * scaleToRef + shadowOffsetX * maxOffset);
  const tiltShiftY = Math.round(
    Math.max(0, params.rotateXDeg) * 0.45 * shadowIntensity * scaleToRef +
      shadowOffsetY * maxOffset
  );

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, canvasWidth, canvasHeight);
  traceProjectedPolygon(ctx, projectedCard);
  ctx.clip('evenodd');

  // Pass 1: Controlled ambient spread
  ctx.beginPath();
  traceProjectedPolygon(ctx, projectedCaster);
  ctx.fillStyle = '#000000';
  ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.88, 0.62 * shadowIntensity).toFixed(2)})`;
  ctx.shadowBlur = Math.max(
    1,
    Math.round((52 + Math.abs(params.rotateYDeg) * 0.45) * shadowIntensity * scaleToRef)
  );
  ctx.shadowOffsetX = tiltShiftX;
  ctx.shadowOffsetY = tiltShiftY;
  ctx.fill();

  // Pass 2: Concentrated dark umbra hugging the video card edges
  ctx.beginPath();
  traceProjectedPolygon(ctx, projectedCaster);
  ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.95, 0.72 * shadowIntensity).toFixed(2)})`;
  ctx.shadowBlur = Math.max(1, Math.round(16 * shadowIntensity * scaleToRef));
  ctx.shadowOffsetX = Math.round(tiltShiftX * 0.35);
  ctx.shadowOffsetY = Math.round(tiltShiftY * 0.35);
  ctx.fill();

  ctx.restore();
}

interface GLPipeline {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext | WebGLRenderingContext;
  isWebGL2: boolean;
  maxTextureSize: number;
  anisoExt: EXT_texture_filter_anisotropic | null;
  maxAniso: number;
  program: WebGLProgram;
  texture: WebGLTexture;
  posBuffer: WebGLBuffer;
  uvBuffer: WebGLBuffer;
  aPos: number;
  aUv: number;
  uLightTilt: WebGLUniformLocation | null;
  uTex: WebGLUniformLocation | null;
}

let sharedGLPipeline: GLPipeline | null = null;
let webglUnavailable = false;

function getOrCreateGLPipeline(): GLPipeline | null {
  if (webglUnavailable || typeof document === 'undefined') return null;
  if (sharedGLPipeline) {
    if (!sharedGLPipeline.gl.isContextLost()) {
      return sharedGLPipeline;
    }
    sharedGLPipeline = null;
  }

  const canvas = document.createElement('canvas');
  const ctxAttrs: WebGLContextAttributes = {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  };
  let isWebGL2 = false;
  let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
  const gl2 = canvas.getContext('webgl2', ctxAttrs);
  if (gl2) {
    gl = gl2;
    isWebGL2 = true;
  } else {
    gl = canvas.getContext('webgl', ctxAttrs);
  }

  if (!gl) {
    webglUnavailable = true;
    return null;
  }

  const vsSrc = `
    attribute vec4 a_pos;
    attribute vec2 a_uv;
    varying vec2 v_uv;
    void main() {
      gl_Position = a_pos;
      v_uv = a_uv;
    }
  `;

  const fsSrc = `
    precision highp float;
    uniform sampler2D u_tex;
    uniform vec2 u_lightTilt;
    varying vec2 v_uv;
    void main() {
      vec4 texel = texture2D(u_tex, v_uv);
      float grad = (v_uv.x - 0.5) * u_lightTilt.x + (v_uv.y - 0.5) * u_lightTilt.y;
      float light = clamp(1.0 + grad * 0.14, 0.86, 1.10);
      gl_FragColor = vec4(texel.rgb * light, texel.a);
    }
  `;

  const compile = (type: number, src: string) => {
    const sh = gl!.createShader(type);
    if (!sh) return null;
    gl!.shaderSource(sh, src);
    gl!.compileShader(sh);
    if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) {
      gl!.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    webglUnavailable = true;
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    webglUnavailable = true;
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    webglUnavailable = true;
    return null;
  }

  const texture = gl.createTexture();
  const posBuffer = gl.createBuffer();
  const uvBuffer = gl.createBuffer();
  if (!texture || !posBuffer || !uvBuffer) {
    webglUnavailable = true;
    return null;
  }

  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
  const anisoExt = isWebGL2 ? gl.getExtension('EXT_texture_filter_anisotropic') : null;
  const maxAniso = anisoExt
    ? Math.min(8, Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1)
    : 1;

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    isWebGL2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (anisoExt && maxAniso > 1) {
    gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    gl.STATIC_DRAW
  );

  sharedGLPipeline = {
    canvas,
    gl,
    isWebGL2,
    maxTextureSize,
    anisoExt,
    maxAniso,
    program,
    texture,
    posBuffer,
    uvBuffer,
    aPos: gl.getAttribLocation(program, 'a_pos'),
    aUv: gl.getAttribLocation(program, 'a_uv'),
    uLightTilt: gl.getUniformLocation(program, 'u_lightTilt'),
    uTex: gl.getUniformLocation(program, 'u_tex'),
  };

  return sharedGLPipeline;
}

export function getMax3DTextureEdge(): number {
  const pipe = getOrCreateGLPipeline();
  if (!pipe) return 2048;
  return Math.min(4096, Math.max(2048, pipe.maxTextureSize));
}

/**
 * Projects a flat offscreen cardCanvas in true vanishing-point 3D perspective onto the target 2D canvas.
 */
export function compositeCardIn3DPerspective(
  targetCtx: CanvasRenderingContext2D,
  cardCanvas: HTMLCanvasElement,
  canvasWidth: number,
  canvasHeight: number,
  params: Perspective3DParams
): boolean {
  const pipe = getOrCreateGLPipeline();
  if (!pipe) return false;

  const { gl, canvas, isWebGL2 } = pipe;
  if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
  }

  const hw = params.cardWidth / 2;
  const hh = params.cardHeight / 2;

  const tl = projectCardCornerToCanvas(-hw, -hh, params);
  const tr = projectCardCornerToCanvas(hw, -hh, params);
  const bl = projectCardCornerToCanvas(-hw, hh, params);
  const br = projectCardCornerToCanvas(hw, hh, params);

  const toClip = (p: { x: number; y: number; w: number }) => {
    const ndcX = (p.x / canvasWidth) * 2 - 1;
    const ndcY = 1 - (p.y / canvasHeight) * 2;
    return [ndcX * p.w, ndcY * p.w, 0, p.w];
  };

  const verts = new Float32Array([
    ...toClip(tl),
    ...toClip(tr),
    ...toClip(bl),
    ...toClip(br),
  ]);

  gl.viewport(0, 0, canvasWidth, canvasHeight);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.useProgram(pipe.program);

  gl.bindTexture(gl.TEXTURE_2D, pipe.texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cardCanvas);
  if (isWebGL2) {
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  gl.uniform1i(pipe.uTex, 0);

  gl.uniform2f(
    pipe.uLightTilt,
    Math.max(-1, Math.min(1, -params.rotateYDeg / 25)),
    Math.max(-1, Math.min(1, -params.rotateXDeg / 25))
  );

  gl.bindBuffer(gl.ARRAY_BUFFER, pipe.posBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(pipe.aPos);
  gl.vertexAttribPointer(pipe.aPos, 4, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, pipe.uvBuffer);
  gl.enableVertexAttribArray(pipe.aUv);
  gl.vertexAttribPointer(pipe.aUv, 2, gl.FLOAT, false, 0, 0);

  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  targetCtx.drawImage(canvas, 0, 0);
  return true;
}
