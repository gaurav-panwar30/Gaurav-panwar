import express from "express";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import os from "os";
import crypto from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";

const execFileAsync = promisify(execFile);

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim() === "") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

let cachedBetaAi: GoogleGenAI | null = null;
function getBetaAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim() === "") {
    return null;
  }
  if (!cachedBetaAi) {
    cachedBetaAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedBetaAi;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const status = (err as { status?: number })?.status;
      const isRetryable = status === 503 || status === 500 || !status;
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function normalizeAudioTo16kWav(
  base64Data: string,
  mimeType: string
): Promise<{ data: string; mimeType: string }> {
  const extMap: Record<string, string> = {
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
  };
  const ext = extMap[mimeType] || "webm";
  const id = crypto.randomBytes(6).toString("hex");
  const inPath = path.join(os.tmpdir(), `jm_in_${id}.${ext}`);
  const outPath = path.join(os.tmpdir(), `jm_out_${id}.wav`);
  try {
    fs.writeFileSync(inPath, Buffer.from(base64Data, "base64"));
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        inPath,
        "-ac",
        "1",
        "-ar",
        "16000",
        "-af",
        "highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-c:a",
        "pcm_s16le",
        outPath,
      ],
      { timeout: 10000 }
    );
    const wavBuf = fs.readFileSync(outPath);
    if (wavBuf.length > 44) {
      return { data: wavBuf.toString("base64"), mimeType: "audio/wav" };
    }
  } catch (err) {
    console.warn("ffmpeg normalization skipped:", (err as Error).message);
  } finally {
    try {
      if (fs.existsSync(inPath)) fs.unlinkSync(inPath);
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    } catch {
      // ignore cleanup error
    }
  }
  return { data: base64Data, mimeType };
}

