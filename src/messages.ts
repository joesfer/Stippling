/** Messages between the page (app.ts) and the worker that does the heavy lifting (worker.ts) */

export type Method = "wang" | "incremental";

export type Request =
	| { type: "stipple"; method: Method; source: ImageData; toneScaleBias: number; tileSet: string }
	| { type: "generate"; numColors: number; samplesPerTile: number; debugSteps: boolean }
	/** Sent after each "debugStep" to let the worker carry on */
	| { type: "continue" };

export type Response =
	| { type: "stippled"; result: ImageData; finished: boolean }
	| { type: "progress"; progress: number }
	| { type: "console"; message: string }
	| { type: "debugStep"; image: ImageBitmap; description: string }
	/** The new tile set in both formats, see tileSetFile.ts */
	| { type: "generated"; image: ImageBitmap; xml: string; compactJson: string }
	| { type: "error"; message: string };
