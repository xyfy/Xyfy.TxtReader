// FR-M3 补充：盗版站导出的噪声行清洗（分隔线 / 站点广告 / 重复标签）
//
// 真实样本来自用户反馈的《我都满级号了，你们才刚穿越？》：
//   ====================
//   第1章 招新            ← 站方生成的标签（后面没正文）
//   ====================
//
//   第1章 招新            ← 真正的正文标题
//   江城大学。
// 原实现会把每章切成「27 字空章 + 真正文」两份，540 项对应 270 章，
// 且 `====` 与广告行都留在正文里。

import assert from "node:assert/strict";
import { parseChaptersWithMeta } from "../modules/chapter-parser.js";
import { isAdLine, isSeparatorLine, stripNoiseLines } from "../modules/text-cleaner.js";

/** 按站方导出的真实格式造一本书 */
function buildPiratedBook(chapterCount = 3) {
  const lines = ["我都满级号了，你们才刚穿越？", "来源: https://example.com/book/1/", "目录章节数: 3", ""];
  for (let i = 1; i <= chapterCount; i += 1) {
    lines.push(
      "====================",
      `第${i}章 测试标题${i}`,
      "====================",
      "",
      `第${i}章 测试标题${i}`,
      `这是第${i}章的正文第一句。`,
      "更多精彩内容，请访问s🎺to55.c💻om",
      `这是第${i}章的正文最后一句。`
    );
  }
  return lines.join("\n");
}

