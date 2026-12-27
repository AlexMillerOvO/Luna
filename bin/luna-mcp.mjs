#!/usr/bin/env node
import { serve } from '../src/core/server.mjs';

try { await serve(process.argv.slice(2)); }
catch (e) { console.error(e.message); process.exitCode = 2; }
