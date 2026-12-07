import { SURFACE } from './config.ts';
import { surfaceShader } from './surface.ts';

export const vertexShader = `#version 300 es
out vec2 vUv;
void main() {
  vec2 vertex = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vertex * 2.0 - 1.0, 0.0, 1.0);
  vUv = vec2(vertex.x, 1.0 - vertex.y);
}
`;

export const fragmentShader = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 color;
uniform sampler2D uCamera;
uniform highp sampler2D uHeight;
uniform float uWaveRefraction;
uniform vec2 uAspect;
uniform vec4 uCrop;
uniform vec2 uFocus;
uniform float uRadius;
uniform float uRim;
uniform float uFit;
uniform float uStrength;
uniform float uProgress;
uniform float uVignette;
uniform float uGlare;
uniform vec3 uBackground;
uniform vec3 uRimColor;
uniform vec4 uJaw;
uniform vec4 uLeftEye;
uniform vec4 uRightEye;
uniform vec4 uPucker;
uniform vec4 uAngry;
uniform vec4 uPokes[2];
uniform vec3 uPokeShape[2];


${surfaceShader}

void main() {
  vec2 point = (vUv - 0.5) * uAspect;
  float radius = length(point);
  float inner = uRadius - uRim;

  vec2 glass = point / inner;
  // Preserve the calibrated base image. Derive the change under load from
  // the normals before and after adding both finger depressions.
  vec2 localSlope = expressionGradient(glass, uJaw) + expressionGradient(glass, uPucker) +
    expressionGradient(glass, uLeftEye) + expressionGradient(glass, uRightEye) + expressionGradient(glass, uAngry);
  if (uWaveRefraction > 0.0) {
    vec2 gridSize = vec2(textureSize(uHeight, 0));
    vec2 texel = 1.0 / gridSize;
    vec2 uv = 0.5 + glass * 0.5 * (gridSize - 1.0) * texel;
    vec2 dx = vec2(texel.x, 0.0), dy = vec2(0.0, texel.y);
    localSlope += vec2(
      texture(uHeight, uv + dx).r - texture(uHeight, uv - dx).r,
      texture(uHeight, uv + dy).r - texture(uHeight, uv - dy).r
    ) * (gridSize - 1.0) * (0.25 * uWaveRefraction);
  }
  vec2 slope = baseGradient(glass, uFocus, uStrength) + localSlope;
  if (radius < inner && (uPokes[0].w > 0.0 || uPokes[1].w > 0.0)) {
    vec3 support = rimSupport(glass);
    vec2 loadSlope = pressGradient(glass, uPokes[0], uPokeShape[0], support) +
      pressGradient(glass, uPokes[1], uPokeShape[1], support);
    slope += pressReflection(glass, localSlope, loadSlope);
  }
  vec2 surfaceSample = mix(glass * uFit, glass + slope, uProgress);
  vec2 mirrorUv = 0.5 + surfaceSample * inner / (uFit * uAspect);
  vec2 cameraUv = uCrop.xy + mirrorUv * uCrop.zw;
  float edgeWidth = ${SURFACE.textureEdgeWidth} * clamp(uProgress, 0.0, 1.0);
  if (edgeWidth > 0.0) {
    vec2 centered = cameraUv - 0.5;
    float knee = 0.5 - edgeWidth;
    vec2 outside = max(abs(centered) - knee, 0.0);
    vec2 t = outside / edgeWidth;
    cameraUv = 0.5 + sign(centered) * (min(abs(centered), knee) + outside * inversesqrt(1.0 + t * t));
  }
  vec3 image = texture(uCamera, cameraUv).rgb;

  float shade = smoothstep(0.64, 1.0, radius / inner);
  float diagonal = dot(point / inner, normalize(vec2(0.81, 0.59)));
  float reflection = smoothstep(-0.47, -0.29, diagonal) * (1.0 - smoothstep(-0.24, -0.09, diagonal));
  vec3 glassColor = mix(image * (1.0 - uVignette * shade), vec3(0.92, 0.97, 1.0), uGlare * reflection);
  float aa = fwidth(radius);
  float rimPosition = clamp((radius - inner) / uRim, 0.0, 1.0);
  float bevel = sin(rimPosition * 3.141593);
  vec3 rimColor = uRimColor * (0.44 + 0.50 * bevel - 0.20 * point.y / uRadius);
  color = vec4(mix(image, glassColor, clamp(uProgress, 0.0, 1.0)), 1.0);
  color.rgb = mix(color.rgb, rimColor, clamp(uProgress, 0.0, 1.0) * smoothstep(inner - aa, inner + aa, radius));
  color.rgb = mix(color.rgb, uBackground, clamp(uProgress, 0.0, 1.0) * smoothstep(uRadius - aa, uRadius + aa, radius));
}
`;
