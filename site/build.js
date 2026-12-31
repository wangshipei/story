#!/usr/bin/env node
// 构建站内数据：
// 1. 扫描仓库根目录 NNN-标题.md → 生成 site/stories.js（《照常》微小说故事库）
// 2. 解析多项目电影分镜脚本、视频生成 Prompt 清单与 SRT 字幕 → 生成 site/film-data.js（多项目制片室工业流程数据）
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

// ── 2. 通用解析工具（脚本表 / Prompt 表 / SRT / 镜表 / Cue 表）──
function readIfExists(filePath) {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
}

function parseScriptShots(raw) {
  const map = {};
  const clean = s => s.replace(/<br\s*\/?>/gi, '\n').replace(/\\n/g, '\n').replace(/\*\*/g, '').replace(/`/g, '').trim();
  for (const line of raw.split('\n')) {
    const m = line.match(/^\|\s*\*\*(\d{2})\*\*\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/);
    if (m) {
      map[m[1]] = {
        visual: clean(m[2]),
        camera: clean(m[3]),
        audioScript: clean(m[4]),
      };
    }
  }
  return map;
}

function parsePromptShots(raw) {
  const map = {};
  for (const line of raw.split('\n')) {
    const m = line.match(/^\|\s*\*\*(\d{2})\*\*\s*\|\s*`([^`]+)`\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/);
    if (m) {
      map[m[1]] = {
        file: m[2].trim(),
        mode: m[3].replace(/`/g, '').trim(),
        prompt: m[4].trim(),
      };
    }
  }
  return map;
}

function parseSrt(raw) {
  const entries = [];
  if (!raw || !raw.trim()) return entries;
  for (const block of raw.trim().split(/\n\s*\n/)) {
    const lines = block.trim().split('\n');
    if (lines.length >= 3 && lines[1].includes('-->')) {
      const [start, end] = lines[1].split('-->').map(s => s.trim());
      entries.push({
        index: parseInt(lines[0], 10),
        start,
        end,
        text: lines.slice(2).join('\n'),
      });
    }
  }
  return entries;
}

function buildShots(metaList, scriptMap, promptMap, mediaId) {
  return metaList.map(m => {
    const sc = scriptMap[m.num] || { visual: '', camera: '', audioScript: '' };
    const pr = promptMap[m.num] || { mode: '单图生视频', prompt: '' };
    return {
      ...m,
      visual: sc.visual,
      camera: sc.camera,
      audioScript: sc.audioScript,
      mode: pr.mode,
      prompt: pr.prompt,
      rawImg: `./media/${mediaId}/raw/${m.num}.jpg`,
      subImg: `./media/${mediaId}/sub/${m.num}.jpg`,
    };
  });
}

function buildCues(shots, pauses = []) {
  const pauseAfter = new Map(pauses.map(p => [p.afterNum, p]));
  const cues = [];
  for (const s of shots) {
    cues.push({
      num: s.num,
      title: s.title,
      sub: s.subtitle,
      tc: s.start,
      chapter: s.chapter || null,
    });
    const pause = pauseAfter.get(s.num);
    if (pause) {
      cues.push({
        num: '—',
        isPause: true,
        title: pause.title,
        sub: pause.sub,
        tc: pause.tc,
        chapter: null,
      });
    }
  }
  return cues;
}

// ── 3. PROJECT #01：《一枝之年》完整数据（严格向后兼容）──
function buildYizhizhinian() {
  const scriptRaw = readIfExists(path.join(root, '一枝之年-分镜脚本.md'));
  const promptRaw = readIfExists(path.join(root, 'storyboard/yizhizhinian-v2-poetic/视频生成Prompt清单.md'));
  const srtRaw = readIfExists(path.join(__dirname, 'media/yizhizhinian/subtitles.srt'));

  const scriptShotMap = parseScriptShots(scriptRaw);
  const promptShotMap = parsePromptShots(promptRaw);
  const srtEntries = parseSrt(srtRaw);

  // 起点时间严格对齐 scripts/build_animatic.py 与 build_film.py（99.8s 时间轴）
  const SHOT_META = [
    { num: '01', act: 1, title: '寒夜暴雨幼苗', start: 3.15, dur: 4.6, motion: '极缓推近', subtitle: '突然来了一场暴风雨，让我们措手不及。', chapter: '01 · 起风的时候', pair: null },
    { num: '02', act: 1, title: '寒夜双手捧苗', start: 6.95, dur: 5.0, motion: '温柔微推', subtitle: '还好那场风暴里，', chapter: null, pair: null },
    { num: '03', act: 1, title: '避雨棚共披大衣', start: 11.15, dur: 5.4, motion: '缓慢微拉', subtitle: '我们一直互相鼓励，互相安慰，互相支持。', chapter: null, pair: null },

    { num: '04', act: 2, title: '关窗移栽暖灯', start: 15.75, dur: 4.8, motion: '柔和推近', subtitle: '后来，有了只属于我们的小角落。', chapter: '02 · 慢热', pair: null },
    { num: '05', act: 2, title: '细水浇花擦叶放茶', start: 19.75, dur: 5.0, motion: '右向微移', subtitle: '一起努力前行，也一点点了解彼此。', chapter: null, pair: null },
    { num: '06', act: 2, title: '雾窗隔枝试探', start: 23.95, dur: 5.0, motion: '轻缓推近', subtitle: '靠近的时候，心跳比话语先一步。', chapter: null, pair: null },
    { num: '07', act: 2, title: '花苞初裂微距', start: 28.15, dur: 4.6, motion: '微延时推近', subtitle: '一点点确认——原来是你。', chapter: null, pair: null },

    { num: '08', act: 3, title: '九月二十一盛放牵手', start: 31.95, dur: 5.6, motion: '低角斜推', subtitle: '九月二十一日，在焦糖山的日落里，我们牵起了手。', chapter: '03 · 九月二十一 · 西班牙焦糖山', pair: null },
    { num: '09', act: 3, title: '白纱微风共享蛋糕', start: 36.75, dur: 4.6, motion: '左向微移', subtitle: '从那一刻起，整朵花和整个世界，', chapter: null, pair: null },
    { num: '10', act: 3, title: '逆光透光花瓣微距', start: 40.55, dur: 4.6, motion: '极近呼吸', subtitle: '一下子就热了起来。', chapter: null, pair: null },

    { num: '11', act: 4, title: '骤风开窗花瓣飘落', start: 44.35, dur: 5.0, motion: '手持微颤', subtitle: '后来，我们也有过拉扯、沉默和摇摆。', chapter: '04 · 起伏', pair: '推荐首试 · 单图骤风落瓣' },
    { num: '12', act: 4, title: '溢水桌面悬空缩手', start: 48.55, dur: 5.6, motion: '固定特写', subtitle: '靠近又退后，好像怎么都拿捏不好分寸。', chapter: null, pair: null },

    { num: '13', act: 5, title: '冰封枯瓣微距', start: 53.35, dur: 4.6, motion: '固定凝滞', subtitle: '最冷的那段日子，', chapter: '05 · 冰谷', pair: '王炸首尾帧 · 13 → 16 化冰滴水' },
    { num: '14', act: 5, title: '雪夜冰谷枯枝空杯', start: 57.15, dur: 5.4, motion: '俯拍静止', subtitle: '我们各自沉默，好像离得很远。', chapter: null, pair: null },
    { num: '15', act: 5, title: '暗屋霜窗远拉飘雪', start: 61.75, dur: 5.4, motion: '极慢拉远', subtitle: '连我都差点以为，这朵花熬不过这个冬天了。', chapter: null, pair: null },

    { num: '16', act: 6, title: '破晓微光化冰滴水', start: 68.35, dur: 4.8, motion: '微距慢放', subtitle: '但你没有走，我也没有放弃。', chapter: '06 · 解冻', pair: '王炸首尾帧 · 13 → 16 化冰滴水' },
    { num: '17', act: 6, title: '破晓持剪修枯枝', start: 72.35, dur: 5.2, motion: '浅景深特写', subtitle: '我们学着把旧伤，轻轻剪去、放下。', chapter: null, pair: '推荐首试 · 园艺剪咔嚓一刀' },
    { num: '18', act: 6, title: '合窗亮灯浇温水', start: 76.75, dur: 5.4, motion: '暖光右移', subtitle: '冰一点点化开，灯也重新亮了起来。', chapter: null, pair: null },

    { num: '19', act: 7, title: '旧疤旁抽新芽微距', start: 81.35, dur: 4.8, motion: '极慢微推', subtitle: '恢复得很慢，但这一次很稳。', chapter: '07 · 回暖', pair: null },
    { num: '20', act: 7, title: '清晨窗台沉静半开', start: 85.35, dur: 5.0, motion: '平稳后拉', subtitle: '见过彼此的冬天，', chapter: null, pair: '王炸首尾帧 · 20 → 21 晨光牵手' },
    { num: '21', act: 7, title: '春日晨光安静交叠', start: 89.55, dur: 6.0, motion: '柔和定格', subtitle: '才更想陪你，走接下来的每一年。', chapter: null, pair: '王炸首尾帧 · 20 → 21 晨光牵手' },
  ];

  const shots = buildShots(SHOT_META, scriptShotMap, promptShotMap, 'yizhizhinian');
  const cues = buildCues(shots, [
    {
      afterNum: '15',
      tc: 66.35,
      title: '★ 冰谷彻底留白黑屏（2.0 秒无画无声）',
      sub: '情绪沉到底，留给下一秒水滴“嗒”的一声',
    },
  ]);

  return {
    project: {
      id: 'yizhizhinian',
      code: 'PROJECT #01',
      stageBadge: '',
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
        { title: '冰谷处的彻底留白', desc: '第五幕与第六幕之间必须留出 2.0–3.0 秒彻底黑屏与无配乐静音，情绪沉到底，下一秒水滴“嗒”的一声才直击人心。' },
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
        lesson: '电影里“声音占 50% 的情绪”。画面切得再美，如果没有骤雨、关窗闷声、2.0 秒彻底寂静、水滴清脆一响“嗒”和园艺剪“咔嚓”声，情绪只出了一半。标准后期顺序是：粗剪（Rough Cut）→ 精剪定剪（Picture Lock）→ 调色（Color）→ 拟音混音（Foley & Mix）→ 字幕压制。',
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
      { act: '第五幕', foley: '极低沉冬风、冰箱微弱电流嗡鸣、时钟滴答慢至停顿', music: '★ 彻底抽空所有配乐，并在幕尾留 2.0 秒绝对黑屏寂静', note: '全片最重要留白：不沉到底，后面化冰就弹不起来' },
      { act: '第六幕', foley: '水滴落下极清脆一响“嗒” → 园艺剪“咔嚓”剪断枯枝 → 土壤吸水滋滋声', music: '水滴声后落下极干净的一个钢琴单音；倒温水时大提琴低音温柔托底', note: '剪刀“咔嚓”是全片情绪反转的听觉锚点' },
      { act: '第七幕', foley: '远处清晨极淡鸟鸣、微风拂过白纱', music: '不再宏大爆发，大提琴与钢琴平稳交替推进，最后一个和弦悠长散去', note: '比第三幕更收、更稳，像长久的呼吸' },
    ],
    deliverables: [
      {
        name: '《一枝之年》Animatic 动态分镜首映版',
        tag: '当前前台放映',
        status: 'live',
        spec: '1920 × 1080 · 16:9 · 30fps · 01:40 · H.264',
        desc: '由 21 张 v2 诗意分镜原画、4K 超采样缓慢推拉运镜、Songti SC 极细宋体字幕与 2.0s 冰谷黑屏剪辑而成。',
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
    previsNotes: '① 21 镜静态诗意分镜以 4K 超采样做缓慢推拉微移；② 使用极细宋体宽字距把隐喻翻译清楚；③ 第 15 镜与第 16 镜之间硬卡 2.0 秒纯黑静默留白，提前确认全片呼吸是否成立。',
    featuredShots: [
      { name: '王炸首尾帧 ①：冰封枯瓣 → 破晓滴水', pair: '首帧 镜 13 → 尾帧 镜 16', tip: '同构图融冰转场，最容易出电影节质感', num: '16' },
      { name: '王炸首尾帧 ②：清晨新花 → 安静交叠牵手', pair: '首帧 镜 20 → 尾帧 镜 21', tip: '一镜走完结局收尾，自然稳定极少穿帮', num: '21' },
      { name: '单图试水 ③：骤风开窗花瓣飘落', pair: '单图 镜 11', tip: '白纱帘飞扬＋三片白瓣缓落，动态空间大', num: '11' },
      { name: '单图试水 ④：破晓持剪修枯枝', pair: '单图 镜 17', tip: '全片情绪反转锚点，动作克制易控', num: '17' },
    ],
    postChecklist: [
      ['rough', '粗剪（Rough Cut）— 搭完 7 幕 21 镜基本顺序与时长'],
      ['animatic', '动态预演验收（Animatic Lock）— 验证 99.8s 节奏与 2.0s 冰谷黑屏'],
      ['sub', '极细宋体字幕与 SRT 母版定稿 — 每镜一句话点透隐喻'],
      ['lock', '精剪锁画（Picture Lock）— 21 段 AI 流动镜头全部替换进时间线'],
      ['color', '统一调色（Color Grading）— 校准 7 幕色彩弧线与胶片颗粒一致'],
      ['foley', '环境拟音铺设（Foley）— 骤雨、关窗闷声、水滴“嗒”、园艺剪“咔嚓”'],
      ['mix', '音乐与终混（Score & Final Mix）— 大提琴＋稀疏钢琴＋冰谷绝对静音'],
    ],
    postDefaultChecks: { rough: true, animatic: true, pacing: true, lock: false, color: false, foley: false, mix: false, sub: true },
    shots,
    cues,
    srtEntries,
    scriptRaw,
  };
}

// ── 4. PROJECT #02：《蝴蝶》（《照常》第 001 篇，做到 Phase 3 动态预演）──
function buildHudie() {
  const scriptRaw = readIfExists(path.join(root, '蝴蝶-分镜脚本.md'));
  const promptRaw = readIfExists(path.join(root, 'storyboard/hudie/视频生成Prompt清单.md'));
  const srtRaw = readIfExists(path.join(__dirname, 'media/hudie/subtitles.srt'));

  const scriptShotMap = parseScriptShots(scriptRaw);
  const promptShotMap = parsePromptShots(promptRaw);
  const srtEntries = parseSrt(srtRaw);

  // 严格对齐 78.0s Animatic 时间轴
  const SHOT_META = [
    { num: '01', act: 1, title: '黑夜坏路灯雨街', start: 3.00, dur: 4.4, motion: '固定极慢微推', subtitle: '夜很黑，路灯坏了两盏，雨把剩下的光也淋得很暗。', chapter: '01 · 雨夜', pair: null },
    { num: '02', act: 1, title: '屋檐下鹅黄裙白伞', start: 7.40, dur: 4.0, motion: '浅景深微推', subtitle: '她穿了件鹅黄色的裙子，伞是白的。', chapter: null, pair: null },
    { num: '03', act: 1, title: '屋檐滴水目送入雨', start: 11.40, dur: 4.4, motion: '主观柔和微移', subtitle: '她说去对面买两瓶热牛奶，让我在屋檐下等。', chapter: null, pair: null },

    { num: '04', act: 2, title: '雨街鹅黄倒影', start: 15.80, dur: 3.4, motion: '低角贴地缓移', subtitle: '整条街，', chapter: '02 · 唯一的光', pair: '首尾帧 · 04 → 05 独行入夜' },
    { num: '05', act: 2, title: '漆黑长街唯一亮色', start: 19.20, dur: 4.8, motion: '固定极缓拉远', subtitle: '只有她是亮的。', chapter: null, pair: '首尾帧 · 04 → 05 独行入夜' },
    { num: '06', act: 2, title: '马路中央雨打白伞', start: 24.00, dur: 3.6, motion: '缓慢侧移跟拍', subtitle: '她走到马路中间。', chapter: null, pair: null },

    { num: '07', act: 3, title: '刺目车灯撕裂雨幕', start: 27.60, dur: 3.6, motion: '急促推近微晃', subtitle: '一道车灯从黑里冲出来，很快，比她还亮。', chapter: '03 · 蝴蝶', pair: null },
    { num: '08', act: 3, title: '雨夜急刹惨白水痕', start: 31.20, dur: 3.4, motion: '低机位高速慢放', subtitle: '刹车声没能停在她前面。', chapter: null, pair: null },
    { num: '09', act: 3, title: '白伞上翻鹅黄如蝶', start: 34.60, dur: 5.2, motion: '低仰角升格切黑', subtitle: '伞向上一翻，那一点亮跟着轻了一下，像一只蝴蝶，飞进黑里，', chapter: null, pair: '核心留白 · 09 → 2.6s 纯黑留白' },

    { num: '10', act: 4, title: '雨夜红绿灯照常变色', start: 42.40, dur: 4.4, motion: '绝对静止仰拍', subtitle: '红绿灯照常在变，雨没有停。', chapter: '04 · 照常', pair: null },
    { num: '11', act: 4, title: '湿路翻折白伞孤卧', start: 46.80, dur: 3.6, motion: '低机位缓推', subtitle: '我走过去，', chapter: null, pair: null },
    { num: '12', act: 4, title: '双手平静收好白伞', start: 50.40, dur: 4.4, motion: '固定浅景深特写', subtitle: '把伞捡起来，收好。', chapter: null, pair: null },

    { num: '13', act: 5, title: '暗室桌上红请帖十六', start: 54.80, dur: 5.2, motion: '极缓俯拍微推', subtitle: '请帖上周刚印好，日期是下个月十六。我原本每天都数一遍。', chapter: '05 · 温热', pair: '首尾帧 · 13 → 14 合上请帖' },
    { num: '14', act: 5, title: '轻手合上婚礼请帖', start: 60.00, dur: 3.8, motion: '固定桌面特写', subtitle: '现在不数了。', chapter: null, pair: '首尾帧 · 13 → 14 合上请帖' },
    { num: '15', act: 5, title: '暗处递来两瓶牛奶', start: 63.80, dur: 4.2, motion: '暗部近景特写', subtitle: '那两瓶牛奶，后来有人塞到我手里。', chapter: null, pair: '首尾帧 · 15 → 16 掌心温热' },
    { num: '16', act: 5, title: '双手捧牛奶暖雾特写', start: 68.00, dur: 5.2, motion: '极慢微推定格', subtitle: '还是温的。', chapter: null, pair: '首尾帧 · 15 → 16 掌心温热' },
  ];

  const shots = buildShots(SHOT_META, scriptShotMap, promptShotMap, 'hudie');
  const cues = buildCues(shots, [
    {
      afterNum: '09',
      tc: 39.80,
      title: '★ 蝴蝶飞逝 · 彻底留白黑屏（2.6 秒）',
      sub: '不肯再落回来了。',
    },
  ]);

  return {
    project: {
      id: 'hudie',
      code: 'PROJECT #02',
      stageBadge: 'Phase 3',
      title: '蝴蝶',
      sourceStoryNum: '001',
      altTitles: ['整条街，只有她是亮的', '还是温的'],
      logline: '漆黑雨夜里，穿鹅黄裙、撑素白伞的她去对面买两瓶热牛奶，成为整条街唯一的光；刺目车灯过后，白伞翻进黑夜如蝴蝶不再落下，红绿灯照常在变，后来塞进掌心的那两瓶牛奶还是温的。',
      flower: '鹅黄棉麻裙 + 素白长柄伞 + 两瓶温热玻璃瓶牛奶',
      perspective: '第一人称克制旁观 · 全程不露正脸（仅背影、鹅黄裙摆、白伞、湿鞋尖与双手）',
      durationAnimatic: '01:18',
      durationTarget: '01:20',
      aspect: '16:9',
      endingCard: '天塌下来的那天，红绿灯照常在变。',
      videoUrl: './media/hudie/animatic-web.mp4',
      videoVariants: [
        { id: 'animatic', label: '动态预演 · Animatic', url: './media/hudie/animatic-web.mp4' },
      ],
      posterUrl: './media/hudie/poster.jpg',
      srtUrl: './media/hudie/subtitles.srt',
      rules: [
        { title: '全程不露正脸', desc: '她只出现鹅黄裙摆、黑发背影与素白长柄伞；「我」只以屋檐主观视角、深炭灰湿袖口、湿鞋尖与一双克制的手出镜，绝不出现表情特写、眼泪或哭喊。' },
        { title: '撞击瞬间绝对留白', desc: '绝不拍车祸躯体、倒地或任何血腥。用刺目惨白远光灯 → 湿路急刹水痕 → 低仰角白伞上翻如蝴蝶飞进黑夜，紧接 2.6 秒纯黑停顿完成全片最高情绪冲击。' },
        { title: '红绿灯照常运转的冷感', desc: '事故发生后，路口红绿灯照常由红转绿、大雨毫无停歇，与「我」走入雨中平静掰正伞骨、合拢扣好白伞形成刀锋般的冷热对置。' },
        { title: '结尾掌心体温反刺', desc: '冷暗屋里合上「十六」请帖后，两瓶挂着细密白雾的热牛奶塞进湿冷掌心，微弱真实的暖白微光与开篇「整条街，只有她是亮的」形成闭环。' },
      ],
    },
    pipeline: [
      {
        id: 'dev',
        step: '01',
        en: 'DEVELOPMENT',
        name: '文学开发',
        status: 'done',
        statusLabel: '已完成 · 5幕16镜剧本',
        userMentioned: '改编自《照常》第 001 篇《蝴蝶》（189 字原文全量保留）',
        lesson: '微小说改编电影最忌讳“加戏扩写”。《蝴蝶》189 字本身已经是极高密度的镜头脚本：把整篇拆成「黑雨夜 → 唯一的亮 → 飞进黑里 → 照常 → 还是温的」五幕 16 镜，原文一字不改落入字幕，让画面只做克制的明暗与物件放大。',
      },
      {
        id: 'preprod',
        step: '02',
        en: 'PRE-PRODUCTION',
        name: '美术定调与分镜',
        status: 'done',
        statusLabel: '已完成 · 16镜原画与锚点',
        userMentioned: '35mm 雨夜极高反差冷暖美学 + 4 组防串戏核心锚点',
        lesson: '《蝴蝶》成败取决于全片只允许出现两处真正有温度的光：开篇漆黑长街里的鹅黄裙＋素白伞，以及结尾湿冷掌心里两瓶挂雾热牛奶。锁定坏路灯雨街、鹅黄裙白伞、暗红烫金「十六」请帖与玻璃瓶牛奶四组视觉锚点，16 镜原画才能一气呵成。',
      },
      {
        id: 'previs',
        step: '03',
        en: 'PREVIS / ANIMATIC',
        name: '动态预演',
        status: 'done',
        statusLabel: '已完成 · 78s动态预演',
        userMentioned: '当前验收节点 · 重点校验 2.6 秒纯黑留白呼吸感',
        lesson: '这版 78 秒 Animatic 的核心审片任务不是看炫技特效，而是验证三个生死节拍：① 镜 05「只有她是亮的」是否留足屏息空间；② 镜 09 白伞上翻后硬切 2.6 秒彻底纯黑黑屏，情绪下坠够不够深；③ 镜 16「还是温的」落款能否一刀戳中胸口。',
      },
      {
        id: 'prod',
        step: '04',
        en: 'PRODUCTION',
        name: '拍摄与镜头生成',
        status: 'active',
        statusLabel: '待开机 · Prompt已备妥',
        userMentioned: '16 镜图生视频 Prompt 与 3 组首尾帧组合已全部就绪',
        lesson: '开机试水建议先跑 4 条高光镜：04→05 倒影拉起独行、镜 09 单图升格白伞翻飞（后期硬切 2.6s 纯黑，严防 AI 自行补出落地画面）、13→14 平静合上红请帖、15→16 递牛奶到掌心热雾。四条定调稳住后再全量跑完 16 镜。',
      },
      {
        id: 'post',
        step: '05',
        en: 'POST-PRODUCTION',
        name: '后期与声音设计',
        status: 'pending',
        statusLabel: '待启动 · 拟音与配乐',
        userMentioned: '声音占 50% 情绪 · 暴雨拟音与 2.6 秒彻底抽空',
        lesson: '《蝴蝶》的声音纪律是“克制配乐＋高颗粒度雨夜拟音”。尤其镜 09 后那 2.6 秒必须连暴雨声一起彻底切黑归零，镜 10 红绿灯亮起时暴雨才毫无温度地重新涌回；随后伞骨掰正「咔哒」、合请帖「沙」、玻璃瓶轻碰「叮」，每一声都是刀锋。',
      },
      {
        id: 'delivery',
        step: '06',
        en: 'DELIVERY & SCREENING',
        name: '成品母版与放映',
        status: 'pending',
        statusLabel: '待启动 · AI母版交付',
        userMentioned: '当前已可推入放映厅检验 78s Animatic 预演版',
        lesson: '待第四阶段完成 16 镜 AI 流动镜头生成、第五阶段完成雨夜拟音与极稀疏钢琴/大提琴混音后，即可导出 16:9 完整电影母版，并作为《照常》微电影系列第 001 号正式成片交付放映。',
      },
    ],
    acts: [
      { num: 1, title: '黑雨夜', chapter: '01 · 雨夜', time: '0:00–0:16', emotion: '雨夜暂别', palette: ['#090d12', '#17222d', '#4a555e', '#d9c27a'], colorDesc: '墨黑＋湿冷暗青灰与坏掉的路灯残黄，屋檐下浮出第一点鹅黄与素白' },
      { num: 2, title: '唯一的亮', chapter: '02 · 唯一的光', time: '0:16–0:28', emotion: '独行微光', palette: ['#080c14', '#162030', '#e6cf7e', '#f7f5ee'], colorDesc: '压暗整条街道成浓重黑蓝，仅保留鹅黄裙摆、素白伞面与湿黑水洼里的柔和倒影' },
      { num: 3, title: '飞进黑里', chapter: '03 · 蝴蝶', time: '0:28–0:42', emotion: '骤裂留白', palette: ['#06080c', '#202b36', '#d8e6f2', '#ffffff'], colorDesc: '刺目惨白远光灯与过曝水雾瞬间撕裂雨幕，随后急坠入漆黑夜空与 2.6 秒纯黑死寂' },
      { num: 4, title: '照常', chapter: '04 · 照常', time: '0:42–0:55', emotion: '冷漠照常', palette: ['#0b1015', '#1b262d', '#b83b36', '#4a9e6d'], colorDesc: '抽干全部鹅黄暖色，只剩湿黑沥青、信号灯机械的冷红冷绿反光与失温素白湿伞' },
      { num: 5, title: '还是温的', chapter: '05 · 温热', time: '0:55–1:18', emotion: '掌心余温', palette: ['#121820', '#5e2324', '#c59d5f', '#f4ebd9'], colorDesc: '冷暗静室灰蓝底色压入暗红烫金请帖，最后两镜由两瓶热牛奶透出克制真实的暖白微光' },
    ],
    anchors: [
      { name: '漆黑坏路灯旧城雨街', role: '空间锚点', desc: '湿黑老街一排老旧钠灯，近处两盏漆黑熄灭，仅余远处昏暗残灯与路口冷硬跳变的红绿灯，建立「世界照常运转」的冷色调底盘。', img: './media/hudie/raw/01.jpg' },
      { name: '鹅黄棉麻裙与素白长柄伞', role: '人物与光点锚点', desc: '「她」的唯一视觉代指——温润鹅黄及膝棉麻裙、乌黑长发背影与竹节原木柄素白直伞，从屋檐撑开、雨街独行到翻折如蝶、被平静收好。', img: './media/hudie/raw/05.jpg' },
      { name: '暗红哑光烫金婚礼请帖「十六」', role: '时间与失去锚点', desc: '粗纹暗红特种纸请帖，暗金细楷烫印着「十六」日期，在冷暗木桌上被微湿的深炭灰袖口平静合上，无声交代原本将至的婚期。', img: './media/hudie/raw/13.jpg' },
      { name: '掌心两瓶挂雾玻璃瓶热牛奶', role: '体温闭环锚点', desc: '复古圆身透明玻璃瓶、素白瓶盖、瓶壁凝着细密温润白雾与淡淡暖气，在湿冷漆黑中泛起暖白微光，与开篇「只有她是亮的」完成闭环。', img: './media/hudie/raw/16.jpg' },
    ],
    soundCues: [
      { act: '第一幕 · 黑雨夜', foley: '倾盆雨声砸落路面与铁皮屋檐、白伞撑开清脆一声「啪」、鞋底踩水轻响', music: '镜 01–02 无音乐；镜 03 极低沉单个大提琴音轻贴在雨声下', note: '先建立黑雨夜的湿冷压迫感，再由伞开与低音引入微温' },
      { act: '第二幕 · 唯一的亮', foley: '雨打水洼沙沙声、雨丝击打绷紧伞面蓬蓬声、远处极低频轮胎压水暗鸣', music: '大提琴低音延续，钢琴稀疏落下两颗清澈单音，画面安静屏息', note: '越走到马路中间越安静，用克制放大即将袭来的骤变' },
      { act: '第三幕 · 飞进黑里', foley: '引擎高速逼近轰鸣、漫长刺耳湿路急刹声、伞布翻折「扑啦」一响', music: '镜 07 音乐瞬间截断；★ 镜 09 后连雨声一并抽空，留 2.6 秒绝对黑屏静音', note: '全片最沉一刀：用彻底归零接住「不肯再落回来了」' },
      { act: '第四幕 · 照常', foley: '2.6 秒死寂后暴雨毫无温度地重新涌回、红绿灯继电器轻响、匀速踩水、伞骨咔哒掰正与扣上搭扣', music: '镜 10–11 零配乐仅留冰冷雨声；镜 12 末尾极轻大提琴低音垫底', note: '不煽情不轰炸，让「世界照常」的冷与「收伞」的轻形成刀锋对置' },
      { act: '第五幕 · 还是温的', foley: '窗外隔窗闷沉雨声、硬质请帖轻合「沙」一声、湿雨衣微擦、玻璃瓶轻碰清脆一响「叮」', music: '镜 13 稀疏钢琴单音，合请帖时停顿；镜 16 尾声极轻带余温的单音悠长散去', note: '玻璃瓶轻碰一响点出余温，雨声渐远，余韵留给观众' },
    ],
    deliverables: [
      {
        name: '动态预演版 · Animatic v1.0',
        tag: 'Phase 3 已完成',
        status: 'live',
        spec: '1920 × 1080 · 16:9 · 30fps · 01:18 · H.264',
        desc: '由 16 张 35mm 雨夜高反差分镜原画、缓慢推拉运镜、极细宋体 189 字原著字幕与 2.6s 蝴蝶飞逝纯黑留白剪辑而成，可直接推入前台放映厅检验节奏。',
        action: 'screening',
      },
      {
        name: 'AI 流动电影版 · Phase 4–6',
        tag: '待开机 · 规划中',
        status: 'planned',
        spec: '1920 × 1080 · 16:9 · 24fps · ~01:20 · 雨夜拟音＋克制配乐',
        desc: '待第四阶段在 Seedance / 可灵完成 16 镜首尾帧流动生成，并铺设第五阶段暴雨、急刹、伞骨咔哒与玻璃瓶轻碰拟音混音后，交付正式电影母版。',
        action: 'prod',
      },
    ],
    previsNotes: '① 16 镜 35mm 雨夜高反差分镜做克制推拉微移，全片 78.0 秒；② 《照常》第 001 篇 189 字原文一字不差以极细宋体落入字幕；③ 镜 09 白伞上翻后硬切 2.6 秒彻底纯黑留白，验证情绪下坠与「红绿灯照常在变」的冷热对置。',
    featuredShots: [
      { name: '王炸首尾帧 ①：雨街倒影 → 漆黑长街唯一亮色', pair: '首帧 镜 04 → 尾帧 镜 05', tip: '低机位水洼倒影缓抬拉远，确立「整条街，只有她是亮的」核心骨架', num: '05' },
      { name: '核心留白 ②：白伞上翻鹅黄如蝶 → 2.6s 纯黑', pair: '单图升格 镜 09', tip: '低仰角升格慢动作，伞翻蝶扬瞬间直接后期硬切纯黑静音', num: '09' },
      { name: '王炸首尾帧 ③：暗室红请帖「十六」→ 轻手合上', pair: '首帧 镜 13 → 尾帧 镜 14', tip: '固定俯拍微湿双手极其平静地合平请帖，无声落刀「现在不数了」', num: '14' },
      { name: '王炸首尾帧 ④：暗处递来 → 掌心温热牛奶雾气', pair: '首帧 镜 15 → 尾帧 镜 16', tip: '从陌生人递出到湿冷掌心捧起挂雾热牛奶，完成首尾光源闭环', num: '16' },
    ],
    postChecklist: [
      ['rough', '粗剪（Rough Cut）— 搭完 5 幕 16 镜顺序与 78.0s 节奏框架'],
      ['animatic', '动态预演验收（Animatic Lock）— 验证 2.6s 蝴蝶飞逝纯黑留白与全篇呼吸'],
      ['sub', '极细宋体原著字幕与 SRT 母版定稿 — 189 字原著一字不差落位'],
      ['lock', '精剪锁画（Picture Lock）— 16 段 AI 流动镜头全部替换进时间线'],
      ['color', '统一调色（Color Grading）— 校准 5 幕冷雨暗青与两处暖光的极高反差'],
      ['foley', '雨夜拟音铺设（Foley）— 暴雨、撑伞、急刹、2.6s 绝对静音、伞骨咔哒、玻璃瓶轻碰'],
      ['mix', '克制配乐与终混（Score & Final Mix）— 极稀疏大提琴与钢琴单音收尾'],
    ],
    postDefaultChecks: { rough: true, animatic: true, sub: true, lock: false, color: false, foley: false, mix: false },
    shots,
    cues,
    srtEntries,
    scriptRaw,
  };
}

const yizhizhinian = buildYizhizhinian();
const hudie = buildHudie();

const filmData = {
  studio: {
    name: 'story',
    en: 'STORY · FILM LAB',
    tagline: '从一颗故事种子，到银幕亮起的完整制片管线',
  },
  defaultProjectId: 'yizhizhinian',
  projects: [yizhizhinian, hudie],
  // 向后兼容：顶层展开默认项目（一枝之年）全部字段
  ...yizhizhinian,
};

fs.writeFileSync(
  path.join(__dirname, 'film-data.js'),
  `// 由 site/build.js 自动生成，不要手改\nexport const filmData = ${JSON.stringify(filmData, null, 2)};\n`
);

console.log(`stories.js 已生成：${stories.length} 篇`);
console.log(
  `film-data.js 已生成：${filmData.projects.length} 个项目（` +
  filmData.projects.map(p => `${p.project.title} ${p.shots.length} 镜/${p.cues.length} cues/${p.srtEntries.length} 条字幕`).join('；') +
  '）'
);
