/*
    ================================================================================
    Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
    This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
    ================================================================================
    Ported from source/Voronoi.cs, in commit 92bb4cd
*/
import { Vertex } from "./geomUtils.js";
export class VoronoiEdge {
    /*
     * delaunay:
     *
     *       A ------C
     *      / \ v1  /
     *     /   \   /
     *    / v0  \ /     v0,v1 circumcenters of ABD and ABC
     *   D------ B
     *
     * voronoi edge:
     *
     *    cellA  :
     *          v1......
     *         /
     *  ....v0/
     *       :  cellB
     *       :
     * v0 and v1 are circumcenters of adjacent delaunay triangles
     * cellA and cellB are vertices linked by the common edge of those
     * adjacent delaunay triangles
     */
    v;
    cell;
    constructor(v0, v1, cellA, cellB) {
        this.v = [v0, v1];
        this.cell = [cellA, cellB];
    }
}
/** Generate Voronoi Diagrams from the dual Delaunay Triangulation */
export class Voronoi {
    vertices = [];
    edges = [];
    static fromDelaunay(adjacency) {
        const v = new Voronoi();
        const triangleRemapping = [];
        for (let i = 0; i < adjacency.triangles.length; i++) {
            const t = adjacency.triangles[i];
            if (!t.valid) {
                triangleRemapping[i] = -1;
                continue;
            }
            triangleRemapping[i] = v.vertices.length;
            v.vertices.push(t.circumCircle(adjacency.vertices).center);
        }
        for (let i = 0; i < adjacency.triangles.length; i++) {
            const t = adjacency.triangles[i];
            if (!t.valid) {
                continue;
            }
            for (let e = 0; e < 3; e++) {
                const adjT = adjacency.adjacentTriangle(i, e);
                if (adjT < 0 || adjacency.triangles[adjT].valid === false)
                    continue;
                if (triangleRemapping[adjT] < 0)
                    continue; // already processed
                const voronoiV0 = triangleRemapping[i];
                const voronoiV1 = triangleRemapping[adjT];
                console.assert(voronoiV0 >= 0 && voronoiV1 >= 0);
                // the 2 vertices shared by the adjacent triangles will become
                // the voronoi cells divided by the edge we're creating
                const [cellA, cellB] = adjacency.edges[Math.abs(t.edges[e]) - 1].vertices;
                v.edges.push(new VoronoiEdge(voronoiV0, voronoiV1, cellA, cellB));
            }
            triangleRemapping[i] = -1;
        }
        return v;
    }
    toImage(img, adjacency) {
        const g = img.getContext("2d");
        g.fillStyle = "white";
        g.fillRect(0, 0, img.width, img.height);
        const line = (color, a, b) => {
            g.strokeStyle = color;
            g.beginPath();
            g.moveTo(a.x * img.width, a.y * img.height);
            g.lineTo(b.x * img.width, b.y * img.height);
            g.stroke();
        };
        for (const edge of this.edges) {
            const v0 = this.vertices[edge.v[0]];
            const v1 = this.vertices[edge.v[1]];
            line("blue", v0, v1);
            const centerV = new Vertex((v0.x + v1.x) * 0.5, (v0.y + v1.y) * 0.5);
            line("gray", centerV, adjacency.vertices[edge.cell[0]]);
            line("gray", centerV, adjacency.vertices[edge.cell[1]]);
        }
        g.fillStyle = "green";
        for (const v of this.vertices) {
            g.beginPath();
            g.arc(v.x * img.width, v.y * img.height, 3, 0, 2 * Math.PI);
            g.fill();
        }
    }
}
