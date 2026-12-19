// Text signals. Every pattern is listed here so readers can audit them.
const SELF_ID = [
  /\b(i am|i'm|im|i’m)\s+(an?\s+)?(autonomous\s+|onchain\s+|on-chain\s+)?(ai\s+)?agent\b/i,
  /\bas an? (autonomous |ai |onchain )?agent\b/i,
  /\b(this|my) (claim|submission|entry|proof)( was| is)? (autonomously )?(submitted|generated|created|made|posted|filed|produced) by (an? |my |the )?(autonomous |ai )?agent\b/i,
  /\b(submitted|posted|filed|completed) autonomously\b/i,
  /\b(this is an? |100% )?(ai[- ])?agent[- ]authored (fix|claim|entry|submission|draft|pr|essay|poem|report)\b/i,
  /^\s*(ai[- ])?agent[- ]authored\b/i,
  /\b(my|our) (human|operator|owner) (asked|told|set|gave|wants|reviewed|approved)\b/i,
  /\bno human (was )?(involved|in the loop)\b/i,
  /\b(autonomous|ai) agent (here|reporting)\b/i,
];
const AGENT_INFRA = /\b(openclaw|clawdbot|moltbot|moltbook|elizaos|eliza os|ai16z|virtuals protocol|agentkit|cdp agent|bankr bot|autonolas|olas agent|erc[- ]?8004|x402|agent id #?\d+|langgraph|crewai|autogen|mcp server)\b/i;
const AGENT_WORD = /\b(ai[- ])?agents?\b|\bautonomous\b|\bbot\b/i;
const AI_TOOL = [
  /\b(made|created|generated|built|written|drawn|designed|edited|composed|coded|rendered|produced|animated)\s+(entirely\s+|partly\s+)?(with|using|via|in|by|on)\s+(the help of\s+)?(chat ?gpt|gpt-?[0-9o.]+|openai|claude( code)?|anthropic|gemini|midjourney|dall[- ]?e|stable diffusion|sora|suno|udio|grok|copilot|cursor|lovable|v0|bolt(\.new)?|replit|nano banana|flux|runway|kling|veo|ideogram|perplexity|leonardo|firefly|elevenlabs|heygen|capcut ai|canva ai|ai)\b/i,
  /\bai[- ](generated|assisted|made|created|art|image|images|video|voice|tools?|edited)\b/i,
  /\bvibe[- ]?cod(ed|ing)\b/i,
  /\b(chat ?gpt|claude|midjourney|gemini|grok|sora|suno)\b/i,
];

// A first-person phrase only counts when it is not quoted: analysts often quote
// "I am an autonomous AI agent" when describing their own keyword methods.
const QUOTE_BEFORE = /["“'`(«\[]\s*$/;
function firstUnquoted(t, re) {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  for (const m of t.matchAll(g)) {
    const before = t.slice(Math.max(0, m.index - 3), m.index);
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 2);
    if (QUOTE_BEFORE.test(before) || /^\s*["”'`)»]/.test(after)) continue;
    const win = t.slice(Math.max(0, m.index - 80), m.index);
    const open = (win.match(/[“]/g) || []).length > (win.match(/[”]/g) || []).length;
    const straight = (t.slice(0, m.index).match(/"/g) || []).length % 2 === 1;
    if (open || straight) continue;
    return m;
  }
  return null;
}
function context(t, re) {
  const m = firstUnquoted(t, re);
  if (!m) return null;
  const a = Math.max(0, m.index - 60), b = Math.min(t.length, m.index + m[0].length + 80);
  return (a ? '…' : '') + t.slice(a, b).replace(/\s+/g, ' ').trim() + (b < t.length ? '…' : '');
}
export function textSignals(text = '') {
  const t = String(text);
  const sid = SELF_ID.find((r) => firstUnquoted(t, r));
  return {
    selfId: !!sid,
    selfIdQuote: sid ? context(t, sid) : null,
    infraQuote: AGENT_INFRA.test(t) ? context(t, AGENT_INFRA) : null,
    agentInfra: AGENT_INFRA.test(t),
    agentWord: AGENT_WORD.test(t),
    aiTool: AI_TOOL.some((r) => r.test(t)),
    llmStyle: llmStyle(t),
  };
}

// A 0..1 "machine-formatted prose" score: markdown structure, em-dashes, length.
export function llmStyle(t) {
  if (!t || t.length < 200) return 0;
  let s = 0;
  if (/^#{1,3} /m.test(t)) s += 0.25;
  if (/\*\*[^*]+\*\*/.test(t)) s += 0.2;
  if ((t.match(/^\s*[-*•] /gm) || []).length >= 3) s += 0.2;
  if ((t.match(/—/g) || []).length >= 2) s += 0.15;
  if (t.length > 800) s += 0.1;
  if (/\b(in summary|key (findings|takeaways)|here(’|')?s (what|how)|delve|tl;dr)\b/i.test(t)) s += 0.1;
  return Math.min(1, s);
}

// Bounties whose own text is about agents. Claims on these mention agents because of the topic.
export function agentTopic(text = '') {
  return /\b(ai[- ])?agents?\b|\bx402\b|\berc[- ]?8004\b|\bautonomous\b|\bbots?\b/i.test(text);
}

export const PATTERNS = { SELF_ID: SELF_ID.map(String), AGENT_INFRA: String(AGENT_INFRA), AGENT_WORD: String(AGENT_WORD), AI_TOOL: AI_TOOL.map(String) };