function safeParseJsonObject(raw: string | undefined): Record<string, unknown> {
  const text = (raw ?? "{}").trim();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return {};
      }
    }
    return {};
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "8mb" }));

  // Advisory AI Endpoint A: Photo Check
  app.post("/api/ai/photo-check", async (req, res) => {
    try {
      const { imageBase64, mimeType, description } = req.body ?? {};
      if (!imageBase64 || typeof imageBase64 !== "string") {
        return res.status(400).json({ error: "Missing image data." });
      }
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Gemini AI service is not configured. Continuing with manual flow.",
        });
      }

      const cleanBase64 = imageBase64.includes(",")
        ? imageBase64.split(",")[1]
        : imageBase64;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: typeof mimeType === "string" && mimeType ? mimeType : "image/jpeg",
                data: cleanBase64,
              },
            },
            {
              text: `You are an advisory assistant for a rural village water-point repair platform (JalDristhi).
Inspect this photo and compare it with the user's complaint description: "${String(description || "").slice(0, 500)}".
Respond strictly in JSON matching the schema.
Rules:
- looksLikeWaterPoint: "yes" if it shows a hand pump, borewell, well, tap, pipe, water tank, or water source; "no" if clearly unrelated; "unclear" if blurry/ambiguous.
- visibleDamage: short plain description of what is visible (e.g., "Broken hand pump handle", "Leaking pipe joint", "No obvious damage visible").
- matchesDescription: "yes", "no", or "unclear" comparing visual evidence to the text description.
- note: concise 1-sentence advisory note. Never accuse anyone of lying or dishonesty.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              looksLikeWaterPoint: { type: Type.STRING },
              visibleDamage: { type: Type.STRING },
              matchesDescription: { type: Type.STRING },
              note: { type: Type.STRING },
            },
          },
        },
      });

      const parsed = safeParseJsonObject(response.text);
      return res.json({
        looksLikeWaterPoint:
          parsed.looksLikeWaterPoint === "yes" || parsed.looksLikeWaterPoint === "no"
            ? parsed.looksLikeWaterPoint
            : "unclear",
        visibleDamage: String(parsed.visibleDamage || "Unable to determine"),
        matchesDescription:
          parsed.matchesDescription === "yes" || parsed.matchesDescription === "no"
            ? parsed.matchesDescription
            : "unclear",
        note: String(parsed.note || "Advisory check completed."),
      });
    } catch (err) {
      console.error("AI photo-check error:", err);
      return res.status(502).json({
        error: "AI photo check unavailable right now. Continue with manual submission.",
      });
    }
  });

  // Advisory AI Endpoint B: Auto-suggest category and severity
  app.post("/api/ai/suggest-category", async (req, res) => {
    try {
      const { description } = req.body ?? {};
      if (!description || typeof description !== "string" || description.trim().length < 4) {
        return res.status(400).json({ error: "Please enter a brief description first." });
      }
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Gemini AI service is not configured. Select category manually.",
        });
      }

      const categories = [
        "No Water",
        "Pump Damaged",
        "Leakage",
        "Low Supply",
        "Water Quality Concern",
        "Broken Tap",
        "Mechanical Failure",
        "Other",
      ];

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Classify this rural water-point complaint description (may be in English, Hindi, or Hinglish) into one category from [${categories.join(", ")}] and an advisory severity ("low", "medium", or "high").
Description: "${description.slice(0, 600)}"
Return concise JSON.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedCategory: { type: Type.STRING },
              suggestedSeverity: { type: Type.STRING },
              reasoning: { type: Type.STRING },
            },
          },
        },
      });

      const parsed = safeParseJsonObject(response.text);
      const matchedCat = categories.includes(String(parsed.suggestedCategory))
        ? String(parsed.suggestedCategory)
        : "Other";
      const sev = ["low", "medium", "high"].includes(String(parsed.suggestedSeverity).toLowerCase())
        ? String(parsed.suggestedSeverity).toLowerCase()
        : "medium";

      return res.json({
        suggestedCategory: matchedCat,
        suggestedSeverity: sev,
        reasoning: String(parsed.reasoning || "Based on complaint description."),
      });
    } catch (err) {
      console.error("AI suggest-category error:", err);
      return res.status(502).json({
        error: "AI category suggestion unavailable. Please select a category manually.",
      });
    }
  });

  // Advisory AI Endpoint C: Semantic Duplicate Hint
  app.post("/api/ai/duplicate-hint", async (req, res) => {
    try {
      const { newDescription, candidates } = req.body ?? {};
      if (!newDescription || !Array.isArray(candidates) || candidates.length === 0) {
        return res.status(400).json({ error: "Missing description or candidate complaints." });
      }
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Gemini AI semantic check unavailable. Rely on rule-based comparison.",
        });
      }

      const candidateText = candidates
        .slice(0, 5)
        .map(
          (c: { id: string; category: string; description: string }) =>
            `- ID: ${c.id} | Category: ${c.category} | Text: "${String(c.description).slice(0, 250)}"`
        )
        .join("\n");

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Compare a new rural water-point complaint with open complaints on the same water point.
New complaint: "${String(newDescription).slice(0, 400)}"
Existing open complaints:
${candidateText}
Determine if the new complaint likely describes the same underlying problem (even if worded differently or in Hindi vs English). Return JSON.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              likelySameProblem: { type: Type.BOOLEAN },
              matchedComplaintId: { type: Type.STRING },
              reason: { type: Type.STRING },
            },
          },
        },
      });

      const parsed = safeParseJsonObject(response.text);
      return res.json({
        likelySameProblem: Boolean(parsed.likelySameProblem),
        matchedComplaintId: parsed.matchedComplaintId ? String(parsed.matchedComplaintId) : null,
        reason: String(parsed.reason || "Semantic comparison complete."),
      });
    } catch (err) {
      console.error("AI duplicate-hint error:", err);
      return res.status(502).json({
        error: "AI duplicate hint unavailable. Use the rule-based match details above.",
      });
    }
  });

  // Advisory AI Endpoint D: Translate & Summarize
  app.post("/api/ai/translate-summarize", async (req, res) => {
    try {
      const { text, targetLang } = req.body ?? {};
      if (!text || typeof text !== "string") {
        return res.status(400).json({ error: "Missing text to translate." });
      }
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Gemini AI translation unavailable. Original complaint text is shown below.",
        });
      }

      const langLabel = targetLang === "hi" ? "Hindi (Devanagari script)" : "English";
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Translate the following rural water complaint into ${langLabel} and also provide a crisp 1-line summary in ${langLabel} for a village repair supervisor.
Complaint text: "${text.slice(0, 800)}"`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translatedText: { type: Type.STRING },
              oneLineSummary: { type: Type.STRING },
            },
          },
        },
      });

      const parsed = safeParseJsonObject(response.text);
      return res.json({
        translatedText: String(parsed.translatedText || text),
        oneLineSummary: String(parsed.oneLineSummary || ""),
      });
    } catch (err) {
      console.error("AI translate-summarize error:", err);
      return res.status(502).json({
        error: "AI translation unavailable right now.",
      });
    }
  });

  // Voice Assistant Endpoint E: Text-to-Speech for non-literate villagers
  app.post("/api/ai/tts", async (req, res) => {
    try {
      const { text, lang } = req.body ?? {};
      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Missing text for speech." });
      }
      const betaAi = getBetaAiClient();
      if (!betaAi) {
        return res.status(503).json({
          error: "Gemini TTS not configured. Using browser voice fallback.",
        });
      }

      const style =
        lang === "hi"
          ? "Warm, slow, clear, respectful Hindi village assistant speaking simply"
          : "Warm, clear, respectful rural helper speaking simply";

      const response = await withRetry(() =>
        betaAi.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: text.slice(0, 600),
                  speechMetadata: { style },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Kore" },
              },
            },
          },
        })
      );

      const audioBase64 =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        return res.status(502).json({ error: "No audio returned by TTS." });
      }

      return res.json({
        audioBase64,
        mimeType: "audio/wav",
      });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 429) {
        return res.status(429).json({
          error: "Gemini TTS daily quota reached. Using browser speech fallback.",
        });
      }
      console.error("AI TTS error:", err);
      return res.status(502).json({
        error: "Voice playback unavailable from server.",
      });
    }
  });

  // Voice Assistant Endpoint F: Transcribe & Parse Villager Spoken Complaint (Hindi + English)
  app.post("/api/ai/voice-complaint", async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType,
        transcriptOverride,
        waterPoints,
        currentDraft,
        awaitingConfirmation,
        awaitingDuplicateDecision,
        duplicateCandidate,
      } = req.body ?? {};

      const ai = getAiClient();
      const betaAi = getBetaAiClient();
      if (!ai || !betaAi) {
        return res.status(503).json({
          error: "Voice AI service is not configured. Please use the icon buttons below.",
        });
      }

      let transcript =
        typeof transcriptOverride === "string" ? transcriptOverride.trim() : "";

      let normalizedAudio: { data: string; mimeType: string } | null = null;

      if (!transcript && typeof audioBase64 === "string" && audioBase64.length > 0) {
        const cleanAudio = audioBase64.includes(",")
          ? audioBase64.split(",")[1]
          : audioBase64;
        const safeMime =
          typeof mimeType === "string" && mimeType.startsWith("audio/")
            ? mimeType.split(";")[0]
            : "audio/webm";

        normalizedAudio = await normalizeAudioTo16kWav(cleanAudio, safeMime);

        const extractPartsText = (resObj: {
          candidates?: Array<{ content?: { parts?: unknown[] } }>;
          text?: string;
        }): string => {
          const parts = (resObj.candidates?.[0]?.content?.parts ?? []) as Array<{
            text?: string;
            audioTranscription?: { text?: string };
          }>;
          const joined = parts
            .map((p) => p.audioTranscription?.text || p.text || "")
            .join(" ")
            .trim();
          return (joined || resObj.text || "").trim();
        };

        // Tier 1: Official gemini-3.5-transcribe on default ai client
        try {
          const transcribeRes = await withRetry(() =>
            ai.models.generateContent({
              model: "gemini-3.5-transcribe",
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: normalizedAudio!.mimeType,
                      data: normalizedAudio!.data,
                    },
                  },
                  {
                    text: "Transcribe every spoken word verbatim. The speaker may speak Hindi, Hinglish, or English.",
                  },
                ],
              },
            })
          );
          transcript = extractPartsText(transcribeRes);
        } catch (transcribeErr) {
          console.warn(
            "[voice-complaint] gemini-3.5-transcribe failed, falling back to gemini-3.5-flash-lite:",
            transcribeErr
          );
        }

        // Tier 2: gemini-3.5-flash-lite audio transcription fallback
        if (!transcript) {
          try {
            const flashAudioRes = await withRetry(() =>
              betaAi.models.generateContent({
                model: "gemini-3.5-flash-lite",
                contents: [
                  {
                    role: "user",
                    parts: [
                      {
                        inlineData: {
                          mimeType: normalizedAudio!.mimeType,
                          data: normalizedAudio!.data,
                        },
                      },
                      {
                        text: "Listen carefully to this audio clip and transcribe every spoken word verbatim in Hindi (Devanagari) or English. If there is only silence/noise, return an empty string.",
                      },
                    ],
                  },
                ],
              })
            );
            transcript = extractPartsText(flashAudioRes);
          } catch (fallbackErr) {
            console.warn(
              "[voice-complaint] gemini-3.5-flash-lite audio fallback failed:",
              fallbackErr
            );
          }
        }

        console.log("[voice-complaint] audio processed", {
          inMime: safeMime,
          outMime: normalizedAudio.mimeType,
          wavChars: normalizedAudio.data.length,
          transcriptLen: transcript.length,
          transcriptPreview: transcript.slice(0, 80),
        });
      }

      const wpListText = Array.isArray(waterPoints)
        ? waterPoints
            .slice(0, 30)
            .map(
              (w: {
                id: string;
                name: string;
                nameHi?: string;
                ward?: string;
                landmark?: string;
              }) =>
                `- ${w.id}: ${w.name} / ${w.nameHi || ""} (${w.ward || ""}, ${w.landmark || ""})`
            )
            .join("\n")
        : "";

      const categories = [
        "No Water",
        "Pump Damaged",
        "Leakage",
        "Low Supply",
        "Water Quality Concern",
        "Broken Tap",
        "Mechanical Failure",
        "Other",
      ];

      const buildNluPrompt = (spokenText: string) => `You are a caring, simple bilingual (Hindi + English) voice helper for non-literate villagers in Rampur village reporting a water problem.
${spokenText ? `Villager's spoken words: "${spokenText.slice(0, 800)}"` : "Listen directly to the attached villager audio recording in Hindi, Hinglish, or English."}

