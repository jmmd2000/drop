/** Wide enough to stay sharp on a phone's screen. */
const PREVIEW_PIXELS = 132;

/** Previews are made one at a time, because a large photo takes tens of megabytes while the browser reads it. */
let lastPreview: Promise<unknown> = Promise.resolve();

export function isPhoto(name: string): boolean {
  return /\.(avif|gif|heic|jpe?g|png|webp)$/i.test(name);
}

/** The middle of a photo as a small square. Null when the browser can't read it. */
export function createPreview(photo: File): Promise<ImageBitmap | null> {
  const preview = lastPreview.then(() => cropToSquare(photo)).catch(() => null);
  lastPreview = preview;
  return preview;
}

async function cropToSquare(photo: File): Promise<ImageBitmap> {
  const whole = await createImageBitmap(photo);
  const side = Math.min(whole.width, whole.height);
  try {
    return await createImageBitmap(whole, (whole.width - side) / 2, (whole.height - side) / 2, side, side, {
      resizeWidth: PREVIEW_PIXELS,
      resizeHeight: PREVIEW_PIXELS,
      resizeQuality: "medium",
    });
  } finally {
    whole.close();
  }
}
