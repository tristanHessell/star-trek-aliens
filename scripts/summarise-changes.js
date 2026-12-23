#!/usr/bin/env node
// Prints what changed between two versions of data/episodes.json:  node scripts/summarise-changes.js old.json new.json
const fs = require('node:fs');
const { summariseChanges } = require('./lib/summarise-changes');

const [previous, next] = process.argv.slice(2, 4).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')).episodes);
console.log(summariseChanges(previous, next));
