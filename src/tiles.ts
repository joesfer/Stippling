/*
	================================================================================
	Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
	This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
	================================================================================
	Ported from source/Tiles.cs, in commit 92bb4cd
*/

import { delaunay2DTriangulate } from "./delaunay.ts";
import { Vertex, pointInPolygon } from "./geomUtils.ts";
import { Graph } from "./graph.ts";
import { PoissonDistribution, PoissonSample } from "./poisson.ts";
import { Random } from "./random.ts";
import { Voronoi } from "./voronoi.ts";

export type Neighbour = 0 | 1 | 2 | 3;
export const Neighbour = { SOUTH: 0, NORTH: 1, EAST: 2, WEST: 3 } as const;
const NEIGHBOUR_NAMES = ["South", "North", "East", "West"];
const NUM_EDGES = 4;

/** Receives an illustration of each step while tiles are generated. Generation waits for it to return. */
export type DebugStep = (img: OffscreenCanvas, description: string) => Promise<void>;

/**
 * A source tile is basically a wrapper for a Poisson-Disk distribution to be used
 * as the seed for each Wang Tile
 */
export interface SourceTile {
	distribution: PoissonSample[];
	color: number;
}

export interface MergeCandidate {
	sample: PoissonSample;
	sourceDist: number;
}

/**
 * Wang Tiles, built from a source distribution and 4 more edge distributions merged in
 * as described in http://johanneskopf.de/publications/blue_noise/
 */
export class WangTile {
	/** Indexed by Neighbour */
	edgeColors: number[];
	distribution: PoissonSample[];

	constructor(edgeColors: number[], distribution: PoissonSample[]) {
		this.edgeColors = edgeColors;
		this.distribution = distribution;
	}

	static async create(
		distribution: PoissonSample[], neighbors: SourceTile[], random: Random, onDebugStep: DebugStep | null,
	): Promise<WangTile> {
		const edgeColors = [0, 0, 0, 0];

		// merge distribution with neighbor tiles
		console.assert(neighbors.length <= 4);
		for (let i = 0; i < neighbors.length; i++) {
			edgeColors[i] = neighbors[i].color;
			distribution = await mergeTiles(distribution, neighbors[i].distribution, i as Neighbour, onDebugStep);
		}

		makeProgressive(distribution, random);
		return new WangTile(edgeColors, distribution);
	}
}

function makeProgressive(distribution: PoissonSample[], random: Random): void {
	if (distribution.length < 2) return;

	distribution.sort((a, b) => a.ranking - b.ranking);

	// fix equal-ranking samples by random interleaving

	for (let i = 0; i < distribution.length; i++) {
		const rankingFixStart = i;
		const ranking = distribution[i].ranking;
		while (i + 1 < distribution.length && distribution[i + 1].ranking === ranking) {
			i++;
		}
		if (rankingFixStart < i) {
			const fixLength = i - rankingFixStart + 1;
			const interleavedSamples = distribution.slice(rankingFixStart, i + 1);
			for (let j = 0; j < fixLength; j++) {
				const a = random.next(fixLength);
				const b = random.next(fixLength);
				swap(interleavedSamples, a, b);
			}
			distribution.splice(rankingFixStart, fixLength, ...interleavedSamples);
		}
	}
	for (let i = 0; i < distribution.length; i++) distribution[i].ranking = i / distribution.length;

	// fix seam-neighbors

	const alpha = 0.5;
	for (let i = 2; i < distribution.length - 1; i++) {
		let j = i;
		const threshold = alpha / Math.sqrt(i);
		for (; j < distribution.length - 1; j++) {
			let d = Infinity;
			for (let k = 0; k < i; k++) {
				d = Math.min(d, distribution[j].distSquared(distribution[k]));
			}
			if (Math.sqrt(d) > threshold) break;
		}
		if (j !== i) swap(distribution, i, j);
	}
}

function swap<T>(array: T[], a: number, b: number): void {
	const aux = array[a];
	array[a] = array[b];
	array[b] = aux;
}

