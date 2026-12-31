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

function buildShots(metaList, scriptMap, promptMap, mediaId, ver = '') {
  const qs = ver ? `?v=${ver}` : '';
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
      rawImg: `./media/${mediaId}/raw/${m.num}.jpg${qs}`,
      subImg: `./media/${mediaId}/sub/${m.num}.jpg${qs}`,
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

// ── 4. PROJECT #02：《蝴蝶》（《照常》第 001 篇，v2 完整首尾闭环 · 连续剧情版）──
function buildHudie() {
  const HUDIE_VER = '20261231v2';
  const qs = `?v=${HUDIE_VER}`;
  const scriptRaw = readIfExists(path.join(root, '蝴蝶-分镜脚本.md'));
  const promptRaw = readIfExists(path.join(root, 'storyboard/hudie/视频生成Prompt清单.md'));
  const srtRaw = readIfExists(path.join(__dirname, 'media/hudie/subtitles.srt'));

  const scriptShotMap = parseScriptShots(scriptRaw);
  const promptShotMap = parsePromptShots(promptRaw);
  const srtEntries = parseSrt(srtRaw);

  // 严格对齐 build_animatic_hudie.py 86.0s（01:26）时间轴（5 幕 18 镜 + 2.6s 彻底留白黑屏）
  const SHOT_META = [
    { num: '01', act: 1, title: '暖灯木桌共数请帖', start: 3.00, dur: 4.8, motion: '暖灯平稳微推', subtitle: '请帖上周刚印好，日期是下个月十六。', chapter: '01 · 下个月十六', pair: '首尾闭环首尾帧 · 01 → 16 同空间暖暗巨变' },
    { num: '02', act: 1, title: '玄关鹅黄裙回眸理发', start: 7.80, dur: 4.4, motion: '柔和侧移跟拍', subtitle: '她穿了件鹅黄色的裙子，伞是白的。', chapter: null, pair: null },
    { num: '03', act: 1, title: '夜雨骤至共躲旧檐', start: 12.20, dur: 4.6, motion: '固定极慢微推', subtitle: '夜很黑，路灯坏了两盏，雨把剩下的光也淋得很暗。', chapter: null, pair: null },

    { num: '04', act: 2, title: '檐下指路对面暖店', start: 16.80, dur: 4.6, motion: '过肩纵深移焦', subtitle: '她说去对面买两瓶热牛奶，让我在屋檐下等。', chapter: '02 · 屋檐下', pair: null },
    { num: '05', act: 2, title: '撑开白伞回头浅笑', start: 21.40, dur: 3.6, motion: '浅景深平稳微推', subtitle: '整条街，', chapter: null, pair: '首尾帧 · 05 → 06 撑伞入夜' },
    { num: '06', act: 2, title: '漆黑斑马线唯一亮色', start: 25.00, dur: 4.6, motion: '主观极缓拉远', subtitle: '只有她是亮的。', chapter: null, pair: '首尾帧 · 05 → 06 撑伞入夜' },
    { num: '07', act: 2, title: '提着热奶重踏马路中央', start: 29.60, dur: 4.2, motion: '平稳侧移跟拍', subtitle: '她走到马路中间。', chapter: null, pair: null },

    { num: '08', act: 3, title: '黑暗拐角车灯骤冲', start: 33.80, dur: 3.8, motion: '手持急促推近', subtitle: '一道车灯从黑里冲出来，很快，比她还亮。', chapter: '03 · 蝴蝶', pair: null },
    { num: '09', act: 3, title: '檐下骤僵扑出半步', start: 37.60, dur: 2.4, motion: '短促手持急拉', subtitle: '（无字幕 · 2.4 秒纯反应镜头）', chapter: null, pair: null },
    { num: '10', act: 3, title: '雨夜急刹惨白水痕', start: 40.00, dur: 3.4, motion: '低机位高速横扫', subtitle: '刹车声没能停在她前面。', chapter: null, pair: null },
    { num: '11', act: 3, title: '白伞上翻鹅黄如蝶', start: 43.40, dur: 5.2, motion: '低仰角升格切黑', subtitle: '伞向上一翻，那一点亮跟着轻了一下，像一只蝴蝶，飞进黑里，', chapter: null, pair: '高光升格 · 11 接 2.6s 纯黑留白' },

    { num: '12', act: 4, title: '雨夜红绿灯照常变绿', start: 51.20, dur: 4.2, motion: '绝对静止仰拍', subtitle: '红绿灯照常在变，雨没有停。', chapter: '04 · 照常', pair: null },
    { num: '13', act: 4, title: '淋雨走向倒地白伞', start: 55.40, dur: 3.6, motion: '低机位缓推跟拍', subtitle: '我走过去，', chapter: null, pair: null },
    { num: '14', act: 4, title: '蹲身平静收好白伞', start: 59.00, dur: 4.4, motion: '固定浅景深特写', subtitle: '把伞捡起来，收好。', chapter: null, pair: null },
    { num: '15', act: 4, title: '街头有人塞来两瓶热奶', start: 63.40, dur: 4.4, motion: '暗部平稳近景', subtitle: '那两瓶牛奶，后来有人塞到我手里。', chapter: null, pair: '首尾帧 · 15 → 18 掌心温热' },

    { num: '16', act: 5, title: '暗室归家伞奶置请帖旁', start: 67.80, dur: 5.0, motion: '同构固定微推', subtitle: '我原本每天都数一遍。', chapter: '05 · 温热', pair: '首尾闭环 · 01 → 16 & 16 → 17' },
    { num: '17', act: 5, title: '暗光轻手合上请帖十六', start: 72.80, dur: 3.6, motion: '固定俯拍特写', subtitle: '现在不数了。', chapter: null, pair: '首尾帧 · 16 → 17 归家合请帖' },
    { num: '18', act: 5, title: '暗夜掌心捧住温热牛奶', start: 76.40, dur: 5.0, motion: '极慢微推定格', subtitle: '还是温的。', chapter: null, pair: '首尾帧 · 15 → 18 掌心温热' },
  ];

  const shots = buildShots(SHOT_META, scriptShotMap, promptShotMap, 'hudie', HUDIE_VER);
  const cues = buildCues(shots, [
    {
      afterNum: '11',
      tc: 48.60,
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
      logline: '暖灯木桌前一起数着下个月十六的婚礼请帖，出门遇大雨共躲骑楼屋檐；她撑着白伞穿过漆黑斑马线去对面亮灯小店买两瓶热牛奶，在提着牛奶走回马路中央的那一刻被车灯吞没，伞翻进黑夜如蝴蝶不再落下；红绿灯照常变绿，他收好白伞、在街头接过温热的牛奶回到熄灯的同一个家，轻轻合上那叠请帖。',
      flower: '鹅黄棉麻裙 + 素白长柄伞 + 暗红请帖「十六」 + 两瓶温热玻璃瓶牛奶',
      perspective: '连续剧情叙事 · 自然侧脸与逆光神态互动（先立住暖灯小家与烟火气，再落冷雨夜形成极致冷暖反差，全程零哭嚎零血腥）',
      durationAnimatic: '01:26',
      durationTarget: '01:30',
      aspect: '16:9',
      endingCard: '天塌下来的那天，红绿灯照常在变。',
      videoUrl: `./media/hudie/animatic-web.mp4${qs}`,
      videoVariants: [
        { id: 'animatic', label: '动态预演 · Animatic v2', url: `./media/hudie/animatic-web.mp4${qs}` },
      ],
      posterUrl: `./media/hudie/poster.jpg${qs}`,
      srtUrl: `./media/hudie/subtitles.srt${qs}`,
      rules: [
        { title: '首尾同一个家空间闭环', desc: '镜 01 暖灯木桌与镜 16 熄灯暗室严格同构——同一张木餐桌、同一扇窗与同一叠暗红烫金请帖「十六」，暖琥珀光抽干成灰蓝雨光，空间本身替人物说出全部失去。' },
        { title: '物理因果与时空严丝合缝', desc: '镜 04 檐下指向对面暖灯便利店 → 镜 07 买好两瓶热奶提袋返程走到马路中央 → 镜 15 仍在雨夜街头当场递来温热牛奶 → 镜 16 归家将湿白伞与热奶置请帖旁，杜绝一切跳戏与凭空出现。' },
        { title: '先暖后冷的情感势能与正反打', desc: '允许自然侧脸笑意、玄关理发微光与檐下回眸互动，再以镜 08 远光压迫反打镜 09 2.4s 无字幕骤僵反应，彻底告别静态背影 PPT，让观众先替他们欢喜一秒再被一刀割中。' },
        { title: '严守《照常》克制红线', desc: '零撞击血腥、零眼泪哭嚎，镜 11 白伞上翻如蝶后硬切 2.6 秒彻底纯黑静音，全部情绪压进淋雨掰正伞骨的动作、冷绿信号灯与暗夜掌心两瓶牛奶的余温里。' },
      ],
    },
    pipeline: [
      {
        id: 'dev',
        step: '01',
        en: 'DEVELOPMENT',
        name: '文学开发',
        status: 'done',
        statusLabel: '已完成 · 5幕18镜连续剧本',
        userMentioned: '改编自《照常》第 001 篇《蝴蝶》（v2 首尾闭环连续剧情版）',
        lesson: 'v2 剧本彻底告别逐句配图 PPT：先用暖灯木桌共数请帖「十六」与玄关理发建立烟火气，再把对面便利店买热奶、提袋返程、街头塞奶与归家暗室闭环焊成一条无断层的电影时空因果链，原著 189 字自然落入字幕。',
      },
      {
        id: 'preprod',
        step: '02',
        en: 'PRE-PRODUCTION',
        name: '美术定调与分镜',
        status: 'done',
        statusLabel: '已完成 · 18镜连戏原画',
        userMentioned: '暖灯烟火 → 冷雨高反差 → 暗室余温 + 4 组连戏视觉锚点',
        lesson: 'v2 全套 18 镜原画严格锁定同一对男女主角、同一张原木餐桌（镜 01 暖灯 ↔ 镜 16 熄灯严格同构）、同一条带对面暖灯便利店的老街路口，以及两瓶挂雾玻璃瓶热牛奶，先立住自然侧脸互动的温度，再让冷雨夜一刀切下。',
      },
      {
        id: 'previs',
        step: '03',
        en: 'PREVIS / ANIMATIC',
        name: '动态预演',
        status: 'done',
        statusLabel: '已完成 · 86s动态预演 v2',
        userMentioned: '当前验收节点 · 校验正反打骤僵与 2.6s 纯黑留白呼吸',
        lesson: '这版 86 秒（01:26）v2 动态预演重点检验四处生死节拍：① 镜 01–03 暖室到骤雨的冷暖落差；② 镜 08 远光冲出接镜 09 2.4 秒无字幕骤僵反打的窒息感；③ 镜 11 翻伞后硬切 2.6 秒彻底纯黑静音；④ 镜 16 回到同构熄灯木桌与镜 18「还是温的」终极闭环。',
      },
      {
        id: 'prod',
        step: '04',
        en: 'PRODUCTION',
        name: '拍摄与镜头生成',
        status: 'active',
        statusLabel: '待开机 · 18镜Prompt已备妥',
        userMentioned: '18 镜图生视频 Prompt 与 4 组王炸首尾帧已全量就绪',
        lesson: '开机试水优先跑 4 组首尾帧 + 1 条高光单图：01→16 首尾同空间暖暗巨变、05→06 撑伞回眸步入漆黑斑马线、16→17 暗光轻手合请帖、15→18 街头接奶到暗夜捧温，再配镜 11 单图升格硬切 2.6s 纯黑静音。',
      },
      {
        id: 'post',
        step: '05',
        en: 'POST-PRODUCTION',
        name: '后期与声音设计',
        status: 'pending',
        statusLabel: '待启动 · 拟音与配乐',
        userMentioned: '声音占 50% 情绪 · 暖室翻纸、骤僵留白与 2.6s 彻底抽空',
        lesson: 'v2 的声音弧线与光影同步呼吸：开场暖室纸页轻翻与稀疏毛毡钢琴，镜 03 暴雨骤砸，镜 08–09 截断配乐仅留吸气与急刹前奏，镜 11 翻伞「扑啦」后连雨声归零 2.6 秒；红绿灯继电器轻响、伞骨「咔哒」、玻璃瓶「叮」与合请帖「沙」步步收紧。',
      },
      {
        id: 'delivery',
        step: '06',
        en: 'DELIVERY & SCREENING',
        name: '成品母版与放映',
        status: 'pending',
        statusLabel: '待启动 · AI母版交付',
        userMentioned: '当前已可推入放映厅检验 86s Animatic v2 连续剧情版',
        lesson: '待第四阶段完成 18 镜 AI 流动镜头生成、第五阶段完成暖室/雨夜高颗粒度拟音与极稀疏钢琴大提琴终混后，即可导出 16:9 完整电影母版，作为《照常》微电影系列第 001 号正式交付放映。',
      },
    ],
    acts: [
      { num: 1, title: '下个月十六', chapter: '01 · 下个月十六', time: '0:00–0:17', emotion: '暖室与骤雨', palette: ['#c47d3b', '#8d362d', '#e8cf7a', '#16212c'], colorDesc: '暖琥珀家灯 + 暗红请帖 + 鹅黄棉麻裙，镜 03 骤转湿冷暗青雨夜' },
      { num: 2, title: '屋檐下', chapter: '02 · 屋檐下', time: '0:17–0:34', emotion: '独行微光', palette: ['#0c121a', '#1a2735', '#e4b863', '#f5f1e4'], colorDesc: '湿黑旧骑楼 + 对面米黄暖店 + 漆黑斑马线上唯一鹅黄白伞' },
      { num: 3, title: '飞进黑里', chapter: '03 · 蝴蝶', time: '0:34–0:51', emotion: '骤裂留白', palette: ['#06080c', '#202b36', '#d8e6f2', '#ffffff'], colorDesc: '惨白远光撕裂雨夜 + 骤僵反打 + 白伞化蝶 + 2.6s 纯黑' },
      { num: 4, title: '照常', chapter: '04 · 照常', time: '0:51–1:08', emotion: '冷漠照常', palette: ['#0b1015', '#1b262d', '#b83b36', '#4a9e6d'], colorDesc: '机械冷绿信号灯 + 湿透收伞 + 街头温热牛奶' },
      { num: 5, title: '还是温的', chapter: '05 · 温热', time: '1:08–1:26', emotion: '暗室余温', palette: ['#121820', '#5e2324', '#c59d5f', '#f4ebd9'], colorDesc: '熄灯冷蓝暗室 + 同构木桌合请帖 + 掌心最后体温' },
    ],
    anchors: [
      { name: '暖灯小家木桌与男女主角', role: '首尾闭环与人物锚点', desc: '小公寓暖黄吊灯下的原木餐桌与临窗机位，锁死两人的侧脸形象、鹅黄棉麻裙与深炭灰风衣，先立住共数请帖「十六」的松弛暖意。', img: `./media/hudie/raw/01.jpg${qs}` },
      { name: '雨夜老街十字路口与对面暖灯便利店', role: '地理因果空间锚点', desc: '湿黑骑楼旧屋檐、近处熄灭两盏的老路灯、双向湿黑柏油马路白色斑马线，正对面亮着一方米黄暖窗的小便利店，完整撑起过街买热奶与提袋返程的物理轴线。', img: `./media/hudie/raw/06.jpg${qs}` },
      { name: '熄灯暗室首尾同构与「十六」请帖', role: '时空反刺锚点', desc: '与镜 01 分毫不差的同一张原木餐桌与窗框，暖灯彻底熄灭沉入灰蓝冷暗，收好的湿白伞靠在桌沿渗水，两瓶热牛奶静静立在暗红烫金请帖「十六」旁。', img: `./media/hudie/raw/16.jpg${qs}` },
      { name: '掌心两瓶挂雾玻璃瓶热牛奶', role: '体温闭环锚点', desc: '复古圆身透明玻璃瓶、素白瓶盖、瓶壁凝着细密白雾与极淡暖气，贯穿镜 07 提袋返程、镜 15 街头当场递来与镜 18 深暗掌心捧温，完成全片最后一点暖意闭环。', img: `./media/hudie/raw/18.jpg${qs}` },
    ],
    soundCues: [
      { act: '第一幕 · 下个月十六', foley: '温暖室内底噪、暗红请帖轻翻「沙沙」声、玄关门锁与布料轻擦；镜 03 倾盆暴雨瞬间砸打骑楼铁皮', music: '镜 01–02 温润稀疏的毛毡钢琴单音；镜 03 骤雨落下钢琴悄然隐退', note: '先用暖室翻纸与柔光钢琴立住亲密烟火气，再一刀落入冷雨' },
      { act: '第二幕 · 屋檐下', foley: '檐口滴水清响、白伞「啪」地撑开、雨打伞面蓬蓬声、镜 07 提袋与玻璃瓶轻碰微响、远处低频轮胎压水暗鸣', music: '镜 04 大提琴极低沉单音托底；镜 05–06 稀疏清澈钢琴高音落下，屏息收静', note: '明确过街与提奶返程节奏，越近马路中央越安静' },
      { act: '第三幕 · 飞进黑里', foley: '引擎高速嘶鸣、镜 09 极陡吸气声、漫长刺耳湿路抱死急刹、镜 11 伞布外翻「扑啦」一响', music: '镜 08 音乐瞬间截断；镜 09 2.4s 无字幕纯反应留白；★ 镜 11 后连雨声彻底归零 2.6 秒纯黑静音', note: '正反打骤僵 + 2.6 秒彻底归零，接住「不肯再落回来了」' },
      { act: '第四幕 · 照常', foley: '2.6 秒死寂后冰冷暴雨毫无温度涌回、红绿灯继电器轻响、匀速踩水、伞骨一根根掰正「咔哒」与扣好搭扣、镜 15 街头两瓶玻璃瓶轻碰「叮」', music: '镜 12–13 零配乐仅留机械冷雨；镜 14 末尾极低沉大提琴单音缓缓垫底', note: '世界照常运转的冷与街头当场接过热奶的轻响形成刀锋对置' },
      { act: '第五幕 · 还是温的', foley: '暗室隔窗闷沉雨声、湿白伞滴落木地板一声「嗒」、镜 17 硬质请帖轻合「沙」一声、尾声雨声渐远', music: '镜 16 极稀疏毛毡钢琴单音呼应开场；镜 17 合帖停顿；镜 18 最后一个带余温的单音悠长散去', note: '声音与画面共同回到镜 01 的暗面，余温留给观众掌心' },
    ],
    deliverables: [
      {
        name: '动态预演版 · Animatic v2.0（连续剧情闭环版）',
        tag: 'Phase 3 已完成',
        status: 'live',
        spec: '1920 × 1080 · 16:9 · 30fps · 01:26 · H.264',
        desc: '由 18 张 35mm 连戏分镜原画、首尾同构暖暗空间、镜 09 2.4s 无字幕骤僵反应镜与镜 11 后 2.6s 蝴蝶飞逝纯黑留白剪辑而成，可直接推入前台放映厅检验连续叙事节奏。',
        action: 'screening',
      },
      {
        name: 'AI 流动电影版 · Phase 4–6',
        tag: '待开机 · 规划中',
        status: 'planned',
        spec: '1920 × 1080 · 16:9 · 24fps · ~01:30 · 雨夜拟音＋克制配乐',
        desc: '待第四阶段在 Seedance / 可灵完成 18 镜（含 4 组首尾帧）流动生成，并铺设第五阶段暖室翻纸、暴雨、急刹、伞骨咔哒与玻璃瓶轻碰拟音混音后，交付正式电影母版。',
        action: 'prod',
      },
    ],
    previsNotes: '① 5 幕 18 镜 35mm 连续剧情分镜全长 86.0 秒（01:26），先立暖灯小家与烟火气再落冷雨高反差；② 镜 04→07→15→16 打通热牛奶完整物理因果，镜 01↔16 严格同构完成首尾空间闭环；③ 镜 09 留出 2.4 秒无字幕骤僵反打，镜 11 白伞上翻后硬切 2.6 秒彻底纯黑静音，验证全片情绪爆破与「红绿灯照常在变」的冷热对置。',
    featuredShots: [
      { name: '首尾同空间暖暗巨变：暖灯数帖 → 熄灯归家', pair: '首帧 镜 01 → 尾帧 镜 16', tip: '同一张原木餐桌与「十六」请帖的暖暗镜像对照，全片最强情绪闭环', num: '01' },
      { name: '撑伞入夜・唯一的光：回眸浅笑 → 漆黑斑马线', pair: '首帧 镜 05 → 尾帧 镜 06', tip: '檐口逆光温柔回眸平稳后拉成漆黑长街全景，立住「整条街，只有她是亮的」', num: '06' },
      { name: '归家合请帖・现在不数了：暗室置奶 → 轻手合帖', pair: '首帧 镜 16 → 尾帧 镜 17', tip: '暗冷静室俯拍微红湿手平稳合拢暗红请帖，无声落刀盖住「十六」', num: '17' },
      { name: '掌心温热・还是温的：街头递奶 → 暗夜捧温', pair: '首帧 镜 15 → 尾帧 镜 18', tip: '从雨夜街头当场递来两瓶挂雾热牛奶过渡到暗室掌心捧住最后一点体温', num: '18' },
    ],
    postChecklist: [
      ['rough', '粗剪（Rough Cut）— 搭完 5 幕 18 镜连续剧情顺序与 86.0s 节奏框架'],
      ['animatic', '动态预演验收（Animatic v2 Lock）— 验证镜 09 2.4s 骤僵反打与 2.6s 蝴蝶飞逝纯黑留白'],
      ['sub', '极细宋体原著字幕与 SRT 母版定稿 — 189 字原著自然嵌入 18 镜连续时空'],
      ['lock', '精剪锁画（Picture Lock）— 18 段 AI 流动镜头（含 4 组首尾帧）全部替换进时间线'],
      ['color', '统一调色（Color Grading）— 校准暖琥珀家灯、对面暖店、惨白远光与暗室冷蓝五段色彩弧线'],
      ['foley', '暖室与雨夜拟音铺设（Foley）— 翻请帖、暴雨、撑伞、急刹、2.6s 绝对静音、伞骨咔哒、玻璃瓶轻碰'],
      ['mix', '克制配乐与终混（Score & Final Mix）— 稀疏毛毡钢琴与低沉大提琴首尾呼应收尾'],
    ],
    postDefaultChecks: { rough: true, animatic: true, sub: true, lock: false, color: false, foley: false, mix: false },
    shots,
    cues,
    srtEntries,
    scriptRaw,
  };
}

const yizhizhinian = buildYizhizhinian();
// 保留旧剪辑，HUDIE_VERSION 可切回对应的镜表和片源。
const hudieVersion = process.env.HUDIE_VERSION || 'v5';
if (!['v2', 'v3', 'v4', 'v5'].includes(hudieVersion)) throw new Error('未知的《蝴蝶》剪辑版本');
const hudie = hudieVersion === 'v2' ? buildHudie() : require('./hudie-' + (hudieVersion === 'v5' ? 'v4' : hudieVersion))(
  readIfExists(path.join(root, 'storyboard/hudie', hudieVersion, '蝴蝶-有声分镜预演.md')), hudieVersion
);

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
