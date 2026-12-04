import type {GiftContext} from '../types.ts';
import {EMOJI, XRAY, type EmojiId} from './config.ts';
export type EmojiAtlas = ReadonlyMap<EmojiId, HTMLCanvasElement>;
/** Fetch only after gift entry; rasterize the nine tiny SVGs once, never use emoji fonts. */
export async function loadEmojiAtlas(context: GiftContext): Promise<EmojiAtlas> {
  const atlas=new Map<EmojiId,HTMLCanvasElement>();
  context.resources.add(()=>{for(const canvas of atlas.values())canvas.width=canvas.height=0;atlas.clear();});
  await Promise.all((Object.entries(EMOJI) as [EmojiId,typeof EMOJI[EmojiId]][]).map(async([id,asset])=>{
    const response=await fetch(`/assets/emoji/${asset.file}.svg`,{signal:context.signal});
    if(!response.ok)throw new Error('X-Ray emoji could not load. Send the gift again to retry.');
    const blob=await response.blob();context.signal.throwIfAborted();
    const url=URL.createObjectURL(blob),image=new Image();
    context.resources.add(()=>{image.src='';URL.revokeObjectURL(url);});
    image.src=url;await image.decode();context.signal.throwIfAborted();
    const canvas=document.createElement('canvas');canvas.width=canvas.height=XRAY.emojiRasterSize;
    const drawing=canvas.getContext('2d');if(!drawing)throw new Error('Emoji drawing is unavailable.');
    drawing.drawImage(image,0,0,canvas.width,canvas.height);
    // Bake faint scanlines once into the raster cache, clipped to the actual SVG alpha.
    drawing.globalCompositeOperation='source-atop';drawing.fillStyle=`rgba(231,253,255,${XRAY.scanlineAlpha})`;
    for(let y=0;y<canvas.height;y+=XRAY.scanlineGap)drawing.fillRect(0,y,canvas.width,1);
    drawing.globalCompositeOperation='source-over';atlas.set(id,canvas);
  }));
  return atlas;
}