function run() {
  // ---------- 分隔线识别 ----------
  for (const line of ["====================", "----", "*****", "  ====  ", "___"]) {
    assert.ok(isSeparatorLine(line), `「${line}」应被判为分隔线`);
  }
  // 正常正文里带一两个符号不算分隔线
  for (const line of ["他说：真的吗？", "==== 分隔 ====", "第1章 ===", "=="]) {
    assert.ok(!isSeparatorLine(line), `「${line}」不应被判为分隔线`);
  }
  console.log("✓ 版面分隔线识别准确");

  // ---------- 广告行识别 ----------
  const ads = [
    "查看最新章节，请访问s🎺to55.c💻om",
    "更多精彩内容，请访问兔兔思阅读",
    "获取最新章节更新，请访问𝕊𝕥𝕠5️⃣5️⃣.𝕔𝕠𝕞",
    "𝐒𝐓𝐎𝟓𝟓.𝐂𝐎𝐌让您轻松阅读最新小说",
    "本章节来源于s🌶️to55.co💫m",
    "思维兔阅读为您带来最新章节",
    "s🎶to55.co☕️m第一时间更新，精彩不容错过",
    "请到sto🌈55.c🍈om查看完整章节",
    "𝐬𝐭𝐨𝟓𝟓.𝐜𝐨𝐦为您带来最新章节",
    "兔兔思阅读第一时间更新，精彩不容错过"
  ];
  for (const line of ads) {
    assert.ok(isAdLine(line), `广告行未识别：${line}`);
  }

  // 正常正文 / 对白 / 系统提示不能被误删（都是真实样本里出现过的句子）
  const normalLines = [
    "“本台记者喻文波为您报导！”",
    "“为您服务，是奈亚的荣幸。”",
    "“只需您一声令下，吾等为您前驱！”",
    "【正在为您随机筛选避难城特性……】",
    "【她希望通过这场反击，为您缴获敌方的X-9中型星际母舰！】",
    "【她希望成为您管理避难城的助手，帮助您处理避难城事务，为您分忧解难！】",
    "他四十年的心血，尽在于此。",
    "秉承著宁浪费不错过的原则，余烬再次消费。",
    "在极短时间内接受自己重生归来的现实后，尹瑶第一时间便打听起余烬的下落。",
    "“这次的头盔数量很多，即便我们第一时间组织力量拦截，也仍有相当一部分头盔流入民众手中。”",
    "有的人，一旦错过就不在。",
    "“走过路过不要错过！”",
    "“我能为您，为黎明城，为蓝星文明，做点什么！”",
    "“尼尔愿率领进化者军团，前往天神城，为您镇压一切！”"
  ];
  for (const line of normalLines) {
    assert.ok(!isAdLine(line), `正常正文被误判为广告：${line}`);
  }
  console.log("✓ 站点广告识别准确，14 类正常正文零误伤");

  // ---------- 清洗后正文保持原样 ----------
  const raw = buildPiratedBook(2);
  const cleaned = stripNoiseLines(raw);
  assert.ok(!cleaned.includes("===="), "清洗后不应残留分隔线");
  assert.ok(!cleaned.includes("sto55"), "清洗后不应残留广告");
  assert.ok(cleaned.includes("这是第1章的正文第一句。"), "清洗不应删掉正文");
  assert.ok(cleaned.includes("这是第2章的正文最后一句。"), "清洗不应删掉正文");
  assert.ok(!cleaned.includes("来源: "), "导出元信息应被清掉");
  console.log("✓ 清洗只删噪声，正文完整保留");

  // ---------- 章节不被重复切分 ----------
  const parsed = parseChaptersWithMeta(buildPiratedBook(3));
  assert.equal(parsed.isFallback, false, "有章节标记时不应走兜底");
  assert.equal(
    parsed.chapters.length,
    3,
    `标签+标题成对出现时不应翻倍，期望 3 章，实际 ${parsed.chapters.length}`
  );
  assert.deepEqual(
    parsed.chapters.map((c) => c.title),
    ["第1章 测试标题1", "第2章 测试标题2", "第3章 测试标题3"]
  );
  console.log("✓ 重复标签合并，章节数不翻倍");

  // 正文中不应再出现标题行自身（界面已单独显示页眉标题）
  for (const chapter of parsed.chapters) {
    assert.ok(
      !chapter.content.startsWith(chapter.title),
      `章节正文不应以标题开头：${chapter.title}`
    );
    assert.ok(chapter.content.length > 0, `章节不应为空：${chapter.title}`);
  }
  // 每章说明第一句都要在
  for (let i = 1; i <= 3; i += 1) {
    assert.ok(
      parsed.chapters[i - 1].content.includes(`这是第${i}章的正文第一句。`),
      `第 ${i} 章正文缺失`
    );
  }
  console.log("✓ 正文不含重复标题，内容完整");

  // ---------- 标签与标题只有装饰符差异时也能配对 ----------
  const decorated = [
    "======",
    "第12章 忠~诚~！",
    "======",
    "",
    "第12章 忠诚！",
    "正文甲。",
    "",
    "========",
    "第87章 黎明城（310求首订",
    "========",
    "",
    "第87章 黎明城（310求首订）",
    "正文乙。"
  ].join("\n");
  const decoratedParsed = parseChaptersWithMeta(decorated);
  assert.equal(
    decoratedParsed.chapters.length,
    2,
    `装饰符差异的重复标签也应合并，期望 2 章，实际 ${decoratedParsed.chapters.length}`
  );
  assert.deepEqual(decoratedParsed.chapters.map((c) => c.title), ["第12章 忠诚！", "第87章 黎明城（310求首订）"]);
  console.log("✓ 装饰符/截断括号差异的重复标签可正确配对");

  // ---------- 正常书不受影响 ----------
  const normalBook = ["第一章 起点", "正文一。", "", "第二章 旅途", "正文二。", "", "第三章 归来", "正文三。"].join("\n");
  const normal = parseChaptersWithMeta(normalBook);
  assert.equal(normal.chapters.length, 3, "正常书章节数不应变化");
  assert.deepEqual(normal.chapters.map((c) => c.title), ["第一章 起点", "第二章 旅途", "第三章 归来"]);
  assert.ok(normal.chapters[0].content.includes("正文一"), "正常书正文不应丢失");
  console.log("✓ 正常书解析结果不变（无回归）");

  // 相邻两章同名但中间有正文时不能合并
  const sameName = ["第1章 序", "正文一。", "", "第1章 序", "正文二。"].join("\n");
  const sameNameParsed = parseChaptersWithMeta(sameName);
  assert.equal(
    sameNameParsed.chapters.length,
    2,
    "中间有正文的同名标题不应被合并掉"
  );
  console.log("✓ 中间有正文的同名标题不被误合并");

  console.log("noise cleaning tests passed (分隔线/广告/重复标签)");
}

run();
