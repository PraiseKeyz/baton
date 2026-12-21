export interface ImageAttachment {
  mediaType: string;
  data: string;
}

export const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};
export const MAX_IMAGES = 10;
export const MAX_IMAGE_BYTES = 3_500_000;
export const MAX_IMAGE_EDGE = 2_000;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export function isImage(value: unknown): value is ImageAttachment {
  if (!value || typeof value !== "object") return false;
  const { mediaType, data } = value as Partial<ImageAttachment>;
  return (
    typeof mediaType === "string" &&
    Object.values(IMAGE_TYPES).includes(mediaType) &&
    typeof data === "string" &&
    data.length <= Math.ceil(MAX_IMAGE_BYTES / 3) * 4 &&
    BASE64.test(data)
  );
}
