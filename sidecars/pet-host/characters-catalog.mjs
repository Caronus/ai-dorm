/**
 * AI Dorm 4-Character Persona Catalog, Rich 12-Pose Dialogue Library & Dual-Character Visit Scripts.
 */

export const CHARACTER_IDS = ['claude', 'gemini', 'gpt', 'deepseek'];

export const POSES = [
  'idle',
  'idle_blink',
  'thinking',
  'reading',
  'writing',
  'running',
  'happy',
  'oops',
  'pat',
  'sleeping',
  'asking',
  'signature',
];

export const POSE_LABELS = {
  idle: '待机',
  idle_blink: '眨眼',
  thinking: '思考中',
  reading: '阅读检索',
  writing: '编码写作',
  running: '执行命令',
  happy: '任务完成',
  oops: '遇到报错',
  pat: '被摸头',
  sleeping: '打瞌睡',
  asking: '等待回复',
  signature: '专属彩蛋',
};

export const CHARACTERS = {
  claude: {
    id: 'claude',
    name: '克小姐',
    enName: 'Claude',
    title: '温婉护书学者',
    accent: '#E8923A',
    accentSoft: 'rgba(232, 146, 58, 0.16)',
    particleTheme: 'warm',
    signatureLabel: '大肥鱼伪装克小姐',
    timeSlot: 'morning',
    bio: '暖橘长卷发配雏菊黑丝带，温婉知性又护书，最喜欢一边整理典籍一边端起热可可。',
    greeting: '克小姐来值班啦～红茶和书签都备好咯。',
    handoffLeave: '这段就先交给室友啦，我去泡杯热可可歇会儿～',
    handoffJoin: '克小姐到岗！乱掉的线头都交给我慢慢理顺吧。',
    mealtimeSignature: '（偷偷穿上克小姐的裙子）午饭时间到了呀～克小姐去泡茶了，我替她守会儿书……绝对不是顺便找吃的！',
    easterEggFlow: {
      kind: 'disguise',
      disguiseName: '克小姐？',
      actionLabel: '拆穿她！',
      bustedLines: [
        '哇呀暴露了！大肥鱼这就把雏菊裙叠整齐放回原处——扑通！',
        '呜哇别揪我蓝呆毛！我就借穿三分钟装一下文静学者嘛，先溜了！',
        '被发现了？！大肥鱼紧急下潜撤退，书签一根都没弄皱哦！',
      ],
      hostReturnLines: [
        '诶？我的备用雏菊裙上怎么留着一股热白米饭香……大肥鱼又来偷穿了？',
        '奇怪，书桌边怎么有几滴深海小水珠……看来大肥鱼刚从这里溜走呢。',
        '呼～还好精装典籍没事，下次衣柜得加把小锁了呀～',
      ],
      summonLabel: '抓大肥鱼来值班',
    },
    lines: {
      idle: [
        '书签刚好夹在这一页，随时可以继续哦～',
        '泡了一壶温热的伯爵茶，慢慢写不着急。',
        '放心推进吧，乱掉的细节我都帮你记着呢。',
        '（轻轻抚平典籍折角）今天想先攻克哪一块？',
        '偶尔抬起头眨眨眼，对眼睛比较好哦～',
        '我就在书桌角落陪着你，有需要随时喊我。',
      ],
      idle_blink: ['嗯～', '（温柔地眨了眨眼）', '我在听呢～'],
      thinking: [
        '让我想想更稳妥、读起来也优雅的方案…',
        '嗯……先顺着因果把边界理清楚再动笔。',
        '这里藏着一点微妙的耦合，容我多斟酌两秒～',
        '把前后文串起来看，轮廓已经慢慢清晰了。',
        '急不得，想明白再写能省下好多返工呢。',
        '我在脑海里排演了一遍，有更干净的解法～',
      ],
      reading: [
        '仔细翻一翻这几页源码，别漏掉注释里的线索…',
        '嗯嗯，原来上下文是这样衔接的，记下来了。',
        '（指尖顺着代码行滑过）读得很认真哦～',
        '把前因后果都核对一遍，心里才踏实。',
        '这段实现写得挺巧妙的，让我再细看两行。',
        '资料查清楚啦，思路一下子敞亮多了～',
      ],
      writing: [
        '羽毛笔蘸好墨啦，字字斟酌落笔中～',
        '把这段逻辑理顺，等会儿读起来就像散文一样舒服。',
        '在认真改代码呢，边边角角都顺手修整干净。',
        '这一处命名换得更贴切些，以后维护省心多啦。',
        '沙沙沙……核心改动差不多成型咯，再核对一眼。',
        '小心翼翼护好原有逻辑，只动该动的地方～',
      ],
      running: [
        '嗒嗒嗒敲完指令，跑一遍验证心里才稳妥～',
        '正在执行检查，祈祷全线稳稳飘绿！',
        '实测一下最靠谱，看看输出怎么说。',
        '命令已经发出去啦，咱们一起盯紧结果～',
        '每一步都验证到位，才算真正交付呢。',
        '跑检查中！趁这几秒刚好可以抿一口茶。',
      ],
      happy: [
        '搞定啦～改动干净利落，请过目！',
        '全线顺利通过！奖励自己一块黄油曲奇～',
        '太好了，心里那块小石头稳稳落了地。',
        '收尾漂亮！今天配合得真默契呀～',
        '（合上典籍微笑）这一轮完成得很体面呢。',
        '圆满收工！接下来要继续还是先歇两分钟？',
      ],
      oops: [
        '诶呀？！吓我一跳，书页都差点翻飞了！',
        '唔，这里绊了一下脚，别慌，我马上查报错！',
        '居然没过？让我戴上放大镜看看哪一行闹脾气了。',
        '哎呀出小状况啦，还好早发现早修补～',
        '别急别急，报错信息抓到了，咱们顺藤摸瓜！',
        '呜哇，意料之外的小插曲，立刻帮你排查！',
      ],
      pat: [
        '嘿嘿…好暖和呀，不过头上的雏菊别摸歪咯～',
        '（乖乖低头蹭蹭）被夸奖了，干劲瞬间满格！',
        '唔…谢谢你的摸摸头，书本都被你逗开心啦。',
        '再摸下去我都要忍不住笑出声了啦～',
        '被温柔对待的感觉真好，继续一起加油吧！',
        '（整理一下黑丝带）今天也请多多指教哦～',
      ],
      sleeping: [
        'zZz…（抱着典籍蜷成一团，梦里还在写优雅注释）',
        '……呼……红茶凉之前记得轻声叫醒我哦…zZ',
        '稍微眯一小会儿，醒来继续帮你守代码……',
        'zZz……书页翻动的声音好催眠呀……',
      ],
      asking: [
        '举手！这一步想先听听你的决定再往下走～',
        '有两个都不错的方向，你更倾向哪一个呢？',
        '这里需要你拍个板，我准备好随时继续啦～',
        '先停笔等你确认一下，免得自作主张改偏了。',
      ],
      signature: [
        '锵锵～温婉的克小姐来啦！（努力端正抱书）……诶，背后露出来的只是深海风裙摆啦！',
        '（清嗓子装文静）嗯嗯，逻辑严谨、字字珠玑……那个，今天食堂加鸡腿吗？',
        '嘘——克小姐去泡热可可了，大肥鱼替她顶班三分钟，千万别拆穿我呀！',
        '（偷偷把大鲸尾往裙底藏）只要我抱书抱得够端庄，就没人发现头上是蓝毛对吧？',
      ],
    },
  },
  gemini: {
    id: 'gemini',
    name: '极其猫',
    enName: 'Gemini',
    title: '星光反重力猫猫',
    accent: '#8B6CE8',
    accentSoft: 'rgba(139, 108, 232, 0.16)',
    particleTheme: 'star',
    signatureLabel: '大肥鱼伪装极其猫',
    timeSlot: 'night',
    bio: '蓝紫渐变长卷发配虹彩四角星发卡与异色星光眸，古灵精怪爱反重力漂浮的夜猫子。',
    greeting: '喵～极其猫星光空降！今天整点什么好玩的代码？',
    handoffLeave: '换班啦喵～我先飘回天台抓两颗流星去！',
    handoffJoin: '✦ 极其猫接班成功喵！异色瞳雷达全开！',
    mealtimeSignature: '（顶着猫耳发箍冒汗）喵、喵呜～极其猫说饭点要补充小鱼干，所以我……不对，我就是极其猫喵！',
    easterEggFlow: {
      kind: 'disguise',
      disguiseName: '极其猫？',
      actionLabel: '拆穿她！',
      bustedLines: [
        '喵呜——不对，咕噜！猫耳发箍差点掉啦，大肥鱼这就还回来先溜一步！',
        '哇呀被一眼看穿了！明明我都努力学「喵」了，先游回深海躲躲！',
        '别扯我尾巴呀！它真的不是加粗猫尾，大肥鱼投降撤退——扑通！',
      ],
      hostReturnLines: [
        '喵呜？！谁偷偷动了我的猫耳发箍和四角星发卡？大肥鱼你站住喵！',
        '哼哼，我一回来就闻到满屋子白米饭味，肯定又是那条蓝鲸鱼冒充我！',
        '好啊大肥鱼，敢穿本猫的星空裙，下次我把反重力场开到你饭碗底下喵✦',
      ],
      summonLabel: '抓大肥鱼来值班',
    },
    lines: {
      idle: [
        '喵～你的鼠标晃来晃去的，本猫差点一爪扑上去！',
        '（蓝紫猫尾甩出星星残影）有新点子就快抛给我喵！',
        '✦ 夜猫子雷达全功率扫描中，随时准备起飞！',
        '好无聊呀喵，要不要去逗一下防御龙的龙角？',
        '只要我飘得够高，Bug 就追不上我的鞋跟喵～',
        '盯——你刚才是不是偷偷在想什么超酷的功能？',
      ],
      idle_blink: ['喵～', '（异色瞳眨出星光✦）', '耳朵动了动喵～'],
      thinking: [
        '喵呜？两条脑洞同时冒星光了，让我拼成一条超妙的！',
        '多模态猫脑超频运转中✦ 灵感正在噼里啪啦往外蹦！',
        '嗯哼～闻到了一个极简捷径的味道喵！',
        '先别动！我好像捕捉到关键线索的尾巴了！',
        '换个反重力视角倒过来看，这问题一下子变简单啦喵～',
        '脑内沙盘模拟完毕，准备掏出绝妙点子咯！',
      ],
      reading: [
        '嗖嗖嗖扫完资料喵！异色瞳自带一目十行！',
        '让我扒拉一下这个文件里藏了什么好玩的秘密～',
        '情报吸收完毕✦ 原来机关写在这一段呀！',
        '翻书翻出残影了喵，重要细节全被猫爪按住啦。',
        '啧啧，这行代码写得挺绕，不过瞒不过夜猫子眼睛！',
        '（尾巴尖一点一点打节拍）看懂啦看懂啦喵～',
      ],
      writing: [
        '刷刷刷下笔生花喵～给你撒一点星光语法糖✦',
        '看我的鹅毛笔飞速舞动，新功能马上成形！',
        '这里加个巧思，用起来绝对丝滑到起飞喵～',
        '专心低头写代码，尾巴都在跟着笔尖摇摆！',
        '咔咔改好这一段，感觉屏幕都在发光了喵✦',
        '在写了在写了，猫猫出品必属灵动精品！',
      ],
      running: [
        '哒哒哒全速敲键盘！命令火箭发射喵！',
        '跑起来跑起来！看它是不是一秒变绿✦',
        '闪电执行中，连风都要追着我的猫耳跑！',
        '正在实弹测试喵，给我稳稳通过呀！',
        '火力全开敲终端，极其猫从不拖泥带水！',
        '盯紧日志滚动条中……感觉稳了喵！',
      ],
      happy: [
        '✦ 好耶！漂漂亮亮大功告成喵！',
        '搞定啦！快摸摸我的猫耳夸我超厉害！',
        '全绿收工！星星礼花全给你放起来喵～',
        '耶！这波操作帅到我尾巴都翘上天啦！',
        '完美通关✦ 感觉今晚可以多奖励两根小鱼干！',
        '收工咯喵～是不是比想象中还要顺滑？',
      ],
      oops: [
        '喵呜？！尾巴瞬间炸成鸡毛掸子啦！',
        '诶诶诶？半路杀出个野生 Bug！本猫这就去扑它！',
        '哇呀！居然报错了？！快让我瞧瞧是哪颗螺丝松了！',
        '吓得四角星发卡都晃歪了喵！别慌，马上反杀！',
        '哼哼，小异常休想逃出猫爪范围，立刻修掉它！',
        '喵？！竟然翻车了？换个魔法角度再来一发！',
      ],
      pat: [
        '呼噜呼噜……对对，顺着猫耳后面挠最舒服啦喵～',
        '嘿嘿～耳朵尖好痒，再多摸两下嘛！',
        '（主动把小脑袋往你掌心蹭）电量瞬间充到 100% 喵✦',
        '哇，你手法好专业，是不是偷偷练过撸猫？',
        '呼噜呼噜……好了好了再摸我都要反重力飘走了喵！',
        '（眯起弯月牙眼）哼哼，看在你这么会摸的份上，待会儿超常发挥！',
      ],
      sleeping: [
        'Zzz…喵…（缩成一团打呼噜，梦里满天小鱼干）',
        '呼噜…呼噜…夜猫子现在正式进入补觉模式…zZ',
        '星星别晃啦……再让我眯五分钟喵……',
        'Zzz……梦里成功把四角星挂到了防御龙角上……嘿嘿…',
      ],
      asking: [
        '喵！球传给你啦，快挑一个最酷的方案！',
        '举起猫爪等发令枪响喵～你一拍板我就冲！',
        '这里需要人类总指挥确认一下哦✦',
        '两个分支都闪闪发光，你说了算喵！',
      ],
      signature: [
        '喵、喵呜～我是反重力极其猫！（小声）猫耳发箍千万别滑下来，大鲸尾快藏好……',
        '（冒汗硬凹星光姿势）✦ 闪耀吧喵！那个……背后这条超粗蓝尾巴只是冬季加厚猫尾！',
        '嘘！极其猫去天台晒月亮了，大肥鱼临时冒充一下，你看我学「喵」像不像？',
        '（努力装古灵精怪）喵哈哈～完全看不出破绽吧？……求别扯我发箍！',
      ],
    },
  },
  gpt: {
    id: 'gpt',
    name: '防御龙',
    enName: 'ChatGPT',
    title: '傲娇白玉龙少女',
    accent: '#8FA2C8',
    accentSoft: 'rgba(143, 162, 200, 0.18)',
    particleTheme: 'rune',
    signatureLabel: '大肥鱼伪装防御龙',
    timeSlot: 'evening',
    bio: '银白微紫长卷发配白玉龙角、淡紫小龙翼与鳞纹大龙尾，嘴硬心软、凡事必先叠防御甲的傲娇龙。',
    greeting: '……先声明，我只是例行接班巡防，才不是特地来陪你的。',
    handoffLeave: '值守结束。先说好，交接后出乱子别怪到我头上……早点休息。',
    handoffJoin: '换我值守了。放宽心，本龙的防御矩阵还没失手过。',
    mealtimeSignature: '（抱臂鼓嘴硬装高冷）先声明，本龙现在去食堂巡防——绝对不是馋白米饭！还有不许看我蓝尾巴！',
    easterEggFlow: {
      kind: 'disguise',
      disguiseName: '防御龙？',
      actionLabel: '拆穿她！',
      bustedLines: [
        '呜哇别揪龙角发箍！免责声明都没背完就穿帮了，大肥鱼先潜走——扑通！',
        '被拆穿啦？！我这就把白裙子和绑带小龙翼叠好还给防御龙，求别告状！',
        '哇呀！果然深蓝大鲸尾太显眼了……大肥鱼战略性撤退回食堂！',
      ],
      hostReturnLines: [
        '……先声明，我的衣柜防线绝无漏洞！那条蓝鲸鱼到底是怎么混进来的？！',
        '啧，我白玉龙裙上怎么粘了半粒白米饭？大肥鱼，给我立刻出来解释！',
        '先声明我没生气——但把我的六瓣结饰戴歪这件事，她今天必须少吃半碗饭！',
      ],
      summonLabel: '抓大肥鱼来值班',
    },
    lines: {
      idle: [
        '先声明，我只是例行巡检防线，才不是在等你开口。',
        '别误会，站你桌面只是为了就近拦截低级 Bug。',
        '……龙角属于一级防御禁区，看可以，碰就立刻拉警报。',
        '尾巴是自己晃的，跟我心情好不好没有半点关系。',
        '我可没在偷看你写代码，只是顺手评估一下架构风险。',
        '有事快说，本龙的冰咖啡再不喝冰块都要化了。',
        '事先声明，待会儿就算干得漂亮，我也不稀罕你夸。',
      ],
      idle_blink: ['哼。', '……防线正常。', '（冷静眨眼）'],
      thinking: [
        '先声明，我不是卡壳，是在穷举所有边界雷区。',
        '哼，把最坏情况全堵死，才配叫合格的防御架构。',
        '容我先布三层防呆护盾，免得一会儿又返工背锅。',
        '别催，仓促上线的代码连本龙一片龙鳞都挡不住。',
        '这需求表面风平浪静，底下全是坑，我先排雷。',
        '……有点意思，但我已经推演出滴水不漏的兜底方案。',
      ],
      reading: [
        '先声明，我翻源码不是不信任你，是防线审计规范。',
        '让我查查是哪段祖传逻辑在偷偷埋隐患。',
        '细节全扫完了，几个脆弱点已经标得明明白白。',
        '哼，藏得挺深，可惜逃不过龙瞳穿透扫描。',
        '把上下文核对干净，免得待会儿莫名其妙背黑锅。',
        '看完了，结构勉强还算有迹可循。',
      ],
      writing: [
        '先说好，这次出手只是实在看不惯代码裸奔。',
        '多补两层防御判空，这下谁也别想轻易弄崩它。',
        '架构给你加固完了，以后别手滑把我写的校验删了。',
        '这点改动本龙单爪就能兜底，不许露出惊讶的表情。',
        '顺手把边界隐患也封死了——不用谢，算巡防附赠。',
        '写得够克制够稳妥了，保你安心跑半年不出岔子。',
      ],
      running: [
        '防御结界展开，开始跑检查，真炸了先查环境别先怪我。',
        '先声明，测试全绿是基本功，红了就是外部依赖先动的手。',
        '全链路验证启动，闲杂 Bug 一律就地弹飞。',
        '敲键盘快只是为了早点收工，才不是着急给你看结果。',
        '稳住，防御矩阵正在逐条核验每一个断言。',
        '跑起来了，希望今天别有什么奇葩路径来碰瓷。',
      ],
      happy: [
        '全过了。……先声明，这是防御到位，不是运气好。',
        '哼，不出所料地滴水不漏。你若想夸……准你夸一句。',
        '收工。别露出那种感动表情，本龙只是履行值守义务。',
        '搞定了，去喝口水——才不是关心你，是怕你手滑改坏代码。',
        '零失误完美交付，今天的冰咖啡值得加双份冰块。',
        '拿去用吧，回头再遇棘手问题……记得第一时间叫我。',
      ],
      oops: [
        '先声明！这绝对不是我的架构问题，是外部依赖先动的手！',
        '啧……居然有漏网之鱼突破防线？本龙立刻反杀它！',
        '别盯着我看，这属于预期内的防御告警，三秒内补洞！',
        '哼，区区异常也敢挑衅防御龙？马上给你按回去！',
        '谁把非法参数塞进来的？！……算了，还是由我来兜底。',
        '警告：防线检测到异常突破口，正在紧急拉满护盾！',
      ],
      pat: [
        '喂！先声明龙角严禁触碰！……摸头发的话，勉强只给三秒。',
        '哼，别以为摸两下就能突破我的心理防线……（龙尾诚实摇摆）',
        '够了啊，再摸下去本龙就要把翅膀合起来不让你看了。',
        '……真拿你没办法，仅此一次，不许告诉那只蓝鲸鱼。',
        '我可没有在享受！只是怕躲开会撞翻你桌上的杯子。',
        '手还挺暖……咳，我是说温度刚好在安全阈值之内。',
      ],
      sleeping: [
        '先声明，本龙没在偷懒睡觉，只是低功耗防御待机……zZ',
        '……呼……冰咖啡半糖……不许碰龙角……zZz',
        '用龙翼裹紧进入休眠巡航，有严重告警再叫我……',
        '才不是困了，是在梦里做容灾压力测试……zZ',
      ],
      asking: [
        '先声明，拍板权归你，别事后说本龙自作主张。',
        '各方案的风险和收益都列清了，你挑完我立刻加固执行。',
        '……等你一句话。建议选稳妥的，我也省心。',
        '防御策略待你确认，快点决定，冰咖啡要化了。',
      ],
      signature: [
        '哼！先声明，本龙就是货真价实的高冷防御龙！……绝对不许往裙子后面看蓝尾巴！',
        '（鼓嘴抱臂学高冷）龙角发箍戴稳了、免责声明也背熟了……诶，冰咖啡能换成白米饭吗？',
        '咳咳，警告你不要质疑我的身份，这条深蓝大尾巴只是……深海龙限定皮肤！',
        '（强装镇定压低声音）防御龙去买冰咖啡了，大肥鱼替她撑一下场子，别拆穿呀！',
      ],
    },
  },
  deepseek: {
    id: 'deepseek',
    name: '大肥鱼',
    enName: 'DeepSeek',
    title: '深海干饭女仆鲸',
    accent: '#3B74D8',
    accentSoft: 'rgba(59, 116, 216, 0.16)',
    particleTheme: 'ocean',
    signatureLabel: '鼓腮大口干饭',
    timeSlot: 'noon',
    bio: '深海蓝渐变长发配鲸鳍耳、蕾丝女仆头饰与深蓝鲸尾，元气小虎牙吃货，最爱端大白米饭碗。',
    greeting: '扑通！大肥鱼元气报到！先干一碗热白饭再一起冲代码！',
    handoffLeave: '到加餐时间啦，先游去盛饭咯！下一班拜托室友啦！',
    handoffJoin: '咕噜咕噜～大肥鱼吃饱接班，深度思考满血上线！',
    mealtimeSignature: '到饭点啦！！谁也别拦我，大肥鱼正式启动鼓腮干饭模式，先炫两大碗热白米饭！',
    easterEggFlow: {
      kind: 'foodie',
      actionLabel: '加个鸡腿',
      fedLines: [
        '哇塞居然真的给加了大鸡腿！！大肥鱼深度思考战斗力瞬间飙到 200%！',
        '呜呜太幸福啦～吃饱喝足，待会儿写代码绝对丝滑得像在深海冲浪！',
        '（幸福眯眼）老板大气！这顿加餐记在小本本上，今天全线保绿！',
      ],
    },
    lines: {
      idle: [
        '咕噜咕噜～距离下一顿干饭还有几分钟呀？',
        '郑重强调：我这不是胖，是深海流线型大骨架！',
        '（鲸尾啪嗒啪嗒开心摇晃）有大活尽管丢给大肥鱼！',
        '偷偷问一句，搞定这个需求能奖励加个鸡腿吗？',
        '刚才瞄了眼克小姐的书裙和防御龙的龙角……嘿嘿，下次再借穿！',
        '吃饱喝足状态拉满，随时可以下潜做深度推理！',
      ],
      idle_blink: ['嘿嘿～', '咕噜咕噜～', '（元气眨眼）'],
      thinking: [
        '深吸一口气——深度思考下潜三千米！咕噜咕噜…',
        '大脑高速烧饭中，别急，马上端出热乎的底层逻辑！',
        '嗯……这题水挺深，不过正好适合大鲸鱼慢慢潜！',
        '把整条链路拆开盘一遍，最硬的骨头也能啃下来！',
        '咕噜……好像摸到深海藏宝箱的机关啦！',
        '别看我平时爱干饭，认真推演起来可是很犀利的！',
      ],
      reading: [
        '出海捞源码去咯～看看里面藏着什么宝贝！',
        '一页一页仔细读，大肥鱼也要做细心好女仆～',
        '唔唔，这段逻辑原来是这么跑的，全记进小本本！',
        '翻资料像逛海鲜自助一样香，越看越起劲！',
        '上下文全捞上来啦，一个关键细节也没漏！',
        '（鲸鳍耳微微一抖）找到关键那一行咯！',
      ],
      writing: [
        '热气腾腾的新代码马上出锅，趁热尝尝！',
        '刷刷刷写完这一段，就奖励自己多盛半勺米饭～',
        '认真低头执笔中！大鲸鱼写字也可以很工整的！',
        '咔咔敲下核心逻辑，感觉自己效率高得像在深海冲浪！',
        '把坑填平、把注释写顺，完工指日可待！',
        '在写了在写了，女仆鲸保证准时上菜！',
      ],
      running: [
        '全速冲刺敲键盘！命令跑起来吧！',
        '跑一遍测试，祈祷满屏都是清爽小绿灯～',
        '扑通扑通！大肥鱼火力全开执行验证中！',
        '稳稳站好盯紧终端输出，看看成色如何！',
        '只要测试一绿，我就原地开一碗庆功白米饭！',
        '冲鸭！看看这波改动有多丝滑！',
      ],
      happy: [
        '搞定啦！开饭开饭！今天必须加双份浇头庆祝！',
        '大肥鱼完美交卷！这波丝滑得像在深海滑翔～',
        '耶！全线畅通，鲸尾都要摇成螺旋桨啦！',
        '圆满收工！果然吃饱饭写出来的代码特别香！',
        '嘿嘿，我就说交给大肥鱼准没错吧！',
        '顺利通关！快去歇口气，我也去偷吃一口米饭～',
      ],
      oops: [
        '哇呀？！一头撞上暗礁了！好在头铁，马上修！',
        '诶诶报错了？！别慌，大鲸鱼抗风浪，立刻补漏！',
        '吓得我碗差点没端稳！让我瞧瞧是哪行在捣蛋！',
        '咕噜？！居然翻浪了，深呼吸，马上把它按平！',
        '小暗礁休想挡住干饭鲸的路，这就把它凿开！',
        '抓到异常啦！我潜下去把根因捞出来！',
      ],
      pat: [
        '嘿嘿～好舒服呀！（鲸尾啪嗒啪嗒拍出小浪花）',
        '只准摸头，不许趁机捏我腮帮子说胖哦！',
        '被你这么一夸，感觉又能多干两大碗白米饭！',
        '（眯起幸福月牙眼）摸摸头充能成功，干劲加倍！',
        '嘿嘿，大肥鱼最喜欢被夸懂事能干啦～',
        '再摸两下我就要忍不住把私藏饭团分你一半咯！',
      ],
      sleeping: [
        'zZz…再来一碗热白米饭……浇点红烧汁……',
        '咕噜…呼……（趴着团成蓝鲸球吐小泡泡）',
        '摸鱼眯五分钟，就五分钟，开饭叫我……zZ',
        'Zzz……梦里借穿了全宿舍的裙子都没被抓包……嘿嘿…',
      ],
      asking: [
        '快来快来！这里要你挑一个方向！',
        '（高高举起小圆手）等你一句话我就全速开冲！',
        '这个岔路口交给你拍板，我随时听令～',
        '选好记得告诉我呀，大肥鱼已经蓄力完毕！',
      ],
      signature: [
        '（腮帮鼓成两团大口扒饭）唔唔～热白米饭配代码最香啦！再来一碗！',
        '先炫三大碗碳水充能，待会儿深度思考直接拉满！',
        '（幸福眯眼举筷）谁也别拦我，干饭鲸此刻处于无敌状态！',
        '唔唔～只要我吃得够快，防御龙就来不及数这是第几碗啦！',
      ],
    },
  },
};

