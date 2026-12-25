import sharp from "sharp";

export async function resizeImage(input: Buffer, width: number, height: number): Promise<Buffer> {
  return sharp(input)
    .rotate()
    .resize({
      width: Math.max(16, Math.min(2048, Math.round(width))),
      height: Math.max(16, Math.min(2048, Math.round(height))),
      fit: "inside",
    })
    .png()
    .toBuffer();
}

export async function prepareImageForModel(input: Buffer, maxEdge = 1280): Promise<Buffer> {
  const image = sharp(input).rotate();
  const meta = await image.metadata();
  const width = meta.width || maxEdge;
  const height = meta.height || maxEdge;
  const longest = Math.max(width, height);
  const resized =
    longest > maxEdge
      ? image.resize({
          width: width >= height ? maxEdge : undefined,
          height: height > width ? maxEdge : undefined,
          fit: "inside",
          withoutEnlargement: true,
        })
      : image;
  return Buffer.from(await resized.png().toBuffer());
}

export async function compressImageForChat(input: Buffer): Promise<{ mimeType: string; body: Buffer }> {
  const body = Buffer.from(
    await sharp(input)
      .rotate()
      .resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 62 })
      .toBuffer()
  );
  return { mimeType: "image/jpeg", body };
}

export async function applyMask(input: Buffer, mask: Buffer): Promise<Buffer> {
  const base = sharp(input).rotate().ensureAlpha();
  const meta = await base.metadata();
  const width = meta.width || 1024;
  const height = meta.height || 1024;
  const maskPng = await sharp(mask).resize(width, height, { fit: "fill" }).greyscale().toBuffer();
  return base
    .composite([{ input: maskPng, blend: "dest-in" }])
    .png()
    .toBuffer();
}

/** Remove a mostly even background by flooding similar edge colors to transparent. */
export async function removeSimpleBackground(input: Buffer): Promise<Buffer> {
  const image = sharp(input).rotate().ensureAlpha();
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const pixels = Buffer.from(data);
  const visited = new Uint8Array(width * height);
  const threshold = 42;

  const colorAt = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return [pixels[i], pixels[i + 1], pixels[i + 2]] as const;
  };
  const similar = (a: readonly [number, number, number], b: readonly [number, number, number]) =>
    Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= threshold;

  const seeds: Array<[number, number]> = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
    [Math.floor(width / 2), 0],
    [Math.floor(width / 2), height - 1],
  ];
  const target = colorAt(0, 0);
  const queue = [...seeds];

  while (queue.length) {
    const [x, y] = queue.pop()!;
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const idx = y * width + x;
    if (visited[idx]) continue;
    visited[idx] = 1;
    if (!similar(colorAt(x, y), target)) continue;
    pixels[(idx * 4) + 3] = 0;
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }

  return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

export async function stylizeLocal(input: Buffer, style: string): Promise<Buffer> {
  const image = sharp(input).rotate();
  const key = style.toLowerCase();
  if (key.includes("sketch") || key.includes("pencil")) {
    return image.greyscale().linear(1.2, -10).png().toBuffer();
  }
  if (key.includes("warm")) {
    return image.modulate({ saturation: 1.2, brightness: 1.05 }).tint({ r: 255, g: 214, b: 170 }).png().toBuffer();
  }
  if (key.includes("cool") || key.includes("night")) {
    return image.modulate({ saturation: 1.1, brightness: 0.95 }).tint({ r: 170, g: 210, b: 255 }).png().toBuffer();
  }
  if (key.includes("vivid") || key.includes("cartoon")) {
    return image.modulate({ saturation: 1.45 }).sharpen().png().toBuffer();
  }
  return image.png().toBuffer();
}
