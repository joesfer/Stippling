import { fromXml, toCompactJson } from "./tileSetFile.js";
const MAX_IMAGE_SIZE = 1024; // larger pictures are scaled down
const DEBUG_STEP_MILLISECONDS = 100;
const element = (id) => document.getElementById(id);
/** Starts the worker on a request. The returned function cancels it. */
function run(request, onResponse) {
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => onResponse(data, (reply) => worker.postMessage(reply));
    worker.onerror = (event) => onResponse({ type: "error", message: event.message || "Could not start the worker" }, () => { });
    worker.postMessage(request);
    return () => worker.terminate();
}
function download(content, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(content);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
const parameters = new URLSearchParams(location.search);
// ---------------------------------------------------------------- Tabs
const tabs = [element("tabStippling"), element("tabTiles")];
function showTab(selected) {
    for (const tab of tabs) {
        tab.setAttribute("aria-selected", String(tab === selected));
        element(tab.getAttribute("aria-controls")).hidden = tab !== selected;
    }
}
for (const tab of tabs)
    tab.onclick = () => showTab(tab);
// ---------------------------------------------------------------- Stippling
const sourceCanvas = element("source");
/** The stippled image. What the page shows is the copy drawn by showResult() */
const resultImage = document.createElement("canvas");
const resultCanvas = element("result");
const resultFrame = element("resultFrame");
const stipplingForm = element("stipplingForm");
const stipplingStatus = element("stipplingStatus");
const toneScale = element("toneScale");
const tilesFile = element("tilesFile");
const goButton = element("go");
const saveButton = element("save");
/** Tile sets by their value in the tilesFile list, in compact JSON format */
const tileSets = new Map();
let cancelStippling = null;
const selectedMethod = () => new FormData(stipplingForm).get("method");
function loadSource(image) {
    const scale = Math.min(1, MAX_IMAGE_SIZE / Math.max(image.width, image.height));
    sourceCanvas.width = Math.max(1, Math.round(image.width * scale));
    sourceCanvas.height = Math.max(1, Math.round(image.height * scale));
    const g = sourceCanvas.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "white"; // behind transparent pictures
    g.fillRect(0, 0, sourceCanvas.width, sourceCanvas.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(image, 0, 0, sourceCanvas.width, sourceCanvas.height);
}
function finishStippling(status) {
    cancelStippling?.();
    cancelStippling = null;
    goButton.textContent = "Go!";
    stipplingStatus.textContent = status;
}
function generateStippling() {
    cancelStippling?.();
    const { width, height } = sourceCanvas;
    const source = sourceCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, width, height);
    const toneScaleBias = (toneScale.valueAsNumber - Number(toneScale.min)) / (Number(toneScale.max) - Number(toneScale.min));
    const request = {
        type: "stipple", method: selectedMethod(), source, toneScaleBias, tileSet: tileSets.get(tilesFile.value),
    };
    resultImage.width = width;
    resultImage.height = height;
    saveButton.disabled = true;
    goButton.textContent = "Cancel";
    stipplingStatus.textContent = "Stippling…";
    const start = performance.now();
    cancelStippling = run(request, (response) => {
        if (response.type === "error")
            finishStippling(response.message);
        if (response.type !== "stippled")
            return;
        resultImage.getContext("2d").putImageData(response.result, 0, 0);
        showResult();
        if (response.finished) {
            let dots = 0;
            for (let i = 0; i < response.result.data.length; i += 4) {
                if (response.result.data[i] === 0)
                    dots++;
            }
            finishStippling(`${dots.toLocaleString("en")} dots in ${Math.round(performance.now() - start)} ms`);
            saveButton.disabled = false;
        }
    });
}
function updateMethod() {
    element("tilesFileLabel").hidden = selectedMethod() !== "wang";
}
stipplingForm.onsubmit = (event) => {
    event.preventDefault();
    if (cancelStippling)
        finishStippling("Cancelled");
    else
        generateStippling();
};
for (const input of document.querySelectorAll('input[name="method"]')) {
    input.onchange = () => {
        updateMethod();
        generateStippling();
    };
}
toneScale.onchange = generateStippling;
element("browseSource").onclick = () => element("sourceFile").click();
element("sourceFile").onchange = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file)
        return;
    try {
        loadSource(await createImageBitmap(file));
        generateStippling();
    }
    catch {
        finishStippling(`${file.name} is not an image this browser can open`);
    }
};
function addTileSet(value, label, compactJson) {
    tileSets.set(value, compactJson);
    const option = tilesFile.querySelector(`option[value="${value}"]`) ?? new Option("", value);
    option.textContent = label;
    tilesFile.add(option, tilesFile.options[tilesFile.options.length - 1]);
    tilesFile.value = value;
}
let lastTilesFile = tilesFile.value;
tilesFile.onchange = () => {
    if (tilesFile.value === "browse") {
        tilesFile.value = lastTilesFile;
        element("tilesXml").click();
    }
    else {
        lastTilesFile = tilesFile.value;
        generateStippling();
    }
};
element("tilesXml").onchange = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file)
        return;
    try {
        addTileSet("file", file.name, toCompactJson(fromXml(await file.text())));
        lastTilesFile = tilesFile.value;
        generateStippling();
    }
    catch (error) {
        finishStippling(String(error));
    }
};
/**
 * Fit the result in the page, or show it at its actual size. The fast filter browsers use
 * to scale down a canvas skips pixels, which draws patterns over the dots, so scale it here.
 */
