import assert from "node:assert/strict";
import { test } from "node:test";
import { delaunay2DTriangulate } from "../src/delaunay.ts";
import { Vertex } from "../src/geomUtils.ts";
import { Random } from "../src/random.ts";

test("Delaunay triangulation: consistent, complete, and with empty circumcircles", () => {
	const random = new Random(7);
	const points = Array.from({ length: 100 }, () => new Vertex(random.nextDouble() * 1000, random.nextDouble() * 1000));

	const complete = delaunay2DTriangulate(points, false)!;
	assert.ok(complete.checkConsistency());
	assert.deepEqual(complete.vertices.slice(0, 100), points);
	const triangles = complete.triangles.filter((t) => t.valid);
	assert.equal(triangles.length, 2 * 100 + 1); // Euler's formula, with 3 vertices on the boundary
	for (const t of triangles) {
		const { center, radius } = t.circumCircle(complete.vertices);
		for (const p of points) assert.ok(Vertex.distance(center, p) > radius * (1 - 1e-6));
	}

	const trimmed = delaunay2DTriangulate(points, true)!;
	assert.ok(trimmed.checkConsistency());
	assert.deepEqual(trimmed.vertices, points);
	assert.equal(trimmed.triangles.length, triangles.filter((t) => t.vertices.every((v) => v < 100)).length);
});
