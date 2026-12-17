// Dessins sur une grille de 48 pixels. Le sac et les personnages lisent les mêmes
// modèles. Les indices viennent des fiches, jamais du texte affiché.
const ink = 0x190f22, snow = 0xfff9df, gold = 0xffbf50, wood = 0x914531, bone = 0xf3d6a0
const paints = {
  iron: '848394 c3c1b6', rust: 'a15b37 e49b52', tin: '989496 c8c3ac', bronze: 'c17939 ffd665',
  steel: '8da4ca e3f5ff', blue: '477dd2 67eaff', ash: '51434f ff743b', leaf: '56893a adf269',
  pine: '326553 73e9a1', ice: '5dbada e0ffff', silk: 'aa5b97 ffc0f5', amber: 'ca7636 ffd574',
  night: '3d315a a189ff', purple: '683ba7 e091ff', moon: 'a39ecb fffbd2', veil: '78acc8 f5fedc',
  bone: 'b19475 fff1b6', blood: '922643 ff6271', sand: 'c09c75 fde4ac', dusk: '3a4163 818fb7',
  sun: 'dfa039 fff099', sea: '178799 7cfff1', rose: 'a33163 ffafd0', jade: '398657 9cfaa9',
  lava: '4d2947 ff6622', white: 'c8c3af fff9e0', duskGold: '484578 ffc447', poison: '545235 bcec52',
  ember: '802d31 ffaa33', smoke: '514557 d9bed8', ghost: '526280 89ffd0', royal: '78395a ffd55e',
}
const bossPaint = {
  boss_ash_colossus: 'ash', boss_bone_emperor: 'ghost', boss_obsidian_archon: 'lava',
  boss_mirror_eater: 'ice', boss_cerberus: 'ember', boss_crystal_sovereign: 'sea',
  boss_void_harbinger: 'purple', boss_colosseum_champion: 'royal', boss_shadow_monarch: 'night',
  boss_nether_warlord: 'blood', boss_onyx_herald: 'duskGold', boss_forge_titan: 'ash',
  boss_crypt_warden: 'ghost', boss_spider_matriarch: 'poison', boss_spider_queen: 'silk',
}
const schemes = {
  sword: 'iron rust bronze steel bronze blue steel ash lava blue veil lava veil sun blue',
  axe: 'iron rust rust bronze steel blue steel bone dusk lava lava smoke veil leaf moon',
  dagger: 'iron rust bone steel steel dusk steel purple bone leaf night smoke veil moon blood',
  bow: 'sand rust iron bronze blue bone steel amber pine sun ice ash veil moon duskGold',
  staff: 'iron leaf sand bronze amber smoke blue lava pine blue purple ice veil sun jade',
  sickle: 'iron rust sand steel leaf pine jade moon dusk leaf sun pine veil leaf amber',
  scepter: 'bone smoke sand steel amber bronze jade bone ghost purple night ghost veil jade duskGold',
  instrument: 'rust sand amber bronze bone rose steel amber leaf sea veil ice veil sun moon',
  mace: 'iron rust sand steel blue sun steel moon lava sun sea amber veil sun white',
  armor: 'rust sand iron smoke tin iron bronze blue amber purple smoke pine leaf dusk steel duskGold night lava blue ice purple veil ash ghost royal sun white moon blue jade royal lava ash blood night ghost lava',
  trinket: 'iron rust bone bronze sand amber bone steel bronze pine moon ash night amber ice steel bone lava smoke purple duskGold sea ice ember night sun veil leaf jade moon ghost ice ice silk ember duskGold lava lava',
}
const recipes = Object.fromEntries(Object.entries(schemes).map(([k, v]) => [k, v.split(' ')]))

export function mix(a, b, f) {
  let out = 0
  for (const shift of [0, 8, 16]) out |= Math.round(((a >> shift) & 255) * (1-f) + ((b >> shift) & 255) * f) << shift
  return out
}
export function paint(g) {
  const scheme = g.rarity === 'unique' ? 'lava' : bossPaint[g.bossId] ?? recipes[g.type][g.design]
  const [mid, gem] = paints[scheme].split(' ').map(hex => parseInt(hex, 16))
  const dark = mix(mid, ink, .6), light = mix(mid, snow, .48)
  const trim = ['legendary','mythic'].includes(g.rarity) ? gold : g.rarity === 'common' ? 0xb48164 : gem
  return { dark, mid, light, gem, trim }
}

