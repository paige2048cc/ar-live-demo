import { normalizedToStagePixel, type Point } from '../../shared/stage.ts';
import type { ResourceScope } from '../resources.ts';
import type { GiftFrame, ParameterValue } from '../types.ts';
import { FISHEYE, FISHEYE_NUMERIC_PARAMETERS, HAND_POKE, POKE_TRIGGERS, RENDER_BUDGET, SURFACE, fisheyeParameter, type FisheyeParameter } from './config.ts';
import { CriticalSpring } from './critical-spring.ts';
import { FisheyeExpressions } from './expressions.ts';
import { fisheyeAtBoost, fisheyeSlope, likeBoostTarget } from './like-boost.ts';
import { HandPokes } from './hand-poke.ts';
import { baseSampleMap, cameraPointInGlass, projectOnBase } from './poke-projection.ts';
import { MirrorHeightField } from './height-field.ts';
import { EMPTY_LOBE, boundedCameraUv, cameraFit, glassSample, interiorSamples, locateSample, magnificationAt, pressBuckling, pressDepth, pressFootprintRadius, pressMeanCurvature, sampleMagnification, type SurfaceLobe, type SurfacePress } from './surface.ts';
import { RenderBudget, ShaderTimer } from './render-budget.ts';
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
  resources.add(() => gl.useProgram(null));
  const budget = new RenderBudget();
  const shaderTimer = new ShaderTimer(gl);
  resources.add(() => shaderTimer.dispose());
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const aspect = uniform('uAspect'), crop = uniform('uCrop'), focus = uniform('uFocus');
  const rim = uniform('uRim'), fit = uniform('uFit'), strength = uniform('uStrength');
  const progress = uniform('uProgress'), vignette = uniform('uVignette'), glare = uniform('uGlare');
  const jaw = uniform('uJaw'), leftEye = uniform('uLeftEye'), rightEye = uniform('uRightEye');
  const pucker = uniform('uPucker'), angry = uniform('uAngry');
  const pokeUniforms = [uniform('uPokes[0]'), uniform('uPokes[1]')];
  const pokeShapes = [uniform('uPokeShape[0]'), uniform('uPokeShape[1]')];
  const waveRefraction = uniform('uWaveRefraction');
  gl.uniform1i(uniform('uCamera'), 0);
  gl.uniform1i(uniform('uHeight'), 1);
  const mirrorRadius = uniform('uRadius');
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

  const pokes = new HandPokes();
  const smoothing = new Map<number, {
    x: CriticalSpring; y: CriticalSpring; tipX: CriticalSpring; tipY: CriticalSpring;
    radius: CriticalSpring; strength: CriticalSpring; proximity: CriticalSpring; contactRadius: CriticalSpring; axisX: CriticalSpring; axisY: CriticalSpring; direction: Point;
  }>();
  const releaseTimes: number[] = [];
  let lastDiagnostics = -Infinity;
  const likeBoost = new CriticalSpring(0);
  const expressions = new FisheyeExpressions();
  let field = new MirrorHeightField();
  let waveUpdateMs = 0;
  let heightData: Float32Array<ArrayBuffer> | null = null;
  const waveSample = (point: Point): number => {
    const size = field.resolution, end = size - 1;
    const x = Math.max(0, Math.min(end, (point.x + 1) * end / 2));
    const y = Math.max(0, Math.min(end, (point.y + 1) * end / 2));
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(end, x0 + 1), y1 = Math.min(end, y0 + 1);
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const read = (i: number, j: number) => heightData?.[j * size + i] ?? 0;
    return lerp(lerp(read(x0, y0), read(x1, y0), x - x0), lerp(read(x0, y1), read(x1, y1), x - x0), y - y0);
  };
  const heightTexture = gl.createTexture();
  if (!heightTexture) throw new Error('Could not allocate the Fisheye Mirror height texture.');
  resources.add(() => gl.deleteTexture(heightTexture));
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, heightTexture);
  let heightTextureSize = field.resolution;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, heightTextureSize, heightTextureSize, 0, gl.RED, gl.FLOAT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  let faceX = 0.5, faceY = 0.5;
  let previousVideoTime = -1, textureWidth = 0, textureHeight = 0;
  const press = (position: Point, radius: number, depth: number) => field.press(position, radius, depth);
  return {
    press,
    draw(frame: GiftFrame, parameters: Readonly<Record<string, ParameterValue>>, audienceLikes = 0) {
      const options = Object.fromEntries(FISHEYE_NUMERIC_PARAMETERS.map(({ id }) => [id, fisheyeParameter(parameters, id)])) as Record<FisheyeParameter, number>;
      const trigger = (setting: typeof POKE_TRIGGERS[number]) => {
        const value = parameters[setting.id];
        return typeof value === 'boolean' ? value : setting.default;
      };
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
      const center = left && right && top && bottom && anchors.every(point =>
        Number.isFinite(point?.x) && Number.isFinite(point?.y)) ? normalizedToStagePixel({
        x: (left.x + right.x) / 2, y: (top.y + bottom.y) / 2,
      }, stage, { clip: false }) : null;
      const follow = -Math.expm1(-frame.deltaMs / options.trackingMs);
      faceX += (Math.min(1, Math.max(0, center ? center.x / stage.width : 0.5)) - faceX) * follow;
      faceY += (Math.min(1, Math.max(0, center ? center.y / stage.height : 0.5)) - faceY) * follow;

      budget.observe(frame.deltaMs, !document.hidden);
      const renderScale = budget.reduced ? RENDER_BUDGET.reducedRenderScale : 1;
      const width = Math.max(1, Math.round(frame.canvas.width * renderScale));
      const height = Math.max(1, Math.round(frame.canvas.height * renderScale));
      if (surface.width !== width) surface.width = width;
      if (surface.height !== height) surface.height = height;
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
      const outer = frame.fullscreenView ? FISHEYE.fullscreenRadius : FISHEYE.radius;
      const inner = outer * (1 - options.rimWidth);
      const scale = cameraFit(inner, { x, y }, source, options.framingPadding);
      const focusX = (faceX - 0.5) * x * scale / inner;
      const focusY = (faceY - 0.5) * y * scale / inner;
      const focusScale = Math.max(1, Math.hypot(focusX, focusY) / 0.45);
      gl.uniform2f(aspect, x, y);
      gl.uniform4f(crop, source.x / source.sourceWidth, source.y / source.sourceHeight,
        source.width / source.sourceWidth, source.height / source.sourceHeight);
      const barrelFocus = { x: focusX / focusScale, y: focusY / focusScale };
      gl.uniform2f(focus, barrelFocus.x, barrelFocus.y);
      gl.uniform1f(mirrorRadius, outer);
      gl.uniform1f(rim, outer * options.rimWidth);
      gl.uniform1f(fit, scale);
      const boost = likeBoost.update(likeBoostTarget(audienceLikes, options.likesForMax), frame.deltaMs, options.likeSmoothingMs);
      const { slope: baseSlope, strength: liveStrength } = fisheyeAtBoost(options.strength, options.likePeakStrength, boost);
      const uvPerGlassX = inner * source.width / (scale * x * source.sourceWidth);
      const uvPerGlassY = inner * source.height / (scale * y * source.sourceHeight);
      const boundSample = (sample: Point, progress: number): Point => ({
        x: (boundedCameraUv(.5 + sample.x * uvPerGlassX, progress) - .5) / uvPerGlassX,
        y: (boundedCameraUv(.5 + sample.y * uvPerGlassY, progress) - .5) / uvPerGlassY,
      });
      const baseWithBounds = (slope: number) => {
        const map = baseSampleMap(barrelFocus, slope);
        return (point: Point) => boundSample(map(point), 1);
      };
      const baseMap = baseWithBounds(baseSlope);
      const unboostedMap = boost > 0 ? baseWithBounds(fisheyeSlope(options.strength)) : baseMap;
      gl.uniform1f(strength, baseSlope);
      gl.uniform1f(progress, blend);
      gl.uniform1f(vignette, options.vignette);
      gl.uniform1f(glare, options.glare);
      if (!frame.diagnosticsVisible) lastDiagnostics = -Infinity;
      const sampleDiagnostics = Boolean(frame.diagnosticsVisible) &&
        frame.timestampMs - lastDiagnostics >= SURFACE.diagnosticsIntervalMs;
      const warp = expressions.update(frame.perception, stage, scale, inner, frame.deltaMs, options, baseMap, sampleDiagnostics);
      gl.uniform4f(jaw, ...warp.jaw);
      gl.uniform4f(leftEye, ...warp.leftEye);
      gl.uniform4f(rightEye, ...warp.rightEye);
      gl.uniform4f(pucker, ...warp.pucker);
      gl.uniform4f(angry, ...warp.angry);
      const contacts = pokes.update(frame.perception.hands, frame.perception.timestampMs, frame.perception.sourceSize, {
        ...options, pokeByApproach: trigger(POKE_TRIGGERS[0]), pokeByDwell: trigger(POKE_TRIGGERS[1]),
      });
      const renderPress = trigger(POKE_TRIGGERS[2]);
      for (const release of contacts.released) {
        releaseTimes.push(frame.elapsedMs / 1000);
        const state = smoothing.get(release.slot);
        if (state && renderPress) {
          press({ x: state.x.value, y: state.y.value }, state.radius.value * HAND_POKE.releaseWaveRadiusRatio, options.pokeReleaseWaveDepth);
        }
        smoothing.delete(release.slot);
      }
      let visiblePokes = 0, peakPokeStrength = 0, peakBuckling = 0;
      let firstFingertip: Point | null = null;
      const pressLobes: SurfacePress[] = [];
      pokeUniforms.forEach((location, i) => {
        const poke = renderPress ? contacts.held.find(contact => contact.slot === i) : undefined;
        if (!poke) {
          smoothing.delete(i);
          gl.uniform4f(location, ...EMPTY_LOBE);
          return;
        }
        const sample = cameraPointInGlass(poke.point, stage, scale, inner);
        const tip = sample && projectOnBase(sample, baseMap);
        const jointSample = cameraPointInGlass(poke.joint, stage, scale, inner);
        if (!sample || !tip) {
          gl.uniform4f(location, ...EMPTY_LOBE);
          return;
        }
        const dx = sample.x - (jointSample?.x ?? sample.x), dy = sample.y - (jointSample?.y ?? sample.y);
        const directionLength = Math.hypot(dx, dy);
        const radius = poke.radius;
        let state = smoothing.get(i);
        const direction = directionLength > radius * HAND_POKE.minProjectedDirection
          ? { x: dx / directionLength, y: dy / directionLength }
          : state?.direction ?? { x: 0, y: 0 };
        const offset = radius * options.pokeCenterOffset;
        // Boost moves the visible contact with the warped camera image. Keep
        // the force and rim response in the unboosted mirror geometry.
        const contact = unboostedMap === baseMap ? tip : projectOnBase(sample, unboostedMap) ?? sample;
        const contactRadius = Math.min(SURFACE.pressCenterLimit,
          Math.hypot(contact.x + direction.x * offset, contact.y + direction.y * offset));
        const centerX = tip.x + direction.x * offset, centerY = tip.y + direction.y * offset;
        const edgeScale = Math.max(1, Math.hypot(centerX, centerY) / SURFACE.pressCenterLimit);
        const x = centerX / edgeScale, y = centerY / edgeScale;
        if (!state) {
          state = { x: new CriticalSpring(x), y: new CriticalSpring(y), tipX: new CriticalSpring(tip.x),
            tipY: new CriticalSpring(tip.y), radius: new CriticalSpring(radius),
            strength: new CriticalSpring(poke.strength), proximity: new CriticalSpring(poke.proximity), contactRadius: new CriticalSpring(contactRadius), axisX: new CriticalSpring(direction.x),
            axisY: new CriticalSpring(direction.y), direction };
          smoothing.set(i, state);
        }
        state.direction = direction;
        const dt = frame.deltaMs, timeConstant = options.pokeSmoothingMs;
        const strength = state.strength.update(poke.strength, dt, timeConstant);
        const currentX = state.x.update(x, dt, timeConstant), currentY = state.y.update(y, dt, timeConstant);
        const limit = Math.max(1, Math.hypot(currentX, currentY) / SURFACE.pressCenterLimit);
        const center = { x: currentX / limit, y: currentY / limit };
        const loadPoint = { x: state.contactRadius.update(contactRadius, dt, timeConstant), y: 0 };
        const proximity = state.proximity.update(poke.proximity, dt, timeConstant);
        const depth = pressDepth(strength, loadPoint, proximity);
        const footprint = pressFootprintRadius(state.radius.update(radius, dt, timeConstant), proximity);
        const lobe: SurfaceLobe = [center.x, center.y, footprint, depth];
        gl.uniform4f(location, ...lobe);
        const axisX = state.axisX.update(direction.x, dt, timeConstant), axisY = state.axisY.update(direction.y, dt, timeConstant);
        const smoothDirectionLength = Math.hypot(axisX, axisY);
        const axis = smoothDirectionLength >= HAND_POKE.minProjectedDirection
          ? { x: axisX / smoothDirectionLength, y: axisY / smoothDirectionLength } : { x: 0, y: 1 };
        const buckling = pressBuckling(depth, loadPoint);
        gl.uniform3f(pokeShapes[i] ?? null, axis.x, axis.y, buckling);
        if (sampleDiagnostics) pressLobes.push({ lobe, axis, buckling });
        peakBuckling = Math.max(peakBuckling, buckling);
        const smoothedTip = { x: state.tipX.update(tip.x, dt, timeConstant), y: state.tipY.update(tip.y, dt, timeConstant) };
        if (sampleDiagnostics) firstFingertip ??= smoothedTip;
        visiblePokes++;
        peakPokeStrength = Math.max(peakPokeStrength, strength);
      });
      const waveStart = frame.diagnosticsVisible ? performance.now() : null;
      const resizeField = budget.reduced && heightTextureSize !== RENDER_BUDGET.reducedResolution;
      if (resizeField) field = field.resample(RENDER_BUDGET.reducedResolution, RENDER_BUDGET.reducedStepMs);
      const heights = field.advance(frame.deltaMs, options);
      if (waveStart !== null) waveUpdateMs = performance.now() - waveStart;
      if (resizeField || heights) {
        heightData = heights;
        gl.activeTexture(gl.TEXTURE1);
        if (resizeField) {
          heightTextureSize = field.resolution;
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, heightTextureSize, heightTextureSize, 0, gl.RED, gl.FLOAT, heights);
        } else {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, heightTextureSize, heightTextureSize, gl.RED, gl.FLOAT, heights);
        }
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.uniform1f(waveRefraction, field.active ? options.waveRefraction : 0);
      const timing = sampleDiagnostics && shaderTimer.begin();
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (timing) shaderTimer.end();
      frame.context.drawImage(surface, 0, 0, stage.width, stage.height);
      if (!sampleDiagnostics) return;
      lastDiagnostics = frame.timestampMs;
      const bulges = [warp.jaw, warp.pucker, warp.leftEye, warp.rightEye, warp.angry];
      const mouth = warp.mouthSample;
      const seed = mouth && projectOnBase(mouth, baseMap);
      const faceMap = (point: Point) => boundSample(glassSample(point, barrelFocus, baseSlope, bulges, [], scale, blend), blend);
      const unpressedMouth = mouth && seed && locateSample(faceMap, mouth, seed);
      const wave = field.active && options.waveRefraction > 0 ? (point: Point): Point => {
        const step = 2 / (field.resolution - 1), k = options.waveRefraction / (2 * step);
        return {
          x: (waveSample({ x: point.x + step, y: point.y }) - waveSample({ x: point.x - step, y: point.y })) * k,
          y: (waveSample({ x: point.x, y: point.y + step }) - waveSample({ x: point.x, y: point.y - step })) * k,
        };
      } : undefined;
      const totalMap = (point: Point) => boundSample(glassSample(point, barrelFocus, baseSlope, bulges, pressLobes, scale, blend, wave), blend);
      const magnification = mouth && seed ? sampleMagnification(totalMap, mouth, unpressedMouth ?? seed, scale) : null;
      const mouthSamples = interiorSamples(warp.mouthOutline);
      let regionalSum = 0, regionalCount = 0;
      for (const sample of mouthSamples) {
        const basePoint = projectOnBase(sample, baseMap);
        if (!basePoint) continue;
        const value = sampleMagnification(totalMap, sample, basePoint, scale);
        if (value !== null) { regionalSum += value; regionalCount++; }
      }
      let fingertipMagnification: number | null = null;
      if (firstFingertip) {
        const point = firstFingertip;
        const withoutPress = (at: Point) => boundSample(glassSample(at, barrelFocus, baseSlope, bulges, [], scale, blend, wave), blend);
        const base = magnificationAt(withoutPress, point, scale);
        const pressed = magnificationAt(totalMap, point, scale);
        if (base !== null && pressed !== null) fingertipMagnification = pressed / base;
      }
      const firstPress = pressLobes[0]?.lobe;
      const curvature = firstPress ? pressMeanCurvature({ x: firstPress[0], y: firstPress[1] }, pressLobes) : null;
      return { ...warp.diagnostics, 'Frame rate (FPS)': budget.fps, 'Height field resolution': field.resolution,
        'Render scale (%)': renderScale * 100, 'Height field update (ms)': waveUpdateMs, 'Shader GPU time (ms)': shaderTimer.elapsedMs,
        'Like boost progress (%)': boost * 100, 'Audience likes': audienceLikes, 'Live fisheye strength': liveStrength, 'Press mean curvature': curvature, 'Press buckling': visiblePokes ? peakBuckling : null, 'Mouth center magnification (×)': magnification,
        'Mouth area mean magnification (×)': regionalCount >= 2 ? regionalSum / regionalCount : null,
        'Fingertip center magnification (× vs. no press)': fingertipMagnification,
        'Pointing hands': contacts.pointing, 'Held pokes': visiblePokes,
        'Held poke strength': peakPokeStrength,
        'Poke release times (s)': releaseTimes.length ? releaseTimes.map(time => time.toFixed(2)).join(', ') : null };
    },
  };
}
