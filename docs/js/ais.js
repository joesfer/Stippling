/*
    ================================================================================
    Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
    This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
    ================================================================================
    Ported from source/AIS.cs, in commit 92bb4cd
*/
import { Bitmap } from "./bitmap.js";
import { Random } from "./random.js";
const BLACK = 0;
const WHITE = 255;
const TWO_PI = 2.0 * Math.PI;
/**
 * Auxiliary class used to define regions on the boundary from which
 * to generate new disk centers.
 */
class Arc {
    from;
    to;
    constructor(from, to) {
        console.assert(from < to);
        this.from = from;
        this.to = to;
    }
}
/**
 * Auxiliary class representing disks, used to define Poisson samples and
 * their boundaries.
 */
class Disk {
    x;
    y;
    radius;
    availableRange = [new Arc(0, TWO_PI)];
    constructor(x, y, radius) {
        this.x = x;
        this.y = y;
        this.radius = radius;
    }
    get hasAvailableRange() {
        return this.availableRange.length > 0;
    }
    availableAngle(random) {
        const a = this.availableRange[random.next(this.availableRange.length)];
        return random.nextDouble() * (a.to - a.from) + a.from;
    }
    subtractFromAvailableRange(D) {
        const cosBeta = Math.max(-1.0, Math.min(1.0, ((this.radius + D.radius) * 0.5) / (2.0 * D.radius)));
        const beta = Math.acos(cosBeta);
        if (beta < 1e-3)
            return;
        let dx = D.x - this.x;
        let dy = D.y - this.y;
        const l = Math.sqrt(dx * dx + dy * dy);
        dx /= l;
        dy /= l;
        let alpha = Math.atan2(dy, dx);
        if (alpha < 0)
            alpha += TWO_PI;
        const clippers = [];
        const from = alpha - beta;
        const to = alpha + beta;
        if (from >= 0 && to <= TWO_PI) {
            clippers.push(new Arc(from, to));
        }
        else {
            // clipping arc crosses 0 degrees. Split in two
            if (from < 0) {
                console.assert(to >= 0);
                if (to > 0)
                    clippers.push(new Arc(0, to));
                clippers.push(new Arc(from + TWO_PI, TWO_PI));
            }
            if (to > TWO_PI) {
                console.assert(from <= TWO_PI);
                if (from < TWO_PI)
                    clippers.push(new Arc(from, TWO_PI));
                clippers.push(new Arc(0, to - TWO_PI));
            }
        }
        for (const clipper of clippers) {
            const remaining = [];
            for (const arc of this.availableRange) {
                if (arc.from >= clipper.from && arc.to <= clipper.to) {
                    // completely culled
                    continue;
                }
                else if (arc.to < clipper.from || arc.from > clipper.to) {
                    // untouched
                    remaining.push(arc);
                }
                else if (arc.from <= clipper.from && arc.to >= clipper.from && arc.to <= clipper.to) {
                    remaining.push(new Arc(arc.from, clipper.from));
                }
                else if (arc.from >= clipper.from && arc.from <= clipper.to && arc.to >= clipper.to) {
                    remaining.push(new Arc(clipper.to, arc.to));
                }
                else {
                    // split in two
                    remaining.push(new Arc(arc.from, clipper.from));
                    remaining.push(new Arc(clipper.to, arc.to));
                }
            }
            this.availableRange = remaining;
        }
    }
}
/**
 * The AIS class is an implementation of the method described in the paper
 * "Adaptive Incremental Stippling using the Poisson-Disk Distribution"
 * Ignacio Ascencio-Lopez and Oscar Meruvia-Pastor and Hugo Hidalgo-Silva
 *
 * http://jgt.akpeters.com/papers/Ascencio-Lopez10/
 */