Registered Rampur Water Points:
${wpListText}

Allowed Complaint Categories: [${categories.join(", ")}]

Current Draft State:
- waterPointId: "${currentDraft?.waterPointId || ""}"
- category: "${currentDraft?.category || ""}"
- description: "${currentDraft?.description || ""}"
- awaitingConfirmation: ${Boolean(awaitingConfirmation)}
- awaitingDuplicateDecision: ${Boolean(awaitingDuplicateDecision)}
${duplicateCandidate ? `- existingDuplicate: ${duplicateCandidate.id} ("${String(duplicateCandidate.description || "").slice(0, 150)}")` : ""}

Instructions:
1. transcript: exact words the villager spoke (in Hindi Devanagari or English). Leave "" ONLY if there is completely unintelligible silence/noise.
2. detectedLanguage: return "hi" if the villager spoke Hindi, Devanagari, or Hinglish (mixed Hindi/English words like "pani nahi aa raha", "handpump kharab hai"); return "en" if the villager spoke primarily English.
3. Determine intent:
   - "confirm_submit": ONLY if awaitingConfirmation is true (or all details are already known and villager clearly says yes/submit/bhej do/darj karo/haan/theek hai/ok/कर दो).
   - "support_duplicate": ONLY if awaitingDuplicateDecision is true and villager says yes/support/samarthan/usi mein jod do/haan same hai.
   - "submit_separate": ONLY if awaitingDuplicateDecision is true and villager wants a new separate complaint (alag bhejo/naya darj karo/separate).
   - "cancel_reset": if villager says cancel/ruko/mitao/galat hai/start over/दोबारा.
   - "provide_details": if villager is naming a water point, describing a water problem, or updating details.
   - "unclear": ONLY if audio/words have no recognizable speech at all.
