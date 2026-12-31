/*
    ================================================================================
    Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
    This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
    ================================================================================
    Ported from source/GeomUtils.cs, in commit 92bb4cd
*/
export class Vertex {
    x;
    y;
    constructor(x = 0, y = 0) {
        this.x = x;
        this.y = y;
    }
    static distance(a, b) {
        return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
    }
    static dot(a, b) {
        return a.x * b.x + a.y * b.y;
    }
    static add(a, b) {
        return new Vertex(a.x + b.x, a.y + b.y);
    }
    static sub(a, b) {
        return new Vertex(a.x - b.x, a.y - b.y);
    }
    static mul(a, f) {
        return new Vertex(a.x * f, a.y * f);
    }
    static normalize(v) {
        const f = v.length();
        return new Vertex(v.x / f, v.y / f);
    }
    length() {
        return Math.sqrt(this.x * this.x + this.y * this.y);
    }
}
/** The z component of the cross product. Its sign tells to which side of a the vector b points. */
function cross(a, b) {
    return a.x * b.y - a.y * b.x;
}
/** Returns the intersection point of segments AB and CD, or null if they don't cross. */
export function segmentIntersect(A, B, C, D) {
    const AB = Vertex.sub(B, A);
    const AC = Vertex.sub(C, A);
    const CD = Vertex.sub(D, C);
    // C and D have to be on different sides of the line AB, and not too close to it
    const sideC = cross(AB, AC);
    const sideD = cross(AB, Vertex.sub(D, A));
    if (Math.min(Math.abs(sideC), Math.abs(sideD)) <= 1e-3 || sideC > 0 === sideD > 0)
        return null;
    // the line CD meets the line AB at A + t * AB, which is in the segment if t is between 0 and 1
    const t = cross(AC, CD) / cross(AB, CD);
    return t > 0 && t < 1 ? Vertex.add(A, Vertex.mul(AB, t)) : null;
}
export function pointInPolygon(p, polygon) {
    if (polygon.length < 4)
        return false; // idx 0 and n are the same, so we need 2 extra points minimum
    // polygon is considered a closed shape made of edges linking vi and vi+1
    console.assert(polygon[0] === polygon[polygon.length - 1]);
    // trace an "infinite" line from the source point and count the number
    // of intersections with the polygon edges. Even number = the point
    // is outside, odd number if it's inside.
    // We will use a horizontal line, but to avoid intersections with the
    // VERTICES on any segment, we'll sort the Y coordinates of every vertex
    // and find a gap
    const y = [];
    for (let i = 0; i < polygon.length - 1; i++) {
        y.push(polygon[i].y);
    }
    y.sort((a, b) => a - b);
    if (p.y <= y[0] || p.y >= y[y.length - 1])
        return false;
    // we've already ruled out the cases where p.y < all values and p.y > all values, so index must be within 1..n-1
    const index = y.findIndex((value) => value >= p.y);
    const approxY = (y[index - 1] + y[index]) * 0.5;
    const rayEndPoint = new Vertex(p.x + 10000.0, // make it a big number, but not so big as to cause numerical issues
    approxY);
    // count intersections
    let intersections = 0;
    for (let i = 0; i < polygon.length - 1; i++) {
        if (segmentIntersect(polygon[i], polygon[i + 1], p, rayEndPoint))
            intersections++;
    }
    return intersections % 2 !== 0;
}
