import {loadEmojiAtlas, type EmojiAtlas} from './emoji-assets.ts';
import {FaceReveal} from './reveal.ts';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, OrthographicCamera,
  Scene, ShaderMaterial, Vector3, WebGLRenderer } from 'three';
import type { GiftContext, GiftFrame } from '../types.ts';
import type { BoneData, HandData } from './model.ts';
import { loadHandData } from './model.ts';
import { boneMatrix, HandSmoother, palmMatrix, projectHand } from './pose.ts';
import { fadeOpacity, XRAY, xrayParameter } from './config.ts';

/** Anatomical Z reflection only. Camera/stage X is never reflected. */
export function createBoneGeometry(bone: BoneData, left: boolean): BufferGeometry {
  const positions=bone.positions.slice(), indices=bone.indices.slice();
  if (left) {
    for(let i=2;i<positions.length;i+=3) positions[i] = -positions[i]!;
    for(let i=0;i<indices.length;i+=3) [indices[i+1],indices[i+2]] = [indices[i+2]!,indices[i+1]!];
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(positions,3));
  geometry.setIndex(new BufferAttribute(indices,1)); geometry.computeVertexNormals();
  return geometry;
}
function createMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent:true, depthTest:false, depthWrite:false, blending:AdditiveBlending,
    uniforms:{gain:{value:XRAY.glowIntensity},fade:{value:1},edgePower:{value:XRAY.edgePower},
      coreAlpha:{value:XRAY.coreAlpha},rimAlpha:{value:XRAY.rimAlpha},
      coreColor:{value:new Vector3(...XRAY.coreColor)},rimColor:{value:new Vector3(...XRAY.rimColor)}},
    vertexShader:`varying vec3 viewNormal;
      void main() { viewNormal=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader:`varying vec3 viewNormal;
      uniform float gain, fade, edgePower, coreAlpha, rimAlpha;
      uniform vec3 coreColor, rimColor;
      void main() {
        float edge=pow(1.0-abs(normalize(viewNormal).z),edgePower);
        vec3 color=mix(coreColor,rimColor,edge);
        float alpha=clamp((coreAlpha+rimAlpha*edge)*gain*fade,0.0,1.0);
        gl_FragColor=vec4(color,alpha);
      }`,
  });
}
/** Deliberately faint palm/finger silhouette. At opacity 0 nothing covers the real hand. */
function drawHandMask(context: CanvasRenderingContext2D, points: readonly (Vector3 | null)[], height: number, opacity: number): void {
  if (opacity <= 0) return;
  const wrist=points[0], index=points[5], little=points[17];
  if (!wrist || !index || !little) return;
  context.fillStyle=context.strokeStyle=`rgba(${XRAY.maskColor.join(',')},${opacity})`;
  context.lineCap=context.lineJoin='round';
  const palm=[0,1,2,5,9,13,17].map(n=>points[n]);
  if (palm.every(p=>p!==null && p!==undefined)) {
    context.beginPath();
    palm.forEach((p,n)=>{if(n===0) context.moveTo(p!.x,height-p!.y); else context.lineTo(p!.x,height-p!.y);});
    context.closePath(); context.fill();
  }
  context.lineWidth=index.distanceTo(little)*XRAY.maskFingerWidth;
  // One path prevents overlapping strokes at finger joints from darkening the hand twice.
  context.beginPath();
  for (const chain of [[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]]) {
    let connected=false;
    for(const joint of chain) {
      const point=points[joint];
      if (!point) {connected=false;continue;}
      if(connected) context.lineTo(point.x,height-point.y); else context.moveTo(point.x,height-point.y);
      connected=true;
    }
  }
  context.stroke();
}
export class XrayEffect {
  private readonly scene=new Scene();
  private readonly camera=new OrthographicCamera(0,1,1,0,0.1,20000);
  private readonly material=createMaterial();
  private readonly geometries: {right:BufferGeometry;left:BufferGeometry}[]=[];
  private readonly hands: {group:Group;meshes:Mesh[]}[]=[];
  private readonly smoother=new HandSmoother();
  private readonly renderer: WebGLRenderer;
  private readonly data: HandData;
  private readonly reveal: FaceReveal;
  private disposed=false;
  constructor(data: HandData, atlas: EmojiAtlas, context: GiftContext) {
    this.data=data;
    // Register before any GPU allocations so partially failed setup is also owned.
    context.resources.add(()=>this.dispose());
    this.renderer=new WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(1); this.renderer.setClearColor(0x000000,0);
    this.renderer.debug.onShaderError=()=>{throw new Error('X-Ray shader could not compile. Try another browser.');};
    this.reveal=new FaceReveal(atlas);
    this.camera.position.z=10000;
    for(const bone of data.bones) this.geometries.push({right:createBoneGeometry(bone,false),left:createBoneGeometry(bone,true)});
    for(let slot=0;slot<2;slot++) {
      const group=new Group();
      const meshes=this.geometries.map(geometry=>{
        const mesh=new Mesh(geometry.right,this.material); mesh.matrixAutoUpdate=false; mesh.frustumCulled=false; group.add(mesh); return mesh;
      });
      this.hands.push({group,meshes}); this.scene.add(group);
    }
  }
  async prepare(signal: AbortSignal): Promise<void> {
    await this.renderer.compileAsync(this.scene,this.camera); signal.throwIfAborted();
    for(const hand of this.hands) hand.group.visible=false;
  }
  update(frame: GiftFrame, context: GiftContext): void {
    if (this.disposed) return;
    if (this.renderer.getContext().isContextLost()) throw new Error('X-Ray graphics were interrupted. Send the gift again to retry.');
    const fade=fadeOpacity(frame.remainingMs);
    const {width,height}=frame.stage;
    if(this.renderer.domElement.width!==frame.canvas.width || this.renderer.domElement.height!==frame.canvas.height) {
      this.renderer.setSize(frame.canvas.width,frame.canvas.height,false);
    }
    if(this.camera.right!==width || this.camera.top!==height) {
      this.camera.right=width;this.camera.top=height;this.camera.updateProjectionMatrix();
    }
    const hands=this.smoother.update(frame.perception.hands,frame.perception.timestampMs);
    const revealStats=this.reveal.update(frame,hands,context);
    const maskOpacity=xrayParameter(context.parameters,'maskOpacity')*fade;
    let visibleHands=0;
    hands.forEach((hand,slot)=>{
      const rig=this.hands[slot]!; rig.group.visible=Boolean(hand);
      if(!hand) return;
      const points=projectHand(hand,frame.stage), left=hand.handedness==='Left';
      const palm=palmMatrix(points,this.data.indexAnchor,this.data.littleAnchor);
      const normal=palm ? new Vector3().setFromMatrixColumn(palm,2).normalize() : undefined;
      drawHandMask(frame.context,points,height,maskOpacity);
      let any=false;
      this.data.bones.forEach((bone,index)=>{
        const mesh=rig.meshes[index]!, geometries=this.geometries[index]!;
        mesh.geometry=left ? geometries.left : geometries.right;
        const matrix:Matrix4|null=bone.joints ? boneMatrix(points[bone.joints[0]],points[bone.joints[1]],points[5],points[17],normal) : palm;
        mesh.visible=Boolean(matrix);
        if(matrix) {mesh.matrix.copy(matrix);mesh.matrixWorldNeedsUpdate=true;any=true;}
      });
      if(any) visibleHands++;
    });
    this.material.uniforms.gain!.value=xrayParameter(context.parameters,'glowIntensity');
    this.material.uniforms.fade!.value=fade;
    // Single 3D render, single composite; both view canvases receive the same result.
    const started=performance.now();
    this.renderer.render(this.scene,this.camera);
    frame.context.drawImage(this.renderer.domElement,0,0,width,height);
    context.setDiagnostics({'3D submit + composite (ms)':Number((performance.now()-started).toFixed(2)),
      'Visible X-Ray hands':visibleHands,'3D draw calls':this.renderer.info.render.calls,
      '3D triangles':this.renderer.info.render.triangles,'Fade opacity':Number(fade.toFixed(2)),...revealStats});
  }
  dispose(): void {
    if(this.disposed) return;
    this.disposed=true;
    for(const geometries of this.geometries) {geometries.left.dispose();geometries.right.dispose();}
    this.material.dispose();this.scene.clear();this.reveal?.dispose();
    // Constructor may have failed before WebGLRenderer was assigned.
    if(this.renderer) {this.renderer.renderLists.dispose();this.renderer.dispose();this.renderer.forceContextLoss();}
    this.geometries.length=0;this.hands.length=0;
  }
}
export async function createXrayEffect(context: GiftContext): Promise<XrayEffect> {
  const [data,atlas]=await Promise.all([loadHandData(context.signal),loadEmojiAtlas(context)]);context.signal.throwIfAborted();
  const effect=new XrayEffect(data,atlas,context);await effect.prepare(context.signal);
  return effect;
}
