#!/usr/bin/env node
// 构建站内数据：
// 1. 扫描仓库根目录 NNN-标题.md → 生成 site/stories.js（《照常》微小说故事库）
// 2. 解析《一枝之年-分镜脚本.md》、视频生成 Prompt 清单与 SRT 字幕 → 生成 site/film-data.js（制片后台完整工业流程数据）
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

// ── 1. 生成 stories.js（121 篇微小说，作为文学开发阶段的故事孵化池 + 保留 book.html 完整阅读）──
const files = fs.readdirSync(root)
  .filter(f => /^\d{3}-.+\.md$/.test(f))
  .sort((a, b) => parseInt(b, 10) - parseInt(a, 10));

const stories = files.map(f => {
  const raw = fs.readFileSync(path.join(root, f), 'utf8').trim();
  let title = f.slice(4).replace(/\.md$/, '');
  let text = raw;
  const m = raw.match(/^#\s*(.+?)\s*\n+([\s\S]*)$/);
  if (m) { title = m[1]; text = m[2].trim(); }
  return { num: parseInt(f, 10), title, text };
});

const SERIES = [
  { name: '成年人的浪漫', label: '连作 · 四篇', titles: ['成年人的浪漫', '名字', '备注', '怕冷'] },
  { name: '彩礼', label: '连作 · 四篇', titles: ['彩礼', '嫁妆', '零头', '礼簿'] },
  { name: '桂花', label: '连作 · 两篇', titles: ['桂花', '南瓜'] },
];
let ordered = stories;
for (const ser of SERIES) {
  const members = ser.titles.map(t => {
    const st = ordered.find(x => x.title === t);
    if (!st) { console.error(`连作《${ser.name}》缺篇：${t}`); process.exit(1); }
    return st;
  });
  members.forEach((st, k) => {
    st.series = ser.name;
    st.seriesLabel = ser.label;
    st.seriesIndex = k + 1;
    st.seriesCount = members.length;
  });
  const at = Math.min(...members.map(st => ordered.indexOf(st)));
  const memberSet = new Set(members);
  const rest = ordered.filter(st => !memberSet.has(st));
  rest.splice(at, 0, ...members);
  ordered = rest;
}

const book = {
  title: '照常',
  front: '天塌下来的那天，红绿灯照常在变。',
  back: '这本书里没有人哭，也没有人笑出声。哭和笑都在你那儿。',
};

fs.writeFileSync(
  path.join(__dirname, 'stories.js'),
  `// 由 site/build.js 自动生成，不要手改；数据来自仓库根目录的 NNN-标题.md\nexport const book = ${JSON.stringify(book, null, 2)};\n\nexport const stories = ${JSON.stringify(ordered, null, 2)};\n`
);

// ── 2. 解析《一枝之年》电影全流程数据 → 生成 site/film-data.js ──
const scriptPath = path.join(root, '一枝之年-分镜脚本.md');
const promptPath = path.join(root, 'storyboard/yizhizhinian-v2-poetic/视频生成Prompt清单.md');
const srtPath = path.join(__dirname, 'media/yizhizhinian/subtitles.srt');

const scriptRaw = fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, 'utf8') : '';
const promptRaw = fs.existsSync(promptPath) ? fs.readFileSync(promptPath, 'utf8') : '';
const srtRaw = fs.existsSync(srtPath) ? fs.readFileSync(srtPath, 'utf8') : '';

