export interface CompressedImage {
  base64: string;
  mimeType: string;
  fileName: string;
}

/**
 * Resizes and compresses a phone camera receipt photo in the browser so large
 * 4-8MB iPhone/Android photos always stay well under Vercel's 4.5MB API limit
 * while preserving crisp receipt text for Gemini Vision.
 */
export async function compressReceiptImage(
  file: File,
  maxDimension = 1600,
  quality = 0.82
): Promise<CompressedImage> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read selected image"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Unsupported image format"));
    el.src = dataUrl;
  });

  let { width, height } = img;
  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context unavailable");
  }
  ctx.drawImage(img, 0, 0, width, height);

  const compressedUrl = canvas.toDataURL("image/jpeg", quality);
  const base64 = compressedUrl.split(",")[1] || "";

  return {
    base64,
    mimeType: "image/jpeg",
    fileName: file.name,
  };
}
