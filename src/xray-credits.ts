/** Small UI-only credits. Importing this file never loads geometry or a 3D library. */
export const XRAY_MODEL_ATTRIBUTION = 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International';
export const XRAY_MODEL_CHANGES = 'The model data has been simplified and realigned.';
export function howToPlayMarkup(): string {
  return `<dialog class="how-dialog" id="how-dialog" aria-labelledby="how-title"><section><header><h2 id="how-title">How to play</h2><button type="button" data-close-how aria-label="Close How to play">Close</button></header><p>Send X-Ray, then point at your face to reveal an emoji. Wink with one eye to scan again.</p><h3>Model credits</h3><p>${XRAY_MODEL_ATTRIBUTION}</p><p>${XRAY_MODEL_CHANGES}</p><p><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0 license</a></p><h3>Emoji credits</h3><p>Twemoji graphics © Twitter, Inc. and other contributors, licensed under CC BY 4.0. SVG images are self-hosted and unmodified; glow and scanlines are applied while rendering.</p></section></dialog>`;
}
