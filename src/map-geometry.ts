/** Fit the complete artwork, including its title and compass, in the shared camera. */
export function mapFitSize(width: number, height: number, assetWidth: number, assetHeight: number) {
  const scale = Math.min(width / assetWidth, height / assetHeight);
  return {width:assetWidth * scale,height:assetHeight * scale};
}