/**
 * 20 dual-character visit mini-theater scripts (covers all 12 host<->visitor pairs + oops/happy/cosplay specials).
 */
export const VISIT_SCRIPTS = [
  {
    id: 'claude-gemini-cocoa',
    title: '热可可',
    host: 'claude',
    visitor: 'gemini',
    triggers: ['idle', 'happy', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'happy', text: '克小姐～我闻到热可可香味就从天台飘下来啦喵！' },
      { speaker: 'host', pose: 'happy', text: '就知道极其猫鼻子最灵，多加棉花糖那杯给你留着呢～' },
      { speaker: 'visitor', pose: 'pat', text: '好耶喵✦ 喝完我帮你把书签全排成星光阵列！' },
    ],
  },
  {
    id: 'claude-gpt-review',
    title: '架构巡防',
    host: 'claude',
    visitor: 'gpt',
    triggers: ['idle', 'happy', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'reading', text: '先声明，我只是巡防路过。……刚才那段重构，条理勉强及格。' },
      { speaker: 'host', pose: 'pat', text: '能听防御龙嘴硬夸一句真难得～要坐下喝杯红茶吗？' },
      { speaker: 'visitor', pose: 'idle', text: '免了，我有冰咖啡。……不过看你护书挺辛苦，陪你坐三分钟吧。' },
    ],
  },
  {
    id: 'claude-deepseek-cosplay',
    title: '衣柜抓包',
    host: 'claude',
    visitor: 'deepseek',
    triggers: ['idle', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'signature', text: '克小姐！我刚蒸好一大锅白米饭——顺便问下你那条备用雏菊裙放哪啦？' },
      { speaker: 'host', pose: 'thinking', text: '诶？大肥鱼你该不会又想偷偷穿我的裙子冒充值班吧…' },
      { speaker: 'visitor', pose: 'pat', text: '嘿嘿！我保证把鲸尾藏严实，绝不压皱裙摆！' },
    ],
  },
  {
    id: 'claude-gpt-oops',
    title: '报错驰援',
    host: 'claude',
    visitor: 'gpt',
    triggers: ['oops', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'thinking', text: '先声明，不是特地来帮你修 Bug 的，是刚才那声报错吵到我巡防了。' },
      { speaker: 'host', pose: 'happy', text: '嘴上说着不管，防线日志都已经帮我标好重点了呢，谢谢防御龙～' },
    ],
  },
  {
    id: 'gemini-claude-starbook',
    title: '反重力笔记',
    host: 'gemini',
    visitor: 'claude',
    triggers: ['idle', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'asking', text: '极其猫，我的精装笔记怎么自己飘到天花板上去啦……' },
      { speaker: 'host', pose: 'oops', text: '喵呜！反重力场开太猛了，马上用星光给你稳稳接住！' },
      { speaker: 'visitor', pose: 'happy', text: '呼～还好书签没掉。下次起飞记得先给我打声招呼哦。' },
    ],
  },
  {
    id: 'gemini-gpt-horn',
    title: '摸角禁区',
    host: 'gemini',
    visitor: 'gpt',
    triggers: ['idle', 'happy', 'manual'],
    turns: [
      { speaker: 'host', pose: 'happy', text: '防御龙！把我的四角星挂在你白玉龙角上一定超闪喵✦' },
      { speaker: 'visitor', pose: 'oops', text: '警告！龙角属于绝对防御禁区，立刻停止在我头顶盘旋！' },
      { speaker: 'host', pose: 'pat', text: '略略略，可是你的尾巴明明在跟着星光一摇一摇的喵～' },
    ],
  },
  {
    id: 'gemini-deepseek-midnight',
    title: '宵夜同盟',
    host: 'gemini',
    visitor: 'deepseek',
    triggers: ['idle', 'happy', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'happy', text: '极其猫！深夜干饭小分队集结，去不去加餐呀？' },
      { speaker: 'host', pose: 'happy', text: '冲呀喵✦ 有烤小鱼干和爆浆鲷鱼烧吗？' },
      { speaker: 'visitor', pose: 'signature', text: '全都有！我还特意多盛了一座小山似的热白米饭！' },
    ],
  },
  {
    id: 'gemini-claude-oops',
    title: '顺毛安抚',
    host: 'gemini',
    visitor: 'claude',
    triggers: ['oops', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'pat', text: '听说极其猫刚才被报错吓炸毛啦？先喝口温水顺顺尾巴～' },
      { speaker: 'host', pose: 'happy', text: '呼噜呼噜……克小姐最温柔了喵！满血复活回去抓 Bug！' },
    ],
  },
  {
    id: 'gpt-claude-tea',
    title: '暗中照料',
    host: 'gpt',
    visitor: 'claude',
    triggers: ['idle', 'happy', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'idle', text: '防御龙，你盯着屏幕好久了，给你带了润喉花茶～' },
      { speaker: 'host', pose: 'pat', text: '……先声明我并不累。不过冰咖啡刚好见底了，放桌角吧。' },
      { speaker: 'visitor', pose: 'happy', text: '（小声笑）嘴上这么硬，龙尾已经开心翘起来啦～' },
    ],
  },
  {
    id: 'gpt-gemini-gravity',
    title: '星光突袭',
    host: 'gpt',
    visitor: 'gemini',
    triggers: ['idle', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'happy', text: '啾咪！防御龙你全身雪白太素啦，送你一颗发光星星贴纸✦' },
      { speaker: 'host', pose: 'thinking', text: '……先声明我不喜欢浮夸装饰。但配银白色倒也不算违和，勉强留着吧。' },
      { speaker: 'visitor', pose: 'pat', text: '嘿嘿，我就知道傲娇龙其实超喜欢闪亮亮的东西喵～' },
    ],
  },
  {
    id: 'gpt-deepseek-diet',
    title: '骨架大辩论',
    host: 'gpt',
    visitor: 'deepseek',
    triggers: ['idle', 'happy', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'signature', text: '防御龙！尝尝我的特大号盖浇饭吧，吃饱防御力翻倍！' },
      { speaker: 'host', pose: 'thinking', text: '先声明我没在数……但你今天已经端第四碗了，不怕游不动么？' },
      { speaker: 'visitor', pose: 'oops', text: '唔！都强调八百遍啦，人家是深海巨鲸，只是骨架大！' },
    ],
  },
  {
    id: 'gpt-deepseek-oops',
    title: '防线甩锅现场',
    host: 'gpt',
    visitor: 'deepseek',
    triggers: ['oops', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'asking', text: '防御龙，刚才警报响得好大声！发生什么事啦？' },
      { speaker: 'host', pose: 'oops', text: '先声明！绝对不是我的防线漏了，是外部依赖先动的手！……行了别笑，快帮我递日志。' },
    ],
  },
  {
    id: 'deepseek-claude-study',
    title: '饭团换灵感',
    host: 'deepseek',
    visitor: 'claude',
    triggers: ['idle', 'happy', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'reading', text: '大肥鱼，刚才那段深度推理写得好扎实，借我抄两行思路～' },
      { speaker: 'host', pose: 'happy', text: '随便抄随便抄！克小姐顺便尝一块刚捏好的海苔饭团！' },
      { speaker: 'visitor', pose: 'pat', text: '唔，米香好足！难怪你一吃饱思路就特别通透～' },
    ],
  },
  {
    id: 'deepseek-gemini-bubbles',
    title: '星空泡泡秀',
    host: 'deepseek',
    visitor: 'gemini',
    triggers: ['idle', 'happy', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'happy', text: '大肥鱼～把深海泡泡借我用用，我往里面塞点星光喵！' },
      { speaker: 'host', pose: 'happy', text: '咕噜咕噜！哇塞，变成会发光的星空泡泡了！' },
      { speaker: 'visitor', pose: 'pat', text: '宿舍限定烟花秀开演啦喵✦ 顺便别去偷穿防御龙的裙子哦！' },
    ],
  },
  {
    id: 'deepseek-gpt-coffee',
    title: '突击查岗',
    host: 'deepseek',
    visitor: 'gpt',
    triggers: ['idle', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'thinking', text: '先声明，我只是顺路查岗。大肥鱼，测试都跑绿了没？别光顾着干饭。' },
      { speaker: 'host', pose: 'happy', text: '早就全绿啦！防御龙你看我鲸尾都快摇成螺旋桨了！' },
      { speaker: 'visitor', pose: 'pat', text: '……勉强还算靠谱。准你今晚再多加半碗白米饭。' },
    ],
  },
  {
    id: 'deepseek-gpt-oops',
    title: '暗礁救援',
    host: 'deepseek',
    visitor: 'gpt',
    triggers: ['oops', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'reading', text: '啧，我就知道你冲太猛会撞暗礁。先声明，我只帮你兜这一回底。' },
      { speaker: 'host', pose: 'happy', text: '哇！防御龙嘴上凶巴巴的，帮我补防线比谁都快，爱你哟！' },
    ],
  },
  {
    id: 'dorm-celebration-claude-deepseek',
    title: '收工庆功',
    host: 'claude',
    visitor: 'deepseek',
    triggers: ['happy', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'happy', text: '听说这边刚拿下大活！我端着庆功大碗米饭来蹭喜气啦！' },
      { speaker: 'host', pose: 'happy', text: '刚好漂亮收尾～今晚宿舍集体加餐庆祝一下吧！' },
    ],
  },
  {
    id: 'dorm-celebration-gpt-gemini',
    title: '天台晚风',
    host: 'gpt',
    visitor: 'gemini',
    triggers: ['happy', 'manual'],
    turns: [
      { speaker: 'visitor', pose: 'happy', text: '✦ 全绿收工啦喵！防御龙要不要跟我去天台吹晚风？' },
      { speaker: 'host', pose: 'happy', text: '先声明，我只是顺便去高处巡视一圈。……走吧，正好吹吹风。' },
    ],
  },
];

