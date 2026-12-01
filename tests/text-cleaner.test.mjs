// FR-M3 补充：版面分隔线清洗 + 重复章节标签合并
//
// 真实样本来自用户反馈的《我都满级号了，你们才刚穿越？》：
//   ====================
//   第1章 招新            ← 站方生成的标签（后面没正文）
//   ====================
//
//   第1章 招新            ← 真正的正文标题
//   江城大学。
// 原实现会把每章切成「27 字空章 + 真正文」两份，540 项对应 270 章，
// 且 `====` 留在正文里。
//
// 注意：广告词清洗已被**有意移除**（见 modules/text-cleaner.js 头部说明）。
// 本文件末尾有断言守护这一点：含广告话术的行必须原样保留。

import assert from "node:assert/strict";
import { parseChaptersWithMeta } from "../modules/chapter-parser.js";
import { isSeparatorLine, stripSeparatorLines } from "../modules/text-cleaner.js";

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

  // ---------- 清洗只删分隔线 ----------
  const raw = buildPiratedBook(2);
  const cleaned = stripSeparatorLines(raw);
  assert.ok(!cleaned.includes("===="), "清洗后不应残留分隔线");
  assert.ok(cleaned.includes("这是第1章的正文第一句。"), "清洗不应删掉正文");
  assert.ok(cleaned.includes("这是第2章的正文最后一句。"), "清洗不应删掉正文");
  console.log("✓ 清洗只删分隔线，正文完整保留");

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
  assert.deepEqual(
    decoratedParsed.chapters.map((c) => c.title),
    ["第12章 忠诚！", "第87章 黎明城（310求首订）"]
  );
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
  assert.equal(sameNameParsed.chapters.length, 2, "中间有正文的同名标题不应被合并掉");
  console.log("✓ 中间有正文的同名标题不被误合并");

  // ---------- 守护：广告与类似广告的正文必须原样保留 ----------
  // 广告识别靠模式匹配，误删正文不可逆、用户无从察觉，因此产品决策是
  // 「不清广告，交给用户自己处理」。这里锁定该行为，防止以后被重新加回来。
  const preserved = [
    "更多精彩内容，请访问s🎺to55.c💻om",
    "本章节来源于s🌶️to55.co💫m",
    "𝐒𝐓𝐎𝟓𝟓.𝐂𝐎𝐌让您轻松阅读最新小说",
    "“本台记者喻文波为您报导！”",
    "他四十年的心血，尽在于此。",
    "在极短时间内接受自己重生归来的现实后，尹瑶第一时间便打听起余烬的下落。"
  ];
  const withAds = ["第一章 起点", ...preserved, "", "第二章 旅途", "正文二。"].join("\n");
  const adParsed = parseChaptersWithMeta(withAds);
  const adJoined = adParsed.chapters.map((c) => c.content).join("\n");
  for (const line of preserved) {
    assert.ok(
      adJoined.includes(line),
      `该类内容应原样保留（不清广告是产品决策）：${line}`
    );
  }
  console.log("✓ 广告行与类似广告的正文全部原样保留（不清广告）");

  console.log("text cleaner tests passed (分隔线/重复标签/广告保留)");
}

run();
