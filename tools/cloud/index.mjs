// 클라우드 해석기 선택: CLOUD_PROVIDER=openai|claude (기본: claude)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const provider = process.env.CLOUD_PROVIDER || 'claude';
const mod = provider === 'openai' ? await import('./openai.mjs') : await import('./claude.mjs');
export const MODEL = mod.MODEL, PROVIDER = provider;
export const askCloud = provider === 'openai' ? mod.askOpenAI : mod.askClaude;
