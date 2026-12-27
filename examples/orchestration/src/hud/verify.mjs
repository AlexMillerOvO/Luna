import fs from 'node:fs';

const bus = '.luna/bus/player-state';
const rev = Math.max(...fs.readdirSync(bus).filter(x => /^\d+\.json$/.test(x)).map(x => parseInt(x, 10)));
const { data } = JSON.parse(fs.readFileSync(bus + '/' + rev + '.json', 'utf8'));
if (process.argv.includes('--resume')) data.state = 'playing';
console.log(JSON.stringify({ visible: data.state === 'paused' }));
