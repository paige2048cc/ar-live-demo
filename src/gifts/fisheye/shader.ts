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
uniform float uWaveEdgeFade;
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
uniform float uExpressionEdgeFade;

vec2 deformExpression(vec2 source, vec4 lobe, float glassMask) {
  if (lobe.w == 0.0) return source;
  vec2 delta = source - lobe.xy;
  vec2 normalized = delta / lobe.z;
  return source - delta * (lobe.w * exp(-0.5 * dot(normalized, normalized)) * glassMask);
}

void main() {
  vec2 point = (vUv - 0.5) * uAspect;
  float radius = length(point);
  float inner = uRadius - uRim;

  // Warp along rays from the tracked focus. Fixing the inner edge keeps the
  // entire fitted stage inside the glass for every position and strength.
  vec2 glass = point / inner;
  vec2 delta = glass - uFocus;
  vec2 direction = delta / max(length(delta), 0.00001);
  float projection = dot(direction, uFocus);
  float edge = sqrt(max(0.0, 1.0 - dot(uFocus, uFocus) + projection * projection)) - projection;
  float t = min(length(delta) / max(edge, 0.00001), 1.0);
  vec2 source = uFocus + direction * edge * t * (1.0 + uStrength * t * t) / (1.0 + uStrength);
  if (radius < inner) {
    float glassMask = 1.0 - smoothstep(uExpressionEdgeFade, 1.0, radius / inner);
    source = deformExpression(source, uAngry, glassMask);
    source = deformExpression(source, uJaw, glassMask);
    source = deformExpression(source, uPucker, glassMask);
    source = deformExpression(source, uLeftEye, glassMask);
    source = deformExpression(source, uRightEye, glassMask);
  }
  // Sample both sides of each axis in original-direction glass space.
  if (radius < inner && uWaveRefraction > 0.0) {
    vec2 gridSize = vec2(textureSize(uHeight, 0));
    vec2 texel = 1.0 / gridSize;
    vec2 uv = 0.5 + glass * 0.5 * (gridSize - 1.0) * texel;
    vec2 dx = vec2(texel.x, 0.0), dy = vec2(0.0, texel.y);
    vec2 gradient = vec2(
      texture(uHeight, uv + dx).r - texture(uHeight, uv - dx).r,
      texture(uHeight, uv + dy).r - texture(uHeight, uv - dy).r
    ) * (gridSize - 1.0) * 0.25;
    float edgeFade = 1.0 - smoothstep(uWaveEdgeFade, 1.0, radius / inner);
    source += gradient * uWaveRefraction * edgeFade;
  }
  vec2 mirrorUv = 0.5 + source * inner / (uFit * uAspect);
  vec2 cameraUv = uCrop.xy + mix(vUv, mirrorUv, uProgress) * uCrop.zw;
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
