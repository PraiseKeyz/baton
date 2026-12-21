import { IMAGE_TYPES, type ImageAttachment, MAX_IMAGE_BYTES, MAX_IMAGE_EDGE, MAX_IMAGES } from "../src/panel/image";
import { $, el } from "./dom";
import { failure } from "./feed";

let pending: ImageAttachment[] = [];
let changed: () => void = () => undefined;

const accepted = Object.values(IMAGE_TYPES);
const sizeOf = (image: ImageAttachment) => (image.data.length * 3) / 4;

export const imageUrl = (image: ImageAttachment) => `data:${image.mediaType};base64,${image.data}`;

function fromUrl(url: string): ImageAttachment {
  const [head, data] = url.split(",", 2);
  return { mediaType: head.slice(5, head.indexOf(";")), data };
}

function read(file: File): Promise<ImageAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(fromUrl(String(reader.result)));
    reader.onerror = () => reject(new Error("unreadable"));
    reader.readAsDataURL(file);
  });
}

async function shrink(image: ImageAttachment): Promise<ImageAttachment> {
  const picture = new Image();
  picture.src = imageUrl(image);
  await picture.decode();
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(picture.naturalWidth, picture.naturalHeight));
  if (scale === 1 && sizeOf(image) <= MAX_IMAGE_BYTES) return image;
  const canvas = el("canvas");
  canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
  canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const png = fromUrl(canvas.toDataURL("image/png"));
  return sizeOf(png) <= MAX_IMAGE_BYTES ? png : fromUrl(canvas.toDataURL("image/jpeg", 0.85));
}

export function thumbnails(images: ImageAttachment[], onRemove?: (image: ImageAttachment) => void): HTMLElement[] {
  return images.map((image, index) => {
    const wrap = el("span", "thumb");
    const picture = el("img");
    picture.src = imageUrl(image);
    picture.alt = `Attached image ${index + 1}`;
    wrap.append(picture);
    if (onRemove) {
      const remove = el("button", "remove", "×");
      remove.title = "Remove image";
      remove.setAttribute("aria-label", `Remove image ${index + 1}`);
      remove.addEventListener("click", () => onRemove(image));
      wrap.append(remove);
    }
    return wrap;
  });
}

export function setImages(images: ImageAttachment[]): void {
  pending = images;
  $("images").hidden = !pending.length;
  $("images").replaceChildren(...thumbnails(pending, (image) => setImages(pending.filter((i) => i !== image))));
  changed();
}

export function pendingImages(): ImageAttachment[] {
  return pending;
}

export async function addImages(sources: (File | ImageAttachment)[]): Promise<void> {
  const added: ImageAttachment[] = [];
  for (const source of sources) {
    try {
      added.push(await shrink(source instanceof File ? await read(source) : source));
    } catch {
      failure("That image could not be read. Try a PNG, JPEG, GIF or WebP file.");
    }
  }
  if (pending.length + added.length > MAX_IMAGES) failure(`You can attach up to ${MAX_IMAGES} images to a message.`);
  if (added.length) setImages([...pending, ...added].slice(0, MAX_IMAGES));
}

function imageFiles(transfer: DataTransfer | null): File[] {
  return Array.from(transfer?.files ?? []).filter((f) => accepted.includes(f.type));
}

export function initImages(onChange: () => void): void {
  changed = onChange;
  $("draft").addEventListener("paste", (event) => {
    const files = imageFiles(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    void addImages(files);
  });
  document.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    document.body.classList.add("dropping");
  });
  document.addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) document.body.classList.remove("dropping");
  });
  document.addEventListener("drop", (event) => {
    document.body.classList.remove("dropping");
    const files = imageFiles(event.dataTransfer);
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    if (files.length) void addImages(files);
  });
}
