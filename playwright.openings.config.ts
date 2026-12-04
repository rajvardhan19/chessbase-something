import {existsSync} from 'node:fs';
if(existsSync('.env'))process.loadEnvFile('.env');
import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'tests/e2e',testMatch:'openings.spec.ts',workers:1,use:{baseURL:'http://127.0.0.1:3107',channel:process.env.E2E_BROWSER_CHANNEL||undefined,trace:'retain-on-failure'},webServer:{command:'node node_modules/next/dist/bin/next start apps/web --hostname 127.0.0.1 --port 3107',url:'http://127.0.0.1:3107',reuseExistingServer:false,env:{OPENING_GRAPH_BACKEND:process.env.OPENING_E2E_BACKEND||'catalog',NEXT_TELEMETRY_DISABLED:'1'}}});
