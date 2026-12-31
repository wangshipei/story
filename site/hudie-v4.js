// 《蝴蝶》有声分镜预演。剪辑、镜表和字幕使用同一份时间轴。
const timeline = require('../scripts/hudie-v4/timeline.json');
const tc = t => new Date(t * 1000).toISOString().slice(14,19);

module.exports = function buildHudieV4(scriptRaw, revision = 'v4') {
  const seated = revision === 'v5';
  const replacements = seated ? require('../scripts/hudie-v5/shots.json') : [];
  const media = file => `./media/hudie/${revision}/${file}?v=20261231${revision}`;
  const board = timeline.shots.map(s => ({...s, ...replacements.find(r => r.id === s.id)}));
  const acts = [
    ['等我', '00:00 – 00:17', '檐下', '亲近', '深青的雨里留住皮肤和裙摆的暖色。', ['#152529','#314846','#997953','#ead09c']],
    ['蝴蝶', '00:17 – 00:34', '马路中间', '骤变', '从店里的水光切回伞下，车灯越过她。', ['#36241b','#af8554','#263538','#f2f1e1']],
    ['照常', '00:34 – 00:50', '水洼', '迟滞', '同一片积水，从红色变成绿色。', ['#151b20','#803533','#406657','#86948d']],
    ['还是温的', '00:50 – 01:11', seated ? '手背' : '掌心', '余温', '窗光照着她的侧脸。切回屋檐，伞下那点暖光留在街对面。', ['#5d2820','#bd915b','#4a5658','#141819']],
  ].map(([title,time,chapter,emotion,colorDesc,palette], i) =>
    ({ num:i + 1, title, time, chapter, emotion, colorDesc, palette }));
  let time = 0;
  const shots = board.map(({ id:num, duration:dur, act, title, camera, visual, audioScript, prompt, src }) => {
    const start = time;
    time += dur;
    const lines = timeline.cues.filter(c => c.start >= start && c.start < time);
    return {
      num, act, title, start, dur, camera, visual, audioScript, motion:camera,
      chapter:acts[act-1].title, subtitle:lines.map(c => c.text).join(' '),
      mode:src === 'black' ? '剪辑生成' : '单帧参考',
      prompt:src === 'black' ? prompt : prompt + ' Match the supplied frame, preserve faces and wardrobe. One continuous take, 24fps. Location sound only. No music, speech or text.',
      rawImg:media(`raw/${num}.jpg`), subImg:media(`sub/${num}.jpg`),
    };
  });
  if (time !== 71) throw new Error('《蝴蝶》镜表与71 秒混音长度不一致');
  const timestamp = sec => new Date(Math.round(Math.round(sec * 24) * 1000 / 24)).toISOString().slice(11,23).replace('.',',');
  const srtEntries = timeline.cues.map(({start,end,text}, i) =>
    ({ index:i+1, start:timestamp(start), end:timestamp(end), text }));
  return {
    project: {
      id:'hudie', revision, title:'蝴蝶', code:'PROJECT #02', stageBadge:'Phase 3 · 已完成',
      sourceStoryNum:'001', altTitles:['整条街，只有她是亮的', '还是温的'],
      logline:'她让他在檐下等。雨里，有人替她把两瓶热牛奶送到了。',
      flower:'一把白伞、一叠请帖、两瓶热牛奶',
      perspective:'镜三和镜十八站在同一处屋檐下。第一次她回头，第二次街灯还亮着。',
      durationAnimatic:'01:11', durationTarget:'01:11', aspect:'2.39:1',
      endingCard:'整条街，只有她是亮的。', variantLabel:'字幕', screeningLabel:'有声分镜预演',
      videoUrl:media('sub.mp4'), posterUrl:media('poster.jpg'), srtUrl:media('subtitles.srt'),
      videoVariants:[
        {id:'sub', label:'中文字幕', url:media('sub.mp4')},
        {id:'clean', label:'无字幕', url:media('clean.mp4')},
      ],
      rules:[
        {title:'手',desc:seated ? '她的手覆上来。切回街上，有人按着他的手腕，把他的手搭在两瓶牛奶上。' : '第一次她捂着他，最后他把一瓶奶递向身边。'},
        {title:'街',desc:'店在对面。她还在去的路上，两瓶奶留在店员手里。'},
        {title:'光',desc:'车灯扫过他的眼睛，切到白伞。撞击留在画外。'},
        {title:'声音',desc:seated ? '玻璃轻轻碰一下。回到屋檐，琴声停在雨里。' : '檐下的琴声只在家里重现。最后一瓶递出去，音乐停在雨里。'},
      ],
    },
    acts, shots, srtEntries,
    scriptRaw:scriptRaw || shots.map(s => `${tc(s.start)}　${s.num}　${s.title}　${s.camera}\n${s.visual}\n${s.audioScript}${s.subtitle ? '\n' + s.subtitle : ''}`).join('\n\n'),
    cues:shots.map(s => ({num:s.num, title:s.title, sub:s.subtitle || s.visual, tc:s.start})),
    pipeline:[
      ['dev','DEVELOPMENT','文学开发','done','四幕','改编自《照常》001','请帖留到收好伞以后。她的手刚覆上来，镜头就回到街边。'],
      ['preprod','PRE-PRODUCTION','美术与分镜','done','19 镜','雨夜街口',seated ? '她捂住他的手，后来又盖住他数请帖的手。回到雨里，是另一只手按住他的手腕。' : '三次手部动作连在一起。檐下暖手、数请帖、递牛奶。'],
      ['previs','ANIMATIC','有声分镜预演','done','已完成 · 01:11','24 fps · 2.39:1','先看无字幕版，检查白伞的去向和两瓶牛奶的来处。'],
      ['prod','PRODUCTION','镜头制作','pending','未启动','表演与动作',seated ? '他坐在路边，视线始终停在事发的地方。最后两秒在剪辑中切黑。' : '重点试拍她松手的速度和他递出牛奶后停住的那一刻。最后两秒在剪辑中切黑。'],
      ['post','POST','后期制作','pending','未启动','环境声与拟音','用雨声的远近交代空间。琴声在最后一次回到屋檐前停住。'],
      ['delivery','DELIVERY','交付与放映','pending','未启动','双版本','预演有字幕与无字幕两版，放映时可切换。'],
    ].map(([id,en,name,status,statusLabel,userMentioned,lesson], i) =>
      ({id, step:'0'+(i+1), en, name, status, statusLabel, userMentioned, lesson})),
    anchors:[0,2,13,17].map(i => {
      const s = shots[i];
      return {name:s.title, role:s.camera, desc:s.visual, img:s.rawImg};
    }),
    soundNote:'原创配乐《等我》。钢琴与低弦只出现两次。回到镜三的机位，听雨。',
    soundCues:[
      ['屋檐雨声、袖口、开伞','弱音钢琴与低弦','雨打上伞面，距离变近。'],
      ['玻璃、水声、刹车、伞布','无','车从画外来。'],
      ['雨滴、脚步、湿伞、搭扣','无','让扣带的轻响落在近处。'],
      ['翻纸、玻璃瓶、雨声','琴声重现，64 秒停',seated ? '两只玻璃瓶在他膝上挨着，只碰响一次。' : '他把手伸出去，雨还在原来的地方。'],
    ].map(([foley,music,note], i) => ({act:acts[i].title, foley, music, note})),
    deliverables:[
      {name:'有声分镜预演',tag:'中文字幕 / 无字幕',status:'live',spec:'1920 × 804 · 24 fps · 01:11 · H.264 / AAC',desc:'十八幅画面与两秒黑场，六句字幕。',action:'screening'},
      {name:'动态短片',tag:'待拍摄',status:'planned',spec:'2.39:1 · 24 fps',desc:'以预演为参考，完成角色表演、空间连续性和声音复核。',action:'prod'},
    ],
    previsNotes:'对照 00:08 和 01:04 的同一个机位。她回头的地方空着。最后一句字幕在空镜上出现，随后切黑两秒。',
    postChecklist:[['rough','四幕剪辑'],['sub','六句中文字幕'],['foley','环境声与拟音'],['lock','动态镜头定剪'],['mix','终混']],
    postDefaultChecks:{rough:true,sub:true,foley:true,lock:false,mix:false},
  };
};
