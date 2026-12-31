/*
    ================================================================================
    Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
    This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
    ================================================================================
    Ported from source/Matrix.cs, in commit 92bb4cd
*/
/** Determinant of the 3x3 matrix with rows a, b, c: their scalar triple product, a . (b x c) */
function tripleProduct(ax, ay, az, bx, by, bz, cx, cy, cz) {
    return ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
}
export class Matrix3 {
    rows;
    /** The elements, row by row */
    constructor(...rows) {
        this.rows = rows;
    }
    determinant() {
        return tripleProduct(...this.rows);
    }
}
export class Matrix4 {
    rows;
    /** The elements, row by row */
    constructor(...m) {
        const row = (i) => m.slice(i * 4, i * 4 + 4);
        this.rows = [row(0), row(1), row(2), row(3)];
    }
    /** Expand along the last column: each of its elements times the determinant of the other rows and columns */
    determinant() {
        const [a, b, c, d] = this.rows;
        const without = (p, q, r) => tripleProduct(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]);
        return d[3] * without(a, b, c) - c[3] * without(a, b, d) + b[3] * without(a, c, d) - a[3] * without(b, c, d);
    }
}
