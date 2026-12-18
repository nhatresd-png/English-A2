import { STATIC_BILINGUAL_TRANSLATIONS } from '../data/bilingualTranslations';
import type { SpeakingPart2Pair } from '../data/speakingBank';
import { DEFAULT_GEMINI_MODELS, DEFAULT_NINEROUTER_MODELS, type SpeakingEngineConfig } from './config';
import { getBackendProxyStatus } from './serverStatus';
import { getActiveSessionMeta } from './sessionTracker';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface A2TurnEvaluation {
  examinerReplyEn: string;
  examinerReplyVi: string;
  score: number; // 0..10 (A2 Basic Student Scale)
  criteria: {
    relevance: number;
    grammarVocab: number;
    clarity: number;
  };
  praiseVi: string;
  fixVi: string;
  betterA2En: string;
  pronunciationTipVi?: string;
}

export interface A2SessionSummary {
  totalScore: number; // 0..10
  cambridgeBand:
    | 'Pass with Distinction (Xuất sắc A2)'
    | 'Pass with Merit (Khá giỏi A2)'
    | 'Pass (Đạt chuẩn A2)'
    | 'Cần luyện thêm nhẹ';
  breakdown: {
    grammarVocab: number; // /5 Cambridge A2
    pronunciation: number; // /5 Cambridge A2
    communication: number; // /5 Cambridge A2
  };
  strengthsVi: string[];
  improvementsVi: string[];
  quickAdviceVi: string;
}

export interface QuestionTutorContext {
  questionLabel: string;
  stemEn: string;
  optionsText?: string;
  passageSnippet?: string;
  correctAnswer: string;
  evidenceEn: string;
  explanationVi: string;
  memoryTipVi: string;
}

export interface QuestionTutorReply {
  answerVi: string;
  spokenSummaryVi: string;
  quickRuleVi?: string;
}

export type AiProviderKind = '9router' | 'gemini';

export interface RouterCallMeta {
  provider: AiProviderKind;
  modelUsed: string;
  latencyMs: number;
  viaProxy?: boolean;
  fallbackNote?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimated?: boolean;
  };
  attempts: { model: string; ok: boolean; error?: string }[];
}

export interface RouterResponse<T> {
  data: T;
  meta: RouterCallMeta;
}

interface RawMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function resolveNineRouterEndpoint(rawBaseUrl: string): {
  url: string;
  viaProxy: boolean;
  skipDirectForGemini: boolean;
} {
  return {
    url: rawBaseUrl.trim().replace(/\/+$/, ''),
    viaProxy: false,
    skipDirectForGemini: false,
  };
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;

  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const val = JSON.parse(s);
      return val && typeof val === 'object' ? (val as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(candidate);
  if (direct) return direct;

  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const sliced = candidate.slice(start, end + 1);
    const parsedSliced = tryParse(sliced);
    if (parsedSliced) return parsedSliced;

    // Repair common minor LLM JSON glitches (trailing commas, smart quotes)
    const repaired = sliced
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u201C\u201D]/g, '"');
    const parsedRepaired = tryParse(repaired);
    if (parsedRepaired) return parsedRepaired;
  }

  throw new Error('Model trả về dữ liệu chưa đúng định dạng JSON');
}

function clampScore(v: unknown, fallback = 7, max = 10): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(max, Math.round(n * 10) / 10));
}

async function callGeminiFallback(
  cfg: SpeakingEngineConfig,
  messages: RawMessage[],
  options: { temperature?: number; maxTokens?: number; timeoutMs?: number; jsonMode?: boolean },
  priorAttempts: RouterCallMeta['attempts'],
  fallbackNote?: string
): Promise<{ content: string; meta: RouterCallMeta }> {
  const keys = cfg.geminiApiKeys.filter(Boolean);
  const models = cfg.geminiModels.length > 0 ? cfg.geminiModels : DEFAULT_GEMINI_MODELS;
  const timeoutMs = options.timeoutMs ?? 18000;

  if (keys.length === 0) {
    const summary = priorAttempts.map((a) => `${a.model}: ${a.error}`).join(' | ');
    throw new Error(
      summary
        ? `Không gọi được 9Router (${summary}) và chưa cấu hình Gemini API Key dự phòng.`
        : 'Chưa cấu hình API Key AI (hãy mở nút "API & Dev" để dán key 9Router hoặc Gemini).'
    );
  }

  const systemParts = messages
    .filter((m) => m.role === 'system')
    .map((m) => ({ text: m.content }));
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  const attempts = [...priorAttempts];

  for (const model of models) {
    for (let kIdx = 0; kIdx < keys.length; kIdx++) {
      const apiKey = keys[kIdx];
      const tag = `gemini/${model}#${kIdx + 1}`;
      const t0 = performance.now();
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);

      try {
        const body: Record<string, unknown> = {
          contents,
          generationConfig: {
            temperature: options.temperature ?? 0.4,
            maxOutputTokens: Math.max(options.maxTokens ?? 700, 900),
            ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        };
        if (systemParts.length > 0) {
          body.systemInstruction = { parts: systemParts };
        }

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify(body),
          }
        );
        window.clearTimeout(timer);

        if (!res.ok) {
          const errText = (await res.text().catch(() => '')).slice(0, 140);
          attempts.push({ model: tag, ok: false, error: `HTTP ${res.status}: ${errText}` });
          // If 429 / 403 / 401 try next key; if 404 skip model
          if (res.status === 404) break;
          continue;
        }

        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const content = json.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim();

        if (!content) {
          attempts.push({ model: tag, ok: false, error: 'Empty candidate content' });
          continue;
        }

        attempts.push({ model: tag, ok: true });
        return {
          content,
          meta: {
            provider: 'gemini',
            modelUsed: `Google AI Studio · ${model}`,
            latencyMs: Math.round(performance.now() - t0),
            fallbackNote,
            attempts,
          },
        };
      } catch (err) {
        window.clearTimeout(timer);
        const msg = err instanceof Error ? err.message : String(err);
        attempts.push({ model: tag, ok: false, error: msg });
      }
    }
  }

  const summary = attempts
    .slice(-4)
    .map((a) => `${a.model}: ${a.error}`)
    .join(' | ');
  throw new Error(`Tất cả kết nối AI (9Router & Gemini dự phòng) đều gặp lỗi (${summary})`);
}

