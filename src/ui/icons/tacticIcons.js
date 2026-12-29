// Grille de 16 pixels, lumière en haut à gauche.
const glyphs = {
  barrel: ['...kkkkkkkk...', '..kghhhhhhdk..', '..kfbdbdbbdk..', '.kwwwwssssssk.', '.ksssssmmmmmk.', '.kfbbbdbbdbdk.', '.kfbbbdhbbbdk.', '.kfbbooyobddk.', '.kfbbdoybbbdk.', '.kfbdbdbbbddk.', '.kwwwwssssssk.', '.ksssssmmmmmk.', '..kfbdbdbbdk..', '...kkkkkkkk...'],
  crystal: ['......wk......','.....wcak.....','....kwcauk....','....kwcauk....','.k..kwcaub..k.', '.wckkwcaukcwk.', '.kwckwcuubcak.', '..kackuubcauk.', '..kucawbcaak..','...kacwuaub...', '....kuwcub....','..kbbuabbbbk..', '.kmmssmsmmmmk.', '.kkkkkkkkkkkk.'],
  pillar: ['..kkkkkkkkkk..','.kwwwwwwwwssk.', '.ksssssmmmmmk.', '..kmmssmmmmk..','...kwsksmmk...', '...kwsksmmk...', '...kwskkmmk...', '...kwsmskkk...', '...kwskkmmk...', '...kkkssmmk...', '...kwsssmmk...', '..kwwwwwwssk..', '.ksssssmmmmmk.', '.kkkkkkkkkkkk.'],
  arm: ['.....kk.kk....','..kkkwwkwwkk..','.kwwksmksskwk.', '.kssmsmmmsmsk.', '.kmsmmsmmsmmk.', '.kmmmmkkkkkk..', '..kmmkwwwssk..', '..kskssmmmk...', '...kmmmmmk....', '...khhhhhk....', '..kfffooook...', '..kwwssssmk...', '..kssmmmmmk...', '..kkkkkkkkk...'],
  leg: ['....kkkkkkk...','....kwwssmk...', '....kwssmmk...', '...kwhhhomk...', '....kwsmmk....', '....kwsmmk....', '....kwssmk....','....khhhhk....', '...kfhhhho....', '..kwwsssssk...', '.kwssmmmmmk...', 'kssmmmmmmdk...', 'kddddddkddk...', '.kkkkkk.kk....'],
  shell: ['......hh......', '....hhffhh....','..hhfwssffhh..','khfwwssmmmffhk','khfwssmmmmmfok','khfwssmmmmmfok','khfssmmmmmmfok','.khssmmmmmfo..', '.khssmmmmfok..','..khssmmmfo...', '...khssmfo....','....khhfo.....','.....kho......','......k.......'],
  execute: ['............ww','..........kwws','.........kwwsk','........kwwsk.', '...h...kwwsk..','...fh.kwwsk...', '....fhwwsk....','....khhsk.....','.....khhh.....','....kbkkfh....','...kbk...fh...','..kbk.....f...', '.khk..........','hf............'],
}
export const palette = { k:'#120f1c',g:'#ffa645',h:'#ffed94',d:'#55232a',f:'#f9a43c',b:'#a44a2b',o:'#e4612d',y:'#fff',w:'#fafbff',s:'#a4bad2',m:'#50617e',c:'#6dfffa',a:'#28badc',u:'#3461b5' }
export const art = Object.fromEntries(Object.entries(glyphs).map(([id, rows]) => {
  const paths = {}
  rows.forEach((row, y) => [...row].forEach((color, x) => {
    if (palette[color]) paths[color] = (paths[color] ?? '') + 'M' + (x + 1) + ' ' + (y + 1) + 'h1v1h-1z'
  }))
  return [id, paths]
}))