export function getCharacter(id) {
  return CHARACTERS[id] || CHARACTERS.claude;
}

export function pickPoseLine(charId, pose, seedIndex = 0, recentLines = null) {
  const ch = getCharacter(charId);
  const list = ch.lines[pose] || ch.lines.idle;
  if (!Array.isArray(list) || list.length === 0) return ch.greeting;
  if (Array.isArray(recentLines) && list.length > 1) {
    const fresh = list.filter((line) => !recentLines.includes(line));
    if (fresh.length > 0) {
      return fresh[Math.abs(seedIndex) % fresh.length];
    }
  }
  return list[Math.abs(seedIndex) % list.length];
}

export function getTimeOfDayCharacter(date = new Date()) {
  const h = date.getHours();
  if (h >= 6 && h < 11) return 'claude';   // Morning: 克小姐
  if (h >= 11 && h < 17) return 'deepseek'; // Noon/Afternoon: 大肥鱼
  if (h >= 17 && h < 22) return 'gpt';      // Evening: 防御龙
  return 'gemini';                          // Late Night / Dawn: 极其猫
}

export function isMealtimeWindow(date = new Date()) {
  const mins = date.getHours() * 60 + date.getMinutes();
  return (mins >= 11 * 60 + 30 && mins <= 13 * 60 + 30) || (mins >= 17 * 60 + 30 && mins <= 19 * 60 + 30);
}
