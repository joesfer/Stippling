/**
 * The few operations the stippling code needs from System.Drawing.Bitmap.
 * Pixels are RGBA bytes, the same layout as the browser's ImageData.
 */
export class Bitmap {
	readonly width: number;
	readonly height: number;
	readonly data: Uint8ClampedArray<ArrayBuffer>;

	constructor(width: number, height: number, data = new Uint8ClampedArray(width * height * 4)) {
		this.width = width;
		this.height = height;
		this.data = data;
	}

	/** Fill with an opaque gray level: 0 is black, 255 is white */
	clear(gray: number): void {
		this.data.fill(gray);
		for (let i = 3; i < this.data.length; i += 4) this.data[i] = 255;
	}

	setPixel(x: number, y: number, gray: number): void {
		const i = (y * this.width + x) * 4;
		this.data[i] = this.data[i + 1] = this.data[i + 2] = gray;
		this.data[i + 3] = 255;
	}

	getRed(x: number, y: number): number {
		return this.data[(y * this.width + x) * 4];
	}

	/** Lightness of a pixel in [0, 1], as defined by System.Drawing.Color.GetBrightness() */
	getBrightness(x: number, y: number): number {
		const i = (y * this.width + x) * 4;
		const r = this.data[i];
		const g = this.data[i + 1];
		const b = this.data[i + 2];
		return (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
	}

	/** Fill every pixel whose coordinates lie within the disk, without antialiasing */
	fillDisk(centerX: number, centerY: number, radius: number, gray: number): void {
		const top = Math.max(0, Math.ceil(centerY - radius));
		const bottom = Math.min(this.height - 1, Math.floor(centerY + radius));
		const left = Math.max(0, Math.ceil(centerX - radius));
		const right = Math.min(this.width - 1, Math.floor(centerX + radius));
		for (let j = top; j <= bottom; j++) {
			for (let i = left; i <= right; i++) {
				const dx = i - centerX;
				const dy = j - centerY;
				if (dx * dx + dy * dy <= radius * radius) this.setPixel(i, j, gray);
			}
		}
	}
}