export class AIS {
    /** Called every 100 disks with the image so far */
    static onDebugStep = null;
    /**
     * Main method: builds a stippled representation from a source image
     * @param source Source image
     * @param K Measure of darkness on the result. The lower the value, the darker the image. Sensible range around 256 to 1024
     * @param result Resulting stippled image, the same size as the source
     */
    static stipple(source, K, result, random = new Random()) {
        result.clear(WHITE);
        const q = [];
        let head = 0; // index of the front of the queue
        const diskBuffer = new Bitmap(source.width, source.height);
        diskBuffer.clear(BLACK);
        const totalDensity = AIS.totalDensity(source);
        const r1 = Math.sqrt((result.width * result.height) / Math.trunc(totalDensity / K));
        {
            const Q = new Disk(random.next(result.width), random.next(result.height), r1);
            q.push(Q);
            AIS.addStipple(Q, result);
            AIS.drawDisk(Q, diskBuffer);
        }
        let steps = 0;
        while (head < q.length) {
            steps++;
            if (steps === 100) {
                AIS.onDebugStep?.(result);
                steps = 0;
            }
            const Q = q[head++];
            let attempts = 0;
            while (Q.hasAvailableRange && attempts < 5) {
                attempts++; // avoid getting stuck
                const alpha = Q.availableAngle(random);
                const P = new Disk(Q.x + (Q.radius + r1) * Math.cos(alpha), Q.y + (Q.radius + r1) * Math.sin(alpha), r1);
                const insideImage = P.x >= 0 && P.x < source.width && P.y >= 0 && P.y < source.height;
                if (!insideImage)
                    continue;
                const D = AIS.changeRadiusBasedOnLocalDensity(Q, P, alpha, source, K);
                if (D !== null && !AIS.overlaps(D, diskBuffer)) {
                    q.push(D);
                    AIS.addStipple(D, result);
                    AIS.drawDisk(D, diskBuffer);
                    Q.subtractFromAvailableRange(D);
                }
            }
        }
    }
    /**
     * Returns whether a disk overlaps any pixel on the provided disk buffer.
     * The test is performed in image space (and therefore not very accurate)
     */
    static overlaps(P, diskBuffer) {
        if (P.radius === Infinity)
            return true;
        for (let j = Math.max(0, Math.trunc(P.y - P.radius)); j < Math.min(diskBuffer.height, Math.ceil(P.y + P.radius)); j++) {
            for (let i = Math.max(0, Math.trunc(P.x - P.radius)); i < Math.min(diskBuffer.width, Math.ceil(P.x + P.radius)); i++) {
                const r2 = (P.x - i) * (P.x - i) + (P.y - j) * (P.y - j);
                if (r2 > P.radius * P.radius)
                    continue;
                if (diskBuffer.getRed(i, j) > 0)
                    return true;
            }
        }
        return false;
    }
    /**
     * Rasterizes a disk into the disk buffer. This buffer is used to check
     * for disk overlapping.
     */
    static drawDisk(d, diskBuffer) {
        diskBuffer.fillDisk(d.x, d.y, d.radius, WHITE);
    }
    static addStipple(d, bmp) {
        if (d.x < 0 || d.y < 0 || d.x >= bmp.width || d.y >= bmp.height)
            return;
        bmp.setPixel(Math.trunc(d.x), Math.trunc(d.y), BLACK);
    }
    /**
     * Given a disk P sampled around Q's periphery, representing a Poisson
     * sample over a density area on the source image, adjust its radius to
     * produce a second disk D based on the local intensity of the image
     * around its center.
     * Darker pixels on the source image will produce smaller disk radius,
     * leading to higher density of samples in the area. On the other hand,
     * lighter regions will space the samples further apart by increasing
     * their radius.
     * @param Q Previous disk, defining the boundary along which P was generated
     * @param P Disk to adjust
     * @param alpha Angle of P's center respect of Q's
     * @param bmp Source image to sample density from
     * @param K Measure of darkness
     * @returns Resulting disk, or null if the image is blank under P
     */
    static changeRadiusBasedOnLocalDensity(Q, P, alpha, bmp, K) {
        let diskDensity = AIS.diskDensity(P, bmp);
        if (diskDensity === 0)
            return null;
        // Iteratively adjust P's radius until its total density converges to the
        // desired value K
        let ratioR = Math.sqrt(K / diskDensity);
        const epsilon = 0.01;
        let i = 0;
        while (Math.abs(ratioR - 1.0) > epsilon && i < 6) {
            const rn = P.radius * ratioR;
            P = new Disk(Q.x + (Q.radius + rn) * Math.cos(alpha), Q.y + (Q.radius + rn) * Math.sin(alpha), rn);
            diskDensity = AIS.diskDensity(P, bmp);
            ratioR = Math.sqrt(K / diskDensity);
            i++;
        }
        return P;
    }
    /** Sample density within a disk */
    static diskDensity(d, bmp) {
        let diskDensity = 0.0;
        const radius = Math.max(0.5, d.radius);
        let squareArea;
        if (radius === 0.5) {
            const x = Math.trunc(Math.max(0, Math.min(bmp.width - 1, d.x)));
            const y = Math.max(0, Math.min(bmp.height - 1, Math.trunc(d.y)));
            diskDensity = 1.0 - bmp.getBrightness(x, y);
            squareArea = 1.0;
        }
        else {
            const top = Math.trunc(d.y - radius);
            const bottom = Math.trunc(d.y + radius);
            const left = Math.trunc(d.x - radius);
            const right = Math.trunc(d.x + radius);
            for (let j = Math.max(0, top); j <= Math.min(bmp.height - 1, bottom); j++) {
                for (let i = Math.max(0, left); i <= Math.min(bmp.width - 1, right); i++) {
                    diskDensity += 1.0 - bmp.getBrightness(i, j);
                }
            }
            squareArea =
                (Math.min(bmp.height, bottom) - Math.max(0, top) + 1) *
                    (Math.min(bmp.width, right) - Math.max(0, left) + 1);
        }
        // Despite the square and disk areas should behave similarly for the heuristic, I find
        // the latter to converge more reliably, producing less artifacts (disks diverging to incorrect sizes)
        const diskArea = d.radius * d.radius * Math.PI;
        return ((diskDensity * diskArea) / squareArea) * 255;
    }
    /** Total density on the image */
    static totalDensity(bmp) {
        let totalDensity = 0;
        for (let j = 0; j < bmp.height; j++) {
            for (let i = 0; i < bmp.width; i++) {
                totalDensity += Math.trunc((1.0 - bmp.getBrightness(i, j)) * 255);
            }
        }
        return totalDensity;
    }
}
