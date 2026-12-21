// Dessins originaux des quatre compétences et du sort de terrain de chaque classe.
// Un pixel de dessin devient un carré de 2 × 2 dans le PNG. Les médaillons sont ceux du jeu.
import { Bitmap, layer } from './pixel.mjs'

const ink = '#140e21'
const size = 24
function paint(...layers) {
  const tile = new Bitmap(size)
  for (const draw of layers) tile.draw(layer(size, draw, { outline: ink }), 0, 0)
  return tile.scaled(2)
}

function polygon(s, color, ...xy) {
  s.poly(color, Array.from({ length: xy.length / 2 }, (_, i) => xy.slice(i * 2, i * 2 + 2)))
}
function star(s, x, y, color = 'spark', r = 2) {
  s.thin(color, x - r, y, x + r, y).thin(color, x, y - r, x, y + r)
  s.set(x, y, 'glint')
}
function cross(s, x, y, r = 4, color = 'glint') {
  s.rect(color, x - r, y - 1, r * 2 + 1, 3).rect(color, x - 1, y - r, 3, 2 * r + 1)
}
function drop(s, x, y, r, color) {
  s.disc(color, x, y, r)
  polygon(s, color, x - r, y, x, y - 2 * r, x + r, y)
  s.thin('glint', x - 1, y, x - 1, y - 1)
}
function heart(s, x, y, color) {
  s.disc(color, x - 3, y - 2, 3.5).disc(color, x + 3, y - 2, 3.5)
  polygon(s, color, x - 7, y - 2, x + 7, y - 2, x, y + 6)
  s.thin('spark', x - 4, y - 3, x - 3, y - 4)
}
function palm(s, color) {
  polygon(s, color, 2,15, 5,11, 12,13, 15,13, 20,10, 22,12, 16,18, 9,19, 6,21)
  s.line(color, 6,12, 13,14, 3).thin('#633746', 9,15, 14,15).thin('spark', 13,13, 10,13)
  s.line('gold', 3,14, 7,19, 3)
  s.set(5,16,'azure')
}
function wings(s, color) {
  for (const sign of [-1, 1]) {
    const x = n => 11.5 + n * sign
    for (let i = 2; i >= 0; i--) {
      const y = 3 + i * 4
      polygon(s, color, x(1),y+5, x(7),y+3, x(10-i),y, x(10-i),y+4, x(7-i),y+7, x(1),y+9)
      s.thin('spark', x(4), y+5, x(8-i), y+3)
    }
  }
}

export const mage = {
  mage_arc_burst: paint(s => {
    s.ring('violet', 12,12, 6,8).ring('azure', 12,12, 7,7.6)
    star(s, 4,8, 'azure')
    star(s, 19,16, 'azure')
  }, s => {
    polygon(s, 'blue', 13,2, 20,2, 13,10, 19,10, 5,23, 10,14, 4,14)
    polygon(s, 'glint', 14,3, 17,3, 11,11, 16,11, 8,19, 12,13, 7,13)
  }),
  mage_nova: paint(s => {
    s.ellipse('violet', 14,12, 7,10).ellipse('azure', 14,12, 6,9)
      .ellipse('purple', 14,12, 5,8).ellipse('shadow', 14,12, 4,7)
    s.thin('glint', 17,5, 19,8)
    star(s, 19,17)
  }, s => {
    s.rect('azure', 3,8, 8,2).rect('glint', 2,12, 11,2).rect('azure', 5,16, 5,2)
    s.disc('white', 12,7, 2.5)
    polygon(s, 'white', 11,10, 15,10, 17,16, 13,15, 12,19, 9,19)
  }),
  mage_flameburst: paint(s => {
    polygon(s, 'red', 4,17, 3,9, 7,12, 11,6, 10,1, 16,5, 17,11, 21,7, 20,17, 16,21, 8,21)
    polygon(s, 'fire', 6,17, 7,11, 9,13, 14,5, 15,14, 19,12, 17,18, 13,21, 9,21)
    polygon(s, 'spark', 9,18, 13,11, 16,18, 13,21, 10,20)
    s.thin('ember', 5,7, 6,5).thin('ruby', 18,5, 19,3)
  }),
  mage_entropy_mark: paint(s => {
    s.disc('purple', 11,12, 9).disc('mana', 11,11, 8).disc(null, 15,8, 8)
    s.thin('glint', 5,8, 7,6).thin('spark', 10,18, 14,18)
    star(s, 15,7,'spark',3)
    star(s, 20,11,'azure',1)
  }, s => {
    s.thin('glint', 11,12, 14,14).thin('glint', 14,14, 19,13)
    for (const x of [12,15,18]) s.thin('glint',x,14,x-1,16)
  }),
  'field/mage': paint(s => {
    s.ellipse('purple', 12,9, 9,3).ellipse(null, 12,8, 8,2)
    star(s, 5,5,'azure',1)
    star(s, 19,4,'azure',1)
  }, s => {
    polygon(s,'gold', 7,5, 12,2, 17,5, 17,10, 12,13, 7,10)
    polygon(s,'bronze', 12,7, 17,5, 17,10, 12,13)
    s.thin('spark', 7,5, 12,7).thin('spark',12,7,16,5).thin('ember',12,7,12,12)
  }, s => palm(s,'purple')),
}

