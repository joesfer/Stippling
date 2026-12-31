// Converts a tile set saved by the C# application into the compact file the web page loads:
//   node scripts/convertTileSet.ts ../bin/wangTileSet_1024spt_3cols.xml ../docs/wangTileSet_1024spt_3cols.json
import { readFileSync, writeFileSync } from "node:fs";
import { fromXml, toCompactJson } from "../src/tileSetFile.ts";

const [source, destination] = process.argv.slice(2);
writeFileSync(destination, toCompactJson(fromXml(readFileSync(source, "utf8"))));
