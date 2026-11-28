import { defineConfig } from 'vite';

export default defineConfig({
  // Cargo пишет в src-tauri/target во время `tauri dev`: следить за этим не нужно, а на Windows ещё и падает
  server: { watch: { ignored: ['**/src-tauri/**'] } },
});