// 解析脚本里的 21 镜表格
const scriptShotMap = {};
for (const line of scriptRaw.split('\n')) {
  const m = line.match(/^\|\s*\*\*(\d{2})\*\*\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/);
  if (m) {
    const clean = s => s.replace(/<br\s*\/?>/gi, '\n').replace(/\\n/g, '\n').replace(/\*\*/g, '').replace(/`/g, '').trim();
    scriptShotMap[m[1]] = {
      visual: clean(m[2]),
      camera: clean(m[3]),
      audioScript: clean(m[4]),
    };
  }
}

// 解析 Prompt 清单里的 21 镜表格
const promptShotMap = {};
for (const line of promptRaw.split('\n')) {
  const m = line.match(/^\|\s*\*\*(\d{2})\*\*\s*\|\s*`([^`]+)`\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/);
  if (m) {
    promptShotMap[m[1]] = {
      file: m[2].trim(),
      mode: m[3].replace(/`/g, '').trim(),
      prompt: m[4].trim(),
    };
  }
}

// 解析 SRT 字幕条目
const srtEntries = [];
for (const block of srtRaw.trim().split(/\n\s*\n/)) {
  const lines = block.trim().split('\n');
  if (lines.length >= 3) {
    const [start, end] = lines[1].split('-->').map(s => s.trim());
    srtEntries.push({
      index: parseInt(lines[0], 10),
      start,
      end,
      text: lines.slice(2).join('\n'),
    });
  }
}

const SHOT_META = [
  { num: '01', act: 1, title: '寒夜暴雨幼苗', dur: 4.6, motion: '极缓推近', subtitle: '突然来了一场暴风雨，让我们措手不及。', chapter: '01 · 起风的时候', pair: null },
  { num: '02', act: 1, title: '寒夜双手捧苗', dur: 5.0, motion: '温柔微推', subtitle: '还好那场风暴里，', chapter: null, pair: null },
  { num: '03', act: 1, title: '避雨棚共披大衣', dur: 5.4, motion: '缓慢微拉', subtitle: '我们一直互相鼓励，互相安慰，互相支持。', chapter: null, pair: null },

  { num: '04', act: 2, title: '关窗移栽暖灯', dur: 4.8, motion: '柔和推近', subtitle: '后来，有了只属于我们的小角落。', chapter: '02 · 慢热', pair: null },
  { num: '05', act: 2, title: '细水浇花擦叶放茶', dur: 5.0, motion: '右向微移', subtitle: '一起努力前行，也一点点了解彼此。', chapter: null, pair: null },
  { num: '06', act: 2, title: '雾窗隔枝试探', dur: 5.0, motion: '轻缓推近', subtitle: '靠近的时候，心跳比话语先一步。', chapter: null, pair: null },
  { num: '07', act: 2, title: '花苞初裂微距', dur: 4.6, motion: '微延时推近', subtitle: '一点点确认——原来是你。', chapter: null, pair: null },

  { num: '08', act: 3, title: '九月二十一盛放牵手', dur: 5.6, motion: '低角斜推', subtitle: '九月二十一日，在焦糖山的日落里，我们牵起了手。', chapter: '03 · 九月二十一 · 西班牙焦糖山', pair: null },
  { num: '09', act: 3, title: '白纱微风共享蛋糕', dur: 4.6, motion: '左向微移', subtitle: '从那一刻起，整朵花和整个世界，', chapter: null, pair: null },
  { num: '10', act: 3, title: '逆光透光花瓣微距', dur: 4.6, motion: '极近呼吸', subtitle: '一下子就热了起来。', chapter: null, pair: null },

  { num: '11', act: 4, title: '骤风开窗花瓣飘落', dur: 5.0, motion: '手持微颤', subtitle: '后来，我们也有过拉扯、沉默和摇摆。', chapter: '04 · 起伏', pair: '推荐首试 · 单图骤风落瓣' },
  { num: '12', act: 4, title: '溢水桌面悬空缩手', dur: 5.6, motion: '固定特写', subtitle: '靠近又退后，好像怎么都拿捏不好分寸。', chapter: null, pair: null },

  { num: '13', act: 5, title: '冰封枯瓣微距', dur: 4.6, motion: '固定凝滞', subtitle: '最冷的那段日子，', chapter: '05 · 冰谷', pair: '王炸首尾帧 · 13 → 16 化冰滴水' },
  { num: '14', act: 5, title: '雪夜冰谷枯枝空杯', dur: 5.4, motion: '俯拍静止', subtitle: '我们各自沉默，好像离得很远。', chapter: null, pair: null },
  { num: '15', act: 5, title: '暗屋霜窗远拉飘雪', dur: 5.4, motion: '极慢拉远', subtitle: '连我都差点以为，这朵花熬不过这个冬天了。', chapter: null, pair: null },

  { num: '16', act: 6, title: '破晓微光化冰滴水', dur: 4.8, motion: '微距慢放', subtitle: '但你没有走，我也没有放弃。', chapter: '06 · 解冻', pair: '王炸首尾帧 · 13 → 16 化冰滴水' },
  { num: '17', act: 6, title: '破晓持剪修枯枝', dur: 5.2, motion: '浅景深特写', subtitle: '我们学着把旧伤，轻轻剪去、放下。', chapter: null, pair: '推荐首试 · 园艺剪咔嚓一刀' },
  { num: '18', act: 6, title: '合窗亮灯浇温水', dur: 5.4, motion: '暖光右移', subtitle: '冰一点点化开，灯也重新亮了起来。', chapter: null, pair: null },

  { num: '19', act: 7, title: '旧疤旁抽新芽微距', dur: 4.8, motion: '极慢微推', subtitle: '恢复得很慢，但这一次很稳。', chapter: '07 · 回暖', pair: null },
  { num: '20', act: 7, title: '清晨窗台沉静半开', dur: 5.0, motion: '平稳后拉', subtitle: '见过彼此的冬天，', chapter: null, pair: '王炸首尾帧 · 20 → 21 晨光牵手' },
  { num: '21', act: 7, title: '春日晨光安静交叠', dur: 6.0, motion: '柔和定格', subtitle: '才更想陪你，走接下来的每一年。', chapter: null, pair: '王炸首尾帧 · 20 → 21 晨光牵手' },
];

const shots = SHOT_META.map(m => {
  const sc = scriptShotMap[m.num] || { visual: '', camera: '', audioScript: '' };
  const pr = promptShotMap[m.num] || { mode: '单图生视频', prompt: '' };
  return {
    ...m,
    visual: sc.visual,
    camera: sc.camera,
    audioScript: sc.audioScript,
    mode: pr.mode,
    prompt: pr.prompt,
    rawImg: `./media/yizhizhinian/raw/${m.num}.jpg`,
    subImg: `./media/yizhizhinian/sub/${m.num}.jpg`,
  };
});

const filmData = {
  studio: {
    name: 'story',
    en: 'STORY · FILM LAB',
    tagline: '从一颗故事种子，到银幕亮起的完整制片管线',
  },
  project: {
    id: 'yizhizhinian',
    title: '一枝之年',
    altTitles: ['二次回暖', '向光，以及寒冬'],
    logline: '以一枝带木质枝干的白山茶从暴雨、盛放、枯萎到修剪重生的四季，隐喻一对恋人从九月二十一出发、共渡寒冬走向下一年的真实弧线。',
    flower: '带木质枝干的白山茶（Camellia japonica）',
    perspective: '双线隐喻 · 全程不露正脸（仅微距花卉、双手、针织袖口、背影与玻璃倒影）',
    durationAnimatic: '01:40',
    durationTarget: '02:40',
    aspect: '16:9',
    endingCard: '从九月二十一，到往后每一年',
    videoUrl: './media/yizhizhinian/animatic-web.mp4',
    videoVariants: [
      { id: 'score', label: '原声配乐', url: './media/yizhizhinian/animatic-web.mp4' },
      { id: 'geqian', label: '搁浅', url: './media/yizhizhinian/animatic-web-geqian.mp4?v=20261230' },
    ],
    posterUrl: './media/yizhizhinian/poster.jpg',
    srtUrl: './media/yizhizhinian/subtitles.srt',
    rules: [
      { title: '剪去枯枝这一刀不能省', desc: '修复一段关系不是假装没受过伤，而是双方各自低头去做具体小事：剪去坏死部分、关严漏风的窗、换上温水。' },
      { title: '两朵花的视觉反差', desc: '第三幕首次盛放是蜜桃金逆光下的热烈晕眩；第七幕二次花开是清透自然晨光下留着旧剪口浅疤的厚实与笃定。' },
      { title: '冰谷处的彻底留白', desc: '第五幕与第六幕之间必须留出 2.5–3 秒彻底黑屏与无配乐静音，情绪沉到底，下一秒水滴“嗒”的一声才直击人心。' },
      { title: '极细宋体克制字幕', desc: '使用极细衬线宋体、小字号宽字距、单行呼吸感，绝不把画面写满，同时替观众点透隐喻。' },
    ],
  },
  pipeline: [
    {
      id: 'dev',
      step: '01',
      en: 'DEVELOPMENT',
      name: '文学开发',
      status: 'done',
      statusLabel: '已定稿',
      userMentioned: '你提到的「小故事」就在这里起步',
      lesson: '新手最容易跳过“情感节拍表（Beat Sheet）”直接画分镜，导致片子像流水账没有起伏。专业流程一定是：一句话故事核（Logline）→ 情感节拍与幕次结构 → 文学剧本与台词定稿。仓库里原本的 121 篇《照常》微小说，就是你的「文学故事孵化池」。',
    },
    {
      id: 'preprod',
      step: '02',
      en: 'PRE-PRODUCTION',
      name: '美术定调与分镜',
      status: 'done',
      statusLabel: '21 镜完稿',
      userMentioned: '你提到的「分镜」+ 我帮你补齐了色彩脚本与资产锁定',
      lesson: '开画分镜前必须先锁两件事：① 色彩脚本（Color Script，用 7 段色彩管住全片情绪温度）；② 视觉锚点表（Asset Bible，锁死同一只素白陶罐、同一根曲枝白山茶、同一双毛衣袖口）。特别是做 AI 影视，不先锁锚点直接出分镜一定会串戏。',
    },
    {
      id: 'previs',
      step: '03',
      en: 'PREVIS / ANIMATIC',
      name: '动态预演',
      status: 'done',
      statusLabel: 'v1.0 暂代首映',
      userMentioned: '【关键纠偏 · 帮你补上的核心环节】',
      lesson: '我们刚做完的“21 张分镜图＋缓慢推拉运镜＋字幕”MP4，在专业电影与动画工业（皮克斯 / 新海诚 / 广告大片）里不叫最终成品，而叫「Animatic（动态故事板）」。它的意义是在花时间/算力拍真正流动镜头前，用极低成本验证总时长、冰谷黑屏停顿和字幕节奏对不对味。',
    },
    {
      id: 'prod',
      step: '04',
      en: 'PRODUCTION',
      name: '拍摄与镜头生成',
      status: 'active',
      statusLabel: '待接入 AI 视频',
      userMentioned: '【帮你预留好的 AI 视频生产轨道】',
      lesson: '传统剧组叫“开机拍摄”，AI 电影叫“逐镜生成（Shot Generation）”。这一步把 21 张无字分镜原画当作首尾帧，按逐镜 Prompt 送进 Seedance / 可灵 / Runway 生成真实流动的雨滴、风吹纱帘与剪枝动作。后台已为你做好逐镜 Prompt 一键复制与状态打卡。',
    },
    {
      id: 'post',
      step: '05',
      en: 'POST-PRODUCTION',
      name: '后期与声音设计',
      status: 'pending',
      statusLabel: '已备拟音表与 SRT',
      userMentioned: '【最容易被忽略的半壁江山】',
      lesson: '电影里“声音占 50% 的情绪”。画面切得再美，如果没有骤雨、关窗闷声、2.8 秒彻底寂静、水滴清脆一响“嗒”和园艺剪“咔嚓”声，情绪只出了一半。标准后期顺序是：粗剪（Rough Cut）→ 精剪定剪（Picture Lock）→ 调色（Color）→ 拟音混音（Foley & Mix）→ 字幕压制。',
    },
    {
      id: 'delivery',
      step: '06',
      en: 'DELIVERY & SCREENING',
      name: '成品母版与放映',
      status: 'active',
      statusLabel: '放映厅已上线',
      userMentioned: '你提到的「最后的成品」',
      lesson: '交付不是只导出一个文件，而是按放映渠道管理不同母版（Master）：16:9 完整影院母版、60 秒预告精剪版、9:16 竖屏分享版，并指定哪一版推上「前台放映厅」给观众看。目前前台先以 Animatic v1.0 放映，后续替换成完整 AI 流动成片即可无缝升级。',
    },
  ],
  acts: [
    { num: 1, title: '寒夜・共渡', chapter: '01 · 起风的时候', time: '0:00 – 0:25', emotion: '风暴相扶', palette: ['#0f1b24', '#1d3240', '#3a4b52', '#c88d4b'], colorDesc: '湿冷暗青＋深灰雨夜，唯一暖点是远处孤灯柔晕' },
    { num: 2, title: '玻璃窗内・试探', chapter: '02 · 慢热', time: '0:25 – 0:55', emotion: '努力前行', palette: ['#4b3c31', '#8e7760', '#c8ae8d', '#ebe3d5'], colorDesc: '低饱和暖琥珀＋起雾玻璃珠白，温柔透气' },
    { num: 3, title: '九月二十一・盛放', chapter: '03 · 九月二十一 · 西班牙焦糖山', time: '0:55 – 1:25', emotion: '热恋升温', palette: ['#7a4b2a', '#c98845', '#e8b97c', '#faf1df'], colorDesc: '高通透蜜桃暖金逆光＋焦糖山日落柔焦余晖' },
    { num: 4, title: '骤风・摇摆', chapter: '04 · 起伏', time: '1:25 – 1:50', emotion: '拉扯摇摆', palette: ['#1f262e', '#4c5761', '#8b8375', '#d9d3c7'], colorDesc: '冷青乌云阴影与残余斜阳的高反差硬光切割' },
    { num: 5, title: '冰谷・凝滞', chapter: '05 · 冰谷', time: '1:50 – 2:10', emotion: '失温疏离', palette: ['#0b1017', '#1c2836', '#697e91', '#cfdce6'], colorDesc: '抽干全部暖色，极冷冰蓝、惨白霜花与死寂深黑' },
    { num: 6, title: '修剪・解冻', chapter: '06 · 解冻', time: '2:10 – 2:25', emotion: '破冰修复', palette: ['#1f2933', '#49545c', '#a9997c', '#f0dfa9'], colorDesc: '冬日冷影暗部渗出第一缕极淡鹅黄破晓微光' },
    { num: 7, title: '新芽・慢慢回暖', chapter: '07 · 回暖', time: '2:25 – 2:50', emotion: '笃定重生', palette: ['#3f4c3a', '#7c946e', '#d6d4c8', '#f7f6f0'], colorDesc: '清澈沉静的自然晨光＋透亮嫩绿草木色' },
  ],
  anchors: [
    { name: '东方折枝白山茶', role: '第一主角（情绪容器）', desc: '修长微曲的木质枝干，历经带泥幼苗 → 青绿花苞 → 盛放露金蕊 → 枯枝残叶 → 旧疤抽嫩芽 → 沉静半开新花。', img: './media/yizhizhinian/raw/06.jpg' },
    { name: '圆肚素白手工陶罐', role: '固定道具锚点', desc: '哑光微糙带斑点的手拉胚素白粗陶罐，从第 04 镜贯通至第 21 镜，确保切镜永不串戏。', img: './media/yizhizhinian/raw/04.jpg' },
    { name: '针织毛衣与大衣袖口', role: '人物不露脸代指', desc: '全程不露正脸：以她的燕麦白粗针织袖口、他的炭棕针织与深灰呢子大衣袖口建立人物辨识与温度。', img: './media/yizhizhinian/raw/02.jpg' },
    { name: '老旧深棕木框窗＋白纱帘', role: '四季时间刻度尺', desc: '通过窗玻璃状态记录一年流转：雨痕 → 雾气 → 蜜桃金夕阳 → 骤风半开 → 羽毛霜花冰凌 → 化霜滴水 → 初春嫩绿散景。', img: './media/yizhizhinian/raw/14.jpg' },
  ],
  soundCues: [
    { act: '第一幕', foley: '骤雨砸地、风啸、湿大衣摩擦、急促呼吸渐缓', music: '镜 01 无音乐；镜 02 大提琴极低单音缓缓拉起', note: '先建立环境压迫感，再给温度' },
    { act: '第二幕', foley: '关窗沉闷一声（世界骤静）、水壶细鸣、倒水气泡、纸巾擦叶沙沙声', music: '稀疏带试探感的钢琴单音，指背轻擦处停顿半拍后轻盈', note: '“关窗一声”是情绪转场的听觉门扉' },
    { act: '第三幕', foley: '若有似无的极轻笑声、微风拂纱帘、杯碟轻碰', music: '弦乐群涌入，声音饱满温热，推至全片第一个灿烂高点', note: '情绪峰值，与第五幕彻底抽空形成巨幅反差' },
    { act: '第四幕', foley: '窗框被急风撞击“叩叩”声、急促又戛然而止的呼吸、门轻轻关上', music: '节奏错位，出现犹疑不协和琴键重音与压抑弦乐颤音', note: '不吵架不嘶吼，全靠节奏失衡传递不安' },
    { act: '第五幕', foley: '极低沉冬风、冰箱微弱电流嗡鸣、时钟滴答慢至停顿', music: '★ 彻底抽空所有配乐，并在幕尾留 2.8 秒绝对黑屏寂静', note: '全片最重要留白：不沉到底，后面化冰就弹不起来' },
    { act: '第六幕', foley: '水滴落下极清脆一响“嗒” → 园艺剪“咔嚓”剪断枯枝 → 土壤吸水滋滋声', music: '水滴声后落下极干净的一个钢琴单音；倒温水时大提琴低音温柔托底', note: '剪刀“咔嚓”是全片情绪反转的听觉锚点' },
    { act: '第七幕', foley: '远处清晨极淡鸟鸣、微风拂过白纱', music: '不再宏大爆发，大提琴与钢琴平稳交替推进，最后一个和弦悠长散去', note: '比第三幕更收、更稳，像长久的呼吸' },
  ],
  deliverables: [
    {
      name: '《一枝之年》Animatic 动态分镜首映版',
      tag: '当前前台放映',
      status: 'live',
      spec: '1920 × 1080 · 16:9 · 30fps · 01:40 · H.264',
      desc: '由 21 张 v2 诗意分镜原画、4K 超采样缓慢推拉运镜、Songti SC 极细宋体字幕与 2.8s 冰谷黑屏剪辑而成。',
      action: 'screening',
    },
    {
      name: '《一枝之年》AI 流动画面完整母版（含拟音＋配乐）',
      tag: '下一里程碑',
      status: 'planned',
      spec: '1920 × 1080 · 16:9 · 24fps · ~02:40 · 立体声混音',
      desc: '待第四阶段在 Seedance / 可灵生成 21 段真实流动镜头、并完成第五阶段拟音与大提琴/钢琴配乐混音后，一键替换前台放映源。',
      action: 'prod',
    },
    {
      name: '《一枝之年》官方先导预告片（公网分享版）',
      tag: '公网可直链分享',
      status: 'live',
      spec: '1920 × 1080 · 2.00:1 · 30fps · 00:57 · 立体声配乐＋拟音',
      desc: '浓缩七幕情感弧线的 57 秒电影先导预告片，含原创毛毡钢琴与大提琴配乐、精准环境拟音与 2.2s 冰谷寂静，已发布免心锁公网分享页。',
      action: 'link',
      url: './yizhizhinian/',
    },
  ],
  shots,
  srtEntries,
  scriptRaw,
};

fs.writeFileSync(
  path.join(__dirname, 'film-data.js'),
  `// 由 site/build.js 自动生成，不要手改\nexport const filmData = ${JSON.stringify(filmData, null, 2)};\n`
);

console.log(`stories.js 已生成：${stories.length} 篇`);
console.log(`film-data.js 已生成：${shots.length} 镜，${srtEntries.length} 条字幕`);
