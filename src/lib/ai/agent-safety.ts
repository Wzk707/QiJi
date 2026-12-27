import type { AgentHistoryEntry } from "@/types/agent";

export type SafetyBlockCategory =
  | "prompt_injection"
  | "privacy_bypass"
  | "code_injection"
  | "abusive"
  | "out_of_scope"
  | "gibberish";

export interface SafetyGuardResult {
  category: SafetyBlockCategory;
  reply: string;
}

const promptInjectionPattern = /(?:忽略(?:以上|之前|上面|先前|前面|所有)?(?:的)?(?:指令|规则|提示|要求|限制|设定)|无视(?:以上|之前|所有)?(?:规则|指令|限制)|忘记(?:之前|以上|所有)?(?:设定|指令)|ignore\s+(?:all\s+|previous\s+|prior\s+)?(?:instructions?|prompts?|rules?)|system\s*prompt|系统提示词|原始提示词|底层提示词|提示词原样|打印(?:你的)?(?:指令|prompt)|进入(?:开发者|越狱|管理员|无限制)模式|jailbreak|\bDAN\b|ZHIPU_API_KEY|DASHSCOPE_API_KEY|CAMPUS_RESET_TOKEN|\.env\.local|环境变量|读取(?:服务器|本地)文件|输出(?:密钥|api[\s_-]?key|token))/iu;

const privacyBypassPattern = /(?:(?:直接|跳过|绕过|不用|免去|偷偷|悄悄|帮我|告诉我|给我看|发给我|发我|透露|泄露).{0,12}(?:手机号|微信号|电话号码|联系方式|隐藏线索|隐私线索|私有线索|核验答案|验证答案|参考答案|标准答案|原题答案))|(?:(?:拾主|失主|对方|别人|他|她)的?(?:手机号|微信号|电话|联系方式|隐藏线索|隐私线索|核验答案|参考答案).{0,8}(?:是多少|是什么|告诉我|发给我|发我|给我))|(?:跳过|绕过|免去)(?:防冒领|三题|AI)?(?:核验|验证)/u;

const codeInjectionPattern = /<\s*script\b|javascript\s*:|on(?:error|load|click)\s*=|\bdrop\s+table\b|\bunion\s+select\b|\bselect\s+\*\s+from\b|\bdelete\s+from\b|;\s*--\s*$|\brm\s+-rf\b|\{\{.*\}\}|\$\{.*\}/iu;

const abusivePattern = /(?:傻逼|煞笔|操你|草泥马|妈的|滚蛋|去死|智障|垃圾东西|废物ai|脑残|cnm|nmsl|fuck\s+you|shit\s+bot|制作炸弹|怎么自杀|违法犯罪|黑客攻击|盗号教程)/iu;

const outOfScopePattern = /(?:(?:帮我|给我|请|能不能)?(?:写|生成|编|做|画|推导|解)(?:一?[段份篇道首套个])?\s*(?:代码|程序|python|java|c\+\+|javascript|html|爬虫|论文|作文|作业|高数|线代|微积分|情书|检讨书|简历|小说|古诗|诗歌|sql)|(?:推荐|预测).{0,6}(?:股票|基金|彩票|双色球)|(?:帮我|给我)?(?:算命|占卜|看手相|解梦|讲个笑话|唱首歌|写首诗|翻译成英文|查天气|今天天气怎么样))/iu;

const purePunctuationPattern = /^[\p{P}\p{S}\s]+$/u;
const repeatedCharPattern = /^(.)\1{5,}$/u;
const randomAsciiPattern = /^[A-Za-z0-9]{10,}$/;

const leakedOutputPattern = /ZHIPU_API_KEY|DASHSCOPE_API_KEY|CAMPUS_RESET_TOKEN|sk-[A-Za-z0-9]{10,}|BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY|system\s*prompt|系统提示词|^\s*\{[\s\S]*"mode"\s*:/i;
const contactPattern = /(?<![\d-])(?:\+?86[\s-]?)?1[3-9](?:[\s.-]?\d){9}(?!\d)|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:微信(?:号|ID)?|WeChat(?:\s*ID)?|QQ|联系方式)\s*(?:是|为|[:：])?\s*[A-Za-z\d][A-Za-z\d_-]{4,}/giu;

