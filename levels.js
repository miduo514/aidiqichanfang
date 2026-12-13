/* 第七产房 — 八层关卡数据与剧本
   机制开关：
   blood   血迹遮挡（鼠标擦）
   traps   地板陷阱（踩上跳脸）
   fakeWin 假通关：门消失、生成新门、怪物加速追击
   gaze    凝视：灯照住它就冻结，一移开就狂奔
   blind   静默：它瞎了，只靠声音；你停下它就找不到你
   shrinking 光会随时间缩小
   blink   瞬移
   echoSteps 你每走一步，半秒后有人替你走一步
   meta    假系统弹窗
*/

window.LEVELS = [
  {
    obj: 'collect', name: '产房走廊', cols: 25, rows: 17, zoom: 1.14, relics: 6,
    count: 1, speed: 166, lightR: 680, spawnAfter: 2, echoSteps: true,
    notes: ['l1a', 'l1b'],
    pa: ['请家属到护士站办理手续。', '第七产房，请保持安静。'],
    open: [
      '凌晨 3:17。',
      '第七产房的灯还亮着。',
      '护士站的登记簿摊开着，最后一页写着：',
      '<span class="dimtext">产妇：无　胎儿：已足月</span>',
      '签字栏里是一个还没干透的手印。',
      '手印比你的手，小很多。',
      '走廊尽头有人在数数。',
      '数到六的时候，它开始数你。',
      '<span class="red">找回六件祭品。别让它听见你。</span>'
    ],
    close: [
      '你把手里的东西拼在一起。',
      '眼睛、舌头、手指、心脏、牙齿、胎盘。',
      '它们拼不成一个人。',
      '可你认得其中一颗牙上的小缺口。'
    ]
  },
  {
    obj: 'valves', name: '渗血的墙', cols: 23, rows: 17, zoom: 1.16,
    count: 1, speed: 184, lightR: 640, blood: true, echoSteps: true, valves: 3, relics: 0,
    notes: ['l2a'],
    pa: ['请勿擦拭墙面。血迹属于医院财产。', '本院自 2019 年起不再接收产科急诊。'],
    open: [
      '第二天。',
      '墙开始渗血。不是从裂缝里，是从瓷砖的釉里。',
      '你擦掉一块，另外三块就湿了。',
      '走廊说：你不该记得这么多。',
      '<span class="red">墙上有三个阀门在渗。按住 E 关掉它们。</span>'
    ],
    close: [
      '血停了。',
      '袋子里那颗"心脏"是一只塑料听诊器。',
      '上面用圆珠笔写了三个字：给爸爸。'
    ]
  },
  {
    obj: 'pads', name: '会呼吸的地板', cols: 25, rows: 19, zoom: 1.14, relics: 7,
    count: 1, speed: 196, lightR: 620, blood: true, traps: 14, echoSteps: true,
    relics: 0, pads: 4,
    notes: ['l3a'],
    pa: ['三楼以下已封闭。请勿乘坐电梯。', '有人吗？有人吗？有人吗？'],
    open: [
      '第三层的地板是软的。',
      '踩下去会有回声——比你踩的晚了半秒。',
      '那不是回声。',
      '<span class="red">有些地板会张开。踩上去之前，先听。</span>'
    ],
    close: [
      '你听见有人在数你的步子。',
      '数到第七步时，它改数心跳。',
      '你的心跳，有四拍是别人的。'
    ]
  },
  {
    obj: 'door', name: '它说你过关了', cols: 23, rows: 17, zoom: 1.16, relics: 6,
    count: 2, speed: 200, lightR: 620, blood: true, traps: 10, doorTrap: true,
    notes: ['l4a'],
    pa: ['恭喜通关。', '请注意：本层没有出口。'],
    open: [
      '这一层很安静。',
      '安静得像有人替你屏住了呼吸。',
      '门就在前面。太近了。'
    ],
    close: [
      '门是真的。',
      '门后面的东西不是。'
    ]
  },
  {
    obj: 'push', name: '把它送回去', cols: 27, rows: 19, zoom: 1.14, relics: 7,
    count: 1, speed: 190, lightR: 600, blood: true, traps: 12, relics: 0, pushNeed: 2.6,
    notes: ['l5a'],
    pa: ['请勿长时间注视患者。', '它有礼貌。它会等你先眨眼。'],
    open: [
      '走廊尽头站着一个人。',
      '他跟你穿一样的鞋，一瘸一拐的方式也一样。',
      '他没有脸，但他在笑。',
      '<span class="red">用灯照住它，它就会往后退。把它逼进产房的门里。</span>'
    ],
    close: [
      '它退进了门里，像退进一面镜子。',
      '你摸自己的脸，摸到的是它的。'
    ]
  },
  {
    obj: 'stealth', name: '别出声', cols: 25, rows: 17, zoom: 1.18, relics: 7,
    count: 2, speed: 210, lightR: 600, blood: true, traps: 12, blind: true, meta: true,
    relics: 0, scans: 3,
    notes: ['l6a', 'l6b'],
    pa: ['系统：正在扫描走廊。请保持静止。', '系统：检测到呼吸。'],
    open: [
      '这一层没有墙纸，只有界面。',
      '天花板上印着一行小字：<span class="dimtext">玩家精神值 12%</span>',
      '那东西的眼睛被摘掉了，只剩两个洞。',
      '<span class="red">它看不见你。它只听得见。</span>'
    ],
    close: [
      '系统：本层已完成。',
      '系统：请勿在通关后回头。',
      '你回头了。'
    ]
  },
  {
    obj: 'escape', name: '没有灯', cols: 21, rows: 15, zoom: 1.28, relics: 6,
    count: 1, speed: 232, lightR: 420, blood: true, traps: 8, blink: true, dark: true,
    relics: 0,
    shrinking: 1, echoSteps: true,
    notes: ['l7a'],
    pa: ['备用电源将在三分钟后耗尽。', '三分钟，是它走完这条走廊需要的时间。'],
    open: [
      '灯坏了。',
      '你只能听见它。',
      '它也知道你只能听见它。',
      '<span class="red">光在缩小。别停。</span>'
    ],
    close: [
      '你摸到门把手的时候，手是湿的。',
      '不是血。',
      '是有人刚刚握过。'
    ]
  },
  {
    obj: 'final', name: '最后一次', cols: 15, rows: 11, zoom: 1.3, relics: 0,
    count: 0, speed: 0, lightR: 700, final: true,
    open: [
      '最后一层没有怪物。',
      '只有一间产房、一盏灯、和一张空着的床。',
      '床上放着七样东西。你手里有六样。',
      '第七样，是你自己。'
    ],
    close: []
  }
];

