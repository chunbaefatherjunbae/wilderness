// Each character is drawn directly on a 24×36 grid. The 16-column art area
// starts at x=5. A dot is transparent. All soles end immediately above y=31.
export const frame = { width: 24, height: 36, foot: [12, 31] };
export const palette = {
  h: '#37362d', H: '#535044', f: '#c49b76', s: '#a27a5e',
  K: '#c4b384', k: '#ac9b70', o: '#8a7955',
  b: '#69684d', B: '#858360', t: '#777569', T: '#57584d', u: '#393b32',
};

export const explorers = {
  a: { top: 1, title: '긴 비례', rows: `
.....hhhh..
.....hfff..
.....fffs..
.....fffs..
......fs...
.....kkkk..
....kkkkkk.
...kkkkkkko
...kkkkkkko
...k.kkk.ko
...f.kkk.so
...f.kkk.s.
...f.kkk.s.
.....kkk...
.....ttt...
....ttttT..
....tt.tt..
....tt.tt..
....tt.tt..
....tt.tt..
....tt.tt..
....tt.tt..
....tt.tt..
....tt.tt..
....tt.tt..
....tt.tt..
....tt.tt..
....tt.tt..
...uuu.uuu.
...uuu.uuu.` },
  b: { top: 2, title: '완만한 탑다운', rows: `
......HHh..
.....HHhhh.
.....hffss.
.....fffss.
......ffs..
....bKffob.
...bKKkkoob
...KKKkkoob
...KKkkkoob
...kKkkkooo
...k.Kkkk.o.
...f.kkko.s.
...f.kkko.s.
...f.kkko.s.
.....kkko...
....ttttTT.
....ttttTT.
....tttTTT.
....tt.TT..
....tt.TT..
....tt.TT..
....tt.TT..
....tt.TT..
....tt.TT..
....tt.TT..
....tt.TT..
...uuu.uuu.
...uuu.uuu.
...uuu.uuu.` },
  c: { top: 4, title: '높은 탑다운', rows: `
.....BBBb...
....BBBbbb..
....bHHHhb..
....bHHhhb..
.....Hhhhs..
....Kfffsob.
...KKKkkooob
..KKKKkkkooob
..KKKkkkkooob
..kKKkkkkoooo
..k.Kkkkko.o.
..f.Kkkkko.s.
..f.kkkkko.s.
..f.kkkkko.s.
....ttttTTT..
....ttttTTT..
....ttt.TTT..
....ttt.TT...
....ttt.TT...
....ttt.TT...
....ttt.TT...
....ttt.TT...
....ttt.TT...
...uuuu.uuu..
...uuuu.uuu..
...uuuu.uuu..
...uuuu.uuu..` },
};
