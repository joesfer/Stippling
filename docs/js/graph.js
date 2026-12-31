/*
    ================================================================================
    Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
    This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
    ================================================================================
    Ported from source/Graph.cs, in commit 92bb4cd
*/
import { Vertex, segmentIntersect } from "./geomUtils.js";
import { Neighbour } from "./tiles.js";
const INFINITY_COST = Number.MAX_VALUE / 2;
class GraphEdge {
    v;
    cost;
    constructor(v0, v1, cost) {
        this.v = [v0, v1];
        this.cost = cost;
    }
}
/**
 * The Graph class turns a Voronoi Diagram into a graph in order to extract
 * the minimum-cost seam path along the cell boundaries.
 */
export class Graph {
    vertices;
    candidates;
    edges = [];
    constructor(voronoi, adjacency, candidates) {
        this.vertices = voronoi.vertices;
        this.candidates = candidates;
        let maxCellDist = -Infinity;
        for (const edge of voronoi.edges) {
            const found = this.edges.some((e) => (e.v[0] === edge.v[0] && e.v[1] === edge.v[1]) ||
                (e.v[0] === edge.v[1] && e.v[1] === edge.v[0]));
            if (!found) {
                const cellDist = Vertex.distance(adjacency.vertices[edge.cell[0]], adjacency.vertices[edge.cell[1]]);
                maxCellDist = Math.max(maxCellDist, cellDist);
                this.edges.push(new GraphEdge(edge.v[0], edge.v[1], cellDist));
            }
        }
        for (const edge of this.edges) {
            edge.cost = Math.pow(1.0 - edge.cost / maxCellDist, 100.0); // the exponent value is suggested in the paper
        }
    }
    /**
     * The voronoi diagram has edges that go beyond the original image boundaries.
     * This method deals with those edges, trimming them so that our graph is bounded
     * (this ensures the shortest path never goes out of the image).
     * @returns the vertices at both ends of the clipped side
     */
    clip(neighbour) {
        const epsilon = 1e-3;
        let ends;
        let isOutside;
        switch (neighbour) {
            case Neighbour.SOUTH:
                ends = [new Vertex(0, 1), new Vertex(1, 1)];
                isOutside = (v) => v.y > 1.0 + epsilon;
                break;
            case Neighbour.NORTH:
                ends = [new Vertex(0, 0), new Vertex(1, 0)];
                isOutside = (v) => v.y < -epsilon;
                break;
            case Neighbour.EAST:
                ends = [new Vertex(1, 0), new Vertex(1, 1)];
                isOutside = (v) => v.x > 1.0 + epsilon;
                break;
            case Neighbour.WEST:
                ends = [new Vertex(0, 0), new Vertex(0, 1)];
                isOutside = (v) => v.x < -epsilon;
                break;
        }
        const v0 = this.addVertex(ends[0]);
        const v1 = this.addVertex(ends[1]);
        this.addEdge(v0, v1, 1000.0);
        // do not remove the vertices themselves to avoid having to reindex all other edges
        this.edges = this.edges.filter((e) => !isOutside(this.vertices[e.v[0]]) && !isOutside(this.vertices[e.v[1]]));
        return [v0, v1];
    }
    toImage(img) {
        const g = img.getContext("2d");
        g.fillStyle = "white";
        g.fillRect(0, 0, img.width, img.height);
        const distributionColor = ["steelblue", "darkorange"];
        for (const c of this.candidates) {
            g.fillStyle = distributionColor[c.sourceDist];
            g.beginPath();
            g.arc(c.sample.x * img.width, c.sample.y * img.height, 3, 0, 2 * Math.PI);
            g.fill();
        }
        g.lineWidth = 2;
        this.edges.forEach((e, i) => {
            const v0 = this.vertices[e.v[0]];
            const v1 = this.vertices[e.v[1]];
            // black edges are cheap to cut through, red ones are expensive. Blue and yellow are the tile boundary
            g.strokeStyle = e.cost <= 1.0 ? `rgb(${Math.trunc(e.cost * 255)}, 0, 0)` : i % 2 === 0 ? "blue" : "yellow";
            g.beginPath();
            g.moveTo(v0.x * img.width, v0.y * img.height);
            g.lineTo(v1.x * img.width, v1.y * img.height);
            g.stroke();
        });
        g.lineWidth = 1;
    }
    /**
     * Implement Dijkstra's algorithm to find the shortest path on a weighted graph
     * @returns the path from v1 back to v0, empty if there is none
     */
    shortestPath(v0, v1) {
        const count = this.vertices.length;
        const cost = new Array(count).fill(INFINITY_COST); // don't make it MAX_VALUE or we won't be able to add up anything more
        const previous = new Array(count).fill(-1);
        const visited = new Array(count).fill(false);
        const neighbors = Array.from({ length: count }, () => []);
        for (const edge of this.edges) {
            neighbors[edge.v[0]].push({ vertex: edge.v[1], cost: edge.cost });
            neighbors[edge.v[1]].push({ vertex: edge.v[0], cost: edge.cost });
        }
        let current = v0;
        cost[current] = 0;
        let unvisited = count;
        while (unvisited > 0) {
            for (const neighbor of neighbors[current]) {
                if (visited[neighbor.vertex])
                    continue; // for each unvisited neighbor
                const tentative = cost[current] + neighbor.cost; // tentative = cost reaching current + cost from current to neighbor
                if (tentative < cost[neighbor.vertex]) {
                    cost[neighbor.vertex] = tentative;
                    previous[neighbor.vertex] = current;
                }
            }
            visited[current] = true;
            unvisited--;
            if (current === v1)
                break;
            let minCost = Number.MAX_VALUE;
            let next = current;
            for (let i = 0; i < count; i++) {
                if (visited[i])
                    continue;
                if (cost[i] < minCost) {
                    minCost = cost[i];
                    next = i;
                }
            }
            current = next;
        }
        if (current !== v1)
            return [];
        const path = [];
        while (current !== v0) {
            path.push(current);
            current = previous[current];
            if (current < 0)
                return []; // v1 is not connected to v0
        }
        path.push(v0);
        return path;
    }
    /**
     * Turn a list of vertex indices into a list of vertices, closing the path
     * by repeating the first item at the end of the list.
     */
    generateShape(path) {
        if (path.length === 0)
            return [];
        // generate a vertex list linking v0, v1, v2 ... vn, v0 in a closed shape
        const shape = path.map((i) => this.vertices[i]);
        shape.push(this.vertices[path[0]]);
        return shape;
    }
    addVertex(v) {
        const tolerance = 1e-3;
        const existing = this.vertices.findIndex((o) => Math.abs(o.x - v.x) <= tolerance && Math.abs(o.y - v.y) <= tolerance);
        if (existing >= 0)
            return existing;
        this.vertices.push(v);
        return this.vertices.length - 1;
    }
    addEdge(v0, v1, cost) {
        // split all edges crossing our clipping edge
        const vertices = this.vertices;
        const candidates = [new GraphEdge(v0, v1, cost)];
        while (candidates.length > 0) {
            const cEdge = candidates.pop();
            const [c0, c1] = cEdge.v;
            if (Vertex.distance(vertices[c0], vertices[c1]) <= 1e-3)
                continue;
            let isect = false;
            for (let i = 0; i < this.edges.length; i++) {
                const e = this.edges[i];
                const [e0, e1] = e.v;
                if (e0 === c0 || e0 === c1 || e1 === c0 || e1 === c1)
                    continue;
                const p = segmentIntersect(vertices[e0], vertices[e1], vertices[c0], vertices[c1]);
                if (p === null)
                    continue;
                vertices.push(p);
                const isectIdx = vertices.length - 1;
                this.edges.splice(i, 1);
                this.edges.push(new GraphEdge(e0, isectIdx, e.cost));
                this.edges.push(new GraphEdge(isectIdx, e1, e.cost));
                candidates.push(new GraphEdge(c0, isectIdx, cost));
                candidates.push(new GraphEdge(isectIdx, c1, cost));
                isect = true;
                break;
            }
            if (!isect)
                this.edges.push(cEdge);
        }
    }
}
