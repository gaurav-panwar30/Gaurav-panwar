import {
  AiCategorySuggestion,
  AiDuplicateHint,
  AiPhotoCheckResult,
  AiTranslationResult,
  ComplaintCategory,
  Language,
} from '../types/jalmitra';

export type AiResponse<T> =
  | { ok: true; data: T }
  | { ok: false; notice: string };

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function runAiPhotoCheck(
  imageBase64: string,
  description: string
): Promise<AiResponse<AiPhotoCheckResult>> {
  try {
    const res = await fetchWithTimeout('/api/ai/photo-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64,
        mimeType: 'image/jpeg',
        description,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        notice: json.error || 'AI photo check unavailable — continuing manually.',
      };
    }
    return {
      ok: true,
      data: {
        looksLikeWaterPoint: json.looksLikeWaterPoint,
        visibleDamage: json.visibleDamage,
        matchesDescription: json.matchesDescription,
        note: json.note,
        checkedAt: Date.now(),
      },
    };
  } catch {
    return {
      ok: false,
      notice: 'Network or AI service unavailable — continuing with manual photo upload.',
    };
  }
}

export async function runAiSuggestCategory(
  description: string
): Promise<AiResponse<AiCategorySuggestion>> {
  try {
    const res = await fetchWithTimeout('/api/ai/suggest-category', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description }),
    });
    const json = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        notice: json.error || 'AI suggestion unavailable — please choose a category manually.',
      };
    }
    return {
      ok: true,
      data: {
        suggestedCategory: json.suggestedCategory as ComplaintCategory,
        suggestedSeverity: json.suggestedSeverity,
        reasoning: json.reasoning,
        checkedAt: Date.now(),
      },
    };
  } catch {
    return {
      ok: false,
      notice: 'AI category suggestion unavailable — please choose a category manually.',
    };
  }
}

export async function runAiDuplicateHint(
  newDescription: string,
  candidates: Array<{ id: string; category: string; description: string }>
): Promise<AiResponse<AiDuplicateHint>> {
  try {
    const res = await fetchWithTimeout('/api/ai/duplicate-hint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newDescription, candidates }),
    });
    const json = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        notice: json.error || 'AI duplicate hint unavailable — check rule-based match.',
      };
    }
    return {
      ok: true,
      data: {
        likelySameProblem: Boolean(json.likelySameProblem),
        matchedComplaintId: json.matchedComplaintId || null,
        reason: json.reason,
        checkedAt: Date.now(),
      },
    };
  } catch {
    return {
      ok: false,
      notice: 'AI duplicate hint unavailable — check rule-based match.',
    };
  }
}

export async function runAiTranslateAndSummarize(
  text: string,
  targetLang: Language
): Promise<AiResponse<AiTranslationResult>> {
  try {
    const res = await fetchWithTimeout('/api/ai/translate-summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, targetLang }),
    });
    const json = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        notice: json.error || 'AI translation unavailable — original text shown.',
      };
    }
    return {
      ok: true,
      data: {
        targetLang,
        translatedText: json.translatedText,
        oneLineSummary: json.oneLineSummary,
        checkedAt: Date.now(),
      },
    };
  } catch {
    return {
      ok: false,
      notice: 'AI translation unavailable — original text shown.',
    };
  }
}

export interface VoiceComplaintParseResult {
  transcript: string;
  detectedLanguage?: Language;
  intent:
    | 'provide_details'
    | 'confirm_submit'
    | 'support_duplicate'
    | 'submit_separate'
    | 'cancel_reset'
    | 'unclear';
  waterPointId: string;
  category: ComplaintCategory | '';
  description: string;
  readyToConfirm: boolean;
  spokenReplyHi: string;
  spokenReplyEn: string;
}

export async function runAiTts(
  text: string,
  lang: Language
): Promise<AiResponse<{ audioBase64: string; mimeType: string }>> {
  try {
    const res = await fetchWithTimeout(
      '/api/ai/tts',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang }),
      },
      10000
    );
    const raw = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    if (!res.ok || !json.audioBase64) {
      return {
        ok: false,
        notice: String(json.error || `Server TTS unavailable (${res.status}).`),
      };
    }
    return {
      ok: true,
      data: {
        audioBase64: String(json.audioBase64),
        mimeType: String(json.mimeType || 'audio/wav'),
      },
    };
  } catch {
    return {
      ok: false,
      notice: 'Server TTS unavailable.',
    };
  }
}

export async function runAiVoiceComplaint(params: {
  audioBase64?: string;
  mimeType?: string;
  transcriptOverride?: string;
  waterPoints: Array<{
    id: string;
    name: string;
    nameHi: string;
    ward: string;
    landmark: string;
  }>;
  currentDraft: {
    waterPointId: string;
    category: string;
    description: string;
  };
  awaitingConfirmation: boolean;
  awaitingDuplicateDecision: boolean;
  duplicateCandidate?: { id: string; description: string } | null;
}): Promise<AiResponse<VoiceComplaintParseResult>> {
  try {
    const res = await fetchWithTimeout(
      '/api/ai/voice-complaint',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      },
      22000
    );
    const raw = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    if (!res.ok) {
      return {
        ok: false,
        notice: String(
          json.error ||
            `Voice service returned ${res.status} — please tap the problem icons below.`
        ),
      };
    }
    return {
      ok: true,
      data: json as unknown as VoiceComplaintParseResult,
    };
  } catch (err) {
    console.error('Voice complaint request error:', err);
    return {
      ok: false,
      notice:
        'Network or voice service unavailable — please tap the problem icons below.',
    };
  }
}