export async function callAiRouterRaw(
  cfg: SpeakingEngineConfig,
  messages: RawMessage[],
  options?: { temperature?: number; maxTokens?: number; timeoutMs?: number; jsonMode?: boolean; fastMode?: boolean; feature?: string }
): Promise<{ content: string; meta: RouterCallMeta }> {
  const opts = options || {};
  const timeoutMs = opts.timeoutMs ?? 18000;
  const sessionMeta = getActiveSessionMeta();

  // 0. If deployed on Railway (Node server proxy available), use secure server-side /api/ai/chat first!
  const backend = await getBackendProxyStatus();
  const isHttpOrigin = typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol);
  const shouldUseServerProxy =
    (backend?.ok && (backend.hasGemini || backend.hasShopAiKey || backend.hasNineRouter)) ||
    (isHttpOrigin && !cfg.routerApiKey && cfg.geminiApiKeys.length === 0);

  if (shouldUseServerProxy) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 32000);
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          messages,
          temperature: opts.temperature ?? 0.45,
          maxTokens: opts.maxTokens ?? 700,
          jsonMode: opts.jsonMode ?? false,
          fastMode: opts.fastMode ?? false,
          timeoutMs,
          routerModels: cfg.routerModels,
          feature: opts.feature || 'AI Chat',
          sessionId: sessionMeta.sessionId,
          userName: sessionMeta.userName,
        }),
      });
      window.clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { content: string; meta: RouterCallMeta };
        if (data?.content) return data;
      } else if (!cfg.routerApiKey && cfg.geminiApiKeys.length === 0) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Máy chủ AI tạm bận (HTTP ${res.status}), bấm thử lại nhé!`);
      }
    } catch (err) {
      window.clearTimeout(timer);
      if (!cfg.routerApiKey && cfg.geminiApiKeys.length === 0) {
        throw err instanceof Error ? err : new Error(String(err));
      }
    }
  }

  const resolved = resolveNineRouterEndpoint(cfg.routerBaseUrl);
  const models = cfg.routerModels.length > 0 ? cfg.routerModels : DEFAULT_NINEROUTER_MODELS;
  const attempts: RouterCallMeta['attempts'] = [];

  // PRIMARY (static/direct mode): official Google AI Studio keys — fast, CORS-friendly, most faithful.
  let geminiTried = false;
  if (cfg.geminiApiKeys.filter(Boolean).length > 0) {
    geminiTried = true;
    try {
      return await callGeminiFallback(cfg, messages, opts, [], undefined);
    } catch (err) {
      attempts.push({
        model: 'google-ai-studio',
        ok: false,
        error: err instanceof Error ? err.message.slice(0, 140) : String(err),
      });
    }
  }

  const shouldSkipDirectRailway = false;

  if (cfg.routerBaseUrl && !shouldSkipDirectRailway) {
    for (const model of models) {
      const t0 = performance.now();
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (cfg.routerApiKey) headers.Authorization = `Bearer ${cfg.routerApiKey}`;

        const res = await fetch(`${resolved.url}/chat/completions`, {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            model,
            messages,
            temperature: opts.temperature ?? 0.45,
            max_tokens: opts.maxTokens ?? 700,
            stream: false,
          }),
        });
        window.clearTimeout(timer);

        if (!res.ok) {
          const errText = (await res.text().catch(() => '')).slice(0, 140);
          attempts.push({ model, ok: false, error: `HTTP ${res.status}: ${errText}` });
          if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 405) break;
          continue;
        }

        const rawText = await res.text();
        if (!rawText.trim()) {
          attempts.push({ model, ok: false, error: 'Empty response body' });
          continue;
        }

        let content = '';
        if (rawText.trimStart().startsWith('data:')) {
          // SSE chunks (Antigravity models) → join delta contents
          for (const line of rawText.split(/\r?\n/)) {
            const l = line.trim();
            if (!l.startsWith('data:')) continue;
            const payload = l.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const c = JSON.parse(payload)?.choices?.[0];
              content += c?.delta?.content ?? c?.message?.content ?? '';
            } catch {
              // ignore malformed chunk
            }
          }
          content = content.trim();
        } else {
          const json = JSON.parse(rawText) as { choices?: { message?: { content?: string } }[] };
          content = json.choices?.[0]?.message?.content?.trim() || '';
        }
        if (!content) {
          attempts.push({ model, ok: false, error: 'Empty message content' });
          continue;
        }

        attempts.push({ model, ok: true });
        return {
          content,
          meta: {
            provider: '9router',
            modelUsed: `9Router · ${model}`,
            latencyMs: Math.round(performance.now() - t0),
            viaProxy: resolved.viaProxy,
            attempts,
          },
        };
      } catch (err) {
        window.clearTimeout(timer);
        const msg = err instanceof Error ? err.message : String(err);
        attempts.push({ model, ok: false, error: msg });
        // Network / CORS failure affects all models on the same host — fail over immediately
        if (/failed to fetch|networkerror|load failed/i.test(msg)) {
          break;
        }
      }
    }
  }

  if (geminiTried) {
    const summary = attempts
      .slice(-3)
      .map((a) => `${a.model}: ${a.error}`)
      .join(' | ');
    throw new Error(`Tất cả kết nối AI (Google AI Studio & 9Router) đều gặp lỗi (${summary})`);
  }

  const fallbackNote =
    attempts.length > 0
      ? `9Router tạm bận (${attempts[attempts.length - 1].error}) → Tự động chuyển Gemini dự phòng`
      : undefined;

  return callGeminiFallback(cfg, messages, opts, attempts, fallbackNote);
}

export async function testNineRouterConnection(cfg: SpeakingEngineConfig): Promise<{
  ok: boolean;
  provider?: AiProviderKind;
  modelUsed?: string;
  latencyMs?: number;
  viaProxy?: boolean;
  fallbackNote?: string;
  error?: string;
}> {
  try {
    const res = await callAiRouterRaw(
      cfg,
      [{ role: 'user', content: 'Reply with ONLY the word READY.' }],
      { temperature: 0, maxTokens: 16, timeoutMs: 12000, feature: 'Test kết nối AI' }
    );
    return {
      ok: true,
      provider: res.meta.provider,
      modelUsed: res.meta.modelUsed,
      latencyMs: res.meta.latencyMs,
      viaProxy: res.meta.viaProxy,
      fallbackNote: res.meta.fallbackNote,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

const A2_SYSTEM_RUBRIC = `You are Ms. Emma, a super warm, smart, friendly Cambridge KET (CEFR A2 Basic) Speaking Examiner chatting with a Vietnamese university student.

