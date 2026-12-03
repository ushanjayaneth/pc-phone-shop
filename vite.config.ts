import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  css:{postcss:{plugins:[{postcssPlugin:'workspace-font-scale',Declaration(declaration:{prop:string;value:string}){if(declaration.prop==='font-size'&&/^\d+(?:\.\d+)?px$/.test(declaration.value))declaration.value=`calc(${declaration.value} * var(--font-scale, 1))`;}}]}},
  plugins: [react(), VitePWA({
    registerType: 'prompt',
    injectRegister: false,
    includeAssets: ['icon.svg', 'icons/tech.svg', 'icons/app-icon-192.png', 'icons/app-icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'],
    manifest: {
      name: 'DEMO TECH - Phone, PC & communication POS', short_name: 'DEMO TECH',
      description: 'Device sales, serial tracking, warranties, repairs and communication services',
      theme_color: '#091423', background_color: '#091423', display: 'standalone',
      lang: 'en', id: '/', scope: '/', start_url: '/',
      icons: [
        {src:'/icons/app-icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
        {src:'/icons/app-icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
        {src:'/icons/maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'},
      ],
    },
    workbox: {
      clientsClaim: true,
      globPatterns:['**/*.{js,css,html,svg,jpg,png}'], globIgnores:['**/icons/app-icon-source.png'], maximumFileSizeToCacheInBytes: 4_000_000,
      navigateFallbackDenylist:[/^\/api\//], cleanupOutdatedCaches:true,
      runtimeCaching:[{
        // Offline startup can use system fonts until the optional webfonts load.
        urlPattern:({request,url})=>request.destination==='font'&&url.origin===self.location.origin,
        handler:'CacheFirst',
        options:{cacheName:'tech-pos-fonts-v1'},
      },{
        // Uploaded/private photos remain in the authorized workspace database.
        // External product links keep their first downloaded image for offline use.
        urlPattern:({request,url})=>request.destination==='image' && url.origin!==self.location.origin && !url.pathname.startsWith('/api/') &&
          (url.protocol==='https:' || (url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))),
        handler:'CacheFirst',
        options:{cacheName:'tech-pos-product-images-v1',cacheableResponse:{statuses:[0,200]}},
      }],
    },
  })],
  server: {host:'0.0.0.0',port:5177,proxy:{'/api':{target:'http://127.0.0.1:3001',changeOrigin:false}}},
  preview: {host:'127.0.0.1',port:4177,strictPort:true},
  build: {outDir:'dist',sourcemap:false,chunkSizeWarningLimit:800},
});