export const druid = {
  druid_thorn: paint(s => {
    polygon(s, 'green', 3,20, 6,11, 4,6, 10,9, 14,4, 22,2, 19,9, 14,13, 17,18, 11,16)
    polygon(s, 'teal', 4,20, 9,14, 18,7, 13,13, 10,17)
    s.line('bone', 8,15, 19,4, 2).thin('glint',14,8,20,3)
    s.thin('lime',2,14,4,11).thin('lime',8,21,11,19)
  }),
  druid_regrowth: paint(s => {
    s.ellipse('wood', 11,19, 8,2).line('green',11,18,12,10,3)
    polygon(s,'leaf', 11,14, 4,12, 2,5, 9,7, 12,11)
    polygon(s,'emerald', 11,12, 14,5, 21,2, 20,9, 14,13)
    s.thin('lime', 5,8,10,12).thin('lime',13,10,18,6)
  }, s => {
    cross(s,17,16,4,'sun')
    s.thin('glint',17,12,17,20).thin('glint',13,16,21,16)
  }),
  druid_barkskin: paint(s => {
    polygon(s,'gold', 3,6, 12,2, 21,6, 20,14, 12,22, 4,14)
    polygon(s,'wood', 5,7, 12,4, 19,7, 18,14, 12,20, 6,14)
    for (const x of [8,12,16]) s.thin('bronze',x,7,x-1,11).thin('hole',x-1,11,x,15)
  }, s => {
    polygon(s,'green', 8,14, 9,9, 16,6, 16,13, 12,16)
    s.thin('lime',8,16,14,9)
  }),
  druid_rot: paint(s => {
    s.ellipse('purple', 12,8, 9,5).ellipse('violet', 12,10, 10,3)
    s.disc('lime', 9,6, 1.5).disc('lime',14,8,1).disc('pink',17,6,1)
    s.line('bone', 12,12, 10,19, 5).ellipse('bone',11,18,5,2)
    s.ellipse('void', 12,11, 7,1).rect('lime', 5,11,2,5).rect('lime',17,11,2,3)
    drop(s,18,18,2,'green')
  }),
  'field/druid': paint(s => {
    for (const x of [6,12,17]) s.disc('leaf',x,7,4.2)
    s.disc('green',11,5,3.8)
    polygon(s,'bronze', 3,5, 9,10, 16,10, 21,5, 18,13, 17,18, 12,22, 6,18, 6,13)
    s.line('wood', 10,15, 8,20, 2).line('wood', 14,15, 15,20,2)
    s.thin('hole',7,12,10,14).thin('hole',13,14,17,12)
    s.rect('lime',7,13,3,2).rect('lime',14,13,3,2)
    s.thin('hole',10,17,14,17).thin('lime',12,7,12,10)
  }),
}

