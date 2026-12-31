import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { contentPlugin } from './tools/content/vite.ts';
import { headPlugin } from './tools/head.ts';
import { isPublic, pageFiles } from './tools/pages.ts';

export default defineConfig({
	plugins: [react(), headPlugin(), contentPlugin()],
	define: { __PUBLIC_BUILD__: JSON.stringify(isPublic(process.env)) },
	build: {
		rolldownOptions: {
			input: Object.fromEntries(
				pageFiles(process.env).map((p) => [p.replace(/\.html$/, ''), p]),
			),
		},
	},
});