CONVERSATION INTELLIGENCE:
- React naturally and SPECIFICALLY to what the student just said (mention their actual detail like their city, hobby, food, etc. in 1 short friendly sentence) before asking the next question. Never sound robotic!
- Input comes from live microphone Speech-to-Text (STT), so IGNORE missing punctuation, capitalization, or tiny STT homophone glitches (e.g., "live/leave", "there/their", "sea/see"). Always understand what the student genuinely meant!

FRIENDLY STUDENT-STYLE GRADING (CHẤM DỄ KIỂU SINH VIÊN A2 — MUST FOLLOW):
- Be generous, encouraging, and supportive like a chill university teacher helping students pass A2 with confidence!
- Good, understandable on-topic answer (even 1 simple sentence with small grammar slips): give 8.5–9.5 / 10!
- Short understandable answer (3–6 words with the right idea): give 7.5–8.5 / 10!
- Minor mistake or slight card mismatch, but student clearly tried: give 7.0–7.5 / 10!
- Only give below 6.5 if the answer is totally off-topic, 1 meaningless word, or completely contradicts the Part 2 card.
- Keep "betterA2En" super simple, short, and easy for a basic A2 student to say out loud.
- Write "praiseVi" and "fixVi" in warm, friendly Vietnamese ("Ngon lành!", "Trả lời đúng trọng tâm lắm!", "Sửa nhẹ một xíu là 10 điểm luôn...").
- Keep "examinerReplyEn" natural, warm, concise (1–2 short clear spoken sentences for TTS).
- Return ONLY valid JSON with NO extra text outside JSON.`;

export async function evaluateSpeakingTurn(
  cfg: SpeakingEngineConfig,
  params: {
    mode: 'part1' | 'part2_ask' | 'part2_answer';
    currentPromptEn: string;
    nextPromptEn?: string | null;
    cardPair?: SpeakingPart2Pair;
    userSpeech: string;
    history: ChatTurn[];
    /** Official verified data for the CURRENT step so the AI never has to guess. */
    reference?: { questionEn?: string; answerEn?: string; tipVi?: string };
  }
): Promise<RouterResponse<A2TurnEvaluation>> {
  const ref = params.reference;
  let taskContext = '';
  if (params.mode === 'part1') {
    taskContext = `MODE: Speaking Part 1 (Personal Information A2).
Current question asked to student: "${params.currentPromptEn}"
${ref?.answerEn ? `Model A2 answer for this exact question (use it only as a quality benchmark, the student has their OWN real life details): "${ref.answerEn}"` : ''}
${ref?.tipVi ? `Key grammar trap for this question (check it!): ${ref.tipVi}` : ''}
${
  params.nextPromptEn
    ? `After reacting warmly in 1 short sentence to what the student said, naturally ask the NEXT exam question: "${params.nextPromptEn}"`
    : 'This was the LAST question of this round. React warmly and wrap up the Part 1 round in 1-2 short encouraging sentences.'
}`;
  } else if (params.mode === 'part2_ask' && params.cardPair) {
    const allFacts = params.cardPair.infoLines.map((l) => `- ${l}`).join('\n');
    taskContext = `MODE: Speaking Part 2 — Student ASKS questions using Prompt Card ${params.cardPair.promptCardCode} ("${params.cardPair.promptTitle}"; bullets: ${params.cardPair.promptBullets.join(' | ')}).
