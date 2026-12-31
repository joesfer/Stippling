// Compares the port with output recorded from the C# code. See reference/README.md
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AIS } from "../src/ais.ts";
import { Bitmap } from "../src/bitmap.ts";
import { Random } from "../src/random.ts";
import { WTStipple } from "../src/stipple.ts";
import { WangTileSet } from "../src/tiles.ts";
import { fromCompactJson, fromXml, toXml } from "../src/tileSetFile.ts";

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url));

function readPpm(file: Buffer): Bitmap {
	const [, width, height] = file.toString("latin1").match(/^P6\s(\d+)\s(\d+)\s255\s/)!.map(Number);
	const bmp = new Bitmap(width, height);
	const pixels = file.subarray(file.length - width * height * 3);
	for (let i = 0; i < width * height; i++) {
		bmp.data.set(pixels.subarray(i * 3, i * 3 + 3), i * 4);
		bmp.data[i * 4 + 3] = 255;
	}
	return bmp;
}

/** The format of the recorded images: a text PBM where 1 is black */
function toPbm(bmp: Bitmap): string {
	let text = `P1\n${bmp.width} ${bmp.height}\n`;
	for (let j = 0; j < bmp.height; j++) {
		for (let i = 0; i < bmp.width; i++) text += bmp.getRed(i, j) === 0 ? "1" : "0";
		text += "\n";
	}
	return text;
}

test("Adaptive Incremental Stippling places the same dots as the C# code", () => {
	const source = readPpm(fixture("madonna_200x150.ppm"));
	const result = new Bitmap(source.width, source.height);
	AIS.stipple(source, 600, result, new Random(1234));
	assert.equal(toPbm(result), fixture("ais.pbm").toString());
});

test("Wang tiles stippling places the same dots as the C# code", () => {
	const source = readPpm(fixture("madonna_200x150.ppm"));
	const result = new Bitmap(source.width, source.height);
	const json = readFileSync(new URL("../../docs/wangTileSet_1024spt_3cols.json", import.meta.url), "utf8");
	const { numColors, tiles } = fromCompactJson(json);
	new WTStipple(source, new WangTileSet(numColors, tiles, new Random(1234)), 11000, result);
	assert.equal(toPbm(result), fixture("wang.pbm").toString());
});

test("Wang tile generation produces the same tiles as the C# code", async () => {
	const { tiles } = await WangTileSet.generate(2, 32, new Random(1234));
	const expected = fixture("tiles_2cols_32spt.txt").toString().trim().split(/\r?\n/);
	assert.equal(tiles.length, expected.length);
	tiles.forEach((tile, t) => {
		const [colors, ...samples] = expected[t].split(" ");
		assert.equal(tile.edgeColors.join(","), colors);
		assert.equal(tile.distribution.length, samples.length, `number of samples in tile ${t}`);
		tile.distribution.forEach((s, i) => {
			const [x, y] = samples[i].split(",").map(Number);
			assert.ok(Math.abs(s.x - x) < 1e-12 && Math.abs(s.y - y) < 1e-12, `tile ${t}, sample ${i}`);
		});
	});
});

test("A tile set survives being saved and loaded as XML", async () => {
	const { numColors, tiles } = await WangTileSet.generate(2, 16, new Random(1));
	assert.deepEqual(fromXml(toXml({ numColors, tiles })), { numColors, tiles });
});