/* 可拾取的病历 / 纸条：只有拿起来才看得到，不拿也能通关 */
window.NOTES = {
  l1a: '住院部 7 楼 · 2019 年 11 月 3 日<br>03:17　产房第七间　产妇大出血　胎儿……<br><span class="dimtext">（此处被撕掉）</span>',
  l1b: '值班表：陈默，麻醉科，夜班。<br>备注：家属不得进入产房。',
  l2a: '小满，4 岁。<br>最爱：红色小雨靴。<br>怕黑。怕打雷。怕爸爸值班不回家。',
  l3a: '心理科会诊记录：患者陈默，反复梦见同一条走廊，否认影响工作。<br>建议：停止回忆。',
  l4a: '院方通告：第七产房自即日起封闭。<br>原因：不适宜继续使用。',
  l5a: '监控截图（打印件）：03:17，走廊尽头站着两个人。<br>其中一个没有脸。',
  l6a: '系统日志：玩家「陈默」已连续进入 214 次。<br>建议：允许其离开。',
  l6b: '系统备注：每次离开，他都会在标题页停留很久。<br>那不算离开。',
  l7a: '手写，字迹很淡：<br>爸爸，我在你口袋里。<br>别找了。'
};

/* 第六层的假系统弹窗 */
window.META_LINES = [
  '检测到未登记进程：<b>陈默</b>（37 岁）',
  '该进程已连续登录 <b>__VISITS__</b> 次，停留 <b>7 年</b>。',
  '建议操作：<b>让它过去</b>',
  '本次运行已记录。你身后那个人，比你高 11 厘米。',
  '请勿关闭页面。它不喜欢被关在门外。'
];

window.ENDING = {
  last: [
    '你把六件东西放在床边。',
    '床单凹下去一个小小的形状，像有人刚刚坐过。',
    '灯灭了。',
    '然后你听见——不是从走廊，是从很近很近的地方——',
    '<span class="big">「爸爸。」</span>',
    '「你不用再找我了。」',
    '「我一直在你口袋里。」'
  ],
  stay: [
    '你把第七样东西——你自己——放回床上。',
    '灯重新亮起来。走廊很长，尽头有人在数数。',
    '一、二、三……',
    '这一次，数的是你的名字。',
    '<span class="dimtext">【你没有出去。第八层重新开始了。】</span>'
  ],
  leave: [
    '你低头。袋子里没有眼睛，没有牙，没有心脏。',
    '只有一只褪色的小红鞋，',
    '和一张蜡笔画：三个人，手拉手，站在太阳底下。',
    '画上的第三个人没有画完。',
    '你终于把它画完了。',
    '',
    '走廊退成清晨。窗外有人在跳皮筋。',
    '你没有回头。',
    '这一次，你走出来了。',
    '<span class="big">【你已放下】</span>'
  ]
};

/* 每层结束时，她的声音 */
window.VOICES = [
  '爸爸，你今天来晚了。',
  '妈妈说你又在楼下站了一晚上。',
  '别踩那块地板，下面有东西。',
  '你骗过自己很多次了。',
  '你不要一直看它，它会以为你想留下来。',
  '系统不让我跟你说话。',
  '灯灭的时候，我就在你旁边。',
  ''
];

/* 每层画面色调（越往后越脏） */
window.FILTERS = [
  'none',
  'saturate(1.1) contrast(1.05)',
  'hue-rotate(-6deg) saturate(1.18)',
  'saturate(1.22) contrast(1.12) brightness(0.96)',
  'hue-rotate(-14deg) saturate(1.3) contrast(1.1)',
  'hue-rotate(-22deg) saturate(0.9) contrast(1.16)',
  'saturate(0.5) brightness(0.82) contrast(1.24)',
  'sepia(0.3) saturate(1.1) brightness(1.06)'
];
