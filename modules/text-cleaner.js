// FR-M3 附：通篇文本清洗（版面分隔线与站点广告行）
//
// 背景：盗版站导出的 TXT 常带两类"非正文"内容，混在正文里会让阅读器显示脏字：
//   1. 版面分隔线：`====================` 这种整行符号，用来框住章节标签
//   2. 站点广告：`查看最新章节，请访问s🎺to55.c💻om`，夹在段落之间
// 两类都只在"独占一行"且"整行都像装饰/广告"时才处理，避免误伤正文。
//
// 设计原则（不误伤其它书）：
//   - 分隔线：整行只由 = - * ~ _ # 与空白组成、且长度 ≥ 3。正常小说正文不会有这种行。
//   - 广告行：必须同时命中「引流动作词」与「站点特征」，且整行不超过 48 字。
//     单靠"访问"二字会误伤「继续前往下座避难城」这类正常叙述，故必须双条件。

const SEPARATOR_LINE = /^[=\-*~_#\s]{3,}$/;
// 行内如果本来就有中文句子，不太可能是纯分隔线，宁可放过
const MAX_SEPARATOR_LENGTH = 120;

const MAX_AD_LINE_LENGTH = 50;
// 引流站广告的核心特征不是域名（变体无穷：花体/圈字母/emoji 穿插/拼音），
// 而是"服务性表述"——正文叙述几乎不会出现「为您提供最快更新」这种话术。
// 因此以话术为主判据，域名/站点名只作辅助。
const AD_PHRASES = [
  /(为您|让您|请您?|立即|欢迎)(访问|前往|阅读|提供|带来|呈现|收藏|关注)/,
  /(为您|让您).{0,6}(提供|带来|呈现|不错过|轻松|畅享|尽享)/,
  /(提供|更新|呈现).{0,3}(最快|最新)(的)?(更新|小说|章节|内容)/,
  /(最快|最新)(的)?(更新|小说|章节)/,
  /本章节?来源于/,
  /(请|立即|欢迎)?(访问|前往).{0,12}(阅读|书城|小说网|获取|查看|最新章节)/,
  // 「尽在 XX」后面必须紧跟站点/内容词；「尽在于此」这类正常表达不命中
  /(尽在|都在)(?!于).{0,6}(阅读|书城|小说网|最新|章节|内容)/,
  /(阅读|查看|观看)(更多|本书).{0,8}内容.{0,6}尽在/,
  /(不错过).{0,8}(更新|章节|精彩)/,
  // 「精彩不容错过」「提醒您查看最新内容」「请到…查看完整章节」——正文不会这样自我介绍
  /(精彩|好书|内容)不容错过/,
  /(不再|别)错过.{0,4}(更新|章节|精彩)/,
  /(更新最快|最快更新).{0,6}(精彩|不停|小说)/,
  /提醒(您|你).{0,6}(查看|阅读)/,
  /(请到|请进|请登录|请访问).{0,14}(查看|阅读|获取)/,
];

// 第二类：站名 + 内容词的组合。单看内容词会误伤正文，必须同行带站点名才算广告。
const AD_SITE_NAME = /(sto\d+|situ|sitù|思兔|兔兔|思维兔|阅思读兔|思免|yuedu|yuèdú|yue\s*d[uù]|www|https?|\bcom\b|\bnet\b)/i;
const AD_CONTENT_WORD = /(阅读更多|精彩内容|完整内容|最新小说|最新章节|最好看|全集)/;
// 整行必须"像广告"：去掉站点名与标点后，剩余字数很少（广告通常 10~30 字）
const AD_MAX_CJK_AFTER_SITE = 24;
const SITE_TOKEN = /(sto\d+|situ|sitù|思兔|兔兔|思维兔|阅思读兔|思免|yuedu|yuèdú|yue\s*d[uù]|www|https?|\bcom\b|\bnet\b)/gi;
const AD_META = /^(来源|目录章节数|生成时间|更新时间|下载时间)\s*[:：]/;

function normalizeForAdDetection(line) {
  // 先做 NFKC 折叠：把全角（ＳＴＯ５５．ＣＯＭ）、数学花体（𝐒𝐓𝐎𝟓𝟓）、
  // 圈字母（ⓈⓉⓄ）等兼容字符还原成普通 ASCII，否则站点名认不出来。
  return line.normalize("NFKC");
}

/** 整行是版面分隔线（`====` / `----` / `****` 等） */
export function isSeparatorLine(line) {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > MAX_SEPARATOR_LENGTH) {
    return false;
  }
  return SEPARATOR_LINE.test(trimmed);
}

/** 整行是站点广告 / 导出元信息 */
export function isAdLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > MAX_AD_LINE_LENGTH) {
    return false;
  }
  if (AD_META.test(trimmed)) {
    return true;
  }
  // 系统提示（【…】）与对白（“…”）是正文的一部分，不参与广告判定，
  // 否则「【你获得…奖励】」这类系统消息会被误伤。
  if (/^[【[].*[】\]]$/.test(trimmed) || /^“.*”$/.test(trimmed)) {
    return false;
  }

  const folded = normalizeForAdDetection(trimmed);
  // 广告站名常被 emoji 打断（s🎺to55.c💻om），再压一版"只留字母数字与汉字"的紧凑文本用于站名判断
  const compact = folded.replace(/[^\p{L}\p{N}]+/gu, "");
  const matched = AD_PHRASES.some((pattern) => pattern.test(folded));
  // 「站名 + 内容词」组合也需要判为广告，但同样受下方字数约束
  const siteWithContent = AD_SITE_NAME.test(compact) && AD_CONTENT_WORD.test(folded);
  if (!matched && !siteWithContent) {
    return false;
  }

  // 辅助约束：剥离站点名后剩下的中文不宜过多，避免把「长句里恰好有广告话术」误判。
  // 用紧凑文本（去掉 emoji/标点）来算，否则 emoji 打断的站名会让字数虚高。
  const withoutSite = compact.replace(SITE_TOKEN, "");
  const cjkCount = (withoutSite.match(/[\u4e00-\u9fff]/g) || []).length;
  return cjkCount <= AD_MAX_CJK_AFTER_SITE;
}

/** 该行是否应整体丢弃（分隔线或广告） */
export function isNoiseLine(line) {
  return isSeparatorLine(line) || isAdLine(line);
}

/**
 * 从正文中剔除噪声行，保持其余行原样与原有顺序。
 * 连续空行折叠为一个，避免删广告后留下大段空白。
 */
export function stripNoiseLines(text) {
  const lines = text.split("\n");
  const kept = [];
  let blankRun = 0;

  for (const line of lines) {
    if (isNoiseLine(line)) {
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