async function mergeTiles(
	source: PoissonSample[], toMerge: PoissonSample[], side: Neighbour, onDebugStep: DebugStep | null,
): Promise<PoissonSample[]> {
	const candidates: MergeCandidate[] = [];
	for (const s of source) candidates.push({ sample: s, sourceDist: 0 });
	// copied, because makeProgressive changes their ranking and they are merged into other tiles as well
	for (const s of toMerge) candidates.push({ sample: new PoissonSample(s.x, s.y, s.radius, s.ranking), sourceDist: 1 });

	// apply a temporary scaling to the Poisson points (in 0-1 range)
	// before Delaunay triangulation (we'll undo this later) to avoid
	// requiring very small epsilons for point snapping etc which
	// may lead to numeric issues.
	const scale = 1000.0;

	const vertices = candidates.map((c) => new Vertex(c.sample.x * scale, c.sample.y * scale));

	const adjacency = delaunay2DTriangulate(vertices, false);
	if (adjacency === null) throw new Error("Delaunay triangulation failed");

	for (const v of adjacency.vertices) {
		v.x /= scale;
		v.y /= scale;
	}

	const debugImage = onDebugStep ? new OffscreenCanvas(800, 800) : null;
	const name = NEIGHBOUR_NAMES[side];

	const v = Voronoi.fromDelaunay(adjacency);
	if (debugImage && onDebugStep) {
		adjacency.toImage(debugImage);
		await onDebugStep(debugImage, `Merging ${name} tile: Delaunay triangulation of the points of both tiles`);
		v.toImage(debugImage, adjacency);
		await onDebugStep(debugImage, `Merging ${name} tile: Voronoi diagram generated from Delaunay Triangulation`);
	}

	const g = new Graph(v, adjacency, candidates);

	for (let i = 0; i < NUM_EDGES; i++) {
		if (i !== side) g.clip(i as Neighbour);
	}
	const [v0, v1] = g.clip(side);

	const path = g.shortestPath(v0, v1);
	const shape = g.generateShape(path);

	if (debugImage && onDebugStep) {
		g.toImage(debugImage);
		await onDebugStep(debugImage, `Merging ${name} tile: Convert voronoi diagram into a graph`);

		const grph = debugImage.getContext("2d")!;
		grph.strokeStyle = "orange";
		grph.lineWidth = 4;
		grph.beginPath();
		for (const p of shape) grph.lineTo(p.x * debugImage.width, p.y * debugImage.height);
		grph.stroke();
		grph.lineWidth = 1;
		await onDebugStep(debugImage, `Merging ${name} tile: Orange line displays the lowest cost seam`);
	}

	for (let i = 0; i < shape.length - 1; i++) { // skip last one as it is the same as the first element (they're references)
		shape[i].x *= scale;
		shape[i].y *= scale;
	}
	const isInsideSeam = (s: PoissonSample) => pointInPolygon(new Vertex(s.x * scale, s.y * scale), shape);

	const result: PoissonSample[] = [];
	for (const c of candidates) {
		const insideSeam = isInsideSeam(c.sample);
		if ((insideSeam && c.sourceDist === 1) || (!insideSeam && c.sourceDist === 0)) {
			result.push(c.sample);
		}
	}

	if (debugImage && onDebugStep) {
		const grph = debugImage.getContext("2d")!;
		grph.fillStyle = "white";
		grph.fillRect(0, 0, debugImage.width, debugImage.height);
		for (const s of result) {
			grph.fillStyle = isInsideSeam(s) ? "red" : "gray";
			grph.beginPath();
			grph.arc(s.x * debugImage.width, s.y * debugImage.height, debugImage.width * 0.01, 0, 2 * Math.PI);
			grph.fill();
		}
		await onDebugStep(debugImage, `Merging ${name} tile: gray dots = base tile, red dots = merged points`);
	}
	return result;
}

/**
 * A Wang tile set is a collection of Wang Tiles generated from a number of input colors and
 * source distributions. We combine the edge colors in every possible combination to have
 * the so-called Complete Set, which enables any permutation while covering the plane.
 * Since this process takes a long time, a set can be saved to a file (see tileSetFile.ts).
 */
