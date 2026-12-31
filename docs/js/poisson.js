/*
    ================================================================================
    Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
    This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
    ================================================================================
    Ported from source/Poisson.cs, in commit 92bb4cd
*/
import { Random } from "./random.js";
export class PoissonSample {
    x;
    y;
    radius;
    ranking; // simply the sequence order
    constructor(x, y, radius, ranking) {
        this.x = x;
        this.y = y;
        this.radius = radius;
        this.ranking = ranking;
    }
    distSquared(s) {
        return (this.x - s.x) * (this.x - s.x) + (this.y - s.y) * (this.y - s.y);
    }
}
export class PoissonDistribution {
    samples = [];
    random;
    constructor(random) {
        this.random = random;
    }
    generate(desiredSamples, initialRadius = 0.15, attemptsPerRadius = 1000, radiusDecreaseFactor = 0.99) {
        this.toroidalDartThrowing(desiredSamples, initialRadius, attemptsPerRadius, radiusDecreaseFactor);
    }
    static toImage(samples, color, img, coverage) {
        const g = img.getContext("2d");
        const r = Math.max(1, Math.trunc(img.width / 100));
        g.fillStyle = "lightgray";
        g.fillRect(0, 0, img.width, img.height);
        g.fillStyle = color;
        for (let i = 0; i < Math.trunc(samples.length * coverage); i++) {
            g.beginPath();
            g.arc(samples[i].x * img.width, samples[i].y * img.height, r, 0, 2 * Math.PI);
            g.fill();
        }
    }
    /**
     * Toroidal Dart Throwing is when we apply the minimum-distance criterion also
     * wrapping around on the edges of the plane, so that we can put the resulting
     * distributions next to each other without clustering on the seams.
     */
    toroidalDartThrowing(desiredSamples, initialRadius, // e.g. 0.15
    attemptsPerRadius, // e.g. 1000
    radiusDecreaseFactor) {
        this.samples = [];
        let radius = initialRadius;
        while (this.samples.length < desiredSamples && radius > 0.0) {
            let attempts = 0;
            for (; attempts < attemptsPerRadius; attempts++) {
                const candidate = new PoissonSample(this.random.nextDouble(), this.random.nextDouble(), radius, this.samples.length / desiredSamples);
                // As opposed to regular dart throwing, we plan to compose
                // tiles made out of these Poisson distributions, meaning
                // that a given distribution may fit with itself on the
                // opposite edges. The 'toroidal' bit is in charge of fixing
                // this, by extending the distance checking wrapping around edges
                if (this.isCandidateValid(candidate, radius)) {
                    this.samples.push(candidate);
                    break;
                }
            }
            if (attempts === attemptsPerRadius)
                radius *= radiusDecreaseFactor;
        }
    }
    isCandidateValid(c, minDist) {
        const minDist2 = minDist * minDist;
        const cx = c.x;
        const cy = c.y;
        let res = true;
        for (let i = 0; res && i < this.samples.length; i++) {
            const s = this.samples[i];
            // regular dart throwing condition
            if (s.distSquared(c) < minDist2)
                res = false;
            // wrapped around edges
            c.x = cx + 1.0;
            if (res && s.distSquared(c) < minDist2)
                res = false;
            c.x = cx - 1.0;
            if (res && s.distSquared(c) < minDist2)
                res = false;
            c.x = cx;
            c.y = cy + 1.0;
            if (res && s.distSquared(c) < minDist2)
                res = false;
            c.y = cy - 1.0;
            if (res && s.distSquared(c) < minDist2)
                res = false;
            c.y = cy;
        }
        return res;
    }
}