4. Match waterPointId from the list if mentioned (match Hindi Devanagari names, phonetic English/Hinglish names, landmarks, wards, or numbers/IDs like HP-004 or "4 number"). Keep existing draft waterPointId if not changed. Return "" if still unknown.
5. Match category from the allowed list if a problem is mentioned (e.g., "pani nahi aa raha" -> "No Water", "ganda pani/badbu" -> "Water Quality Concern", "handle tuta/pump kharab" -> "Pump Damaged", "pipe foota/tapak raha" -> "Leakage", "nal tuta" -> "Broken Tap", "kam pani" -> "Low Supply"). Keep existing draft category if not changed. Return "" if still unknown.
6. Build a clear, concise description combining existing draft description + new problem details (keep "" if no problem described yet).
7. readyToConfirm = true ONLY when BOTH waterPointId AND category AND description are non-empty and intent is "provide_details".
8. Write spokenReplyHi (short, warm, simple Hindi Devanagari, max 2 short sentences) and spokenReplyEn (simple English, max 2 short sentences):
   - If waterPointId is missing: ask politely which handpump/borewell/tap has the problem.
   - If problem/description is missing: tell them which water point you selected and ask what the problem is.
   - If readyToConfirm is true: read back the water point name + problem clearly and ask "क्या मैं यह शिकायत भेज दूं? 'हाँ भेज दो' बोलें।" / "Should I submit this complaint? Say 'Yes, submit'."`;

      const nluSchema = {
        type: Type.OBJECT,
        properties: {
          transcript: { type: Type.STRING },
          detectedLanguage: { type: Type.STRING },
          intent: { type: Type.STRING },
          waterPointId: { type: Type.STRING },
          category: { type: Type.STRING },
          description: { type: Type.STRING },
          readyToConfirm: { type: Type.BOOLEAN },
          spokenReplyHi: { type: Type.STRING },
          spokenReplyEn: { type: Type.STRING },
        },
      };

      // Tier 3 Fallback if transcript was empty: pass audio directly to gemini-4-hydrogen multimodal NLU
      let directAudioParsed: Record<string, unknown> | null = null;
      if (!transcript && normalizedAudio) {
        try {
          const directRes = await withRetry(
            () =>
              ai.models.generateContent({
                model: "gemini-4-hydrogen",
                contents: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: normalizedAudio!.mimeType,
                        data: normalizedAudio!.data,
                      },
                    },
                    { text: buildNluPrompt("") },
                  ],
                },
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  responseMimeType: "application/json",
                  responseSchema: nluSchema,
                },
              }),
            1
          );
          directAudioParsed = safeParseJsonObject(directRes.text);
          if (typeof directAudioParsed.transcript === "string") {
            transcript = directAudioParsed.transcript.trim();
          }
        } catch (directErr) {
          console.warn(
            "[voice-complaint] Tier 3 direct audio NLU failed:",
            directErr
          );
        }
      }

      if (!transcript && !directAudioParsed?.description) {
        return res.json({
          transcript: "",
          detectedLanguage: "hi",
          intent: "unclear",
          waterPointId: currentDraft?.waterPointId || "",
          category: currentDraft?.category || "",
          description: currentDraft?.description || "",
          readyToConfirm: false,
          spokenReplyHi:
            "आवाज़ साफ़ नहीं सुनाई दी। कृपया माइक दबाकर फिर से धीरे-धीरे बोलें।",
          spokenReplyEn:
            "I could not hear clearly. Please tap the mic button and speak slowly.",
        });
      }

      let parsed: Record<string, unknown>;
      if (directAudioParsed && (transcript || directAudioParsed.description)) {
        parsed = directAudioParsed;
      } else {
        const nluPrompt = buildNluPrompt(transcript);
        const runNlu = async (model: string, level: ThinkingLevel) =>
          ai.models.generateContent({
            model,
            contents: nluPrompt,
            config: {
              thinkingConfig: { thinkingLevel: level },
              responseMimeType: "application/json",
              responseSchema: nluSchema,
            },
          });

        let nluRes;
        try {
          nluRes = await withRetry(() => runNlu("gemini-4-hydrogen", ThinkingLevel.LOW), 1);
        } catch (primaryErr) {
          console.warn("Primary NLU model failed, falling back to gemini-3.5-flash-lite:", primaryErr);
          nluRes = await withRetry(() => runNlu("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL), 1);
        }
        parsed = safeParseJsonObject(nluRes.text);
      }
      const validIntents = [
        "provide_details",
        "confirm_submit",
        "support_duplicate",
        "submit_separate",
        "cancel_reset",
        "unclear",
      ];
      const validWpIds = Array.isArray(waterPoints)
        ? new Set(waterPoints.map((w: { id: string }) => w.id))
        : new Set<string>();

      const matchedWpId =
        parsed.waterPointId && validWpIds.has(String(parsed.waterPointId))
          ? String(parsed.waterPointId)
          : currentDraft?.waterPointId || "";

      const matchedCategory = categories.includes(String(parsed.category))
        ? String(parsed.category)
        : currentDraft?.category || "";

      const finalDesc =
        typeof parsed.description === "string" && parsed.description.trim()
          ? parsed.description.trim()
          : currentDraft?.description || "";

      const hasDevanagari = /[\u0900-\u097F]/.test(transcript);
      const detectedLang =
        parsed.detectedLanguage === "hi" || parsed.detectedLanguage === "en"
          ? parsed.detectedLanguage
          : hasDevanagari
            ? "hi"
            : "en";

      return res.json({
        transcript: transcript || finalDesc,
        detectedLanguage: detectedLang,
        intent: validIntents.includes(String(parsed.intent))
          ? String(parsed.intent)
          : "provide_details",
        waterPointId: matchedWpId,
        category: matchedCategory,
        description: finalDesc,
        readyToConfirm: Boolean(
          parsed.readyToConfirm && matchedWpId && matchedCategory && finalDesc
        ),
        spokenReplyHi: String(
          parsed.spokenReplyHi ||
            "मैंने आपकी बात समझ ली है। आगे बढ़ने के लिए बताएं।"
        ),
        spokenReplyEn: String(
          parsed.spokenReplyEn || "I understood what you said. Please continue."
        ),
      });
    } catch (err) {
      console.error("AI voice-complaint error:", err);
      return res.status(502).json({
        error: "Voice assistant unavailable right now. Please tap the problem icons below.",
      });
    }
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      const indexFile = path.join(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("App not built. Run npm run build.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`JalDristhi server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
