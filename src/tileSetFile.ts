import { PoissonSample } from "./poisson.ts";
import { WangTile } from "./tiles.ts";

/** What a saved tile set contains. Pass it to the WangTileSet constructor. */
export interface TileSetData {
	numColors: number;
	tiles: WangTile[];
}

/** Read a tile set saved by the C# application, or by toXml() */
export function fromXml(xml: string): TileSetData {
	const values = (text: string, tag: string) =>
		[...text.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "g"))].map((match) => Number(match[1]));

	const tiles = xml.split("<WangTile>").slice(1).map((tile) => {
		const x = values(tile, "x");
		const y = values(tile, "y");
		const radius = values(tile, "radius");
		const ranking = values(tile, "ranking");
		return new WangTile(values(tile, "int"), x.map((_, i) => new PoissonSample(x[i], y[i], radius[i], ranking[i])));
	});
	const [numColors] = values(xml, "numColors");
	if (!(numColors > 0) || tiles.length !== Math.pow(numColors, 4)) throw new Error("This is not a Wang tile set file");
	return { numColors, tiles };
}

/** Save a tile set in the format of the C# application */
export function toXml({ numColors, tiles }: TileSetData): string {
	const sample = (s: PoissonSample) => `        <PoissonSample>
          <x>${s.x}</x>
          <y>${s.y}</y>
          <radius>${s.radius}</radius>
          <ranking>${s.ranking}</ranking>
        </PoissonSample>
`;
	const tile = (t: WangTile) => `    <WangTile>
      <edgeColors>
${t.edgeColors.map((color) => `        <int>${color}</int>\n`).join("")}      </edgeColors>
      <distribution>
${t.distribution.map(sample).join("")}      </distribution>
    </WangTile>
`;
	return `<?xml version="1.0" encoding="utf-8"?>
<WangTileSet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <numColors>${numColors}</numColors>
  <tiles>
${tiles.map(tile).join("")}  </tiles>
</WangTileSet>
`;
}

/**
 * The same tile set as JSON, about 8 times smaller. It keeps only what stippling
 * needs: `distribution` is x0, y0, x1, y1... in ranking order.
 */
interface CompactTileSet {
	numColors: number;
	tiles: { edgeColors: number[]; distribution: number[] }[];
}

export function toCompactJson({ numColors, tiles }: TileSetData): string {
	const compact: CompactTileSet = {
		numColors,
		tiles: tiles.map((t) => ({
			edgeColors: t.edgeColors,
			distribution: t.distribution.flatMap((s) => [s.x, s.y]),
		})),
	};
	return JSON.stringify(compact).replaceAll('{"edgeColors"', '\n{"edgeColors"') + "\n";
}

export function fromCompactJson(json: string): TileSetData {
	const compact: CompactTileSet = JSON.parse(json);
	const tiles = compact.tiles.map(({ edgeColors, distribution }) => {
		const samples: PoissonSample[] = [];
		for (let i = 0; i < distribution.length; i += 2) {
			samples.push(new PoissonSample(distribution[i], distribution[i + 1], 0, samples.length));
		}
		return new WangTile(edgeColors, samples);
	});
	return { numColors: compact.numColors, tiles };
}