export class WangTileSet {
	static onConsoleMessage: ((msg: string) => void) | null = null;
	static onProgressReport: ((progress: number) => void) | null = null;
	static onDebugStep: DebugStep | null = null;

	numColors: number;
	tiles: WangTile[];
	/** For each tile, the tiles it is replaced with when subdivided, indexed by row and column */
	private subdivisions: number[][][] = [];
	readonly splitsPerDimension = 4;
	private tilesSortedByWest: number[][] = [];
	private tilesSortedByWestNorth: number[][][] = [];
	private random: Random;

	constructor(numColors: number, tiles: WangTile[], random = new Random()) {
		this.numColors = numColors;
		this.tiles = tiles;
		this.random = random;
		this.sortTiles();
		this.makeRecursive();
	}

	static async generate(numColors: number, samplesPerTile: number, random = new Random()): Promise<WangTileSet> {
		const { onConsoleMessage, onProgressReport, onDebugStep } = WangTileSet;
		const numTiles = Math.pow(numColors, NUM_EDGES);
		const debugImage = onDebugStep ? new OffscreenCanvas(800, 800) : null;

		// generate Poisson distributions

		onConsoleMessage?.(`Generating ${numTiles} source Poisson Distributions with ${samplesPerTile} samples each...`);
		const generator = new PoissonDistribution(random);
		const distributions: PoissonSample[][] = [];
		for (let t = 0; t < numTiles; t++) {
			onProgressReport?.((t + 1) / numTiles);
			generator.generate(samplesPerTile);
			distributions.push(generator.samples);
			if (debugImage && onDebugStep) {
				PoissonDistribution.toImage(generator.samples, "black", debugImage, 1);
				await onDebugStep(debugImage, `Poisson Distribution ${t + 1}`);
			}
		}

		// generate seam tiles

		const seamTiles: SourceTile[] = [];
		for (let i = 0; i < numColors; i++) {
			generator.generate(samplesPerTile);
			seamTiles.push({ distribution: generator.samples, color: i });
		}

		// generate all edge permutations
		/*
		 * 0000 0001 0002 ... 000n
		 * 0010 0011 0012 ... 001n
		 * 0020 0021 0022 ... 002n
		 * ...
		 * 00n0 00n1 00n2 ... 00nn
		 *
		 * 0100 0101 0102 ... 010n
		 * 0110 0111 0112 ... 011n
		 * ...
		 * 01n0 01n1 01n2 ... 01nn
		 *
		 * ...
		 *
		 * nnn0 nnn1 nnn2 ... nnnn
		 */
		const edgeCol: number[][] = [];
		for (let i = 0; i < numTiles; i++) {
			edgeCol[i] = [];
			for (let j = 0; j < NUM_EDGES; j++) {
				edgeCol[i][j] = Math.trunc(i / Math.pow(numColors, j)) % numColors;
			}
		}

		// generate wang tiles

		onConsoleMessage?.("Merging distributions to generate Wang Tiles...");
		const tiles: WangTile[] = [];
		for (let t = 0; t < numTiles; t++) {
			onProgressReport?.((t + 1) / numTiles);
			const neighbours = numColors > 1 ? edgeCol[t].map((color) => seamTiles[color]) : [];
			tiles.push(await WangTile.create(distributions[t], neighbours, random, onDebugStep));
		}

		const tileSet = new WangTileSet(numColors, tiles, random);
		if (debugImage && onDebugStep) {
			tileSet.toColorTiles(debugImage, 32);
			await onDebugStep(debugImage, "Sample coverage of the generated Wang Tiles");
		}
		return tileSet;
	}

