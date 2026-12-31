/*
    ================================================================================
    Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
    This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
    ================================================================================
    Ported from source/Delaunay.cs, in commit 92bb4cd
*/
import { Vertex, segmentIntersect } from "./geomUtils.js";
import { Matrix3, Matrix4 } from "./matrix.js";
const INSIDE_CIRCUMCIRCLE_EPSILON = 1e-2;
const COINCIDENT_POINTS_DISTANCE_EPSILON = 1e-1;
const POINT_ON_SEGMENT_DISTANCE_EPSILON = 1e-4;
const POINT_ON_SEGMENT_PARAMETRIC_EPSILON = 1e-5;
/**
 * Delaunay Triangulation.
 * Implements Lawson algorithm:
 * http://www.henrikzimmer.com/VoronoiDelaunay.pdf
 *
 * Unlike the Watson algorithm the Lawson algorithm is not based finding circumcircles and deleting
 * triangles to obtain an insertion polygon. Lawson's incremental insertion algorithm utilizes edge
 * flippings to achieve the same result and thus avoids a possibly faulty, degenerate mesh which can
 * occur using Watsons method.
 * In the same way as before, if we are not given a start triangulation we use a super triangle
 * enclosing all vertices in V . In every insertion step a vertex p belonging to V is inserted.
 * A simple retriangulation is made where the edges are inserted between p and the corner vertices of
 * the triangle containing p (fig.11). For all new triangles formed the circumcircles are checked, if they contain
 * any neighbouring vertex the edge between them is flipped. This process is executed recursively
 * until there are no more faulty triangles and no more flips are required (fig.12). The algorithm then
 * moves on, inserting another vertex from V until they have all been triangulated into a mesh, then,
 * like before the super triangle and its edge are removed.
 *
 * @param removeSurroundingTriangle If false, the super triangle is kept, and its 3 vertices are the
 * last ones on the result, so that the first N match the input.
 * @returns the triangulation with its adjacency information, or null if it failed
 */