// Lames et armures
function sword(s, blade, guard) {
  s.line('leather',4,19,9,14,3).disc('gold',4,19,2)
  polygon(s,blade, 6,13, 16,3, 22,2, 21,8, 11,18)
  s.thin('glint',8,13,19,3).thin('azure',10,14,20,4)
  s.line(guard,4,11,12,19,3).disc('gold',8,15,2)
  s.set(8,15,'ruby')
}
function shield(s, metal, center) {
  polygon(s, metal, 3,5, 12,2, 21,5, 20,14, 17,18, 12,22, 7,18, 4,14)
  polygon(s, center, 5,7, 12,4, 19,7, 18,14, 12,19, 6,14)
  for (const x of [5,18]) s.set(x,6,'glint')
}
function mask(s, metal) {
  s.disc(metal,11.5,11,8)
  s.rect('void',5,11,14,6).rect('void',9,14,6,6)
  for (const x of [5,15]) s.rect(metal,x,14,4,6)
  s.rect(metal,10,9,4,8)
}
export const assassin = {
  assassin_shadow_stab: paint(s => {
    s.ring('violet',11,12,6,9).disc(null,14,8,8)
    s.thin('pink',3,10,9,4)
  },s => {
    polygon(s,'leather', 2,19, 6,14, 9,17, 4,22)
    polygon(s,'purple', 5,13, 12,8, 22,2, 18,10, 10,17)
    s.thin('glint',7,13,20,4).line('gold',4,11,12,19,2)
    s.disc('violet',8,15,2)
    star(s,16,6,'glint')
  }),
  assassin_fade: paint(s => {
    s.thin('azure',3,7,11,7).rect('purple',5,10,7,2).rect('pink',2,14,10,2).thin('violet',5,19,10,19)
  },s => {
    polygon(s,'violet', 12,3, 20,5, 15,13, 12,19, 6,21, 3,18, 9,13)
    s.line('shadow',10,16,16,6,4).line('purple',9,12,14,14,3)
    s.line('gold',11,6,18,8,2).thin('spark',5,20,11,18)
  }),
  assassin_rupture: paint(s => {
    for (const i of [0,5,10]) {
      polygon(s,'crimson', 2+i,20, 5+i,10, 12+i,3, 8+i,11)
      s.thin('ruby',4+i,14,9+i,6)
    }
  },s => drop(s,16,16,4,'red')),
  assassin_blade_fan: paint(s => {
    polygon(s,'steel', 2,5, 9,9, 12,18, 5,13)
    polygon(s,'steel', 22,5, 15,9, 12,18, 19,13)
    s.thin('glint',3,6,9,14).thin('glint',20,7,14,15)
    polygon(s,'mana', 12,1, 15,7, 13,18, 10,18, 9,7)
    s.thin('glint',12,3,12,16)
    s.line('gold',6,16,12,18,3).line('gold',12,18,18,16,3).disc('purple',12,18,3)
    s.set(12,17,'glint')
  }),
  'field/assassin': paint(s => {
    polygon(s,'purple', 2,18, 6,6, 12,2, 18,6, 22,18, 12,21)
    polygon(s,'shadow', 4,18, 7,8, 13,4, 18,10, 20,18, 12,21)
    polygon(s,'void', 6,12, 12,7, 18,12, 16,19, 8,19)
    s.line('pink',7,12,10,13,2).line('pink',13,13,16,12,2)
    s.thin('glint',8,12,10,13).thin('glint',13,13,15,12)
    polygon(s,'violet', 4,15, 12,17, 19,14, 13,22)
  }),
}

export const warrior = {
  warrior_slash: paint(s => {
    polygon(s,'red', 2,10, 5,15, 12,17, 20,13, 22,9, 21,17, 13,21, 6,19)
    s.thin('ember',12,18,20,15)
  },s => sword(s,'steel','gold')),
  warrior_bulwark: paint(s => {
    shield(s,'steel','blue')
    s.line('gold',12,5,12,18,3).rect('gold',5,9,14,3).disc('steel',12,11,3)
    s.disc('blue',12,11,1)
    star(s,5,6)
  }),
  warrior_charge: paint(s => {
    shield(s,'gold','red')
    s.line('void',15,3,10,11,3).line('void',10,11,14,13,3).line('void',14,13,9,21,3)
    s.thin('spark',15,2,10,11).thin('spark',10,11,14,13).thin('spark',14,13,9,21)
    for (const x of [2,21]) s.thin('ember',x,12,x,15)
  }),
  warrior_taunt: paint(s => {
    mask(s,'steel')
    s.rect('red',9,2,6,6).line('gold',5,10,18,10,2)
    s.thin('ruby',6,12,9,13).thin('ruby',14,13,17,12)
    s.thin('ember',2,6,4,8).thin('ember',21,6,19,8)
    s.rect('ruby',1,12,3,2).rect('ruby',20,12,3,2)
  }),
  'field/warrior': paint(s => {
    for (const x of [3,15]) {
      s.rect('steel',x,6,6,13).rect('slate',x,10,6,2).rect('hole',x+2,13,2,4)
      s.rect('gold',x-1,4,8,4).rect(null,x+2,4,2,2)
    }
    s.rect('slate',9,9,6,10)
  },s => {
    polygon(s,'gold', 6,12, 12,9, 18,12, 16,19, 12,22, 8,19)
    polygon(s,'red',8,13,12,11,16,13,15,18,12,20,9,18)
    star(s,12,15)
  }),
}