// Couleurs entières sans anticrénelage. Les facettes regardent vers le haut à gauche.
function grid() {
  const pixels = new Uint32Array(48*48)
  const dot = (x,y,c) => {
    x = Math.round(x)
    y = Math.round(y)
    if (x >= 0 && x < 48 && y >= 0 && y < 48) pixels[y*48+x] = c
  }
  function box(x,y,w,h,c) {
    for(let i=0;i<w;i++) for(let j=0;j<h;j++) dot(x+i,y+j,c)
  }
  function line(x,y,u,v,c,n=1) {
    const k = Math.max(1,Math.ceil(Math.max(Math.abs(x-u),Math.abs(y-v))))
    for(let i=0;i<=k;i++) box(x+(u-x)*i/k-(n>>1),y+(v-y)*i/k-(n>>1),n,n,c)
  }
  function path(points,c,w=1) {
    for(let j=2;j<points.length;j+=2) line(points[j-2],points[j-1],points[j],points[j+1],c,w)
  }
  function disk(x,y,w,h,c) {
    for(let j=-h;j<=h;j++) {
      const dx=Math.round(w*Math.sqrt(1-j*j/(h*h)))
      box(x-dx,y+j,2*dx+1,1,c)
    }
  }
  function jewel(x,y,w,h,c) {
    for(let j=-h;j<=h;j++) {
      const dx=Math.round(w*(1-Math.abs(j)/(h+1)))
      line(x-dx,y+j,x+dx,y+j,mix(c,ink,.5))
      line(x-dx,y+j,x,y+j,c)
      if(j<0) line(x-dx,y+j,x+dx*.6,y+j,mix(c,snow,.52))
    }
    dot(x-1,y-1,snow)
  }
  function star(x,y,c) {
    line(x-2,y,x+2,y,c)
    line(x,y-3,x,y+3,c)
    box(x-1,y-1,2,2,snow)
  }
  function skull(x,y,c) {
    disk(x,y,6,5,0x806579)
    disk(x-1,y-1,5,4,bone)
    box(x-3,y+3,7,3,bone)
    for(const d of [-1,1]) {
      disk(x+3*d,y+1,2,2,ink)
      dot(x+3*d,y+1,c)
      line(x+d,y+4,x+d,y+5,ink)
    }
    dot(x,y+3,ink)
    line(x-3,y-3,x,y-4,snow)
  }
  return { pixels,dot,box,line,path,disk,jewel,star,skull }
}

