'use strict';
// Pin the resources used by Fluid. Only publish the requested files and licences.
const {readFileSync, readdirSync} = require('node:fs');
const {join} = require('node:path');
const assets = {
  'lxgw-wenkai-screen-webfont':['lxgwwenkaiscreen.css','OFL.txt'],
  'bootstrap':['dist/css/bootstrap.min.css','dist/js/bootstrap.bundle.min.js'],
  'jquery':['dist/jquery.min.js'], 'tocbot':['dist/tocbot.min.js'],
  'hint.css':['hint.min.css'], 'clipboard':['dist/clipboard.min.js'],
  'github-markdown-css':['github-markdown.css'], 'anchor-js':['anchor.min.js'],
  'katex':['dist/katex.min.css']
};
hexo.extend.generator.register('reader_assets',function(){
  const routes=[];
  for (const [pkg, entries] of Object.entries(assets)){
    const root=join(hexo.base_dir,'node_modules',pkg);
    const files=entries.concat(readdirSync(root).filter(x=>/^licen[cs]e/i.test(x)));
    if(pkg.startsWith('lxgw')) files.push(...readdirSync(join(root,'files')).filter(x=>/^lxgwwenkaiscreen-subset-.*\.woff2$/.test(x)).map(x=>'files/'+x));
    if(pkg==='katex') files.push(...readdirSync(join(root,'dist/fonts')).map(x=>'dist/fonts/'+x));
    for(const file of files){
      const name=file.replace(/^dist\//,'').replace('github-markdown.css','github-markdown.min.css').replace('bootstrap.bundle.min.js','bootstrap.min.js');
      routes.push({path:'vendor/'+pkg+'/'+name,data:readFileSync(join(root,file))});
    }
  }
  return routes;
});
