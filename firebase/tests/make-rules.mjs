// Wraps the fm_ block in a whole rules file for the emulator (the live file is shared by many apps).
import { readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('.', import.meta.url);
const block = readFileSync(new URL('../fm.rules', dir), 'utf8');
writeFileSync(new URL('.full.rules', dir), `rules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n${block}\n  }\n}\n`);