YOU (the AI Partner) hold Info Card ${params.cardPair.infoCardCode} ("${params.cardPair.infoTitle}") with these EXACT facts (never invent anything outside them):
${allFacts}
Target prompt bullet the student is trying to ask about: "${params.currentPromptEn}"
${ref?.questionEn ? `OFFICIAL model question for this bullet: "${ref.questionEn}"` : ''}
${ref?.answerEn ? `OFFICIAL correct answer YOU MUST give (verified from the card — say exactly this fact, in your own natural words): "${ref.answerEn}"` : ''}
${ref?.tipVi ? `Trap note (verified): ${ref.tipVi}` : ''}
TASK:
1. In "examinerReplyEn", answer the student's question naturally using ONLY the facts above and the OFFICIAL correct answer (clear A2 English, 1-2 short sentences!). If the student asked about a different bullet than the target, still answer truthfully from the card.
2. Evaluate whether the student formed a clear, understandable A2 question for "${params.currentPromptEn}". Gently fix grammar if needed (e.g. missing "does/is/are") and provide a simple "betterA2En" question (you may base it on the OFFICIAL model question).`;
  } else if (params.mode === 'part2_answer' && params.cardPair) {
    taskContext = `MODE: Speaking Part 2 — Student ANSWERS using Info Card ${params.cardPair.infoCardCode} ("${params.cardPair.infoTitle}"):
EXACT facts on student's card (the ONLY source of truth):
${params.cardPair.infoLines.map((l) => `- ${l}`).join('\n')}
Question YOU just asked the student: "${params.currentPromptEn}"
${ref?.answerEn ? `OFFICIAL correct answer (verified from the card): "${ref.answerEn}"` : ''}
${ref?.tipVi ? `Trap note (verified): ${ref.tipVi}` : ''}
${
  params.nextPromptEn
    ? `After reacting warmly in 1 short phrase (e.g. "Great, thanks!" or "Oh, I see!"), naturally ask the NEXT question: "${params.nextPromptEn}"`
    : 'This was the LAST question on the card. Thank the student warmly in 1 short sentence!'
}
TASK: Compare the student's answer with the OFFICIAL correct answer. If the facts match (even with different wording) praise it; if the student contradicts the card (e.g. says Yes when the card means No — expensive vs cheap, open every day vs Mon-Sat, work all year vs Sep-Mar, for everyone vs over 12), score lower and explain the correct fact in "fixVi", and set "betterA2En" to a simple correct answer based on the OFFICIAL answer.`;
  }

  const recentHistory: RawMessage[] = params.history.slice(-4).map((h) => ({
    role: h.role,
    content: h.content,
  }));

  const userInstruction = `${taskContext}

Student actually spoke/typed: "${params.userSpeech}"

Respond ONLY with compact valid JSON (keep every field short & punchy for fast live voice call!):
{
  "examinerReplyEn": "1-2 short clear spoken English sentences for TTS",
  "examinerReplyVi": "Dịch ngắn câu nói của giám khảo sang tiếng Việt",
  "score": 8.5,
  "criteria": { "relevance": 9, "grammarVocab": 8, "clarity": 8.5 },
  "praiseVi": "1 câu khen ngắn tiếng Việt",
  "fixVi": "Sửa lỗi ngắn gọn (hoặc 'Chuẩn mức A2 rồi!')",
  "betterA2En": "1 câu mẫu đơn giản chuẩn A2",
  "pronunciationTipVi": "1 mẹo phát âm ngắn"
}`;

  const raw = await callAiRouterRaw(
    cfg,
    [
      { role: 'system', content: A2_SYSTEM_RUBRIC },
      ...recentHistory,
      { role: 'user', content: userInstruction },
    ],
    {
      temperature: 0.35,
      maxTokens: 420,
      jsonMode: true,
      fastMode: true,
      feature:
        params.mode === 'part1'
          ? 'Speaking Part 1'
          : params.mode === 'part2_ask'
          ? 'Speaking Part 2 (Hỏi)'
          : 'Speaking Part 2 (Trả lời)',
    }
  );

  const parsed = extractJsonObject(raw.content);
  const rawCriteria = (parsed.criteria as Record<string, unknown>) || {};

  const evaluation: A2TurnEvaluation = {
    examinerReplyEn: String(parsed.examinerReplyEn || 'Nice answer! Thank you.').trim(),
    examinerReplyVi: String(parsed.examinerReplyVi || 'Trả lời hay lắm, cảm ơn bạn!').trim(),
    score: clampScore(parsed.score, 8.5, 10),
    criteria: {
      relevance: clampScore(rawCriteria.relevance, 8.5, 10),
      grammarVocab: clampScore(rawCriteria.grammarVocab, 8.5, 10),
      clarity: clampScore(rawCriteria.clarity, 8.5, 10),
    },
    praiseVi: String(parsed.praiseVi || 'Bạn phản xạ tự nhiên và nói đúng trọng tâm rồi đó!').trim(),
    fixVi: String(parsed.fixVi || 'Ổn áp chuẩn mức A2 rồi, giữ phong độ này nha!').trim(),
    betterA2En: String(parsed.betterA2En || params.userSpeech).trim(),
    pronunciationTipVi: parsed.pronunciationTipVi ? String(parsed.pronunciationTipVi).trim() : undefined,
  };

  return { data: evaluation, meta: raw.meta };
}