// Tir et magie des cryptes
function arrow(s, color) {
  polygon(s,color, 2,21, 3,15, 8,12, 8,16, 12,16, 8,21)
  s.line('bone',5,18,17,6,2).thin('spark',4,19,18,5)
  polygon(s,color, 10,7, 22,2, 17,14, 15,9)
  s.thin('glint',12,7,19,4)
}
function aim(s, color) {
  s.ring(color,12,12,6,8)
  for (const d of [-1,1]) {
    s.line('spark',12,12+d*5,12,12+d*10,2)
    s.line('spark',12+d*5,12,12+d*10,12,2)
  }
}
export const archer = {
  archer_precise_shot: paint(s => {
    s.ring('orange',12,12,5,7).thin('ember',3,12,10,5).thin('spark',11,20,19,12)
  },s => arrow(s,'mana')),
  archer_venom_arrow: paint(s => {
    s.ellipse('violet',11,12,8,7)
    s.disc('lime',6,6,1.3).disc('green',19,16,1.7)
  },s => {
    arrow(s,'green')
    drop(s,15,17,3,'emerald')
  }),
  archer_rain: paint(s => {
    for (const [x,y] of [[3,7],[9,3],[15,6]]) {
      s.line('bone',x,y,x+4,y+11,2)
      s.thin('glint',x,y,x+4,y+11)
      polygon(s,'fire',x,y+9,x+5,y+15,x+7,y+7,x+4,y+9)
      s.thin('spark',x+4,y+10,x+5,y+13)
      s.rect('gold',x-1,y-1,3,4)
    }
  }),
  archer_focus: paint(s => {
    aim(s,'gold')
    s.disc('red',12,12,3).disc('spark',12,12,1)
  }),
  // les rations de route (depuis le 2026-12-21, à la place du Tir d'embuscade) : une miche, un fromage, une gourde
  'field/archer': paint(s => {
    // le linge où elles sont posées
    polygon(s,'cloth',2,18, 6,14, 19,14, 22,18, 20,21, 4,21)
    s.thin('paper',4,19,20,19)
  },s => {
    // la gourde, derrière
    s.rect('leather',15,5,5,9).disc('leather',17.5,13,3)
    s.rect('wood',16,2,3,3).thin('spark',16,7,16,11)
  },s => {
    // la miche, dorée, entaillée
    s.ellipse('amber',9,12,7,5)
    s.thin('bronze',5,11,7,9).thin('bronze',8,12,10,9).thin('bronze',11,12,13,10)
    s.thin('spark',4,10,6,8)
  },s => {
    // le coin de fromage, devant
    polygon(s,'sun',12,19, 20,19, 20,15)
    s.set(17,18,'hole')
    s.set(19,17,'hole')
  }),
}

function skull(s, x, y, eyes) {
  s.ellipse('bone',x,y,6,6).rect('bone',x-4,y+3,9,5)
  for (const dx of [-3,3]) {
    s.disc('void',x+dx,y+1,2)
    s.set(x+dx,y+1,eyes)
  }
  s.thin('hole',x,y+3,x,y+4)
  for (const dx of [-2,0,2]) s.rect('hole',x+dx,y+6,1,2)
}

export const necromancer = {
  necro_bone_spike: paint(s => {
    s.ellipse('violet',12,19,9,2)
    for (const [x,y] of [[2,7],[12,2],[21,7]]) {
      const base = (x+12)/2
      polygon(s,'bone',x,y, base+2,15, base+2,18, base-2,18, base-2,15)
      s.thin('spark',x,y,base,16).disc('bone',base-1,18,1.8).disc('bone',base+1,18,1.8)
    }
  }),
  necro_drain: paint(s => heart(s,9,10,'crimson'),s => {
    polygon(s,'purple', 3,18, 10,18, 17,11, 14,10, 22,4, 21,16, 19,14, 12,21)
    s.thin('glint',9,19,17,13)
    drop(s,6,18,2,'ruby')
  }),
  necro_skeleton_oath: paint(s => {
    for (const [x,y] of [[4,10],[9,4],[13,3],[17,5],[21,8]]) {
      s.line('bone',x,y,12+(x-12)*.55,16,2)
      s.disc('bone',x,y,1.6).thin('hole',x-1,y+3,x+1,y+3)
    }
    s.rect('bone',9,15,8,6).rect('purple',8,18,10,3)
  }, s => {
    s.disc('violet',12,12,4)
    star(s,12,12,'lime',3)
  }),
  necro_plague: paint(s => {
    for (const [x,y] of [[6,13],[15,16],[18,10],[8,6]]) s.disc('green',x,y,4.6)
    s.disc('lime',18,4,1.3).disc('teal',5,19,2)
  }, s => skull(s,11,11,'lime')),
  'field/necromancer': paint(s => {
    s.line('steel',4,5,19,20,3).line('steel',19,5,4,20,3)
    s.thin('azure',3,3,19,19).thin('azure',20,3,4,19)
  }, s => {
    skull(s,12,11,'azure')
    s.ellipse('slate',12,7,7,5).rect('gold',4,8,16,2)
    s.rect('steel',11,2,3,8)
    s.disc('cyan',12,6,1.5)
  }),
}

