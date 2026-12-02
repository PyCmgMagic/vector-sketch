import type { ImageElement } from '../model/types';

export function resizeImageDimension(image: ImageElement, dimension: 'width' | 'height', value: number): ImageElement {
  if (!Number.isFinite(value) || value <= 0 || image[dimension] === value) return image;
  if (image.aspectLocked === false) return { ...image, [dimension]: value };
  const ratio = image.width / image.height;
  if (!Number.isFinite(ratio) || ratio <= 0) return image;
  const width = dimension === 'width' ? value : value * ratio;
  const height = dimension === 'height' ? value : value / ratio;
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
    ? { ...image, width, height } : image;
}

export function setImageAspectLocked(image: ImageElement, locked: boolean): ImageElement {
  return (image.aspectLocked !== false) === locked ? image : { ...image, aspectLocked: locked };
}

export function restoreImageAspect(image: ImageElement): ImageElement {
  const { originalWidth, originalHeight } = image;
  if (!originalWidth || !originalHeight || !Number.isFinite(originalWidth) || !Number.isFinite(originalHeight)
    || originalWidth <= 0 || originalHeight <= 0) return image;
  const height = image.width * originalHeight / originalWidth;
  if (!Number.isFinite(height) || height <= 0) return image;
  if (height === image.height && image.aspectLocked !== false) return image;
  return { ...image, height, y: image.y + (image.height - height) / 2, aspectLocked: true };
}