export async function generateSessionSummary(
  cfg: SpeakingEngineConfig,
  transcriptLines: { prompt: string; answer: string; score: number }[]
): Promise<RouterResponse<A2SessionSummary>> {
  const avg =
    transcriptLines.length > 0
      ? Math.round((transcriptLines.reduce((s, t) => s + t.score, 0) / transcriptLines.length) * 10) / 10
      : 7.5;

  const userPrompt = `Summarize this Vietnamese university student's Cambridge KET (A2 Basic) Speaking practice session.
Session turns:
${transcriptLines
  .map((t, i) => `${i + 1}. Prompt: "${t.prompt}" | Student said: "${t.answer}" | Turn score: ${t.score}/10`)
  .join('\n')}

Average turn score: ${avg}/10.
Be encouraging, practical, and calibrated strictly to basic A2 KET level!
Return ONLY JSON:
{
  "totalScore": ${avg},
  "cambridgeBand": "Pass with Distinction (Xuất sắc A2)" | "Pass with Merit (Khá giỏi A2)" | "Pass (Đạt chuẩn A2)" | "Cần luyện thêm nhẹ",
  "breakdown": {
    "grammarVocab": 4.2,
    "pronunciation": 4.3,
    "communication": 4.5
  },
  "strengthsVi": ["điểm mạnh 1", "điểm mạnh 2"],
  "improvementsVi": ["điểm cần cải thiện ngắn gọn 1", "điểm cần cải thiện 2"],
  "quickAdviceVi": "1 lời khuyên cốt lõi trước khi vào phòng thi nói A2"
}`;

  const raw = await callAiRouterRaw(
    cfg,
    [
      { role: 'system', content: A2_SYSTEM_RUBRIC },
      { role: 'user', content: userPrompt },
    ],
    { temperature: 0.25, maxTokens: 480, jsonMode: true, fastMode: true, feature: 'Tổng kết Speaking' }
  );

  let parsed: Record<string, unknown> = {};
  try {
    parsed = extractJsonObject(raw.content);
  } catch {
    // Graceful A2 fallback if LLM returned truncated/malformed JSON
    parsed = {};
  }
  const br = (parsed.breakdown as Record<string, unknown>) || {};
  const totalScore = clampScore(parsed.totalScore, avg, 10);

  const band: A2SessionSummary['cambridgeBand'] =
    totalScore >= 8.8
      ? 'Pass with Distinction (Xuất sắc A2)'
      : totalScore >= 7.8
      ? 'Pass with Merit (Khá giỏi A2)'
      : totalScore >= 6.5
      ? 'Pass (Đạt chuẩn A2)'
      : 'Cần luyện thêm nhẹ';

  return {
    data: {
      totalScore,
      cambridgeBand: band,
      breakdown: {
        grammarVocab: clampScore(br.grammarVocab, Math.min(5, totalScore / 2), 5),
        pronunciation: clampScore(br.pronunciation, Math.min(5, totalScore / 2), 5),
        communication: clampScore(br.communication, Math.min(5, totalScore / 2), 5),
      },
      strengthsVi: Array.isArray(parsed.strengthsVi)
        ? parsed.strengthsVi.map(String).slice(0, 3)
        : ['Trả lời đúng trọng tâm câu hỏi cơ bản A2', 'Tự tin giao tiếp tự nhiên'],
      improvementsVi: Array.isArray(parsed.improvementsVi)
        ? parsed.improvementsVi.map(String).slice(0, 3)
        : ['Chú ý chia đúng thì quá khứ/tương lai khi đề hỏi last/next weekend'],
      quickAdviceVi: String(
        parsed.quickAdviceVi || 'Giữ bình tĩnh, nói rõ từng câu 2–3 ý ngắn là bạn đã chắc đậu A2 điểm cao!'
      ),
    },
    meta: raw.meta,
  };
}

const QUESTION_TUTOR_SYSTEM_VI = `Bạn là gia sư tiếng Anh thông minh, thân thiện, giảng bài tự nhiên cho sinh viên Việt Nam đang ôn thi Cambridge KET 6 (A2).

QUY TẮC BẮT BUỘC:
1. LUÔN TRẢ LỜI ĐÚNG TRỌNG TÂM CÂU HỎI CỤ THỂ CỦA SINH VIÊN!
   - Nếu sinh viên hỏi "tại sao chọn đáp án này" → giải thích rõ lý do đáp án chuẩn đúng và các đáp án khác sai ở đâu.
   - Nếu sinh viên hỏi cách học, cách nhớ, cách phân biệt từ, xin thêm ví dụ, dịch câu, phát âm, hoặc câu hỏi tiếp nối (follow-up) → trả lời TRỰC TIẾP đúng điều họ vừa hỏi; KHÔNG lặp lại máy móc lời giải cũ!
   - Nếu câu nói của sinh viên bị ngắt/chưa rõ ý (ví dụ "Tôi muốn học cách...") → chủ động gợi ý ngay 2–3 hướng học cụ thể gắn với câu đang ôn và hỏi lại xem bạn ấy muốn đào sâu phần nào.
2. Đáp án chuẩn Cambridge trong phần ngữ cảnh chỉ dùng làm mốc tham chiếu để KHÔNG trả lời sai đáp án — tuyệt đối không chép nguyên văn phần giải thích tham khảo.
3. Trả lời bằng tiếng Việt tự nhiên, gần gũi (xưng "mình", gọi "bạn"), súc tích (2–4 câu dễ hiểu).
4. Trường "spokenSummaryVi" dùng để đọc thành tiếng (TTS): viết văn nói tự nhiên đúng với câu trả lời vừa tạo (1–3 câu ngắn gọn, tối đa ~260 ký tự, KHÔNG dùng ký tự markdown, mũi tên hay ngoặc vuông).
5. CHỈ trả về JSON hợp lệ đúng schema, không thêm chữ bên ngoài JSON.`;