	/** Debug: cover the image plane with a random distribution of color-filled tiles to check the aperiodicity */
	toColorTiles(img: OffscreenCanvas, tileSize: number): void {
		const colors = Array.from({ length: this.numColors }, (_, i) => `hsl(${(i * 360) / this.numColors} 65% 55%)`);

		const corners: Record<Neighbour, [number, number][]> = {
			[Neighbour.NORTH]: [[0, 0], [1, 0]],
			[Neighbour.SOUTH]: [[0, 1], [1, 1]],
			[Neighbour.EAST]: [[1, 0], [1, 1]],
			[Neighbour.WEST]: [[0, 0], [0, 1]],
		};
		const tileImgs = this.tiles.map((wt) => {
			const bmp = new OffscreenCanvas(tileSize, tileSize);
			const g = bmp.getContext("2d")!;
			for (const i of [Neighbour.NORTH, Neighbour.SOUTH, Neighbour.EAST, Neighbour.WEST]) {
				const [a, b] = corners[i];
				g.fillStyle = colors[wt.edgeColors[i]];
				g.beginPath();
				g.moveTo(a[0] * tileSize, a[1] * tileSize);
				g.lineTo(tileSize / 2, tileSize / 2);
				g.lineTo(b[0] * tileSize, b[1] * tileSize);
				g.fill();
			}
			return bmp;
		});
		this.toImage(img, tileSize, tileImgs);
	}

	/** Debug: cover the image plane with the samples of a random distribution of tiles */
	toNoiseTiles(img: OffscreenCanvas, tileSize: number, coverage: number): void {
		const tileImgs = this.tiles.map((wt) => {
			const bmp = new OffscreenCanvas(tileSize, tileSize);
			PoissonDistribution.toImage(wt.distribution, "black", bmp, coverage);
			return bmp;
		});
		this.toImage(img, tileSize, tileImgs);
	}

	getSubdivisions(tile: number): number[][] {
		console.assert(tile >= 0 && tile < this.tiles.length);
		return this.subdivisions[tile];
	}

	private makeRecursive(): void {
		const numSubdivisions = this.splitsPerDimension;
		// create subdivision rules

		// for each color, generate a UNIQUE sequence of numSubdivisions colors
		// There is a total of pow(numColors, numSubdivisions) combinations,
		// we'll choose evenly space samples
		const combinatory = Math.pow(this.numColors, numSubdivisions);
		const rules: number[][] = [];
		for (let i = 0; i < this.numColors; i++) {
			const rule: number[] = [];
			let ruleIndex = Math.trunc(((i + 1) * combinatory) / (this.numColors + 1));
			for (let j = 0; j < numSubdivisions; j++) {
				const power = Math.pow(this.numColors, numSubdivisions - j - 1);
				const element = Math.trunc(ruleIndex / power);
				ruleIndex -= element * power;
				rule.push(element);
			}
			rules[i] = rule;
		}

		// subdivide each tile
		this.subdivisions = this.tiles.map((tile) => this.subdivide(tile, numSubdivisions, rules));
	}

