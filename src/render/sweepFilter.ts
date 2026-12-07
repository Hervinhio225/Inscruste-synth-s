import { Filter, GlProgram } from 'pixi.js';

// Balayage de lumière : une bande claire qui traverse le calque, sur sa seule partie visible.
const vertex = `in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vPos;
out float vAspect;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
void main(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
  vPos = aPosition;
  vAspect = uOutputFrame.w / max(uOutputFrame.z, 1.0);
}`;

const fragment = `in vec2 vTextureCoord;
in vec2 vPos;
in float vAspect;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform float uPos;
uniform float uWidth;
uniform float uSlope;
uniform float uAlpha;
uniform vec3 uColor;
void main(void) {
  vec4 c = texture(uTexture, vTextureCoord);
  float t = vPos.x + (vPos.y - 0.5) * uSlope * vAspect;
  float d = abs(t - uPos) / max(uWidth * 0.5, 0.001);
  float k = (1.0 - smoothstep(0.0, 1.0, d)) * uAlpha;
  finalColor = vec4(min(c.rgb + uColor * k * c.a, vec3(c.a)), c.a);
}`;

export function createSweepFilter(): Filter {
  return new Filter({
    glProgram: GlProgram.from({ vertex, fragment, name: 'incruste-sweep' }),
    resources: {
      sweepUniforms: {
        uPos: { value: 0, type: 'f32' },
        uWidth: { value: 0.2, type: 'f32' },
        uSlope: { value: 0.3, type: 'f32' },
        uAlpha: { value: 0.6, type: 'f32' },
        uColor: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
      },
    },
  });
}

export function updateSweep(f: Filter, pos: number, width: number, angleDeg: number, alpha: number, rgb: [number, number, number]) {
  const u = f.resources.sweepUniforms.uniforms;
  u.uPos = pos;
  u.uWidth = width;
  u.uSlope = Math.tan((angleDeg * Math.PI) / 180);
  u.uAlpha = alpha;
  (u.uColor as Float32Array).set(rgb);
}
