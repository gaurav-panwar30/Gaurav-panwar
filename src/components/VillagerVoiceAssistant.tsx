import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageSquareText,
  Mic,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  Complaint,
  ComplaintCategory,
  Language,
  WaterPoint,
} from '../types/jalmitra';
import { CATEGORY_LABELS } from '../i18n/translations';
import { runAiTts, runAiVoiceComplaint } from '../services/aiClient';

interface VillagerVoiceAssistantProps {
  lang: Language;
  isOnline: boolean;
  waterPoints: WaterPoint[];
  waterPointId: string;
  category: ComplaintCategory;
  description: string;
  duplicateCandidate: Complaint | null;
  onUpdateDraft: (patch: {
    waterPointId?: string;
    category?: ComplaintCategory;
    description?: string;
  }) => void;
  onVoiceSubmit: (draft: {
    waterPointId: string;
    category: ComplaintCategory;
    description: string;
  }) => Promise<{
    outcome: 'submitted' | 'offline' | 'duplicate_found' | 'error';
    message: string;
    duplicate?: Complaint;
  }>;
  onVoiceSupportDuplicate: (
    complaintId: string,
    note: string
  ) => Promise<{ ok: boolean; message: string }>;
  onVoiceSubmitSeparate: (draft: {
    waterPointId: string;
    category: ComplaintCategory;
    description: string;
  }) => Promise<{ ok: boolean; message: string }>;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read audio blob'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

function isLowBandwidthConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (
    navigator as unknown as {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!conn) return false;
  return Boolean(
    conn.saveData ||
      conn.effectiveType === 'slow-2g' ||
      conn.effectiveType === '2g'
  );
}

export const VillagerVoiceAssistant: React.FC<VillagerVoiceAssistantProps> = ({
  lang,
  isOnline,
  waterPoints,
  waterPointId,
  category,
  description,
  duplicateCandidate,
  onUpdateDraft,
  onVoiceSubmit,
  onVoiceSupportDuplicate,
  onVoiceSubmitSeparate,
}) => {
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);

  const [lastTranscript, setLastTranscript] = useState<string>('');
  const [assistantText, setAssistantText] = useState<string>(
    lang === 'hi'
      ? 'नमस्ते! बोलकर शिकायत दर्ज करने के लिए नीचे बड़ा माइक बटन दबाएं और बताएं कि किस हैंडपंप या नल में क्या समस्या है।'
      : 'Namaste! Tap the big microphone button and speak which hand pump or tap has a problem. You can submit just by speaking.'
  );
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [awaitingDuplicateDecision, setAwaitingDuplicateDecision] = useState(false);
  const [activeDuplicate, setActiveDuplicate] = useState<Complaint | null>(null);
  const [hasSpokenProblem, setHasSpokenProblem] = useState(false);
  const [hasSpokenWp, setHasSpokenWp] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [micLevel, setMicLevel] = useState<number>(0);
  const [liveDictating, setLiveDictating] = useState<'hi' | 'en' | null>(null);
  const [interimText, setInterimText] = useState<string>('');
  const [speakLang, setSpeakLang] = useState<'hi' | 'en'>(lang);
  const [showQuickHelper, setShowQuickHelper] = useState(false);
  const [quickSpeakInput, setQuickSpeakInput] = useState('');
  const [activeReplyLang, setActiveReplyLang] = useState<Language>(lang);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafMeterRef = useRef<number | null>(null);
  const maxPeakRef = useRef<number>(0);
  const recordStartedAtRef = useRef<number>(0);
  const ttsServerDisabledRef = useRef<boolean>(false);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  const stopPlayback = useCallback(() => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, []);

  const cleanupCapture = useCallback(() => {
    if (rafMeterRef.current !== null) {
      cancelAnimationFrame(rafMeterRef.current);
      rafMeterRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    setMicLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      stopPlayback();
      cleanupCapture();
    };
  }, [cleanupCapture, stopPlayback]);

