/*
 * Runs the algorithms in a background thread, so that the page stays responsive.
 * Takes the place of the threads started by source/Form1.cs
 */
import { AIS } from "./ais.js";
import { Bitmap } from "./bitmap.js";
import { WTStipple } from "./stipple.js";
import { WangTileSet } from "./tiles.js";
import { fromCompactJson, toCompactJson, toXml } from "./tileSetFile.js";
const post = (message, transfer = []) => self.postMessage(message, { transfer });
let resume = () => { };
self.onmessage = async ({ data }) => {
    try {
        if (data.type === "stipple")
            generateStippling(data);
        else if (data.type === "generate")
            await generateWangTiles(data);
        else
            resume();
    }
    catch (error) {
        post({ type: "error", message: String(error) });
    }
};
function generateStippling({ method, source, toneScaleBias, tileSet }) {
    const { width, height } = source;
    const sourceBmp = new Bitmap(width, height, source.data);
    const result = new Bitmap(width, height);
    const postResult = (finished) => post({ type: "stippled", result: new ImageData(result.data, width, height), finished });
    if (method === "wang") {
        // Stipple using Wang Tiles
        const { numColors, tiles } = fromCompactJson(tileSet);
        // this is merely a heuristic trying to produce sensible values for the tonalRange variable from a [0,1] source range
        const tonalRange = Math.pow(10, Math.trunc(toneScaleBias * 6)) + 10000;
        new WTStipple(sourceBmp, new WangTileSet(numColors, tiles), tonalRange, result);
    }
    else {
        // Stipple using Adaptive Incremental algorithm
        let lastUpdate = performance.now();
        AIS.onDebugStep = () => {
            if (performance.now() - lastUpdate < 30)
                return;
            postResult(false);
            lastUpdate = performance.now();
        };
        // this is merely a heuristic trying to produce sensible values for the K variable from a [0,1] source range
        const K = Math.trunc((1.0 - toneScaleBias) * 2048 + 64);
        AIS.stipple(sourceBmp, K, result);
    }
    postResult(true);
}
async function generateWangTiles({ numColors, samplesPerTile, debugSteps }) {
    WangTileSet.onProgressReport = (progress) => post({ type: "progress", progress });
    WangTileSet.onConsoleMessage = (message) => post({ type: "console", message });
    WangTileSet.onDebugStep = !debugSteps ? null : async (img, description) => {
        const image = await createImageBitmap(img);
        const resumed = new Promise((resolve) => { resume = resolve; });
        post({ type: "debugStep", image, description }, [image]);
        await resumed;
    };
    const tileSet = await WangTileSet.generate(numColors, samplesPerTile);
    const preview = new OffscreenCanvas(800, 800);
    tileSet.toNoiseTiles(preview, 200, 1);
    const image = preview.transferToImageBitmap();
    post({ type: "generated", image, xml: toXml(tileSet), compactJson: toCompactJson(tileSet) }, [image]);
}
