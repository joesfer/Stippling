# Reference output from the C# code

The files in `../fixtures` were recorded by running the C# sources in `source/`, so that the tests can tell whether the TypeScript port still does the same. They don't need to be regenerated unless a test is added.

`prepare.py` makes a copy of the C# sources with the changes needed for a repeatable comparison:

- The random number generators, seeded with the time, are replaced with a single one with a fixed seed.
- `float` becomes `double`, which is what JavaScript uses. Rounding decides where dots go in the incremental method, because each dot depends on the previous ones.
- `List.Sort()`, which leaves samples of equal ranking in an unspecified order, becomes a stable sort like JavaScript's.
- The disk buffer of the incremental method is filled by a plain loop, as GDI+ doesn't document which pixels an ellipse covers.

To record the files again, with [Mono](https://www.mono-project.com/):

```sh
python3 prepare.py
mcs -r:System.Drawing -r:System.Xml -out:reference.exe Harness.cs double/*.cs
mono reference.exe ais ../fixtures/madonna_200x150.ppm 600 ../fixtures/ais.pbm
mono reference.exe wang ../fixtures/madonna_200x150.ppm 11000 ../fixtures/wang.pbm ../../../bin/wangTileSet_1024spt_3cols.xml
mono reference.exe gen 2 32 ../fixtures/tiles_2cols_32spt.txt
```