export function delaunay2DTriangulate(vertices, removeSurroundingTriangle) {
    if (vertices.length < 3)
        return null;
    const adjacency = new Adjacency();
    createSuperTriangle(vertices, adjacency);
    if (!insertPoints(vertices, adjacency))
        return null;
    if (removeSurroundingTriangle) {
        removeSuperTriangle(adjacency);
    }
    else {
        // move the 3 vertices from the supertriangle right to the end of
        // the array instead of the beginning, so that the N first vertices
        // match with the point insertion order
        const count = adjacency.vertices.length;
        for (const e of adjacency.edges) {
            for (let i = 0; i < 2; i++) {
                e.vertices[i] -= 3;
                if (e.vertices[i] < 0)
                    e.vertices[i] += count;
            }
        }
        for (const t of adjacency.triangles) {
            for (let i = 0; i < 3; i++) {
                t.vertices[i] -= 3;
                if (t.vertices[i] < 0)
                    t.vertices[i] += count;
            }
        }
        adjacency.vertices.push(...adjacency.vertices.splice(0, 3));
    }
    return adjacency;
}
function createSuperTriangle(vertices, adjacency) {
    // Calculate super triangle
    const bounds = new Bounds2D();
    for (const v of vertices)
        bounds.addPoint(v);
    const { center, radius } = bounds.boundingCircumference();
    const DEG2RAD = Math.PI / 180.0;
    for (const angle of [0.0, 120.0, 240.0]) {
        adjacency.vertices.push(new Vertex(center.x + 2.0 * radius * Math.cos(angle * DEG2RAD), center.y + 2.0 * radius * Math.sin(angle * DEG2RAD)));
    }
    adjacency.createTriangle(0, 1, 2);
}
function removeSuperTriangle(adjacency) {
    // remove triangles containing vertices from the supertriangle
    for (let i = 0; i < adjacency.triangles.length; i++) {
        const triangle = adjacency.triangles[i];
        if (!triangle.valid)
            continue;
        if (triangle.contains(0) || triangle.contains(1) || triangle.contains(2)) {
            adjacency.removeTriangle(i);
        }
    }
    // compact the triangle list, and remap the edges pointing to the triangles that moved
    const remapping = [];
    const remaining = [];
    adjacency.triangles.forEach((t, i) => {
        if (!t.valid)
            return;
        remapping[i] = remaining.length;
        remaining.push(t);
    });
    adjacency.triangles = remaining;
    // remove first 3 vertices (belonging to the supertriangle)
    for (const t of remaining) {
        for (let i = 0; i < 3; i++)
            t.vertices[i] -= 3;
    }
    for (const e of adjacency.edges) {
        for (let i = 0; i < 2; i++) {
            e.vertices[i] -= 3;
            if (e.triangles[i] >= 0)
                e.triangles[i] = remapping[e.triangles[i]];
        }
    }
    adjacency.vertices.splice(0, 3);
}
function insertPoints(vertices, adjacency) {
    // Insert points
    const toCheck = []; // a stack without duplicates
    const addToCheck = (t) => {
        if (!toCheck.includes(t))
            toCheck.push(t);
    };
    for (const Vi of vertices) {
        // Insert Vi
        // if the point has already been inserted, skip it
        if (adjacency.vertices.some((v) => Vertex.distance(Vi, v) <= COINCIDENT_POINTS_DISTANCE_EPSILON))
            continue;
        const tri = adjacency.pointInTriangle(Vi);
        if (tri < 0) {
            console.assert(false);
            return false;
        }
        // check whether the point lies exactly on one edge of the triangle
        const edgeIdx = adjacency.pointInTriangleEdge(Vi, tri);
        if (edgeIdx >= 0) {
            // split the edge by Vi
            adjacency.splitEdge(edgeIdx, Vi).forEach(addToCheck);
        }
        else {
            // split the triangle in 3
            adjacency.splitTriangle(tri, Vi).forEach(addToCheck);
        }
        while (toCheck.length > 0) {
            const t = toCheck.pop();
            const triangle = adjacency.triangles[t];
            // check Delaunay condition
            for (let e = 0; e < 3; e++) {
                if (!triangle.valid)
                    break; // flipped already
                const adjacentIdx = adjacency.adjacentTriangle(t, e);
                if (adjacentIdx < 0)
                    continue;
                const globalEdgeIndex = Math.abs(triangle.edges[e]) - 1;
                const adjacent = adjacency.triangles[adjacentIdx];
                if (!adjacent.valid)
                    continue;
                const edgeFromAdjacent = adjacent.localEdgeIndex(globalEdgeIndex);
                console.assert(edgeFromAdjacent >= 0);
                const v = adjacency.vertexOutOfTriEdge(adjacentIdx, edgeFromAdjacent);
                console.assert(!triangle.contains(v));
                if (triangle.insideCircumcircle(adjacency.vertices[v], adjacency.vertices) > INSIDE_CIRCUMCIRCLE_EPSILON) {
                    adjacency.flipTriangles(t, adjacentIdx)?.forEach(addToCheck);
                }
            }
        }
    }
    return true;
}
class Bounds2D {
    min = new Vertex(Infinity, Infinity);
    max = new Vertex(-Infinity, -Infinity);
    addPoint(p) {
        this.min.x = Math.min(this.min.x, p.x);
        this.max.x = Math.max(this.max.x, p.x);
        this.min.y = Math.min(this.min.y, p.y);
        this.max.y = Math.max(this.max.y, p.y);
    }
    boundingCircumference() {
        const center = Vertex.mul(Vertex.add(this.max, this.min), 0.5);
        return { center, radius: Vertex.distance(center, this.min) };
    }
}
// Geometric predicates used in the Delaunay Triangulation
function orient(a, b, c) {
    const m = new Matrix3(a.x, a.y, 1, b.x, b.y, 1, c.x, c.y, 1);
    return m.determinant();
}
/** returns > 0 if p is inside the circle described by A,B,C < 0 outside, = 0 on the circle */
function inCircle(a, b, c, p) {
    const m = new Matrix4(a.x, a.y, a.x * a.x + a.y * a.y, 1, b.x, b.y, b.x * b.x + b.y * b.y, 1, c.x, c.y, c.x * c.x + c.y * c.y, 1, p.x, p.y, p.x * p.x + p.y * p.y, 1);
    const det = m.determinant();
    return orient(a, b, c) > 0.0 ? det : -det;
}
export class Edge {
    vertices;
    triangles = [-1, -1];
    constructor(v1, v2) {
        this.vertices = [v1, v2];
    }
    links(v1, v2) {
        console.assert(v1 !== v2);
        return (this.vertices[0] === v1 && this.vertices[1] === v2) || (this.vertices[0] === v2 && this.vertices[1] === v1);
    }
}
export class Triangle {
    vertices;
    edges = [0, 0, 0]; // signed, 1-based
    valid = false;
    constructor(a, b, c) {
        this.vertices = [a, b, c];
    }
    contains(v) {
        return this.vertices[0] === v || this.vertices[1] === v || this.vertices[2] === v;
    }
    localEdgeIndex(globalEdgeIndex) {
        return this.edges.findIndex((e) => Math.abs(e) - 1 === globalEdgeIndex);
    }
    insideCircumcircle(p, verts) {
        const [A, B, C] = this.vertices;
        return inCircle(verts[A], verts[B], verts[C], p);
    }
    circumCircle(verts) {
        // Calculate the circle that passes through 3 coplanar points
        // http://mathworld.wolfram.com/Circle.html
        const p0 = verts[this.vertices[0]];
        const p1 = verts[this.vertices[1]];
        const p2 = verts[this.vertices[2]];
        const a = new Matrix3(p0.x, p0.y, 1, p1.x, p1.y, 1, p2.x, p2.y, 1).determinant();
        if (Math.abs(a) < 1e-5) {
            return { center: new Vertex(0, 0), radius: 0 };
        }
        const d = -new Matrix3(p0.x * p0.x + p0.y * p0.y, p0.y, 1, p1.x * p1.x + p1.y * p1.y, p1.y, 1, p2.x * p2.x + p2.y * p2.y, p2.y, 1).determinant();
        const e = new Matrix3(p0.x * p0.x + p0.y * p0.y, p0.x, 1, p1.x * p1.x + p1.y * p1.y, p1.x, 1, p2.x * p2.x + p2.y * p2.y, p2.x, 1).determinant();
        const f = -new Matrix3(p0.x * p0.x + p0.y * p0.y, p0.x, p0.y, p1.x * p1.x + p1.y * p1.y, p1.x, p1.y, p2.x * p2.x + p2.y * p2.y, p2.x, p2.y).determinant();
        return {
            center: new Vertex(-d / (2 * a), -e / (2 * a)),
            radius: Math.sqrt((d * d + e * e) / (4 * a * a) - f / a),
        };
    }
}
export class Adjacency {
    edges = [];
    triangles = [];
    vertices = [];
    /** Used by the tests, it is too slow to run on every operation */
    checkConsistency() {
        for (let t = 0; t < this.triangles.length; t++) {
            const triangle = this.triangles[t];
            if (!triangle.valid)
                continue;
            for (const edgeIndex of triangle.edges) {
                const edge = this.edges[Math.abs(edgeIndex) - 1];
                if (edge.triangles[edgeIndex < 0 ? 1 : 0] !== t)
                    return false;
            }
        }
        for (const edge of this.edges) {
            for (const t of edge.triangles) {
                if (t >= 0 && !this.triangles[t].valid)
                    return false;
            }
        }
        return true;
    }
    createTriangle(a, b, c) {
        console.assert(a !== b && a !== c && b !== c);
        const triangleIndex = this.triangles.length;
        const triangle = new Triangle(a, b, c);
        this.triangles.push(triangle);
        for (let i = 0; i < 3; i++) {
            let e = this.findEdge(triangle.vertices[i], triangle.vertices[(i + 1) % 3]);
            if (e >= 0) {
                const edge = this.edges[e];
                const edgeTriIdx = edge.vertices[0] === triangle.vertices[i] ? 0 : 1;
                console.assert(edge.triangles[edgeTriIdx] < 0);
                edge.triangles[edgeTriIdx] = triangleIndex;
                triangle.edges[i] = edgeTriIdx === 0 ? e + 1 : -(e + 1);
            }
            else {
                e = this.createEdge(triangle.vertices[i], triangle.vertices[(i + 1) % 3]);
                this.edges[e].triangles[0] = triangleIndex;
                triangle.edges[i] = e + 1;
            }
        }
        triangle.valid = true;
        return triangleIndex;
    }
    removeTriangle(t) {
        const triangle = this.triangles[t];
        console.assert(triangle.valid);
        for (const edgeIndex of triangle.edges) {
            const edge = this.edges[Math.abs(edgeIndex) - 1];
            const side = edgeIndex < 0 ? 1 : 0;
            console.assert(edge.triangles[side] === t);
            edge.triangles[side] = -1;
        }
        triangle.valid = false;
    }
    /** returns the triangle index of the triangle containing p */
    pointInTriangle(p) {
        for (let i = 0; i < this.triangles.length; i++) {
            const t = this.triangles[i];
            if (!t.valid)
                continue;
            // use barycentric coordinates to determine whether the point is inside the triangle
            // http://steve.hollasch.net/cgindex/math/barycentric.html
            const v0 = this.vertices[t.vertices[0]];
            const v1 = this.vertices[t.vertices[1]];
            const v2 = this.vertices[t.vertices[2]];
            const b0 = (v1.x - v0.x) * (v2.y - v0.y) - (v2.x - v0.x) * (v1.y - v0.y);
            if (b0 !== 0) {
                const b1 = ((v1.x - p.x) * (v2.y - p.y) - (v2.x - p.x) * (v1.y - p.y)) / b0;
                const b2 = ((v2.x - p.x) * (v0.y - p.y) - (v0.x - p.x) * (v2.y - p.y)) / b0;
                const b3 = ((v0.x - p.x) * (v1.y - p.y) - (v1.x - p.x) * (v0.y - p.y)) / b0;
                if (b1 >= 0 && b2 >= 0 && b3 >= 0)
                    return i;
            }
        }
        return -1;
    }
    /** Returns the edge of triangle t that p lies on, or -1 if it isn't on any */
    pointInTriangleEdge(p, t) {
        const triangle = this.triangles[t];
        console.assert(triangle.valid);
        let closestEdge = -1;
        let closestDistance = Infinity;
        for (let i = 0; i < 3; i++) {
            const edgeIdx = Math.abs(triangle.edges[i]) - 1;
            const edge = this.edges[edgeIdx];
            const distance = pointOnSegment(this.vertices[edge.vertices[0]], this.vertices[edge.vertices[1]], p);
            if (distance < closestDistance) {
                closestDistance = distance;
                closestEdge = edgeIdx;
            }
        }
        return closestEdge;
    }
    vertexOutOfTriEdge(triIndex, edgeIndex) {
        const triangle = this.triangles[triIndex];
        console.assert(triangle.valid);
        console.assert(edgeIndex >= 0 && edgeIndex < 3);
        const edge = this.edges[Math.abs(triangle.edges[edgeIndex]) - 1];
        if (edge.links(triangle.vertices[0], triangle.vertices[1])) {
            return triangle.vertices[2];
        }
        else if (edge.links(triangle.vertices[0], triangle.vertices[2])) {
            return triangle.vertices[1];
        }
        else {
            console.assert(edge.links(triangle.vertices[1], triangle.vertices[2]));
            return triangle.vertices[0];
        }
    }
    isWorthFlipping(A, B, C, D) {
        /*
         *   A----B
         *   |   /|
         *   |  / |
         *   | /  |
         *   |/___|
         *   C    D
         */
        const closestAngleBefore = Math.min(this.closestAngleOnTri(A, B, C), this.closestAngleOnTri(B, D, C));
        const closestAngleAfter = Math.min(this.closestAngleOnTri(A, B, D), this.closestAngleOnTri(A, D, C));
        return closestAngleBefore < closestAngleAfter;
    }
    closestAngleOnTri(vA, vB, vC) {
        const v = [this.vertices[vA], this.vertices[vB], this.vertices[vC]];
        let closestAngle = Math.PI;
        for (let i = 0; i < 3; i++) {
            const nAB = Vertex.normalize(Vertex.sub(v[(i + 1) % 3], v[i]));
            const nAC = Vertex.normalize(Vertex.sub(v[(i + 2) % 3], v[i]));
            const dot = Vertex.dot(nAB, nAC);
            console.assert(dot >= -1.01 && dot <= 1.01);
            const angle = Math.acos(dot);
            if (angle < closestAngle)
                closestAngle = angle;
        }
        return closestAngle;
    }
    /** Returns the 2 new triangles, or null if the flip is not possible or not worth it */
    flipTriangles(tri1, tri2) {
        const triangle1 = this.triangles[tri1];
        console.assert(triangle1.valid);
        const triangle2 = this.triangles[tri2];
        console.assert(triangle2.valid);
        const commonEdgeIdx = this.commonEdge(triangle1, triangle2);
        console.assert(commonEdgeIdx >= 0);
        const commonEdge = this.edges[commonEdgeIdx];
        // Tri1 = A,B,C
        // Tri2 = B,D,C
        // commonEdge = B,C
        const A = this.vertexOutOfTriEdge(tri1, triangle1.localEdgeIndex(commonEdgeIdx));
        const D = this.vertexOutOfTriEdge(tri2, triangle2.localEdgeIndex(commonEdgeIdx));
        const B = commonEdge.triangles[0] === tri1 ? commonEdge.vertices[0] : commonEdge.vertices[1];
        const C = B === commonEdge.vertices[0] ? commonEdge.vertices[1] : commonEdge.vertices[0];
        console.assert(A !== B && A !== C && A !== D && B !== C && B !== D && C !== D);
        const vertices = this.vertices;
        if (!segmentIntersect(vertices[A], vertices[D], vertices[B], vertices[C])) {
            // can't flip
            return null;
        }
        if (!this.isWorthFlipping(A, B, C, D)) {
            // The resulting triangles would not improve the triangulation, don't bother
            return null;
        }
        this.removeTriangle(tri1);
        this.removeTriangle(tri2);
        return [this.createTriangle(A, B, D), this.createTriangle(A, D, C)];
    }
    /** Returns the 4 new triangles, or none if the edge is on the boundary */
    splitEdge(edgeIndex, p) {
        const edge = this.edges[edgeIndex];
        /*
                   B = edge.v[0]
                  /|\
                 / | \         T1 = A,B,C   T2 = D,C,B
                /  |  \
               /   |   \       T1' = A,B,P  T2' = D,C,P  T3' = A,P,C  T4' = B,D,P
              /    |    \
            A ---- P ---- D
              \    |    /
               \   |   /
                \  |  /
                 \ | /
                  \|/
                   C = edge.v[1]
        */
        const [triIdx1, triIdx2] = edge.triangles;
        if (triIdx1 < 0 || triIdx2 < 0)
            return [];
        const A = this.vertexOutOfTriEdge(triIdx1, this.triangles[triIdx1].localEdgeIndex(edgeIndex));
        const D = this.vertexOutOfTriEdge(triIdx2, this.triangles[triIdx2].localEdgeIndex(edgeIndex));
        const [B, C] = edge.vertices;
        this.removeTriangle(triIdx1);
        this.removeTriangle(triIdx2);
        console.assert(edge.triangles[0] < 0 && edge.triangles[1] < 0);
        this.vertices.push(p);
        const newVertex = this.vertices.length - 1;
        return [
            this.createTriangle(A, B, newVertex),
            this.createTriangle(D, C, newVertex),
            this.createTriangle(A, newVertex, C),
            this.createTriangle(B, D, newVertex),
        ];
    }
    /** Returns the 3 new triangles */
    splitTriangle(triIdx, p) {
        const newVertex = this.vertices.length;
        this.vertices.push(p);
        const [A, B, C] = this.triangles[triIdx].vertices;
        this.removeTriangle(triIdx);
        return [
            this.createTriangle(A, B, newVertex),
            this.createTriangle(B, C, newVertex),
            this.createTriangle(C, A, newVertex),
        ];
    }
    adjacentTriangle(triIndex, edgeIndex) {
        const triangle = this.triangles[triIndex];
        console.assert(triangle.valid);
        console.assert(edgeIndex >= 0 && edgeIndex < 3);
        const edge = this.edges[Math.abs(triangle.edges[edgeIndex]) - 1];
        if (triangle.edges[edgeIndex] < 0) {
            console.assert(edge.triangles[1] === triIndex);
            return edge.triangles[0];
        }
        else {
            console.assert(edge.triangles[0] === triIndex);
            return edge.triangles[1];
        }
    }
    findEdge(v1, v2) {
        console.assert(v1 !== v2);
        for (let i = 0; i < this.edges.length; i++) {
            const v = this.edges[i].vertices;
            if ((v[0] === v1 && v[1] === v2) || (v[0] === v2 && v[1] === v1))
                return i;
        }
        return -1;
    }
    createEdge(v1, v2) {
        this.edges.push(new Edge(v1, v2));
        return this.edges.length - 1;
    }
    commonEdge(tri1, tri2) {
        for (const e1 of tri1.edges) {
            for (const e2 of tri2.edges) {
                if (Math.abs(e1) === Math.abs(e2))
                    return Math.abs(e1) - 1;
            }
        }
        return -1;
    }
    toImage(img) {
        const g = img.getContext("2d");
        g.fillStyle = "white";
        g.fillRect(0, 0, img.width, img.height);
        g.strokeStyle = "black";
        for (const t of this.triangles) {
            if (!t.valid)
                continue;
            g.beginPath();
            for (const v of t.vertices)
                g.lineTo(this.vertices[v].x * img.width, this.vertices[v].y * img.height);
            g.closePath();
            g.stroke();
        }
        g.fillStyle = "red";
        for (const v of this.vertices) {
            g.beginPath();
            g.arc(v.x * img.width, v.y * img.height, 3, 0, 2 * Math.PI);
            g.fill();
        }
    }
}
/** Returns the distance from P to segment A-B if P lies within it, or Infinity if it doesn't */
function pointOnSegment(A, B, P) {
    const AB = Vertex.sub(B, A);
    const AP = Vertex.sub(P, A);
    const segmentLength = Vertex.distance(A, B);
    const tangentABdist = Vertex.dot(Vertex.normalize(AB), Vertex.normalize(AP)) * AP.length();
    const u = tangentABdist / segmentLength;
    if (u < POINT_ON_SEGMENT_PARAMETRIC_EPSILON || u > 1.0 - POINT_ON_SEGMENT_PARAMETRIC_EPSILON)
        return Infinity;
    const isect = Vertex.add(A, Vertex.mul(AB, u));
    const dist = Vertex.distance(P, isect);
    return dist > POINT_ON_SEGMENT_DISTANCE_EPSILON * segmentLength ? Infinity : dist;
}