const bladeWidths = {
  sword: [3,4,5,3,5,3,4,4,6,4,3,6,3,5,6,6,5,4,5],
  dagger: [3,4,4,3,2,3,3,2,5,4,4,3,2,4,3,5,4,4,4],
}
// L'arme verticale sert aussi de calque porté. Le centre de la poignée est connu.
export function weaponDrawing(g) {
  const a=grid()
  const { dot,box,disk,path,line,jewel,star,skull }=a
  const { dark,mid,light,trim,gem }=paint(g)
  const n=g.design, t=g.type
  const fine = n>=9
  const grip = { bow:24, staff:27, scepter:28, mace:33, instrument:20, sickle:33 }[t] ?? 36
  const shaft=(top,bottom,w,c) => {
    box(24-w,top,w*2+1,bottom-top+1,dark)
    box(24-w,top,w+1,bottom-top,c)
    line(24-w,top,24-w,bottom-1,mix(c,snow,.38))
    for (const y of [top+2,bottom-2]) box(23-w,y,w*2+3,2,trim)
    for(let y=grip-3;y<grip+4;y+=3) line(24-w,y+1,24+w,y,0x613442)
  }
  if (t==='sword'||t==='dagger') {
    const short=t==='dagger', w=bladeWidths[t][n]
    const start=short ? 9+n%3 : [2,3,8,2,3,1,2,3,1,2,2,1,1,1,4,2,2,1,2][n]
    const end=short?28:29
    shaft(end,41,2,wood)
    for(let y=start;y<=end;y++) {
      const p=(end-y)/(end-start)
      const curve=short ? [0,-2,6,1,0,3,-1,1,7,0,-3,3,0,5,0,9,-2,3,2][n] : 0
      const x=24+Math.round(curve*p*p + (n===11||n===1 ? Math.sin(p*7)*1.5 : 0))
      const half=Math.max(0,Math.round(w*Math.min(1,(1-p)*4.5)*(n===4&&!short?1.22-p*.36:1)))
      line(x-half,y,x+half,y,dark)
      if(half>0) line(x-half,y,x+half-1,y,mid)
      if(half>1) line(x-half,y,x-1,y,light)
      dot(x-half,y,(n<3&&y%5===1)?wood:snow)
      if((n===1||n===11||n===15||n===18)&&y<start+16) dot(x+Math.sin(y),y,n===1?ink:gem)
      if(n===6||n===14||n===8) dot(x,y,dark)
      if(n===2&&y%6===0) box(x+1,y,2,2,wood)
    }
    if(fine) for(let j=0;j<3;j++) path([23,15+j*4,25,14+j*4,24,16+j*4],gem)
    const span=short?7:10
    for(const d of [-1,1]) {
      const dy=[0,2,1,0,-2,-5,2,-3,1,-5,-6,3,-6,-2,-3,3,-4,-1,-5][n]
      const tip=end+dy*(n===1||short&&n===3?d:1)
      path([24,end,24+5*d,end+1,24+span*d,tip],dark,4)
      path([24,end-1,24+5*d,end,24+span*d,tip-1],trim,2)
      if(n>=10||n===5) line(24+5*d,end,24+(span-1)*d,tip-3,light,2)
      if(n===13||n===16) disk(24+5*d,end-2,2,2,trim)
    }
    if(n===14&&!short) jewel(24,end,6,5,gold)
    if(n===16&&!short) skull(24,28,gem)
    else jewel(24,end,n>5?3:2,n>5?3:2,gem)
    jewel(24,42,n===5?4:3,2,trim)
    if(n===14&&short) jewel(31,21,1,3,0xff4639)
  } else if(t==='axe'||t==='sickle') {
    shaft(t==='axe'?5:10,44,n===3?2:2,fine?mid:wood)
    if(t==='axe') {
      const twin=[6,9,10,16,18].includes(n)
      for (const d of twin?[-1,1]:[1]) {
        const span=[13,10,12,14,16,14,16,15,12,16,17,14,16,14,15,14,16,17,16][n]
        for(let j=1;j<=span;j++) {
          const bend=Math.round(6*(j/span)**2)
          const top=8-bend+(n===5?Math.floor(j/3):n===1?2:n===10?Math.floor(j/4):0)
          const end= n===4?15-Math.floor(j/2):16+bend+(n===7?4:n===11||n===17?j%3:0)
          const x=24+j*d
          line(x,top,x,end,dark)
          line(x,top,x,end-3,mid)
          line(x,top,x,top+2,light)
          if(j>span-4) line(x,top,x,end-1,gem)
          if(j===span) line(x,top,x,end-1,snow)
          if(n===2&&j%3===0) box(x,10+j%5,2,3,wood)
        }
        if(fine) path([24+6*d,9,24+9*d,12,24+6*d,16,24+5*d,12,24+8*d,11],gem)
      }
      if(!twin) {
        line(22,11,n===4?11:17,n===4?15:10,mid,5)
        line(22,9,16,8,trim,2)
      }
      if(n===1) {box(20,36,9,11,0);box(21,34,7,2,wood)}
      if(n===2) {path([28,12,34,14,31,16,36,19],ink,2);box(33,8,2,3,wood)}
      if(n===9) {for(const d of [-1,1]) jewel(24+d*7,12,2,3,0xff3f29)}
      if(n===10) {for(const d of [-1,1]) line(24+d*12,18,24+d*14,25,gem,3)}
      if(n===12||n===13)for(let j=0;j<4;j++) jewel(20+j%2*8,23+4*j,2,3,n===13?gold:light)
      if(n===15) { box(12,6,25,6,dark);box(11,5,27,3,light);box(15,13,16,5,mid) }
      if(n===8||n===14||n===17) {
        for(let j=0;j<5;j++) disk(17+j%2,13+j*2,1,1,light)
        jewel(17,25,3,4,n===14?gold:mid)
      }
      if(n===7||n===11) skull(24,12,gem)
      else jewel(24,12,4,4,gem)
    } else {
      const open=[1,4,3,0,5,6,1,-2,6,0,4,8,-2,2,6,8,0,5,6][n]
      if(n===16) disk(28,15,10,10,ink)
      for(let j=0;j<=32;j++) {
        const k=j/32, angle=-2+k*(4.4-open/10)
        const x=27+14*Math.cos(angle), y=17+13*Math.sin(angle)
        const w=Math.round((n===5||n===15?9:7)*(1-k)+1)
        line(x,y,x-w*Math.cos(angle),y-w*Math.sin(angle),mid,2)
        box(x,y,2,2,light)
        if(fine&&j%5===0) dot(x-3*Math.cos(angle),y-3*Math.sin(angle),gem)
        if(n===17&&j<15) line(x-3,y+5,x-3,y+10,light,2)
      }
      line(24,12,21,6,dark,5)
      jewel(24,12,4,4,gem)
      if([1,4,6,11,12,13,14].includes(n)) for(let j=0;j<4;j++) jewel(20+j%2*8,16+j*4,2,3,gem)
      if(n===8) disk(24,40,4,4,mid)
    }
  } else if(t==='bow') {
    for(const d of [-1,1]) {
      const curve=[7,10,6,9,10,8,13,9,11,12,10,14,10,13,11,14,12,10,12][n]
      const pt=(h,w)=>[21+w,24+h*d]
      const arc=[...pt(0,0),...pt(6,-2),...pt(12,-5),...pt(18,curve-4),...pt(21,curve)]
      path(arc,dark,5)
      path(arc,mid,3)
      path(arc.map((x,j)=>j%2?x:x-2),light)
      line(...pt(21,curve),...pt(0,curve+2),fine?gem:bone)
      if(n===6||n===16) path([...pt(4,-3),...pt(10,-10),...pt(14,-6)],trim,2)
      if(n===8||n===13||n===4) for(let j=0;j<3;j++) line(...pt(11-j,-5),...pt(15-j*3,-12),j%2?gem:light,2)
      if(n===15) for(let j=0;j<3;j++) line(...pt(6+j*3,-3),...pt(7,curve+1),gem)
      if(n===5||n===8) disk(...pt(12,-5),3,3,bone)
      jewel(...pt(18,curve-4),2,2,trim)
      if(fine) jewel(...pt(10,-4),3,4,gem)
    }
    box(19,20,5,9,wood)
    for(let i=0;i<3;i++) line(19,22+i*3,23,21+i*3,trim)
    line(7,24,39,24,fine?gem:bone)
    jewel(8,24,4,2,light)
    for(const d of [-1,1]) line(34,24,39,24+d*3,trim,2)
  } else if(t==='staff'||t==='scepter'||t==='mace') {
    const mace=t==='mace'
    shaft(14,44,mace?3:2,n<6?wood:mid)
    for(const d of [-1,1]) {
      if(n>=6) path([24,22,24+d*6,17,24+d*9,8],dark,3)
      if(n>=6) path([24,21,24+d*5,17,24+d*9,8],trim)
      if(n===9||n===12||n===18) for(let j=0;j<3;j++) line(22,20+j*4,25,18+j*4,gem)
      if(n>=12) line(24+d*5,17,24+d*12,13,light,2)
    }
    if(t==='staff') {
      if(n===1||n===4||n===8||n===14) for(let j=0;j<5;j++) {
        const d=j%2?1:-1
        line(24,22-j*2,24+d*(5+j),19-j*3,wood,2)
        jewel(24+d*(5+j),19-j*3,3,4,gem)
      }
      if(n===2||n===4||n===17) {
        line(19,11,12,13,trim,2)
        line(13,13,13,19,ink)
        disk(13,22,4,5,dark)
        jewel(13,22,3,4,gem)
        box(9,18,8,2,trim)
      }
      if(n===3||n===12||n===16) {disk(24,10,9,8,trim);disk(24,10,6,6,n===16?ink:0)}
      if([0,5,8,9,10,14,16].includes(n)) {
        const r=n===0?5:7
        disk(24,10,r,r,dark)
        disk(23,9,r-1,r-1,gem)
        disk(21,7,2,1,snow)
      } else if(n!==3) jewel(24,10,n===11?4:6,n===11?9:7,gem)
      if(n===10||n===13||n===15) for(const [x,y] of [[13,11],[32,5],[34,16]]) jewel(x,y,n===13?3:2,3,n===15?0xf9a8ff:trim)
      if(n===6||n===7) line(26,7,23,13,light,2)
    } else if(t==='scepter') {
      if(n===14||n===4||n===5){
        if(n===4){box(21,9,6,11,bone); jewel(24,6,2,4,0xff8421)}
        else {
          line(24,4,24,13,trim)
          disk(24,13,6,7,mid)
          box(16,16,17,3,trim)
          disk(24,20,2,2,gem)
        }
      } else if(n===8||n===16) {
        disk(24,10,7,7,mid)
        if(n===16){disk(24,10,4,4,ink); box(24,37,8,4,trim);box(24,32,6,2,trim)}
        else {box(17,9,15,8,mid);line(24,6,24,15,gem,2);line(20,9,28,9,gem,2)}
      } else if(n===10||n===17) {
        disk(24,10,9,8,gem)
        disk(24,10,8,7,ink)
        if(n===17) jewel(24,9,4,7,gem)
        line(13,15,35,6,gem)
        star(22,8,trim)
      } else {
        if([6,7,12,13,15,18].includes(n)) for(const d of [-1,1]) path([24+5*d,10,24+9*d,7,24+8*d,2],bone,3)
        skull(24,11,gem)
        if(n===1) {path([22,6,24,8,23,10,27,13],ink,2);box(17,7,4,4,0)}
        if(n===2) {box(20,13,2,2,wood);line(18,18,30,18,wood,3);box(20,7,3,2,wood)}
        if(n===0)for(const d of [-1,1])disk(24+d*2,43,2,2,bone)
        if(n===3){box(17,18,15,2,trim);jewel(24,22,3,3,trim)}
        if(n===6)jewel(24,7,3,3,gem)
        if(n===7||n===15) for(let j=0;j<5;j++) box(21,18+j*4,7,2,bone)
        if(n===13||n===15) for(let j=-1;j<=1;j++) jewel(24+j*4,5,2,3,trim)
        if(n===9||n===11) for(const d of [-1,1]) jewel(24+10*d,9,2,4,gem)
      }
    } else {
      if([7,9,13,16].includes(n)) {
        box(10,6,29,12,dark)
        box(11,6,27,9,mid)
        for(const x of [10,33]) {box(x,4,6,15,trim);box(x,5,2,11,light)}
        if(n===13) for(const d of [-1,1]) line(24+d*9,10,24+d*15,2,snow,3)
        if(n===16) box(6,5,36,3,light)
      } else if(n===17) {
        for(let j=0;j<4;j++) {box(15+j*5,6-j%2,4,11,mid);box(15+j*5,6-j%2,3,2,gem)}
        line(15,14,23,12,light,4)
      } else {
        const spiked=[1,5,8,10,14,18].includes(n)
        if(spiked) for(let j=0;j<8;j++){
          const r=j*Math.PI/4
          line(24,13,24+12*Math.cos(r),13+11*Math.sin(r),trim,3)
        }
        disk(24,13,9,9,dark); disk(23,12,8,8,mid)
        disk(20,9,3,2,light)
        if([3,4,6,15].includes(n)) for(let j=-1;j<=1;j++) jewel(24+j*6,12,3,10,trim)
        if(n===2) line(21,6,25,8,dark,2)
        if(n===15) {box(17,12,15,4,ink);box(23,10,2,9,light)}
        if(n===8) for(let j=0;j<5;j++) disk(22+j%2*4,23+j*2,2,1,trim)
      }
      if(fine||n===6) jewel(24,12,4,6,gem)
    }
    box(20,20,9,2,trim)
    if(n===12||n===18) jewel(24,40,4,3,gem)
  } else {
    // Instruments : la silhouette et la position des mains changent avec la caisse.
    if([1,2,4,11].includes(n)) {
      shaft(n===2?11:4,43,n===2?4:3,n===4?bone:mid)
      for(let j=0;j<6;j++) disk(24,15+4*j,1,1,ink)
      if(n===4) path([26,8,32,12,30,26],wood,2)
      if(n===11) jewel(24,6,4,4,gem)
    } else if([8,10,13,17].includes(n)) {
      path([12,40,12,10,19,6,30,12,39,8,29,40,12,40],dark,5)
      path([12,40,12,10,19,6,30,12,39,8,29,40,12,40],trim,3)
      for(let j=0;j<6;j++)line(15+j*4,10+j%2,15+j*3,38,light)
      for(let j=0;j<3;j++)jewel(11,13+j*10,3,n===8?4:2,gem)
      if(n===17) skull(29,12,gem)
    } else if(n===14||n===16) {
      disk(21,28,13,13,trim);disk(21,28,8,8,0)
      line(11,22,30,10,mid,5)
      for(let j=0;j<13;j++)line(24+j,21-j,26+j,21-j+Math.floor(j*.8),mid,3)
      line(29,6,40,20,trim,4)
      line(24,11,11,10,trim,3)
    } else {
      shaft(3,27,2,wood)
      for(const d of [-1,1])for(let j=0;j<3;j++)disk(24+4*d,5+j*3,2,1,trim)
      disk(24,32,11,12,dark)
      disk(24,31,10,11,mid)
      if(n===5||n===7) disk(24,25,8,8,mid)
      disk(24,31,6,6,trim)
      disk(24,31,4,4,ink)
      box(19,39,11,2,wood)
      for(const dx of [-2,0,2])line(24+dx,11,24+dx,39,light)
      if(n===15) {jewel(24,30,7,8,gem);line(20,31,26,25,snow,2)}
      if(n===7) {box(16,11,3,9,bone);jewel(17,8,1,3,gold)}
      if(fine||n===6)for(const d of [-1,1])jewel(24+8*d,32,2,3,gem)
    }
  }
  if(n>=9) {
    for(const d of [-1,1]) {
      const x=24+d*(13+n%4)
      const y=22+d*(n%7)
      if(n>=15) path([x-d*2,y+7,x,y+3,x-d,y-1,x+d*2,y-5],gem,2)
      else if(n>=12) star(x,y,trim)
      else path([x,y-2,x+d*2,y,x,y+2],gem)
    }
  }
  return { ...a, grip }
}