  useEffect(() => {
    if (!lastTranscript && !awaitingConfirmation && !awaitingDuplicateDecision) {
      setActiveReplyLang(lang);
      setSpeakLang(lang);
      setAssistantText(
        lang === 'hi'
          ? 'नमस्ते! बोलकर शिकायत दर्ज करने के लिए अपनी भाषा (हिंदी / English) चुनें, नीचे बड़ा माइक बटन दबाएं और आराम से बोलें।'
          : 'Namaste! Choose Hindi or English, tap the big microphone button below, and speak calmly to report.'
      );
    }
  }, [lang, lastTranscript, awaitingConfirmation, awaitingDuplicateDecision]);

  const speakWithBrowserFallback = useCallback(
    (text: string, targetLang: Language) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeaking(false);
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const hasDevanagari = /[\u0900-\u097F]/.test(text);
      utter.lang = targetLang === 'hi' || hasDevanagari ? 'hi-IN' : 'en-IN';
      utter.rate = 0.92;
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
    },
    []
  );

  const speakText = useCallback(
    async (text: string, targetLang: Language = lang) => {
      if (muted || !text.trim()) return;
      stopPlayback();
      setSpeaking(true);

      // Save data automatically on slow-2g/2g/Save-Data connections by using zero-byte browser speech
      if (!isOnline || ttsServerDisabledRef.current || isLowBandwidthConnection()) {
        speakWithBrowserFallback(text, targetLang);
        return;
      }

      const res = await runAiTts(text, targetLang);
      if (res.ok) {
        try {
          const audio = new Audio(
            `data:${res.data.mimeType};base64,${res.data.audioBase64}`
          );
          activeAudioRef.current = audio;
          audio.onended = () => {
            setSpeaking(false);
            activeAudioRef.current = null;
          };
          audio.onerror = () => {
            activeAudioRef.current = null;
            speakWithBrowserFallback(text, targetLang);
          };
          await audio.play();
          return;
        } catch {
          activeAudioRef.current = null;
        }
      } else if (res.notice.includes('429') || res.notice.toLowerCase().includes('quota')) {
        ttsServerDisabledRef.current = true;
      }
      speakWithBrowserFallback(text, targetLang);
    },
    [isOnline, lang, muted, speakWithBrowserFallback, stopPlayback]
  );

  const resetVoiceFlow = useCallback(
    (announce = false) => {
      setAwaitingConfirmation(false);
      setAwaitingDuplicateDecision(false);
      setActiveDuplicate(null);
      setHasSpokenProblem(false);
      setHasSpokenWp(false);
      setLastTranscript('');
      setNotice(null);
      const msg =
        lang === 'hi'
          ? 'नया बोलकर फ़ॉर्म तैयार है। कृपया माइक दबाकर समस्या बताएं।'
          : 'Ready for a new voice complaint. Tap the mic and describe the problem.';
      setAssistantText(msg);
      if (announce) {
        void speakText(msg, lang);
      }
    },
    [lang, speakText]
  );

  const triggerSubmitFromVoice = useCallback(
    async (
      draft: {
        waterPointId: string;
        category: ComplaintCategory;
        description: string;
      },
      spokenLang: Language = activeReplyLang
    ) => {
      setProcessing(true);
      try {
        const result = await onVoiceSubmit(draft);
        if (result.outcome === 'duplicate_found' && result.duplicate) {
          setAwaitingConfirmation(false);
          setAwaitingDuplicateDecision(true);
          setActiveDuplicate(result.duplicate);
          const dupMsg =
            spokenLang === 'hi'
              ? `इस जल स्रोत पर ऐसी ही शिकायत (${result.duplicate.id}) पहले से दर्ज है। क्या आप उसी का समर्थन करना चाहते हैं? "हाँ समर्थन करो" बोलें या हरा बटन दबाएं।`
              : `A similar complaint (${result.duplicate.id}) already exists here. Would you like to support it? Say "Yes, support" or tap the green button.`;
          setAssistantText(dupMsg);
          void speakText(dupMsg, spokenLang);
          return;
        }

        if (result.outcome === 'submitted' || result.outcome === 'offline') {
          setAwaitingConfirmation(false);
          setAwaitingDuplicateDecision(false);
          setActiveDuplicate(null);
          setHasSpokenProblem(false);
          setHasSpokenWp(false);
          const doneMsg =
            spokenLang === 'hi'
              ? result.outcome === 'offline'
                ? 'धन्यवाद! आपकी शिकायत फ़ोन में सुरक्षित हो गई है और इंटरनेट आते ही भेज दी जाएगी।'
                : 'धन्यवाद! आपकी शिकायत दर्ज हो गई है और ग्राम पंचायत को सूचना भेज दी गई है।'
              : result.outcome === 'offline'
                ? 'Thank you! Your complaint is saved offline and will sync automatically.'
                : 'Thank you! Your complaint has been submitted and Gram Panchayat Admin has been notified.';
          setAssistantText(doneMsg);
          void speakText(doneMsg, spokenLang);
          return;
        }

        setNotice(result.message);
        setAssistantText(result.message);
        void speakText(result.message, spokenLang);
      } finally {
        setProcessing(false);
      }
    },
    [activeReplyLang, onVoiceSubmit, speakText]
  );

  const processVoicePayload = useCallback(
    async (payload: { audioBase64?: string; mimeType?: string; transcriptOverride?: string }) => {
      setProcessing(true);
      setNotice(null);

      try {
        const res = await runAiVoiceComplaint({
          ...payload,
          waterPoints: waterPoints.map((w) => ({
            id: w.id,
            name: w.name,
            nameHi: w.nameHi,
            ward: w.ward,
            landmark: w.landmark,
          })),
          currentDraft: {
            waterPointId: hasSpokenWp ? waterPointId : '',
            category: hasSpokenProblem ? category : '',
            description: hasSpokenProblem ? description : '',
          },
          awaitingConfirmation,
          awaitingDuplicateDecision,
          duplicateCandidate: (activeDuplicate || duplicateCandidate)
            ? {
                id: (activeDuplicate || duplicateCandidate)!.id,
                description: (activeDuplicate || duplicateCandidate)!.description,
              }
            : null,
        });

        setProcessing(false);

        if (!res.ok) {
          setNotice(res.notice);
          const fallbackMsg =
            lang === 'hi'
              ? 'अभी आवाज़ सेवा उपलब्ध नहीं है। कृपया नीचे बड़े चित्र वाले बटन दबाकर शिकायत चुनें।'
              : res.notice;
          setAssistantText(fallbackMsg);
          void speakText(fallbackMsg, lang);
          return;
        }

        const parsed = res.data;
        const replyLang: Language = parsed.detectedLanguage || lang;
        setActiveReplyLang(replyLang);

        if (parsed.transcript) {
          setLastTranscript(parsed.transcript);
        }

        if (parsed.intent === 'cancel_reset') {
          onUpdateDraft({ description: '' });
          resetVoiceFlow(true);
          return;
        }

        if (
          parsed.intent === 'support_duplicate' &&
          awaitingDuplicateDecision &&
          activeDuplicate
        ) {
          const supRes = await onVoiceSupportDuplicate(
            activeDuplicate.id,
            description || parsed.transcript
          );
          if (supRes.ok) {
            setAwaitingDuplicateDecision(false);
            setActiveDuplicate(null);
            setHasSpokenProblem(false);
            setHasSpokenWp(false);
            const msg =
              replyLang === 'hi'
                ? `धन्यवाद! आपने मौजूदा शिकायत ${activeDuplicate.id} का समर्थन कर दिया है।`
                : `Thank you! You supported existing complaint ${activeDuplicate.id}.`;
            setAssistantText(msg);
            void speakText(msg, replyLang);
          } else {
            setNotice(supRes.message);
            void speakText(supRes.message, replyLang);
          }
          return;
        }

        if (
          parsed.intent === 'submit_separate' &&
          awaitingDuplicateDecision
        ) {
          const sepRes = await onVoiceSubmitSeparate({
            waterPointId,
            category,
            description,
          });
          if (sepRes.ok) {
            setAwaitingDuplicateDecision(false);
            setActiveDuplicate(null);
            setHasSpokenProblem(false);
            setHasSpokenWp(false);
            const msg =
              replyLang === 'hi'
                ? 'धन्यवाद! आपकी अलग शिकायत दर्ज कर दी गई है।'
                : 'Thank you! Your separate complaint has been submitted.';
            setAssistantText(msg);
            void speakText(msg, replyLang);
          } else {
            setNotice(sepRes.message);
          }
          return;
        }

        const nextWpId = parsed.waterPointId || (hasSpokenWp ? waterPointId : '');
        const nextCat =
          (parsed.category as ComplaintCategory) ||
          (hasSpokenProblem ? category : '');
        const nextDesc =
          parsed.description || (hasSpokenProblem ? description : '');

        if (parsed.waterPointId) setHasSpokenWp(true);
        if (parsed.category || parsed.description) setHasSpokenProblem(true);

        onUpdateDraft({
          waterPointId: nextWpId || undefined,
          category: (nextCat as ComplaintCategory) || undefined,
          description: nextDesc,
        });

        if (
          parsed.intent === 'confirm_submit' &&
          nextWpId &&
          nextCat &&
          nextDesc
        ) {
          await triggerSubmitFromVoice(
            {
              waterPointId: nextWpId,
              category: nextCat as ComplaintCategory,
              description: nextDesc,
            },
            replyLang
          );
          return;
        }

        const reply = replyLang === 'hi' ? parsed.spokenReplyHi : parsed.spokenReplyEn;
        setAssistantText(reply);
        setAwaitingConfirmation(
          Boolean(parsed.readyToConfirm && nextWpId && nextCat && nextDesc)
        );
        void speakText(reply, replyLang);
      } catch {
        setProcessing(false);
        setNotice(
          lang === 'hi'
            ? 'आवाज़ भेजने में समस्या आई। कृपया नीचे दिए गए बटन चुनें।'
            : 'Could not process audio. Please use the buttons below.'
        );
      }
    },
    [
      activeDuplicate,
      awaitingConfirmation,
      awaitingDuplicateDecision,
      category,
      description,
      duplicateCandidate,
      hasSpokenProblem,
      hasSpokenWp,
      lang,
      onUpdateDraft,
      onVoiceSubmitSeparate,
      onVoiceSupportDuplicate,
      resetVoiceFlow,
      speakText,
      triggerSubmitFromVoice,
      waterPointId,
      waterPoints,
    ]
  );

  const handleVoiceBlob = useCallback(
    async (blob: Blob, mimeType: string) => {
      try {
        const audioBase64 = await blobToBase64(blob);
        const cleanMime = (mimeType || 'audio/webm').split(';')[0];
        await processVoicePayload({ audioBase64, mimeType: cleanMime });
      } catch {
        setProcessing(false);
        setNotice(
          lang === 'hi'
            ? 'आवाज़ पढ़ने में समस्या आई। कृपया फिर से बोलें।'
            : 'Could not read recorded audio. Please speak again.'
        );
      }
    },
    [lang, processVoicePayload]
  );

  const hasSpeechRecognition =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
          .webkitSpeechRecognition
    );

  // Primary Low-Bandwidth Compressed MediaRecorder + Passive AnalyserNode Volume Meter
  const startAudioRecording = useCallback(async () => {
    stopPlayback();
    cleanupCapture();
    setNotice(null);
    setInterimText('');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      const msg =
        lang === 'hi'
          ? 'इस ब्राउज़र में माइक रिकॉर्डिंग उपलब्ध नहीं है। नीचे उदाहरण बोलें/लिखें विकल्प या बटन दबाएं।'
          : 'Microphone recording is not available in this browser. Use Quick Text/Sample below or the problem icons.';
      setNotice(msg);
      setShowQuickHelper(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      maxPeakRef.current = 0;
      recordStartedAtRef.current = Date.now();

      // Passive AnalyserNode purely for live level meter (never modifies or gates the audio stream)
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            await ctx.resume();
          }
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const tick = () => {
            if (!streamRef.current) return;
            analyser.getByteTimeDomainData(dataArray);
            let peak = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const v = Math.abs(dataArray[i] - 128) / 128;
              if (v > peak) peak = v;
            }
            if (peak > maxPeakRef.current) maxPeakRef.current = peak;
            setMicLevel(Math.min(100, Math.round(peak * 280)));
            rafMeterRef.current = requestAnimationFrame(tick);
          };
          rafMeterRef.current = requestAnimationFrame(tick);
        } catch {
          // meter is optional
        }
      }

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorderOptions: MediaRecorderOptions = {
        ...(preferredMime ? { mimeType: preferredMime } : {}),
        audioBitsPerSecond: 16000, // ~2 KB/s compressed speech — ideal for 2G/3G villages
      };

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, recorderOptions);
      } catch {
        recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);
      }

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const elapsedMs = Date.now() - recordStartedAtRef.current;
        const measuredPeak = maxPeakRef.current;
        cleanupCapture();
        const finalMime = (recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(audioChunksRef.current, { type: finalMime });

        if (elapsedMs < 350 || blob.size < 250) {
          const shortMsg =
            lang === 'hi'
              ? 'बहुत छोटी रिकॉर्डिंग थी। कृपया माइक दबाकर पूरा वाक्य बोलें।'
              : 'Recording was too short. Please tap mic and speak a full sentence.';
          setAssistantText(shortMsg);
          void speakText(shortMsg, lang);
          return;
        }

        if (measuredPeak > 0 && measuredPeak < 0.002) {
          // warn silently only if completely zero input? Still send to Gemini just in case Analyser missed it
        }

        void handleVoiceBlob(blob, finalMime);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
    } catch {
      cleanupCapture();
      const deniedMsg =
        lang === 'hi'
          ? 'माइक की अनुमति नहीं मिली। कृपया ब्राउज़र में माइक Allow करें या नीचे लिखकर बोलने का विकल्प चुनें।'
          : 'Microphone access denied. Allow mic access in browser settings or use the Quick Helper below.';
      setNotice(deniedMsg);
      setShowQuickHelper(true);
      void speakText(deniedMsg, lang);
    }
  }, [cleanupCapture, handleVoiceBlob, lang, speakText, stopPlayback]);

  // Optional Secondary Browser Live Dictation (kept secondary so iframe SpeechRecognition 'network' errors never break primary voice flow)
  const startLiveDictation = useCallback(
    (dictateLang: 'hi' | 'en'): boolean => {
      stopPlayback();
      cleanupCapture();
      setNotice(null);
      setInterimText('');

      type SpeechRecEvent = {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      };
      type SpeechRecInstance = {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: SpeechRecEvent) => void) | null;
        onerror: ((ev: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecInstance;
        webkitSpeechRecognition?: new () => SpeechRecInstance;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechRec) return false;

      const rec = new SpeechRec();
      rec.lang = dictateLang === 'hi' ? 'hi-IN' : 'en-IN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let finalTranscript = '';
      let latestTranscript = '';
      let failedToNetwork = false;

      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const seg = ev.results[i]?.[0]?.transcript || '';
          if (ev.results[i]?.isFinal) {
            finalTranscript += (finalTranscript ? ' ' : '') + seg.trim();
          } else {
            interim += seg;
          }
        }
        latestTranscript = (finalTranscript + ' ' + interim).trim();
        setInterimText(latestTranscript);
      };

      rec.onerror = (ev) => {
        setLiveDictating(null);
        speechRecRef.current = null;
        const errCode = ev?.error || '';
        if (errCode === 'not-allowed') {
          setNotice(
            dictateLang === 'hi'
              ? 'माइक की अनुमति नहीं मिली।'
              : 'Microphone permission denied.'
          );
        } else {
          failedToNetwork = true;
          setInterimText('');
          void startAudioRecording();
        }
      };

      rec.onend = () => {
        setLiveDictating(null);
        speechRecRef.current = null;
        if (failedToNetwork) return;
        const textToSend = (finalTranscript || latestTranscript).trim();
        setInterimText('');
        if (textToSend) {
          void processVoicePayload({ transcriptOverride: textToSend });
        }
      };

      speechRecRef.current = rec;
      setLiveDictating(dictateLang);
      try {
        rec.start();
        return true;
      } catch {
        setLiveDictating(null);
        speechRecRef.current = null;
        return false;
      }
    },
    [cleanupCapture, processVoicePayload, startAudioRecording, stopPlayback]
  );

  const stopLiveDictation = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
    }
    setLiveDictating(null);
  }, []);

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupCapture();
    }
    setRecording(false);
  };

  const handlePrimarySpeakClick = () => {
    if (liveDictating) {
      stopLiveDictation();
      return;
    }
    if (recording) {
      stopRecording();
      return;
    }
    void startAudioRecording();
  };

  const selectedWp = waterPoints.find((w) => w.id === waterPointId);

  return (
    <section className="rounded-2xl border-2 border-blue-600/25 bg-gradient-to-br from-sky-50 via-white to-orange-50/40 p-4 sm:p-6 space-y-4 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1565C0] text-white shadow-xs">
            <Mic className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
              {lang === 'hi'
                ? 'बोलकर शिकायत करें (ग्रामीण आवाज़ सहायक)'
                : 'Voice Complaint Assistant (Speak to Submit)'}
            </h2>
            <p className="text-xs text-slate-600">
              {lang === 'hi'
                ? 'हिंदी, हिंग्लिश या अंग्रेज़ी में बोलें — कम नेटवर्क पर भी काम करता है'
                : 'Speak in Hindi, Hinglish, or English — low-data AI speech recognition'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void speakText(assistantText, activeReplyLang)}
            disabled={muted || speaking}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-2 min-h-[40px] text-xs font-semibold text-[#1565C0] hover:bg-blue-50 disabled:opacity-60"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>{lang === 'hi' ? 'सुनें' : 'Listen'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!muted) stopPlayback();
              setMuted((m) => !m);
            }}
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-2 min-h-[40px] text-xs font-medium text-slate-600 hover:bg-slate-50"
            title={muted ? 'Unmute voice' : 'Mute voice'}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-rose-600" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#1565C0]" />
            )}
          </button>
        </div>
      </div>

      {/* Assistant Spoken Prompt Box */}
      <div className="rounded-xl border border-blue-200 bg-white p-4 space-y-2">
        <p className="text-sm sm:text-base font-medium text-slate-900 leading-relaxed">
          {assistantText}
        </p>
        {lastTranscript && (
          <p className="text-xs text-slate-600 border-t border-slate-100 pt-2">
            <strong>{lang === 'hi' ? 'आपने बोला:' : 'You said:'}</strong> “{lastTranscript}”
          </p>
        )}
      </div>

      {/* Language Picker + Primary Compressed Audio Mic Button */}
      <div className="flex flex-col items-center gap-3 py-1">
        {!recording && !processing && !liveDictating && (
          <div className="inline-flex rounded-xl border border-blue-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setSpeakLang('hi')}
              className={`rounded-lg px-3.5 py-2 min-h-[38px] text-xs font-bold transition-colors ${
                speakLang === 'hi'
                  ? 'bg-[#1565C0] text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              हिंदी / हिंग्लिश
            </button>
            <button
              type="button"
              onClick={() => setSpeakLang('en')}
              className={`rounded-lg px-3.5 py-2 min-h-[38px] text-xs font-bold transition-colors ${
                speakLang === 'en'
                  ? 'bg-[#1565C0] text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              English
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={processing}
          onClick={handlePrimarySpeakClick}
          className={`flex items-center justify-center gap-3 rounded-2xl px-6 py-4 min-h-[56px] text-base font-bold text-white shadow-sm transition-all w-full sm:w-auto sm:min-w-[290px] ${
            recording || liveDictating
              ? 'bg-rose-600 hover:bg-rose-700 ring-4 ring-rose-200 animate-pulse'
              : processing
                ? 'bg-slate-500 cursor-wait'
                : 'bg-orange-500 hover:bg-orange-600 disabled:opacity-60'
          }`}
        >
          {processing ? (
            <>
              <Loader2 className="h-6 w-6 animate-spin" />
              <span>
                {lang === 'hi' ? 'आवाज़ समझ रहे हैं...' : 'Understanding voice...'}
              </span>
            </>
          ) : liveDictating || recording ? (
            <>
              <Square className="h-5 w-5 fill-current" />
              <span>
                {speakLang === 'hi'
                  ? 'बोलना पूरा हुआ — भेजें व समझें'
                  : 'Done Speaking — Process Voice'}
              </span>
            </>
          ) : (
            <>
              <Mic className="h-6 w-6" />
              <span>
                {awaitingConfirmation
                  ? speakLang === 'hi'
                    ? '"हाँ भेज दो" बोलने के लिए दबाएं'
                    : 'Tap & Say "Yes, Submit"'
                  : awaitingDuplicateDecision
                    ? speakLang === 'hi'
                      ? '"हाँ समर्थन करो" बोलें'
                      : 'Tap & Say "Support Existing"'
                    : speakLang === 'hi'
                      ? 'बोलने के लिए यहाँ दबाएं (Mic)'
                      : 'Tap Here & Speak'}
              </span>
            </>
          )}
        </button>

        {/* Live Dictation Interim Display */}
        {liveDictating && (
          <div className="w-full max-w-md rounded-xl border border-blue-300 bg-white px-4 py-3 text-center space-y-1.5 shadow-xs">
            <p className="text-xs font-semibold text-[#1565C0]">
              {liveDictating === 'hi'
                ? 'लाइव सुन रहे हैं — बोलें:'
                : 'Listening live in English:'}
            </p>
            <p className="text-sm font-medium text-slate-900 min-h-[22px]">
              {interimText ||
                (liveDictating === 'hi'
                  ? 'बोलना शुरू करें...'
                  : 'Start speaking now...')}
            </p>
          </div>
        )}

        {/* Live Microphone Volume Meter while recording low-data compressed audio */}
        {recording && (
          <div className="w-full max-w-xs space-y-1">
            <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-orange-500 transition-all duration-75"
                style={{ width: `${Math.max(8, micLevel)}%` }}
              />
            </div>
            <p className="text-[11px] text-center text-slate-700 font-medium">
              {micLevel > 4
                ? lang === 'hi'
                  ? 'आवाज़ रिकॉर्ड हो रही है... बोलकर ऊपर लाल बटन दबाएं'
                  : 'Recording voice... speak clearly, then tap Done'
                : lang === 'hi'
                  ? 'माइक चालू है — आराम से बोलें...'
                  : 'Mic listening — speak calmly...'}
            </p>
          </div>
        )}

        {/* Secondary helpers: Optional Browser Dictation + Sample / Type-to-Voice Assistant */}
        {!recording && !processing && !liveDictating && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {hasSpeechRecognition && (
              <button
                type="button"
                onClick={() => {
                  if (!startLiveDictation(speakLang)) {
                    void startAudioRecording();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Mic className="h-3 w-3 text-[#1565C0]" />
                <span>
                  {lang === 'hi' ? 'लाइव ब्राउज़र माइक' : 'Live Browser Mic'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowQuickHelper((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <MessageSquareText className="h-3 w-3 text-orange-600" />
              <span>
                {lang === 'hi' ? 'टेस्ट / लिखकर बोलें' : 'Quick Say / Test Voice'}
              </span>
            </button>
          </div>
        )}

        {showQuickHelper && !recording && !processing && (
          <div className="w-full rounded-xl border border-blue-200 bg-white p-3 space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  void processVoicePayload({
                    transcriptOverride:
                      'हरिजन बस्ती हैंडपंप में सुबह से पानी नहीं आ रहा है',
                  })
                }
                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-medium text-[#1565C0] hover:bg-blue-100"
              >
                Sample (HI): “हरिजन बस्ती हैंडपंप में पानी नहीं आ रहा”
              </button>
              <button
                type="button"
                onClick={() =>
                  void processVoicePayload({
                    transcriptOverride:
                      'Mandir Chowk hand pump handle is broken and leaking',
                  })
                }
                className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-[11px] font-medium text-orange-800 hover:bg-orange-100"
              >
                Sample (EN): “Mandir Chowk pump handle broken”
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={quickSpeakInput}
                onChange={(e) => setQuickSpeakInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && quickSpeakInput.trim()) {
                    e.preventDefault();
                    const text = quickSpeakInput.trim();
                    setQuickSpeakInput('');
                    void processVoicePayload({ transcriptOverride: text });
                  }
                }}
                placeholder={
                  lang === 'hi'
                    ? 'यहाँ लिखकर भी आवाज़ सहायक से भरवाएं...'
                    : 'Or type Hindi/English phrase for assistant to auto-fill...'
                }
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={!quickSpeakInput.trim()}
                onClick={() => {
                  const text = quickSpeakInput.trim();
                  if (!text) return;
                  setQuickSpeakInput('');
                  void processVoicePayload({ transcriptOverride: text });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1565C0] px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send</span>
              </button>
            </div>
          </div>
        )}

        {!recording && !processing && !liveDictating && (
          <p className="text-[11px] text-slate-500 text-center">
            {speakLang === 'hi'
              ? 'उदाहरण बोलें: "हरिजन बस्ती हैंडपंप में कल से पानी नहीं आ रहा है"'
              : 'Example: "No water coming from Harijan Basti hand pump since morning"'}
          </p>
        )}
      </div>

      {notice && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
          {notice}
        </div>
      )}

      {/* Visual Confirmation Card */}
      {(hasSpokenWp || hasSpokenProblem) && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
              <span className="text-slate-500 block">
                {lang === 'hi' ? 'चुना गया जल स्रोत' : 'Selected Water Point'}
              </span>
              <strong className="text-slate-900 text-sm">
                {selectedWp
                  ? `${selectedWp.id} · ${lang === 'hi' ? selectedWp.nameHi : selectedWp.name}`
                  : '—'}
              </strong>
            </div>
            <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
              <span className="text-slate-500 block">
                {lang === 'hi' ? 'समस्या का प्रकार' : 'Problem Type'}
              </span>
              <strong className="text-slate-900 text-sm">
                {CATEGORY_LABELS[category]?.[lang] || category}
              </strong>
            </div>
          </div>

          {description && (
            <p className="text-xs text-slate-700 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
              {description}
            </p>
          )}

          {awaitingConfirmation && !awaitingDuplicateDecision && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={processing}
                onClick={() =>
                  void triggerSubmitFromVoice({
                    waterPointId,
                    category,
                    description,
                  })
                }
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 min-h-[44px] text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {lang === 'hi' ? 'हाँ, शिकायत भेजें' : 'Yes, Submit Complaint'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateDraft({ description: '' });
                  resetVoiceFlow(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3 min-h-[44px] text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{lang === 'hi' ? 'फिर से बोलें' : 'Start Over'}</span>
              </button>
            </div>
          )}

          {awaitingDuplicateDecision && activeDuplicate && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={processing}
                onClick={async () => {
                  const res = await onVoiceSupportDuplicate(
                    activeDuplicate.id,
                    description
                  );
                  if (res.ok) {
                    setAwaitingDuplicateDecision(false);
                    setActiveDuplicate(null);
                    setHasSpokenProblem(false);
                    setHasSpokenWp(false);
                    const msg =
                      lang === 'hi'
                        ? `धन्यवाद! आपने मौजूदा शिकायत ${activeDuplicate.id} का समर्थन कर दिया है।`
                        : `Thank you! You supported existing complaint ${activeDuplicate.id}.`;
                    setAssistantText(msg);
                    void speakText(msg, lang);
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 min-h-[44px] text-sm font-bold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {lang === 'hi'
                    ? `हाँ, ${activeDuplicate.id} का समर्थन करें`
                    : `Support ${activeDuplicate.id}`}
                </span>
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={async () => {
                  const res = await onVoiceSubmitSeparate({
                    waterPointId,
                    category,
                    description,
                  });
                  if (res.ok) {
                    setAwaitingDuplicateDecision(false);
                    setActiveDuplicate(null);
                    setHasSpokenProblem(false);
                    setHasSpokenWp(false);
                    const msg =
                      lang === 'hi'
                        ? 'धन्यवाद! आपकी अलग शिकायत दर्ज कर दी गई है।'
                        : 'Thank you! Your separate complaint has been submitted.';
                    setAssistantText(msg);
                    void speakText(msg, lang);
                  }
                }}
                className="rounded-xl border border-slate-300 bg-white px-4 py-3 min-h-[44px] text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                {lang === 'hi' ? 'अलग नई शिकायत भेजें' : 'Submit Separate'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
