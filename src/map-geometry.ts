/** Fit the complete artwork, including its title and compass, in the shared camera (keeps the aspect ratio). */
export function mapFitSize(width: number, height: number, assetWidth: number, assetHeight: number) {
  const scale = Math.min(width / assetWidth, height / assetHeight);
  return {width:assetWidth * scale,height:assetHeight * scale};
}

/**
 * Map page (2026-12-02, uu-dev): at 100% the complete artwork — title and compass included — is stretched
 * to exactly fill the camera. It is never cropped; its aspect ratio may change to match the camera.
 */
export function mapFillSize(width: number, height: number) {
  return {width, height};
}

/**
 * Map page (2026-12-02, uu-dev): font size (px) for the floor title and compass drawn over the map.
 * It depends only on the camera, so it is the same on every floor; they are sized in em of it and
 * so are never stretched. ~2.75% of the width keeps the title inside the empty top-left corner of
 * every floor plan; ~3.6% of the height caps it on wide, short screens; 9–24px keeps it readable.
 */
export function mapLabelSize(width: number, height: number) {
  return Math.min(24, Math.max(9, Math.min(width * 0.0275, height * 0.036)));
}