// Musique et lumière
function note(s, x, y, color) {
  s.line(color,x+2,y,x+2,y-11,2).ellipse(color,x,y,3.8,3)
  s.thin('spark',x-2,y,x,y-2)
}
export const bard = {
  bard_harmony: paint(s => {
    note(s,6,17,'gold')
    note(s,16,14,'gold')
    s.line('sun',8,7,18,4,3)
  },s => cross(s,15,17,4,'lime')),
  bard_discord: paint(s => {
    s.ring('violet',11,12,7,9)
    note(s,8,16,'pink')
    s.line('pink',10,5,16,8,3)
  },s => {
    polygon(s,'fire', 16,2, 10,12, 15,12, 12,22, 21,9, 15,9, 19,2)
    s.thin('spark',16,4,12,10).thin('ember',17,11,14,16)
  }),
  bard_note_sharp: paint(s => {
    polygon(s,'purple', 2,10, 6,16, 16,17, 22,11, 18,18, 12,21, 5,19)
    s.thin('pink',15,18,20,15)
  },s => {
    note(s,7,16,'gold')
    polygon(s,'steel', 8,6, 12,2, 22,9, 13,8, 10,12)
    s.thin('glint',11,4,18,7)
  }),
  bard_march: paint(s => {
    s.line('gold',5,3,7,21,3)
    polygon(s,'crimson',7,4, 14,3, 21,5, 18,10, 21,16, 14,14, 7,16)
    s.line('gold',8,15,14,13,2).thin('ember',14,13,19,15)
    star(s,5,4)
  },s => {
    s.ellipse('sun',12,11,2.7,2).rect('spark',13,6,2,5).thin('ember',14,6,17,8)
  }),
  'field/bard': paint(s => {
    wings(s,'purple')
    s.thin('spark',5,14,3,12)
  },s => {
    for (const x of [9,12,15]) s.thin('spark',x,8,x,16)
    s.rect('gold',7,7,10,2).line('gold',6,5,8,16,3).line('gold',18,5,16,16,3)
    s.ellipse('gold',12,17,5,2).disc('pink',12,17,2)
    s.rect('gold',9,20,7,2)
  }),
}

export const healer = {
  healer_mend: paint(s => {
    s.disc('teal',12,7,5)
    cross(s,12,7,4,'glint')
    star(s,5,6,'ember',1)
  },s => palm(s,'flesh')),
  healer_smite: paint(s => {
    for (const x of [4,8,16,20]) s.line('sun',12,16,x,8,2)
    s.ellipse('orange',12,19,9,2)
  },s => {
    polygon(s,'gold', 8,2, 16,2, 15,12, 19,12, 12,21, 5,12, 9,12)
    s.line('glint',12,3,12,16,3)
    star(s,12,14,'spark',4)
  }),
  healer_purify: paint(s => {
    drop(s,11,14,7,'cyan')
    drop(s,11,15,4,'mana')
    s.thin('glint',6,11,9,6)
    star(s,18,7,'spark',3)
    star(s,5,18,'spark')
  },s => star(s,11,14,'glint',3)),
  healer_circle: paint(s => {
    s.ellipse('teal',12,14,10,6).ellipse(null,12,13,9,5)
      .ellipse('gold',12,14,7,4).ellipse(null,12,13,6,3)
    star(s,4,10,'spark')
    star(s,19,16,'spark')
  },s => {
    cross(s,12,9,5,'emerald')
    s.thin('glint',8,9,16,9).thin('glint',12,5,12,13)
  }),
  'field/healer': paint(s => {
    wings(s,'white')
    s.ellipse('gold',12,4,6,2).ellipse(null,12,4,4,1)
  },s => {
    s.line('gold',12,8,12,20,4).line('gold',7,12,17,12,4)
    s.thin('spark',12,7,12,19).thin('spark',7,12,17,12)
    s.disc('mana',12,12,2)
  }),
}