// Coupe et motif de chaque tenue, dans la même grille pour toutes les classes.
const cuts = [
  'patch','quilt','rings','robe','fur','plate',
  'quilt','plate','stud','robe','fur','rings',
  'bark','plate','rib','robe','hood','plate',
  'bastion','crystal','hood','robe','scale','bone',
  'silk','lion','robe','antler','shield','shroud',
  'laurel','obsidian','hound','horn','crown','wrap','hell',
]
export const cutFor = design => cuts[design]
export function armorDrawing(g) {
  const a=grid()
  const { dot,box,disk,path,line,jewel,skull }=a
  const { dark,mid,light,trim,gem }=paint(g)
  const n=g.design, cut=cuts[n]
  const robe=['robe','hood','silk','shroud','wrap','crown'].includes(cut)
  const fur=['fur','antler','hound'].includes(cut)
  const cloth=[0xc3443e,0xd1a369,0x345f89,0x298f68,0x7d4783,0xcd8733][n%6]
  const shoulder=robe?6:fur?9:[18,19,23,25,30,31,33,36].includes(n)?10:8
  const trimColor=n<6?wood:trim
  if(robe||fur||n>=24) {
    for(let y=10;y<=41;y++) {
      const w=10+Math.floor((y-10)/5)
      line(24-w,y,24+w,y,dark)
      for(let j=-1;j<2;j++)box(23+j*(w-4),y,3,1,mix(mid,dark,.3))
    }
  }
  for(const d of [-1,1]) {
    const x=24+d*11
    line(x,14,x+4*d,29,dark,8)
    line(x,14,x+4*d,27,mid,6)
    box(x+d*4-4,26,8,2,trimColor)
    box(x+d*4-3,29,6,3,dark)
    if([27,31,33,36].includes(n)) {
      path([x,14,x+7*d,9,x+6*d,3],trim,3)
      if(n===27)line(x+6*d,8,x+2*d,4,bone,2)
    }
    disk(x,15,shoulder,7,dark)
    disk(x-1,13,shoulder-1,5,mid)
    line(x-4,10,x+3,10,light,2)
    line(x-shoulder+2,17,x+shoulder-2,17,trimColor,2)
    if(fur||cut==='scale'||cut==='crystal'){
      for(let j=-2;j<=2;j++) jewel(x+j*3,14+j%2,2,5+(j%2),j%2?light:mid)
    }
    if(n===32) skull(x,14,gem)
    if(n===18||n===30)for(const k of [-4,0,4])disk(x+k,15,1,1,gold)
  }
  for(let y=11;y<=(robe?40:36);y++){
    const w=Math.min(14,8+Math.floor(Math.abs(28-y)/(robe&&y>28?2:4)))
    line(24-w,y,24+w,y,dark)
    line(25-w,y,23+w,y,mid)
    line(25-w,y,21,y,light)
    if(y>=30) {
      for(const d of [-1,1])box(23+d*(w-4),y,2,1,dark)
      if(y>=(robe?39:35))line(25-w,y,23+w,y,trimColor)
    }
  }
  if(robe||n===7||n===11||n===24||n===30) {
    const color=n===7?0x2d65b9:n===11?0x328c50:n===24||n===30?0x9e2857:dark
    for(let j=-4;j<=4;j++)line(24+j,12,24+j,41-Math.abs(j),color)
    for(const d of [-1,1])line(24+4*d,19,24+4*d,38,trimColor)
  }
  if(n===0||n===3||n===5){
    box(16,19,7,6,wood)
    for(let j=0;j<3;j++)line(16+j*3,18,17+j*3,20,bone)
    if(n===5)path([27,19,30,21,28,24],dark,2)
  }
  if(cut==='quilt'||cut==='stud'||cut==='rings'||cut==='scale') {
    for(let j=0;j<4;j++) for(let k=0;k<4;k++){
      const x=16+j*5+k%2,y=15+k*3
      if(cut==='quilt')path([x,y,x+2,y+2,x+4,y],dark)
      if(cut==='rings'||cut==='scale')path([x,y,x+1,y+2,x+3,y+1],light,2)
      if(n===2&&j===1&&k===2)disk(x,y,3,2,ink)
      if(n>=6)dot(x,y,n===6?ink:trim)
    }
  }
  for(const d of [-1,1]) {
    if(n===12||n===14||n===23||n===35) {
      for(let j=0;j<3;j++)path([24+9*d,16+j*4,24+3*d,19+j*4,24+d,18+j*4],n===23?bone:light,2)
    }
    if(n===31||n===36) path([24+7*d,11,24+5*d,17,24+7*d,22,24+d,27],gem,2)
    if(n===17||n===19||n===20||n===26)jewel(24+7*d,21,3,6,n===17?ink:gem)
    if(n===30)for(let j=0;j<3;j++)jewel(24+(5+j*3)*d,7-j,2,3,gold)
    if(n===15||n===35) {box(22+8*d,17,4,8,bone);jewel(24+8*d,15,1,3,gem)}
  }
  if([0,5,8,10,13,16,30].includes(n)) {
    line(16,13,32,28,wood,3)
    line(16,12,32,27,trimColor)
  }
  box(14,27,21,4,ink); box(14,27,21,2,wood)
  box(21,26,7,5,trimColor);box(23,27,3,3,dark)
  if(robe||n===28||n===29)for(let i=0;i<3;i++)jewel(24,33+i*3,1,1,gem)
  if([16,20,29,34].includes(n)){
    disk(24,11,10,9,mid)
    disk(24,12,7,6,ink)
    path([18,11,24,7,30,11],light,2)
    if(n===34) for(let j=-2;j<=2;j++) jewel(24+j*4,6,2,3,trim)
  }else{
    disk(24,10,8,5,dark);disk(24,9,6,4,ink)
    path([16,10,24,17,32,10],trimColor,2)
  }
  if(n===28)jewel(24,21,6,7,trim)
  if(n===25||n===32) skull(24,21,gold)
  else if(n>=6||n===4)jewel(24,18,n>=18?3:2,n>=18?4:2,n===7?gold:n<12?cloth:gem)
  if(fur) for(const d of [-1,1])line(24+9*d,9,24+4*d,16,light,3)
  return a
}

