// Write a double-clickable companion to the normal Vite build.
import { readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { extname } from 'node:path'

process.chdir('dist')
const read = path => readFileSync(path, 'utf8')
const types = { '.mp3':'audio/mpeg', '.jpg':'image/jpeg', '.woff2':'font/woff2', '.ttf':'font/ttf', '.svg':'image/svg+xml' }
const uri = file => 'data:' + types[extname(file)] + ';base64,' + readFileSync(file).toString('base64')
const assets = {}
for (const folder of ['textures', 'textures/islands', 'audio']) {
  for (const file of readdirSync(folder)) {
    if (/\.(jpg|mp3)$/.test(file)) assets[folder + '/' + file] = uri(folder + '/' + file)
  }
}
copyFileSync('../node_modules/three/LICENSE', 'three-LICENSE.txt')
const credits = ['three-LICENSE.txt', 'fonts/racingsansone-OFL.txt', 'fonts/smiley-OFL.txt',
  'textures/sources.md', 'textures/islands/sources.md', 'audio/credits.md'].map(read).join('\n\n')
let html = read('index.html').replace(/<link rel="preload"[^>]+>/g, '')
html = html.replace(/<link rel="stylesheet"[^>]*href="\/([^"]+)"[^>]*>/, (_,file)=>{
  const css = read(file).replace(/url\(\/(fonts\/[^)]+)\)/g, (_,font) => 'url(' + uri(font) + ')')
  return '<style>' + css + '</style>'
})
html = html.replace(/<script type="module"[^>]*src="\/([^"]+)"[^>]*><\/script>/, (_,file)=>{
  const js = read(file).replace(/<\/script/gi, '<\\/script')
  return '<script type="module">\nglobalThis.sunrushAssets=' + JSON.stringify(assets) + ';\n' + js + '\n</script>'
})
for (const icon of ['sunrush.svg','title.svg']) html = html.replace('/'+icon, uri(icon))
html = html.replace('</body>', () => '<!--\n'+credits.replaceAll('-->', '-- >')+'\n-->\n</body>')
if (html.includes('src="/assets/') || !html.includes('globalThis.sunrushAssets=') || !html.includes('data:font/woff2')) {
  throw new Error('Check bundled asset paths before distributing the standalone version')
}
writeFileSync('Sunrush.html', html)
console.log('Portable game written to dist/Sunrush.html')