function showResult() {
    const { width, height } = resultImage;
    const actualSize = resultCanvas.classList.contains("actualSize");
    const scale = actualSize ? 1 : Math.min(1, (resultFrame.clientWidth * devicePixelRatio) / width);
    resultCanvas.width = Math.max(1, Math.round(width * scale));
    resultCanvas.height = Math.max(1, Math.round(height * scale));
    resultCanvas.style.width = `${actualSize ? width : Math.min(width, resultFrame.clientWidth)}px`;
    const g = resultCanvas.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(resultImage, 0, 0, resultCanvas.width, resultCanvas.height);
}
resultCanvas.onclick = () => {
    resultCanvas.classList.toggle("actualSize");
    showResult();
};
let shownWidth = 0;
new ResizeObserver(() => {
    if (resultFrame.clientWidth === shownWidth)
        return;
    shownWidth = resultFrame.clientWidth;
    showResult();
}).observe(resultFrame);
saveButton.onclick = () => {
    // stippled images look better when upsampled, so dots look rounder
    const upsampled = document.createElement("canvas");
    upsampled.width = resultImage.width * 4;
    upsampled.height = resultImage.height * 4;
    upsampled.getContext("2d").drawImage(resultImage, 0, 0, upsampled.width, upsampled.height);
    upsampled.toBlob((blob) => blob && download(blob, "stippling.png"));
};
// ---------------------------------------------------------------- Wang tiles generation
const tilesStatus = element("tilesStatus");
const progress = element("progress");
const debugImage = element("debugImage");
const generateButton = element("generate");
const pauseButton = element("pause");
const stepButton = element("step");
const saveTilesButton = element("saveTiles");
let cancelGeneration = null;
let paused = false;
/** Lets the worker move on from the step on display */
let nextStep = null;
let generatedXml = "";
function setPaused(value) {
    paused = value;
    pauseButton.textContent = paused ? "Play" : "Pause";
    stepButton.disabled = !paused;
}
function takeStep() {
    const step = nextStep;
    nextStep = null;
    step?.();
}
function showDebugImage(image) {
    debugImage.hidden = false;
    debugImage.getContext("2d").drawImage(image, 0, 0);
    image.close();
}
function finishGeneration(status) {
    cancelGeneration?.();
    cancelGeneration = null;
    nextStep = null;
    setPaused(false);
    pauseButton.disabled = true;
    generateButton.textContent = "Generate tiles";
    progress.value = 0;
    tilesStatus.textContent = status;
}
function generateWangTiles() {
    const numColors = element("edgeColors").valueAsNumber;
    const samplesPerTile = element("samplesPerTile").valueAsNumber;
    const debugSteps = element("debugSteps").checked;
    generateButton.textContent = "Cancel";
    pauseButton.disabled = !debugSteps;
    const start = performance.now();
    cancelGeneration = run({ type: "generate", numColors, samplesPerTile, debugSteps }, (response, reply) => {
        switch (response.type) {
            case "progress":
                progress.value = response.progress;
                break;
            case "console":
                tilesStatus.textContent = response.message;
                break;
            case "debugStep":
                showDebugImage(response.image);
                tilesStatus.textContent = response.description;
                nextStep = () => reply({ type: "continue" });
                setTimeout(() => { if (!paused)
                    takeStep(); }, DEBUG_STEP_MILLISECONDS);
                break;
            case "generated": {
                showDebugImage(response.image);
                generatedXml = response.xml;
                saveTilesButton.disabled = false;
                addTileSet("generated", `Generated: ${samplesPerTile} samples, ${numColors} colours`, response.compactJson);
                lastTilesFile = tilesFile.value;
                const seconds = ((performance.now() - start) / 1000).toFixed(1);
                finishGeneration(`Generated ${Math.pow(numColors, 4)} tiles in ${seconds} s. They are now selected in the Stippling tab.`);
                break;
            }
            case "error":
                finishGeneration(response.message);
                break;
        }
    });
}
element("tilesForm").onsubmit = (event) => {
    event.preventDefault();
    if (cancelGeneration)
        finishGeneration("Cancelled");
    else
        generateWangTiles();
};
pauseButton.onclick = () => {
    setPaused(!paused);
    if (!paused)
        takeStep();
};
stepButton.onclick = takeStep;
saveTilesButton.onclick = () => download(new Blob([generatedXml], { type: "application/xml" }), "tiles.xml");
// ---------------------------------------------------------------- Start
async function fetchFile(path) {
    const response = await fetch(path);
    if (!response.ok)
        throw new Error(`Could not load ${path}`);
    return response;
}
if (parameters.get("tab") === "tiles")
    showTab(element("tabTiles"));
if (parameters.get("method") === "incremental") {
    document.querySelector('input[value="incremental"]').checked = true;
}
if (Number(parameters.get("tone")) > 0)
    toneScale.value = parameters.get("tone");
updateMethod();
try {
    goButton.disabled = true;
    const [image, tileSet] = await Promise.all([
        fetchFile("portrait.jpg").then((file) => file.blob()).then(createImageBitmap),
        fetchFile("wangTileSet_1024spt_3cols.json").then((file) => file.text()),
    ]);
    tileSets.set("default", tileSet);
    loadSource(image);
    goButton.disabled = false;
    generateStippling();
}
catch (error) {
    stipplingStatus.textContent = String(error);
}