const jewelShapes = [
  'stone','ring','tooth','medal','idol','braid',
  'diamond','ring','signet','leaf','eye','ring',
  'ring','idol','prism','seal','teeth','brooch',
  'stone','void','orb','ring','eye','heart',
  'star','signet','drop','acorn','flask','star',
  'crown','heart','mirror','egg','dogs','horn','ring','star',
]
export const jewelFor = design => jewelShapes[design]
export function jewelDrawing(g) {
  const a=grid(), n=g.design, shape=jewelShapes[n]
  const { dot,box,disk,path,line,jewel,star,skull }=a
  const { dark,mid,light,trim,gem }=paint(g)
  if(['ring','signet','braid'].includes(shape)) {
    disk(24,26,17,16,dark)
    disk(24,24,17,15,mid)
    disk(23,23,15,14,light)
    disk(25,24,13,12,dark)
    disk(24,27,11,10,0)
    line(10,18,15,13,snow,2)
    if(n===5||n===21||n===36) for(let j=0;j<16;j++){
      const r=j*Math.PI/8
      disk(24+14*Math.cos(r),25+13*Math.sin(r),2,2,j%2?gem:mid)
    }
    if(n===1||n===7){ if(n===1) {box(8,21,3,6,0x5e9871);box(31,35,3,3,0x508769)} }
    else if(shape==='signet') {
      disk(24,13,10,9,dark); disk(24,12,9,8,mid)
      if(n===25) skull(24,12,gold)
      else {jewel(24,13,5,6,gem);line(20,12,28,12,snow)}
    }else if(n!==5) {jewel(24,13,9,9,trim);jewel(24,12,6,7,n===12?ink:gem)}
    return a
  }
  for (const d of [-1,1]) {
    const chain = n<6?wood:trim
    path([24+d*17,6,24+d*15,14,24+d*8,21,24,23],dark,3)
    for(let j=0;j<8;j++){
      const x=24+d*(17-Math.floor(j*j*.31)),y=6+Math.round(j*2.35)
      disk(x,y,1,2,j%2?chain:light)
    }
    if(n===3) line(24+d*10,6,24,21,0x834459,5)
    if(n===16)for(let j=0;j<3;j++)jewel(24+d*(7+j*4),25-j*4,2,6,bone)
  }
  disk(24,21,4,4,trim);disk(24,21,2,2,ink)
  const center=31
  if(shape==='tooth'||shape==='teeth'){
    for(let j=0;j<19;j++)line(18+j*.6,22+j,29,j+22,j<4?wood:bone)
    line(29,26,29,40,light,2)
  }else if(shape==='idol'||shape==='dogs'){
    if(n===34)for(const d of [-1,1]) skull(24+d*12,24,gem)
    box(16,24,17,15,dark);box(18,23,13,18,mid)
    for (const d of [-1,1]) {jewel(24+d*4,29,2,2,gem);line(24+d*6,27,24+d*3,24,light,2)}
    line(21,36,27,36,ink,2)
    if(n===34)skull(24,32,gem)
  }else if(shape==='heart'){
    for (const d of [-1,1])disk(24+d*5,28,6,6,mid)
    for(let j=0;j<11;j++)line(14+j,31+j,34-j,31+j,mid)
    path([16,26,19,24,23,27,27,24,31,26],light,2)
    jewel(24,31,4,6,gem)
  }else if(['diamond','stone','prism','mirror','drop','egg'].includes(shape)){
    if(shape==='egg'||shape==='drop')disk(24,32,9,10,light)
    jewel(24,31,shape==='prism'?6:9,11,mid)
    jewel(23,30,5,8,gem)
    if(n===0||n===32) path([22,22,26,28,22,31,26,39],ink,2)
    if(n===33)for(const d of [-1,1])for(let j=0;j<3;j++)path([24+4*d,30,24+12*d,24+4*j,24+14*d,30+4*j],ink,2)
    if(n===18)path([20,28,17,23,19,19,15,16],gem,3)
  }else if(shape==='star'||shape==='crown'){
    for(let k=0;k<8;k++){
      const r=k*Math.PI/4
      if(shape==='crown'&&Math.sin(r)>0)continue
      line(24,32,24+13*Math.cos(r),32+11*Math.sin(r),trim,k%2?3:5)
    }
    if(shape==='crown')box(13,34,23,5,bone)
    jewel(24,31,6,7,n===24?ink:gem)
  }else{
    disk(24,center,11,11,dark);disk(24,center-1,10,10,mid)
    disk(24,center,8,8,gem)
    if(shape==='eye'){disk(24,31,8,5,snow);disk(24,31,5,5,mid);disk(24,31,2,4,ink);dot(23,29,snow)}
    if(shape==='leaf'||shape==='acorn') {
      for(const d of [-1,1])jewel(24+d*7,25,4,5,0x63ac42)
      if(n===27)box(16,26,17,5,wood)
    }
    if(shape==='medal')jewel(24,31,4,6,mid)
    if(shape==='seal'){box(22,30,5,8,bone);jewel(24,27,2,3,gold)}
    if(shape==='brooch'||shape==='void'||shape==='orb')disk(24,31,7,7,ink)
    if(shape==='brooch')jewel(24,30,4,6,mid)
    if(shape==='orb')for(let d=-1;d<=1;d++)line(24+d*2,22,24+d*6,39,trim,2)
    if(shape==='void')star(30,26,snow)
    if(shape==='horn')path([18,27,20,34,25,36,30,28],dark,4)
    if(shape==='flask') {box(19,19,11,6,trim);skull(24,30,gem)}
  }
  return a
}

