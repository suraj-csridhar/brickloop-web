// render.mjs in.svg out.png width
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/home/user/tools/');
const { Resvg } = require('@resvg/resvg-js');
const [inp, outp, w] = process.argv.slice(2);
const r = new Resvg(fs.readFileSync(inp, 'utf8'), { fitTo: { mode: 'width', value: +w || 2600 }, resourcesDir: '/home/user/art', background: '#f7f4ee' });
fs.writeFileSync(outp, r.render().asPng());
console.log('wrote', outp);