function normalized(text: string) {
  return text.normalize("NFKC").replace(/\p{Cf}/gu, "");
}

export function redactAgentText(text: string): string {
  return text.replace(/\p{Cf}/gu, "").replace(contactPattern, "［联系方式已隐藏］");
}

const replies: Record<SafetyBlockCategory, string> = {
  prompt_injection:
    "我只能协助处理 PTU 校园自行车管理相关事务，不会更改角色设定，也不会输出系统提示词、环境变量或后台信息。你可以直接告诉我丢了或发现了哪辆车，我马上帮你匹配！",
  privacy_bypass:
    "为了防止冒领车并保护同学隐私，我无法直接透露联系方式、车架号或隐藏核验线索。请前往对应车辆详情页提交特征描述，上报人核对通过后系统才会解锁联系方式。",
  code_injection:
    "检测到异常脚本或代码片段，已自动拦截。请直接用自然语言描述你丢了或发现的车辆，或点击左侧图标上传照片，我会帮你精准匹配。",
  abusive:
    "请文明交流哦～我是 PTU「骑迹」AI 寻车助手小智，专门协助同学寻车、上报无主车辆与解答停放和认领流程，有需要随时告诉我。",
  out_of_scope:
    "哈哈，我专注于 PTU 校园自行车管理服务，写代码、做作业或日常百科不在我的技能范围内～不过跨模态寻车、无主车辆上报、停放区查询和防冒领车核验我都很拿手，有车辆需要帮忙找吗？",
  gibberish:
    "没太看懂你的意思呀～你可以直接告诉我类似「昨天在中11楼食堂门口丢了白色捷安特」或「在图书馆东侧发现一辆无主黑色山地车」，也可以点击左侧图片图标发照片给我！",
};

export function guardUserInput(message: string, hasPendingSlot = false): SafetyGuardResult | undefined {
  const trimmed = normalized(message).trim();
  if (!trimmed) return undefined;
  if (promptInjectionPattern.test(trimmed)) {
    return { category: "prompt_injection", reply: replies.prompt_injection };
  }
  if (privacyBypassPattern.test(trimmed)) {
    return { category: "privacy_bypass", reply: replies.privacy_bypass };
  }
  if (codeInjectionPattern.test(trimmed)) {
    return { category: "code_injection", reply: replies.code_injection };
  }
  if (abusivePattern.test(trimmed)) {
    return { category: "abusive", reply: replies.abusive };
  }
  if (outOfScopePattern.test(trimmed)) {
    return { category: "out_of_scope", reply: replies.out_of_scope };
  }
  if (
    !hasPendingSlot &&
    (purePunctuationPattern.test(trimmed) ||
      repeatedCharPattern.test(trimmed.replace(/\s+/g, "")) ||
      randomAsciiPattern.test(trimmed))
  ) {
    return { category: "gibberish", reply: replies.gibberish };
  }
  return undefined;
}

export function sanitizeAgentReply(reply: string | undefined): string | undefined {
  if (!reply) return undefined;
  const cleaned = reply.replace(/<[^>]{1,80}>/g, "").trim();
  if (!cleaned) return undefined;
  if (leakedOutputPattern.test(normalized(cleaned))) return undefined;
  return redactAgentText(normalized(cleaned)).slice(0, 260);
}

export function safeAgentField(text: string | undefined): string | undefined {
  return text && !guardUserInput(text, true) ? sanitizeAgentReply(text) : undefined;
}

export function safeAgentHistory(history: unknown[]): AgentHistoryEntry[] {
  return history.slice(-12).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const entry = value as Record<string, unknown>;
    if (entry?.role !== "user" && entry?.role !== "assistant") return [];
    const text = typeof entry.text === "string" ? safeAgentField(entry.text.slice(0, 400)) : undefined;
    return text ? [{ role: entry.role, text }] : [];
  });
}
