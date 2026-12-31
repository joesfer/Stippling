// Converts a tile set saved by the C# application into the compact file the web page loads:
//   git show 92bb4cd:bin/wangTileSet_1024spt_3cols.xml > tiles.xml
//   node scripts/convertTileSet.ts tiles.xml docs/wangTileSet_1024spt_3cols.json
import { readFileSync, writeFileSync } from "node:fs";
import { fromXml, toCompactJson } from "../src/tileSetFile.ts";

const [source, destination] = process.argv.slice(2);
writeFileSync(destination, toCompactJson(fromXml(readFileSync(source, "utf8"))));