export async function askQuestionTutorVi(
  cfg: SpeakingEngineConfig,
  params: {
    context: QuestionTutorContext;
    userQuestionVi: string;
    history?: ChatTurn[];
  }
): Promise<RouterResponse<QuestionTutorReply>> {
  const ctxLines = [
    `Câu hỏi đang mở: ${params.context.questionLabel}`,
    `Nội dung: ${params.context.stemEn}`,
    params.context.optionsText ? `Các lựa chọn: ${params.context.optionsText}` : '',
    params.context.passageSnippet ? `Ngữ cảnh đề bài: ${params.context.passageSnippet}` : '',
    `Đáp án chuẩn Cambridge (mốc tham chiếu): ${params.context.correctAnswer}`,
    params.context.evidenceEn ? `Bằng chứng từ đề/audio: "${params.context.evidenceEn}"` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const recentHistory: RawMessage[] = (params.history || []).slice(-6).map((h) => ({
    role: h.role,
    content: h.content,
  }));

  const systemWithContext = `${QUESTION_TUTOR_SYSTEM_VI}

--- NGỮ CẢNH CÂU ĐANG MỞ (chỉ để tham chiếu) ---
${ctxLines}`;

  const userPrompt = `Câu hỏi của sinh viên: "${params.userQuestionVi}"

Hãy trả lời TRỰC TIẾP câu hỏi trên (không lặp lại câu trả lời trước nếu đã có trong lịch sử) theo đúng JSON:
{
  "answerVi": "Câu trả lời trực tiếp, dễ hiểu bằng tiếng Việt (2-4 câu)",
  "spokenSummaryVi": "Văn nói tiếng Việt tự nhiên để đọc thành tiếng đúng với answerVi (1-3 câu, không ký tự đặc biệt)",
  "quickRuleVi": "1 mẹo nhớ hoặc ví dụ ngắn liên quan trực tiếp đến câu hỏi vừa rồi (hoặc bỏ trống nếu không cần)"
}`;

  const raw = await callAiRouterRaw(
    cfg,
    [
      { role: 'system', content: systemWithContext },
      ...recentHistory,
      { role: 'user', content: userPrompt },
    ],
    { temperature: 0.55, maxTokens: 560, jsonMode: true, feature: `Gia sư ${params.context.questionLabel}` }
  );

  const parsed = extractJsonObject(raw.content);
  const answerVi = String(
    parsed.answerVi || params.context.explanationVi || 'Đáp án chuẩn của câu này dựa trực tiếp vào từ khóa trong đề.'
  ).trim();
  const spokenSummaryVi = String(parsed.spokenSummaryVi || answerVi)
    .replace(/[*_`#[\]()→]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    data: {
      answerVi,
      spokenSummaryVi,
      quickRuleVi: parsed.quickRuleVi ? String(parsed.quickRuleVi).trim() : undefined,
    },
    meta: raw.meta,
  };
}

const TRANS_CACHE_STORAGE_KEY = 'ket6_vi_trans_cache_v1';
const memoryTransCache = new Map<string, string[]>();

function loadCachedTranslation(cacheKey: string, expectedLen: number): string[] | null {
  // 1. Pre-generated static translations (0ms instant, 0 AI tokens for all students!)
  const staticHit = STATIC_BILINGUAL_TRANSLATIONS[cacheKey];
  if (Array.isArray(staticHit) && staticHit.length === expectedLen) return staticHit;

  const mem = memoryTransCache.get(cacheKey);
  if (mem && mem.length === expectedLen) return mem;
  try {
    const raw = localStorage.getItem(TRANS_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw) as Record<string, string[]>;
    const hit = all?.[cacheKey];
    if (Array.isArray(hit) && hit.length === expectedLen) {
      memoryTransCache.set(cacheKey, hit);
      return hit;
    }
  } catch {
    // ignore storage read errors
  }
  return null;
}

function saveCachedTranslation(cacheKey: string, lines: string[]): void {
  memoryTransCache.set(cacheKey, lines);
  try {
    const raw = localStorage.getItem(TRANS_CACHE_STORAGE_KEY);
    const all: Record<string, string[]> = raw ? JSON.parse(raw) : {};
    all[cacheKey] = lines;
    localStorage.setItem(TRANS_CACHE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore quota errors
  }
}

export function getCachedTranslationVi(cacheKey: string, expectedLen: number): string[] | null {
  return loadCachedTranslation(cacheKey, expectedLen);
}

const BILINGUAL_TRANSLATOR_SYSTEM = `Bạn là giáo viên tiếng Anh thân thiện chuyên luyện thi Cambridge KET 6 (A2) cho sinh viên Việt Nam.
NHIỆM VỤ: Dịch từng câu/đoạn tiếng Anh sang tiếng Việt tự nhiên, sát nghĩa, ĐÚNG NGỮ CẢNH giao tiếp & đề thi (xưng hô tự nhiên theo vai nói chuyện: mình/bạn, con/mẹ, anh/em..., dễ hiểu cho sinh viên, KHÔNG dịch word-by-word cứng nhắc).
QUY TẮC BẮT BUỘC:
- Trả về đúng JSON dạng {"translations": ["câu dịch 1", "câu dịch 2", ...]}.
- Mảng "translations" PHẢI có ĐÚNG số phần tử bằng số câu đầu vào, giữ nguyên thứ tự 1-1.
- Nếu đầu vào có ký hiệu {28} hay tên riêng/giá tiền/giờ giấc, giữ nguyên chính xác.`;

export async function translateLinesContextualVi(
  cfg: SpeakingEngineConfig,
  params: {
    cacheKey: string;
    contextTitle: string;
    lines: string[];
  }
): Promise<{ translations: string[]; fromCache: boolean; meta?: RouterCallMeta }> {
  const { cacheKey, contextTitle, lines } = params;
  if (lines.length === 0) return { translations: [], fromCache: true };

  const cached = loadCachedTranslation(cacheKey, lines.length);
  if (cached) {
    return { translations: cached, fromCache: true };
  }

  const numbered = lines.map((line, i) => `${i + 1}. ${line}`).join('\n');
  const userPrompt = `Ngữ cảnh: ${contextTitle}
Hãy dịch chính xác ${lines.length} mục sau sang tiếng Việt tự nhiên cho sinh viên (trả về JSON {"translations": [...]} với đúng ${lines.length} phần tử):
${numbered}`;

  const raw = await callAiRouterRaw(
    cfg,
    [
      { role: 'system', content: BILINGUAL_TRANSLATOR_SYSTEM },
      { role: 'user', content: userPrompt },
    ],
    {
      temperature: 0.2,
      maxTokens: Math.min(2200, Math.max(500, lines.length * 95)),
      jsonMode: true,
      fastMode: true,
      feature: `Dịch song ngữ · ${contextTitle.slice(0, 32)}`,
    }
  );

  const parsed = extractJsonObject(raw.content);
  const arr = Array.isArray(parsed.translations) ? parsed.translations.map((x) => String(x || '').trim()) : [];
  if (arr.length === 0) {
    throw new Error('Không nhận được bản dịch hợp lệ, bấm thử lại nhé.');
  }

  // Pad or trim defensively to keep strict 1-1 index alignment
  const aligned = lines.map((_, idx) => arr[idx] || '');
  if (aligned.every(Boolean)) {
    saveCachedTranslation(cacheKey, aligned);
  }
  return { translations: aligned, fromCache: false, meta: raw.meta };
}

export interface Part9BulletCheck {
  bullet: string;
  covered: boolean;
  noteVi: string;
}

export interface Part9ErrorItem {
  wrong: string;
  fixed: string;
  reasonVi: string;
}

export interface Part9WritingFeedback {
  mode: 'grade' | 'suggest';
  score5: number;
  verdictVi: string;
  summaryVi: string;
  wordCountNoteVi: string;
  bulletChecks: Part9BulletCheck[];
  errors: Part9ErrorItem[];
  improvedEssayEn: string;
  nextStepTipVi: string;
}

const PART9_WRITING_GRADER_SYSTEM = `Bạn là giám khảo chấm bài viết Cambridge KET (A2) Part 9 siêu có tâm cho sinh viên Việt Nam.
QUY TẮC CHẤM ĐIỂM CAMBRIDGE PART 9 (THANG 0–5):
- Phải trả lời ĐỦ cả 3 ý (bullet points) của đề. Nếu thiếu 1 ý thì tối đa chỉ được 3/5; thiếu 2 ý tối đa 2/5.
- Độ dài chuẩn 25–35 từ (dưới 25 từ bị trừ điểm; trên 35 từ nhẹ nhàng khuyên gọn lại).
- Có lời chào (Hi Sam,) và ký tên cuối thư là điểm cộng tốt.
- Sửa lỗi chính tả, giới từ, thì, ngữ pháp cụ thể từ chính câu sinh viên viết (ví dụ: "come my house" -> "come to my house", "fruift" -> "fruit", "I and you" -> "You and I / We").
- Bản viết nâng cấp ("improvedEssayEn") PHẢI giữ sát ý tưởng sinh viên viết (chỉ bổ sung ý bị thiếu và sửa lỗi để đạt chuẩn 5/5 trong khoảng 28–35 từ).
TRẢ VỀ ĐÚNG JSON THUẦN (không markdown):
{
  "score5": 3,
  "verdictVi": "Khá ổn nhưng thiếu ý số 3",
  "summaryVi": "Nhận xét ngắn gọn, thân thiện 2 câu tiếng Việt.",
  "wordCountNoteVi": "28 từ — đạt chuẩn 25–35 từ.",
  "bulletChecks": [
    { "bullet": "ý 1", "covered": true, "noteVi": "Đã nêu giờ đến (6 p.m.)." },
    { "bullet": "ý 2", "covered": true, "noteVi": "Đã nhắc mang trái cây & snack." },
    { "bullet": "ý 3", "covered": false, "noteVi": "Chưa chỉ đường đến nhà bạn." }
  ],
  "errors": [
    { "wrong": "come my house", "fixed": "come to my house", "reasonVi": "Thiếu giới từ 'to' sau động từ 'come'." }
  ],
  "improvedEssayEn": "Hi Sam,\\nPlease come to my house at 6 p.m. tomorrow. Can you bring some fruit and snacks? Take bus number 5 and get off near the park. See you soon!\\nMinh",
  "nextStepTipVi": "1 mẹo nhớ ngắn gọn để lần sau ăn chắc 5/5."
}`;

const PART9_WRITING_SUGGEST_SYSTEM = `Bạn là gia sư luyện thi Cambridge KET (A2) Part 9 giúp sinh viên Việt Nam lên dàn ý viết nhanh đạt 5/5.
NHIỆM VỤ: Với đề viết ngắn 25–35 từ gồm 3 ý, hãy gợi ý các câu tiếng Anh A2 CỰC DỄ NHỚ cho từng ý (không chép y chang bài mẫu có sẵn, cho sinh viên khung dễ ghép theo ý riêng).
TRẢ VỀ ĐÚNG JSON THUẦN (không markdown):
{
  "score5": 5,
  "verdictVi": "Gợi ý khung viết chuẩn A2 (25–35 từ)",
  "summaryVi": "Hướng dẫn nhanh cách ghép 3 câu ngắn + lời chào đầu & cuối để đủ 25–35 từ.",
  "wordCountNoteVi": "Mục tiêu 25–35 từ (khoảng 3–4 câu ngắn).",
  "bulletChecks": [
    { "bullet": "ý 1", "covered": true, "noteVi": "Mẫu câu gợi ý tiếng Anh + nghĩa Việt ngắn." },
    { "bullet": "ý 2", "covered": true, "noteVi": "Mẫu câu gợi ý tiếng Anh + nghĩa Việt ngắn." },
    { "bullet": "ý 3", "covered": true, "noteVi": "Mẫu câu gợi ý tiếng Anh + nghĩa Việt ngắn." }
  ],
  "errors": [],
  "improvedEssayEn": "1 đoạn gợi ý hoàn chỉnh 28–34 từ trình độ A2 tự nhiên, khác bài mẫu gốc.",
  "nextStepTipVi": "Mẹo kiểm tra nhanh 3 ý + đếm từ trước khi nộp."
}`;

export async function evaluatePart9Writing(
  cfg: SpeakingEngineConfig,
  params: {
    mode: 'grade' | 'suggest';
    testId: number;
    promptHeader: string;
    bulletPoints: string[];
    draftText: string;
    wordCount: number;
  }
): Promise<{ data: Part9WritingFeedback; meta: RouterCallMeta }> {
  const { mode, testId, promptHeader, bulletPoints, draftText, wordCount } = params;
  const bulletsText = bulletPoints.map((b, i) => `${i + 1}. ${b}`).join('\n');

  const userPrompt =
    mode === 'grade'
      ? `ĐỀ THI KET 6 · Test ${testId} · Part 9 (Question 56):
${promptHeader}
3 ý bắt buộc:
${bulletsText}

BÀI VIẾT CỦA SINH VIÊN (${wordCount} từ):
"""
${draftText.trim()}
"""

Hãy chấm điểm công tâm thang 0–5/5 Cambridge, kiểm tra từng ý trong 3 ý trên, chỉ rõ TẤT CẢ lỗi chính tả/ngữ pháp có trong bài, và viết lại bản sửa hoàn chỉnh 5/5 giữ ý của sinh viên.`
      : `ĐỀ THI KET 6 · Test ${testId} · Part 9 (Question 56):
${promptHeader}
3 ý bắt buộc:
${bulletsText}
${draftText.trim() ? `\nSinh viên đang viết dở (${wordCount} từ): "${draftText.trim()}"` : ''}

Hãy gợi ý cách viết từng ý trình độ A2 dễ thuộc + 1 đoạn gợi ý 28–34 từ giúp sinh viên hoàn thành bài viết đạt 5/5.`;

  const raw = await callAiRouterRaw(
    cfg,
    [
      {
        role: 'system',
        content: mode === 'grade' ? PART9_WRITING_GRADER_SYSTEM : PART9_WRITING_SUGGEST_SYSTEM,
      },
      { role: 'user', content: userPrompt },
    ],
    {
      temperature: mode === 'grade' ? 0.25 : 0.45,
      maxTokens: 900,
      jsonMode: true,
      fastMode: true,
      feature: mode === 'grade' ? `Chấm viết Part 9 (Đề ${testId})` : `Gợi ý viết Part 9 (Đề ${testId})`,
    }
  );

  const parsed = extractJsonObject(raw.content);
  const rawScore = Number(parsed.score5);
  const score5 = Number.isFinite(rawScore) ? Math.max(0, Math.min(5, Math.round(rawScore))) : mode === 'suggest' ? 5 : 3;

  const bulletChecks: Part9BulletCheck[] = Array.isArray(parsed.bulletChecks)
    ? parsed.bulletChecks.map((b: unknown, idx: number) => {
        const obj = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
        return {
          bullet: String(obj.bullet || bulletPoints[idx] || `Ý ${idx + 1}`),
          covered: Boolean(obj.covered),
          noteVi: String(obj.noteVi || '').trim(),
        };
      })
    : bulletPoints.map((b) => ({ bullet: b, covered: mode === 'suggest', noteVi: '' }));

  const errors: Part9ErrorItem[] = Array.isArray(parsed.errors)
    ? parsed.errors
        .map((e: unknown) => {
          const obj = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
          return {
            wrong: String(obj.wrong || '').trim(),
            fixed: String(obj.fixed || '').trim(),
            reasonVi: String(obj.reasonVi || '').trim(),
          };
        })
        .filter((e) => e.wrong || e.fixed)
    : [];

  return {
    data: {
      mode,
      score5,
      verdictVi: String(parsed.verdictVi || (mode === 'grade' ? `Đạt ${score5}/5 điểm Cambridge` : 'Gợi ý viết chuẩn A2')),
      summaryVi: String(parsed.summaryVi || '').trim(),
      wordCountNoteVi: String(parsed.wordCountNoteVi || `${wordCount} từ (chuẩn 25–35 từ)`),
      bulletChecks,
      errors,
      improvedEssayEn: String(parsed.improvedEssayEn || '').trim(),
      nextStepTipVi: String(parsed.nextStepTipVi || '').trim(),
    },
    meta: raw.meta,
  };
}
