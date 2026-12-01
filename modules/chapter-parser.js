// FR-M3 章节识别与无目录书兜底
//
// 两类输入：
//   1. 有章节标记的小说（"第X章"、"Chapter 1"）→ 按标题行精确切分
//   2. 完全没有章节标记的小说 → 整本按段落边界平铺，并标记 isFallback 供界面提示
//
// 标题行识别的三条硬约束（都是踩过的坑）：
//   - 必须是独占一行：^...$ 配合 m 标志，避免正文长句被误判成标题
//   - 必须够短：超长"标题"基本都是误命中
//   - 章节号后必须紧跟分隔（空格 / 标点 / 行尾）：真人小说常把正文粘在章节号后面，
//     例如「第3章 他走了很久，直到天亮」，若只按行尾长度卡，这种行会整行变成目录项，
//     几十万字的书能切出两万多"章"，目录渲染直接卡死。

import { stripSeparatorLines } from "./text-cleaner.js";

const MAX_TITLE_LENGTH = 60;
const LEADING_SPACE = "[ \\t\\u3000]*";
const FALLBACK_CHUNK_SIZE = 12000;
// 章节号之后的合法延续：直接结束、空白或常见分隔符。
// 用前瞻而非消费，章节号本身仍是匹配的一部分。
const TITLE_TAIL = "(?=$|[ \\t\\u3000:：、.·—\\-|｜_（(【\\[「])";

const CHAPTER_PATTERNS = [
  // 第X章 / 第X节 / 第X回 / 第X卷 / 第X部 / 第X篇（中文数字或阿拉伯数字）
  new RegExp(
    `^${LEADING_SPACE}(第[零一二三四五六七八九十百千万亿两\\d]{1,12}[章节回卷部节篇])${TITLE_TAIL}[^\\n]{0,${MAX_TITLE_LENGTH}}$`,
    "gm"
  ),
  // 序章 / 楔子 / 尾声 等常见非编号标题
  new RegExp(
    `^${LEADING_SPACE}(序章|序言|楔子|引子|尾声|终章|番外|后记|自序|简介)${TITLE_TAIL}[^\\n]{0,${MAX_TITLE_LENGTH}}$`,
    "gm"
  ),
  // Chapter 1 / Part II / Section 3（英文与罗马数字）
  new RegExp(
    `^${LEADING_SPACE}(chapter|part|section)\\s+([0-9]+|[ivxlcIVXLC]+)${TITLE_TAIL}[^\\n]{0,${MAX_TITLE_LENGTH}}$`,
    "gim"
  )
];

// 这些正则带 g 标志且是模块级共享实例，lastIndex 会跨调用残留。
// 每次用前复制一份新的 RegExp，避免 matchAll 从上次位置续扫导致正常章节被漏掉。
function freshPattern(pattern) {
  return new RegExp(pattern.source, pattern.flags);
}

function collectMatches(text) {
  const lines = text.split("\n");
  // 预先算出每行起始偏移，用于判断两个标题之间是否存在实质正文
  const lineStarts = [];
  let cursor = 0;
  for (const line of lines) {
    lineStarts.push(cursor);
    cursor += line.length + 1;
  }

  for (const pattern of CHAPTER_PATTERNS) {
    const matches = [];
    for (const match of text.matchAll(freshPattern(pattern))) {
      const title = match[0].trim();
      if (title.length > MAX_TITLE_LENGTH) {
        continue;
      }
      matches.push({ title, index: match.index ?? 0 });
    }
    if (matches.length >= 2) {
      return dedupeLabeledHeadings(matches, lines, lineStarts);
    }
  }

  return [];
}

/**
 * 合并「装饰框里的章目标签 + 紧随其后的同名正文标题」。
 *
 * 盗版站导出的 TXT 常写成：
 *   ====================
 *   第1章 招新          ← 标签（后面没有正文）
 *   ====================
 *
 *   第1章 招新          ← 真正的标题
 *   江城大学。
 * 两行都命中标题正则，于是每章被切成「27 字的空章 + 真正文」两份，目录翻倍。
 *
 * 判定为重复标签需同时满足：
 *   1. 两者标题完全相同
 *   2. 前者正文去掉空白后为空（或只剩标题自身）
 *   3. 两者之间不超过 LABEL_GAP_LINES 行（正常书的标题不会被隔几十行又重复一次）
 * 满足即丢弃前者。正常书中「同名标题之间夹着大段正文」不会命中条件 2/3，不受影响。
 */
const LABEL_GAP_LINES = 6;

/**
 * 标题归一化：抹掉装饰标点，只留字母数字与 CJK，用于判断两行是否为"同一个标题"。
 * 盗版站的标签行和正文标题常只差装饰符：
 *   `第12章 忠~诚~！`  vs  `第12章 忠诚！`
 *   `第87章 …（310求首订`  vs  `第87章 …（310求首订）`
 * 精确比对会漏掉一半，归一化后才能配对。
 */
