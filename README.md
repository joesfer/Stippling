# Stippling

Turns images into dots with blue noise: evenly spread, without visible patterns, and denser where the image is darker. It runs in the browser: **[live demo](https://joesfer.github.io/Stippling/)**.

There are two methods:

- **Incremental** (Adaptive Incremental Stippling) grows outwards from a starting dot, spacing each new one according to how dark the image is around it.
- **Wang tiles** covers the image with precomputed tiles of dots, and subdivides them where it needs more. It is faster. The page can also generate new tile sets, and show each step.

## Running it

The page in `docs/` is plain HTML and JavaScript modules, with no dependencies. The compiled JavaScript is committed, so it works without building anything:

```sh
npm start        # serves docs/ on http://localhost:8000 (any web server will do)
```

GitHub Pages publishes `docs/` from the `master` branch. To change the code, edit `src/`, then build and commit both. You need Node 22.18 or later. TypeScript is the only build tool.

```sh
npm install
npm test         # checks the results against the recorded ones in test/fixtures/
npm run build    # compiles src/ into docs/js/
```

## Where things are

| File in `src/` | |
|---|---|
| `ais.ts` | Adaptive Incremental Stippling |
| `stipple.ts` | Stippling with recursive Wang tiles |
| `tiles.ts` | Generating Wang tiles |
| `tileSetFile.ts` | Loading and saving tile sets, as XML or compact JSON |
| `poisson.ts` | Poisson disk distributions, by toroidal dart throwing |
| `delaunay.ts`, `voronoi.ts` | Delaunay triangulation, and the Voronoi diagram made from it |
| `graph.ts` | Lowest cost seam between two tiles, along the Voronoi edges |
| `geomUtils.ts`, `matrix.ts` | Geometry and determinants |
| `random.ts`, `bitmap.ts` | Random numbers with a seed, and pixel access |
| `app.ts`, `worker.ts`, `messages.ts` | User interface, background thread, and the messages between them |

The page scales down pictures larger than 1024 pixels when it opens them.

## Known issues

- The incremental method stops in areas of pure white. If its random starting point is in one, the result has a single dot.

## Embedding the page

These URL parameters choose what the page opens with:

- `?method=incremental` or `?method=wang`
- `?tone=70`, from 1 to 100
- `?tab=tiles`, to start on the tile generation tab

"Save result" and "Save XML" download files, which a sandboxed iframe blocks unless its `sandbox` attribute includes `allow-downloads`:

```html
<iframe src="https://joesfer.github.io/Stippling/?method=incremental" width="100%" height="700"
	sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"></iframe>
```

## License

[LGPL-3.0](LICENSE.txt). Copyright (c) 2012, Jose Esteve.

The example picture, `docs/portrait.jpg`, is cropped and adjusted from a [self-portrait](https://www.nga.gov/artworks/157137-self-portrait) by Louis-Léopold Boilly (1832), from the National Gallery of Art, Washington. It is in the public domain (CC0).
