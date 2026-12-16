import fs from 'node:fs/promises';
import path from 'node:path';

// Standalone static site, with no Electron or Capacitor bridge.
const root=process.cwd(),dest=path.join(root,'web-dist');
await fs.rm(dest,{recursive:true,force:true});
await fs.mkdir(dest,{recursive:true});
const files=[
  'index.html','web-field-guide.css','asset-loader.js','localization.js',
  'emerald-compat.js','gba-rom-import.js','classic-rom-import.js',
  'rom-compat-audit.js','github-rom-source.js','brisk-dex-data.json','brisk-dex-trainer-teams.json'
];
for(const name of files)await fs.copyFile(path.join(root,name),path.join(dest,name));
// The public web launcher accepts local ROMs only. Packaged app import
// options are independent; strip their GitHub form from the website.
const webIndex=path.join(dest,'index.html');
const sourceUi=/[ \t]*<!-- packaged-source-ui:start -->[\s\S]*?<!-- packaged-source-ui:end -->\r?\n/;
const html=await fs.readFile(webIndex,'utf8');
if(!sourceUi.test(html))throw new Error('Web source UI marker is missing.');
await fs.writeFile(webIndex,html.replace(sourceUi,'')
  .replace(/<link[^>]+(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>\r?\n/g,'')
  .replace('</head>','<link rel="stylesheet" href="web-field-guide.css">\n</head>')
  .replace('<body>','<body class="field-guide-web">')
  .replace('<h1 id="launch-title">Choose your Pokémon game</h1>',`<h1 id="launch-title">Adapt Dex</h1><svg class="field-cartridge" viewBox="0 0 96 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M15 8h55l13 11v35H15zM21 19h54v25H21zM27 30h18m-18 6h11m17-6h12m-12 6h9M20 58h57M11 13H6v38h5m77-38h4v38h-4"/><path d="M30 47v5m8-5v5m8-5v5m8-5v5m8-5v5" opacity=".6"/></svg>`)
  .replace('ADAPT DEX / GEN 1–3 ROM COMPATIBILITY','Field guide · Gen 1–3 · Local files')
  .replace('<h1>ADAPT DEX</h1>','<h1>Adapt Dex</h1>')
  .replace('Generation 1–3 ROM hack companion &middot; Adapt Dex','Generation 1–3 field guide')
  .replace('>⚙ Settings<','>Settings<')
  .replace('>Pok&eacute;mon &amp; Storage<','>Save &amp; Storage<')
  .replace('>Route Encounters<','>Routes<')
  .replace('>Trainer Teams<','>Trainers<')
  .replace('.gb / .gbc / .gba, or a GitHub index','.gb / .gbc / .gba')
  .replace('Choose a local Generation 1–3 ROM, or paste a supported public GitHub link.','Choose a local Generation 1–3 ROM.'));

const dirs=[
  'brisk-dex-icons','brisk-dex-asset-patches','brisk-dex-items',
  'brisk-dex-sprites','brisk-dex-cries','brisk-dex-trainers','brisk-dex-trainer-pics'
];
for(const name of dirs){
  try{await fs.cp(path.join(root,name),path.join(dest,name),{recursive:true});}
  catch(error){if(error.code!=='ENOENT')throw error;}
}
const icons=await fs.readdir(path.join(dest,'brisk-dex-icons'));
const manifest={icons:{},shinyIcons:{}};
for(const name of icons){
  const match=name.match(/^(\d+)(_shiny)?\.png$/i);
  if(match)(match[2]?manifest.shinyIcons:manifest.icons)[match[1]]='brisk-dex-icons/'+name;
}
await fs.writeFile(path.join(dest,'brisk-dex-icon-manifest.json'),JSON.stringify(manifest));
await fs.writeFile(path.join(dest,'.nojekyll'),'');
console.log('Adapt Dex web bundle built: '+Object.keys(manifest.icons).length+' icons and '+Object.keys(manifest.shinyIcons).length+' shiny icons.');