function normalizeTitle(title) {
  let out = "";
  for (const ch of title) {
    if (/[a-zA-Z0-9]/.test(ch)) {
      out += ch.toLowerCase();
    } else if (ch >= "\u4e00" && ch <= "\u9fff") {
      out += ch;
    }
  }
  return out;
}

function dedupeLabeledHeadings(matches, lines, lineStarts) {
  const result = [];
  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i];
    const next = matches[i + 1];

    if (!next || normalizeTitle(current.title) !== normalizeTitle(next.title)) {
      result.push(current);
      continue;
    }

    // 前者自身所在行到后者起始行之间的内容
    const fromLine = lines.findIndex((_, idx) => lineStarts[idx] === current.index);
    const toLine = lines.findIndex((_, idx) => lineStarts[idx] === next.index);
    if (fromLine === -1 || toLine === -1 || toLine - fromLine > LABEL_GAP_LINES) {
      result.push(current);
      continue;
    }

    const between = lines
      .slice(fromLine + 1, toLine)
      .join("")
      .replace(/\s+/g, "");
    // 之间没有任何实质正文 → 前者是重复标签，丢弃
    if (!between.length) {
      continue;
    }

    result.push(current);
  }

  return result;
}

/** 在 [from, limit) 内找最近的段落边界，优先空行（\n\n），其次换行（\n） */
function findParagraphBreak(text, from, limit) {
  const window = text.slice(from, limit);
  const doubleBreak = window.indexOf("\n\n");
  if (doubleBreak !== -1) {
    return from + doubleBreak + 2;
  }
  const singleBreak = window.indexOf("\n");
  if (singleBreak !== -1) {
    return from + singleBreak + 1;
  }
  return -1;
}

/**
 * 无目录书的兜底：按段落边界平铺，保证不把段落切成两半。
 * 切点优先落在 [chunkSize*0.8, chunkSize*1.3] 窗口内的第一个段落边界上，
 * 窗口内找不到边界时（例如整段超长无换行）才退化为硬切。
 */
function fallbackChapters(text, chunkSize = FALLBACK_CHUNK_SIZE) {
  const chapters = [];
  const push = (start, end) => {
    const content = text.slice(start, end).trim();
    if (!content.length) {
      return;
    }
    chapters.push({
      id: `fallback-${start}`,
      title: `第 ${chapters.length + 1} 部分`,
      start,
      end,
      content
    });
  };

  let start = 0;
  while (start < text.length) {
    if (text.length - start <= chunkSize) {
      push(start, text.length);
      break;
    }

    const searchFrom = start + Math.floor(chunkSize * 0.8);
    const searchLimit = Math.min(text.length, start + Math.floor(chunkSize * 1.3));
    const breakAt = findParagraphBreak(text, searchFrom, searchLimit);
    const end = breakAt > start ? breakAt : start + chunkSize;

    push(start, end);
    start = end;
  }

  return chapters;
}

/**
 * 解析章节并返回是否走了兜底。
 * @returns {{ chapters: Array<{id:string,title:string,start:number,end:number,content:string}>,
 *             isFallback: boolean }}
 */
export function parseChaptersWithMeta(text) {
  // 先剔除版面分隔线，再做章节识别：否则 `====` 会被算进正文显示在阅读页上。
  // 注意这里只清结构性噪声（整行符号），不清广告词——广告识别靠模式匹配，
  // 误删正文的代价远高于漏掉几行广告，交由用户自行处理。
  const normalized = stripSeparatorLines(text.replace(/\r\n/g, "\n")).trim();
  const matches = collectMatches(normalized);

  if (!matches.length) {
    return { chapters: fallbackChapters(normalized), isFallback: true };
  }

  const chapters = matches
    .map((entry, index) => {
      const start = entry.index;
      const end = matches[index + 1]?.index ?? normalized.length;
      const block = normalized.slice(start, end);
      // content 去掉首行标题本身：界面已在页眉单独显示标题，
      // 正文再重复一遍会显得一格标题 + 一格正文，翻页时尤其明显。
      const bodyStart = block.indexOf("\n");
      const body = bodyStart === -1 ? "" : block.slice(bodyStart + 1);
      return {
        id: `chapter-${index + 1}`,
        title: entry.title,
        start,
        end,
        content: body.trim()
      };
    })
    // 只有标题、没有正文的标签行会被过滤掉，不再生成空章
    .filter((chapter) => chapter.content.length > 0);

  if (!chapters.length) {
    return { chapters: fallbackChapters(normalized), isFallback: true };
  }

  return { chapters, isFallback: false };
}

export function parseChapters(text) {
  return parseChaptersWithMeta(text).chapters;
}

