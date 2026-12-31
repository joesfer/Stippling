/*
	================================================================================
	Copyright (c) 2012, Jose Esteve. http://www.joesfer.com
	This software is released under the LGPL-3.0 license: http://www.opensource.org/licenses/lgpl-3.0.html
	================================================================================
	Ported from source/Matrix.cs, in commit 92bb4cd
*/

export class Matrix3 {
	m: number[][];

	constructor(
		m00: number, m01: number, m02: number,
		m10: number, m11: number, m12: number,
		m20: number, m21: number, m22: number,
	) {
		this.m = [
			[m00, m01, m02],
			[m10, m11, m12],
			[m20, m21, m22],
		];
	}

	determinant(): number {
		const m = this.m;
		const det2_12_01 = m[1][0] * m[2][1] - m[1][1] * m[2][0];
		const det2_12_02 = m[1][0] * m[2][2] - m[1][2] * m[2][0];
		const det2_12_12 = m[1][1] * m[2][2] - m[1][2] * m[2][1];

		return m[0][0] * det2_12_12 - m[0][1] * det2_12_02 + m[0][2] * det2_12_01;
	}
}

export class Matrix4 {
	m: number[][];

	constructor(
		m00: number, m01: number, m02: number, m03: number,
		m10: number, m11: number, m12: number, m13: number,
		m20: number, m21: number, m22: number, m23: number,
		m30: number, m31: number, m32: number, m33: number,
	) {
		this.m = [
			[m00, m01, m02, m03],
			[m10, m11, m12, m13],
			[m20, m21, m22, m23],
			[m30, m31, m32, m33],
		];
	}

	determinant(): number {
		const m = this.m;
		// 2x2 sub-determinants
		const det2_01_01 = m[0][0] * m[1][1] - m[0][1] * m[1][0];
		const det2_01_02 = m[0][0] * m[1][2] - m[0][2] * m[1][0];
		const det2_01_03 = m[0][0] * m[1][3] - m[0][3] * m[1][0];
		const det2_01_12 = m[0][1] * m[1][2] - m[0][2] * m[1][1];
		const det2_01_13 = m[0][1] * m[1][3] - m[0][3] * m[1][1];
		const det2_01_23 = m[0][2] * m[1][3] - m[0][3] * m[1][2];

		// 3x3 sub-determinants
		const det3_201_012 = m[2][0] * det2_01_12 - m[2][1] * det2_01_02 + m[2][2] * det2_01_01;
		const det3_201_013 = m[2][0] * det2_01_13 - m[2][1] * det2_01_03 + m[2][3] * det2_01_01;
		const det3_201_023 = m[2][0] * det2_01_23 - m[2][2] * det2_01_03 + m[2][3] * det2_01_02;
		const det3_201_123 = m[2][1] * det2_01_23 - m[2][2] * det2_01_13 + m[2][3] * det2_01_12;

		return -det3_201_123 * m[3][0] + det3_201_023 * m[3][1] - det3_201_013 * m[3][2] + det3_201_012 * m[3][3];
	}
}