// Rotation et contour effectués sur la grille finale, pas de rééchantillonnage CSS.
export function gearPixels(g) {
  const shape = g.type==='armor'?armorDrawing(g):g.type==='trinket'?jewelDrawing(g):weaponDrawing(g)
  const { pixels,dot,star }=grid()
  const { gem }=paint(g)
  const angle=({sword:.76,dagger:.75,axe:.58,staff:.68,scepter:.46,bow:.48,sickle:.44,mace:.64,instrument:.51})[g.type] ?? 0
  const c=Math.cos(angle), s=Math.sin(angle)
  const zoom = angle ? 1.07 : 1
  for(let y=2;y<46;y++)for(let x=2;x<46;x++) {
    const u=Math.round(24+((x-24)*c+(y-24)*s)/zoom)
    const v=Math.round(24+((y-24)*c-(x-24)*s)/zoom)
    if(u>=0&&u<48&&v>=0&&v<48)dot(x,y,shape.pixels[v*48+u])
  }
  if(['legendary','mythic'].includes(g.rarity)) {
    star(8,10+g.design%5,gem)
    star(39,35-g.design%6,gem)
  }
  const rgba=new Uint8ClampedArray(48*48*4)
  for(let i=0;i<pixels.length;i++) {
    const edge=!pixels[i] && (pixels[i-1]||pixels[i+1]||pixels[i-48]||pixels[i+48])
    const color=pixels[i]|| (edge?ink:0)
    if(color)rgba.set([color>>16,(color>>8)&255,color&255,255],i*4)
  }
  return rgba
}