	private subdivide(tile: WangTile, subdivisions: number, rules: number[][]): number[][] {
		const result: number[][] = [];

		// the rules determine, for each edge color on the source tile, a
		// list of colors it is substituted with in the subdivided tile set

		/*
		 *
		 *                              _a__b__c__d_         _______________
		 *   -------cN--------        m|\ /\ /\ /\ /|i      |\ /|\ /|\ /|\ /|
		 *  |\               /|        |/          \|       |/_\|/_\|/_\|/_\|
		 *  |  \           /  |       n|\          /|j      |\ /|\ /|\ /|\ /|
		 *  |    \       /    |        |/          \|       |/_\|/_\|/_\|/_\|
		 *  |      \   /      |       o|\          /|k      |\ /|\ /|\ /|\ /|
		 *  cW       X       cE  -->   |/          \|  -->  |/_\|/_\|/_\|/_\|
		 *  |      /   \      |       p|\          /|l      |\ /|\ /|\ /|\ /|
		 *  |    /       \    |        |/_\/_\/_\/_\|       |/_\|/_\|/_\|/_\|
		 *  |  /           \  |          e  f  g  h
		 *  | /              \|
		 *  |/------cS--------
		 *
		 *  cN --> a,b,c,d
		 *  cS --> e,f,g,h
		 *  cE --> i,j,k,l
		 *  cW --> m,n,o,p
		 *
		 * Only corners have 2 restrictions (m-a, d-i, p-e, l-h), remaining
		 * edges have 1 restriction then we use the scanline algorithm to
		 * fill-in the gaps
		 */
		const upperRow: number[] = new Array(subdivisions).fill(0);

		for (let i = 0; i < subdivisions; i++) {
			result[i] = [];
			for (let j = 0; j < subdivisions; j++) {
				const restrictions = [-1, -1, -1, -1];

				if (i === 0) restrictions[Neighbour.NORTH] = rules[tile.edgeColors[Neighbour.NORTH]][j];
				if (i === subdivisions - 1) restrictions[Neighbour.SOUTH] = rules[tile.edgeColors[Neighbour.SOUTH]][j];
				if (j === 0) restrictions[Neighbour.WEST] = rules[tile.edgeColors[Neighbour.WEST]][i];
				if (j === subdivisions - 1) restrictions[Neighbour.EAST] = rules[tile.edgeColors[Neighbour.EAST]][i];

				if (i > 0) restrictions[Neighbour.NORTH] = this.tiles[upperRow[j]].edgeColors[Neighbour.SOUTH];
				if (j > 0) restrictions[Neighbour.WEST] = this.tiles[result[i][j - 1]].edgeColors[Neighbour.EAST];

				result[i][j] = this.findTile(restrictions);
			}
			for (let j = 0; j < subdivisions; j++) upperRow[j] = result[i][j];
		}
		return result;
	}

	private findTile(colors: number[]): number {
		const candidates: number[] = [];
		for (let i = 0; i < this.tiles.length; i++) {
			if (colors.every((color, j) => color < 0 || this.tiles[i].edgeColors[j] === color)) candidates.push(i);
		}

		if (candidates.length === 0) return -1;
		return candidates[this.random.next(candidates.length)];
	}

	private sortTiles(): void {
		for (let i = 0; i < this.numColors; i++) {
			this.tilesSortedByWest[i] = [];
			this.tilesSortedByWestNorth[i] = [];
			for (let j = 0; j < this.numColors; j++) this.tilesSortedByWestNorth[i][j] = [];
		}
		this.tiles.forEach((tile, t) => {
			const west = tile.edgeColors[Neighbour.WEST];
			const north = tile.edgeColors[Neighbour.NORTH];
			this.tilesSortedByWest[west].push(t);
			this.tilesSortedByWestNorth[west][north].push(t);
		});
	}

	private toImage(img: OffscreenCanvas, tileSize: number, tileImgs: OffscreenCanvas[]): void {
		const g = img.getContext("2d")!;
		const tilesW = Math.trunc(img.width / tileSize);
		const tilesH = Math.trunc(img.height / tileSize);

		let lastTile: WangTile | null = null;
		let lastRow: number[] = [];
		for (let j = 0; j < tilesH; j++) {
			const currentRow: number[] = [];
			for (let i = 0; i < tilesW; i++) {
				let current: number;
				if (lastTile === null) {
					// no restrictions
					current = this.random.next(this.tiles.length);
				} else {
					let availableTiles: number[];
					if (j === 0) {
						// only restriction is west edge, which has to match
						// the east edge of the last tile placed
						availableTiles = this.tilesSortedByWest[lastTile.edgeColors[Neighbour.EAST]];
					} else {
						// restrict by west and north edges
						const west = i === 0 ? this.random.next(this.numColors) : lastTile.edgeColors[Neighbour.EAST];
						const north = this.tiles[lastRow[i]].edgeColors[Neighbour.SOUTH];
						availableTiles = this.tilesSortedByWestNorth[west][north];
					}
					current = availableTiles[this.random.next(availableTiles.length)];
				}

				currentRow[i] = current;
				g.drawImage(tileImgs[current], i * tileSize, j * tileSize);
				lastTile = this.tiles[current];
			}
			lastRow = currentRow;
		}
	}
}
