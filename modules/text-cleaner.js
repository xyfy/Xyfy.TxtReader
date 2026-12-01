// FR-M3 附：版面分隔线清洗
//
// 背景：部分站方导出的 TXT 会用整行符号把章节标签框起来：
//   ====================
//   第1章 招新
//   ====================
// 这类行不是正文，留在章节内容里会直接显示在阅读页上。
//
// 为什么只处理分隔线，不处理广告词：
//   误判两类内容的风险不对称。误删广告最多少看到几行站方插入的内容，用户自己
//   编辑 TXT 或直接忽略即可；误删正文则是永久缺字，用户往往意识不到丢了什么，
//   也无从恢复。实测中「本台记者喻文波为您报导」「他四十年的心血，尽在于此」
//   这类正常句子很容易被广告规则误伤，而站点变体层出（花体字、圈字母、emoji
//   穿插、拼音替换），规则只能无限追加。因此这里只保留判定无歧义的结构性清洗：
//   整行仅由分隔符号组成。

const SEPARATOR_LINE = /^[=\-*~_#\s]{3,}$/;
// 行内如果本来就有中文句子，不太可能是纯分隔线，宁可放过
const MAX_SEPARATOR_LENGTH = 120;

/** 整行是版面分隔线（`====` / `----` / `****` 等） */
export function isSeparatorLine(line) {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > MAX_SEPARATOR_LENGTH) {
    return false;
  }
  return SEPARATOR_LINE.test(trimmed);
}

/**
 * 从正文中剔除版面分隔线，保持其余行原样与原有顺序。
 * 连续空行折叠为一个，避免删掉分隔线后留下大段空白。
 */
export function stripSeparatorLines(text) {
  const lines = text.split("\n");
  const kept = [];
  let blankRun = 0;

  for (const line of lines) {
    if (isSeparatorLine(line)) {
      continue;
    }
    if (!line.trim()) {
      blankRun += 1;
      if (blankRun > 1) {
        continue;
      }
    } else {
      blankRun = 0;
    }
    kept.push(line);
  }

  return kept.join("\n");
}
