// 來源：世新大學課程計畫表-電影組113入學（製表 114/10/8）
export const CATS = [
  { id: 'school', name: '校必', need: 14 },
  { id: 'college', name: '院必', need: 6 },
  { id: 'major', name: '系必＋組必', need: 36 },
  { id: 'gen', name: '通識', need: 16 },
  { id: 'elective', name: '專業選修', need: 22 },
  { id: 'outside', name: '開放外系', need: 34 },
];
export const DOMAINS = ['人文素養', '社會科學', '自然與資訊', '運動與健康', '特色通識', '語文通識'];

// 必修。t 是計畫表的學期：1上=11、1下=12…；half 是全年課的上／下半
const r = (id, name, cat, t, half) => ({ id, name, cat, t, half, base: id.replace(/[ab]$/, ''), cr: 2 });
export const REQUIRED = [
  r('A2200', 'AI跨域應用與程式協作（運算程設領域）', 'school', 11), r('JCOM103', '全媒體識讀', 'school', 11),
  r('LANG108', '大一外文英文（一）', 'school', 11), r('SPE104', '體育（一）', 'school', 11),
  r('LANG109', '大一外文英文（二）', 'school', 12), r('SPE105', '體育（二）', 'school', 12),
  r('A5000', '大二英文', 'school', 22),
  r('JCOM116a', '生成式AI素養與傳播技能（上）', 'college', 11, 'a'), r('JCOM116b', '生成式AI素養與傳播技能（下）', 'college', 12, 'b'),
  r('JCOM202', '傳播理論', 'college', 21),
  r('RTF111', '電影概論', 'major', 11), r('RTF135', '數位影像處理', 'major', 11), r('RTF144', '劇本寫作', 'major', 11),
  r('RTF156', '探索廣播電視電影', 'major', 11), r('RTF117', '表演', 'major', 12), r('RTF145', '影視製作', 'major', 12),
  r('RTF155', '基礎影視攝影與LVS入門', 'major', 12), r('RTF228', '電影技術專題（一）', 'major', 21),
  r('RTF246a', '電影攝製實務（上）', 'major', 21, 'a'), r('RTF2A2', '聲音設計與應用', 'major', 21),
  r('RTF2B9', '電影史（一）', 'major', 21), r('RTF219', '傳播科技', 'major', 22),
  r('RTF246b', '電影攝製實務（下）', 'major', 22, 'b'), r('RTF2A0', '影視美術與道具設計', 'major', 22),
  r('RTF2C0', '電影史（二）', 'major', 22), r('RTF333', '電影理論', 'major', 31),
  r('RTF430a', '獨立研究或畢業製作（上）', 'major', 41, 'a'), r('RTF430b', '獨立研究或畢業製作（下）', 'major', 42, 'b'),
];
export const PRODUCTION = [
  { base: 'RTF335', name: '電影製作', cr: 6 }, { base: 'RTF391', name: '紀錄片製作', cr: 4 },
  { base: 'RTF392', name: '實驗片製作', cr: 4 }, { base: 'RTF3A9', name: '電影研究方法', cr: 2 },
];
export const ELECTIVES = new Set(('116 124 154 157 212 257 258 260 261 262 281 291 294 2A4 2A8 2B0 2B2 2C1 2D3 2D4 2D5 213 229 230 269 289 292 2A1 2A5 2A9 2B1 2B3 ' +
  '301 335 364 390 391 392 393 394 397 398 3A2 3A4 3A8 3B2 3C1 3C3 3C5 3C6 3C7 3D3 3D6 3D8 3E3 3E4 3E9 3F0 3F1 399 3A9 3B3 3C2 3C4 3C8 404 416 417 437 441 442 438').split(' ').map(x => 'RTF' + x));
