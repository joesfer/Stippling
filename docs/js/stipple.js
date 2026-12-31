/*
    ================================================================================
    Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
    This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
    ================================================================================
    Ported from source/Stipple.cs, in commit 92bb4cd
*/
import { Random } from "./random.js";
const BLACK = 0;
const WHITE = 255;
/** Stipple using Wang Tiles */
export class WTStipple {
    tileSet;
    constructor(source, tileSet, tonalRange, dest) {
        // Convert source image to grayscale
        const grayscale = toDensity(source);
        this.tileSet = tileSet;
        // Subdivide image recursively as long as we need more density on each leaf's tile
        // to account for the underlying sampled region on the image
        const r = new Random(tileSet.tiles.length);
        const rootTile = r.next(tileSet.tiles.length);
        const rect = { x: 0, y: 0, width: source.width, height: source.height };
        const minSize = 8;
        dest.clear(WHITE);
        this.refine_r(rootTile, rect, grayscale, minSize, 0, 5, tonalRange, dest);
    }
    refine_r(tile, rect, density, minSize, depth, maxDepth, toneScale, dest) {
        console.assert(tile !== -1);
        const distribution = this.tileSet.tiles[tile].distribution;
        const tileMaxDensity = distribution.length;
        // Cover the area with the current tile
        for (let i = 0; i < distribution.length; i++) {
            const stippleX = rect.x + Math.trunc(rect.width * distribution[i].x);
            const stippleY = rect.y + Math.trunc(rect.height * distribution[i].y);
            const r = 1;
            const area = r * r * Math.PI;
            const diskAvgDensity = diskDensity(density, stippleX, stippleY, r) / area;
            const factor = (0.1 * Math.pow(4, 2.0 * depth)) / toneScale;
            if (diskAvgDensity < i * factor)
                continue;
            dest.setPixel(stippleX, stippleY, BLACK);
        }
        // Check whether we need to keep subdividing
        if (rect.width <= minSize || rect.height <= minSize || depth === maxDepth)
            return;
        if ((Math.pow(0.1, -2) / Math.pow(4, 2 * depth)) * toneScale - tileMaxDensity > 16 * tileMaxDensity) {
            // we need to subdivide
            const subd = this.tileSet.getSubdivisions(tile);
            const splitsPerDimension = this.tileSet.splitsPerDimension;
            const childWidth = Math.floor(rect.width / splitsPerDimension);
            const childHeight = Math.floor(rect.height / splitsPerDimension);
            for (let j = 0; j < splitsPerDimension; j++) {
                for (let i = 0; i < splitsPerDimension; i++) {
                    const childRect = {
                        x: rect.x + i * childWidth,
                        y: rect.y + j * childHeight,
                        width: childWidth,
                        height: childHeight,
                    };
                    if (i === splitsPerDimension - 1) // adjust borders
                        childRect.width = rect.x + rect.width - childRect.x;
                    if (j === splitsPerDimension - 1) // adjust borders
                        childRect.height = rect.y + rect.height - childRect.y;
                    this.refine_r(subd[i][j], childRect, density, minSize, depth + 1, maxDepth, toneScale, dest);
                }
            }
        }
    }
}
function diskDensity(img, centerX, centerY, radius) {
    let sum = 0;
    for (let j = Math.max(0, centerY - radius); j < Math.min(img[0].length, centerY + radius); j++) {
        for (let i = Math.max(0, centerX - radius); i < Math.min(img.length, centerX + radius); i++) {
            const d2 = (i - centerX) * (i - centerX) + (j - centerY) * (j - centerY);
            if (d2 > radius * radius)
                continue;
            sum += img[i][j];
        }
    }
    return sum;
}
function toDensity(img) {
    const res = [];
    for (let i = 0; i < img.width; i++) {
        res[i] = new Float64Array(img.height);
        for (let j = 0; j < img.height; j++) {
            res[i][j] = 1.0 - img.getBrightness(i, j);
        }
    }
    return res;
}
