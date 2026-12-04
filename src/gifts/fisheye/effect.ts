import { normalizedToStagePixel, type Point } from '../../shared/stage.ts';
import type { ResourceScope } from '../resources.ts';
import type { GiftFrame, ParameterValue } from '../types.ts';
import { FACE_EXPRESSION_WARP, FISHEYE, FISHEYE_PARAMETERS, HEIGHT_FIELD, fisheyeParameter, type FisheyeParameter } from './config.ts';
import { FisheyeExpressions } from './expressions.ts';
import { MirrorHeightField } from './height-field.ts';
import { fragmentShader, vertexShader } from './shader.ts';

function compile(gl: WebGL2RenderingContext, type: number, source: string, resources: ResourceScope) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Could not allocate a Fisheye Mirror shader.');
  resources.add(() => gl.deleteShader(shader));
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || 'Could not compile Fisheye Mirror.');
  }
  return shader;
}

export function createFisheyeEffect(resources: ResourceScope) {
  const surface = document.createElement('canvas');
  const gl = surface.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) throw new Error('Fisheye Mirror requires WebGL 2.');
  resources.add(() => {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    surface.width = surface.height = 1;
  });

  const program = gl.createProgram();
  if (!program) throw new Error('Could not allocate the Fisheye Mirror program.');
  resources.add(() => gl.deleteProgram(program));
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexShader, resources));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentShader, resources));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || 'Could not link Fisheye Mirror.');
  }
  gl.useProgram(program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const aspect = uniform('uAspect'), crop = uniform('uCrop'), focus = uniform('uFocus');
  const rim = uniform('uRim'), fit = uniform('uFit'), strength = uniform('uStrength');
  const progress = uniform('uProgress'), vignette = uniform('uVignette'), glare = uniform('uGlare');
  const jaw = uniform('uJaw'), leftEye = uniform('uLeftEye'), rightEye = uniform('uRightEye');
  const pucker = uniform('uPucker'), angry = uniform('uAngry');
  gl.uniform1f(uniform('uExpressionEdgeFade'), FACE_EXPRESSION_WARP.edgeFadeStart);
  const waveRefraction = uniform('uWaveRefraction');
  gl.uniform1i(uniform('uCamera'), 0);
  gl.uniform1i(uniform('uHeight'), 1);
  gl.uniform1f(uniform('uWaveEdgeFade'), HEIGHT_FIELD.edgeFadeStart);
  gl.uniform1f(uniform('uRadius'), FISHEYE.radius);
  gl.uniform3f(uniform('uBackground'), ...FISHEYE.background);
  gl.uniform3f(uniform('uRimColor'), ...FISHEYE.rimColor);

  const camera = gl.createTexture();
  if (!camera) throw new Error('Could not allocate the Fisheye Mirror camera texture.');
  resources.add(() => gl.deleteTexture(camera));
  gl.bindTexture(gl.TEXTURE_2D, camera);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const expressions = new FisheyeExpressions();
  const field = new MirrorHeightField();
  const heightTexture = gl.createTexture();
  if (!heightTexture) throw new Error('Could not allocate the Fisheye Mirror height texture.');
  resources.add(() => gl.deleteTexture(heightTexture));
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, heightTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, field.resolution, field.resolution, 0,
    gl.RED, gl.FLOAT, new Float32Array(field.resolution ** 2));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  let faceX = 0.5, faceY = 0.5;
  let previousVideoTime = -1, textureWidth = 0, textureHeight = 0;
  return {
    press(position: Point, radius: number, depth: number) { field.press(position, radius, depth); },
    draw(frame: GiftFrame, parameters: Readonly<Record<string, ParameterValue>>) {
      const options = Object.fromEntries(FISHEYE_PARAMETERS.map(({ id }) => [id, fisheyeParameter(parameters, id)])) as Record<FisheyeParameter, number>;
      const { stage, video } = frame;
      const source = stage.crop;
      const entrance = Math.min(1, frame.elapsedMs / options.enterMs);
      const exit = Math.min(1, frame.remainingMs / options.exitMs);
      const ease = (x: number) => x * x * (3 - 2 * x);
      const bounce = entrance > 0.5 ? options.rebound * Math.sin((entrance - 0.5) * 2 * Math.PI) : 0;
      const blend = (ease(entrance) + bounce) * ease(exit);
      if (blend <= 0 || video.readyState < 2) return;
      if (gl.isContextLost()) throw new Error('Fisheye Mirror lost its WebGL context.');

      // The cheek, forehead, and chin anchors give a center that follows the face.
      const face = frame.perception.faceLandmarks[0];
      const anchors = [face?.[234], face?.[454], face?.[10], face?.[152]];
      const [left, right, top, bottom] = anchors;
      const center = left && right && top && bottom ? normalizedToStagePixel({
        x: (left.x + right.x) / 2, y: (top.y + bottom.y) / 2,
      }, stage, { clip: false }) : null;
      const follow = -Math.expm1(-frame.deltaMs / options.trackingMs);
      faceX += (Math.min(1, Math.max(0, center ? center.x / stage.width : 0.5)) - faceX) * follow;
      faceY += (Math.min(1, Math.max(0, center ? center.y / stage.height : 0.5)) - faceY) * follow;

      if (surface.width !== frame.canvas.width) surface.width = frame.canvas.width;
      if (surface.height !== frame.canvas.height) surface.height = frame.canvas.height;
      gl.viewport(0, 0, surface.width, surface.height);

      if (textureWidth !== video.videoWidth || textureHeight !== video.videoHeight) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        textureWidth = video.videoWidth;
        textureHeight = video.videoHeight;
        previousVideoTime = video.currentTime;
      } else if (previousVideoTime !== video.currentTime) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
        previousVideoTime = video.currentTime;
      }

      const shortest = Math.min(stage.width, stage.height);
      const x = stage.width / shortest, y = stage.height / shortest;
      const inner = FISHEYE.radius * (1 - options.rimWidth);
      const scale = inner / (Math.hypot(x, y) * 0.5 * (1 + options.framingPadding));
      const focusX = (faceX - 0.5) * x * scale / inner;
      const focusY = (faceY - 0.5) * y * scale / inner;
      const focusScale = Math.max(1, Math.hypot(focusX, focusY) / 0.95);
      gl.uniform2f(aspect, x, y);
      gl.uniform4f(crop, source.x / source.sourceWidth, source.y / source.sourceHeight,
        source.width / source.sourceWidth, source.height / source.sourceHeight);
      gl.uniform2f(focus, focusX / focusScale, focusY / focusScale);
      gl.uniform1f(rim, FISHEYE.radius * options.rimWidth);
      gl.uniform1f(fit, scale);
      gl.uniform1f(strength, options.strength);
      gl.uniform1f(progress, blend);
      gl.uniform1f(vignette, options.vignette);
      gl.uniform1f(glare, options.glare);
      const warp = expressions.update(frame.perception, stage, scale, inner, frame.deltaMs, options);
      gl.uniform4f(jaw, ...warp.jaw);
      gl.uniform4f(leftEye, ...warp.leftEye);
      gl.uniform4f(rightEye, ...warp.rightEye);
      gl.uniform4f(pucker, ...warp.pucker);
      gl.uniform4f(angry, ...warp.angry);
      const heights = field.advance(frame.deltaMs, options);
      if (heights) {
        gl.activeTexture(gl.TEXTURE1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, field.resolution, field.resolution, gl.RED, gl.FLOAT, heights);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.uniform1f(waveRefraction, field.active ? options.waveRefraction : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      frame.context.drawImage(surface, 0, 0, stage.width, stage.height);
      return warp.diagnostics;
    },
  };
}
